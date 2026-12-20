/**
 * Marlin's Forge function entry points (referenced from manifest.yml).
 *
 *   router     - the single function behind every Rovo action and MCP tool.
 *                See src/tools/mcp-router.js for how routing works.
 *   seatWorker - the background queue consumer that runs one council seat.
 *
 * Actions whose tools already exist are wired up here. Council actions that
 * depend on the council store (positions, decisions, approvals) are not built
 * yet: they answer with a clear NOT_IMPLEMENTED error instead of failing
 * silently, so agents can tell users the feature isn't available.
 */
import { assumeTrustedRoute } from '@forge/api';
import { listTeams, getTeam } from './services/index.js';
import {
  createRouter,
  ToolError,
  requireIssueKey,
  requireString,
  requireOneOf,
} from './tools/mcp-router.js';
import { jiraJson, fetchExternal } from './tools/http-request.js';
import { webFetch } from './tools/web-fetch.js';
import { listFiles, readTextFile, writeTextFile, addComment } from './tools/file-editor.js';
import { runBash } from './tools/bash.js';

// Attachments the bash tool loads into its sandbox, and how much of them.
const BASH_FILE_TYPES = /\.(csv|txt|md|json)$/i;
const BASH_MAX_FILES = 10;
const BASH_MAX_FILE_BYTES = 500_000;

/** Short descriptions returned by list-tools, grouped by purpose. */
const TOOL_CATALOGUE = [
  ['get-request-context', 'Read a business request from a Jira work item.'],
  ['route-request', 'Work out which teams must review a request.'],
  ['list-teams', 'List the internal teams that can take a council seat.'],
  ['get-team-profile', "Get one team's checklist, rules and approver role."],
  ['get-org-context', 'Find related teams, pages and work in Teamwork Graph.'],
  ['find-precedents', 'Find past decisions on similar requests.'],
  ['get-room-state', "Get a council's positions, memo and approvals."],
  ['post-position', "Save a team seat's position."],
  ['record-decision', "Save the Chair's decision memo."],
  ['record-approval', "Record the current user's approve or reject."],
  ['create-followups', 'Create follow-up work after approval.'],
  ['run-seat', 'Run one team seat as a subagent.'],
  ['run-council', 'Run every routed seat at once as a swarm.'],
  ['council-progress', 'Show which seats of a running council finished.'],
  ['list-files', 'List files attached to a work item.'],
  ['read-file', 'Read a text file attached to a work item.'],
  ['write-file', 'Save a text file to a work item.'],
  ['add-comment', 'Add a comment to a work item.'],
  ['http-request', 'Read Jira REST data or an allowed external API.'],
  ['web-fetch', 'Read a public web page as plain text.'],
  ['bash', 'Run a sandboxed text pipeline over attached files.'],
  ['list-remote-agents', 'List connected outside (A2A) agents.'],
  ['ask-remote-agent', 'Ask a connected outside agent a question.'],
  ['check-remote-task', "Check an outside agent's long-running task."],
];

/** Placeholder for actions that need parts of Marlin not built yet. */
function notImplemented(actionKey) {
  return {
    run: async () => {
      throw new ToolError('NOT_IMPLEMENTED', `The ${actionKey} tool is not available in Marlin yet.`);
    },
  };
}

/** Keeps items whose name or summary contains the filter word. */
function matchesFilter(filter, ...texts) {
  if (!filter) return true;
  const needle = filter.toLowerCase();
  return texts.some((text) => String(text).toLowerCase().includes(needle));
}

/** Turns a file-editor/http error into a safe ToolError for the router. */
function asToolError(error) {
  if (error instanceof ToolError) return error;
  if (error?.name === 'HttpError') {
    if (error.status === 401 || error.status === 403) {
      return new ToolError('FORBIDDEN', 'You do not have access to this.');
    }
    if (error.status === 404) {
      return new ToolError('NOT_FOUND', 'That was not found, or you cannot see it.');
    }
    // Messages built in http-request.js are written to be shown to users.
    return new ToolError('REQUEST_FAILED', error.message);
  }
  return error; // unexpected: the router logs it and returns a safe message
}

/** Wraps a run function so expected HTTP errors become readable ToolErrors. */
function safe(run) {
  return async (input, context) => {
    try {
      return await run(input, context);
    } catch (error) {
      throw asToolError(error);
    }
  };
}

