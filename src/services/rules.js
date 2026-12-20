/**
 * Shared building blocks for team service triggers.
 *
 * Every team service decides whether it needs a seat at the council by running
 * a list of "triggers" against a request. A trigger is just a function that
 * receives the request and returns true or false.
 *
 * Instead of every team service re-implementing the same checks ("is this a vendor
 * request?", "is the amount over X?"), team services compose the small helpers in
 * this file. Each helper RETURNS a trigger function, so a team service can write:
 *
 *   when: anyOf(isType('campaign'), mentionsAny(['webinar', 'event']))
 *
 * ---------------------------------------------------------------------------
 * The request shape
 * ---------------------------------------------------------------------------
 * Triggers receive a plain, normalised object built from the Jira work item.
 * Every field is optional, so each helper must cope with missing values.
 *
 * {
 *   type: 'vendor',                 // one of REQUEST_TYPES below
 *   summary: 'Buy Acme analytics',  // work item summary
 *   description: '...',             // work item description as plain text
 *   amount: 12000,                  // requested spend, in `currency`
 *   currency: 'USD',
 *   dataSensitivity: 'personal',    // one of DATA_SENSITIVITY below
 *   customerFacing: true,           // will customers or the public see it?
 *   labels: ['q3', 'emea'],         // Jira labels, lower-cased
 * }
 */

/**
 * The kinds of request Marlin understands. Team services list the types they care
 * about, and the request intake flow asks the employee to pick one.
 * Frozen so no code can accidentally modify the shared list at runtime.
 */
export const REQUEST_TYPES = Object.freeze([
  'vendor', // onboarding a new supplier or SaaS tool
  'spend', // a purchase or budget request without a new vendor
  'campaign', // a marketing or sales campaign
  'launch', // releasing a product, feature or offering
  'partnership', // working with another company
  'contract', // signing, renewing or changing an agreement
  'data-request', // asking for data, reports or tracking
  'design-request', // asking for design work or brand assets
  'access', // access to a system, tool or dataset
  'hiring', // opening a role or engaging a contractor
  'process-change', // changing how a team works
]);

/**
 * How sensitive the data touched by a request is, from least to most.
 * The order matters: `dataAtLeast` compares positions in this array.
 */
export const DATA_SENSITIVITY = Object.freeze([
  'none',
  'internal',
  'customer',
  'personal',
]);

/**
 * Trigger: the request is one of the given types.
 * @param {...string} types - one or more values from REQUEST_TYPES.
 */
export function isType(...types) {
  return (request) => types.includes(request?.type);
}

/**
 * Trigger: the requested amount is at least `threshold`.
 * Requests with no amount never match, so a missing value can't
 * accidentally pull a team into every council.
 * @param {number} threshold - minimum amount, in the request's currency.
 */
export function amountAtLeast(threshold) {
  return (request) =>
    typeof request?.amount === 'number' && request.amount >= threshold;
}

/**
 * Trigger: the request touches data at or above the given sensitivity.
 * @param {string} level - a value from DATA_SENSITIVITY.
 */
export function dataAtLeast(level) {
  const minimum = DATA_SENSITIVITY.indexOf(level);
  return (request) =>
    DATA_SENSITIVITY.indexOf(request?.dataSensitivity) >= minimum &&
    minimum !== -1;
}

/**
 * Trigger: customers or the public will see the outcome of the request.
 */
export function isCustomerFacing() {
  return (request) => request?.customerFacing === true;
}

/**
 * Trigger: the summary, description or labels mention any of the keywords.
 * Matching is case-insensitive and on whole words, so "ad" does not match
 * "add". Keep keyword lists short and specific to avoid false positives.
 * @param {string[]} keywords
 */
export function mentionsAny(keywords) {
  // Build one regular expression up front instead of on every call.
  // Special characters are escaped so a keyword like "c++" is treated literally.
  const escaped = keywords.map((word) =>
    word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  const pattern = new RegExp(`\\b(${escaped.join('|')})\\b`, 'i');

  return (request) => {
    const haystack = [
      request?.summary,
      request?.description,
      ...(request?.labels ?? []),
    ]
      .filter(Boolean)
      .join(' ');
    return pattern.test(haystack);
  };
}

/**
 * Trigger combinator: matches when ANY of the given triggers match.
 * @param {...Function} triggers
 */
export function anyOf(...triggers) {
  return (request) => triggers.some((trigger) => trigger(request));
}

/**
 * Trigger combinator: matches only when ALL of the given triggers match.
 * @param {...Function} triggers
 */
export function allOf(...triggers) {
  return (request) => triggers.every((trigger) => trigger(request));
}
