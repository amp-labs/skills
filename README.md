# Ampersand Agent Skills

An [Agent Skill](https://agentskills.io) that helps coding agents build and maintain
[Ampersand](https://www.ampersand.ai/) integrations.

The `ampersand` skill covers setting up an integration, adding the React install UI, receiving
webhook deliveries in a backend, changing or investigating an existing integration, and running the
[`amp` CLI](https://github.com/amp-labs/cli). It holds the rules agents most often get wrong and
points to the [Ampersand docs](https://docs.ampersand.ai/) for the rest.

## Install

```sh
npx skills add amp-labs/skills
```

This installs into the current project. Add `-g` to install it for all your projects.

Or copy the skill yourself:

```sh
git clone https://github.com/amp-labs/skills.git

# Claude Code
mkdir -p ~/.claude/skills && cp -r skills/skills/ampersand ~/.claude/skills/

# Codex
mkdir -p ~/.agents/skills && cp -r skills/skills/ampersand ~/.agents/skills/
```

Then ask your agent, for example:

```text
Connect HubSpot to this app with Ampersand.
Add another object to our HubSpot integration.
```

`ampersand` replaces the `amp-cli` and `amp-new-integration` skills. If you installed either, delete
its directory (for example, `~/.agents/skills/amp-cli`) so your agent stops loading it.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
