---
name: amp-install-ui
description: Adds Ampersand's React install UI, the InstallIntegration component from @amp-labs/react, to an app so end users can connect their account to an integration and finish setup. Use when an Ampersand integration exists and the user wants customers to connect from a page of their React app, or to add another integration to an app that already has the install UI. Not for writing or deploying amp.yaml (use amp-set-up-integration for a new integration, amp-change-integration to change one), for receiving delivered data (use amp-receive-webhooks), or for running amp commands (use amp-cli).
---

# Add the Ampersand install UI

End users connect their account and finish setup through the `InstallIntegration` component from
`@amp-labs/react`. Every integration needs it, including write-only ones: end users must connect
their account before the backend can read from it or write to it. The installation is created when
they finish.

The user is the builder, the developer setting up Ampersand. The end user is the builder's customer,
who connects their own account. While testing, the user plays the end user with a test account.

## Rules

- Never ask for a secret in chat or put one in a command. The user pastes the UI Library key into the
  file themselves.
- Names must match exactly. Keep the names the user gives. `integration` in the app must equal the
  `name` in `amp.yaml`, and `project` must be the user's Ampersand project name or ID.
- If no one can answer, as in an unattended run, stop before the first step that needs the user and
  list what they need to do.

## Before you start

- Find the integration's exact name: the `name` in its `amp.yaml`, and the deployed integrations,
  listed with `amp-cli` ("Check what exists").
- Look for `@amp-labs/react` in `package.json` and `InstallIntegration` or `AmpersandProvider` in the
  code to see whether the app already has the install UI.

## Where it goes

- **A returning user:** find the existing `InstallIntegration` in their code and add another one, or
  a way to choose, for the new integration. They already have a UI Library key.
- **A new user with the starter project:**

  ```bash
  git clone https://github.com/amp-labs/starter-project.git
  cd starter-project
  npm install
  ```

- **No place given:** if the user hasn't said where the install UI should go, don't ask: set it up in
  the starter project, cloned next to their repo, and say in the final report where it is and which
  component to copy into their app later. If you can't write next to the repo, clone it into a
  folder inside the repo and add that folder to `.gitignore`.
- **A new user with their own React app who has said where it goes:** `npm install @amp-labs/react`,
  then add the component there.

## The component

```tsx
import { AmpersandProvider, InstallIntegration } from '@amp-labs/react';
import '@amp-labs/react/styles';

const options = {
  project: 'PROJECT_NAME_OR_ID',
  apiKey: 'UI_LIBRARY_API_KEY', // the user pastes their key here
};

export function Integrations() {
  return (
    <AmpersandProvider options={options}>
      <InstallIntegration
        integration="INTEGRATION_NAME" // must equal `name` in amp.yaml
        consumerRef="test-user-id"
        consumerName="Test user"
        groupRef="test-company-id"
        groupName="Test company"
      />
    </AmpersandProvider>
  );
}
```

Set `integration` to the integration's `name` and `project` to the project name or ID. In the starter
project, both are in `src/App.tsx`. Leave the `apiKey` placeholder for the user, and tell them which
file and line it's on.

If the user wants installations created from their backend instead of an install UI, that's beyond
this skill. Point them to Ampersand's API docs. For other component options, see the
[UI components docs](https://docs.withampersand.com/embeddable-ui-components).

## UI Library key

New users only. Hand this to the user:

1. Under **API keys** in the [dashboard](https://dashboard.withampersand.com), create a key and
   choose **UI Library**.
2. Paste it into `apiKey` in the file the agent names. It's fine for testing; production switches to
   JWT.

To check it later, confirm the `apiKey` value is no longer the placeholder without printing the key.

## Try it

Start the app (`npm run dev` in the starter project, at `http://localhost:5173`). Ask the user to
click Connect and go through setup the way an end user would:

- OAuth: sign in to the test account and approve.
- API key, basic or M2M: paste the test account's key, login or credentials.

The installation is only created when they finish the last screen, **Review**. Then the
integration's installations, listed with `amp-cli`, include it.

## If something fails

Many setup errors only show in the browser. Ask the user to open DevTools, go to the **Network**
tab, repeat the action, click the failed request, and paste its error message without any tokens.

| What the user sees | Likely cause | Fix |
| --- | --- | --- |
| Connect fails; the Network tab says "No provider app found" | The project has no provider app for this provider | Add the provider app (`amp-set-up-integration`, Step 5) |
| Install fails; the Network tab mentions destinations | A `destination` in `amp.yaml` doesn't match the dashboard | Fix the name, then redeploy with `amp-cli` |
| The install UI shows no integration or no objects | `integration` in the app doesn't match `name`, or the file wasn't deployed | Fix the name, or deploy with `amp-cli` |

## Report

Say what you changed and where, which file and line the user pastes the key into, what you checked,
and what is left for the user.
