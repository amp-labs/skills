import type { Sandbox } from "@vercel/agent-eval";
import { expect, test, vi } from "vite-plus/test";
import { predeploy, predeployedIntegrations } from "../lib/predeploy.ts";

const runId = "1a2b3c4d";

const hubspot = `specVersion: 1.0.0
integrations:
  - name: evalHubspot${runId}
    provider: hubspot
`;

const salesforce = `specVersion: 1.0.0
integrations:
  - name: evalSalesforceRead${runId}
    provider: salesforce
  - name: evalSalesforceWrite${runId}
    provider: salesforce
`;

type Case = {
  files: Record<string, string>;
  project?: string;
  apiKey?: string;
  ampFails?: string;
};

const setups: Record<string, Case> = {
  "deploys-each-listed-folder": {
    files: {
      PREDEPLOY: "integrations/hubspot\n\nintegrations/salesforce/\nintegrations/hubspot\n",
      "integrations/hubspot/amp.yaml": hubspot,
      "integrations/salesforce/amp.yaml": salesforce,
    },
  },
  "no-predeploy-file": { files: { "integrations/hubspot/amp.yaml": hubspot } },
  "deploy-fails": {
    files: { PREDEPLOY: "integrations/hubspot\n", "integrations/hubspot/amp.yaml": hubspot },
    ampFails: "Error: project not found",
  },
  "name-shared-by-runs": {
    files: {
      PREDEPLOY: "integrations/hubspot\n",
      "integrations/hubspot/amp.yaml": hubspot.replace(`evalHubspot${runId}`, "evalHubspot"),
    },
  },
  "folder-without-amp-yaml": { files: { PREDEPLOY: "integrations/hubspot\n" } },
  "folder-outside-the-scenario": { files: { PREDEPLOY: "../deploy-integration\n" } },
  "no-api-key": {
    files: { PREDEPLOY: "integrations/hubspot\n", "integrations/hubspot/amp.yaml": hubspot },
    apiKey: "",
  },
};

function fakeSandbox(setup: Case, log: string[]): Sandbox {
  const readFile = (path: string): Promise<string> => {
    const content = setup.files[path];
    return content === undefined
      ? Promise.reject(new Error(`cat: ${path}: No such file or directory`))
      : Promise.resolve(content);
  };
  return {
    runCommand: (command, args = [], options) => {
      const env = Object.keys(options?.env ?? {}).map((key) => `${key}=<set> `);
      log.push(`$ ${env.join("")}${[command, ...args].join(" ")}`);
      if (command === "test")
        return Promise.resolve({
          stdout: "",
          stderr: "",
          exitCode: setup.files[args[1] ?? ""] === undefined ? 1 : 0,
        });
      return Promise.resolve(
        setup.ampFails
          ? { stdout: "", stderr: setup.ampFails, exitCode: 1 }
          : { stdout: "Successfully deployed", stderr: "", exitCode: 0 },
      );
    },
    readFile,
    readFileBuffer: (path) => readFile(path).then((content) => Buffer.from(content)),
    writeFiles: async (files) => {
      log.push(`saved baseline: ${files["__agent_eval__/predeployed.json"]}`);
    },
    getWorkingDirectory: () => "/workspace",
    setWorkingDirectory: () => undefined,
  };
}

