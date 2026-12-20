/**
 * File editor tool.
 *
 * Forge functions have no persistent file system: anything written to disk
 * disappears when the function ends, and storing customer data on disk is not
 * allowed. So Marlin keeps its "files" where people already look, on the Jira
 * work item itself:
 *
 *   - Text files (decision memos, request summaries, exports) are stored as
 *     Jira ATTACHMENTS on the work item.
 *   - Short notes are added as Jira COMMENTS.
 *
 * Everything runs as the current user, so Jira's own permissions decide who
 * can read and write. No extra scopes are needed beyond Jira read/write.
 */
import { jiraJson, jiraText, route, HttpError } from './http-request.js';

// Keep files small: these are memos and summaries, not data dumps.
const MAX_FILE_CHARS = 200_000;
const MAX_COMMENT_CHARS = 30_000;

/**
 * Only simple, safe file names: letters, digits, dot, dash and underscore,
 * ending in a text extension. Prevents odd names and accidental binary files.
 */
const SAFE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(md|txt|json|csv)$/;

function assertFilename(filename) {
  if (!SAFE_FILENAME.test(filename ?? '')) {
    throw new HttpError(
      'File names must use letters, digits, dots, dashes or underscores and end in .md, .txt, .json or .csv',
      0,
    );
  }
}

/** Picks a content type from the file extension. */
function contentTypeFor(filename) {
  const extension = filename.split('.').pop();
  return {
    md: 'text/markdown',
    txt: 'text/plain',
    json: 'application/json',
    csv: 'text/csv',
  }[extension];
}

/**
 * Converts plain text into Atlassian Document Format (ADF), the JSON format
 * Jira uses for rich text. Each blank-line-separated block becomes a
 * paragraph, and single line breaks are kept inside paragraphs.
 * @param {string} text
 */
export function textToAdf(text) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => ({
      type: 'paragraph',
      content: block.split('\n').flatMap((line, index) =>
        index === 0 ? [{ type: 'text', text: line }] : [{ type: 'hardBreak' }, { type: 'text', text: line }],
      ),
    }));

  return { type: 'doc', version: 1, content: paragraphs };
}

/**
 * Lists the files attached to a work item.
 * @param {string} issueKey
 * @returns {Promise<{ id: string, filename: string, size: number, created: string, author: string }[]>}
 */
export async function listFiles(issueKey) {
  const issue = await jiraJson(route`/rest/api/3/issue/${issueKey}?fields=attachment`);
  return (issue?.fields?.attachment ?? []).map((attachment) => ({
    id: attachment.id,
    filename: attachment.filename,
    size: attachment.size,
    created: attachment.created,
    author: attachment.author?.displayName ?? '',
  }));
}

/**
 * Reads a text file attached to a work item. If several attachments share
 * the name, the most recent one is read.
 * @param {string} issueKey
 * @param {string} filename
 * @returns {Promise<string|null>} the file's text, or null if there is no such file.
 */
export async function readTextFile(issueKey, filename) {
  assertFilename(filename);
  const match = newestByName(await listFiles(issueKey), filename);
  if (!match) return null;

  // The content endpoint returns the raw file rather than JSON, so read it
  // as text. Jira redirects to its media store; Forge follows that for us.
  return jiraText(route`/rest/api/3/attachment/content/${match.id}`);
}

/** Returns the most recently created attachment with the given name. */
function newestByName(files, filename) {
  return files
    .filter((file) => file.filename === filename)
    .sort((a, b) => new Date(b.created) - new Date(a.created))[0];
}

/**
 * Writes a text file to a work item as an attachment.
 *
 * Jira attachments can't be edited in place, so "overwriting" means: upload
 * the new version first, and only after that succeeds delete older
 * attachments with the same name. If the upload fails, the old file is
 * untouched.
 *
 * @param {object} input
 * @param {string} input.issueKey
 * @param {string} input.filename - e.g. 'decision-memo.md'.
 * @param {string} input.content - the full text of the file.
 * @param {boolean} [input.replace=true] - remove older files with the same name.
 * @returns {Promise<{ id: string, filename: string, replaced: number }>}
 */
export async function writeTextFile({ issueKey, filename, content, replace = true }) {
  assertFilename(filename);
  if (typeof content !== 'string') {
    throw new HttpError('File content must be text', 0);
  }
  if (content.length > MAX_FILE_CHARS) {
    throw new HttpError(`Files can be at most ${MAX_FILE_CHARS} characters`, 0);
  }

  const previous = replace ? (await listFiles(issueKey)).filter((file) => file.filename === filename) : [];

  // Attachments are uploaded as multipart form data. Jira requires the
  // X-Atlassian-Token header to confirm this isn't a cross-site request.
  const form = new FormData();
  form.append('file', new Blob([content], { type: contentTypeFor(filename) }), filename);

  const uploaded = await jiraJson(route`/rest/api/3/issue/${issueKey}/attachments`, {
    method: 'POST',
    body: form,
    headers: { 'X-Atlassian-Token': 'no-check' },
  });
  const created = uploaded?.[0];
  if (!created?.id) {
    throw new HttpError('Jira did not confirm the upload', 0);
  }

  // Remove older versions one by one. A failed delete leaves a duplicate,
  // which is harmless, so it is logged rather than failing the whole write.
  let replaced = 0;
  for (const file of previous) {
    try {
      await jiraJson(route`/rest/api/3/attachment/${file.id}`, { method: 'DELETE' });
      replaced += 1;
    } catch (error) {
      console.warn(`file-editor: could not remove old attachment ${file.id}: ${error.message}`);
    }
  }

  return { id: created.id, filename: created.filename, replaced };
}

/**
 * Adds a comment to a work item.
 * @param {string} issueKey
 * @param {string} text - plain text; converted to Jira rich text.
 * @returns {Promise<{ id: string }>}
 */
export async function addComment(issueKey, text) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new HttpError('Comment text is required', 0);
  }
  if (text.length > MAX_COMMENT_CHARS) {
    throw new HttpError(`Comments can be at most ${MAX_COMMENT_CHARS} characters`, 0);
  }
  const comment = await jiraJson(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    body: { body: textToAdf(text) },
  });
  return { id: comment.id };
}
