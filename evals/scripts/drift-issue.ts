import { existsSync, readFileSync } from "node:fs";
import { driftIssue } from "../lib/release.ts";

const [head, run, summaryFile] = process.argv.slice(2);
if (!head || !run || !summaryFile) {
  process.stderr.write("Usage: drift-issue.ts <head ref> <run url> <summary.md>\n");
  process.exit(1);
}
const summary = existsSync(summaryFile) ? readFileSync(summaryFile, "utf-8") : undefined;
process.stdout.write(driftIssue({ head, run, summary }));
