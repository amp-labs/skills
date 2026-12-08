<br />
<div align="center">
  <a href="https://www.withampersand.com/">
    <img src="https://res.cloudinary.com/dycvts6vp/image/upload/v1723671980/ampersand-logo-black.svg" height="30" alt="Ampersand logo">
  </a>
  <br />
  <a href="https://github.com/amp-labs/skills/releases">
    <img src="https://img.shields.io/github/v/release/amp-labs/skills?filter=ampersand-v%2A&amp;label=ampersand" alt="Latest ampersand release">
  </a>
  <a href="https://github.com/amp-labs/skills/actions/workflows/check.yml">
    <img src="https://github.com/amp-labs/skills/actions/workflows/check.yml/badge.svg" alt="Validation status">
  </a>
</div>

# Ampersand Agent Skills

Official [Agent Skills](https://agentskills.io/specification) for using Ampersand.

## Skills

- [`ampersand`](skills/ampersand): Build and maintain Ampersand integrations: set one up, add the
  install UI, receive webhook deliveries, change or investigate an integration, and run the
  [`amp` CLI](https://github.com/amp-labs/cli). It lists the rules agents most often get wrong and
  points to the docs for the rest.

## Install

Install with [`npx skills`](https://github.com/vercel-labs/skills):

```sh
npx skills add amp-labs/skills -g
```

Or copy the skill manually. For Codex:

```sh
cp -r skills/ampersand ~/.agents/skills/
```

`ampersand` replaces the `amp-cli` and `amp-new-integration` skills. If you installed either, delete
its directory from the same skills folder (for example, `~/.agents/skills/amp-cli`) so agents stop
loading it.

Then ask:

```text
Use $ampersand to connect HubSpot to this app.
Use $ampersand to add another object to our HubSpot integration.
```

## Develop

Install [`pipx`](https://pipx.pypa.io/stable/installation/), then run:

```sh
pipx run \
  --spec "git+https://github.com/agentskills/agentskills.git@69ef37e9424c0a7ea9dd2293b559e43ec8176379#subdirectory=skills-ref" \
  skills-ref validate ./skills/ampersand
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a change.

## License

[MIT](LICENSE)
