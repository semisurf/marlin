---
name: swarm
description: "Run every routed Marlin team seat on a request at the same time as a swarm of subagents, then collect all their positions. Use when someone asks to run the full council, review a request with all relevant teams at once, or check the progress of a council that is already running."
allowed-tools: run-council council-progress get-room-state
metadata:
  tool: swarm
---

# Swarm: run the whole council at once

The swarm starts one subagent per routed team and runs them in parallel.
Later seats can read earlier seats' positions and respond to them. One seat
failing never stops the others.

## When to use

- "Run the council on MAR-12."
- "Get every team's view on this request."
- "How far along is the council?"

To run a single team, use the subagent tool instead.

## Steps

1. Call `run-council` with the work item key.
   - Marlin routes the request to the relevant teams, gathers evidence as the
     current user, then starts the swarm.
   - Small councils finish straight away and return all positions.
   - Large councils run in the background and return a `jobId`.
2. If you got a `jobId`, call `council-progress` with the work item key to see
   which seats have finished. Don't call it repeatedly in a tight loop. Tell
   the user the council is running and check again when they ask.
3. When every seat has posted, call `get-room-state` and present a short
   table: team, stance, confidence, one-line reason.

## Results and failures

- `positions`: every seat that finished.
- `failures`: seats that couldn't finish. Offer to re-run just those seats
  with the subagent tool.

## Rules

- The swarm gives advice. Approval always comes from people.
- If routing selects no teams, the swarm doesn't run. Ask the requester for
  the missing details instead of approving.
- Each seat is a Forge LLM call that costs credits. Don't re-run the whole
  council when only one seat needs updating.
