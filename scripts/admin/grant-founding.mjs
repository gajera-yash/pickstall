// Founding creators (D-072): make a store free for FOUNDING_MONTHS (default 6) from today.
//
// The founder runs this; it is never run automatically.
//   Check (writes nothing):  node --env-file=.env.local scripts/admin/grant-founding.mjs --store maya-books
//   Grant:                   node --env-file=.env.local scripts/admin/grant-founding.mjs --store maya-books --apply
//   Other length:            add  --months 3
//   List founding stores:    node --env-file=.env.local scripts/admin/grant-founding.mjs --list
//
// There are 10 founding spots in total, signups included (D-143). A used spot never opens again, and
// nothing goes past the limit: extend the trial in the admin panel instead.
// Prints store usernames and dates only, never emails or the connection string.

import { MongoClient } from "mongodb";

import { FOUNDING_SPOTS, foundingUse, grantSpot, nextSpot } from "../lib/founding-spots.mjs";

// Keep in sync with FOUNDING_MONTHS in lib/config.ts.
const FOUNDING_MONTHS = 6;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "pickstall";

function out(line) {
  process.stdout.write(`${line}\n`);
}

const day = (date) => date.toISOString().slice(0, 10);

function addMonths(date, months) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

async function main() {
  if (!uri || !/^mongodb(\+srv)?:\/\//.test(uri)) {
    out("MONGODB_URI is missing or not a mongodb:// URI. Pass --env-file=.env.local.");
    process.exitCode = 1;
    return;
  }
  const slug = value("store");
  const months = Number(value("months") ?? FOUNDING_MONTHS);
  if (!flag("list") && (!slug || !/^[a-z0-9-]{3,30}$/.test(slug))) {
    out("Pass --store <username> (the store link name), or --list.");
    process.exitCode = 1;
    return;
  }
  if (!Number.isInteger(months) || months < 1 || months > 24) {
    out("--months must be a whole number from 1 to 24.");
    process.exitCode = 1;
    return;
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const stores = client.db(dbName).collection("stores");
    const now = new Date();
    const use = await foundingUse(stores);
    const founding = await stores
      .find({ planTier: "founding" }, { projection: { slug: 1, foundingSpot: 1, foundingEndsAt: 1, deletedAt: 1 } })
      .sort({ foundingSpot: 1, createdAt: 1 })
      .toArray();

    out(`Database: ${dbName}`);
    out(`Founding spots used: ${use.taken.length + use.unnumbered} of ${FOUNDING_SPOTS}`);
    for (const store of founding) {
      const name = store.deletedAt ? "deleted store" : `@${store.slug}`;
      const end = store.foundingEndsAt ? `${store.foundingEndsAt > now ? "free until" : "ended"} ${day(store.foundingEndsAt)}` : "no end date";
      out(`  ${store.foundingSpot ? `#${store.foundingSpot}` : "no number yet"}  ${name}  ${end}`);
    }
    if (flag("list")) return;

    const store = await stores.findOne({ slug, deletedAt: { $exists: false } }, { projection: { _id: 1, slug: 1, planTier: 1 } });
    if (!store) {
      out(`No store with the username "${slug}".`);
      process.exitCode = 1;
      return;
    }
    const already = store.planTier === "founding";
    if (!already && nextSpot(use) === null) {
      out(`All ${FOUNDING_SPOTS} founding spots are used. Extend the trial in the admin panel instead.`);
      process.exitCode = 1;
      return;
    }

    const until = addMonths(now, months);
    out(`@${store.slug}: founding creator, free until ${day(until)} (${months} months from today)${already ? " (keeps its spot)" : " (uses one spot for good)"}.`);
    if (!flag("apply")) {
      out("Check only: nothing was written. Run again with --apply to grant.");
      return;
    }
    const result = await grantSpot(stores, store._id, until, now);
    if (result !== "granted") {
      const reasons = {
        full: "The last spot was just used.",
        no_index: "The unique index for the spots does not exist yet. Deploy D-143 and open the site once.",
        changed: "The store changed meanwhile.",
      };
      out(`${reasons[result]} Nothing was written.`);
      process.exitCode = 1;
      return;
    }
    out("Granted.");
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  out(`Failed: ${error?.name ?? "Error"}${error?.code ? ` (code ${error.code})` : ""}`);
  process.exitCode = 1;
});
