/**
 * Bash tool (sandboxed).
 *
 * Agents are good at analysing text with shell one-liners such as
 *   cat vendors.csv | grep -i saas | cut -d, -f2 | sort | uniq -c
 * but a real shell is not safe or practical on Forge:
 *   - Forge functions have no persistent file system to work on.
 *   - Running commands a model wrote opens the door to command injection,
 *     data exfiltration and runaway processes.
 *
 * So this tool is a small shell written in plain JavaScript. It understands
 * pipelines of common text commands and runs them over an in-memory set of
 * files (for example Jira attachments loaded with file-editor.js).
 *
 * It NEVER starts a real process, never touches the disk and never makes
 * network calls. Unknown commands, redirection (>, <), command substitution
 * ($(...), backticks), variables and chaining (;, &&, ||) are all refused.
 *
 * Supported commands:
 *   ls, cat, echo, grep (-i -v -c -n -E), head/tail (-n N), wc (-l -w -c),
 *   sort (-r -n -u), uniq (-c), cut (-d X -f N[,N]), tr (a b, -d a)
 *
 * Usage:
 *   const result = runBash('cat costs.csv | cut -d, -f3 | sort -n | tail -n 1',
 *                          { 'costs.csv': csvText });
 *   // => { ok: true, output: '...', truncated: false }
 */

const MAX_COMMAND_CHARS = 1_000;
const MAX_PIPELINE_STAGES = 10;
const MAX_INPUT_CHARS = 2_000_000; // total size of all files
const MAX_OUTPUT_CHARS = 20_000;
const MAX_REGEX_CHARS = 200;

/** Error with a message that is safe to show to the agent. */
export class BashError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BashError';
  }
}

/**
 * Splits a command line into pipeline stages, each a list of words.
 * Handles single quotes, double quotes and backslash escapes, and rejects
 * every shell feature this sandbox doesn't support.
 * @param {string} line
 * @returns {string[][]}
 */
export function parsePipeline(line) {
  if (typeof line !== 'string' || line.trim() === '') {
    throw new BashError('Command is empty');
  }
  if (line.length > MAX_COMMAND_CHARS) {
    throw new BashError(`Commands can be at most ${MAX_COMMAND_CHARS} characters`);
  }

  const stages = [[]];
  let word = '';
  let inWord = false;
  let quote = null; // "'" or '"' while inside quotes

  const endWord = () => {
    if (inWord) stages[stages.length - 1].push(word);
    word = '';
    inWord = false;
  };

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (quote) {
      if (char === quote) {
        quote = null;
      } else if (char === '\\' && quote === '"' && i + 1 < line.length) {
        word += line[(i += 1)];
      } else {
        word += char;
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      inWord = true;
    } else if (char === '\\' && i + 1 < line.length) {
      word += line[(i += 1)];
      inWord = true;
    } else if (/\s/.test(char)) {
      endWord();
    } else if (char === '|') {
      if (line[i + 1] === '|') throw new BashError('Chaining with || is not supported');
      endWord();
      stages.push([]);
    } else if ('><;&`$'.includes(char)) {
      throw new BashError(`The "${char}" shell feature is not supported in this sandbox`);
    } else {
      word += char;
      inWord = true;
    }
  }

  if (quote) throw new BashError('Unclosed quote in command');
  endWord();

  if (stages.some((stage) => stage.length === 0)) {
    throw new BashError('Empty command in pipeline');
  }
  if (stages.length > MAX_PIPELINE_STAGES) {
    throw new BashError(`Pipelines can have at most ${MAX_PIPELINE_STAGES} commands`);
  }
  return stages;
}

/**
 * Splits arguments into flags and plain values. Supports grouped short
 * flags (-in) and flags with values (-n 5, -n5, -d, -f 1,3).
 * @param {string[]} args
 * @param {string[]} valueFlags - flags that take a value, e.g. ['n'].
 */
function parseArgs(args, valueFlags = []) {
  const flags = {};
  const values = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      values.push(...args.slice(i + 1));
      break;
    }
    if (/^-\d+$/.test(arg) && valueFlags.includes('n')) {
      flags.n = arg.slice(1); // head -5 style
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1) {
      const letters = arg.slice(1);
      for (let j = 0; j < letters.length; j += 1) {
        const letter = letters[j];
        if (valueFlags.includes(letter)) {
          const inline = letters.slice(j + 1);
          const value = inline || args[(i += 1)];
          if (value === undefined) throw new BashError(`-${letter} needs a value`);
          flags[letter] = value;
          break;
        }
        flags[letter] = true;
      }
      continue;
    }
    values.push(arg);
  }
  return { flags, values };
}

