import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scenarioVitest = fileURLToPath(new URL("../node_modules/.bin/vitest", import.meta.url));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function verdictsIn(report: unknown): string[] {
  if (!isRecord(report) || !Array.isArray(report.testResults)) return [];
  return report.testResults.flatMap((file: unknown) =>
    isRecord(file) && Array.isArray(file.assertionResults)
      ? file.assertionResults.flatMap((assertion: unknown) =>
          isRecord(assertion) &&
          typeof assertion.title === "string" &&
          typeof assertion.status === "string"
            ? [`${assertion.title}: ${assertion.status}`]
            : [],
        )
      : [],
  );
}

export function runEvalInWorkspace(files: Record<string, string>, resultsJson: string): string[] {
  const workspace = mkdtempSync(join(tmpdir(), "scenario-checks-"));
  symlinkSync(new URL("../node_modules", import.meta.url), join(workspace, "node_modules"), "dir");
  const everyFile = {
    ...files,
    "__agent_eval__/results.json": resultsJson,
    "vitest.config.mjs": "export default { test: { include: ['EVAL.ts'] } };\n",
  };
  for (const [path, content] of Object.entries(everyFile)) {
    mkdirSync(dirname(join(workspace, path)), { recursive: true });
    writeFileSync(join(workspace, path), content);
  }
  spawnSync(scenarioVitest, ["run", "--reporter=json", "--outputFile=report.json"], {
    cwd: workspace,
  });
  const report: unknown = JSON.parse(readFileSync(join(workspace, "report.json"), "utf-8"));
  return verdictsIn(report);
}
