/**
 * Data team service.
 *
 * Data owns how the company collects, stores and uses information. Its seat
 * checks privacy, data quality and whether a request creates new data flows
 * that need governance.
 */
import { anyOf, allOf, isType, dataAtLeast, mentionsAny } from './rules.js';

export default {
  key: 'data',
  name: 'Data',
  summary: 'Data governance, privacy, analytics and reporting.',

  persona:
    'You represent the Data team. You care about privacy, where data is ' +
    'stored and shared, data quality, retention and measurable outcomes.',

  triggers: [
    {
      id: 'sensitive-data',
      description: 'Any request touching customer or personal data.',
      when: dataAtLeast('customer'),
    },
    {
      id: 'data-work',
      description: 'Requests for data, reports, dashboards or tracking.',
      when: anyOf(
        isType('data-request'),
        mentionsAny(['tracking', 'analytics', 'dashboard', 'dataset', 'export']),
      ),
    },
    {
      id: 'data-access',
      description: 'Access to datasets or data tools.',
      when: allOf(
        isType('access'),
        mentionsAny(['data', 'dataset', 'warehouse', 'database', 'bi']),
      ),
    },
  ],

  checklist: [
    'What data is collected, shared or stored, and where?',
    'Is there a lawful basis and a data processing agreement where needed?',
    'How long is the data kept and who can access it?',
    'How will the outcome be measured, and is the data to do so available?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['data governance', 'privacy policy', 'data retention'],
  },

  approver: { projectRole: 'Data Approver' },

  followups: [
    { summary: 'Record data flow for {key} in the data inventory' },
    { summary: 'Set up success metrics and reporting for {summary}' },
  ],
};
