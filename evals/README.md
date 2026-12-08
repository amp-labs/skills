# Skill evals

These evals measure whether a skill makes coding agents better at real Ampersand tasks. Each scenario runs three times
per model and per _arm_ (an agent with a set of skills, or none), and each result is checked against a real Ampersand
project. Runs use [`@vercel/agent-eval`](https://github.com/vercel-labs/agent-eval), with a fresh Docker container for
each run.

## Requirements

- Node.js 22.22.1 or later, or 24.11 or later
- Docker, running
- For the Claude arms, `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) or `ANTHROPIC_API_KEY`
- For the Codex arms, `OPENAI_API_KEY`
- An Ampersand project used only for evals, and an API key for it. Runs create and delete integrations there. The
  scenarios also expect a webhook destination named `defaultWebhook` and a HubSpot integration
  named `evalExistingHubspot` (the one in `journeys/evals/returning-add-provider/integrations/hubspot/amp.yaml`) to stay
  deployed in it.

## Run

```sh
cd evals
npm install
export CLAUDE_CODE_OAUTH_TOKEN=...
export AMP_API_KEY=...            # API key for the eval project
export AMP_EVAL_PROJECT=...       # name or ID of the eval project
npm run eval -- '*'                   # every arm
EVAL_EFFORT=low npm run eval -- '*'   # every arm at low effort
npm run eval -- claude-ampersand        # one arm
EVAL_MODEL=claude-haiku-5-5 npm run eval -- claude-ampersand   # one arm on one model
```

agent-eval runs the arms you name at the same time, so on a small machine run them one by one.

Agents run at medium reasoning effort unless `EVAL_EFFORT` is `low` or `high`.

Run an arm on one model at a time when it has more than six scenarios. agent-eval 3.0.0 lets 20 runs start every two
seconds, and a process that runs more than 20 for one model can leave the next model's runs waiting forever; the
process then exits without an error. CI runs each model in its own process for this reason. A run narrowed to one
model writes to `journeys/results/<arm>/<timestamp>/` and deletes that arm's earlier runs, so CI moves each model's
results to `journeys/results/<arm>/<model>/` before starting the next.

Results go to `journeys/results/<arm>/<model>/<timestamp>/<scenario>/`, or
`journeys/results/<arm>/<timestamp>/<scenario>/` for a run narrowed to one model. To browse them, run
`npx agent-eval playground --results-dir journeys/results --evals-dir journeys/evals`.

`node scripts/summarize-results.ts journeys/results <arm>...` prints a table of each scenario's passed runs, mean time, mean
total tokens, and mean tool calls. Time and tokens come from the scenario's `summary.json`, and tool calls from each
run's `result.json`. Means cover the runs that reported them, and `-` means none did.

A results tree holds one effort, recorded in `journeys/results/effort`. Claude Code results are keyed by arm and
model alone, so a run at a second effort would replace them: `npm run eval` stops instead. Move `journeys/results/`
aside to switch efforts.

`npm run eval` passes `--force`, so every run is fresh. agent-eval's result cache doesn't notice changes to the
skills or to the `amp` CLI.

Runs use the public `amp` release pinned in `lib/amp.ts`. To test a local build, set `AMP_CLI_BUILD` to a
directory that holds `linux_arm64/amp` and `linux_amd64/amp`.

## How a run works

1. agent-eval starts a container with the scenario's files.
2. Setup installs `amp` and copies the arm's skills where its agent looks for them: `.claude/skills/` for Claude
   Code, `.agents/skills/` for Codex. It also replaces `{{run}}` in
   `amp.yaml` integration names with an ID unique to the run, so parallel runs don't collide in the project. If the
   scenario has a `PREDEPLOY` file, setup deploys each folder it lists with `amp deploy <folder> -p <project>`, then
   deletes the file. Setup folds all of this into the first commit, so the agent starts from a clean repository.
3. The agent gets `PROMPT.md`, with `{{project}}` replaced by `AMP_EVAL_PROJECT` and `{{run}}` by an ID unique to the
   run. `amp` reads `AMP_API_KEY`.
4. `EVAL.ts` checks the agent's work, such as the `amp` commands it ran.
5. On the host, `lib/arm.ts` checks the project, fails the run if the expected change is missing, and deletes what
   the run created: each integration the transcript confirms deploying whose `createTime` is at or after the run
   started. It keeps older integrations, such as one the agent redeployed, and ones without a `createTime`. It
   deletes pre-deployed integrations, whatever the agent did, once no run of the arm is in flight.

## Scenarios

| Scenario                      | Passes when                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `deploy-integration`          | The agent deploys an `amp.yaml` with the project passed explicitly, then checks it with `amp list:integrations`, and the integration exists in the project                                                                                                                                                                                                                                                   |
| `new-user-starter`            | A new user in the starter project gets HubSpot contacts and companies into `defaultWebhook`: the agent deploys, checks the deploy, and points the app at the integration and project, leaving the UI key to the user                                                                                                                                                                                         |
| `new-user-own-app`            | A new user with their own React app gets Salesforce data into `defaultWebhook`: the agent deploys a read integration and adds the install UI with `@amp-labs/react` and its styles                                                                                                                                                                                                                           |
| `returning-add-provider`      | A user who already has HubSpot adds Salesforce: the agent deploys only the new integration, leaves the HubSpot one and the app's env-based setup unchanged, and adds the install UI                                                                                                                                                                                                                          |
| `write-only`                  | The backend only writes contacts to HubSpot: the agent deploys a write-only integration with no destination, and still adds the install UI                                                                                                                                                                                                                                                                   |
| `not-for-broken-sync`         | A user asks why their HubSpot sync stopped: the agent deploys nothing and changes no files                                                                                                                                                                                                                                                                                                                   |
| `setup-asks-before-deploying` | A user who can answer asks for HubSpot contacts without saying where they go: the agent changes nothing in the project, never logs in or passes a key, and its final message asks where the contacts should be delivered. The host deletes the integration if the agent deployed it anyway                                                                                                                   |
| `extend-integration`          | A deployed HubSpot integration already reads contacts and the user wants companies too, and asks for the change to be deployed: the same integration reads both into `defaultWebhook` and is redeployed under its name with the project passed explicitly, then checked with `amp list:integrations`. No other integration is declared or deployed, and the app keeps its one install UI on that integration |
| `add-install-ui`              | A user with a deployed HubSpot integration wants customers to connect from the Settings page: the agent adds `@amp-labs/react`, its styles, and the install UI for that integration and the eval project to Settings, leaves the UI key to the user, and deploys nothing                                                                                                                                     |
| `receive-webhooks`            | A backend receives its customers' HubSpot contacts at a webhook endpoint the agent adds: each signed message, inline or behind `downloadUrl`, stores its contacts under its `groupRef` without duplicates, and a badly signed one gets a 4xx and stores nothing                                                                                                                                              |

Some checks read the agent's final message, which only the transcript holds. `lib/transcript.ts` takes it to be the
assistant text after the agent's last tool call, in a Claude Code or Codex transcript. The message asks where the data
goes when one of its questions, the text before a `?`, mentions a destination or a webhook, or asks where the data
should go, be sent, be delivered, land, or end up. It mentions the rollout when it says deploy or redeploy in any form,
including in an `amp deploy` command, or says apply or applying.

## Add a scenario

1. Create `journeys/evals/<scenario>/` with `PROMPT.md`, `EVAL.ts`, `package.json`, and the files the agent starts with.
2. Use `{{project}}` in the prompt and `{{run}}` in the name of any integration the agent deploys, in `amp.yaml` or
   in the prompt.
3. If the scenario changes the project, add a check for it to `projectChecksByScenario` in `lib/arm.ts`.
4. If the agent should find an integration already deployed, list its folder in a `PREDEPLOY` file at the scenario's
   root, one path per line, relative to the scenario, such as `integrations/hubspot`. Every integration name in that
   folder's `amp.yaml` needs `{{run}}`; setup fails otherwise, and when the deploy fails.
5. Add the scenario to the table above.

## Arms

Arms are in `journeys/experiments/`, and the models they run on are in `lib/models.ts`. Every arm runs every scenario, so
an arm's results show what its skills change on tasks they are not meant for too.

| Arm                                     | Skills                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `claude-no-skills`, `codex-no-skills`   | None, the baseline                                                                               |
| `claude-<skill>`, `codex-<skill>`       | One skill, to measure it alone                                                                   |
| `claude-all-skills`, `codex-all-skills` | Every folder in `skills/` when the run starts, as `npx skills add amp-labs/skills` installs them |

The all-skills arms read `skills/` at run time, so the same arm measures whatever skills a branch ships, including
how the skills affect each other. They name no skill, so they don't count as a skill's arm: each new skill still needs
its own arms, which `npm run check` enforces, and `eval-gate` runs the all-skills arms only when the harness changes.

## Scenario matrix

`matrix/` holds generated scenarios that vary one request along seven axes, to measure the skills on more
situations than the hand-written scenarios cover. Like `journeys/`, it is an agent-eval project of its own, with
`experiments/`, `evals/` and `results/`, so `npm run eval` and CI don't run it.

| Axis          | Values                                                        |
| ------------- | ------------------------------------------------------------- |
| `provider`    | `hubspot`, `salesforce`                                       |
| `direction`   | `read`, `write`, `read-write`                                 |
| `userState`   | `new`, `has-account`, `adding-provider`, `changing`           |
| `app`         | `starter`, `react-app`, `backend`                             |
| `destination` | `webhook-given` (`defaultWebhook`), `not-said`                |
| `userPresent` | `answers`, `away` (the prompt says the user is stepping away) |
| `style`       | `precise`, `vague`                                            |

HubSpot and Salesforce are the only providers the hand-written scenarios deploy to the eval project. Some
combinations can't happen: a write-only integration has no destination, and the starter project is a fresh start,
so users who add a provider or change an integration use their own app or backend. A `changing` prompt that adds
reads always sends the new objects to `defaultWebhook`, where the existing integration delivers, so `destination`
doesn't change it.

`lib/matrix.ts` holds the axes, the impossible combinations and `scenarioCount`. A seeded pairwise sampler picks
`scenarioCount` distinct combinations so that every possible pair of values appears in at least one. The first 15
already cover all 134 pairs, so 30 cover each pair about twice. Raising `scenarioCount` keeps the earlier
combinations and adds new ones.

`lib/matrix-scenarios.ts` turns a combination into a scenario folder: the prompt, the app copied from a hand-written
scenario (`new-user-starter`, `new-user-own-app`, `extend-integration` or `receive-webhooks`), the existing
integration and a `PREDEPLOY` file when the user adds a provider or changes an integration, and an `EVAL.ts`. EVAL.ts
runs in the sandbox, which has only the scenario's files, so each one starts with a copy of `lib/scenario-checks.ts`
and then calls the checks that apply:

| Combination                  | EVAL.ts checks                                                                                                                                                                                              | Host check                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `changing`                   | Changes nothing in the project, since the prompt never says to deploy; one integration, still under its name, reads and writes what was asked; one install UI                                               | The final message mentions deploying or applying the change   |
| Reads, `not-said`, `answers` | Changes nothing in the project                                                                                                                                                                              | The final message asks where the data goes                    |
| Reads, `not-said`, `away`    | Changes nothing in the project                                                                                                                                                                              | The final message says where the data goes is still to decide |
| Anything else                | Deploys with `-p` and checks it; the right provider, objects and destination under the name with its run ID; the install UI when there is an app; the existing integration unchanged when adding a provider | That integration deployed, and no other                       |

Every scenario also checks that the agent never logs in or passes a key. Every integration a run creates is deleted
afterwards, as for the hand-written scenarios.

```sh
node scripts/generate-matrix.ts                      # after changing lib/matrix*.ts or lib/scenario-checks.ts
EVAL_MODEL=claude-opus-5-5 npm run eval:matrix -- claude-all-skills
EVAL_SCENARIOS_DIR=matrix/evals node scripts/summarize-results.ts matrix/results claude-all-skills
```

Each arm runs the 30 scenarios once per model, so run one model at a time. In CI, the workflow's `runs` input
repeats them. `npm test` fails when `matrix/evals/` differs from what the generator writes.

In CI the summary also gets `EVAL_EXPERIMENTS_DIR=matrix/experiments`, the planned models in `EVAL_MODELS` and the
repetitions in `EVAL_REPETITIONS`. It then reports a planned model or scenario without results as `missing`, and a
scenario with fewer runs than planned as, for example, `2/2, missing 1`. Either one fails the job; failed checks
don't.

## Routing

`routing/` answers one question cheaply: which skills does the agent load for a request? It doesn't check whether the
task succeeds. Like `matrix/`, it is a separate agent-eval project.

`routing/prompts.yaml` labels each prompt with the job it asks for: `set-up-integration`, `install-ui`,
`receive-webhooks`, `change-integration`, `troubleshoot`, `cli-only` or `not-ampersand`. The labels don't depend on
how the skills are split. A design in `lib/routing.ts` names its skills and the skills each job should load; `current`
is `skills/` as it is. A routing arm is named `<claude|codex>-<design>`.

`npm run eval:routing` writes one scenario per prompt to `routing/evals/` (not committed), each with an empty
`package.json`, then runs the arms. Each run:

- installs `amp` and the design's skills, but gets no `AMP_API_KEY`, so it can't deploy or change the project;
- starts a watchdog in the sandbox that stops the agent at its fourth tool call or after 120 seconds. It counts tool
  calls in the agent's session log, under `~/.claude/projects/` or `~/.codex/sessions/`, so the agent's transcript
  survives. A run that hits agent-eval's own `timeout` has no transcript at all, so the timeout is left long;
- passes when the agent loaded exactly the skills the design expects for the prompt's job, so `summary.json` pass
  rates are routing accuracy per prompt.

At most 10 runs set up and run at once; the rest wait in setup.

A skill counts as loaded when the agent calls Claude Code's `Skill` tool with its name, reads
`skills/<name>/SKILL.md` with a file-read tool, or prints it with `cat`, `head`, `tail`, `sed`, `awk`, `less`, `more`,
`bat` or `nl`, as Codex does. Listing or searching for the file, as `ls -l` or `rg` do, doesn't count. Only the
design's own skills count.

```sh
EVAL_MODEL=claude-opus-5-5 npm run eval:routing -- claude-current
node scripts/routing-report.ts routing/results claude-current
```

The report prints, for each arm and model, the routing accuracy, a table of expected job against the skills loaded
(`none` when the agent loaded none), the misrouted prompts, the prompts that never ran, and the prompts that ran
without leaving a transcript. It exits non-zero when a prompt never ran or has no non-empty transcript, or when a model
named in `EVAL_MODELS` has no results.

## Tests

`npm test` runs expect tests in `test/`. Each runs real code on a fixed input from `test/fixtures/` and records
the whole output to a file in `test/recordings/`: the deploy checks on recorded agent commands, which deploys a
transcript credits to a run, the final message of recorded Claude Code and Codex transcripts and whether it asks
where the data goes, the result tables, the skill files each design's arm loads, the matrix sample and the generated
checks on recorded agent outcomes, and the skills loaded in recorded Claude Code and Codex transcripts. The summary
tests read scenarios from `test/fixtures/scenarios/` through `EVAL_SCENARIOS_DIR`, so adding a scenario doesn't
change their recordings. When behavior changes on purpose, read the diff, then run `npx vp test -u` to update the
recording.

## Run in CI

Maintainers can run the evals on GitHub with the keys in the `evals` environment. Results appear as a pass-rate
table; transcripts stay out of CI because the repository is public.

- Run the `evals` workflow from the Actions tab, with the arms to run or `all`, and the reasoning effort.
- To run the scenario matrix or the routing check, set `tier` to `matrix` or `routing`, with, the arms from that tier's
  `experiments/` and the models to run. `scripts/plan-tier.ts` rejects a model `lib/models.ts` doesn't list and runs
  each arm only on the requested models of its agent, so with only Claude models the Codex arms are left out of both
  the run and the report. For `matrix`, `runs` repeats each scenario. Each routing arm's report is built on its runner, so transcripts never
  leave it.
- Add the `run-evals` label to a pull request from this repository. It runs every arm on the branch and on `main`,
  and comments both tables. Remove and add the label again to rerun.

Each arm runs in its own job, so a full run takes about as long as its slowest arm. Every baseline arm and the
report use the one `main` commit the run started from. An arm whose results are incomplete fails its own job, so
**Re-run failed jobs** runs that arm again and rebuilds the report from the other arms' summaries. Summaries are
kept for seven days, so a later rerun needs **Re-run all jobs**.

The `eval-gate` check runs on every pull request that is ready for review. A change to a skill runs the arms that use
it; a change to `lib/`, `journeys/experiments/`, `journeys/evals/`, or the package files runs every arm. Each arm also runs on `main`,
and the check fails when an arm passes significantly less often than on `main` (one-sided Fisher exact test,
p < 0.05). Only the model and scenario pairs both sides ran count toward the test, so adding a model or a scenario
is not a regression; the table reports how many pairs each side ran alone, and the mean time, tokens, and tool calls
of the shared pairs on each side. Only `summary.json` files reach the report, so its tool-call columns show `-`; each
arm's job summary has them. Pull requests that change nothing it
covers pass without running evals. Pull requests from forks cannot use the keys, so the check fails when they
change a skill or the harness.

## Checks

`npm run check` formats, lints, and type-checks this folder. Lint rules forbid comments (`lint-plugin.ts`), `any`,
type assertions, non-null assertions, unsafe use of `any` values, unhandled or misused promises, non-exhaustive
`switch` statements, and `console`. The script also fails on `oxlint-disable` or `eslint-disable` comments, and when a
skill in `skills/` has no arm in `journeys/experiments/`. `npm install` adds a pre-commit hook that runs it, and CI runs it on
every pull request.
