---
name: ampersand
description: Lists the rules agents most often get wrong when they build or maintain Ampersand integrations, which let an app read and write its customers' data in SaaS tools such as HubSpot, Salesforce, GitHub or NetSuite, and points to the docs for everything else. Use for any Ampersand task, such as setting up an integration or adding a provider, adding the React install UI, receiving webhook deliveries in a backend, changing or investigating an integration that already exists, or running amp CLI commands. Not for work on the amp CLI product itself.
---

# Ampersand

Ampersand lets the user's product read and write data in their end users' SaaS tools. An
integration, written in `amp.yaml` and deployed with the `amp` CLI, says what to read, write or
subscribe to. A destination in the dashboard, such as a webhook URL, receives what Ampersand reads.
An end user connects their account through the install UI, which creates an installation.

Follow these rules, and read the docs page for the details.

## The CLI

- Never run `amp deploy` yourself, even when asked. Write the `amp.yaml`, tell the user the
  deploy command to run, and stop.
- Confirm the Ampersand project, and pass it to every command with `-p <project>`.
- Run `amp <command> --help` before using a command, and use only commands that `amp --help` lists.
- Run `amp list:projects` to check access. If it works, you're signed in: don't run `amp login`. It
  opens a browser for a person to sign in, so never run it when no one is there, as in an automated
  run.
- Never put a key or other secret in a command, a log or chat. The user types secrets into the
  dashboard or the CLI's masked prompt.
- After every deploy, run `amp list:integrations -p <project>` and check the name is listed. A
  successful deploy means Ampersand accepted the file; it doesn't prove that data flows.

## Check before you build

- Before creating anything, check what exists: `amp list:integrations -p <project>`,
  `amp list:destinations -p <project>`, `amp.yaml` files in the repo, and `@amp-labs/react` in
  `package.json`. Reuse what is there.
- To change an integration that already works, edit its `amp.yaml` and keep its `name`, so that
  deploying applies the changes to the integration with that name. Deploying doesn't update existing
  installations.
- If the user asks why an integration stopped working, investigate with read commands and the
  dashboard's operations and logs. Don't deploy or change files unless they ask for that change.

## Ask before deploying

- Reads and subscribes need a destination; writes don't. If the user wants data to come in and
  hasn't said where it should go (a test webhook, their own backend, or a warehouse or queue), ask
  before you write or deploy anything that depends on it. Ask even if the project already has a
  destination: one the user didn't name may serve something else, so offer it as a choice.
- Ask everything you need in one message. If no one can answer, as in an unattended run, stop before
  the first step that needs the user and list what they need to do.
- Before a remote change, state the project and the resource, and ask unless the user already asked
  for that exact change.
- Asking for a new integration in a project the user named is asking to deploy it there, so deploy
  without asking again. Deploy a change to one that already works only if the user said to deploy,
  ship, go live or apply it to the project; naming the project isn't enough. Otherwise edit the files
  and ask before deploying, or, if no one can answer, list the deploy with its exact command as
  something left to do. A change keeps the deployed name. A name can't change once deployed: before
  any customer connects, fix a wrong name by deploying under the right one and deleting the old one.

## Names

- Keep the names the user gives. A new integration needs a `name` not already in the project.
- The `name` in `amp.yaml` must equal `integration` in the app, and every `destination` in
  `amp.yaml` must equal a destination in the dashboard.

## The install UI

- Every integration needs the install UI, including write-only ones: end users must connect their
  account before the backend can read from it or write to it. The one exception is an app that
  already creates installations through Ampersand's API. Its end users still connect first: the API
  installs only for a customer who already has a connection.
- Use `InstallIntegration` inside `AmpersandProvider` from `@amp-labs/react`, and import
  `@amp-labs/react/styles`. Set `project` and `integration`, and pass the customer's ID as
  `groupRef`.
- If the app already has an install flow, add the new integration there and keep its key setup.
  Otherwise, leave the `apiKey` placeholder for the user to paste a UI Library key into, and tell them
  the file and line. Production switches to JWT.
- If there is no app or install flow to extend and the user hasn't said where the install UI goes,
  set it up in the [starter project](https://github.com/amp-labs/starter-project) instead of asking.

## Webhook handlers

- Verify the Svix signature against the raw request body with the destination's signing secret,
  kept in an environment variable. Parse the JSON only after verifying.
- Most results arrive inline in `result`. When `resultInfo.type` is `url`, GET
  `resultInfo.downloadUrl`: it returns a JSON array of records in the same shape as `result`, and the
  URL lasts 7 days.
- Store records under the message's `groupRef`, and upsert by record ID, since messages can repeat.
- Return a 2xx once the message is stored, and do slow work afterwards.

## Report

Say what you changed, what you checked yourself, and what the user still needs to do, such as
creating a provider app or destination, or pasting a key.

## Docs

All pages are under `https://docs.ampersand.ai`.

| For | Read |
| --- | --- |
| Installing and using the CLI | `/cli/overview`, `/cli/reference` |
| Writing `amp.yaml` | `/manifest-reference`, `/read-actions`, `/write-actions`, `/subscribe-actions` |
| A provider's auth, scopes and provider app | `/provider-guides/<provider>` |
| Destinations | `/destinations/overview`, `/destinations/webhooks` |
| The install UI and its options | `/embeddable-ui-components` |
| Creating installations through the API | `/reference/installation/create-a-new-installation` |
| Dev and prod projects | `/dev-and-prod-environments` |
| Samples to start `amp.yaml` from | [amp-labs/samples](https://github.com/amp-labs/samples) |
