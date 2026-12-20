/**
 * Swarm tool.
 *
 * Runs many subagents (one per team seat) for the same request and collects
 * their positions. Two modes:
 *
 * 1. In-process (`runSwarm`): seats run in parallel inside the current Forge
 *    function, a few at a time. Fast and simple, good for small councils.
 *    Watch the function time limit: each seat is a model call that can take
 *    several seconds.
 *
 * 2. Queued (`enqueueSwarm` + `createSeatConsumer`): each seat becomes an
 *    event on a Forge async queue and runs in its own function invocation.
 *    Use this for large councils. Progress is visible because every seat
 *    saves its own position when it finishes.
 *
 * IMPORTANT for queued mode: queue consumers run WITHOUT a signed-in user, so
 * `api.asUser()` is not available there. Gather evidence as the user BEFORE
 * enqueueing and put it in the event, and check the user's permissions at
 * that point too. The consumer then only runs the model and saves the result.
 */
import { Queue } from '@forge/events';
import { runSubagent } from './subagent.js';

// Must match the queue key declared in manifest.yml (consumer module).
export const SEAT_QUEUE_KEY = 'marlin-council-seats';

const DEFAULT_CONCURRENCY = 3;
// Forge limits the size of each queue event; keep evidence well under it.
const MAX_EVENT_EVIDENCE_CHARS = 60_000;

/**
 * Runs async `worker` over `items`, at most `limit` at a time, and returns
 * results in the same order as `items`. Each result is either
 * { ok: true, value } or { ok: false, error }, so one failure never stops
 * the others (like Promise.allSettled, but with a concurrency limit).
 */
async function mapWithLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;

  async function lane() {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = { ok: true, value: await worker(items[index], index) };
      } catch (error) {
        results[index] = { ok: false, error };
      }
    }
  }

  const lanes = Array.from({ length: Math.min(limit, items.length) }, lane);
  await Promise.all(lanes);
  return results;
}

/**
 * Runs every seat in parallel inside this function.
 *
 * Seats run in the given order, `concurrency` at a time. Seats in later
 * batches can see the positions of seats that already finished, which lets
 * them respond to each other while still running quickly.
 *
 * @param {object} input
 * @param {{ team: object, evidence?: object[] }[]} input.seats - one entry per
 *   routed team: its team service and the evidence gathered for it.
 * @param {object} input.request - the normalised request.
 * @param {object[]} [input.existingPositions] - positions posted before this run.
 * @param {number} [input.concurrency]
 * @param {(position: object) => Promise<void>} [input.onPosition] - called as
 *   each seat finishes, e.g. to save it straight away.
 * @param {Function} [input.runSeat] - replaceable for testing; defaults to runSubagent.
 * @returns {Promise<{ positions: object[], failures: { teamKey: string, message: string }[] }>}
 */
export async function runSwarm({
  seats,
  request,
  existingPositions = [],
  concurrency = DEFAULT_CONCURRENCY,
  onPosition,
  runSeat = runSubagent,
}) {
  // Shared, growing list so later seats see earlier answers.
  const posted = [...existingPositions];

  const results = await mapWithLimit(seats, concurrency, async ({ team, evidence = [] }) => {
    const position = await runSeat({
      team,
      request,
      evidence,
      otherPositions: posted.filter((item) => item.teamKey !== team.key),
    });
    posted.push(position);
    if (onPosition) await onPosition(position);
    return position;
  });

  const positions = [];
  const failures = [];
  results.forEach((result, index) => {
    if (result.ok) {
      positions.push(result.value);
    } else {
      const teamKey = seats[index].team.key;
      console.error(`swarm: seat ${teamKey} failed: ${result.error.message}`);
      failures.push({ teamKey, message: 'This seat could not finish. It can be re-run.' });
    }
  });

  return { positions, failures };
}

/**
 * Trims evidence so a queue event stays under the size limit. Later items
 * are dropped first, since callers list the most relevant evidence first.
 */
function fitEvidence(evidence) {
  const kept = [];
  let size = 0;
  for (const item of evidence) {
    const itemSize = JSON.stringify(item).length;
    if (size + itemSize > MAX_EVENT_EVIDENCE_CHARS) break;
    kept.push(item);
    size += itemSize;
  }
  return kept;
}

/**
 * Queues one event per seat so each runs in its own function invocation.
 * Call this from an action running as the user, AFTER gathering evidence and
 * checking permissions (see the note at the top of this file).
 *
 * @param {object} input
 * @param {string} input.issueKey - the request's work item key.
 * @param {object} input.request - the normalised request.
 * @param {{ teamKey: string, evidence?: object[] }[]} input.seats
 * @param {number} [input.concurrency] - how many seats of this council run at once.
 * @returns {Promise<{ jobId: string, seats: number }>} use jobId to track progress.
 */
export async function enqueueSwarm({ issueKey, request, seats, concurrency = DEFAULT_CONCURRENCY }) {
  if (seats.length === 0) {
    throw new Error('enqueueSwarm needs at least one seat');
  }

  const queue = new Queue({ key: SEAT_QUEUE_KEY });
  const events = seats.map(({ teamKey, evidence = [] }) => ({
    body: { issueKey, teamKey, request, evidence: fitEvidence(evidence) },
    // Limit how many seats of THIS council run at the same time.
    concurrency: { key: `council-${issueKey}`, limit: concurrency },
  }));

  const { jobId } = await queue.push(events);
  return { jobId, seats: events.length };
}

/**
 * Builds the queue consumer function that runs one seat per event.
 *
 * Storage is injected rather than imported, so this tool doesn't depend on
 * how positions are stored. Both callbacks run without a signed-in user.
 *
 * @param {object} deps
 * @param {(teamKey: string) => object|undefined} deps.getTeam - e.g. getTeam from src/services.
 * @param {(issueKey: string) => Promise<object[]>} deps.loadPositions - positions already posted.
 * @param {(issueKey: string, position: object) => Promise<void>} deps.savePosition
 * @param {Function} [deps.runSeat] - replaceable for testing; defaults to runSubagent.
 * @returns {(event: { body: object }) => Promise<void>} the consumer handler.
 */
export function createSeatConsumer({ getTeam, loadPositions, savePosition, runSeat = runSubagent }) {
  return async function consumeSeat(event) {
    const { issueKey, teamKey, request, evidence = [] } = event?.body ?? {};
    const team = getTeam(teamKey);

    if (!issueKey || !team) {
      // A malformed event will never succeed, so don't throw (which would
      // make the queue retry it); log and drop it instead.
      console.error(`swarm consumer: dropping event for unknown team "${teamKey}"`);
      return;
    }

    const existing = await loadPositions(issueKey);
    const position = await runSeat({
      team,
      request,
      evidence,
      otherPositions: existing.filter((item) => item.teamKey !== teamKey),
    });
    await savePosition(issueKey, position);
  };
}
