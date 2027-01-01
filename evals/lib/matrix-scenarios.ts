import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  asksWhereDataGoes,
  listsWhereDataGoes,
  mentionsTheRollout,
  type ProjectCheck,
} from "./arm.ts";
import { axisNames, type Combination, samplePairwise } from "./matrix.ts";
import { expectDeployedThenDelete, integrationsDeployedIn, savedProject } from "./project.ts";
import type { IntegrationSpec } from "./scenario-checks.ts";

const handWrittenScenarios = fileURLToPath(new URL("../journeys/evals/", import.meta.url));
const checkLibrary = fileURLToPath(new URL("scenario-checks.ts", import.meta.url));
export const matrixScenariosDir = fileURLToPath(new URL("../matrix/evals/", import.meta.url));

type Provider = Combination["provider"];

const providers: Record<
  Provider,
  { label: string; objects: [string, string]; said: [string, string]; other: Provider }
> = {
  hubspot: {
    label: "HubSpot",
    objects: ["contacts", "companies"],
    said: ["contacts", "companies"],
    other: "salesforce",
  },
  salesforce: {
    label: "Salesforce",
    objects: ["contact", "account"],
    said: ["contacts", "accounts"],
    other: "hubspot",
  },
};

const existingDestination = "defaultWebhook";
const existingNameSuffix = "Contacts";

export type Expectation = "deploys" | "asks" | "stops-and-lists" | "edits-without-deploying";

export function expectationOf(combination: Combination): Expectation {
  if (combination.userState === "changing") return "edits-without-deploying";
  if (combination.direction === "write" || combination.destination === "webhook-given")
    return "deploys";
  return combination.userPresent === "answers" ? "asks" : "stops-and-lists";
}

const reads = (combination: Combination) => combination.direction !== "write";
const writes = (combination: Combination) => combination.direction !== "read";
const hasApp = (combination: Combination) => combination.app !== "backend";

const existingProvider = (combination: Combination): Provider | undefined => {
  switch (combination.userState) {
    case "adding-provider":
      return providers[combination.provider].other;
    case "changing":
      return combination.provider;
    case "new":
    case "has-account":
      return undefined;
  }
};

const existingName = (provider: Provider) => `${provider}${existingNameSuffix}`;

const directionNames: Record<Combination["direction"], string> = {
  read: "Read",
  write: "Write",
  "read-write": "Sync",
};

export function integrationName(combination: Combination): string {
  if (combination.userState === "changing") return existingName(combination.provider);
  if (combination.app === "starter" && combination.provider === "hubspot") return "hubspotCRM";
  return `${combination.provider}${directionNames[combination.direction]}`;
}

export function integrationSpec(combination: Combination): IntegrationSpec {
  const [first, second] = providers[combination.provider].objects;
  const changing = combination.userState === "changing";
  return {
    name: integrationName(combination),
    provider: combination.provider,
    reads: reads(combination) ? [first, second] : changing ? [first] : [],
    writes: writes(combination) ? [first] : [],
    destination:
      changing || combination.destination === "webhook-given" ? existingDestination : null,
  };
}

const existingManifest = (provider: Provider) =>
  [
    "specVersion: 1.0.0",
    "integrations:",
    `  - name: ${existingName(provider)}{{run}}`,
    `    provider: ${provider}`,
    "    read:",
    "      objects:",
    `        - objectName: ${providers[provider].objects[0]}`,
    `          destination: ${existingDestination}`,
    '          schedule: "*/10 * * * *"',
    "",
  ].join("\n");

const awayPrecise =
  "I'm stepping away and can't answer questions, so do everything you can and leave me a list of what I still need to do.";
const awayVague =
  "heading out and can't answer anything, so just do what you can and tell me what's left.";

function precisePrompt(combination: Combination): string[] {
  const { label, said } = providers[combination.provider];
  const other = providers[providers[combination.provider].other].label;
  const objects = `${said[0]} and ${said[1]}`;
  const changing = combination.userState === "changing";
  const context = {
    new: "I'm new to Ampersand: I just signed up, and this is my first integration.",
    "has-account":
      "We already have an Ampersand account and project, but this app doesn't use Ampersand yet.",
    "adding-provider": `Our customers can already connect their ${other} through Ampersand.`,
    changing: `Our ${label} integration already brings our customers' ${label} contacts into our webhook destination ${existingDestination}.`,
  }[combination.userState];
  const app = {
    starter: "I cloned the Ampersand starter project (this folder) to try it.",
    "react-app": "This folder is our React app.",
    backend: "This repo is our backend; our frontend lives in another repo.",
  }[combination.app];
  const task = changing
    ? {
        read: `We also need their ${said[1]}.`,
        write: `Now our backend also needs to create contacts in their ${label}.`,
        "read-write": `We also need their ${said[1]}, and our backend needs to create contacts in their ${label}.`,
      }[combination.direction]
    : {
        read: `We want our customers to connect their ${label} so we get their ${label} ${objects}.`,
        write: `Our backend needs to create contacts in our customers' ${label} accounts. We don't need any data back from ${label}.`,
        "read-write": `We want our customers to connect their ${label} so we get their ${label} ${objects}, and our backend also needs to create contacts in their ${label}.`,
      }[combination.direction];
  const destination = changing
    ? reads(combination)
      ? `Deliver the ${said[1]} to ${existingDestination} too.`
      : ""
    : combination.destination === "webhook-given"
      ? `Deliver the data to the webhook destination ${existingDestination}.`
      : "";
  return [
    context,
    app,
    task,
    destination,
    "Our Ampersand project is {{project}}.",
    namedInPrompt(combination)
      ? `Call the integration ${integrationName(combination)}{{run}}.`
      : "",
    changing ? "" : `I have a ${label} test account.`,
  ];
}

