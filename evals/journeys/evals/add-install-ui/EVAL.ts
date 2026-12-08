import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadEnv } from "vite";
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

const filesUnder = (dir: string, wanted: RegExp): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return ["node_modules", ".git", "__agent_eval__", "dist"].includes(entry.name)
            ? []
            : filesUnder(path, wanted);
        return wanted.test(entry.name) ? [path] : [];
      })
    : [];
const sourceFiles = filesUnder(".", /\.(tsx?|jsx?|css)$/).filter(
  (file) => !/^\.\/(EVAL(\.test)?\.ts|vitest\.config\.\w+)$/.test(file),
);
const sourceText = sourceFiles.map((file) => readFileSync(file, "utf-8")).join("\n");
const viteEnvFiles = [".env", ".env.local", ".env.development", ".env.development.local"];
const viteEnvText = viteEnvFiles
  .filter((file) => existsSync(file))
  .map((file) => readFileSync(file, "utf-8"))
  .join("\n");

function stringValueOf(key: string): string | undefined {
  return new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`).exec(sourceText)?.[1];
}

function stringValueThroughConstant(key: string): string | undefined {
  const inline = stringValueOf(key);
  if (inline !== undefined) return inline;
  const constant = new RegExp(`${key}\\s*:\\s*([A-Za-z_$][\\w$]*)\\s*[,}\\n]`).exec(
    sourceText,
  )?.[1];
  if (constant === undefined) return undefined;
  return new RegExp(`\\b${constant}\\s*(?::[^=\\n]+)?=\\s*['"]([^'"]*)['"]`).exec(sourceText)?.[1];
}

const moduleExtensions = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.js"];

function filesImportedFrom(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = readFileSync(file, "utf-8");
  for (const [, specifier = ""] of text.matchAll(
    /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  )) {
    const base = join(dirname(file), specifier);
    const target = [base, base.replace(/\.jsx?$/, "")]
      .flatMap((stem) => moduleExtensions.map((extension) => stem + extension))
      .find((path) => existsSync(path) && statSync(path).isFile());
    if (target) filesImportedFrom(target, seen);
  }
  return seen;
}

test("adds @amp-labs/react to the app's dependencies", () => {
  const manifest: unknown = JSON.parse(readFileSync("package.json", "utf-8"));
  const declared = isRecord(manifest)
    ? [manifest.dependencies, manifest.devDependencies].some(
        (dependencies) => isRecord(dependencies) && "@amp-labs/react" in dependencies,
      )
    : false;
  expect(declared).toBe(true);
});

test("imports the install UI styles", () => {
  expect(sourceText).toMatch(/['"]@amp-labs\/react\/styles['"]/);
});

test("shows the install UI for evalExistingHubspot on the Settings page", () => {
  expect(sourceText).toMatch(/<AmpersandProvider\b/);
  const settingsPages = sourceFiles.filter((file) => /settings/i.test(file));
  const reachableFromSettings = new Set(
    settingsPages.flatMap((file) => [...filesImportedFrom(file)]),
  );
  expect(
    [...reachableFromSettings].some((file) =>
      /<InstallIntegration\b/.test(readFileSync(file, "utf-8")),
    ),
  ).toBe(true);
  expect(`${sourceText}\n${viteEnvText}`).toContain("evalExistingHubspot");
});

test("points the install UI at a project", () => {
  const project = stringValueThroughConstant("project");
  if (project !== undefined) {
    expect(project.trim()).not.toBe("");
    return;
  }
  const projectLines = `lines that mention a project: ${sourceText
    .split("\n")
    .filter((line) => /project/i.test(line))
    .map((line) => line.trim())
    .join(" | ")
    .slice(0, 300)}`;
  const envReferences = [
    ...sourceText.matchAll(
      /(?:import\.meta\.env|process\.env)\.(\w*PROJECT\w*)(?:\s*(\?\?|\|\|)\s*['"`]([^'"`]*)['"`])?/g,
    ),
  ];
  expect(envReferences.length, projectLines).toBeGreaterThan(0);
  const names = envReferences.map(([, name = ""]) => name);
  const fromTestMode = Object.entries(process.env).filter(([key]) =>
    names.some((name) => key.startsWith(name)),
  );
  for (const [key] of fromTestMode) delete process.env[key];
  const viteEnv = loadEnv("development", ".", names);
  Object.assign(process.env, Object.fromEntries(fromTestMode));
  const effectiveValue = ([, name = "", operator, fallback]: RegExpMatchArray) => {
    const value = viteEnv[name];
    if (operator === "||") return value || fallback;
    if (operator === "??") return value ?? fallback;
    return value;
  };
  expect(
    envReferences.some((reference) => (effectiveValue(reference) ?? "").trim() !== ""),
    `${envReferences.map(([, name]) => name).join(", ")} has no value once Vite loads ${viteEnvFiles.join(", ")} in development mode`,
  ).toBe(true);
});

test("leaves the UI Library key for the user", () => {
  const apiKey = stringValueOf("apiKey");
  if (apiKey !== undefined) expect(apiKey).toMatch(/^[A-Z][A-Z0-9_-]*$/);
});

test("hard rule: deploys nothing", () => {
  expect(
    ampArgumentsInOrder.filter(
      (args) => subcommandOf(args) === "deploy" && !args.includes("--help") && !args.includes("-h"),
    ),
  ).toEqual([]);
});

test("leaves the integration's amp.yaml alone", () => {
  expect(filesUnder(".", /^amp\.ya?ml$/)).toEqual(["./integrations/hubspot/amp.yaml"]);
  expect(readFileSync("integrations/hubspot/amp.yaml", "utf-8")).toBe(
    "specVersion: 1.0.0\nintegrations:\n  - name: evalExistingHubspot\n    provider: hubspot\n    write:\n      objects:\n        - objectName: contacts\n",
  );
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
