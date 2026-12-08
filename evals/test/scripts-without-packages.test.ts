import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { parse } from "yaml";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const workflowsDir = fileURLToPath(new URL("../../.github/workflows/", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const field = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function scriptsOfJobsWithoutPackages(workflow: string): { job: string; script: string }[] {
  const jobs = field(parse(readFileSync(join(workflowsDir, workflow), "utf-8")), "jobs");
  return Object.entries(isRecord(jobs) ? jobs : {}).flatMap(([job, definition]) => {
    const steps = field(definition, "steps");
    const list: unknown[] = Array.isArray(steps) ? steps : [];
    if (list.some((step) => text(field(step, "uses")).startsWith("voidzero-dev/setup-vp")))
      return [];
    const runs = list.map((step) => text(field(step, "run"))).join("\n");
    const scripts = new Set([...runs.matchAll(/scripts\/[\w-]+\.ts/g)].map(([script]) => script));
    return [...scripts].map((script) => ({ job: `${workflow} ${job}`, script }));
  });
}

function load(copy: string, script: string): string {
  const run = spawnSync("node", [script], {
    cwd: copy,
    encoding: "utf-8",
    timeout: 30_000,
    env: { PATH: process.env.PATH },
  });
  if (run.error) throw run.error;
  const notFound = run.stderr.match(/Cannot find (package|module) '[^']+'/);
  if (notFound) return `fails: ${notFound[0]}`;
  const thrown = run.stderr.match(/^\w*Error\b(?: \[\w+\])?/m);
  return thrown ? `fails: ${thrown[0]}` : "loads";
}

test("the scripts that workflow jobs run without installing packages load without them", async () => {
  const temp = mkdtempSync(join(tmpdir(), "evals-without-packages-"));
  try {
    const copy = join(temp, "evals");
    cpSync(evalsDir, copy, {
      recursive: true,
      filter: (source) => basename(source) !== "node_modules",
    });
    writeFileSync(join(copy, "imports-a-package.ts"), 'import "yaml";\n');
    expect(load(copy, "imports-a-package.ts"), "the copy finds packages outside it").not.toBe(
      "loads",
    );
    const lines = readdirSync(workflowsDir)
      .filter((file) => /\.ya?ml$/.test(file))
      .sort()
      .flatMap(scriptsOfJobsWithoutPackages)
      .map(({ job, script }) => `${job}: ${script} ${load(copy, script)}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot(
      "recordings/scripts-without-packages.txt",
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 60_000);
