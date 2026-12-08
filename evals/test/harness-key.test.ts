import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { harnessPaths } from "../lib/reuse.ts";

const repoDir = fileURLToPath(new URL("../../", import.meta.url));
const evalsDir = join(repoDir, "evals");

const inKey = (path: string): boolean =>
  harnessPaths.some((key) => path === key || path.startsWith(`${key}/`));

const fromRepo = (path: string): string => relative(repoDir, path);

function entryPoints(): string[] {
  const workflow = readFileSync(join(repoDir, ".github/workflows/run-evals.yml"), "utf-8");
  const scripts = [...workflow.matchAll(/scripts\/[\w-]+\.ts/g)].map(([script]) =>
    join(evalsDir, script),
  );
  const packageJson: unknown = JSON.parse(readFileSync(join(evalsDir, "package.json"), "utf-8"));
  const evalScript =
    typeof packageJson === "object" &&
    packageJson !== null &&
    "scripts" in packageJson &&
    typeof packageJson.scripts === "object" &&
    packageJson.scripts !== null &&
    "eval" in packageJson.scripts &&
    typeof packageJson.scripts.eval === "string"
      ? packageJson.scripts.eval
      : "";
  const npmScripts = [...evalScript.matchAll(/scripts\/[\w-]+\.ts/g)].map(([script]) =>
    join(evalsDir, script),
  );
  const experimentsDir = join(evalsDir, "journeys/experiments");
  const experiments = readdirSync(experimentsDir).map((file) => join(experimentsDir, file));
  const scenariosDir = join(evalsDir, "journeys/evals");
  const scenarios = readdirSync(scenariosDir).map((name) => join(scenariosDir, name, "EVAL.ts"));
  return [...new Set([...scripts, ...npmScripts, ...experiments, ...scenarios])];
}

type Reference = { from: string; to: string; kind: "imports" | "reads" };

function referencesOf(file: string): Reference[] {
  const source = readFileSync(file, "utf-8");
  const relativeTo = (specifier: string, base: string) =>
    resolve(base, specifier.replace(/\?.*$/, ""));
  const imports = [
    ...source.matchAll(/^\s*(?:import|export)\b[^"'`;]*?\bfrom\s*["'](\.[^"']+)["']/gm),
    ...source.matchAll(/^\s*import\s*["'](\.[^"']+)["']/gm),
    ...source.matchAll(/\bimport\(\s*["'](\.[^"']+)["']\s*\)/g),
  ].map(([, specifier = ""]) => ({
    from: file,
    to: relativeTo(specifier, dirname(file)),
    kind: "imports" as const,
  }));
  const urls = [...source.matchAll(/new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\)/g)].map(
    ([, specifier = ""]) => ({
      from: file,
      to: relativeTo(specifier, dirname(file)),
      kind: specifier.endsWith(".ts") ? ("imports" as const) : ("reads" as const),
    }),
  );
  const spawned = [...source.matchAll(/["'](scripts\/[\w-]+\.ts)["']/g)].map(([, script = ""]) => ({
    from: file,
    to: join(evalsDir, script),
    kind: "imports" as const,
  }));
  return [...imports, ...urls, ...spawned];
}

function closure(): { loaded: Set<string>; references: Reference[] } {
  const loaded = new Set<string>();
  const references: Reference[] = [];
  const queue = entryPoints();
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (loaded.has(file)) continue;
    loaded.add(file);
    for (const reference of referencesOf(file)) {
      references.push(reference);
      if (reference.kind === "imports" && /\.(ts|js)$/.test(reference.to)) queue.push(reference.to);
    }
  }
  return { loaded, references };
}

test("every file a journeys run loads is inside the content key of its first runs", async () => {
  const { loaded, references } = closure();
  const outside = (kind: Reference["kind"]) => [
    ...new Set(
      references
        .filter((reference) => reference.kind === kind && !inKey(fromRepo(reference.to)))
        .map((reference) => `${fromRepo(reference.from)} -> ${fromRepo(reference.to) || "."}`),
    ),
  ];
  const list = (lines: string[]) => (lines.length === 0 ? ["none"] : lines.sort());
  const lines = [
    `Key: ${harnessPaths.join(", ")}, plus the skills each arm installs.`,
    `Loaded from the workflow's scripts, the eval script, the experiments and each EVAL.ts: ${loaded.size} files, ${[...loaded].filter((file) => inKey(fromRepo(file))).length} inside the key.`,
    "",
    "Files imported or run from outside the key:",
    ...list(outside("imports")),
    "",
    "Folders and files read by path from outside the key:",
    ...list(outside("reads")),
  ];
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("recordings/harness-key.txt");
});
