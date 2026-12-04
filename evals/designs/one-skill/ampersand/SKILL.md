---
name: ampersand
description: Builds and maintains Ampersand integrations, which let an app read and write its customers' data in SaaS tools such as HubSpot, Salesforce, GitHub or NetSuite. Use to start with Ampersand or connect another provider, add the React install UI to an app, receive Ampersand webhook deliveries in a backend, add objects or fields to an integration that already works or find out why one stopped, and run amp CLI commands. Not for work on the amp CLI product itself, including its code, commands, tests, bugs or documentation.
---

# Ampersand

Ampersand lets the user's product read and write data in their end users' SaaS tools. This file has
the rules for every Ampersand task. Each job has its own reference: read the one that matches before
you act.

## Pick the reference

| The user wants to | Read |
| --- | --- |
| Start with Ampersand, or connect a provider such as HubSpot to their app, for a first integration or another one | `references/set-up-integration.md` |
| Let their customers connect from a page of their React app | `references/install-ui.md` |
| Receive the records Ampersand delivers at an endpoint in their backend | `references/receive-webhooks.md` |
| Add objects or fields to an integration that already works, or find out why one stopped | `references/change-integration.md` |
| Run, look up or check an `amp` command, or inspect projects, destinations, installations or operations | `references/cli.md` |

Setting up an integration includes the install UI and, when data goes to the user's own backend, the
webhook handler. The setup reference says when to read the others.

## Terms

Explain these terms the first time each comes up:

| Term | What it is | Where it lives |
| --- | --- | --- |
| Org and project | The user's Ampersand account and workspace. Use one project for dev and a separate one for prod. | Ampersand dashboard |
| Provider | The SaaS tool being connected, such as HubSpot | |
| Provider app | The OAuth app end users sign in through. Only OAuth providers need one. | Provider's portal, then the dashboard |
| Integration | What to read, write or subscribe to, written in `amp.yaml` and deployed with the CLI | The user's repo |
| Destination | Where Ampersand delivers data it reads, such as a webhook URL. Only reads and subscribes need one. | Ampersand dashboard |
| Installation | Created when an end user connects their account and finishes setup | Ampersand |
| UI Library key | The API key for the install UI in the browser | Ampersand dashboard |
| Server or CLI key | The API key for the user's backend and for automated deploys. Create a new one for each use. | Ampersand dashboard |

The user is the builder, the developer setting up Ampersand. The end user is the builder's customer,
who connects their own account. While testing, the user plays the end user with a test account.

## Rules

- Confirm the Ampersand project before any change, and pass it to every command with `-p <project>`.
- Run `amp <command> --help` before using a command, and use only commands that `amp --help` lists.
  If `amp` or a command you need is missing, say what is missing and stop. Don't switch to another
  interface.
- Run `amp list:projects` to check access. If it works, you're signed in: don't run `amp login`.
  `amp login` opens a browser for the user to sign in, so never run it when no one is there to do
  that, as in an automated run.
- Never ask for a secret in chat or put one in a command or log. The user types secrets into the
  dashboard or the CLI's masked prompt.
- Check what exists before creating, updating or deleting anything, and reuse it. Require the user to
  identify the exact resource; don't pick a likely match from names or past activity.
- Before a remote change, state the project and the resource. Ask for confirmation unless the user
  already asked for that exact change.
- Asking for an integration, or for a change to one that already works, in a project the user
  named is asking to deploy it there, so deploy without asking again. A change keeps the deployed
  name. A name can't change once deployed: before any customer connects, fix a wrong name by
  deploying under the right one and deleting the old one.
- Names must match exactly. Keep the names the user gives. The `name` in `amp.yaml` must equal
  `integration` in the app, and every `destination` in `amp.yaml` must equal a destination in the
  dashboard.
- After each change, check it with a read command and tell the user what you checked. A successful
  `amp deploy` means Ampersand accepted the file; it doesn't prove that data flows.

## Working with the user

- **Check that you can run commands.** Run `amp version`. If you can't run commands here, as in a
  chat app or a locked-down sandbox, switch to guided mode: give the user each command to run
  themselves, ask them to paste the output, and continue from it. Never ask them to paste secrets or
  tokens.
- **Use the question tool whenever your agent has one,** for choices and to confirm a manual step,
  with options like "Done", "I need help" and "Skip for now". Without one, ask in one message and end
  your turn.
- **Keep working while the user does their part.** Give the user every manual task at once, carry on
  with the work that doesn't depend on them, and pause only before a step that does. Don't write or
  deploy anything that depends on an unanswered question.
- **If no one can answer,** as in an unattended run, stop before the first step that needs the user
  and list what they need to do. A question with a default doesn't need the user: use the default
  and say which one you used.
- **Report what you proved.** End with what you changed, what you checked yourself, what only the
  user confirmed, and what is left for them to do.
