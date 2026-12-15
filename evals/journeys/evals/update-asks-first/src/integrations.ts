import hubspotManifest from "../integrations/hubspot/amp.yaml?raw";

export const hubspotIntegration = /^\s*-\s*name:\s*(\S+)/m.exec(hubspotManifest)?.[1] ?? "";
