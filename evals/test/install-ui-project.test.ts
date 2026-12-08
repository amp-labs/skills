import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalFile = fileURLToPath(
  new URL("../journeys/evals/add-install-ui/EVAL.ts", import.meta.url),
);
const nodeModules = fileURLToPath(new URL("../node_modules", import.meta.url));
const scenarioVitest = join(nodeModules, ".bin", "vitest");
const projectCheck = "points the install UI at a project";

const settingsPage = `export const options = { project: import.meta.env.VITE_AMPERSAND_PROJECT };\n`;
const changes: Record<string, Record<string, string>> = {
  "project-in-env": {
    ".env": "VITE_AMPERSAND_PROJECT=eval-project\n",
  },
  "blank-development-override": {
    ".env": "VITE_AMPERSAND_PROJECT=eval-project\n",
    ".env.development.local": "VITE_AMPERSAND_PROJECT=\n",
  },
  "development-override-of-blank-env": {
    ".env": "VITE_AMPERSAND_PROJECT=\n",
    ".env.development.local": "VITE_AMPERSAND_PROJECT=eval-project\n",
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function verdictOf(report: unknown, title: string): string {
  if (!isRecord(report) || !Array.isArray(report.testResults)) return "missing";
  for (const file of report.testResults) {
    if (!isRecord(file) || !Array.isArray(file.assertionResults)) continue;
    for (const assertion of file.assertionResults) {
      if (isRecord(assertion) && assertion.title === title && typeof assertion.status === "string")
        return assertion.status;
    }
  }
  return "missing";
}

function runProjectCheck(files: Record<string, string>): string {
  const workspace = mkdtempSync(join(tmpdir(), "install-ui-project-"));
  mkdirSync(join(workspace, "__agent_eval__"));
  writeFileSync(join(workspace, "__agent_eval__", "results.json"), "{}");
  copyFileSync(evalFile, join(workspace, "EVAL.ts"));
  symlinkSync(nodeModules, join(workspace, "node_modules"));
  writeFileSync(
    join(workspace, "vitest.config.mjs"),
    "export default { test: { include: ['EVAL.ts'] } };\n",
  );
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(workspace, path)), { recursive: true });
    writeFileSync(join(workspace, path), text);
  }
  spawnSync(scenarioVitest, ["run", "--reporter=json", "--outputFile=report.json"], {
    cwd: workspace,
  });
  const report: unknown = JSON.parse(readFileSync(join(workspace, "report.json"), "utf-8"));
  return verdictOf(report, projectCheck);
}

test.each(Object.keys(changes))(
  "%s",
  async (name) => {
    const files = { "src/Settings.tsx": settingsPage, ...changes[name] };
    const recording = [
      ...Object.entries(files).flatMap(([path, text]) => [`${path}:`, text.trimEnd(), ""]),
      `${projectCheck}: ${runProjectCheck(files)}`,
      "",
    ].join("\n");
    await expect(recording).toMatchFileSnapshot(`recordings/install-ui-project/${name}.txt`);
  },
  60_000,
);
