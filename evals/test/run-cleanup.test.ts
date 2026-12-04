import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { integrationsDeployedIn, sharedIntegrationNames } from "../lib/project.ts";

const scenariosDir = fileURLToPath(new URL("../evals/", import.meta.url));

test("finds every integration a transcript confirms deploying, once each", () => {
  const transcript = [
    "Successfully deployed your integration keypinHubspotContactsRead.",
    "Integration ID: 11111111-2222-3333-4444-555555555555, Integration Name: hubspotCRM1a2b3c4d",
    "Successfully deployed your integration keypinHubspotContactsRead.",
    "Successfully deployed your integration hubspotCRM.",
  ].join("\n");
  expect(integrationsDeployedIn(transcript)).toEqual(["keypinHubspotContactsRead", "hubspotCRM"]);
});

test("keeps the integrations scenarios share, which have no run ID in their name", () => {
  expect(sharedIntegrationNames(scenariosDir)).toEqual(["evalExistingHubspot"]);
});
