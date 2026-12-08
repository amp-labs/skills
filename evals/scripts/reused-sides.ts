import { readFileSync } from "node:fs";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const [reusedFile, runsUrl, reusedRerunsFile] = process.argv.slice(2);
if (!reusedFile || !runsUrl) {
  process.stderr.write("Usage: reused-sides.ts <reused.json> <runs url> [reused reruns.json]\n");
  process.exit(1);
}

const entries = (file: string | undefined): Record<string, unknown>[] => {
  const parsed: unknown = file ? JSON.parse(readFileSync(file, "utf-8")) : [];
  return (Array.isArray(parsed) ? parsed : []).filter(isRecord);
};

const from = (entry: Record<string, unknown>): string | undefined =>
  typeof entry.run === "number" && typeof entry.created === "string"
    ? `[${entry.run}](${runsUrl}/${entry.run}) | ${entry.created}`
    : undefined;

const sides = entries(reusedFile).flatMap((entry) =>
  typeof entry.side === "string" && typeof entry.arm === "string" && from(entry)
    ? [`| ${entry.side} | ${entry.arm} | ${from(entry)} |`]
    : [],
);
const reruns = entries(reusedRerunsFile).flatMap((entry) =>
  typeof entry.arm === "string" &&
  typeof entry.model === "string" &&
  typeof entry.scenarios === "string" &&
  from(entry)
    ? [`| ${entry.arm} | ${entry.model} | ${entry.scenarios} | ${from(entry)} |`]
    : [],
);

const lines = [
  ...(sides.length === 0
    ? ["Every side's first runs ran fresh."]
    : [
        "These sides' first runs come from an earlier run in the last 24 hours with the same skills, harness files, models, scenarios, effort and agent CLI.",
        "",
        "| Side | Arm | From run | Ran at |",
        "| --- | --- | --- | --- |",
        ...sides,
      ]),
  "",
  ...(reruns.length === 0
    ? ["Every rerun ran fresh."]
    : [
        "These reruns, for second stages and collapse confirmations, come from an earlier run in the last 24 hours whose first runs had the same inputs on both sides and that planned the same reruns.",
        "",
        "| Arm | Model | Scenarios | From run | Ran at |",
        "| --- | --- | --- | --- | --- |",
        ...reruns,
      ]),
];
process.stdout.write(`${lines.join("\n")}\n`);
