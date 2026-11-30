import "server-only";

import { randomUUID } from "node:crypto";

import type { ClientSession, Filter } from "mongodb";

import type { BusyTime } from "@/lib/coaching/slots";
import { collections, type BookingDoc } from "@/lib/db/collections";
import { inTransaction, isDuplicateKeyError } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";

// Coaching bookings (D-083). A booking holds its time while the buyer pays and is confirmed only
// from the one place an order becomes paid (lib/payments/process.ts), never from a success page.
// Two rules keep a store from double-booking:
//   1. holding and confirming run in a transaction that first raises the store's `bookingVersion`,
//      so they run one after another for a store and each one sees the bookings saved before it.
//      Never decide by comparing times taken before the save: a slow request can save last;
//   2. a unique index on `activeSlot` (store + start) is the safety net for the same start.

/** A hold lasts a little longer than a Stripe checkout session (60 minutes), so a payment can always land on it. */
export const HOLD_MINUTES = 65;

/** The longest call (COACHING_DURATIONS) plus room: how far back a booking may start and still overlap. */
const LONGEST_CALL_MS = 3 * 60 * 60_000;

export const slotKey = (storeId: string, start: Date) => `${storeId}|${start.toISOString()}`;

/** Bookings that take their time now: confirmed ones, and holds that have not run out. */
function activeAt(now: Date): Filter<BookingDoc> {
  return { $or: [{ status: "confirmed" }, { status: "held", holdExpiresAt: { $gt: now } }] };
}

/** The store's taken times overlapping [from, to), for the slot engine. Scoped to one store. */
export async function busyTimesForStore(storeId: string, from: Date, to: Date, now: Date = new Date()): Promise<BusyTime[]> {
  const { bookings } = await collections();
  const rows = await bookings
    .find({ storeId, start: { $lt: to, $gte: new Date(from.getTime() - LONGEST_CALL_MS) }, end: { $gt: from }, ...activeAt(now) }, { projection: { start: 1, end: 1 } })
    .toArray();
  return rows.map((row) => ({ start: row.start, end: row.end }));
}

/** The first step of a booking transaction: makes the store's other booking transactions wait or run again. */
async function lockStoreBookings(storeId: string, session: ClientSession): Promise<void> {
  const { stores } = await collections();
  await stores.updateOne({ _id: storeId }, { $inc: { bookingVersion: 1 } }, { session });
}

export type HoldInput = { storeId: string; productId: string; orderId: string; start: Date; end: Date; buyerTimeZone: string | null };

/**
 * Holds a time for a pending coaching order. Returns "taken" when another booking has it (the
 * caller then fails the order and asks the buyer to pick again). An expired hold that still owns
 * the time is let go first.
 */
export async function holdSlot(input: HoldInput, now: Date = new Date()): Promise<"held" | "taken"> {
  const { bookings } = await collections();
  const activeSlot = slotKey(input.storeId, input.start);
  const doc: BookingDoc = {
    _id: randomUUID(),
    ...input,
    status: "held",
    activeSlot,
    holdExpiresAt: new Date(now.getTime() + HOLD_MINUTES * 60_000),
    createdAt: now,
    updatedAt: now,
  };

  try {
    return await inTransaction(async (session) => {
      await lockStoreBookings(input.storeId, session);
      await bookings.updateOne(
        { activeSlot, status: "held", holdExpiresAt: { $lte: now } },
        { $set: { status: "released", activeSlot: null, holdExpiresAt: null, updatedAt: now } },
        { session },
      );
      const rival = await bookings.findOne(
        { storeId: input.storeId, start: { $lt: input.end }, end: { $gt: input.start }, ...activeAt(now) },
        { projection: { _id: 1 }, session },
      );
      if (rival) return "taken";
      await bookings.insertOne(doc, { session });
      return "held";
    });
  } catch (error) {
    if (!isDuplicateKeyError(error, "activeSlot")) throw error;
    return "taken";
  }
}

/** Lets go of a pending order's hold (payment failed, expired, or the checkout could not start). */
export async function releaseBookingForOrder(orderId: string, now: Date = new Date()): Promise<void> {
  const { bookings } = await collections();
  await bookings.updateOne({ orderId, status: "held" }, { $set: { status: "released", activeSlot: null, holdExpiresAt: null, updatedAt: now } });
}

/**
 * Confirms the booking of an order that just became paid. Idempotent: a replay changes nothing.
 * Called only from the paid-order path. If the time was lost meanwhile (the hold ran out and
 * someone else confirmed it), the booking becomes "conflict" and the order stays paid.
 */
export async function confirmBookingForOrder(orderId: string, now: Date = new Date()): Promise<BookingDoc["status"] | null> {
  const { bookings } = await collections();
  const booking = await bookings.findOne({ orderId });
  if (!booking) return null;
  if (booking.status === "confirmed" || booking.status === "conflict") return booking.status;

  const activeSlot = slotKey(booking.storeId, booking.start);
  let outcome: { status: BookingDoc["status"] | null; newConflict: boolean };
  try {
    outcome = await inTransaction(async (session) => {
      await lockStoreBookings(booking.storeId, session);
      // Read again under the lock: a replay or a cancellation may have come first.
      const current = await bookings.findOne({ _id: booking._id }, { projection: { status: 1 }, session });
      if (!current || (current.status !== "held" && current.status !== "released")) return { status: current?.status ?? null, newConflict: false };

      // Lost when an overlapping call is confirmed, or another booking holds the same start.
      const rival = await bookings.findOne(
        {
          storeId: booking.storeId,
          _id: { $ne: booking._id },
          $or: [{ activeSlot }, { status: "confirmed", start: { $lt: booking.end }, end: { $gt: booking.start } }],
        },
        { projection: { _id: 1 }, session },
      );
      if (rival) {
        await bookings.updateOne({ _id: booking._id }, { $set: conflictFields(now) }, { session });
        return { status: "conflict", newConflict: true };
      }
      await bookings.updateOne(
        { _id: booking._id },
        { $set: { status: "confirmed", activeSlot, holdExpiresAt: null, confirmedAt: now, updatedAt: now } },
        { session },
      );
      return { status: "confirmed", newConflict: false };
    });
  } catch (error) {
    if (!isDuplicateKeyError(error, "activeSlot")) throw error;
    await bookings.updateOne({ _id: booking._id, status: { $in: ["held", "released"] } }, { $set: conflictFields(now) });
    outcome = { status: "conflict", newConflict: true };
  }
  if (outcome.newConflict) logger.error("coaching.booking_conflict", { bookingId: booking._id });
  return outcome.status;
}

function conflictFields(now: Date): Pick<BookingDoc, "status" | "activeSlot" | "holdExpiresAt" | "updatedAt"> {
  return { status: "conflict", activeSlot: null, holdExpiresAt: null, updatedAt: now };
}
