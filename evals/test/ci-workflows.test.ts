import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

function repository(cwd: string) {
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "tag.gpgsign=false",
        ...args,
      ],
      { cwd, encoding: "utf8", env: { PATH: process.env.PATH } },
    ).trim();
  git("init", "-q");
  function commit() {
    git("add", ".");
    git("commit", "-qm", "fixture");
  }
  return { git, commit };
}

test("only a version change requests a comparison and it needs the previous release tag", () => {
  const cwd = mkdtempSync(join(tmpdir(), "release-evals-"));
  const { git, commit } = repository(cwd);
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
    writeFileSync(manifest, JSON.stringify({ ".": "1.0.0" }));
    commit();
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

test("live PR checks follow the changed skills even when the harness changes too", () => {
  const cwd = mkdtempSync(join(tmpdir(), "pr-evals-"));
  const { git, commit } = repository(cwd);
  const selection = script("eval-gate", "changes");
  function write(path: string, content = "") {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  function select(flags: Record<string, string> = {}) {
    const output = join(cwd, ".git", "output");
    writeFileSync(output, "");
    const run = spawnSync("bash", ["-e", "-c", selection], {
      cwd,
      env: {
        PATH: process.env.PATH,
        BASE_SHA: git("rev-parse", "origin/main"),
        RUNNER_TEMP: join(cwd, ".git"),
        GITHUB_OUTPUT: output,
        ...flags,
      },
    });
    return run.status === 0 ? readFileSync(output, "utf8").trim() : "failed";
  }
  try {
    write("skills/one/SKILL.md");
    write("skills/two/SKILL.md");
    write("evals/journeys/experiments/claude-both.ts", '["one","two"]');
    write("evals/journeys/experiments/codex-one.ts", '["one"]');
    write("evals/journeys/experiments/claude-other.ts", '["other"]');
    commit();
    git("branch", "origin/main");
    write("evals/lib/check.ts", "change");
    write("evals/journeys/evals/new/EVAL.ts", "change");
    write("evals/package.json", "{}");
    commit();
    expect(select({ FORK: "true" })).toBe("arms=");
    write("skills/.gitignore", "*.tmp");
    commit();
    expect(select()).toBe("arms=");
    write("skills/one/SKILL.md", "changed");
    write("skills/one/references/notes.md", "changed");
    write("skills/two/SKILL.md", "changed");
    commit();
    expect(select()).toBe("arms=claude-both codex-one");
    expect(select({ DRAFT: "true" })).toBe("arms=");
    expect(select({ FORK: "true" })).toBe("failed");
    const stackBase = git("rev-parse", "HEAD");
    write("evals/lib/check.ts", "another change");
    commit();
    expect(select({ BASE_SHA: stackBase })).toBe("arms=");
    git("rm", "-qr", "skills/two");
    commit();
    expect(select({ BASE_SHA: stackBase })).toBe("arms=claude-all-skills codex-all-skills");
    expect(select()).toBe("arms=claude-all-skills claude-both codex-all-skills codex-one");
    write("skills/uncovered/SKILL.md");
    commit();
    expect(select()).toBe("failed");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("only an empty selection can skip the PR comparison", () => {
  const gate = script("eval-gate", "gate");
  const run = (arms: string, changes = "success") =>
    spawnSync("bash", ["-e", "-c", gate], {
      env: { CHANGES: changes, ARMS: arms, EVALS: "skipped" },
    }).status;
  expect(run("")).toBe(0);
  expect(run("", "failure")).not.toBe(0);
  expect(run("codex-ampersand")).not.toBe(0);
});
