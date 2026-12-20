/**
 * MCP Router tool.
 *
 * Marlin exposes its actions to Rovo agents and, through the `rovo:mcp`
 * module, to outside MCP clients. Instead of writing a separate Forge
 * function for every action, every action in the manifest points at ONE
 * function built with `createRouter`. The router:
 *
 *   1. works out which action was called (Forge puts the action's key in
 *      `payload.context.moduleKey`),
 *   2. separates the model's inputs from Forge's context,
 *   3. validates the inputs,
 *   4. runs the matching handler,
 *   5. returns every result and error in the same shape.
 *
 * One entry point means one place to enforce validation and error handling,
 * whichever agent or client is calling.
 *
 * Example (wired up later in src/index.js):
 *
 *   export const handler = createRouter({
 *     'get-room-state': {
 *       validate: (input) => (input.issueKey ? [] : ['issueKey is required']),
 *       run: async (input, context) => loadRoom(input.issueKey),
 *     },
 *   });
 *
 * And in manifest.yml every action uses `function: marlin-router`.
 */

/**
 * An error whose message is safe to return to the agent or user.
 * Throw this from a handler for expected failures ("work item not found",
 * "you are not an approver"). Any other error is treated as unexpected and
 * its details are kept out of the response.
 */
export class ToolError extends Error {
  /**
   * @param {string} code - short machine-readable code, e.g. 'NOT_FOUND'.
   * @param {string} message - explanation the agent can relay to the user.
   */
  constructor(code, message) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}

/**
 * Splits a Forge action payload into the model's inputs and Forge's context.
 * Forge sends both in one object; handlers should never confuse a value the
 * model supplied with one the platform supplied (such as the user's account
 * ID), because only the platform's values can be trusted.
 */
function splitPayload(payload) {
  const { context = {}, ...input } = payload ?? {};
  return { input, context };
}

/**
 * Creates the single Forge function handler that serves every action.
 *
 * @param {Record<string, {
 *   validate?: (input: object) => string[],
 *   run: (input: object, context: object) => Promise<any>,
 * }>} handlers - keyed by the action key used in manifest.yml.
 * @returns {(payload: object) => Promise<{ ok: boolean, data?: any, error?: { code: string, message: string } }>}
 */
export function createRouter(handlers) {
  // Validate the table once at startup so a typo fails at deploy-time tests,
  // not when a user first triggers the action.
  for (const [key, entry] of Object.entries(handlers)) {
    if (typeof entry?.run !== 'function') {
      throw new Error(`MCP router: action "${key}" needs a run() function`);
    }
  }

  return async function route(payload) {
    const { input, context } = splitPayload(payload);
    const actionKey = context.moduleKey;
    const entry = handlers[actionKey];

    if (!entry) {
      // Should only happen if the manifest and the handler table drift apart.
      console.error(`MCP router: no handler for action "${actionKey}"`);
      return failure('UNKNOWN_ACTION', `Marlin does not support the action "${actionKey}".`);
    }

    const problems = entry.validate ? entry.validate(input) : [];
    if (problems.length > 0) {
      return failure('INVALID_INPUT', `Invalid input: ${problems.join('; ')}`);
    }

    const startedAt = Date.now();
    try {
      const data = await entry.run(input, context);
      // Log the action and timing only. Never log inputs or results: they
      // may contain business or personal data.
      console.log(`MCP router: ${actionKey} succeeded in ${Date.now() - startedAt} ms`);
      return { ok: true, data };
    } catch (error) {
      if (error instanceof ToolError) {
        console.warn(`MCP router: ${actionKey} refused (${error.code})`);
        return failure(error.code, error.message);
      }
      // Unexpected failure: log details for developers, return a safe message.
      console.error(`MCP router: ${actionKey} failed: ${error.stack ?? error.message}`);
      return failure('INTERNAL_ERROR', 'Marlin hit an unexpected error. Please try again.');
    }
  };
}

/** Builds the standard error response. */
function failure(code, message) {
  return { ok: false, error: { code, message } };
}

/**
 * Small validation helpers for handler `validate` functions. Each returns an
 * error message string, or null when the value is fine, so they can be
 * collected with `.filter(Boolean)`:
 *
 *   validate: (input) => [
 *     requireIssueKey(input.issueKey),
 *     requireOneOf('stance', input.stance, STANCES),
 *   ].filter(Boolean)
 */
export function requireIssueKey(value, field = 'issueKey') {
  return /^[A-Z][A-Z0-9_]+-\d+$/.test(value ?? '')
    ? null
    : `${field} must be a Jira work item key like ABC-123`;
}

export function requireString(field, value, maxLength = 5_000) {
  if (typeof value !== 'string' || value.trim() === '') return `${field} is required`;
  if (value.length > maxLength) return `${field} must be at most ${maxLength} characters`;
  return null;
}

export function requireOneOf(field, value, allowed) {
  return allowed.includes(value) ? null : `${field} must be one of: ${allowed.join(', ')}`;
}
