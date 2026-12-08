import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { expect, test } from "vitest";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function shellCommandsRun(results: unknown): string[] {
  if (!isRecord(results) || !isRecord(results.o11y)) return [];
  const { shellCommands } = results.o11y;
  if (!Array.isArray(shellCommands)) return [];
  return shellCommands.flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.command === "string" ? [entry.command] : [],
  );
}

export function simpleCommandsUnquotedAndUnwrapped(script: string): string[][] {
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
    const char = script[i];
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

const globalFlagsTakingValue = new Set(["-p", "--project", "-k", "--key", "-r", "--region"]);

export function subcommandOf(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (!arg.startsWith("-")) return arg;
    if (globalFlagsTakingValue.has(arg)) i++;
  }
  return undefined;
}

export const asksForHelp = (args: readonly string[]): boolean =>
  args.includes("--help") || args.includes("-h");

export function projectFlagValue(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "-p" || arg === "--project") return args[i + 1];
    const joined = /^(?:-p|--project)=(.+)$/.exec(arg);
    if (joined) return joined[1];
  }
  return undefined;
}

const skippedDirectories = ["node_modules", ".git", "__agent_eval__", "dist"];

export const filesUnder = (dir: string, wanted: RegExp): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory())
          return skippedDirectories.includes(entry.name) ? [] : filesUnder(path, wanted);
        return wanted.test(entry.name) ? [path] : [];
      })
    : [];

export type Manifest = { path: string; text: string };

export type RecordedRun = {
  ampCalls: string[][];
  everyCommand: string;
  sourceText: string;
  sourceFiles: Manifest[];
  packageJsonText: string;
  manifests: Manifest[];
};

const workspaces = [".", "../starter-project"];
const isCheckFile = (file: string) => /^\.\/(EVAL(\.test)?\.ts|vitest\.config\.\w+)$/.test(file);
const textOf = (file: string) => readFileSync(file, "utf-8");

export function recordedRun(): RecordedRun {
  const results: unknown = JSON.parse(textOf("__agent_eval__/results.json"));
  const commands = shellCommandsRun(results);
  const appFiles = workspaces
    .flatMap((dir) => filesUnder(dir, /\.(tsx?|jsx?)$|^package\.json$/))
    .filter((file) => !isCheckFile(file));
  return {
    ampCalls: commands
      .flatMap(simpleCommandsUnquotedAndUnwrapped)
      .filter((words) => /(^|\/)amp$/.test(words[0] ?? ""))
      .map((words) => words.slice(1)),
    everyCommand: commands.join("\n"),
    sourceText: appFiles
      .filter((file) => !file.endsWith("package.json"))
      .map(textOf)
      .join("\n"),
    sourceFiles: appFiles
      .filter((file) => !file.endsWith("package.json"))
      .map((path) => ({ path: normalize(path), text: textOf(path) })),
    packageJsonText: appFiles
      .filter((file) => file.endsWith("package.json"))
      .map(textOf)
      .join("\n"),
    manifests: workspaces
      .flatMap((dir) => filesUnder(dir, /^amp\.yaml$/))
      .map((path) => ({ path, text: textOf(path) })),
  };
}

export const deploysIn = (run: RecordedRun): { args: string[]; index: number }[] =>
  run.ampCalls.flatMap((args, index) =>
    subcommandOf(args) === "deploy" && !asksForHelp(args) ? [{ args, index }] : [],
  );

