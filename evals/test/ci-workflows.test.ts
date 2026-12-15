import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { isSeq, parseDocument } from "yaml";

const github = `
gh() {
  case "$1 $2" in
    "pr list") printf '%s\\n' "$PENDING" ;;
    "release view") [ "$3" = v1.0.0 ] && printf '%s\\n' "$DRAFT" ;;
    *) return 1 ;;
  esac
}
`;

function script(workflow: string, job: string) {
  const path = new URL(`../../.github/workflows/${workflow}.yml`, import.meta.url);
  const document = parseDocument(readFileSync(path, "utf8"));
  const steps = document.getIn(["jobs", job, "steps"]);
  if (!isSeq(steps)) throw new Error(`Missing job ${job}`);
  const scripts = steps.items
    .map((_, i) => document.getIn(["jobs", job, "steps", i, "run"]))
    .filter((step): step is string => typeof step === "string");
  if (scripts.length !== 1 || !scripts[0]) throw new Error(`Expected one script in ${job}`);
  return scripts[0];
}

test("only a version change requests a comparison and it needs the previous release tag", () => {
  const cwd = mkdtempSync(join(tmpdir(), "release-evals-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const output = join(cwd, "output");
  const manifest = join(cwd, ".release-please-manifest.json");
  const candidate = script("release-please", "candidate");
  const run = (env: Record<string, string> = {}) =>
    spawnSync("bash", ["-eo", "pipefail", "-c", github + candidate], {
      cwd,
      env: {
        PATH: process.env.PATH,
        BEFORE: "HEAD",
        GITHUB_OUTPUT: output,
        GITHUB_SHA: "candidate",
        PENDING: "candidate",
        DRAFT: "false",
        ...env,
      },
    });
  try {
    git("init", "-q");
    writeFileSync(manifest, JSON.stringify({ ".": "1.0.0" }));
    git("add", ".release-please-manifest.json");
    git(
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      "baseline",
    );
    writeFileSync(output, "");
    expect(run().status).toBe(0);
    expect(readFileSync(output, "utf8")).toBe("");
    writeFileSync(manifest, JSON.stringify({ ".": "1.1.0" }));
    expect(run().status).not.toBe(0);
    git("tag", "v1.0.0");
    expect(run({ DRAFT: "true" }).status).not.toBe(0);
    expect(run({ DRAFT: "" }).status).not.toBe(0);
    expect(run({ PENDING: "other" }).status).not.toBe(0);
    expect(readFileSync(output, "utf8")).toBe("");
    expect(run().status).toBe(0);
    expect(readFileSync(output, "utf8")).toBe(`baseline=${git("rev-parse", "HEAD")}\n`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("only the evaluated release can publish after a complete passing comparison", () => {
  const gate = script("release-please", "release-please");
  const check = (env: Record<string, string>) =>
    spawnSync("bash", ["-e", "-c", github + gate], { env }).status;
  const pass = {
    RESULT: "success",
    VERDICT: "pass",
    REPORT_OK: "true",
    GITHUB_SHA: "candidate",
    PENDING: "candidate",
  };
  expect(check(pass)).toBe(0);
  for (const failure of [
    { RESULT: "skipped" },
    { RESULT: "failure" },
    { VERDICT: "broke" },
    { VERDICT: "invalid" },
    { REPORT_OK: "" },
    { PENDING: "" },
    { PENDING: "newer" },
    { PENDING: "candidate\nnewer" },
  ])
    expect(check({ ...pass, ...failure })).not.toBe(0);
});