test.each(Object.keys(setups))("setup: %s", async (name) => {
  const setup = setups[name] ?? { files: {} };
  const log: string[] = [];
  const outcome = await predeploy(
    fakeSandbox(setup, log),
    { runId, project: setup.project ?? "eval-project", apiKey: setup.apiKey ?? "key" },
    (names) => log.push(`will delete after the run: ${names.join(", ")}`),
  ).then(
    () => "setup continues",
    (error: unknown) => `setup fails: ${error instanceof Error ? error.message : String(error)}`,
  );
  const recording = [
    "files:",
    ...Object.entries(setup.files).map(
      ([path, content]) => `--- ${path}\n${content.trimEnd() || "(empty)"}`,
    ),
    "",
    "sandbox:",
    ...log,
    "",
    outcome,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/predeploy/${name}.txt`);
});

type Step =
  | { run: string; event: "starts" | "finishes" }
  | { run: string; event: "deploys"; names: string[] }
  | { event: "deleting fails" };

const cleanups: Record<string, Step[]> = {
  "waits-for-every-run-in-flight": [
    { run: "A", event: "starts" },
    { run: "B", event: "starts" },
    { run: "A", event: "deploys", names: ["evalHubspot1a2b3c4d"] },
    { run: "B", event: "deploys", names: ["evalHubspot5e6f7a8b"] },
    { run: "A", event: "finishes" },
    { run: "B", event: "finishes" },
  ],
  "run-without-predeploy-finishing-last": [
    { run: "A", event: "starts" },
    { run: "B", event: "starts" },
    { run: "A", event: "deploys", names: ["evalHubspot1a2b3c4d"] },
    { run: "A", event: "finishes" },
    { run: "B", event: "finishes" },
    { run: "C", event: "starts" },
    { run: "C", event: "finishes" },
  ],
  "retries-after-a-failed-delete": [
    { run: "A", event: "starts" },
    { run: "A", event: "deploys", names: ["evalHubspot1a2b3c4d"] },
    { event: "deleting fails" },
    { run: "A", event: "finishes" },
    { run: "B", event: "starts" },
    { run: "B", event: "deploys", names: ["evalHubspot5e6f7a8b"] },
    { run: "B", event: "finishes" },
  ],
};

test.each(Object.keys(cleanups))("cleanup: %s", async (name) => {
  const log: string[] = [];
  let failNextDelete = false;
  const predeployed = predeployedIntegrations(
    (names) => {
      if (failNextDelete) {
        failNextDelete = false;
        return Promise.reject(new Error("DELETE /integrations/1: 503"));
      }
      log.push(`  deleted ${names.join(", ")}`);
      return Promise.resolve();
    },
    (message) => log.push(`  warning: ${message}`),
  );
  for (const step of cleanups[name] ?? []) {
    switch (step.event) {
      case "starts":
        log.push(`${step.run} starts`);
        predeployed.runStarted();
        break;
      case "deploys":
        log.push(`${step.run} pre-deploys ${step.names.join(", ")}`);
        predeployed.willDeploy(step.names);
        break;
      case "finishes":
        log.push(`${step.run} finishes`);
        await predeployed.runFinished();
        break;
      case "deleting fails":
        log.push("the next delete fails");
        failNextDelete = true;
        break;
    }
  }
  await expect(`${log.join("\n")}\n`).toMatchFileSnapshot(`recordings/predeploy/${name}.txt`);
});

test("cleanup: deletes only names still in the project", async () => {
  vi.stubEnv("AMP_EVAL_PROJECT", "eval-project");
  vi.stubEnv("AMP_API_KEY", "key");
  const requests: string[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    requests.push(`${init.method ?? "GET"} ${url}`);
    const integrations = [
      { id: "id-1", name: "evalHubspot1a2b3c4d" },
      { id: "id-2", name: "evalHubspot9f8e7d6c" },
    ];
    return Promise.resolve(new Response(init.method === "GET" ? JSON.stringify(integrations) : ""));
  });
  vi.resetModules();
  const { deleteIntegrationsNamed } = await import("../lib/project.ts");
  const asked = ["evalHubspot1a2b3c4d", "evalHubspot5e6f7a8b"];
  const deleted = await deleteIntegrationsNamed(asked);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  const recording = [
    `asked to delete: ${asked.join(", ")}`,
    "requests:",
    ...requests,
    `deleted: ${deleted.join(", ")}`,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(
    "recordings/predeploy/deletes-only-names-still-there.txt",
  );
});
