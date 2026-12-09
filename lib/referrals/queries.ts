import "server-only";

import { collections } from "@/lib/db/collections";
import { INVITE_SOURCE } from "@/lib/marketing/acquisition";

// Creator invites (D-158). A signup through /invite/<username> is saved on the new store as
// acquisition source "creator_invite" with the inviter's username as the campaign (D-119). Creators
// see only counts for their own username; the admin sees the top inviters.

const SLUG = /^[a-z0-9][a-z0-9_-]{1,39}$/;

/** A username as invite links carry it, lower-cased; null for anything that cannot be one. */
export function inviteSlugOf(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const slug = raw.trim().toLowerCase();
  return SLUG.test(slug) ? slug : null;
}

/** True when a store (not deleted) has this username. Says nothing else about it. */
export async function inviterExists(slug: string): Promise<boolean> {
  const { stores } = await collections();
  return (await stores.countDocuments({ slug, deletedAt: { $exists: false } }, { limit: 1 })) > 0;
}

export type InviteStats = { joined: number; published: number };

/**
 * How many creators signed up through this store's own invite link, and how many of them published.
 * The username comes from the signed-in creator's own store (requireCreator), never from the client.
 */
export async function inviteStats(store: { slug: string }): Promise<InviteStats> {
  const { stores } = await collections();
  const match = { "acquisition.source": INVITE_SOURCE, "acquisition.campaign": store.slug, deletedAt: { $exists: false } };
  const [joined, published] = await Promise.all([
    stores.countDocuments(match),
    stores.countDocuments({ ...match, $or: [{ isPublished: true }, { publishedAt: { $exists: true } }] }),
  ]);
  return { joined, published };
}

export type TopInviter = { slug: string; storeName: string | null; joined: number; published: number };

/** The creators who brought the most signups (admin only). */
export async function topInviters(limit = 20): Promise<TopInviter[]> {
  const { stores } = await collections();
  const rows = await stores
    .aggregate<{ _id: string; joined: number; published: number }>([
      { $match: { "acquisition.source": INVITE_SOURCE, "acquisition.campaign": { $type: "string" }, deletedAt: { $exists: false } } },
      {
        $group: {
          _id: "$acquisition.campaign",
          joined: { $sum: 1 },
          published: { $sum: { $cond: [{ $or: [{ $eq: ["$isPublished", true] }, { $ne: [{ $type: "$publishedAt" }, "missing"] }] }, 1, 0] } },
        },
      },
      { $sort: { joined: -1, _id: 1 } },
      { $limit: limit },
    ])
    .toArray();
  if (rows.length === 0) return [];
  const names = await stores.find({ slug: { $in: rows.map((row) => row._id) } }, { projection: { slug: 1, name: 1 } }).toArray();
  const bySlug = new Map(names.map((store) => [store.slug, store.name]));
  return rows.map((row) => ({ slug: row._id, storeName: bySlug.get(row._id) ?? null, joined: row.joined, published: row.published }));
}
