import "server-only";

import { collections } from "@/lib/db/collections";
import { postalAddressOf, type PostalAddress } from "@/lib/postal-address/rules";

// The store's postal address (D-139), always with the store id from the verified session. It is
// never part of the public store data; people see it only in the marketing emails they get.

export async function findPostalAddress(storeId: string): Promise<PostalAddress | null> {
  const { stores } = await collections();
  const store = await stores.findOne({ _id: storeId }, { projection: { postalAddress: 1 } });
  return postalAddressOf(store?.postalAddress);
}

/** Saves the address (already validated). False when the store does not exist or was deleted. */
export async function savePostalAddress(storeId: string, address: PostalAddress): Promise<boolean> {
  const { stores } = await collections();
  const result = await stores.updateOne({ _id: storeId, deletedAt: { $exists: false } }, { $set: { postalAddress: address, updatedAt: new Date() } });
  return result.matchedCount === 1;
}
