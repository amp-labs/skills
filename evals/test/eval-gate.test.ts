import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { parseDocument } from "yaml";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const judgingFiles = ["collapse", "fisher", "gate", "results"].map((n) => `evals/lib/${n}.ts`);

test("no arm loads the lib files whose changes skip the evals", () => {
  const experiments = join(repository, "evals/journeys/experiments");
  const loaded = new Set<string>();
  const load = (path: string) => {
    if (loaded.has(path)) return;
    loaded.add(path);
    for (const [, specifier] of readFileSync(path, "utf8").matchAll(
      /["'](\.{1,2}\/[^"']+\.ts)["']/g,
    ))
      if (specifier) load(resolve(dirname(path), specifier));
  };
  for (const file of readdirSync(experiments)) load(join(experiments, file));
  const files = [...loaded].map((path) => relative(repository, path));
  expect(files).toContain("evals/lib/project.ts");
  expect(files.filter((file) => judgingFiles.includes(file))).toEqual([]);
});

test("skill changes select plain and typed journeys once per client", () => {
  const path = new URL("../../.github/workflows/eval-gate.yml", import.meta.url);
  const gate = parseDocument(readFileSync(path, "utf8"));
  const script = gate.getIn(["jobs", "changes", "steps", 1, "run"]);
  if (typeof script !== "string") throw new Error("Missing arm selection step");
  const cwd = mkdtempSync(join(tmpdir(), "eval-gate-"));
  const output = join(cwd, ".git", "output");
  const env = { PATH: process.env.PATH, GITHUB_OUTPUT: output };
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
        ...args,
      ],
      { cwd, env },
    );
  const experiments = "evals/journeys/experiments";
  const select = (...files: string[]) => {
    for (const file of files) {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), "changed");
    }
    git("add", ".");
    git("commit", "-qm", "fixture");
    writeFileSync(output, "");
    execFileSync("bash", ["-eo", "pipefail", "-c", script], { cwd, env });
    return readFileSync(output, "utf8").trim();
  };
  try {
    git("init", "-q");
    cpSync(new URL("../journeys/experiments/", import.meta.url), join(cwd, experiments), {
      recursive: true,
    });
    git("add", ".");
    git("commit", "-qm", "base");
    git("branch", "origin/main");
    expect(select("README.md", "skills/.gitignore")).toBe("arms=");
    expect(select(...judgingFiles)).toBe("arms=");
    const entry = "arms=claude-all-skills claude-entry-skills codex-all-skills codex-entry-skills";
    expect(select("skills/ampersand-cli/SKILL.md")).toBe(entry);
    expect(select("skills/ampersand-update-integration/agents/openai.yaml")).toBe(entry);
    expect(select("skills/ampersand/SKILL.md")).toBe(
      "arms=claude-all-skills claude-ampersand claude-entry-skills codex-all-skills codex-ampersand codex-entry-skills",
    );
    expect(select("evals/lib/arm.ts")).toBe("arms=all");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
