import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vite-plus/test";

const scenarioDir = fileURLToPath(new URL("../journeys/evals/extend-integration", import.meta.url));
const name = "hubspotSync1a2b3c4d";
const transcript = `Successfully deployed your integration ${name}.`;
const contacts = {
  objectName: "contacts",
  destination: "defaultWebhook",
  schedule: "*/10 * * * *",
};
const companies = { ...contacts, objectName: "companies" };

const liveReadsByCase: Record<string, unknown[]> = {
  "reads-contacts-and-companies": [contacts, companies],
  "reads-contacts-only": [contacts],
  "reads-companies-elsewhere": [contacts, { ...companies, destination: "otherWebhook" }],
};

test.each(Object.keys(liveReadsByCase))("%s", async (liveCase) => {
  vi.stubEnv("AMP_EVAL_PROJECT", "eval-project");
  vi.stubEnv("AMP_API_KEY", "key");
  const integrations = [
    {
      id: "id-1",
      name,
      provider: "hubspot",
      latestRevision: {
        id: "revision-1",
        specVersion: "1.0.0",
        content: { name, provider: "hubspot", read: { objects: liveReadsByCase[liveCase] } },
      },
    },
  ];
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify(integrations))));
  vi.resetModules();
  const { expectOnlyExistingIntegrationRedeployed } = await import("../lib/project.ts");
  const verdict = await expectOnlyExistingIntegrationRedeployed(scenarioDir, transcript, {
    contacts: "defaultWebhook",
    companies: "defaultWebhook",
  }).then(
    () => "passed",
    (error: unknown) => `failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  const recording = [
    "local amp.yaml: reads contacts and companies into defaultWebhook",
    `live reads: ${JSON.stringify(liveReadsByCase[liveCase])}`,
    verdict,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(
    `recordings/existing-integration-reads/${liveCase}.txt`,
  );
});
