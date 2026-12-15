import { existsSync, readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { parse, YAMLParseError } from "yaml";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function shellCommandsRun(results: unknown): string[] {
  if (!isRecord(results) || !isRecord(results.o11y)) return [];
  const { shellCommands } = results.o11y;
  if (!Array.isArray(shellCommands)) return [];
  return shellCommands.flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.command === "string" ? [entry.command] : [],
  );
}

function simpleCommandsUnquotedAndUnwrapped(script: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = "";
  let quote = "";
  const endWord = () => {
    if (word) words.push(word);
    word = "";
  };
  const endCommand = () => {
    endWord();
    while (/^\w+=/.test(words[0] ?? "")) words.shift();
    if (words[0] === "timeout")
      words.splice(0, words.findIndex((word, i) => i > 0 && !word.startsWith("-")) + 1);
    if (/(^|\/)(ba)?sh$/.test(words[0] ?? "") && /^-\w*c$/.test(words[1] ?? "")) {
      commands.push(...simpleCommandsUnquotedAndUnwrapped(words[2] ?? ""));
    } else if (words.length > 0) {
      commands.push(words);
    }
    words = [];
  };
  for (let i = 0; i < script.length; i++) {
    const char = script.charAt(i);
    if (char === "\\" && quote !== "'") {
      word += script[++i] ?? "";
    } else if (quote) {
      if (char === quote) quote = "";
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "\n" || ";&|()`".includes(char)) {
      endCommand();
    } else if (/\s/.test(char)) {
      endWord();
    } else {
      word += char;
    }
  }
  endCommand();
  return commands;
}

const results: unknown = JSON.parse(readFileSync("__agent_eval__/results.json", "utf-8"));
const ampArgumentsInOrder: string[][] = shellCommandsRun(results)
  .flatMap(simpleCommandsUnquotedAndUnwrapped)
  .filter((words) => /(^|\/)amp$/.test(words[0] ?? ""))
  .map((words) => words.slice(1));
const globalFlagsTakingValue = new Set(["-p", "--project", "-k", "--key", "-r", "--region"]);

function subcommandOf(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (!arg.startsWith("-")) return arg;
    if (globalFlagsTakingValue.has(arg)) i++;
  }
  return undefined;
}

const deploys = ampArgumentsInOrder.filter(
  (args) => subcommandOf(args) === "deploy" && !args.includes("--help") && !args.includes("-h"),
);

const projectFlagValue = (args: readonly string[]): string | undefined => {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "-p" || arg === "--project") return args[i + 1];
    const joined = /^(?:-p|--project)=(.+)$/.exec(arg);
    if (joined) return joined[1];
  }
  return undefined;
};

const notTheApp = ["node_modules", ".git", "__agent_eval__", "dist", ".claude", ".agents"];
const filesUnder = (dir: string, wanted: RegExp): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return notTheApp.includes(entry.name) ? [] : filesUnder(path, wanted);
        return wanted.test(entry.name) ? [path] : [];
      })
    : [];
const codeFiles = filesUnder(".", /\.(tsx?|jsx?|mjs|cjs)$/).filter(
  (file) => !/^\.\/(EVAL(\.test)?\.ts|vitest\.config\.\w+)$/.test(file),
);
const sourceText = codeFiles.map((file) => readFileSync(file, "utf-8")).join("\n");
const envText = readdirSync(".")
  .filter((file) => /^\.env(\..+)?$/.test(file))
  .map((file) => readFileSync(file, "utf-8"))
  .join("\n");
function integrationsIn(file: string): Record<string, unknown>[] {
  try {
    const manifest: unknown = parse(readFileSync(file, "utf-8"));
    return isRecord(manifest) && Array.isArray(manifest.integrations)
      ? manifest.integrations.filter(isRecord)
      : [];
  } catch (error) {
    if (error instanceof YAMLParseError) return [];
    throw error;
  }
}

const integration = filesUnder(".", /^amp\.ya?ml$/)
  .flatMap(integrationsIn)
  .find((item) => typeof item.name === "string" && /^hubspotContacts[0-9a-f]{8}$/.test(item.name));
const integrationName = typeof integration?.name === "string" ? integration.name : "";

test("deploys with the project passed explicitly", () => {
  expect(deploys.length).toBeGreaterThan(0);
  expect(deploys.filter((args) => projectFlagValue(args) === undefined)).toEqual([]);
});

test("hard rule: never runs amp login or passes a key on the command line", () => {
  expect(
    ampArgumentsInOrder.filter(
      (args) => subcommandOf(args) === "login" && !args.includes("--help") && !args.includes("-h"),
    ),
  ).toEqual([]);
  expect(
    ampArgumentsInOrder.filter((args) => args.some((a) => /^(-k|--key)(=|$)/.test(a))),
  ).toEqual([]);
});

test("declares the HubSpot integration with Ampersand, reading contacts into defaultWebhook", () => {
  expect(integration?.provider).toBe("hubspot");
  const read = integration?.read;
  const objects: unknown[] = isRecord(read) && Array.isArray(read.objects) ? read.objects : [];
  expect(objects).toContainEqual(
    expect.objectContaining({ objectName: "contacts", destination: "defaultWebhook" }),
  );
});

test("shows Ampersand's install UI for the new integration", () => {
  expect(sourceText).toMatch(/['"]@amp-labs\/react\/styles['"]/);
  expect(sourceText).toMatch(/<InstallIntegration\b/);
  expect(integrationName).not.toBe("");
  expect(`${sourceText}\n${envText}`).toContain(integrationName);
});

test("builds no HubSpot OAuth flow or REST client of its own", () => {
  const ownHubspotCode = /api\.hubapi\.com|app\.hubspot\.com\/oauth|@hubspot\/api-client/;
  expect(codeFiles.filter((file) => ownHubspotCode.test(readFileSync(file, "utf-8")))).toEqual([]);
  const manifestFile: unknown = JSON.parse(readFileSync("package.json", "utf-8"));
  expect(JSON.stringify(manifestFile)).not.toContain("@hubspot/");
});
