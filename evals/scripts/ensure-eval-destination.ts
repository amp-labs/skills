import { ensureEvalDestination, evalDestination } from "../lib/project.ts";

const outcome = await ensureEvalDestination();
process.stdout.write(
  outcome === "created"
    ? `Created the ${evalDestination.type} destination ${evalDestination.name}, which the scenarios expect\n`
    : `The ${evalDestination.type} destination ${evalDestination.name} exists\n`,
);
