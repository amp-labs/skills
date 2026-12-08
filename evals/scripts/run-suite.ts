import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const [suite, ...agentEvalArgs] = process.argv.slice(2);
if (!suite) {
  process.stderr.write("usage: node scripts/run-suite.ts <suite> <agent-eval arguments>\n");
  process.exit(1);
}

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
for (const file of [".env.local", ".env"]) {
  const path = join(packageRoot, file);
  if (existsSync(path)) Object.assign(process.env, parseEnv(readFileSync(path, "utf-8")));
}

const runInSuite = (script: string, args: string[]): number =>
  spawnSync(process.execPath, [join(packageRoot, script), ...args], {
    cwd: join(packageRoot, suite),
    stdio: "inherit",
  }).status ?? 1;

const effortStatus = runInSuite("scripts/one-effort-per-results-tree.ts", ["results"]);
process.exit(
  effortStatus === 0 ? runInSuite("node_modules/.bin/agent-eval", agentEvalArgs) : effortStatus,
);
