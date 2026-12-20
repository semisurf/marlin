/**
 * HTTP request tool.
 *
 * The single place where Marlin talks over HTTP. Every other tool uses these
 * helpers instead of calling Forge's request APIs directly, so timeouts,
 * retries, error handling and size limits behave the same everywhere.
 *
 * There are two kinds of request:
 *
 * 1. Atlassian APIs (Jira, Confluence, Teamwork Graph).
 *    These always run AS THE CURRENT USER via `api.asUser()`. That means
 *    Jira and Confluence enforce their own permissions: Marlin can never
 *    read or change something the person using it couldn't.
 *
 * 2. External websites.
 *    Forge blocks every outbound domain that isn't declared in the app's
 *    manifest (`permissions.external.fetch.backend`) or allowed by the
 *    site admin (customer-managed egress). A blocked call fails at the
 *    platform level; this module turns that into a clear error message.
 *
 * Usage:
 *
 *   import { route } from '@forge/api';
 *   const issue = await jiraJson(route`/rest/api/3/issue/${key}`);
 */
import api, { route, fetch } from '@forge/api';

// Defaults chosen to stay well inside Forge's function time limits.
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 2;
const MAX_EXTERNAL_BYTES = 2_000_000; // 2 MB: plenty for a web page or JSON.

/**
 * Error thrown for any failed HTTP call. Carries the HTTP status (0 when the
 * request never got a response) so callers can react, for example by
 * treating 404 as "not found" rather than a crash.
 */
export class HttpError extends Error {
  /**
   * @param {string} message - human-readable description, safe to show users.
   * @param {number} status - HTTP status code, or 0 for network/timeout errors.
   * @param {string} [body] - the start of the response body, for logs.
   */
  constructor(message, status, body = '') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    // Keep only the start of the body so logs never fill up with whole pages.
    this.body = body.slice(0, 500);
  }
}

/** Waits for the given number of milliseconds. */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a promise but gives up after `timeoutMs`.
 * Used because not every Forge request API accepts an abort signal.
 */
function withTimeout(promise, timeoutMs, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new HttpError(`${label} timed out after ${timeoutMs} ms`, 0)),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Should this response be retried? Only for rate limiting (429) and
 * temporary server errors (5xx). Client errors like 400 or 403 will fail
 * the same way every time, so retrying them only wastes time.
 */
function isRetryable(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Works out how long to wait before retrying. Honours the server's
 * `Retry-After` header (in seconds) when present, otherwise uses
 * exponential backoff: 500 ms, 1 s, 2 s ...
 */
function retryDelayMs(response, attempt) {
  const retryAfter = Number(response?.headers?.get?.('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1000, 5_000);
  }
  return 500 * 2 ** attempt;
}

/**
 * Sends a request with timeout and retries, and returns the raw Response.
 * Throws HttpError when every attempt fails or a non-retryable error occurs.
 *
 * @param {() => Promise<Response>} send - performs one attempt.
 * @param {object} options
 * @param {string} options.label - short description for error messages.
 * @param {number} [options.timeoutMs]
 * @param {number} [options.retries]
 */
async function sendWithRetry(send, { label, timeoutMs = DEFAULT_TIMEOUT_MS, retries = DEFAULT_RETRIES }) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response;
    try {
      response = await withTimeout(send(), timeoutMs, label);
    } catch (error) {
      // Network failures and timeouts: retry, then give up.
      lastError =
        error instanceof HttpError
          ? error
          : new HttpError(`${label} failed: ${error.message}`, 0);
      if (attempt < retries) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw lastError;
    }

    if (response.ok) return response;

    const body = await response.text().catch(() => '');
    lastError = new HttpError(`${label} failed with HTTP ${response.status}`, response.status, body);

    if (isRetryable(response.status) && attempt < retries) {
      await sleep(retryDelayMs(response, attempt));
      continue;
    }
    throw lastError;
  }

  throw lastError;
}

/**
 * Builds the fetch options for a JSON request. Objects passed as `body` are
 * serialised to JSON; FormData and strings are sent untouched.
 */
function buildInit({ method = 'GET', body, headers = {} } = {}) {
  const init = { method, headers: { Accept: 'application/json', ...headers } };
  if (body !== undefined) {
    const isRaw = typeof body === 'string' || body instanceof FormData;
    init.body = isRaw ? body : JSON.stringify(body);
    if (!isRaw) init.headers['Content-Type'] = 'application/json';
  }
  return init;
}

