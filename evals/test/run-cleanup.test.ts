import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import {
  integrationsDeployedIn,
  runOwnedNamePatterns,
  sharedIntegrationNames,
} from "../lib/project.ts";

const scenariosDir = fileURLToPath(new URL("../evals/", import.meta.url));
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