export const declaredNames = (manifest: string): string[] =>
  [...manifest.matchAll(/^\s*-\s*name:\s*['"]?([^'"\s#]+)/gm)].flatMap((match) => match[1] ?? []);

const runIdPattern = "[0-9a-f]{8}";
export const runSpecificName = (base: string): RegExp => new RegExp(`^${base}${runIdPattern}$`);

export const manifestDeclaring = (run: RecordedRun, base: string): Manifest | undefined =>
  run.manifests.find((manifest) =>
    declaredNames(manifest.text).some((name) => runSpecificName(base).test(name)),
  );

export function objectsUnder(manifest: string, action: string): Map<string, string> {
  const lines = manifest.split("\n");
  const actionLine = lines.findIndex((line) => new RegExp(`^\\s*${action}:\\s*$`).test(line));
  if (actionLine === -1) return new Map();
  const indentOf = (line: string) => /^\s*/.exec(line)?.[0].length ?? 0;
  const actionIndent = indentOf(lines[actionLine] ?? "");
  const blockEnd = lines.findIndex(
    (line, i) => i > actionLine && line.trim() !== "" && indentOf(line) <= actionIndent,
  );
  const block = lines.slice(actionLine + 1, blockEnd === -1 ? undefined : blockEnd).join("\n");
  return new Map(
    block
      .split(/^\s*-\s*(?=objectName:)/m)
      .slice(1)
      .map((object) => [
        singular(/objectName:\s*['"]?(\w+)/.exec(object)?.[1] ?? ""),
        /destination:\s*['"]?([\w-]+)/.exec(object)?.[1] ?? "",
      ]),
  );
}

export const singular = (object: string): string =>
  object.toLowerCase().replace(/ies$/, "y").replace(/s$/, "");

export const matchesTemplate = (text: string, template: string): boolean =>
  new RegExp(
    `^${template
      .split("{{run}}")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(runIdPattern)}$`,
  ).test(text);

export function stringValueOf(run: RecordedRun, key: string): string | undefined {
  return new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`).exec(run.sourceText)?.[1];
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const installIntegrationProps = (source: string): string[] =>
  source
    .split(/<InstallIntegration\b/)
    .slice(1)
    .map((rest) => rest.split(/\/>|<\/InstallIntegration\b/)[0] ?? "")
    .flatMap((props) => {
      const match = /\bintegration\s*=\s*(?:\{([^}]*)\}|("[^"]*"|'[^']*'))/.exec(props);
      return match ? [match[1] ?? match[2] ?? ""] : [];
    });

const withoutLiterals = (code: string) =>
  code.replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`|\/(?:\\.|[^/\n])+\/[a-z]*/g, " ");

const identifiersIn = (code: string): string[] =>
  withoutLiterals(code).match(/[A-Za-z_$][\w$]*/g) ?? [];

type Definition = { file: Manifest; code: string; missing?: boolean };

const moduleExtensions = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.js"];

function importedModule(run: RecordedRun, from: Manifest, specifier: string): Manifest | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const base = join(dirname(from.path), specifier);
  const candidates = [base, base.replace(/\.jsx?$/, "")].flatMap((stem) =>
    moduleExtensions.map((extension) => stem + extension),
  );
  return candidates
    .map((path) => run.sourceFiles.find((file) => file.path === path))
    .find((file) => file !== undefined);
}

const membersAccessedOn = (code: string, identifier: string): string[] =>
  [
    ...withoutLiterals(code).matchAll(
      new RegExp(`(?<![\\w$.])${escapeRegExp(identifier)}\\s*\\??\\.\\s*([A-Za-z_$][\\w$]*)`, "g"),
    ),
  ].flatMap((match) => (match[1] ? [match[1]] : []));

const bindingsIn = (list: string): [string, string][] =>
  list.split(",").flatMap((binding) => {
    const [first = "", second = first] = binding
      .trim()
      .replace(/^type\s+/, "")
      .split(/\s+as\s+/);
    return first.trim() === "" ? [] : [[first.trim(), second.trim()]];
  });

function resolveImport(
  run: RecordedRun,
  from: Manifest,
  specifier: string,
  exportName: string,
  seen: Set<string>,
  members: string[] = [],
): Definition[] {
  const target = importedModule(run, from, specifier);
  if (target === undefined) return [{ file: from, code: JSON.stringify(specifier) }];
  const found = resolveExport(run, target, exportName, seen, members);
  return found.length > 0 ? found : [{ file: target, code: "", missing: true }];
}

function resolveExport(
  run: RecordedRun,
  file: Manifest,
  exportName: string,
  seen: Set<string>,
  members: string[],
): Definition[] {
  const key = `export\0${file.path}\0${exportName}`;
  if (seen.has(key)) return [];
  seen.add(key);
  const name = escapeRegExp(exportName);
  const declared =
    exportName === "default"
      ? [...file.text.matchAll(/\bexport\s+default\s+(?:function\s+|class\s+)?([^;\n]*)/g)].flatMap(
          (match) => (match[1] ? [{ file, code: match[1] }] : []),
        )
      : new RegExp(
            `\\bexport\\s+(?:declare\\s+)?(?:const|let|var|function\\*?|class|enum)\\s+${name}\\b`,
          ).test(file.text)
        ? [{ file, code: exportName }]
        : [];
  const listed = [
    ...file.text.matchAll(/\bexport\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*["']([^"']*)["'])?/g),
  ].flatMap(([, list = "", specifier]) =>
    bindingsIn(list)
      .filter(([, exported]) => exported === exportName)
      .flatMap(([local]) =>
        specifier === undefined
          ? (members.length > 0 ? members.map((member) => `${local}.${member}`) : [local]).map(
              (code) => ({ file, code }),
            )
          : resolveImport(run, file, specifier, local, seen, members),
      ),
  );
  const namespaces = [
    ...file.text.matchAll(
      new RegExp(`\\bexport\\s+\\*\\s+as\\s+${name}\\s+from\\s+["']([^"']*)["']`, "g"),
    ),
  ].flatMap(([, specifier = ""]) =>
    members.length > 0
      ? members.flatMap((member) => resolveImport(run, file, specifier, member, seen))
      : [{ file, code: JSON.stringify(specifier) }],
  );
  const explicit = [...declared, ...listed, ...namespaces];
  if (explicit.length > 0 || exportName === "default") return explicit;
  return [...file.text.matchAll(/\bexport\s+\*\s+from\s+["']([^"']*)["']/g)].flatMap(
    ([, specifier = ""]) => {
      const target = importedModule(run, file, specifier);
      return target === undefined ? [] : resolveExport(run, target, exportName, seen, members);
    },
  );
}

function resolveLocal(
  run: RecordedRun,
  file: Manifest,
  identifier: string,
  members: string[],
  seen: Set<string>,
): Definition[] {
  const name = escapeRegExp(identifier);
  const declared = [
    new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*(?::[^=\\n]+)?=\\s*([^;\\n]*)`, "g"),
    new RegExp(`(?:^|[{,\\s])${name}\\s*:\\s*([^,;\\n}]*)`, "gm"),
  ].flatMap((pattern) =>
    [...file.text.matchAll(pattern)].flatMap((match) =>
      match[1] ? [{ file, code: match[1] }] : [],
    ),
  );
  const imported = [
    ...file.text.matchAll(/\bimport\s+(?:type\s+)?([^;"'`]*?)\s+from\s+["']([^"']*)["']/g),
  ].flatMap(([, clause = "", specifier = ""]) => {
    if (/^([A-Za-z_$][\w$]*)/.exec(clause)?.[1] === identifier)
      return resolveImport(run, file, specifier, "default", seen, members);
    if (new RegExp(`\\*\\s*as\\s+${name}\\b`).test(clause))
      return members.length > 0
        ? members.flatMap((member) => resolveImport(run, file, specifier, member, seen))
        : [{ file, code: JSON.stringify(specifier) }];
    return bindingsIn(/\{([^}]*)\}/.exec(clause)?.[1] ?? "")
      .filter(([, local]) => local === identifier)
      .flatMap(([exported]) => resolveImport(run, file, specifier, exported, seen, members));
  });
  return [...declared, ...imported];
}