/** Splits text into lines, ignoring the empty line after a final newline. */
function toLines(text) {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Joins lines back into text with a trailing newline. */
function fromLines(lines) {
  return lines.length ? `${lines.join('\n')}\n` : '';
}

/** Parses a positive line count for head/tail. */
function lineCount(value, fallback = 10) {
  if (value === undefined) return fallback;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 0) throw new BashError('-n needs a whole number');
  return count;
}

/** Parses cut's field list, e.g. "2" or "1,3". */
function fieldList(value) {
  const fields = String(value)
    .split(',')
    .map((item) => Number(item));
  if (fields.some((field) => !Number.isInteger(field) || field < 1)) {
    throw new BashError('-f needs field numbers like 2 or 1,3');
  }
  return fields;
}

/** Expands tr character sets: supports ranges like a-z and \n escapes. */
function expandSet(set) {
  const raw = set.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i + 1] === '-' && i + 2 < raw.length) {
      const start = raw.charCodeAt(i);
      const end = raw.charCodeAt(i + 2);
      if (end < start || end - start > 255) throw new BashError('Invalid tr range');
      for (let code = start; code <= end; code += 1) out += String.fromCharCode(code);
      i += 2;
    } else {
      out += raw[i];
    }
  }
  return out;
}

/**
 * Builds a safe regular expression for grep. Patterns are length-limited to
 * reduce the risk of slow (catastrophic backtracking) expressions.
 */
function grepRegex(pattern, { ignoreCase, extended }) {
  if (pattern.length > MAX_REGEX_CHARS) {
    throw new BashError(`grep patterns can be at most ${MAX_REGEX_CHARS} characters`);
  }
  const source = extended ? pattern : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    return new RegExp(source, ignoreCase ? 'i' : '');
  } catch {
    throw new BashError(`Invalid grep pattern: ${pattern}`);
  }
}

/**
 * The commands this sandbox supports. Each takes its arguments, the text
 * piped into it (stdin) and the virtual files, and returns its output text.
 */
