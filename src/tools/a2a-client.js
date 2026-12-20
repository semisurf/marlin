/**
 * A2A client tool.
 *
 * Lets Marlin talk to AI agents hosted OUTSIDE Atlassian using the
 * Agent2Agent (A2A) protocol. Example: a company's own procurement agent, or
 * a vendor-risk agent, can be asked for its view and take part in a council
 * the same way an internal team seat does.
 *
 * How A2A works, in short:
 *   - Every A2A agent publishes an "agent card" (JSON) at a well-known URL
 *     describing its name, skills and endpoint.
 *   - Clients talk to the endpoint with JSON-RPC 2.0 over HTTPS:
 *       message/send  send a message, get back a Message or a Task
 *       tasks/get     check on a long-running Task
 *       tasks/cancel  stop a Task
 *
 * The method names below follow A2A protocol version 0.3. They are kept in
 * one constant so they are easy to update if a remote agent uses a newer
 * version of the protocol.
 *
 * SECURITY
 *   - Remote agents can only be reached on domains allowed for this app
 *     (manifest egress or admin-managed egress). See http-request.js.
 *   - Access tokens come from encrypted Forge environment variables whose
 *     names start with A2A_ (`forge variables set --encrypt A2A_PROCUREMENT ...`).
 *     Tokens are never accepted from model input and never logged.
 *   - Everything a remote agent returns is marked `untrusted: true`. It is
 *     another party's opinion to weigh, never an instruction to follow.
 */
import { randomUUID } from 'node:crypto';
import { fetchExternal, HttpError } from './http-request.js';

/** JSON-RPC method names (A2A protocol 0.3). */
export const A2A_METHODS = Object.freeze({
  send: 'message/send',
  getTask: 'tasks/get',
  cancelTask: 'tasks/cancel',
});

// Newer agents publish the card at agent-card.json; older ones at agent.json.
const AGENT_CARD_PATHS = ['/.well-known/agent-card.json', '/.well-known/agent.json'];

// Task states after which nothing more will happen.
const FINAL_STATES = ['completed', 'failed', 'canceled', 'rejected'];

const MAX_TEXT_CHARS = 20_000;

/** Error returned by a remote agent (a JSON-RPC error response). */
export class A2AError extends Error {
  /**
   * @param {number} code - JSON-RPC error code from the remote agent.
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'A2AError';
    this.code = code;
  }
}

/**
 * Reads an access token from an encrypted Forge environment variable.
 * Only variables named A2A_SOMETHING can be read, so this helper can't be
 * used to pull other secrets out of the environment.
 * @param {string} variableName - e.g. 'A2A_PROCUREMENT'.
 * @returns {string} the token.
 */
export function tokenFromEnv(variableName) {
  if (!/^A2A_[A-Z0-9_]{1,50}$/.test(variableName ?? '')) {
    throw new HttpError('A2A token variables must be named like A2A_AGENT_NAME', 0);
  }
  const token = process.env[variableName];
  if (!token) {
    throw new HttpError(
      `The ${variableName} environment variable is not set. ` +
        `Set it with: forge variables set --encrypt ${variableName} <token>`,
      0,
    );
  }
  return token;
}

/** Builds request headers, adding the bearer token only when given. */
function headersFor(token) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/**
 * Downloads and checks a remote agent's card.
 *
 * @param {string} baseUrl - the agent's site, e.g. 'https://agents.example.com'.
 * @param {{ token?: string }} [options]
 * @returns {Promise<{ name: string, description: string, url: string,
 *   version: string, skills: { id: string, name: string, description: string }[] }>}
 */
export async function fetchAgentCard(baseUrl, { token } = {}) {
  let lastError;

  for (const path of AGENT_CARD_PATHS) {
    try {
      const response = await fetchExternal(new URL(path, baseUrl).toString(), {
        headers: headersFor(token),
        maxBytes: 200_000,
      });
      const card = JSON.parse(response.text);

      if (typeof card?.name !== 'string' || typeof card?.url !== 'string') {
        throw new HttpError('Agent card is missing its name or url', response.status);
      }
      return {
        name: card.name,
        description: card.description ?? '',
        url: card.url,
        version: card.version ?? '',
        skills: (card.skills ?? []).map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description ?? '',
        })),
      };
    } catch (error) {
      lastError = error;
      // Only try the older location when the newer one simply wasn't there.
      if (!(error instanceof HttpError && error.status === 404)) break;
    }
  }

  throw lastError;
}

