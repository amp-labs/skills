# Ampersand Agent Skills

An [Agent Skill](https://agentskills.io) that helps coding agents build and maintain
[Ampersand](https://www.ampersand.ai/) integrations.

The `ampersand` skill covers setting up an integration, adding the React install UI, receiving
webhook deliveries in a backend, changing or investigating an existing integration, and running the
[`amp` CLI](https://github.com/amp-labs/cli). It holds the rules agents most often get wrong and
points to the [Ampersand docs](https://docs.ampersand.ai/) for the rest.

## Install

```sh
npx skills add amp-labs/skills --skill '*'
```

This installs every skill into the current project. Add `-g` to install them for all your projects.
Install them all: each use-case skill below hands off to `ampersand`.

Or install the `ampersand` plugin:

- Claude Code: `/plugin install ampersand --marketplace amp-labs/skills`
- Codex: `codex plugin marketplace add amp-labs/skills`, then install `ampersand` from `/plugins`
- Cursor: Customize, then From GitHub Repository, with `amp-labs/skills`

Or copy the skills yourself:

```sh
git clone https://github.com/amp-labs/skills.git

# Claude Code
mkdir -p ~/.claude/skills && cp -r skills/skills/ampersand* ~/.claude/skills/

# Codex
mkdir -p ~/.agents/skills && cp -r skills/skills/ampersand* ~/.agents/skills/
```

Then ask your agent, for example:

```text
Connect HubSpot to this app with Ampersand.
Add another object to our HubSpot integration.
```

## Use cases

Your agent loads `ampersand` on its own for any Ampersand task. To start a use case by name, call
its skill. Type `/name` in Claude Code (`/ampersand:name` from the plugin) and Cursor, or `$name` in
Codex. The agent never loads these on its own.

| Skill | Use it to |
| --- | --- |
| `ampersand-add-integration` | Add a provider such as HubSpot or Salesforce to your app |
| `ampersand-update-integration` | Add objects, fields or actions to a deployed integration |
| `ampersand-customize-ui` | Add or style the install UI from `@amp-labs/react` |
| `ampersand-fix-integration` | Find out why an integration or sync broke, without changing anything |
| `ampersand-cli` | Run a one-off `amp` task, such as deploying or checking an installation |

`ampersand` replaces the `amp-cli` and `amp-new-integration` skills. If you installed either, delete
its directory (for example, `~/.agents/skills/amp-cli`) so your agent stops loading it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
