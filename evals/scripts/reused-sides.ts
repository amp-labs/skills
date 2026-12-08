import { readFileSync } from "node:fs";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const [reusedFile, runsUrl] = process.argv.slice(2);
if (!reusedFile || !runsUrl) {
  process.stderr.write("Usage: reused-sides.ts <reused.json> <runs url>\n");
  process.exit(1);
}

const reused: unknown = JSON.parse(readFileSync(reusedFile, "utf-8"));
const rows = (Array.isArray(reused) ? reused : []).flatMap((entry: unknown) =>
  isRecord(entry) &&
  typeof entry.side === "string" &&
  typeof entry.arm === "string" &&
  typeof entry.run === "number" &&
  typeof entry.created === "string"
    ? [
        `| ${entry.side} | ${entry.arm} | [${entry.run}](${runsUrl}/${entry.run}) | ${entry.created} |`,
      ]
    : [],
);
const lines =
  rows.length === 0
    ? ["Every side ran fresh."]
    : [
        "These sides' first runs come from an earlier run with the same skills, eval code, models, scenarios, effort and agent CLI, from the last 24 hours. Second stages and collapse confirmations always run fresh.",
        "",
        "| Side | Arm | From run | Ran at |",
        "| --- | --- | --- | --- |",
        ...rows,
      ];
process.stdout.write(`${lines.join("\n")}\n`);
