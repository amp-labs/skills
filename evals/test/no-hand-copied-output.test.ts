import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("..", import.meta.url));
const vp = fileURLToPath(new URL("../node_modules/.bin/vp", import.meta.url));
const input = fileURLToPath(
  new URL("fixtures/no-hand-copied-output/expectations.ts", import.meta.url),
);

test("reports expected output written out inline or in a const", async () => {
  const linted = join(mkdtempSync(join(tmpdir(), "no-hand-copied-output-")), "expectations.ts");
  copyFileSync(input, linted);
  const lint = spawnSync(vp, ["lint", "--format", "unix", linted], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    readFileSync(input, "utf-8"),
    `exit: ${lint.status ?? "none"}`,
    "",
    lint.stdout
      .replaceAll(linted, "expectations.ts")
      .replaceAll(relative(evalsDir, linted), "expectations.ts")
      .trim(),
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot("recordings/no-hand-copied-output/expectations.txt");
}, 60_000);
