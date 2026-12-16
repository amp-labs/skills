import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vite-plus/test";
import { parseDocument } from "yaml";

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
