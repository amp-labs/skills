import manifest from "../integrations/salesforce/amp.yaml?raw";

export const salesforceIntegration = /^\s*-\s*name:\s*(\S+)/m.exec(manifest)?.[1] ?? "";