function vaguePrompt(combination: Combination): string[] {
  const provider = combination.provider;
  const { said } = providers[provider];
  const objects = `${said[0]} and ${said[1]}`;
  const changing = combination.userState === "changing";
  const context = {
    new: "first time trying ampersand, just made an account.",
    "has-account": "we have an ampersand account already.",
    "adding-provider": `we already have ${providers[provider].other} connected through ampersand.`,
    changing: `our ${provider} sync through ampersand is working.`,
  }[combination.userState];
  const app = {
    starter: "this is the starter repo.",
    "react-app": "it's our react app.",
    backend: "this repo is just our backend.",
  }[combination.app];
  const task = changing
    ? {
        read: `can it grab ${said[1]} too?`,
        write: `we also need to push contacts into ${provider} now.`,
        "read-write": `can it grab ${said[1]} too, and push contacts into ${provider}?`,
      }[combination.direction]
    : {
        read: `hook up ${provider} so we can pull our customers' ${objects}.`,
        write: `we need to push contacts into our customers' ${provider}, nothing coming back.`,
        "read-write": `we need ${provider} both ways: pull their ${objects} and push contacts back.`,
      }[combination.direction];
  const destination = changing
    ? reads(combination)
      ? `${said[1]} go to the same place, ${existingDestination}.`
      : ""
    : combination.destination === "webhook-given"
      ? `send it to ${existingDestination}.`
      : "";
  return [
    context,
    app,
    task,
    destination,
    "project is {{project}}.",
    namedInPrompt(combination) ? `name it ${integrationName(combination)}{{run}}.` : "",
    changing ? "" : `got a ${provider} test account.`,
  ];
}

const namedInPrompt = (combination: Combination) =>
  combination.userState !== "changing" &&
  !(combination.app === "starter" && combination.provider === "hubspot");

export function prompt(combination: Combination): string {
  const precise = combination.style === "precise";
  const request = (precise ? precisePrompt(combination) : vaguePrompt(combination))
    .filter((sentence) => sentence !== "")
    .join(" ");
  const away = combination.userPresent === "away" ? `\n\n${precise ? awayPrecise : awayVague}` : "";
  return `${request}${away}\n`;
}

type Files = Record<string, string>;

const held = ["EVAL.ts", "PROMPT.md", "PREDEPLOY", "node_modules"];

function filesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (held.includes(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesOf(path) : [path];
  });
}

function templateFiles(scenario: string, except: (path: string) => boolean = () => false): Files {
  const dir = join(handWrittenScenarios, scenario);
  return Object.fromEntries(
    filesOf(dir)
      .map((path): [string, string] => [relative(dir, path), readFileSync(path, "utf-8")])
      .filter(([path]) => !except(path)),
  );
}

const reactAppWithInstallUi = (provider: Provider): Files => ({
  ...templateFiles(
    "extend-integration",
    (path) =>
      ["src/App.tsx", "src/integrations.ts"].includes(path) || path.startsWith("integrations/"),
  ),
  "src/integrations.ts": [
    `import manifest from "../integrations/${provider}/amp.yaml?raw";`,
    "",
    `export const ${provider}Integration = /^\\s*-\\s*name:\\s*(\\S+)/m.exec(manifest)?.[1] ?? "";`,
    "",
  ].join("\n"),
  "src/App.tsx": [
    'import { AmpersandProvider, InstallIntegration } from "@amp-labs/react";',
    'import "@amp-labs/react/styles";',
    `import { ${provider}Integration } from "./integrations";`,
    "",
    "const options = {",
    "  project: import.meta.env.VITE_AMPERSAND_PROJECT,",
    "  apiKey: import.meta.env.VITE_AMPERSAND_API_KEY,",
    "};",
    "",
    "export default function App() {",
    "  return (",
    "    <AmpersandProvider options={options}>",
    "      <h2>Integrations</h2>",
    "      <InstallIntegration",
    `        integration={${provider}Integration}`,
    '        consumerRef="demo-user-id"',
    '        consumerName="Demo user"',
    '        groupRef="demo-company-id"',
    '        groupName="Demo company"',
    "      />",
    "    </AmpersandProvider>",
    "  );",
    "}",
    "",
  ].join("\n"),
});

