import { ensureEvalDestination } from "../lib/project.ts";

const arms = process.env.ARMS?.split(/\s+/).filter(Boolean) ?? [];
const routing = process.argv[2] === "routing";
const required = new Set<string>(
  arms.map((arm) => (arm.startsWith("codex-") ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY")),
);
if (!routing) {
  required.add("AMP_EVAL_PROJECT");
  required.add("AMP_API_KEY");
}
const missing = [...required].filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  process.stderr.write(`::error::Set ${missing.join(", ")} in the evals environment.\n`);
  process.exit(1);
}
if (!routing) {
  try {
    await ensureEvalDestination();
  } catch (error) {
    const status =
      error instanceof Error
        ? error.message.match(/^(?:GET|POST) \/destinations: (\d{3})\b/)?.[1]
        : undefined;
    process.stderr.write(
      `::error::Could not prepare the eval destination${status ? ` (HTTP ${status})` : ""}. Check AMP_API_KEY, AMP_EVAL_PROJECT and project access.\n`,
    );
    process.exitCode = 1;
  }
}
