// Early access free time (D-160): stores made before launch day get their trial (30 days) or founding
// period (6 months) counted from launch day instead of from signup. Only standard dates move, and only
// later; dates changed by hand, returning accounts, paid plans and deleted stores are left alone.
//
//   Check (writes nothing):  node --env-file=.env.local scripts/migrations/2026-12-early-access-free-time.mjs
//   Apply:                   node --env-file=.env.local scripts/migrations/2026-12-early-access-free-time.mjs --apply
//
// Safe to run again: a moved date is no longer the standard signup date, so it is not moved twice.
// Prints store usernames and dates only, never emails or the connection string.

import { MongoClient } from "mongodb";

import { moveFreeTime } from "../lib/early-access-free-time.mjs";

const LAUNCH_DATE = "2027-01-01"; // lib/config.ts LAUNCH_DATE
const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "pickstall";

function out(line) {
  process.stdout.write(`${line}\n`);
}

const day = (date) => (date ? date.toISOString().slice(0, 10) : "-");

async function main() {
  if (!uri || !/^mongodb(\+srv)?:\/\//.test(uri)) {
    out("MONGODB_URI is missing or not a mongodb:// URI. Pass --env-file=.env.local.");
    process.exitCode = 1;
    return;
  }
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  try {
    await client.connect();
    const result = await moveFreeTime(client.db(dbName).collection("stores"), { launchDate: LAUNCH_DATE, apply });
    out(`Database: ${dbName}. Launch starts ${result.launchStart.toISOString()}.`);
    out(`To move: ${result.plan.length}. Skipped: ${result.skipped.length}.`);
    for (const item of result.plan) {
      const parts = [];
      if (item.set.trialEndsAt) parts.push(`trial ${day(item.from.trialEndsAt)} -> ${day(item.set.trialEndsAt)}`);
      if (item.set.foundingEndsAt) parts.push(`founding ${day(item.from.foundingEndsAt)} -> ${day(item.set.foundingEndsAt)}`);
      out(`  @${item.slug}: ${parts.join(", ")}`);
    }
    for (const item of result.skipped) out(`  skipped @${item.slug}: ${item.reason}`);
    out(apply ? `Applied: ${result.written} stores updated.` : "Check only: nothing was written." + (result.plan.length ? " Run again with --apply to save these dates." : ""));
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  // The name and code only: the message can contain the database address.
  out(`Failed: ${error?.name ?? "Error"}${error?.code ? ` (code ${error.code})` : ""}`);
  process.exitCode = 1;
});
