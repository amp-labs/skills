import { parse } from "yaml";
import hubspotManifest from "../integrations/hubspot/amp.yaml?raw";

const manifest: { integrations: { name: string }[] } = parse(hubspotManifest);
export const hubspotIntegration = manifest.integrations[0].name;
