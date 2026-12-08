import { type Agent, modelsByAgent } from "./models.ts";

export type ScheduledArm = { arm: string; models: string[] };

const agentOfArm = (arm: string): Agent => (arm.startsWith("codex-") ? "codex" : "claude-code");

export const scheduledModels = (arm: string, models: string[]): string[] =>
  models.filter((model) => modelsByAgent[agentOfArm(arm)].includes(model));

export function planTier(arms: string[], models: string[]): ScheduledArm[] {
  const supported = Object.values(modelsByAgent).flat();
  const unsupported = models.filter((model) => !supported.includes(model));
  if (unsupported.length > 0)
    throw new Error(
      `Unsupported models: ${unsupported.join(", ")}. Choose from ${supported.join(", ")}.`,
    );
  const plan = arms.flatMap((arm) => {
    const scheduled = scheduledModels(arm, models);
    return scheduled.length > 0 ? [{ arm, models: scheduled }] : [];
  });
  if (plan.length === 0)
    throw new Error(`No arm of ${arms.join(", ")} runs any of the models: ${models.join(", ")}.`);
  return plan;
}
