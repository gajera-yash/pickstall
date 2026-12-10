// Early access free time (D-160): stores made before launch get their free time counted from launch
// day, like new early signups. Only standard dates move, and only later, never earlier:
// - a trial that still ends 30 days after signup moves to 30 days after launch;
// - a founding period that still ends 6 months after signup moves to 6 months after launch.
// Dates someone changed by hand (an extended trial, a shorter founding grant), returning accounts
// (no trial), paid plans and deleted stores are left alone and listed as skipped.

export const TRIAL_DAYS = 30;
export const FOUNDING_MONTHS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
const SLACK_MS = DAY_MS; // "still the standard date": within a day of it

/** Midnight India time on the launch day (YYYY-MM-DD). */
export function launchStartOf(launchDate) {
  return new Date(Date.parse(`${launchDate}T00:00:00Z`) - (5 * 60 + 30) * 60 * 1000);
}

function addMonths(date, months) {
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

const near = (a, b) => Math.abs(a.getTime() - b.getTime()) <= SLACK_MS;

/**
 * What would change for each store. `stores` need _id, slug, createdAt, planTier, trialEndsAt,
 * foundingEndsAt, billing and deletedAt. Pure: reads nothing, writes nothing.
 */
export function planFreeTime(stores, launchStart) {
  const plan = [];
  const skipped = [];
  for (const store of stores) {
    if (!(store.createdAt instanceof Date) || store.createdAt >= launchStart) continue;
    if (store.deletedAt) continue;
    if (store.billing) {
      skipped.push({ slug: store.slug, reason: "paid plan" });
      continue;
    }
    // A founding period someone changed by hand: the whole store is left as it is.
    if (store.planTier === "founding" && store.foundingEndsAt instanceof Date && !near(store.foundingEndsAt, addMonths(store.createdAt, FOUNDING_MONTHS))) {
      skipped.push({ slug: store.slug, reason: "founding period changed by hand" });
      continue;
    }
    const set = {};
    const trialTarget = new Date(launchStart.getTime() + TRIAL_DAYS * DAY_MS);
    if (store.trialEndsAt instanceof Date) {
      if (store.trialEndsAt.getTime() <= store.createdAt.getTime() + SLACK_MS) skipped.push({ slug: store.slug, reason: "returning account (no trial)" });
      else if (!near(store.trialEndsAt, new Date(store.createdAt.getTime() + TRIAL_DAYS * DAY_MS))) skipped.push({ slug: store.slug, reason: "trial changed by hand" });
      else if (store.trialEndsAt < trialTarget) set.trialEndsAt = trialTarget;
    }
    if (store.planTier === "founding" && store.foundingEndsAt instanceof Date) {
      const foundingTarget = addMonths(launchStart, FOUNDING_MONTHS);
      if (store.foundingEndsAt < foundingTarget) set.foundingEndsAt = foundingTarget;
    }
    if (Object.keys(set).length) plan.push({ id: store._id, slug: store.slug, from: { trialEndsAt: store.trialEndsAt ?? null, foundingEndsAt: store.foundingEndsAt ?? null }, set });
  }
  return { plan, skipped };
}

/**
 * Reads the stores made before launch, plans the change and (with `apply`) writes it. Each write only
 * matches while the date is still the one read, so a store changed meanwhile is left alone.
 */
export async function moveFreeTime(storesCollection, { launchDate, apply, now = new Date() }) {
  const launchStart = launchStartOf(launchDate);
  const docs = await storesCollection
    .find({ createdAt: { $lt: launchStart } }, { projection: { slug: 1, createdAt: 1, planTier: 1, trialEndsAt: 1, foundingEndsAt: 1, billing: 1, deletedAt: 1 } })
    .toArray();
  const { plan, skipped } = planFreeTime(docs, launchStart);
  let written = 0;
  if (apply) {
    for (const item of plan) {
      const guard = { _id: item.id };
      if (item.set.trialEndsAt) guard.trialEndsAt = item.from.trialEndsAt;
      if (item.set.foundingEndsAt) guard.foundingEndsAt = item.from.foundingEndsAt;
      const result = await storesCollection.updateOne(guard, { $set: { ...item.set, updatedAt: now } });
      written += result.modifiedCount;
    }
  }
  return { plan, skipped, written, launchStart };
}
