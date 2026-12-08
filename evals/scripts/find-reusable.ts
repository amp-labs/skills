import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { newestReusable, reusePrefix } from "../lib/reuse.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const [keysFile, prefix = reusePrefix] = process.argv.slice(2);
const repository = process.env.GITHUB_REPOSITORY;
if (!keysFile || !repository) {
  process.stderr.write(
    "Usage: GITHUB_REPOSITORY=<owner/repo> find-reusable.ts <keys.json> [artifact prefix]\n",
  );
  process.exit(1);
}

const keys: unknown = JSON.parse(readFileSync(keysFile, "utf-8"));
const now = new Date();
const reused = (Array.isArray(keys) ? keys : []).flatMap((entry: unknown) => {
  if (!isRecord(entry) || typeof entry.key !== "string" || entry.key === "") return [];
  const listing = spawnSync(
    "gh",
    ["api", `repos/${repository}/actions/artifacts?name=${prefix}${entry.key}&per_page=100`],
    { encoding: "utf-8" },
  );
  if (listing.status !== 0) {
    process.stderr.write(`Could not list artifacts for ${entry.key}: ${listing.stderr}`);
    return [];
  }
  const found = newestReusable(JSON.parse(listing.stdout), now);
  return found ? [{ ...entry, ...found }] : [];
});
process.stdout.write(`${JSON.stringify(reused)}\n`);