const handlers = {
  // ---- Teams (backed by src/services) ----
  'list-teams': {
    run: async ({ filter }) =>
      listTeams()
        .filter((team) => matchesFilter(filter, team.name, team.summary, team.key))
        .map(({ key, name, summary }) => ({ key, name, summary })),
  },

  'get-team-profile': {
    validate: ({ teamKey }) => [requireString('teamKey', teamKey, 50)].filter(Boolean),
    run: async ({ teamKey }) => {
      const team = getTeam(teamKey);
      if (!team) {
        throw new ToolError('NOT_FOUND', `No team "${teamKey}". Use list-teams to see the teams.`);
      }
      return {
        key: team.key,
        name: team.name,
        summary: team.summary,
        persona: team.persona,
        checklist: team.checklist,
        // Trigger functions can't be sent over the wire; send what they mean.
        triggers: team.triggers.map(({ id, description }) => ({ id, description })),
        policySources: team.policySources,
        approverRole: team.approver.projectRole,
        followups: team.followups.map((followup) => followup.summary),
      };
    },
  },

  // ---- Files (backed by src/tools/file-editor.js) ----
  'list-files': {
    validate: ({ issueKey }) => [requireIssueKey(issueKey)].filter(Boolean),
    run: safe(async ({ issueKey }) => listFiles(issueKey)),
  },

  'read-file': {
    validate: ({ issueKey, filename }) =>
      [requireIssueKey(issueKey), requireString('filename', filename, 100)].filter(Boolean),
    run: safe(async ({ issueKey, filename }) => {
      const content = await readTextFile(issueKey, filename);
      if (content === null) throw new ToolError('NOT_FOUND', `No file named ${filename} on ${issueKey}.`);
      return { filename, content };
    }),
  },

  'write-file': {
    validate: ({ issueKey, filename, content }) =>
      [
        requireIssueKey(issueKey),
        requireString('filename', filename, 100),
        requireString('content', content, 200_000),
      ].filter(Boolean),
    run: safe(async ({ issueKey, filename, content }) => writeTextFile({ issueKey, filename, content })),
  },

  'add-comment': {
    validate: ({ issueKey, text }) =>
      [requireIssueKey(issueKey), requireString('text', text, 30_000)].filter(Boolean),
    run: safe(async ({ issueKey, text }) => addComment(issueKey, text)),
  },

  // ---- General tools ----
  'list-tools': {
    run: async ({ filter }) =>
      TOOL_CATALOGUE.filter(([key, description]) => matchesFilter(filter, key, description)).map(
        ([key, description]) => ({ key, description }),
      ),
  },

  'http-request': {
    validate: ({ target, path, url }) => {
      const problems = [requireOneOf('target', target, ['jira', 'external'])];
      if (target === 'jira') {
        // Only the Jira REST API, and no path tricks like "..".
        if (!/^\/rest\/api\/3\/[A-Za-z0-9/_\-.?=&%,:+@]*$/.test(path ?? '') || path.includes('..')) {
          problems.push('path must start with /rest/api/3/ and contain only URL-safe characters');
        }
      }
      if (target === 'external') problems.push(requireString('url', url, 2_000));
      return problems.filter(Boolean);
    },
    run: safe(async ({ target, path, url }) => {
      if (target === 'jira') {
        // The path was checked above, and the call runs as the current user,
        // so Jira's permissions still decide what can be read.
        return jiraJson(assumeTrustedRoute(path));
      }
      const response = await fetchExternal(url, { headers: { Accept: 'application/json, text/plain' } });
      return {
        status: response.status,
        contentType: response.contentType,
        body: response.text.slice(0, 20_000),
        truncated: response.text.length > 20_000,
        untrusted: true,
      };
    }),
  },

  'web-fetch': {
    validate: ({ url }) => [requireString('url', url, 2_000)].filter(Boolean),
    run: safe(async ({ url }) => webFetch({ url })),
  },

  bash: {
    validate: ({ issueKey, command }) =>
      [requireIssueKey(issueKey), requireString('command', command, 1_000)].filter(Boolean),
    run: safe(async ({ issueKey, command }) => {
      // Load the work item's text attachments into the sandbox.
      const attachments = (await listFiles(issueKey))
        .filter((file) => BASH_FILE_TYPES.test(file.filename) && file.size <= BASH_MAX_FILE_BYTES)
        .slice(0, BASH_MAX_FILES);

      const files = {};
      for (const file of attachments) {
        files[file.filename] = (await readTextFile(issueKey, file.filename)) ?? '';
      }

      const result = runBash(command, files);
      if (!result.ok) throw new ToolError('INVALID_INPUT', result.error);
      return { output: result.output, truncated: result.truncated, files: Object.keys(files) };
    }),
  },

  // ---- Not built yet: need the council store or remote agent settings ----
  'get-request-context': notImplemented('get-request-context'),
  'route-request': notImplemented('route-request'),
  'get-org-context': notImplemented('get-org-context'),
  'find-precedents': notImplemented('find-precedents'),
  'get-room-state': notImplemented('get-room-state'),
  'post-position': notImplemented('post-position'),
  'record-decision': notImplemented('record-decision'),
  'record-approval': notImplemented('record-approval'),
  'create-followups': notImplemented('create-followups'),
  'run-seat': notImplemented('run-seat'),
  'run-council': notImplemented('run-council'),
  'council-progress': notImplemented('council-progress'),
  'list-remote-agents': notImplemented('list-remote-agents'),
  'ask-remote-agent': notImplemented('ask-remote-agent'),
  'check-remote-task': notImplemented('check-remote-task'),
};

/** Entry point for every action (manifest: function marlin-router). */
export const router = createRouter(handlers);

/**
 * Queue consumer for council seats (manifest: function marlin-seat-worker).
 * It will be built with src/tools/swarm.js createSeatConsumer once the
 * council store exists. Until then nothing pushes to this queue; if an event
 * does arrive, it is logged and dropped rather than retried forever.
 */
export async function seatWorker(event) {
  console.error(
    `seatWorker: council store not built yet, dropping event ${event?.eventId ?? 'unknown'}`,
  );
}
