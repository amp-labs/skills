import { readFileSync } from "node:fs";
import { latestRelease } from "../lib/release.ts";

const latest = latestRelease(readFileSync(0, "utf-8").split("\n"));
if (!latest) {
  process.stderr.write("No release tag like v1.2.3 among the tags on standard input\n");
  process.exit(1);
}
process.stdout.write(`${latest}\n`);
