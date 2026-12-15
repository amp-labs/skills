import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

function preflight(tier: string, env: Record<string, string>, status = 200) {
  return spawnSync(
    process.execPath,
    [
      "--import",
      `data:text/javascript,${encodeURIComponent(`
    globalThis.fetch = async () => {
      process.stdout.write("request");
      return new Response(${status} === 200 ? '[{"name":"defaultWebhook"}]' : "private response", { status: ${status} });
    };
  `)}`,
      "scripts/check-eval-credentials.ts",
      tier,
    ],
    { encoding: "utf8", env, cwd: new URL("../", import.meta.url) },
  );
}

const claude = { ARMS: "claude-ampersand", ANTHROPIC_API_KEY: "test" };
const project = { AMP_API_KEY: "test", AMP_EVAL_PROJECT: "test" };

test("lists missing credentials for the planned agents before making a request", () => {
  const result = preflight("journeys", { ...claude, ARMS: "claude-ampersand codex-ampersand" });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("OPENAI_API_KEY, AMP_EVAL_PROJECT, AMP_API_KEY");
});

test("checks the destination once and keeps the API response private on failure", () => {
  const result = preflight("matrix", { ...claude, ...project }, 401);
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("request");
  expect(result.stderr).toContain("HTTP 401");
  expect(result.stderr).not.toContain("private response");
});

test("checks only the selected agent and skips project access for routing", () => {
  for (const tier of ["routing", "journeys"]) {
    const result = preflight(tier, tier === "routing" ? claude : { ...claude, ...project });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(tier === "routing" ? "" : "request");
  }
});
