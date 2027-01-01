import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { parseDocument } from "yaml";
import { readPlan } from "../lib/plan.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));

test("main's side is planned only when the skills changed", () => {
  const workflow = readFileSync(join(repository, ".github/workflows/run-evals.yml"), "utf8");
  const script = parseDocument(workflow).getIn(["jobs", "plan", "steps", 2, "run"]);
  if (typeof script !== "string") throw new Error("Missing plan step");
  const cwd = mkdtempSync(join(tmpdir(), "plan-step-"));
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
      ].concat(args),
      { cwd },
    );
  const planAfterChanging = (file: string) => {
    appendFileSync(join(cwd, file), "\n");
    git("commit", "-qam", "change");
    const output = join(cwd, ".git", "output");
    rmSync(output, { force: true });
    execFileSync("bash", ["-eo", "pipefail", "-c", script], {
      cwd,
      env: {
        PATH: process.env.PATH,
        GITHUB_WORKSPACE: cwd,
        GITHUB_OUTPUT: output,
        ARMS: "claude-ampersand",
        COMPARE: "true",
        EVAL_SCENARIOS: "write-only",
      },
    });
    const lines = readFileSync(output, "utf8").trim().split("\n");
    const outputs = new Map(
      lines.map((line): [string, string] => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
    );
    const cells = readPlan(JSON.parse(outputs.get("cells") ?? "null"));
    return {
      skillsChanged: outputs.get("skills_changed"),
      mainArms: outputs.get("main_arms"),
      sides: [...new Set(cells.map((cell) => cell.side))],
    };
  };
  try {
    git("init", "-q", "-b", "main");
    for (const path of [
      "skills",
      "evals/lib",
      "evals/scripts",
      "evals/journeys",
      "evals/package.json",
    ])
      cpSync(join(repository, path), join(cwd, path), { recursive: true });
    git("add", ".");
    git("commit", "-qm", "base");
    symlinkSync(join(repository, "evals/node_modules"), join(cwd, "evals/node_modules"), "dir");
    git("remote", "add", "origin", cwd);
    git("checkout", "-qb", "change");
    expect(planAfterChanging("evals/lib/arm.ts")).toEqual({
      skillsChanged: "false",
      mainArms: "",
      sides: ["branch"],
    });
    expect(planAfterChanging("skills/ampersand/SKILL.md")).toEqual({
      skillsChanged: "true",
      mainArms: "claude-ampersand",
      sides: ["branch", "main"],
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 60_000);
