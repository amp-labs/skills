import { expect, test } from "vite-plus/test";
import { planTier } from "../lib/tier-plan.ts";

const arms = ["claude-all-skills", "claude-no-skills", "codex-all-skills", "codex-no-skills"];

test("schedules each arm only with the requested models of its agent", () => {
  expect(planTier(arms, ["claude-opus-5-5", "gpt-6-luna", "claude-haiku-5-5"])).toEqual([
    { arm: "claude-all-skills", models: ["claude-opus-5-5", "claude-haiku-5-5"] },
    { arm: "claude-no-skills", models: ["claude-opus-5-5", "claude-haiku-5-5"] },
    { arm: "codex-all-skills", models: ["gpt-6-luna"] },
    { arm: "codex-no-skills", models: ["gpt-6-luna"] },
  ]);
});

test("leaves out arms whose agent runs none of the requested models", () => {
  expect(planTier(arms, ["claude-opus-5-5"])).toEqual([
    { arm: "claude-all-skills", models: ["claude-opus-5-5"] },
    { arm: "claude-no-skills", models: ["claude-opus-5-5"] },
  ]);
});

test("rejects a requested model that no agent supports", () => {
  expect(() => planTier(arms, ["claude-opus-5-5", "claude-opus-9"])).toThrow(
    /Unsupported models: claude-opus-9\./,
  );
});

test("rejects a plan that schedules nothing", () => {
  expect(() => planTier(["codex-all-skills"], ["claude-opus-5-5"])).toThrow(/No arm/);
  expect(() => planTier(arms, [])).toThrow(/No arm/);
});