const COMMANDS = {
  ls(args, stdin, files) {
    return fromLines(Object.keys(files).sort());
  },

  cat(args, stdin, files) {
    if (args.length === 0) return stdin;
    return args
      .map((name) => {
        if (!(name in files)) throw new BashError(`cat: ${name}: no such file`);
        return files[name];
      })
      .join('');
  },

  echo(args) {
    return `${args.join(' ')}\n`;
  },

  grep(args, stdin, files) {
    const { flags, values } = parseArgs(args);
    const [pattern, ...names] = values;
    if (pattern === undefined) throw new BashError('grep needs a pattern');

    // Plain grep treats the pattern literally; -E enables regular expressions.
    const regex = grepRegex(pattern, { ignoreCase: flags.i, extended: flags.E });
    const input = names.length ? COMMANDS.cat(names, '', files) : stdin;

    const matches = toLines(input)
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => regex.test(line) !== Boolean(flags.v));

    if (flags.c) return `${matches.length}\n`;
    return fromLines(matches.map(({ line, number }) => (flags.n ? `${number}:${line}` : line)));
  },

  head(args, stdin, files) {
    const { flags, values } = parseArgs(args, ['n']);
    const input = values.length ? COMMANDS.cat(values, '', files) : stdin;
    return fromLines(toLines(input).slice(0, lineCount(flags.n)));
  },

  tail(args, stdin, files) {
    const { flags, values } = parseArgs(args, ['n']);
    const input = values.length ? COMMANDS.cat(values, '', files) : stdin;
    // "tail -n +N" means "from line N onwards", e.g. +2 skips a CSV header.
    if (typeof flags.n === 'string' && flags.n.startsWith('+')) {
      const start = lineCount(flags.n.slice(1));
      return fromLines(toLines(input).slice(Math.max(start - 1, 0)));
    }
    const count = lineCount(flags.n);
    return fromLines(count === 0 ? [] : toLines(input).slice(-count));
  },

  wc(args, stdin, files) {
    const { flags, values } = parseArgs(args);
    const input = values.length ? COMMANDS.cat(values, '', files) : stdin;
    const counts = {
      l: toLines(input).length,
      w: input.split(/\s+/).filter(Boolean).length,
      c: input.length,
    };
    const chosen = ['l', 'w', 'c'].filter((flag) => flags[flag]);
    const show = chosen.length ? chosen : ['l', 'w', 'c'];
    return `${show.map((flag) => counts[flag]).join(' ')}\n`;
  },

  sort(args, stdin, files) {
    const { flags, values } = parseArgs(args);
    const input = values.length ? COMMANDS.cat(values, '', files) : stdin;
    let lines = toLines(input);

    lines.sort(
      flags.n
        ? (a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)
        : (a, b) => a.localeCompare(b),
    );
    if (flags.r) lines.reverse();
    if (flags.u) lines = lines.filter((line, index) => index === 0 || line !== lines[index - 1]);
    return fromLines(lines);
  },

  uniq(args, stdin) {
    const { flags } = parseArgs(args);
    const groups = [];
    for (const line of toLines(stdin)) {
      const last = groups[groups.length - 1];
      if (last && last.line === line) last.count += 1;
      else groups.push({ line, count: 1 });
    }
    return fromLines(
      groups.map(({ line, count }) => (flags.c ? `${String(count).padStart(7)} ${line}` : line)),
    );
  },

  cut(args, stdin, files) {
    const { flags, values } = parseArgs(args, ['d', 'f']);
    if (!flags.f) throw new BashError('cut needs -f, e.g. cut -d, -f2');
    const delimiter = flags.d ?? '\t';
    if (delimiter.length !== 1) throw new BashError('cut -d needs a single character');

    const fields = fieldList(flags.f);
    const input = values.length ? COMMANDS.cat(values, '', files) : stdin;
    return fromLines(
      toLines(input).map((line) => {
        const parts = line.split(delimiter);
        return fields.map((field) => parts[field - 1] ?? '').join(delimiter);
      }),
    );
  },

  tr(args, stdin) {
    const { flags, values } = parseArgs(args);
    if (flags.d) {
      const remove = new Set(expandSet(values[0] ?? ''));
      return [...stdin].filter((char) => !remove.has(char)).join('');
    }
    const [from, to] = values.map((value) => (value === undefined ? undefined : expandSet(value)));
    if (!from || to === undefined || to === '') throw new BashError('tr needs two character sets');
    const map = new Map([...from].map((char, index) => [char, to[Math.min(index, to.length - 1)]]));
    return [...stdin].map((char) => map.get(char) ?? char).join('');
  },
};

/** The names of supported commands, e.g. for describing the tool to a model. */
export const SUPPORTED_COMMANDS = Object.freeze(Object.keys(COMMANDS));

/**
 * Runs a sandboxed pipeline over in-memory files.
 *
 * @param {string} command - e.g. "cat a.csv | grep -i acme | wc -l".
 * @param {Record<string, string>} [files] - file name to text content.
 * @returns {{ ok: true, output: string, truncated: boolean } | { ok: false, error: string }}
 */
export function runBash(command, files = {}) {
  try {
    // Copy into a plain object with no prototype, so names like "__proto__"
    // or "constructor" can't reach JavaScript internals.
    const sandboxFiles = Object.create(null);
    let totalSize = 0;
    for (const [name, content] of Object.entries(files)) {
      if (typeof content !== 'string') throw new BashError(`File ${name} must contain text`);
      totalSize += content.length;
      sandboxFiles[name] = content;
    }
    if (totalSize > MAX_INPUT_CHARS) {
      throw new BashError('Files are too large for the sandbox');
    }

    let output = '';
    for (const [name, ...args] of parsePipeline(command)) {
      if (!Object.hasOwn(COMMANDS, name)) {
        throw new BashError(
          `Unknown command "${name}". Supported: ${SUPPORTED_COMMANDS.join(', ')}`,
        );
      }
      output = COMMANDS[name](args, output, sandboxFiles);
      // Stop early if an intermediate result is already far too big.
      if (output.length > MAX_INPUT_CHARS) throw new BashError('Output is too large');
    }

    const truncated = output.length > MAX_OUTPUT_CHARS;
    return {
      ok: true,
      output: truncated ? `${output.slice(0, MAX_OUTPUT_CHARS)}\n[...truncated]` : output,
      truncated,
    };
  } catch (error) {
    if (error instanceof BashError) return { ok: false, error: error.message };
    // Anything else is a bug in this file; log it but keep the message safe.
    console.error(`bash sandbox: unexpected error: ${error.stack ?? error.message}`);
    return { ok: false, error: 'The command could not be run.' };
  }
}
