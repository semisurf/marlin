/**
 * Legal team service.
 *
 * Legal protects the company from contractual, regulatory and reputational
 * risk. Its seat checks contracts, data processing terms and any public
 * claims before the company commits.
 */
import { anyOf, allOf, isType, dataAtLeast, isCustomerFacing, mentionsAny } from './rules.js';

export default {
  key: 'legal',
  name: 'Legal',
  summary: 'Contracts, compliance, data protection and public claims.',

  persona:
    'You represent Legal. You care about contract terms, liability, data ' +
    'processing agreements, regulatory compliance and whether public claims ' +
    'can be substantiated.',

  triggers: [
    {
      id: 'contract',
      description: 'Contracts, partnerships and new vendors need legal terms.',
      when: isType('contract', 'partnership', 'vendor'),
    },
    {
      id: 'personal-data',
      description: 'Anything processing personal data needs a legal basis.',
      when: dataAtLeast('personal'),
    },
    {
      id: 'public-claims',
      description: 'Customer-facing campaigns can make claims that need review.',
      when: anyOf(allOf(isType('campaign'), isCustomerFacing()), mentionsAny([
        'claim',
        'guarantee',
        'compliance',
        'gdpr',
        'terms',
        'nda',
      ])),
    },
  ],

  checklist: [
    'Are the contract terms, liability and termination rights acceptable?',
    'Is a data processing agreement needed and in place?',
    'Does this comply with relevant regulations?',
    'Can every public claim be substantiated?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['contract policy', 'data protection', 'marketing claims'],
  },

  approver: { projectRole: 'Legal Approver' },

  followups: [
    { summary: 'Legal contract review for {key}: {summary}' },
    { summary: 'File signed agreement for {summary}' },
  ],
};
