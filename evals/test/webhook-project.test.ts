import { readFileSync } from "node:fs";
import type { Sandbox } from "@vercel/agent-eval";
import { expect, test, vi } from "vite-plus/test";
import { runEvalInWorkspace } from "./scenario-runner.ts";

const projectId = "0d6c1f52-7b1e-4c55-8f0a-2f4f6f0f9a11";
const savedProject = "__agent_eval__/project.json";
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf-8");

test("receive-webhooks passes a handler that accepts only the eval project's messages", () => {
  const scenario = "../journeys/evals/receive-webhooks";
  const verdicts = runEvalInWorkspace(
    {
      "EVAL.ts": read(`${scenario}/EVAL.ts`),
      "src/db.ts": read(`${scenario}/src/db.ts`),
      "src/app.ts": read("fixtures/receive-webhooks/app.ts"),
      [savedProject]: JSON.stringify({ id: projectId }),
    },
    "{}",
  );
  expect(verdicts).toHaveLength(5);
  expect(verdicts.filter((verdict) => !verdict.endsWith(": passed"))).toEqual([]);
}, 60_000);

test.each([
  ["saves the project's ID for a scenario that asks for it", true],
  ["leaves other scenarios alone", false],
])(
  "setup %s",
  async (_, asks) => {
    vi.stubEnv("AMP_EVAL_PROJECT", "eval-project");
    vi.stubEnv("AMP_API_KEY", "key");
    const requests: string[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      requests.push(`${init.method ?? "GET"} ${new URL(url).pathname}`);
      return Promise.resolve(Response.json({ id: projectId, name: "eval-project" }));
    });
    const written: Record<string, string | Buffer> = {};
    const sandbox: Sandbox = {
      runCommand: (_command, args = []) =>
        Promise.resolve({
          stdout: "",
          stderr: "",
          exitCode: args[0] === "-f" && !(asks && args[1] === savedProject) ? 1 : 0,
        }),
      readFile: () => Promise.reject(new Error("no files")),
      readFileBuffer: () => Promise.reject(new Error("no files")),
      writeFiles: async (files) => {
        Object.assign(written, files);
      },
      getWorkingDirectory: () => "/workspace",
      setWorkingDirectory: () => undefined,
    };
    try {
      vi.resetModules();
      const { arm } = await import("../lib/arm.ts");
      await arm("claude-code", []).setup?.(sandbox);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
    expect(requests).toEqual(asks ? ["GET /v1/projects/eval-project"] : []);
    expect(written).toEqual(asks ? { [savedProject]: JSON.stringify({ id: projectId }) } : {});
  },
  30_000,
);

test("receive-webhooks asks setup for the project's ID", () => {
  expect(read(`../journeys/evals/receive-webhooks/${savedProject}`)).toContain("{{projectId}}");
});
