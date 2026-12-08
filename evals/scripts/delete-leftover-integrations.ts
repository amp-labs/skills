import { fileURLToPath } from "node:url";
import {
  deleteIntegrationsNamed,
  integrationsByAge,
  runOwnedNamePatterns,
} from "../lib/project.ts";

const longestRunMinutes = 15;
const maybeStillInUseIfCreatedAfter = new Date(Date.now() - (longestRunMinutes + 5) * 60 * 1000);
const scenarioDirs = ["../journeys/evals/", "../matrix/evals/"].map((dir) =>
  fileURLToPath(new URL(dir, import.meta.url)),
);
const runOwned = scenarioDirs.flatMap(runOwnedNamePatterns);
const isRunOwned = (name: string) => runOwned.some((pattern) => pattern.test(name));
const { older, undated } = await integrationsByAge(maybeStillInUseIfCreatedAfter);
const leftovers = older.filter(isRunOwned);
const deleted = await deleteIntegrationsNamed(leftovers);
const notFromRuns = older.filter((name) => !isRunOwned(name));
process.stdout.write(
  [
    `Deleted ${deleted.length}: ${deleted.join(", ") || "none"}.`,
    ...(notFromRuns.length > 0
      ? [`Not named by an eval run, so left alone: ${notFromRuns.join(", ")}.`]
      : []),
    ...(undated.length > 0 ? [`No creation time, so left alone: ${undated.join(", ")}.`] : []),
  ].join("\n") + "\n",
);
