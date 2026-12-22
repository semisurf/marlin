# Contributing to Marlin

Thanks for helping. For anything bigger than a small fix, open an issue first so we can agree on the approach. Report security problems as described in [SECURITY.md](SECURITY.md), not in an issue.

## Set up

Follow [Getting started](README.md#getting-started). Use your own app ID for testing, and leave that change to `manifest.yml` out of your pull request.

## Make a change

1. Create a branch from `main`.
2. Keep the change focused, and match the style of the code around it.
3. Run `forge lint`, and try the change on a development site.
4. Update the docs and the "Unreleased" section of [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request that says what changed, why, and how you tested it.

There is no automated test suite yet. Adding one is on the [roadmap](ROADMAP.md).

Commit messages follow the `type(scope): summary` pattern, for example `feat(tools): add file search`.

## Code rules

- Plain JavaScript with ES modules, and comments that someone new to Forge can follow.
- Prefer `asUser()` for Atlassian requests. Explain any use of `asApp()`.
- Add a permission scope or outside domain only when it is needed, and explain why in the pull request.
- Never commit tokens, `.env.local` or customer data.

## Add or change a team

1. Edit or add a file in `src/services/`, and register new teams in `src/services/index.js`.
2. Update `skills/services/<team-key>/SKILL.md`. Its `name` must match the folder name.
3. For a new team, add its `rovo:skill` module to `manifest.yml` and list it under the agents that need it.

## Add an action

1. Add the action to `manifest.yml`. Module keys must be unique across the whole file.
2. Add its handler and `TOOL_CATALOGUE` entry in `src/index.js`.
3. If a skill uses it, add it to both `allowed-tools` in `SKILL.md` and `dependencies.tools` in the manifest.
4. Add it to `rovo:mcp` only if outside agents can safely use it. Never expose approvals.

By contributing, you agree that your work is licensed under the [MIT licence](LICENSE) and that you will follow the [code of conduct](CODE_OF_CONDUCT.md).
