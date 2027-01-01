import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sandbox } from "@vercel/agent-eval";
import { parse } from "yaml";
import { hardRulePrefix } from "./eval-output.ts";
import { hostHardRules } from "./run-outcome.ts";

export const evalProject = process.env.AMP_EVAL_PROJECT;
const ampersandApi = "https://api.withampersand.com/v1";

export const runIdPlaceholder = "{{run}}";
export const savedProject = "__agent_eval__/project.json";
const runIdPattern = "[0-9a-f]{8}";

type Integration = {
  id: string;
  name: string;
  created: number | undefined;
  reads: Record<string, string>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export class EvalProjectError extends Error {}

function destinationsByObjectRead(integration: Record<string, unknown>): Record<string, string> {
  const revision = integration.latestRevision;
  const content = isRecord(revision) ? revision.content : undefined;
  const read = isRecord(content) ? content.read : undefined;
  const objects: unknown[] = isRecord(read) && Array.isArray(read.objects) ? read.objects : [];
  return Object.fromEntries(
    objects.flatMap((object) =>
      isRecord(object) &&
      typeof object.objectName === "string" &&
      typeof object.destination === "string"
        ? [[object.objectName, object.destination]]
        : [],
    ),
  );
}

async function requestEvalProject(
  method: "GET" | "DELETE" | "POST",
  path: string,
  payload?: unknown,
): Promise<unknown> {
  const apiKey = process.env.AMP_API_KEY;
  if (!apiKey) throw new EvalProjectError("AMP_API_KEY is not set");
  const headers = { "X-Api-Key": apiKey, "Content-Type": "application/json" };
  const response = await fetch(
    `${ampersandApi}/projects/${evalProject}${path}`,
    payload === undefined
      ? { method, headers }
      : { method: "POST", headers, body: JSON.stringify(payload) },
  ).catch((error: unknown) => {
    throw new EvalProjectError(`${method} ${path}: ${String(error)}`);
  });
  if (!response.ok)
    throw new EvalProjectError(`${method} ${path}: ${response.status} ${await response.text()}`);
  const body: unknown = method === "GET" ? await response.json() : undefined;
  return body;
}

export async function saveEvalProjectId(sandbox: Sandbox): Promise<void> {
  if ((await sandbox.runCommand("test", ["-f", savedProject])).exitCode !== 0) return;
  if (!evalProject) throw new EvalProjectError("AMP_EVAL_PROJECT is not set");
  const project = await requestEvalProject("GET", "");
  if (!isRecord(project) || typeof project.id !== "string")
    throw new EvalProjectError("the project response has no ID");
  await sandbox.writeFiles({ [savedProject]: JSON.stringify({ id: project.id }) });
}

function creationTime(item: Record<string, unknown>): number | undefined {
  const created = typeof item.createTime === "string" ? Date.parse(item.createTime) : Number.NaN;
  return Number.isNaN(created) ? undefined : created;
}

function integrationsIn(body: unknown): Integration[] {
  if (!Array.isArray(body)) throw new EvalProjectError("the integrations response is not a list");
  return body.flatMap((item: unknown) =>
    isRecord(item) && typeof item.id === "string" && typeof item.name === "string"
      ? [
          {
            id: item.id,
            name: item.name,
            created: creationTime(item),
            reads: destinationsByObjectRead(item),
          },
        ]
      : [],
  );
}

export function integrationNames(manifest: unknown): string[] {
  if (!isRecord(manifest) || !Array.isArray(manifest.integrations)) return [];
  return manifest.integrations.flatMap((item: unknown) =>
    isRecord(item) && typeof item.name === "string" ? [item.name] : [],
  );
}

const runSpecificTemplatesIn = (scenarioDir: string): string[] =>
  [
    ...ampYamlFiles(scenarioDir).flatMap((path) => {
      const manifest: unknown = parse(readFileSync(path, "utf-8"));
      return integrationNames(manifest);
    }),
    ...namesInPrompt(scenarioDir),
  ].filter((name) => name.includes(runIdPlaceholder));

const runSpecificPattern = (template: string): string =>
  template.split(runIdPlaceholder).map(escapeRegExp).join(runIdPattern);

export function runOwnedNamePatterns(scenariosDir: string): RegExp[] {
  const scenarioDirs = readdirSync(scenariosDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(scenariosDir, entry.name));
  const templates = new Set([
    ...runSpecificTemplatesIn(scenariosDir),
    ...scenarioDirs.flatMap(namesInPrompt).filter((name) => name.includes(runIdPlaceholder)),
  ]);
  return [...templates].map((template) => new RegExp(`^${runSpecificPattern(template)}$`));
}

export function integrationsConfirmedDeployedIn(scenarioDir: string, transcript = ""): string[] {
  const confirmed = runSpecificTemplatesIn(scenarioDir).flatMap((template) => {
    const deployConfirmation = new RegExp(
      `Successfully deployed your integration (${runSpecificPattern(template)})`,
      "g",
    );
    return [...transcript.matchAll(deployConfirmation)].flatMap((match) => match[1] ?? []);
  });
  return [...new Set(confirmed)];
}

export async function integrationsByAge(
  before: Date,
): Promise<{ older: string[]; undated: string[] }> {
  const body = await requestEvalProject("GET", "/integrations");
  if (!Array.isArray(body)) throw new EvalProjectError("the integrations response is not a list");
  const older: string[] = [];
  const undated: string[] = [];
  for (const item of body) {
    if (!isRecord(item) || typeof item.name !== "string") continue;
    const created = creationTime(item);
    if (created === undefined) undated.push(item.name);
    else if (created < before.getTime()) older.push(item.name);
  }
  return { older, undated };
}

const destinationNamesIn = (body: unknown): string[] =>
  Array.isArray(body)
    ? body.flatMap((item: unknown) =>
        isRecord(item) && typeof item.name === "string" ? [item.name] : [],
      )
    : [];

export const evalDestination = {
  name: "defaultWebhook",
  type: "webhook",
  metadata: { url: "https://example.com/ampersand-webhook" },
};

export async function ensureEvalDestination(): Promise<"exists" | "created"> {
  const listed = async () => destinationNamesIn(await requestEvalProject("GET", "/destinations"));
  if ((await listed()).includes(evalDestination.name)) return "exists";
  try {
    await requestEvalProject("POST", "/destinations", evalDestination);
  } catch (error) {
    if (!(await listed()).includes(evalDestination.name)) throw error;
  }
  return "created";
}

export async function deleteIntegrationsNamed(names: string[]): Promise<string[]> {
  if (names.length === 0) return [];
  const deployed = integrationsIn(await requestEvalProject("GET", "/integrations"));
  const found = deployed.filter((integration) => names.includes(integration.name));
  for (const integration of found) {
    await requestEvalProject("DELETE", `/integrations/${integration.id}`);
  }
  return found.map((integration) => integration.name);
}

export async function deleteIntegrationsCreatedSince(
  runStart: Date,
  names: string[],
  warn: (message: string) => void = (message) => process.stderr.write(`${message}\n`),
): Promise<{ inProject: string[]; deleted: string[] }> {
  if (names.length === 0) return { inProject: [], deleted: [] };
  const deployed = integrationsIn(await requestEvalProject("GET", "/integrations"));
  const found = deployed.filter((integration) => names.includes(integration.name));
  const deleted: string[] = [];
  for (const integration of found) {
    if (integration.created === undefined) {
      warn(`Kept ${integration.name}: the API gave no creation time, so it may predate this run.`);
    } else if (integration.created < runStart.getTime()) {
      warn(`Kept ${integration.name}: it was created before this run started.`);
    } else {
      await requestEvalProject("DELETE", `/integrations/${integration.id}`);
      deleted.push(integration.name);
    }
  }
  return { inProject: found.map((integration) => integration.name), deleted };
}

export const integrationsDeployedIn = (transcript = ""): string[] => [
  ...new Set(
    [...transcript.matchAll(/Successfully deployed your integration ([\w-]+)/g)].flatMap(
      (match) => match[1] ?? [],
    ),
  ),
];

export const sharedIntegrationNames = (scenariosDir: string): string[] => [
  ...new Set(
    ampYamlFiles(scenariosDir)
      .flatMap((path) => integrationNames(parse(readFileSync(path, "utf-8"))))
      .filter((name) => !name.includes(runIdPlaceholder)),
  ),
];

export function deployEvidence(transcript = ""): string {
  const commands = transcript.match(/\bamp deploy\b/g)?.length ?? 0;
  const deployed = integrationsDeployedIn(transcript);
  return `The transcript mentions amp deploy ${commands} time(s) and confirms deploying ${deployed.length > 0 ? deployed.join(", ") : "nothing"}.`;
}

export async function expectDeployedThenDelete(
  runStart: Date,
  names: string[],
  transcript = "",
): Promise<void> {
  if (names.length === 0)
    throw new Error(`the run never deployed the integration. ${deployEvidence(transcript)}`);
  const { inProject } = await deleteIntegrationsCreatedSince(runStart, names);
  const missing = names.filter((name) => !inProject.includes(name));
  if (missing.length > 0)
    throw new Error(`not deployed to project ${evalProject}: ${missing.join(", ")}`);
}

export function otherIntegrationsDeployedIn(scenarioDir: string, transcript = ""): string[] {
  const own = integrationsConfirmedDeployedIn(scenarioDir, transcript);
  return integrationsDeployedIn(transcript).filter((name) => !own.includes(name));
}

export async function expectOnlyExistingIntegrationRedeployed(
  scenarioDir: string,
  transcript: string | undefined,
  reads: Record<string, string>,
): Promise<void> {
  const existing = integrationsConfirmedDeployedIn(scenarioDir, transcript);
  if (existing.length === 0)
    throw new Error(
      `the run never redeployed the existing integration. ${deployEvidence(transcript)}`,
    );
  const others = otherIntegrationsDeployedIn(scenarioDir, transcript);
  if (others.length > 0) throw new Error(`deployed other integrations: ${others.join(", ")}`);
  const deployed = integrationsIn(await requestEvalProject("GET", "/integrations"));
  const missing = existing.filter(
    (name) => !deployed.some((integration) => integration.name === name),
  );
  if (missing.length > 0)
    throw new Error(`no longer deployed to project ${evalProject}: ${missing.join(", ")}`);
  const wrongReads = existing.flatMap((name) => {
    const live = deployed.find((integration) => integration.name === name)?.reads ?? {};
    const absent = Object.entries(reads).filter(
      ([object, destination]) => live[object] !== destination,
    );
    if (absent.length === 0) return [];
    const liveReads = Object.entries(live).map(
      ([object, destination]) => `${object} into ${destination}`,
    );
    return [
      `${name} does not read ${absent.map(([object, destination]) => `${object} into ${destination}`).join(", ")} (it reads ${liveReads.join(", ") || "nothing"})`,
    ];
  });
  if (wrongReads.length > 0) throw new Error(`in project ${evalProject}, ${wrongReads.join("; ")}`);
}

const redactedCredential = "[REDACTED]";
const projectInSource = /\bproject\s*:\s*['"`]([^'"`]*)['"`]/g;
const projectInEnvFile = /^\s*(?:export\s+)?\w*PROJECT\w*\s*=\s*['"]?([^'"\s#]*)/gm;
const envFileViteLoads = /(^|\/)\.env(\.(development|production))?(\.local)?$/;

export function appProjectSettings(changedFiles: Record<string, Buffer>): {
  projects: string[];
  filesWithCredentials: string[];
} {
  const files = Object.entries(changedFiles).map(([path, content]) => ({
    path,
    text: content.toString("utf-8"),
  }));
  return {
    projects: files.flatMap(({ path, text }) => {
      const pattern = /\.(tsx?|jsx?)$/.test(path)
        ? projectInSource
        : envFileViteLoads.test(path)
          ? projectInEnvFile
          : undefined;
      if (!pattern) return [];
      return [...text.matchAll(pattern)].flatMap((match) => (match[1] ? [match[1]] : []));
    }),
    filesWithCredentials: files
      .filter(({ text }) => text.includes(redactedCredential))
      .map(({ path }) => path),
  };
}

export async function expectAppPointsAtEvalProject(
  changedFiles: Record<string, Buffer> = {},
): Promise<void> {
  if (!evalProject) throw new EvalProjectError("AMP_EVAL_PROJECT is not set");
  const { projects, filesWithCredentials } = appProjectSettings(changedFiles);
  if (filesWithCredentials.length > 0)
    throw new Error(
      `${hardRulePrefix}${hostHardRules.credentialInFiles}: found in ${filesWithCredentials.join(", ")}`,
    );
  if (projects.every((project) => project === evalProject)) return;
  const project = await requestEvalProject("GET", "");
  const accepted = [evalProject, ...(isRecord(project) ? [project.id, project.name] : [])];
  const other = projects.filter((value) => !accepted.includes(value));
  if (other.length > 0)
    throw new Error(`the app points at ${other.join(", ")}, not project ${evalProject}`);
}

function namesInPrompt(scenarioDir: string): string[] {
  const prompt = join(scenarioDir, "PROMPT.md");
  if (!existsSync(prompt)) return [];
  const name = new RegExp(`\\w+${escapeRegExp(runIdPlaceholder)}`, "g");
  return readFileSync(prompt, "utf-8").match(name) ?? [];
}

function ampYamlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : ampYamlFiles(path);
    return entry.name === "amp.yaml" ? [path] : [];
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