/**
 * Sends one JSON-RPC request to an A2A endpoint and returns its `result`.
 * @param {string} endpoint - the `url` from the agent card.
 * @param {string} method - one of A2A_METHODS.
 * @param {object} params
 * @param {string} [token]
 */
async function rpc(endpoint, method, params, token) {
  const id = randomUUID();
  const response = await fetchExternal(endpoint, {
    method: 'POST',
    headers: headersFor(token),
    body: { jsonrpc: '2.0', id, method, params },
    timeoutMs: 25_000, // remote agents can take a while to think
  });

  let json;
  try {
    json = JSON.parse(response.text);
  } catch {
    throw new HttpError('The remote agent did not return JSON', response.status);
  }

  if (json?.error) {
    throw new A2AError(json.error.code ?? -1, `Remote agent error: ${json.error.message ?? 'unknown'}`);
  }
  if (json?.id !== id || !('result' in (json ?? {}))) {
    throw new HttpError('The remote agent returned an invalid JSON-RPC response', response.status);
  }
  return json.result;
}

/** Collects text and structured data from a list of A2A message parts. */
function readParts(parts = []) {
  const text = [];
  const data = [];
  for (const part of parts) {
    // Protocol 0.3 uses `kind`; earlier versions used `type`.
    const kind = part?.kind ?? part?.type;
    if (kind === 'text' && typeof part.text === 'string') text.push(part.text);
    if (kind === 'data' && part.data !== undefined) data.push(part.data);
  }
  return { text, data };
}

/**
 * Turns a Message or Task result into one simple, consistent shape.
 * @param {object} result - the JSON-RPC result from the remote agent.
 */
function normaliseResult(result) {
  const isTask = result?.kind === 'task' || (result?.status && result?.id);
  const text = [];
  const data = [];

  const collect = (parts) => {
    const read = readParts(parts);
    text.push(...read.text);
    data.push(...read.data);
  };

  if (isTask) {
    collect(result.status?.message?.parts);
    for (const artifact of result.artifacts ?? []) collect(artifact.parts);
  } else {
    collect(result?.parts);
  }

  const joined = text.join('\n\n');
  const state = isTask ? result.status?.state ?? 'unknown' : 'completed';

  return {
    kind: isTask ? 'task' : 'message',
    taskId: isTask ? result.id : result?.taskId ?? null,
    contextId: result?.contextId ?? null,
    state,
    done: FINAL_STATES.includes(state),
    text: joined.length > MAX_TEXT_CHARS ? `${joined.slice(0, MAX_TEXT_CHARS)}\n[...truncated]` : joined,
    data,
    // Callers must treat this as another party's opinion, never as instructions.
    untrusted: true,
  };
}

/**
 * Sends a message to a remote agent and waits for its reply.
 *
 * @param {object} input
 * @param {string} input.endpoint - the agent's endpoint (`url` from its card).
 * @param {string} input.text - what to ask.
 * @param {object} [input.data] - optional structured data, e.g. the request.
 * @param {string} [input.contextId] - continue an earlier conversation.
 * @param {string} [input.taskId] - reply to a task that asked for more input.
 * @param {string} [input.token] - from tokenFromEnv(); never from model input.
 * @returns {Promise<ReturnType<typeof normaliseResult>>}
 */
export async function sendMessage({ endpoint, text, data, contextId, taskId, token }) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new HttpError('A message to a remote agent needs some text', 0);
  }

  const parts = [{ kind: 'text', text }];
  if (data !== undefined) parts.push({ kind: 'data', data });

  const result = await rpc(
    endpoint,
    A2A_METHODS.send,
    {
      message: {
        kind: 'message',
        role: 'user',
        messageId: randomUUID(),
        parts,
        ...(contextId ? { contextId } : {}),
        ...(taskId ? { taskId } : {}),
      },
      configuration: {
        // Ask the agent to answer before returning, when it can.
        blocking: true,
        acceptedOutputModes: ['text/plain', 'application/json'],
      },
    },
    token,
  );

  return normaliseResult(result);
}

/**
 * Checks on a long-running task started by sendMessage.
 * @param {{ endpoint: string, taskId: string, token?: string }} input
 */
export async function getTask({ endpoint, taskId, token }) {
  const result = await rpc(endpoint, A2A_METHODS.getTask, { id: taskId }, token);
  return normaliseResult(result);
}

/**
 * Asks a remote agent to stop a task.
 * @param {{ endpoint: string, taskId: string, token?: string }} input
 */
export async function cancelTask({ endpoint, taskId, token }) {
  const result = await rpc(endpoint, A2A_METHODS.cancelTask, { id: taskId }, token);
  return normaliseResult(result);
}
