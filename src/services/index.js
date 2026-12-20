/**
 * Team service registry.
 *
 * Each internal team that can take a seat at a Marlin council is described
 * by a "team service": a plain JavaScript object exported from its own file
 * in this folder. A team service says:
 *
 *   - who the team is (key, name, summary, persona),
 *   - when the team must review a request (triggers),
 *   - what the team's seat must check (checklist),
 *   - where the team's policies live (policySources),
 *   - who approves for the team (approver),
 *   - what work follows an approved decision (followups).
 *
 * To add a team: create a new file next to these, export a team service object,
 * and add it to the TEAMS list below. Nothing else needs to change.
 */
import finance from './finance.js';
import legal from './legal.js';
import operations from './operations.js';
import productManagement from './product-management.js';
import engineering from './engineering.js';
import data from './data.js';
import design from './design.js';
import marketing from './marketing.js';
import sales from './sales.js';
import customerSupport from './customer-support.js';
import humanResources from './human-resources.js';
import productivity from './productivity.js';

/**
 * Checks that a team service object has everything the rest of Marlin relies on.
 * Runs once when this module loads, so a malformed team service fails loudly at
 * startup instead of causing confusing errors in the middle of a council.
 * @param {object} team
 * @returns {object} the same team, frozen so it can't be changed at runtime.
 */
function validateTeam(team) {
  const problems = [];

  if (!/^[a-z][a-z0-9-]*$/.test(team?.key ?? '')) {
    problems.push('key must be lower-case letters, digits or hyphens');
  }
  for (const field of ['name', 'summary', 'persona']) {
    if (typeof team?.[field] !== 'string' || team[field].trim() === '') {
      problems.push(`${field} must be a non-empty string`);
    }
  }
  if (!Array.isArray(team?.triggers) || team.triggers.length === 0) {
    problems.push('triggers must be a non-empty array');
  } else {
    team.triggers.forEach((trigger, index) => {
      if (!trigger.id || typeof trigger.when !== 'function') {
        problems.push(`triggers[${index}] needs an id and a when() function`);
      }
    });
  }
  if (!Array.isArray(team?.checklist) || team.checklist.length === 0) {
    problems.push('checklist must be a non-empty array');
  }
  if (!team?.approver?.projectRole) {
    problems.push('approver.projectRole is required');
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid team service "${team?.key ?? 'unknown'}": ${problems.join('; ')}`,
    );
  }
  return Object.freeze(team);
}

/**
 * Every built-in team, validated. The order here is the order seats speak
 * in a council, so put teams whose input others depend on first.
 */
// Money and risk speak first because their answers can block a request;
// then the teams that build it, the teams that take it to market, and
// finally the teams that support people once it is live.
const TEAMS = [
  finance,
  legal,
  operations,
  productManagement,
  engineering,
  data,
  design,
  marketing,
  sales,
  customerSupport,
  humanResources,
  productivity,
].map(validateTeam);

// Guard against two files accidentally sharing a key.
const BY_KEY = new Map();
for (const team of TEAMS) {
  if (BY_KEY.has(team.key)) {
    throw new Error(`Duplicate team service key "${team.key}"`);
  }
  BY_KEY.set(team.key, team);
}

/**
 * All registered team services, in speaking order.
 * @returns {object[]}
 */
export function listTeams() {
  return [...TEAMS];
}

/**
 * Looks up one team service by its key.
 * @param {string} key - e.g. 'engineering'.
 * @returns {object|undefined} the team, or undefined if no team has that key.
 */
export function getTeam(key) {
  return BY_KEY.get(key);
}

/**
 * Works out which teams must review a request, and why.
 *
 * A single faulty trigger must not break routing for everyone, so errors
 * thrown by a trigger are logged and treated as "no match".
 *
 * @param {object} request - the normalised request (see rules.js).
 * @returns {{ key: string, name: string, reasons: string[] }[]}
 *   one entry per team that needs a seat, with the ids of the triggers that
 *   matched, in speaking order. Empty when no team matched.
 */
export function matchTeams(request) {
  const seats = [];

  for (const team of TEAMS) {
    const reasons = [];
    for (const trigger of team.triggers) {
      try {
        if (trigger.when(request)) reasons.push(trigger.id);
      } catch (error) {
        console.error(
          `Trigger ${team.key}/${trigger.id} failed: ${error.message}`,
        );
      }
    }
    if (reasons.length > 0) {
      seats.push({ key: team.key, name: team.name, reasons });
    }
  }

  return seats;
}

export { REQUEST_TYPES, DATA_SENSITIVITY } from './rules.js';
