import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { routingDir, routingPrompts } from "../lib/routing.ts";

const fixturesDir = join(routingDir, "evals");

const packageJson = `${JSON.stringify({ name: "acme-app", private: true, type: "module" }, null, 2)}\n`;
const scoredOnTheHost = [
  'import { test } from "vitest";',
  "",
  'test.todo("routing runs are scored on the host from the skills the agent loaded");',
  "",
].join("\n");

rmSync(fixturesDir, { recursive: true, force: true });
for (const { id, prompt } of routingPrompts()) {
  const dir = join(fixturesDir, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "PROMPT.md"), `${prompt}\n`);
  writeFileSync(join(dir, "package.json"), packageJson);
  writeFileSync(join(dir, "EVAL.ts"), scoredOnTheHost);
}