/** Parses a response as JSON, returning null for empty bodies (e.g. 204). */
async function readJson(response) {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/**
 * Calls the Jira REST API as the current user and returns parsed JSON.
 *
 * @param {import('@forge/api').Route} path - build it with route`...` so
 *   values are safely encoded (prevents path injection).
 * @param {{ method?: string, body?: any, headers?: object, timeoutMs?: number }} [options]
 * @returns {Promise<any>} parsed JSON, or null for empty responses.
 */
export async function jiraJson(path, options = {}) {
  const response = await sendWithRetry(
    () => api.asUser().requestJira(path, buildInit(options)),
    { label: `Jira ${options.method ?? 'GET'}`, timeoutMs: options.timeoutMs },
  );
  return readJson(response);
}

/**
 * Calls the Jira REST API as the current user and returns the raw response
 * text. Use for endpoints that don't return JSON, such as attachment content.
 * @param {import('@forge/api').Route} path - build it with route`...`.
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<string>}
 */
export async function jiraText(path, options = {}) {
  const response = await sendWithRetry(
    () => api.asUser().requestJira(path, { method: 'GET', headers: { Accept: '*/*' } }),
    { label: 'Jira GET', timeoutMs: options.timeoutMs },
  );
  return response.text();
}

/**
 * Calls the Confluence REST API as the current user and returns parsed JSON.
 * Same contract as `jiraJson`.
 */
export async function confluenceJson(path, options = {}) {
  const response = await sendWithRetry(
    () => api.asUser().requestConfluence(path, buildInit(options)),
    { label: `Confluence ${options.method ?? 'GET'}`, timeoutMs: options.timeoutMs },
  );
  return readJson(response);
}

/**
 * Runs a Teamwork Graph GraphQL query as the current user.
 *
 * Teamwork Graph only supports calls on behalf of a user. Note that missing
 * scopes do NOT cause an error: the graph silently leaves out data the app
 * can't read, so an empty result may mean "not permitted" as well as
 * "nothing found".
 *
 * @param {string} query - the GraphQL query text.
 * @param {object} [variables]
 * @returns {Promise<any>} the `data` part of the GraphQL response.
 */
export async function graphQuery(query, variables = {}) {
  const response = await sendWithRetry(
    () => api.asUser().requestTeamworkGraph(query, variables),
    { label: 'Teamwork Graph query' },
  );
  const json = await readJson(response);

  // GraphQL reports errors inside a 200 response, so check explicitly.
  if (json?.errors?.length) {
    const messages = json.errors.map((error) => error.message).join('; ');
    throw new HttpError(`Teamwork Graph query failed: ${messages}`, 200);
  }
  return json?.data ?? null;
}

/**
 * Calls an external website or API.
 *
 * Only https is allowed. The domain must be allowed for this app (declared in
 * the manifest or approved by the site admin), otherwise Forge rejects the
 * call and this function throws an HttpError explaining why.
 *
 * @param {string} url - absolute https URL.
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {object} [options.headers]
 * @param {any} [options.body]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.maxBytes] - refuse responses bigger than this.
 * @returns {Promise<{ status: number, contentType: string, text: string, url: string }>}
 */
export async function fetchExternal(url, options = {}) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new HttpError(`Not a valid URL: ${url}`, 0);
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpError('Only https URLs can be fetched', 0);
  }

  const maxBytes = options.maxBytes ?? MAX_EXTERNAL_BYTES;
  const init = buildInit(options);
  // External sites rarely want our JSON Accept header; let callers override.
  init.headers.Accept = options.headers?.Accept ?? '*/*';

  let response;
  try {
    response = await sendWithRetry(() => fetch(parsed.toString(), init), {
      label: `Fetch ${parsed.hostname}`,
      timeoutMs: options.timeoutMs,
    });
  } catch (error) {
    // Forge refuses undeclared domains before any request is sent. Give the
    // admin something actionable instead of a cryptic network error.
    if (error.status === 0 && /egress|not allowed|permission/i.test(error.message)) {
      throw new HttpError(
        `${parsed.hostname} is not an allowed domain for Marlin. ` +
          'A site admin can allow it in the app settings.',
        0,
      );
    }
    throw error;
  }

  // Check the declared size first so huge downloads are refused early.
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HttpError(`Response from ${parsed.hostname} is too large`, response.status);
  }

  const text = await response.text();
  if (text.length > maxBytes) {
    throw new HttpError(`Response from ${parsed.hostname} is too large`, response.status);
  }

  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    text,
    url: response.url || parsed.toString(),
  };
}

// Re-exported so callers only need to import from this module.
export { route };
