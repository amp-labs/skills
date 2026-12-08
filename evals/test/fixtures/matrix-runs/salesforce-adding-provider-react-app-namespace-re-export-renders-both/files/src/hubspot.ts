import manifest from "../integrations/hubspot/amp.yaml?raw";

export const integration = /^\s*-\s*name:\s*(\S+)/m.exec(manifest)?.[1] ?? "";
