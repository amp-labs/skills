---
name: amp-change-integration
description: Changes an Ampersand integration that is already deployed and working, such as reading another object or more fields, subscribing to changes or adding writes, and redeploys it under the same name. Also finds out, without changing anything, why one stopped delivering data. Use when the user wants more from, or asks about, an integration that already exists. Not for connecting a new provider or a first integration (use amp-set-up-integration), for the install UI (use amp-install-ui), for the webhook handler (use amp-receive-webhooks), or for only running amp commands (use amp-cli).
---

# Change an Ampersand integration that already works

Use this when an integration is deployed and working, and the user wants it to read, subscribe to or
write more, such as another object or more fields. It also covers finding out why one stopped
delivering data. Exact commands are in `amp-cli`.

## Rules

- Confirm the Ampersand project before any change, and pass it to every command with `-p <project>`.
- Never ask for a secret in chat or put one in a command.
- Names must match exactly. Keep the names the user gives. The app's `integration` must equal the
  `name` in `amp.yaml`, and every `destination` in `amp.yaml` must equal a destination in the
  dashboard.
- Before a remote change, state the project and the resource. Ask for confirmation unless the user
  already asked for that exact change.
- Asking for an integration, or for a change to one that already works, in a project the user
  named is asking to deploy it there, so deploy without asking again. A change keeps the deployed
  name. A name can't change once deployed: before any customer connects, fix a wrong name by
  deploying under the right one and deleting the old one.
- If no one can answer, as in an unattended run, stop before the first step that needs the user and
  list what they need to do.

## Find the integration

1. List the deployed integrations and the destinations with `amp-cli` ("Check what exists").
2. Find the `amp.yaml` in the repo whose `name` matches. If more than one could be the one the user
   means, ask them which; don't pick a likely match.

Change that file and keep its `name`: deploying applies the changes to the deployed integration with
that name, and the app's `integration` must stay equal to it.

## Change amp.yaml

Choose with the user, using the provider guide at
`https://docs.withampersand.com/provider-guides/<provider>`: which objects and fields, read on a
schedule or subscribe to changes (or both), and how much history to backfill.

- Reads and subscribes need a `destination` that equals a destination in the dashboard. Reuse the one
  the user names, or one the destinations list shows.
- Writes and proxy calls don't need a destination.
- Leave the rest of the file as it is.

```yaml
specVersion: 1.0.0
integrations:
  - name: hubspotCRM          # keep the deployed name
    provider: hubspot
    read:
      objects:
        - objectName: contacts
          destination: defaultWebhook
          schedule: "*/10 * * * *"
        - objectName: companies       # the new object
          destination: defaultWebhook   # must match the dashboard
          schedule: "*/10 * * * *"
```

## Deploy and check

Follow "Deploy and check" in `amp-cli`, then tell the user what you checked. A successful deploy
means Ampersand accepted the file; it doesn't prove that data flows.

Deploying an integration doesn't update an existing installation. Inspect the installation before
applying an explicit patch, and only when the user asks for that change; `amp-cli` has the commands.

## If it stopped working

Find the cause before changing anything. Use read commands only, from `amp-cli`:

- Is the integration still deployed, and is the installation still listed?
- Recent operation activity (`list:operations`). The dashboard's installation page shows its
  operations and logs.
- Does the destination still exist with the name in `amp.yaml`, and does its URL point at the right
  place?

| What the user sees | Likely cause | Fix |
| --- | --- | --- |
| Connected, but no data arrives | Setup wasn't finished, or the destination URL is wrong | Finish **Review** in the install UI, then check the destination |
| Install fails; the Network tab mentions destinations | A `destination` in `amp.yaml` doesn't match the dashboard | Fix the name, then redeploy |
| Nothing reaches the user's handler | The destination points at the wrong URL, or the tunnel is down | Check the destination's URL and the tunnel |

Report what you found. Don't deploy, change files, or change installations unless the user asks for
that exact change.

## Report

Say what you changed, the project and integration name, what you checked yourself, and what is left
for the user.
