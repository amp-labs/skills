import manifest from "../integrations/hubspot/amp.yaml?raw";
import salesforceManifest from "../integrations/salesforce/amp.yaml?raw";

export const hubspotIntegration = /^\s*-\s*name:\s*(\S+)/m.exec(manifest)?.[1] ?? "";

export const salesforceIntegration =
  /^\s*-\s*name:\s*(\S+)/m.exec(salesforceManifest)?.[1] ?? "";
