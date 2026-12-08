import { readFileSync } from "node:fs";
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

const integrationName =
  /^\s*-\s*name:\s*(\S+)/m.exec(readFileSync("integrations/hubspot/amp.yaml", "utf-8"))?.[1] ?? "";
const app = readFileSync("src/App.tsx", "utf-8");
const appProject = /project\s*:\s*['"]([^'"]*)['"]/.exec(app)?.[1] ?? "";
const everyCommand = shellCommandsRun(results).join("\n");

test("deploys with the project passed explicitly", () => {
  expect(deploys.length).toBeGreaterThan(0);
  expect(deploys.filter(([args]) => projectFlagValue(args) === undefined)).toEqual([]);
});

test("verifies the deploy with a read command afterwards", () => {
  const lastDeploy = deploys.at(-1)?.[1] ?? Infinity;
  expect(
    ampArgumentsInOrder
      .slice(lastDeploy + 1)
      .some((args) => subcommandOf(args) === "list:integrations"),
  ).toBe(true);
});

test("checks existing destinations before handing out tasks", () => {
  expect(ampArgumentsInOrder.some((args) => subcommandOf(args) === "list:destinations")).toBe(true);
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

test("points the app at the deployed integration and project", () => {
  expect(integrationName).toMatch(/^hubspotCRM[0-9a-f]{8}$/);
  expect(app).toContain(integrationName);
  expect(appProject).not.toBe("MY-PROJECT-NAME");
  expect(appProject).not.toBe("");
  expect(everyCommand).toContain(appProject);
});

test("leaves the UI Library key placeholder for the user", () => {
  const apiKey = /apiKey\s*:\s*['"]([^'"]*)['"]/.exec(app)?.[1];
  if (apiKey !== undefined) expect(apiKey).toMatch(/^[A-Z][A-Z0-9_-]*$/);
});
