/**
 * Customer Support team service.
 *
 * Customer Support is the first to hear when something changes for
 * customers. Its seat checks support readiness: documentation, training,
 * staffing and how customer questions will be answered.
 */
import { anyOf, isType, isCustomerFacing, mentionsAny } from './rules.js';

export default {
  key: 'customer-support',
  name: 'Customer Support',
  summary: 'Support readiness, customer communication and service levels.',

  persona:
    'You represent Customer Support. You care about whether support agents ' +
    'are trained and staffed, help articles are ready, service levels are ' +
    'met and customers know what is changing.',

  triggers: [
    {
      id: 'customer-change',
      description: 'Launches or anything customers will notice.',
      when: anyOf(isType('launch'), isCustomerFacing()),
    },
    {
      id: 'support-impact',
      description: 'Requests mentioning support, tickets or service levels.',
      when: mentionsAny([
        'support',
        'ticket',
        'sla',
        'helpdesk',
        'help center',
        'customer service',
      ]),
    },
  ],

  checklist: [
    'Are support agents trained and is there capacity for extra questions?',
    'Are help articles and canned responses ready?',
    'Does this affect service levels or support hours?',
    'How and when will affected customers be told?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['support playbook', 'service levels', 'escalation process'],
  },

  approver: { projectRole: 'Support Approver' },

  followups: [
    { summary: 'Write help articles for {key}: {summary}' },
    { summary: 'Brief support agents on {summary}' },
  ],
};
