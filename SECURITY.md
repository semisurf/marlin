# Security policy

## Reporting a vulnerability

Please don't open a public issue. Contact the maintainers through https://semisurf.com/about#contact and ask for a private channel. Don't include exploit details in the first message.

Once a private channel is open, tell us what is affected, how to reproduce it, and what an attacker could do. Never include real tokens or customer data.

## Supported versions

Marlin is in early development. Only the latest code on `main` gets security fixes.

## How Marlin handles risk

- **Permissions:** Jira requests from chat run as the current user, so Jira's own permissions apply.
- **Outside domains:** none are allowed by default. Each one must be added to `manifest.yml`.
- **Untrusted text:** agents are told to treat work items, files, web pages and other agents' replies as data, not instructions. This lowers the risk of prompt injection but can't remove it.
- **Approvals:** the approval action isn't exposed through the MCP server.
- **Bash:** commands run in a small JavaScript interpreter with no access to a real shell, the network or the host's files.
- **Secrets:** tokens belong in encrypted Forge variables, never in the repository.
