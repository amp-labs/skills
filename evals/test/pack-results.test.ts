import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const rawRuns = join(evalsDir, "test/fixtures/raw-runs");

const fileOrNone = (path: string): string =>
  existsSync(path) ? readFileSync(path, "utf-8") || "(empty)\n" : "(none)\n";

test.each(readdirSync(rawRuns))("%s", async (name) => {
  const results = mkdtempSync(join(tmpdir(), "pack-results-"));
  cpSync(join(rawRuns, name), results, { recursive: true });
  const run = spawnSync("node", ["scripts/pack-results.ts", results], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    `$ node scripts/pack-results.ts test/fixtures/raw-runs/${name}`,
    `exit code: ${run.status}`,
    `stderr: ${run.stderr}`,
    "run-1/result.json:",
    fileOrNone(join(results, "run-1", "result.json")),
    "run-1/outputs/eval.txt:",
    fileOrNone(join(results, "run-1", "outputs", "eval.txt")),
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/pack-results/${name}.txt`);
});
