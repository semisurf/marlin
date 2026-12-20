/**
 * Operations team service.
 *
 * Operations keeps the business running: suppliers, operating procedures and
 * processes. Its seat makes sure a request fits existing processes, uses
 * reliable suppliers and has a clear owner once it is live.
 */
import { anyOf, isType, mentionsAny } from './rules.js';

export default {
  // Stable identifier. Stored on work items, so never change it once in use.
  key: 'operations',
  name: 'Operations',
  summary: 'Suppliers, processes, operational readiness and ownership.',

  // Guidance the team seat skill uses to speak for this team.
  // Budget questions belong to the Finance team service.
  persona:
    'You represent Operations. You care about supplier risk, process fit, ' +
    'operational readiness and who will own the work after approval.',

  // When does Operations need a seat? Each trigger has an id (stored with
  // the routing result so people can see WHY a team was included).
  triggers: [
    {
      id: 'new-vendor',
      description: 'Every new vendor or tool needs supplier review.',
      when: isType('vendor'),
    },
    {
      id: 'process-impact',
      description: 'Changes to processes or launches need operational readiness.',
      when: anyOf(
        isType('process-change', 'launch'),
        mentionsAny(['renewal', 'subscription', 'headcount']),
      ),
    },
  ],

  // Questions the seat must answer in its position.
  checklist: [
    'Does an existing supplier already cover this need?',
    'Is the supplier reliable, and what happens if it fails?',
    'Which existing processes change, and are they ready?',
    'Who owns the vendor relationship or process after approval?',
  ],

  // Where this team's policies live. Empty by default: an admin points these
  // at the real Confluence space or pages when registering the team.
  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['procurement policy', 'vendor management', 'operating procedures'],
  },

  // Who can approve on behalf of this team. Resolved at runtime from the
  // Jira project role with this name, so no account IDs are hardcoded.
  approver: { projectRole: 'Operations Approver' },

  // Work created after an approved decision. {key} and {summary} are
  // replaced with the request's work item key and summary.
  followups: [
    { summary: 'Onboard supplier for {key}: {summary}' },
    { summary: 'Add {summary} to the vendor and renewal register' },
  ],
};
