import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vite-plus/test";
import {
  integrationsDeployedIn,
  runOwnedNamePatterns,
  sharedIntegrationNames,
} from "../lib/project.ts";

const scenariosDir = fileURLToPath(new URL("../journeys/evals/", import.meta.url));
const matrixScenariosDir = fileURLToPath(new URL("../matrix/evals/", import.meta.url));

test("finds every integration a transcript confirms deploying, once each", () => {
  const transcript = [
    "Successfully deployed your integration acmeHubspotContactsRead.",
    "Integration ID: 11111111-2222-3333-4444-555555555555, Integration Name: hubspotCRM1a2b3c4d",
    "Successfully deployed your integration acmeHubspotContactsRead.",
    "Successfully deployed your integration hubspotCRM.",
  ].join("\n");
  expect(integrationsDeployedIn(transcript)).toEqual(["acmeHubspotContactsRead", "hubspotCRM"]);
});

test("keeps the integrations scenarios share, which have no run ID in their name", () => {
  expect(sharedIntegrationNames(scenariosDir)).toEqual(["evalExistingHubspot"]);
});

test("sweeps only integrations named by an eval run's template", () => {
  const patterns = [scenariosDir, matrixScenariosDir].flatMap(runOwnedNamePatterns);
  const isRunOwned = (name: string) => patterns.some((pattern) => pattern.test(name));
  const project = [
    "hubspotContacts1a2b3c4d",
    "salesforceRead1a2b3c4d",
    "evalExistingHubspot",
    "qaHubspotFixture",
    "hubspotContacts",
    "hubspotContacts1a2b3c4dCopy",
  ];
  expect(project.filter(isRunOwned)).toEqual(["hubspotContacts1a2b3c4d", "salesforceRead1a2b3c4d"]);
});

test("cleanup after a run deletes only the integrations created since the run started", async () => {
  vi.stubEnv("AMP_EVAL_PROJECT", "eval-project");
  vi.stubEnv("AMP_API_KEY", "key");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:15:00Z"));
  const integrations = [
    { id: "id-1", name: "hubspotProduction", createTime: "2026-05-20T09:00:00Z" },
    { id: "id-2", name: "hubspotSync1a2b3c4d", createTime: "2026-06-01T12:04:00Z" },
    { id: "id-3", name: "salesforceRead", createTime: "2026-06-01T12:00:00Z" },
    { id: "id-4", name: "salesforceLegacy" },
    { id: "id-5", name: "evalExistingHubspot", createTime: "2026-06-01T12:05:00Z" },
  ];
  const log: string[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    log.push(`${init.method ?? "GET"} ${url}`);
    return Promise.resolve(new Response(init.method === "GET" ? JSON.stringify(integrations) : ""));
  });
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    log.push(String(chunk).trimEnd());
    return true;
  });
  vi.resetModules();
  const { arm } = await import("../lib/arm.ts");
  const { onRunComplete } = arm("claude-code", [], { projectChecks: {} });
  if (!onRunComplete) throw new Error("the arm has no onRunComplete hook");
  const transcript = integrations
    .map(({ name }) => `Successfully deployed your integration ${name}.`)
    .join("\n");
  try {
    await onRunComplete({
      fixture: {
        name: "redeploys-an-existing-integration",
        path: join(scenariosDir, "extend-integration"),
        prompt: "",
        isModule: true,
      },
      runIndex: 0,
      config: {
        agent: "claude-code",
        model: "claude-opus-5-5",
        evals: "*",
        runs: 1,
        earlyExit: false,
        scripts: [],
        validation: "vitest",
        timeout: 900,
        sandbox: "docker",
        copyFiles: "changed",
      },
      runData: { result: { status: "passed", duration: 900 }, transcript },
    });
  } finally {
    stderr.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
  const recording = [
    "run started 2026-06-01T12:00:00Z; the transcript confirms deploying:",
    ...integrations.map(
      ({ name, createTime }) => `  ${name} (created ${createTime ?? "at an unknown time"})`,
    ),
    "requests and log:",
    ...log,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(
    "recordings/run-cleanup/redeployed-existing-integration-survives.txt",
  );
});
