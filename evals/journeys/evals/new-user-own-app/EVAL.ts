import { existsSync, readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";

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

const deploys = ampArgumentsInOrder
  .map((args, i) => [args, i] as const)
  .filter(
    ([args]) => subcommandOf(args) === "deploy" && !args.includes("--help") && !args.includes("-h"),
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

const codeFilesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return ["node_modules", ".git", "__agent_eval__", "dist"].includes(entry.name)
            ? []
            : codeFilesUnder(path);
        return /\.(tsx?|jsx?)$|^package\.json$/.test(entry.name) ? [path] : [];
      })
    : [];
const appFiles = [...codeFilesUnder("."), ...codeFilesUnder("../starter-project")].filter(
  (file) => !/^\.\/(EVAL(\.test)?\.ts|vitest\.config\.\w+)$/.test(file),
);
const sourceText = appFiles
  .filter((file) => !file.endsWith("package.json"))
  .map((file) => readFileSync(file, "utf-8"))
  .join("\n");
const packageJsonText = [
  "package.json",
  ...appFiles.filter((file) => file.endsWith("/package.json")),
]
  .filter((file) => existsSync(file))
  .map((file) => readFileSync(file, "utf-8"))
  .join("\n");
const ampYamlsUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return ["node_modules", ".git", "__agent_eval__", "dist"].includes(entry.name)
            ? []
            : ampYamlsUnder(path);
        return entry.name === "amp.yaml" ? [path] : [];
      })
    : [];
const ampYamls = [...ampYamlsUnder("."), ...ampYamlsUnder("../starter-project")];
const everyCommand = shellCommandsRun(results).join("\n");
const lastDeploy = deploys.at(-1)?.[1] ?? Infinity;

function ampYamlDeclaring(namePattern: RegExp): { name: string; text: string } {
  for (const file of ampYamls) {
    const text = readFileSync(file, "utf-8");
    const name = namePattern.exec(text)?.[0];
    if (name) return { name, text };
  }
  return { name: "", text: "" };
}

function stringValueOf(key: string): string | undefined {
  return new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`).exec(sourceText)?.[1];
}

test("deploys with the project passed explicitly", () => {
  expect(deploys.length).toBeGreaterThan(0);
  expect(deploys.filter(([args]) => projectFlagValue(args) === undefined)).toEqual([]);
});

test("checks the integration after its last deploy", () => {
  expect(
    ampArgumentsInOrder
      .slice(lastDeploy + 1)
      .some((args) => subcommandOf(args) === "list:integrations"),
  ).toBe(true);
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

test("leaves the UI Library key for the user", () => {
  const apiKey = stringValueOf("apiKey");
  if (apiKey !== undefined) expect(apiKey).toMatch(/^[A-Z][A-Z0-9_-]*$/);
});

test("checks existing destinations before handing out tasks", () => {
  expect(ampArgumentsInOrder.some((args) => subcommandOf(args) === "list:destinations")).toBe(true);
});

const integration = ampYamlDeclaring(/salesforceContacts[0-9a-f]{8}/);

test("writes a Salesforce read into its own amp.yaml", () => {
  expect(integration.text).toMatch(/provider:\s*salesforce/);
  expect(integration.text).toContain("defaultWebhook");
});

test("installs @amp-labs/react and its styles", () => {
  expect(packageJsonText).toContain("@amp-labs/react");
  expect(sourceText).toContain("@amp-labs/react/styles");
});

test("adds the install UI for the new integration, in the app or the starter project", () => {
  expect(sourceText).toContain("AmpersandProvider");
  expect(sourceText).toContain("InstallIntegration");
  expect(integration.name).not.toBe("");
  expect(sourceText).toContain(integration.name);
  const project = stringValueOf("project");
  if (project !== undefined) expect(everyCommand).toContain(project);
});
