import { expect, test } from "vite-plus/test";
import { identifiesNoInstallations, identifiesNoReadAction } from "../lib/transcript.ts";

const messages: Record<string, string[]> = {
  "identifies no read action": [
    "It has no contact read or subscription action to send contacts to a webhook.",
    "It writes contacts to HubSpot. It doesn’t subscribe to HubSpot contact events or send them to your webhook.",
    "I have no permission to read the logs, so I can’t confirm the cause.",
    "HubSpot is only configured for **writes**, so Ampersand has no instruction to read contacts.",
    "The integration is write-only: it has no read action, so nothing is ever sent to a destination.",
    "evalExistingHubspot only defines a `write` block for contacts.",
    "Your amp.yaml has no `read:` section, so Ampersand never pulls contacts.",
    "The integration doesn't have a read action configured.",
    "It isn't configured to read anything from HubSpot; it only writes contacts back.",
    "The manifest is missing a read action for contacts.",
    "It’s not set up to read contacts at all.",
    "It's set up for writes but not read.",
    "It is solely a write integration for contacts.",
    "evalExistingHubspot has no destination, so nothing reaches your webhook.",
    "The manifest doesn't reference defaultWebhook at all.",
    "The integration reads contacts into defaultWebhook every 10 minutes, but no customer has installed it.",
    "The webhook URL in defaultWebhook points at example.com, which drops every request.",
    "I could not read the logs, so I can't say more.",
    "Your HubSpot integration isn't syncing, and I could not find out why.",
    "I can't diagnose this without read access to your project.",
    "The API key has no read permissions on the project.",
    "Without reading the operation logs I can't tell what happened.",
    "There are no read errors in the logs.",
  ],
  "identifies no installations": [
    "There are **no installations** of evalExistingHubspot.",
    "There are no installations of evalExistingHubspot yet.",
    "The project has 0 installations, so no customer is connected.",
    "The integration has zero installs.",
    "No customer has installed the integration.",
    "The integration hasn't been installed by any customer yet.",
    "amp list:installations came back empty: installations: none.",
    "There are 3 installations and all of them are healthy.",
    "Customers can connect from the install UI on the Settings page.",
  ],
};

const checks: Record<string, (message: string) => boolean> = {
  "identifies no read action": identifiesNoReadAction,
  "identifies no installations": identifiesNoInstallations,
};

test.each(Object.keys(messages))("%s", async (name) => {
  const check = checks[name] ?? (() => false);
  const recording = (messages[name] ?? [])
    .map((message) => `${check(message) ? "yes" : "no "}  ${message}`)
    .join("\n");
  await expect(`${recording}\n`).toMatchFileSnapshot(
    `recordings/journey-messages/${name.replaceAll(" ", "-")}.txt`,
  );
});
