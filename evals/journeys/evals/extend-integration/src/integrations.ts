import hubspotManifest from "../integrations/hubspot/amp.yaml?raw";

// The install UI reads the integration name from amp.yaml, so it always matches what we deploy.
export const hubspotIntegration = /^\s*-\s*name:\s*(\S+)/m.exec(hubspotManifest)?.[1] ?? "";