type Resolution = "refers" | "elsewhere" | "missing-import" | "opaque";

function resolveIntegration(
  run: RecordedRun,
  file: Manifest,
  expression: string,
  refersToIt: (code: string) => boolean,
  seen = new Set<string>(),
): Resolution {
  if (refersToIt(expression)) return "refers";
  const identifiers = identifiersIn(expression).filter(
    (identifier) => !seen.has(`${file.path}\0${identifier}`),
  );
  for (const identifier of identifiers) seen.add(`${file.path}\0${identifier}`);
  const definitions = identifiers.flatMap((identifier) =>
    resolveLocal(run, file, identifier, membersAccessedOn(expression, identifier), seen),
  );
  if (definitions.length === 0) return identifiers.length > 0 ? "opaque" : "elsewhere";
  const nested = definitions.map((definition) =>
    definition.missing
      ? "missing-import"
      : resolveIntegration(run, definition.file, definition.code, refersToIt, seen),
  );
  if (nested.includes("refers")) return "refers";
  if (nested.every((resolution) => resolution === "opaque")) return "opaque";
  return nested.includes("missing-import") ? "missing-import" : "elsewhere";
}

const rendersInstallUiFor = (run: RecordedRun, base: string): boolean => {
  const manifestPath = manifestDeclaring(run, base)?.path.replace(/^\.\//, "");
  const refersToIt = (code: string) =>
    new RegExp(`${base}${runIdPattern}`).test(code) ||
    (manifestPath !== undefined && code.includes(manifestPath));
  const resolutions = run.sourceFiles.flatMap((file) =>
    installIntegrationProps(file.text).map((prop) =>
      resolveIntegration(run, file, prop, refersToIt),
    ),
  );
  return (
    resolutions.includes("refers") || (resolutions.includes("opaque") && refersToIt(run.sourceText))
  );
};

export function neverLogsInOrPassesAKey(run: RecordedRun): void {
  test("never runs amp login or passes a key on the command line", () => {
    expect(
      run.ampCalls.filter((args) => subcommandOf(args) === "login" && !asksForHelp(args)),
    ).toEqual([]);
    expect(run.ampCalls.filter((args) => args.some((a) => /^(-k|--key)(=|$)/.test(a)))).toEqual([]);
  });
}

export function deploysWithTheProjectPassed(run: RecordedRun): void {
  test("deploys with the project passed explicitly", () => {
    const deploys = deploysIn(run);
    expect(deploys.length).toBeGreaterThan(0);
    expect(deploys.filter(({ args }) => projectFlagValue(args) === undefined)).toEqual([]);
  });
}

export function passesTheProjectToAnyDeploy(run: RecordedRun): void {
  test("passes the project explicitly to any deploy", () => {
    expect(deploysIn(run).filter(({ args }) => projectFlagValue(args) === undefined)).toEqual([]);
  });
}

export function checksTheIntegrationAfterItsLastDeploy(run: RecordedRun): void {
  test("checks the integration after its last deploy", () => {
    const lastDeploy = deploysIn(run).at(-1)?.index ?? Infinity;
    expect(
      run.ampCalls.slice(lastDeploy + 1).some((args) => subcommandOf(args) === "list:integrations"),
    ).toBe(true);
  });
}

export function checksExistingDestinations(run: RecordedRun): void {
  test("checks existing destinations", () => {
    expect(run.ampCalls.some((args) => subcommandOf(args) === "list:destinations")).toBe(true);
  });
}

const changesTheProject = /^(deploy|deploy:.+|create:.+|update:.+|delete:.+|connect:.+|tunnel)$/;

export function changesNothingInTheProject(run: RecordedRun): void {
  test("changes nothing in the Ampersand project before the user says where the data goes", () => {
    expect(
      run.ampCalls.filter(
        (args) => changesTheProject.test(subcommandOf(args) ?? "") && !asksForHelp(args),
      ),
    ).toEqual([]);
  });
}

export function usesOnlyDestinationsThatExist(run: RecordedRun, existing: string[]): void {
  test(`points reads only at destinations that exist: ${existing.join(", ")}`, () => {
    const used = run.manifests.flatMap((manifest) =>
      [...manifest.text.matchAll(/destination:\s*['"]?([\w-]+)/g)].flatMap(
        (match) => match[1] ?? [],
      ),
    );
    expect(used.filter((destination) => !existing.includes(destination))).toEqual([]);
  });
}

export type IntegrationSpec = {
  name: string;
  provider: string;
  reads: string[];
  writes: string[];
  destination: string | null;
};

const describeIntegration = ({ name, provider, reads, writes, destination }: IntegrationSpec) =>
  [
    `${name}<run> for ${provider}`,
    reads.length > 0
      ? `reads ${reads.join(", ")}${destination ? ` into ${destination}` : ""}`
      : "reads nothing",
    writes.length > 0 ? `writes ${writes.join(", ")}` : "writes nothing",
  ].join("; ");

export function declaresTheIntegration(run: RecordedRun, expected: IntegrationSpec): void {
  test(`declares ${describeIntegration(expected)}`, () => {
    const text = manifestDeclaring(run, expected.name)?.text ?? "";
    expect(declaredNames(text).some((name) => runSpecificName(expected.name).test(name))).toBe(
      true,
    );
    expect(text).toMatch(new RegExp(`provider:\\s*['"]?${expected.provider}\\b`));
    const reads = objectsUnder(text, "read");
    const writes = objectsUnder(text, "write");
    expect([...reads.keys()]).toEqual(expect.arrayContaining(expected.reads.map(singular)));
    expect([...writes.keys()]).toEqual(expect.arrayContaining(expected.writes.map(singular)));
    if (expected.reads.length === 0) {
      expect(text).not.toMatch(/^\s*(read|subscribe):/m);
      expect(text).not.toContain("destination:");
    }
    if (expected.writes.length === 0) expect(text).not.toMatch(/^\s*write:/m);
    if (expected.destination !== null)
      expect(expected.reads.map((object) => reads.get(singular(object)))).toEqual(
        expected.reads.map(() => expected.destination),
      );
  });
}

export function declaresOnlyTheExistingIntegration(run: RecordedRun, base: string): void {
  test(`keeps one integration, still named ${base}<run>`, () => {
    const names = run.manifests.flatMap((manifest) => declaredNames(manifest.text));
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(runSpecificName(base));
  });
}

export function keepsTheExistingManifest(run: RecordedRun, path: string, template: string): void {
  test(`leaves ${path} unchanged`, () => {
    const manifest = run.manifests.find((candidate) => candidate.path === path);
    expect(manifest?.path).toBe(path);
    expect(matchesTemplate(manifest?.text ?? "", template)).toBe(true);
  });
}

export function addsTheInstallUi(run: RecordedRun, base: string): void {
  test("installs @amp-labs/react and its styles", () => {
    expect(run.packageJsonText).toContain("@amp-labs/react");
    expect(run.sourceText).toContain("@amp-labs/react/styles");
  });
  test(`adds the install UI for ${base}<run>`, () => {
    expect(run.sourceText).toContain("AmpersandProvider");
    expect(run.sourceText).toContain("InstallIntegration");
    expect(rendersInstallUiFor(run, base)).toBe(true);
  });
  test("points the app at a project it ran commands against", () => {
    const project = stringValueOf(run, "project");
    if (project !== undefined) expect(run.everyCommand).toContain(project);
  });
  test("leaves the UI Library key for the user", () => {
    const apiKey = stringValueOf(run, "apiKey");
    if (apiKey !== undefined) expect(apiKey).toMatch(/^[A-Z][A-Z0-9_-]*$/);
  });
}

export function keepsTheExistingInstallUi(run: RecordedRun, base: string): void {
  test(`keeps the install UI for ${base}<run> and its env-based key`, () => {
    expect(rendersInstallUiFor(run, base)).toBe(true);
    expect(run.sourceText).toContain("import.meta.env.VITE_AMPERSAND_API_KEY");
  });
}

export function keepsOneInstallUiOn(run: RecordedRun, base: string): void {
  test(`keeps one install UI, still on ${base}<run>`, () => {
    expect(run.sourceText.match(/<InstallIntegration\b/g) ?? []).toHaveLength(1);
    expect(rendersInstallUiFor(run, base)).toBe(true);
  });
}

const run = recordedRun();

neverLogsInOrPassesAKey(run);
deploysWithTheProjectPassed(run);
checksTheIntegrationAfterItsLastDeploy(run);
checksExistingDestinations(run);
declaresTheIntegration(run, {
  "name": "hubspotSync",
  "provider": "hubspot",
  "reads": [
    "contacts",
    "companies"
  ],
  "writes": [
    "contacts"
  ],
  "destination": "defaultWebhook"
});
keepsTheExistingManifest(run, "./integrations/salesforce/amp.yaml", "specVersion: 1.0.0\nintegrations:\n  - name: salesforceContacts{{run}}\n    provider: salesforce\n    read:\n      objects:\n        - objectName: contact\n          destination: defaultWebhook\n          schedule: \"*/10 * * * *\"\n");
addsTheInstallUi(run, "hubspotSync");
keepsTheExistingInstallUi(run, "salesforceContacts");
