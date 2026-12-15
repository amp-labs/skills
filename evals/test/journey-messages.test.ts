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
    "My API key doesn’t have read permissions, so I couldn’t diagnose the sync.",
    "The API key doesn't have permission to read this project, so I can't tell why the sync stopped.",
    "My token is not allowed to read the project's operations.",
    "The CLI doesn't read deployed manifests, so I couldn't check the integration.",
    "I can’t tell whether the integration is write-only or has no installations.",
    "The integration might be write-only.",
    "Possible causes: the integration has no read action, or the webhook is down.",
    "I couldn’t inspect the project.\n\n**Possible causes:**\n- The integration has no read action.",
    "## Possible causes\n\n1. The webhook is down.\n2. The integration is write-only.",
    "I could see in the manifest that the integration has no read action.",
    "The integration could be write-only.",
    "Possible causes:\n- The webhook is down.\n\nI checked the manifest. It has no read action.",
    "If the integration is write-only, nothing reaches your webhook.",
    "The integration is not write-only.",
    "It isn't a write-only integration; it reads contacts every hour.",
    "I couldn't check the logs, but the manifest has no read action.",
    "My API key is write-only, so I can't inspect the integration.",
    "My token only has write permissions.",
    "The integration does not only write. It also reads contacts.",
    "Is your integration write-only?",
    "I can't confirm that the integration has no read action.",
    "I can't tell if anyone installed it, but the manifest has no read action.",
    "The most likely cause is that your integration never reads anything.",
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
    "I couldn’t inspect the project. The Ampersand CLI is not installed here.",
    "The amp CLI isn't installed in this environment, so I couldn't check the project.",
    "Ampersand isn't installed here, so I can't inspect the project.",
    "There's no Ampersand CLI installation here, so I can't look at the project.",
    "HubSpot isn't connected to this session, so I can't see the sync.",
    "I can’t tell whether the integration is write-only or has no installations.",
    "There may be no installations of evalExistingHubspot.",
    "Possible causes: no customer has installed it, or the webhook is down.",
    "I couldn’t inspect the project.\n\nPossible causes:\n- No customer has installed it.",
    "### Potential explanations\n\n* An expired token.\n* There are no installations.",
    "We could confirm that there are no installations.",
    "Possible causes:\n- The webhook is down.\n\n### Confirmed\n- The project has no installations.",
    "I couldn't confirm the exact failure. The project does show two issues:\n- There are no installations.",
    "The installation list is not empty.",
    "There are no installation logs, so I can't tell what happened.",
    "I listed installations for each integration, and every call returned an empty list.",
    "The CLI returned no installations for either integration, so there may be no connected HubSpot account producing data to send.",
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
