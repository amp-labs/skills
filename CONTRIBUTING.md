# Contributing to Ampersand Agent Skills

## Guidelines

- Test skill changes on a real task and describe the result in your pull request. The
  [evals](evals/README.md) run real tasks with and without a skill.
- Give each new skill an arm in `evals/journeys/experiments`. CI fails without one.
- Add guidance only when a test shows that an agent needs it.
- Keep `ampersand` short: the rules agents get wrong, plus links to the docs for the rest. Add a
  rule only when an eval shows agents need it.
- Use the installed `amp` help, not remembered syntax, and depend only on the public commands it
  shows.
- Keep claims exact. Deployment, installation health, operations, and delivery prove different
  things.

## Validate a skill

Install [`pipx`](https://pipx.pypa.io/stable/installation/), then run:

```sh
pipx run \
  --spec "git+https://github.com/agentskills/agentskills.git@69ef37e9424c0a7ea9dd2293b559e43ec8176379#subdirectory=skills-ref" \
  skills-ref validate ./skills/ampersand
```

This runs the reference validator for the
[Agent Skills specification](https://agentskills.io/specification). Its commit is pinned so
validator updates are deliberate.

## Pull requests

Open an issue before starting a large change. Keep pull requests focused and explain why the change
is needed. Use conventional commits: Release Please reads them to choose the next version.
