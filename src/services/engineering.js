/**
 * Engineering team service.
 *
 * Engineering owns the product and the systems behind it. Its seat checks
 * technical feasibility, security, integrations and the effort a request
 * will take from engineers.
 */
import { allOf, isType, dataAtLeast, mentionsAny } from './rules.js';

export default {
  key: 'engineering',
  name: 'Engineering',
  summary: 'Product systems, integrations, security and technical effort.',

  persona:
    'You represent Engineering. You care about security, integration ' +
    'effort, reliability, single sign-on, and engineering time required.',

  triggers: [
    {
      id: 'launch',
      description: 'Launches usually need engineering work or sign-off.',
      when: isType('launch'),
    },
    {
      id: 'integration',
      description: 'Tools or vendors that integrate with our systems.',
      when: mentionsAny(['integration', 'api', 'sso', 'webhook', 'plugin', 'sdk']),
    },
    {
      id: 'system-access',
      description: 'Access to production systems or code.',
      when: allOf(
        isType('access'),
        mentionsAny(['production', 'repository', 'repo', 'server', 'admin']),
      ),
    },
    {
      id: 'vendor-with-data',
      description: 'Vendors handling customer data need a security review.',
      when: allOf(isType('vendor'), dataAtLeast('customer')),
    },
  ],

  checklist: [
    'Does this need engineering time, and roughly how much?',
    'Does it integrate with our systems, and is single sign-on supported?',
    'Does it meet security requirements for the data involved?',
    'Who maintains it and handles incidents after launch?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['security standards', 'architecture guidelines', 'access policy'],
  },

  approver: { projectRole: 'Engineering Approver' },

  followups: [
    { summary: 'Security review for {key}: {summary}' },
    { summary: 'Estimate engineering effort for {summary}' },
  ],
};
