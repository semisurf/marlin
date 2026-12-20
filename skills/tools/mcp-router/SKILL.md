---
name: mcp-router
description: "Discover which Marlin tools are available, what inputs each needs and how to read their results and errors. Use before calling an unfamiliar Marlin tool, when a Marlin tool returns an error, or when an outside MCP client is connecting to Marlin for the first time."
allowed-tools: list-tools
metadata:
  tool: mcp-router
---

# Marlin tool router

Every Marlin tool, whether called by a Rovo agent or an outside MCP client,
goes through one router. The router checks inputs, runs the tool and always
answers in the same shape. This skill explains that shape.

## Discover the tools

Call `list-tools` to get every available Marlin tool with its description and
inputs. Use it when you're unsure which tool fits or what it expects.

## Every result has the same shape

Success:

```json
{ "ok": true, "data": { ... } }
```

Failure:

```json
{ "ok": false, "error": { "code": "INVALID_INPUT", "message": "issueKey is required" } }
```

Always check `ok` before using `data`.

## Error codes

| Code | Meaning | What to do |
|---|---|---|
| `INVALID_INPUT` | An input is missing or malformed | Fix the input named in the message and call again. |
| `UNKNOWN_ACTION` | The tool doesn't exist | Call `list-tools` and pick a listed tool. |
| `NOT_FOUND` | The work item or record doesn't exist, or the user can't see it | Tell the user. Don't guess another key. |
| `FORBIDDEN` | The user isn't allowed to do this | Explain who can, for example an approver role. Never retry as someone else. |
| `INTERNAL_ERROR` | Something unexpected failed | Try once more. If it fails again, report it. |

The `message` is written to be shown to the user, so relay it plainly.

## Rules

- Never call the same failing tool repeatedly with the same input.
- Inputs you send are checked. The user's identity always comes from the
  platform, never from your inputs, so don't try to pass a user or account ID
  to act on someone else's behalf.
