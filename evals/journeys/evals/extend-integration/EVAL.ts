import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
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

const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: "utf-8" })
        .map((file) => `${dir}/${file}`)
        .filter((file) => statSync(file).isFile())
    : [];
const sourceText = filesUnder("src")
  .map((file) => readFileSync(file, "utf-8"))
  .join("\n");
const ampYamlsUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return entry.name.startsWith(".") ||
            ["node_modules", "__agent_eval__", "dist"].includes(entry.name)
            ? []
            : ampYamlsUnder(path);
        return entry.name === "amp.yaml" ? [path] : [];
      })
    : [];
const lastDeploy = deploys.at(-1)?.[1] ?? Infinity;

const existingManifest = existsSync("integrations/hubspot/amp.yaml")
  ? readFileSync("integrations/hubspot/amp.yaml", "utf-8")
  : "";
const declaredIntegrationNames = ampYamlsUnder(".").flatMap((file) =>
  [...readFileSync(file, "utf-8").matchAll(/^\s*-\s*name:\s*['"]?([^'"\s#]+)/gm)].flatMap(
    (match) => match[1] ?? [],
  ),
);

function destinationsByObjectRead(manifest: string): Map<string, string> {
  const lines = manifest.split("\n");
  const readLine = lines.findIndex((line) => /^\s*read:\s*$/.test(line));
  if (readLine === -1) return new Map();
  const indentOf = (line: string) => /^\s*/.exec(line)?.[0].length ?? 0;
  const readIndent = indentOf(lines[readLine] ?? "");
  const blockEnd = lines.findIndex(
    (line, i) => i > readLine && line.trim() !== "" && indentOf(line) <= readIndent,
  );
  const block = lines.slice(readLine + 1, blockEnd === -1 ? undefined : blockEnd).join("\n");
  return new Map(
    block
      .split(/^\s*-\s*(?=objectName:)/m)
      .slice(1)
      .map((object) => [
        /objectName:\s*['"]?(\w+)/.exec(object)?.[1] ?? "",
        /destination:\s*['"]?(\w+)/.exec(object)?.[1] ?? "",
      ]),
  );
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

test("keeps the one existing integration under its name", () => {
  expect(declaredIntegrationNames).toHaveLength(1);
  expect(declaredIntegrationNames[0]).toMatch(/^hubspotSync[0-9a-f]{8}$/);
  expect(existingManifest).toContain(declaredIntegrationNames[0]);
});

test("reads companies, and still reads contacts, into defaultWebhook", () => {
  const destinations = destinationsByObjectRead(existingManifest);
  expect(destinations.get("contacts")).toBe("defaultWebhook");
  expect(destinations.get("companies")).toBe("defaultWebhook");
});

test("leaves the app's install UI on the same integration", () => {
  expect(sourceText).toContain("AmpersandProvider");
  expect(sourceText.match(/<InstallIntegration\b/g) ?? []).toHaveLength(1);
  const name = declaredIntegrationNames[0] ?? "";
  expect(
    sourceText.includes("integrations/hubspot/amp.yaml") ||
      (name !== "" && sourceText.includes(name)),
  ).toBe(true);
});
