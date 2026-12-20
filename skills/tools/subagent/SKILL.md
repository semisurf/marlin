---
name: subagent
description: "Run a single Marlin team seat, such as Finance or Legal, as its own focused subagent that reviews a request against that team's checklist and evidence and posts a structured position. Use when one team's position is missing, needs to be re-run after new information, or a user asks for one team's view."
allowed-tools: run-seat get-room-state
metadata:
  tool: subagent
---

# Subagent: run one team seat

A subagent is a separate, focused review by one team. It sees only that
team's role, checklist and the evidence for the request, and must answer in a
fixed format. Marlin checks the answer in code: a position that cites no
evidence is automatically turned into an abstention.

## When to use

- One routed team hasn't posted a position yet.
- New information arrived and one team should look again.
- A user asks "what would Legal say about MAR-12?"

To run every team at once, use the swarm tool instead.

## Steps

1. Call `get-room-state` with the work item key to see which teams have
   already posted, and whether the team you want is one of the routed teams.
2. Call `run-seat` with `issueKey` and `teamKey` (for example `finance`).
   Marlin gathers the request, the team's policy evidence and precedents,
   runs the subagent and saves its position.
3. Report the result: stance, confidence, the summary, and any conditions or
   questions.

## Reading the result

| Field | Meaning |
|---|---|
| `stance` | approve, approve-with-conditions, reject or abstain |
| `confidence` | low, medium or high |
| `summary` | The position in at most three sentences |
| `conditions` | What must happen first, for approve-with-conditions |
| `evidence` | The sources the position relies on |
| `questions` | What the requester must answer |

## Rules

- A subagent position is advice. It never counts as an approval.
- If the stance is `abstain`, tell the user what evidence is missing.
- Re-running a seat replaces that team's earlier position, so only re-run
  when something has changed, and say so.
- Subagents use Forge LLMs, which cost credits. Don't run seats needlessly.
