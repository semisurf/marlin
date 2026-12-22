<p align="center"><img src="docs/images/marlin.svg" width="96" alt="Marlin logo"></p>

# Marlin

A multiplayer agent harness for Jira, built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) and Rovo.

Business requests often need several teams to agree, and the reasons get lost along the way. Marlin is designed to seat the right teams, have each one cite evidence or abstain, and bring the positions together in one decision memo. People always make the final call.

> **Status: early development.** Team lookup, files, web and HTTP requests, and the `bash` sandbox are connected. The live council is not. See [What works today](#what-works-today).

[Watch the concept film](https://youtu.be/XaDT-PZYgq0). It illustrates the full design, including parts that are still in development.

## The agents

| Agent | Role |
|---|---|
| **Marlin** | Orchestrator. Routes requests, runs the council, writes the memo and collects approvals. |
| **Marlin Crew** | Team coworker. Works through one team's checklist and gives that team's position. |
| **Marlin Claw** | Personal assistant. Handles research, files and data for the person chatting with it. |

Rovo agents can't call each other. Marlin is designed to run team seats as separate LLM calls, while people chat with Crew and Claw directly.

## What works today

| Area | Actions | Status |
|---|---|---|
| Teams | `list-teams`, `get-team-profile` | Connected |
| Files on work items | `list-files`, `read-file`, `write-file`, `add-comment` | Connected |
| Tools | `list-tools`, `http-request`, `web-fetch`, `bash` | Connected |
| Request and routing | `get-request-context`, `route-request`, `get-org-context`, `find-precedents` | In development |
| Council | `run-seat`, `run-council`, `council-progress`, `get-room-state`, `post-position` | In development |
| Decisions | `record-decision`, `record-approval`, `create-followups` | In development |
| Outside agents (A2A) | `list-remote-agents`, `ask-remote-agent`, `check-remote-task` | In development |

Actions in development return a `NOT_IMPLEMENTED` error. `web-fetch` and external `http-request` calls are blocked until their domains are added to `manifest.yml`.

`bash` is a small JavaScript interpreter for text tools such as `grep`, `cut` and `sort`. It never runs real shell commands.

## Install

[**Install Marlin on your Jira site**](https://developer.atlassian.com/console/install/ad66122f-7b29-4148-963c-a1020ce0ffbe?signature=AYABeIonqapeIbu4TWqwI%2BiVnOcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBQpnastQwU%2FFGNOaTJWsNMQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJEIfFptjUDDSFQEIAIBEIA7UGhgg7MmQaguaF7aSkdHs9tjWTz4%2B5aC2yYI73W%2FZmdpFrea1ChRWTi6QeyC%2FEkFH7zWTPXXsdQDj%2BMAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEmKDvQJmgwPjeERzuxRbkZAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMctNLpjsC4%2FYk9bd6AgEQgDv%2Bo1Pxa5D6rcomRnwIwnfgpSsvVb%2BFw07IVNzUv3Gskx1uaFnkg2lJz96L5ujdZ1zQjwb3bP8Sc9pA2gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEATFFEdp4JhZKGyEHSXjb0pQAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAytJwI1P7Jv8oen%2F0UCARCAO9K7p1vMRsgrgeLL1ll39NZZkNyR89%2Ba2wHHU0R%2FnSGkCgpuxixONz71vpy6nkfSnpvN7e%2BnrHrXhTI3AgAAAAAMAAAQAAAAAAAAAAAAAAAAALBGOk5MxmmsO0aE0V%2BzFCL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKKE6iVSXR353Y%2BUn8mxHeAGkWb1fLIUvWP7Rflfc7Wo60hh0K2pjqc3H4yXLniKHENJhrDLGYgoPaCOs4QC30wSro%3D&product=jira)

You need to be an admin of a Jira Cloud site with Rovo. Choose your site, approve the permissions, then open Rovo Chat and pick an agent. Marlin is in early development, so try it on a test site first.

## Getting started

To run your own copy, you need Node.js, the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/), and a Jira Cloud site with Rovo where you are an admin.

```sh
git clone https://github.com/semisurf/marlin.git
cd marlin
npm install
forge login
```

Register your copy. This replaces the app ID in `manifest.yml` with yours:

```sh
forge register
```

Then check, deploy and install it:

```sh
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --site your-site.atlassian.net --product jira --environment development
```

## Try it

Open Rovo Chat, choose an agent and ask:

- Marlin: "Show me the teams and their approvers"
- Marlin Crew: "Show me the Legal team's profile"
- Marlin Claw: "List the files on ABC-1"

## Configuration

All settings are optional. See [.env.example](.env.example).

| Variable | Purpose |
|---|---|
| `MARLIN_LLM_MODEL` | Model for team seats. Defaults to `claude-sonnet-5-5`. |
| `A2A_<AGENT_NAME>` | Access token for an outside agent. Always store it encrypted. |

Forge does not read `.env` files. Set deployed values with the CLI, then redeploy:

```sh
forge variables set -e development MARLIN_LLM_MODEL claude-sonnet-5-5
```

## Project layout

```text
manifest.yml       Agents, skills, actions, MCP server and permissions
src/index.js       Entry points and action handlers
src/services/      One file per team: rules, checklist and approver role
src/tools/         Router, files, HTTP, bash, subagent, swarm and A2A client
skills/services/   One Rovo skill per team
skills/tools/      One Rovo skill per tool
```

## More

[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

## Contact

Questions or feedback: [open an issue](https://github.com/semisurf/marlin/issues) or email [hrudu.shibu@semisurf.com](mailto:hrudu.shibu@semisurf.com).

## Licence

[MIT](LICENSE)
