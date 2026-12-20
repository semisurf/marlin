/**
 * Productivity team service.
 *
 * Productivity owns the workplace tools everyone uses every day: chat,
 * documents, devices, licences and automation. Its seat stops tool sprawl
 * and makes sure new tools are set up, supported and adopted.
 */
import { anyOf, allOf, isType, mentionsAny } from './rules.js';

export default {
  key: 'productivity',
  name: 'Productivity',
  summary: 'Workplace tools, licences, devices, access and automation.',

  persona:
    'You represent the Productivity team. You care about avoiding duplicate ' +
    'tools, licence counts, onboarding and support, and making sure new ' +
    'tools fit the way people already work.',

  triggers: [
    {
      id: 'new-tool',
      description: 'New tools and licences need a check for duplicates.',
      when: anyOf(
        allOf(isType('vendor'), mentionsAny(['tool', 'software', 'saas', 'app'])),
        mentionsAny(['licence', 'license', 'seats', 'subscription']),
      ),
    },
    {
      id: 'access',
      description: 'Access requests are fulfilled by Productivity.',
      when: isType('access'),
    },
    {
      id: 'workplace-change',
      description: 'Process changes or automation affecting how people work.',
      when: anyOf(
        isType('process-change'),
        mentionsAny(['automation', 'workflow', 'laptop', 'device', 'onboarding']),
      ),
    },
  ],

  checklist: [
    'Does a tool we already pay for cover this need?',
    'How many licences are needed, and who will administer them?',
    'Is single sign-on and user provisioning available?',
    'How will people be trained and supported?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['approved tools', 'software request', 'access management'],
  },

  approver: { projectRole: 'Productivity Approver' },

  followups: [
    { summary: 'Provision licences and access for {key}: {summary}' },
    { summary: 'Add {summary} to the approved tools list' },
  ],
};
