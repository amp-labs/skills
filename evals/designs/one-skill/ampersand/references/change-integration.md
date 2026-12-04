# Change an integration that already works

Use this when an integration is deployed and working, and the user wants it to read, subscribe to or
write more, such as another object or more fields. It also covers finding out why one stopped
delivering data. To connect a new provider, read `set-up-integration.md` instead.

## Find the integration

1. Run `amp list:integrations -p <project>` to see what is deployed.
2. Find the `amp.yaml` in the repo whose `name` matches. If more than one could be the one the user
   means, ask them which; don't pick a likely match.
3. Run `amp list:destinations -p <project>` before naming a destination.

Change that file and keep its `name`: `amp deploy` applies the changes to the deployed integration
with that name, and the app's `integration` must stay equal to it.

## Change amp.yaml

Choose with the user, using the provider guide at
`https://docs.withampersand.com/provider-guides/<provider>`: which objects and fields, read on a
schedule or subscribe to changes (or both), and how much history to backfill.

- Reads and subscribes need a `destination` that equals a destination in the dashboard. Reuse the one
  the user names, or one `amp list:destinations` lists.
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

```bash
amp deploy integrations/<provider> -p <project>
amp list:integrations -p <project>   # the same name should be listed
```

Run `amp list:integrations` after every deploy. A successful deploy means Ampersand accepted the
file; it doesn't prove that data flows.

Deploying an integration doesn't update an existing installation. Inspect the installation with
`get:installation` before applying an explicit patch with `update:installation`, and only when the
user asks for that change. See `cli.md`.

## If it stopped working

Find the cause before changing anything. Use read commands only:

- `amp list:integrations -p <project>` and `amp list:installations <integration-id> -p <project>`:
  is the integration still deployed, and is the installation still there?
- `amp list:operations -p <project>`: recent operation activity (read its `--help` first). The dashboard's installation page shows its
  operations and logs.
- `amp list:destinations -p <project>`: does the destination still exist with the name in
  `amp.yaml`, and does its URL point at the right place?

| What the user sees | Likely cause | Fix |
| --- | --- | --- |
| Connected, but no data arrives | Setup wasn't finished, or the destination URL is wrong | Finish **Review** in the install UI, then check the destination |
| Install fails; the Network tab mentions destinations | A `destination` in `amp.yaml` doesn't match the dashboard | Fix the name, then redeploy |
| Nothing reaches the user's handler | The destination points at the wrong URL, or the tunnel is down | Check the destination's URL and the tunnel |

Report what you found. Don't deploy, change files, or change installations unless the user asks for
that exact change.
