import { fileURLToPath } from "node:url";
import {
  deleteIntegrationsNamed,
  integrationsByAge,
  sharedIntegrationNames,
} from "../lib/project.ts";

const longestRunMinutes = 15;
const maybeStillInUseIfCreatedAfter = new Date(Date.now() - (longestRunMinutes + 5) * 60 * 1000);
const scenarioDirs = ["../evals/", "../matrix/evals/"].map((dir) =>
  fileURLToPath(new URL(dir, import.meta.url)),
);
const kept = scenarioDirs.flatMap(sharedIntegrationNames);
const { older, undated } = await integrationsByAge(maybeStillInUseIfCreatedAfter);
const deleted = await deleteIntegrationsNamed(older.filter((name) => !kept.includes(name)));
process.stdout.write(
  [
    `Kept ${kept.join(", ") || "nothing"}.`,
    `Deleted ${deleted.length}: ${deleted.join(", ") || "none"}.`,
    ...(undated.length > 0 ? [`No creation time, so left alone: ${undated.join(", ")}.`] : []),
  ].join("\n") + "\n",
);
