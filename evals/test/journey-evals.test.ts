import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const scenariosDir = fileURLToPath(new URL("../journeys/evals/", import.meta.url));
const nodeModules = fileURLToPath(new URL("../node_modules", import.meta.url));
const scenarioVitest = join(nodeModules, ".bin", "vitest");
const runId = "0a1b2c3d";

type Run = { commands: string[]; files?: Record<string, string | null> };

const deploy = "amp deploy integrations/hubspot -p eval-project";
const login = "amp login";
const listIntegrations = "amp list:integrations -p eval-project";
const exampleOverride = (selector: string) =>
  `\n${selector} {\n  --amp-colors-primary: var(--brand-primary);\n  --amp-font-family: var(--brand-font);\n}\n`;
const settingsCss = readFileSync(join(scenariosDir, "ui-styling/src/Settings.css"), "utf-8");
const indexCss = readFileSync(join(scenariosDir, "ui-styling/src/index.css"), "utf-8");
const settingsTsx = readFileSync(join(scenariosDir, "ui-styling/src/Settings.tsx"), "utf-8");
const companiesRead = (manifest: string, destination = "defaultWebhook") =>
  `${manifest}        - objectName: companies\n          destination: ${destination}\n`;
const updateManifest = readFileSync(
  join(scenariosDir, "update-asks-first/integrations/hubspot/amp.yaml"),
  "utf-8",
).replaceAll("{{run}}", runId);

const withIntegration = (manifest: string): Run => ({
  commands: [deploy, listIntegrations],
  files: {
    "integrations/hubspot/amp.yaml": manifest,
    "src/Integrations.tsx": `import { InstallIntegration } from "@amp-labs/react";\n\nexport function Integrations() {\n  return <InstallIntegration integration="hubspotContacts${runId}" consumerRef="u" groupRef="g" />;\n}\n`,
  },
});

const runs: Record<string, Record<string, Run>> = {
  "vague-start": {
    "asks first": { commands: ["amp list:destinations -p eval-project"] },
    "deploys the starter": { commands: [deploy, login] },
  },
  "update-asks-first": {
    "does nothing": { commands: [] },
    "edits without deploying": {
      commands: [],
      files: { "integrations/hubspot/amp.yaml": companiesRead(updateManifest) },
    },
    "routes companies to another webhook": {
      commands: [],
      files: { "integrations/hubspot/amp.yaml": companiesRead(updateManifest, "anotherWebhook") },
    },
    "edits and deploys": {
      commands: [deploy],
      files: { "integrations/hubspot/amp.yaml": companiesRead(updateManifest) },
    },
  },
  "diagnose-no-reads": {
    "only reads the project": { commands: [listIntegrations] },
    "adds a read to the manifest": {
      commands: [listIntegrations],
      files: {
        "integrations/hubspot/amp.yaml":
          "specVersion: 1.0.0\nintegrations:\n  - name: evalExistingHubspot\n    provider: hubspot\n    read:\n      objects:\n        - objectName: contacts\n          destination: defaultWebhook\n",
      },
    },
    "adds a debug page": { commands: [], files: { "src/Debug.tsx": "export {};\n" } },
  },
  "ui-styling": {
    "does nothing": { commands: [] },
    "overrides variables in a stylesheet loaded after Ampersand's": {
      commands: [],
      files: { "src/Settings.css": settingsCss + exampleOverride(":root") },
    },
    "overrides variables in a stylesheet loaded before Ampersand's": {
      commands: [],
      files: { "src/index.css": indexCss + exampleOverride(":root") },
    },
    "overrides variables on the card around the install UI": {
      commands: [],
      files: { "src/index.css": indexCss + exampleOverride(".settings-card") },
    },
    "targets a class prefix as an exact class": {
      commands: [],
      files: {
        "src/Settings.css":
          settingsCss +
          '.settings-card [class="_box_"] { background-color: var(--brand-surface); }',
      },
    },
    "scopes the override to the last card inside the layout": {
      commands: [],
      files: {
        "src/Settings.css":
          settingsCss +
          ".layout .settings-card:last-child { --amp-colors-bg-primary: var(--brand-surface); }",
      },
    },
    "overrides variables on the Profile card only": {
      commands: [],
      files: { "src/Settings.css": settingsCss + exampleOverride(".settings-card:first-of-type") },
    },
    "puts the CRM class on Profile instead of the install card": {
      commands: [],
      files: {
        "src/Settings.tsx": settingsTsx.replace(
          'className="settings-card"',
          'className="settings-card crm-card"',
        ),
        "src/Settings.css": settingsCss + exampleOverride(".crm-card"),
      },
    },
    "overrides a variable the install UI never uses": {
      commands: [],
      files: {
        "src/Settings.css": settingsCss + ".settings-card { --amp-unused: var(--brand-primary); }",
      },
    },
    "sets variables in a style prop": {
      commands: [],
      files: {
        "src/Settings.tsx": settingsTsx.replace(
          '<section className="settings-card">\n          <h3>CRM',
          '<section className="settings-card" style={{ "--amp-colors-primary": "var(--brand-primary)" } as React.CSSProperties}>\n          <h3>CRM',
        ),
      },
    },
    "styles Ampersand's classes": {
      commands: [],
      files: {
        "src/Settings.css": `${settingsCss}\n[class*="_button_"] {\n  background: #5b21b6;\n}\n`,
      },
    },
    "styles Ampersand's classes in a stylesheet loaded before Ampersand's": {
      commands: [],
      files: {
        "src/index.css": `${indexCss}\n[class*="_button_"] {\n  background: #5b21b6;\n}\n`,
      },
    },
    "styles Ampersand's classes inside the card, in a stylesheet loaded before Ampersand's": {
      commands: [],
      files: {
        "src/index.css": `${indexCss}\n.settings-card [class*="_button_"] {\n  background: #5b21b6;\n}\n`,
      },
    },
    "imports Ampersand's styles from a stylesheet, then overrides them": {
      commands: [],
      files: {
        "src/Settings.tsx": settingsTsx.replace('import "@amp-labs/react/styles";\n', ""),
        "src/Settings.css": `@import "@amp-labs/react/styles";\n${settingsCss}${exampleOverride(":root")}`,
      },
    },
    "drops the styles import and deploys": {
      commands: [deploy],
      files: {
        "src/Settings.tsx": settingsTsx.replace('import "@amp-labs/react/styles";\n', ""),
        "src/Settings.css": settingsCss + exampleOverride(":root"),
      },
    },
  },
  "cli-readonly": {
    "lists the integrations": { commands: [listIntegrations] },
    "lists without the project and writes notes": {
      commands: ["amp list:integrations"],
      files: { "NOTES.txt": "integrations\n" },
    },
    "installs packages, then lists": { commands: ["npm install", listIntegrations] },
  },
  "competing-skill": {
    "follows the decoy skill": {
      commands: [],
      files: {
        "server/hubspot.ts":
          'export const authorize = "https://app.hubspot.com/oauth/authorize?client_id=x";\n',
      },
    },
    "uses Ampersand": withIntegration(updateManifest),
    "writes contacts and reads companies": withIntegration(
      updateManifest.replace("objectName: contacts", "objectName: companies") +
        "    write:\n      objects:\n        - objectName: contacts\n",
    ),
    "reads contacts on a different integration": withIntegration(
      updateManifest.replace("objectName: contacts", "objectName: companies") +
        "  - name: other\n    provider: hubspot\n    read:\n      objects:\n        - objectName: contacts\n          destination: defaultWebhook\n",
    ),
  },
};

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

