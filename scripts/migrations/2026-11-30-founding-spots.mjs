// Founding spot numbers (D-143): gives founding stores from before D-143 their permanent spot number.
//
// Run it after the version with D-143 is live: that version creates the unique index it needs.
//   Check (writes nothing):  node --env-file=.env.local scripts/migrations/2026-11-30-founding-spots.mjs
//   Apply:                   node --env-file=.env.local scripts/migrations/2026-11-30-founding-spots.mjs --apply
//
// Safe to run again: it only fills missing numbers, and changes no date, plan or other number. With
// more than 10 founding stores it writes nothing, and the founder decides what to do.
// Prints store usernames and numbers only, never emails or the connection string.

import { MongoClient } from "mongodb";

import { FOUNDING_SPOTS, numberOldStores } from "../lib/founding-spots.mjs";

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "pickstall";

function out(line) {
  process.stdout.write(`${line}\n`);
}

async function main() {
  if (!uri || !/^mongodb(\+srv)?:\/\//.test(uri)) {
    out("MONGODB_URI is missing or not a mongodb:// URI. Pass --env-file=.env.local.");
    process.exitCode = 1;
    return;
  }
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  try {
    await client.connect();
    const result = await numberOldStores(client.db(dbName).collection("stores"), { apply });
    out(`Database: ${dbName}`);
    out(`Founding spots used: ${result.total} of ${FOUNDING_SPOTS}. Stores without a number: ${result.waiting}.`);
    for (const { name, spot } of result.plan) out(`  ${name} -> #${spot}`);

    switch (result.status) {
      case "too_many":
        out(`There are more founding stores than the ${FOUNDING_SPOTS} spots. Nothing was written.`);
        process.exitCode = 1;
        break;
      case "no_index":
        out("The unique index does not exist yet. Nothing was written. Deploy D-143 and open the site once, then run this again.");
        process.exitCode = 1;
        break;
      case "conflict":
        out(`A number was used meanwhile: ${result.written} stores were numbered before this stopped. Run the check again.`);
        process.exitCode = 1;
        break;
      case "checked":
        out("Check only: nothing was written." + (result.waiting ? " Run again with --apply to save these numbers." : " Nothing to do."));
        break;
      default:
        out(`Applied: ${result.written} stores numbered.`);
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  // The name and code only: the message can contain the database address.
  out(`Failed: ${error?.name ?? "Error"}${error?.code ? ` (code ${error.code})` : ""}`);
  process.exitCode = 1;
});
