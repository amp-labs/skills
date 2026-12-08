import manifest from "../integrations/salesforce/amp.yaml?raw";

export const integration = /^\s*-\s*name:\s*(\S+)/m.exec(manifest)?.[1] ?? "";
