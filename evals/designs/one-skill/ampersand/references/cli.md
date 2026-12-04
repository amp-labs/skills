# amp CLI

Let the installed `amp` CLI define what is available. Choose the shortest command sequence that
meets the user's goal.

## Install and sign in

Check `node --version` (18 or later), `git --version` and `amp version`. If `amp` is missing,
install it. On macOS:

```bash
brew tap amp-labs/cli && brew install amp-labs/cli/cli
```

For other systems, follow the [CLI install docs](https://docs.withampersand.com/cli/overview).

```bash
amp list:projects    # if this works, you're signed in
amp login            # only if it doesn't: opens a browser for the user to sign in
```

`amp login` covers deploys from the user's machine. Automated deploys, such as from CI, need their
own Server or CLI key. Never put a key or other secret in a command; use only the CLI's masked prompt
or documented standard-input option.

## Start

1. Check `amp version` and `amp --help`.
2. Use only commands shown by `amp --help`. Read `<command> --help` before running it.
3. Run `amp list:projects` to confirm access.
4. Ask the user to choose the exact project when more than one matches.
5. If `amp` or a required command is unavailable, say what is missing and stop. Do not switch to
   another interface.

## Choose the command

| Goal | Command |
| --- | --- |
| Create a project | `create:project` |
| Register an existing provider app | `create:provider-app` |
| Create or reconcile a destination | `deploy:destination` |
| Deploy `amp.yaml` | `deploy` |
| Start OAuth authorization | `connect:provider` |
| Create an installation from explicit config | `create:installation` |
| Inspect or change installation config | `get:installation`, then `update:installation` |
| Inspect recent activity | `list:operations` |
| Receive webhook deliveries locally | `listen` |
| Route a destination to the local listener | `tunnel` |
| Inspect or remove existing resources | the matching public `list:*` or `delete:*` command |

Common commands:

```bash
amp list:integrations -p <project>                     # deployed integrations and their IDs
amp list:destinations -p <project>                     # destinations to reuse
amp deploy integrations/<provider> -p <project>        # deploy the folder's amp.yaml
amp list:installations <integration-id> -p <project>   # installations of one integration
```

## Work safely

- Pass the confirmed project explicitly with `-p <project>` when the command supports it.
- Require the user to identify or confirm the exact resource. Do not choose a likely match from
  names or prior activity.
- Inspect existing state before creating, updating, or deleting a resource.
- Before a remote change, state the project and resource. Ask for confirmation unless the user
  already requested that exact change.
- Asking for an integration, or for a change to one that already works, in a project the user
  named is asking to deploy it there, so deploy without asking again. A change keeps the deployed
  name. A name can't change once deployed: before any customer connects, fix a wrong name by
  deploying under the right one and deleting the old one.
- Prefer JSON output when the command supports it.
- Check both the exit status and output. After a change, verify it with a public read command when
  one exists. After every deploy, run `amp list:integrations -p <project>`.

## Keep claims exact

- A successful `deploy` means Ampersand accepted the manifest. It does not prove that data flows.
- Deploying an integration does not update an existing installation. Inspect it before applying an
  explicit patch.
- `list:operations` shows operation activity. Subscribe delivery is observed by the destination.
- If the CLI cannot execute or verify an action, say so.

## Check local delivery

1. Start `listen` to receive local requests.
2. Start `tunnel` to create a public route and temporarily update the destination.
3. Keep payload values hidden unless the user explicitly asks to show them.
4. Stop the tunnel normally and verify that it restored the destination.

## Report

Report the CLI version, project, commands run, remote changes, verification, and any step the
installed CLI could not perform. Distinguish what was proved from what remains unverified.

## If something fails

| What you see | Likely cause | Fix |
| --- | --- | --- |
| `amp deploy` says the project doesn't exist | The project name didn't match | Use the project ID from the dashboard's General Settings |
| `amp deploy` rejects the name | Another integration in the project uses it | Choose a new `name`, and update `integration` in the app |
| `amp: command not found` | The CLI isn't installed | Install it as above |
