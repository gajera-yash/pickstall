import { describe, expect, it } from "vitest";

// D-158 on a real MongoDB: a creator's invite counts include only signups through their own link
// (another creator's never show), deleted stores do not count, and the admin's top inviters list.

import { collections } from "@/lib/db/collections";
import { INVITE_SOURCE } from "@/lib/marketing/acquisition";
import { inviteStats, inviterExists, topInviters } from "@/lib/referrals/queries";

async function store(slug: string, extra: Record<string, unknown> = {}) {
  const { stores } = await collections();
  const now = new Date();
  await stores.insertOne({ _id: `store-${slug}`, ownerId: `owner-${slug}`, slug, name: `${slug} store`, isPublished: false, createdAt: now, updatedAt: now, ...extra } as never);
}

const invitedBy = (slug: string) => ({ acquisition: { ref: null, source: INVITE_SOURCE, medium: "invite", campaign: slug, referrer: null } });

describe("creator invites", () => {
  it("counts each creator's own invites only", async () => {
    await store("priya");
    await store("raj");
    await store("new-one", invitedBy("priya"));
    await store("new-two", { ...invitedBy("priya"), isPublished: true, publishedAt: new Date() });
    await store("new-three", invitedBy("raj"));
    await store("gone", { ...invitedBy("priya"), deletedAt: new Date() });
    await store("from-badge", { acquisition: { ref: null, source: "pickstall_store", medium: "badge", campaign: "priya", referrer: null } });

    expect(await inviteStats({ slug: "priya" })).toEqual({ joined: 2, published: 1 });
    expect(await inviteStats({ slug: "raj" })).toEqual({ joined: 1, published: 0 });
    expect(await inviteStats({ slug: "nobody" })).toEqual({ joined: 0, published: 0 });

    expect(await inviterExists("priya")).toBe(true);
    expect(await inviterExists("gone")).toBe(false);
    expect(await inviterExists("nobody")).toBe(false);

    expect(await topInviters()).toEqual([
      { slug: "priya", storeName: "priya store", joined: 2, published: 1 },
      { slug: "raj", storeName: "raj store", joined: 1, published: 0 },
    ]);
  });
});
