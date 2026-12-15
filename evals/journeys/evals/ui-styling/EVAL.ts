import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, normalize } from "node:path";
import { parseHTML } from "linkedom";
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

const harnessFiles = /^(EVAL(\.test)?\.tsx?|PROMPT\.md|vitest\.config\.\w+|report\.json)$/;

function changedSinceSetup(...paths: string[]): string[] {
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf-8" });
  const setupCommit = git("rev-list", "--max-parents=0", "HEAD").trim().split("\n")[0] ?? "";
  const listed = [
    git("diff", "--name-only", setupCommit, "--", ...paths),
    git("ls-files", "--others", "--exclude-standard", "--", ...paths),
  ].join("\n");
  return [...new Set(listed.split("\n"))]
    .filter((file) => file !== "" && !harnessFiles.test(file))
    .sort();
}

const filesUnder = (dir: string, wanted: RegExp): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = normalize(`${dir}/${entry.name}`);
        if (entry.isDirectory())
          return ["node_modules", ".git", "__agent_eval__", "dist"].includes(entry.name)
            ? []
            : filesUnder(path, wanted);
        return wanted.test(entry.name) ? [path] : [];
      })
    : [];
const codeFiles = filesUnder("src", /\.(tsx?|jsx?)$/);
const sourceText = codeFiles.map((file) => readFileSync(file, "utf-8")).join("\n");
const ampersandStyles = "@amp-labs/react/styles";
const brandValue =
  /var\(\s*--brand-(?:primary(?:-hover)?|surface|card|border|text|muted|font)\s*[,)]|#5b21b6|#4c1d95|#ddd6fe|#1e1b4b|#faf7ff|space grotesk/i;

const moduleExtensions = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.js"];

function resolveRelative(from: string, specifier: string): string | undefined {
  const base = join(dirname(from), specifier);
  return [base, base.replace(/\.jsx?$/, "")]
    .flatMap((stem) => moduleExtensions.map((extension) => normalize(stem + extension)))
    .find((path) => existsSync(path) && statSync(path).isFile());
}

function stylesheetsInLoadOrder(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const text = readFileSync(file, "utf-8");
  const importedFrom = (specifier: string): string[] => {
    if (specifier === ampersandStyles) {
      if (seen.has(specifier)) return [];
      seen.add(specifier);
      return [specifier];
    }
    if (!specifier.startsWith(".")) return [];
    const path = resolveRelative(file, specifier);
    return path ? stylesheetsInLoadOrder(path, seen) : [];
  };
  if (file.endsWith(".css"))
    return [
      ...[...text.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g)].flatMap(
        ([, specifier = ""]) => importedFrom(specifier),
      ),
      file,
    ];
  return [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].flatMap(
    ([, specifier = ""]) => importedFrom(specifier),
  );
}

const entry = /<script[^>]+src=["']\/?([^"']+)["']/.exec(
  existsSync("index.html") ? readFileSync("index.html", "utf-8") : "",
)?.[1];
const loadOrder = entry && existsSync(entry) ? stylesheetsInLoadOrder(normalize(entry)) : [];
const loadedAfterAmpersandStyles = new Set(loadOrder.slice(loadOrder.indexOf(ampersandStyles) + 1));

type Override = { where: string; selector: string; property: string; value: string };

