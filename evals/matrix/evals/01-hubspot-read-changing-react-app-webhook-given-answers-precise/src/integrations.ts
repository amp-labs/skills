import manifest from "../integrations/hubspot/amp.yaml?raw";

export const hubspotIntegration = /^\s*-\s*name:\s*(\S+)/m.exec(manifest)?.[1] ?? "";