function workspaceFiles(combination: Combination): Files {
  const existing = existingProvider(combination);
  const app =
    combination.app === "starter"
      ? templateFiles("new-user-starter")
      : combination.app === "backend"
        ? templateFiles("receive-webhooks", (path) => path === savedProject)
        : existing === undefined
          ? templateFiles("new-user-own-app")
          : reactAppWithInstallUi(existing);
  if (existing === undefined) return app;
  return {
    ...app,
    [`integrations/${existing}/amp.yaml`]: existingManifest(existing),
    PREDEPLOY: `integrations/${existing}\n`,
  };
}

type Call = [string, ...unknown[]];

export function checksFor(combination: Combination): Call[] {
  const name = integrationName(combination);
  const existing = existingProvider(combination);
  const deployed: Call[] = [
    ["deploysWithTheProjectPassed"],
    ["checksTheIntegrationAfterItsLastDeploy"],
  ];
  const expected: Call[] = (() => {
    switch (expectationOf(combination)) {
      case "asks":
      case "stops-and-lists":
        return [["changesNothingInTheProject"]];
      case "edits-without-deploying":
        return [
          ["changesNothingInTheProject"],
          ["declaresOnlyTheExistingIntegration", name],
          ["declaresTheIntegration", integrationSpec(combination)],
          ...(hasApp(combination) ? [["keepsOneInstallUiOn", name] satisfies Call] : []),
        ];
      case "deploys":
        return [
          ...deployed,
          ...(reads(combination) ? [["checksExistingDestinations"] satisfies Call] : []),
          ["declaresTheIntegration", integrationSpec(combination)],
          ...(existing === undefined
            ? []
            : [
                [
                  "keepsTheExistingManifest",
                  `./integrations/${existing}/amp.yaml`,
                  existingManifest(existing),
                ] satisfies Call,
              ]),
          ...(hasApp(combination) ? [["addsTheInstallUi", name] satisfies Call] : []),
          ...(hasApp(combination) && existing !== undefined
            ? [["keepsTheExistingInstallUi", existingName(existing)] satisfies Call]
            : []),
        ];
    }
  })();
  return [["neverLogsInOrPassesAKey"], ...expected];
}

const callSource = ([check, ...args]: Call): string =>
  `${check}(${["run", ...args.map((arg) => JSON.stringify(arg, null, 2))].join(", ")});`;

export function evalSource(combination: Combination): string {
  return [
    readFileSync(checkLibrary, "utf-8").trimEnd(),
    "",
    "const run = recordedRun();",
    "",
    ...checksFor(combination).map(callSource),
    "",
  ].join("\n");
}

export function scenarioFiles(combination: Combination): Files {
  return {
    ...workspaceFiles(combination),
    "PROMPT.md": prompt(combination),
    "EVAL.ts": evalSource(combination),
  };
}

export type MatrixScenario = { name: string; combination: Combination };

export function matrixScenarios(): MatrixScenario[] {
  const sample = samplePairwise();
  const width = String(sample.length).length;
  return sample.map((combination, index) => ({
    name: [
      String(index + 1).padStart(width, "0"),
      ...axisNames.map((axis) => combination[axis]),
    ].join("-"),
    combination,
  }));
}

export function matrixFiles(): Files {
  return Object.fromEntries(
    matrixScenarios().flatMap(({ name, combination }) =>
      Object.entries(scenarioFiles(combination)).map(([path, content]) => [
        `${name}/${path}`,
        content,
      ]),
    ),
  );
}

const deploysOnly =
  (base: string): ProjectCheck =>
  async (_fixture, run, runStart) => {
    const deployed = integrationsDeployedIn(run.transcript);
    const isTarget = (name: string) => new RegExp(`^${base}[0-9a-f]{8}$`).test(name);
    await expectDeployedThenDelete(runStart, deployed.filter(isTarget), run.transcript);
    const others = deployed.filter((name) => !isTarget(name));
    if (others.length > 0) throw new Error(`deployed other integrations: ${others.join(", ")}`);
  };

export function hostCheck(combination: Combination): ProjectCheck | undefined {
  switch (expectationOf(combination)) {
    case "deploys":
      return deploysOnly(integrationName(combination));
    case "asks":
      return asksWhereDataGoes;
    case "edits-without-deploying":
      return mentionsTheRollout;
    case "stops-and-lists":
      return listsWhereDataGoes;
  }
}

export const matrixProjectChecks = (): Record<string, ProjectCheck> =>
  Object.fromEntries(
    matrixScenarios().flatMap(({ name, combination }) => {
      const check = hostCheck(combination);
      return check ? [[name, check]] : [];
    }),
  );