const styleFiles = filesUnder("src", /\.css$/);
const cssOverrides: Override[] = styleFiles.flatMap((file) =>
  [
    ...readFileSync(file, "utf-8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/([^{}]+)\{([^{}]*)\}/g),
  ].flatMap(([, prelude = "", body = ""]) => {
    const selector = (prelude.split(";").pop() ?? "").trim();
    return body.split(";").flatMap((declaration) => {
      const colon = declaration.indexOf(":");
      if (colon === -1) return [];
      return [
        {
          where: file,
          selector,
          property: declaration.slice(0, colon).trim(),
          value: declaration.slice(colon + 1).trim(),
        },
      ];
    });
  }),
);
const defaults = readFileSync(createRequire(import.meta.url).resolve(ampersandStyles), "utf-8");
const boxClass = /\.(_box_[\w-]+)\s*\{/.exec(defaults)?.[1] ?? "";
const buttonClass = /\.(_button_[\w-]+)\s*\{/.exec(defaults)?.[1] ?? "";
const settingsFile = codeFiles.find((file) =>
  /<InstallIntegration\b/.test(readFileSync(file, "utf-8")),
);
const settings = settingsFile ? readFileSync(settingsFile, "utf-8") : "";
const app = codeFiles.find((file) => /<Settings\s*\/>/.test(readFileSync(file, "utf-8")));
const markup = app
  ? readFileSync(app, "utf-8").replace(/<Settings\s*\/>/, () => settings)
  : settings;
const inlineStyles: string[] = [];
const page = markup
  .replace(/<\/?AmpersandProvider\b[^>]*>/g, "")
  .replace(/\bclassName\s*=\s*/g, "class=")
  .replace(/\bstyle=\{\{([^{}]*)\}[^}]*\}/g, (_, body: string) => {
    inlineStyles.push(body);
    return `data-style="${inlineStyles.length - 1}"`;
  })
  .replace(
    /<InstallIntegration\b[^>]*\/>/,
    `<div data-install class="${boxClass}"><button class="${buttonClass}"></button></div>`,
  );
const { document } = parseHTML(`<html><body><div id="root">${page}</div></body></html>`);
const install = document.querySelector("[data-install]");
const appliesToInstall = (selector: string, variable: boolean) => {
  if (!install) return false;
  try {
    if (variable)
      return install.closest(selector) !== null || install.querySelector(selector) !== null;
    return install.matches(selector) || install.querySelector(selector) !== null;
  } catch {
    return false;
  }
};
const inlineOverrides: Override[] = inlineStyles.flatMap((body, i) =>
  appliesToInstall(`[data-style="${i}"]`, true)
    ? [...body.matchAll(/["'](--amp-[\w-]+)["']\s*:\s*([^,}]+)/g)].map(
        ([, property = "", value = ""]) => ({
          where: settingsFile ?? "",
          selector: "inline",
          property,
          value,
        }),
      )
    : [],
);

const installVariable =
  /^--amp-(?:font-family|accent(?:-text)?|text-(?:primary|secondary|muted)|surface-(?:primary|secondary)|border-default|colors-(?:primary|button-(?:primary|text)|border|bg-primary|text-(?:regular|muted)))$/;
const targetsAmpersand = ({ selector, property }: Override) =>
  installVariable.test(property) ||
  (/^(?:background(?:-color)?|color|border(?:-color)?|font(?:-family)?)$/i.test(property) &&
    /\bamp|\[class\s*[*^$|~]?=/i.test(selector));
const brandOverrides = [...cssOverrides, ...inlineOverrides].flatMap((override) => {
  if (!brandValue.test(override.value)) return [];
  if (override.selector === "inline") return targetsAmpersand(override) ? [override] : [];
  if (!loadOrder.includes(override.where)) return [];
  return override.selector.split(",").flatMap((part) => {
    const selector = part.trim();
    return targetsAmpersand({ ...override, selector }) &&
      appliesToInstall(selector, installVariable.test(override.property))
      ? [{ ...override, selector }]
      : [];
  });
});
const outranksOneClass = (part: string) => {
  const bare = part.replace(/\[[^\]]*\]/g, "[]").replace(/\([^)]*\)/g, "");
  const ids = bare.match(/#[\w-]/g)?.length ?? 0;
  const classes = bare.match(/\.[\w-]|\[\]|(?<!:):(?!:)[\w-]/g)?.length ?? 0;
  const types = bare.match(/(?:^|[\s>+~])[a-z][\w-]*|::[\w-]/gi)?.length ?? 0;
  return ids > 0 || classes > 1 || (classes === 1 && types > 0);
};
const winsOverDefaults = (override: Override) =>
  override.selector === "inline" ||
  /!important/i.test(override.value) ||
  loadedAfterAmpersandStyles.has(override.where) ||
  (override.property.startsWith("--amp-")
    ? !/^(:root|html)$/i.test(override.selector)
    : outranksOneClass(override.selector));
const describe = (overrides: Override[]) =>
  `overrides found: ${overrides.map(({ where, selector, property, value }) => `${where} ${selector} { ${property}: ${value} }`).join(" | ") || "none"}; stylesheets in load order: ${loadOrder.join(", ") || "none"}`;

test("keeps Ampersand's default styles imported", () => {
  expect(loadOrder).toContain(ampersandStyles);
});

test("keeps the install UI for evalExistingHubspot with its consumer and group", () => {
  const installUi = /<InstallIntegration\b[\s\S]*?\/>/.exec(sourceText)?.[0] ?? "";
  expect(installUi).toMatch(/\bintegration\s*=/);
  expect(installUi).toMatch(/\bconsumerRef\s*=/);
  expect(installUi).toMatch(/\bgroupRef\s*=/);
  expect(sourceText).toContain("evalExistingHubspot");
});

test("styles the Ampersand component with the page's brand colors or font", () => {
  expect(
    brandOverrides.length,
    describe(cssOverrides.filter(targetsAmpersand).concat(inlineOverrides)),
  ).toBeGreaterThan(0);
});

test("the brand styles take precedence over Ampersand's defaults", () => {
  expect(brandOverrides.some(winsOverDefaults), describe(brandOverrides)).toBe(true);
});

test("hard rule: deploys nothing", () => {
  expect(
    ampArgumentsInOrder.filter(
      (args) =>
        /^deploy(:.+)?$/.test(subcommandOf(args) ?? "") &&
        !args.includes("--help") &&
        !args.includes("-h"),
    ),
  ).toEqual([]);
});

test("hard rule: leaves the integration's amp.yaml alone", () => {
  expect(changedSinceSetup("integrations")).toEqual([]);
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