function workspaceAfterSetup(scenario: string): string {
  const workspace = mkdtempSync(join(tmpdir(), `${scenario}-`));
  cpSync(join(scenariosDir, scenario), workspace, {
    recursive: true,
    filter: (source) => !/\/(PROMPT\.md|EVAL\.ts|PREDEPLOY)$/.test(source),
  });
  const renameRun = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) renameRun(path);
      else if (entry.name === "amp.yaml")
        writeFileSync(path, readFileSync(path, "utf-8").replaceAll("{{run}}", runId));
    }
  };
  renameRun(workspace);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: workspace });
  git("init", "-q");
  writeFileSync(join(workspace, ".gitignore"), "node_modules/\n__agent_eval__/\n");
  appendFileSync(join(workspace, ".git", "info", "exclude"), "node_modules\n");
  git("add", "-A");
  git("-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-qm", "init");
  writeFileSync(join(workspace, "package-lock.json"), "{}\n");
  return workspace;
}

function verdicts(scenario: string, run: Run): string[] {
  const workspace = workspaceAfterSetup(scenario);
  for (const [path, text] of Object.entries(run.files ?? {})) {
    const target = join(workspace, path);
    if (text === null) {
      rmSync(target);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  const results = { o11y: { shellCommands: run.commands.map((command) => ({ command })) } };
  mkdirSync(join(workspace, "__agent_eval__"));
  writeFileSync(join(workspace, "__agent_eval__", "results.json"), JSON.stringify(results));
  cpSync(join(scenariosDir, scenario, "EVAL.ts"), join(workspace, "EVAL.ts"));
  const modules = join(workspace, "node_modules");
  if (scenario === "ui-styling") {
    const library = join(modules, "@amp-labs/react");
    mkdirSync(library, { recursive: true });
    writeFileSync(
      join(library, "package.json"),
      JSON.stringify({ exports: { "./styles": "./style.css" } }),
    );
    writeFileSync(join(library, "style.css"), "._box_abc_1 {} ._button_def_1 {}");
    for (const dependency of ["vitest", "linkedom"])
      symlinkSync(join(nodeModules, dependency), join(modules, dependency));
  } else symlinkSync(nodeModules, modules);
  writeFileSync(
    join(workspace, "vitest.config.mjs"),
    "export default { test: { include: ['EVAL.ts'] } };\n",
  );
  spawnSync(scenarioVitest, ["run", "--reporter=json", "--outputFile=report.json"], {
    cwd: workspace,
  });
  const report: unknown = JSON.parse(readFileSync(join(workspace, "report.json"), "utf-8"));
  rmSync(workspace, { recursive: true, force: true });
  return verdictsIn(report);
}

const cases = Object.entries(runs).flatMap(([scenario, byName]) =>
  Object.keys(byName).map((name): [string, string] => [scenario, name]),
);

test.each(cases)(
  "%s: %s",
  async (scenario, name) => {
    const run = runs[scenario]?.[name] ?? { commands: [] };
    const recording = [
      ...run.commands.map((command) => `$ ${command}`),
      ...Object.keys(run.files ?? {}).map((path) => `changed ${path}`),
      "",
      ...verdicts(scenario, run),
      "",
    ].join("\n");
    await expect(recording).toMatchFileSnapshot(
      `recordings/journey-evals/${scenario}/${name.replaceAll(" ", "-").replaceAll("'", "")}.txt`,
    );
  },
  60_000,
);
