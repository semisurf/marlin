/**
 * Finance team service.
 *
 * Finance owns budgets, spend approval and financial risk. Its seat checks
 * that money is available, approved at the right level and correctly
 * accounted for.
 */
import { anyOf, isType, amountAtLeast, mentionsAny } from './rules.js';

export default {
  key: 'finance',
  name: 'Finance',
  summary: 'Budgets, spend approval, forecasting and financial risk.',

  persona:
    'You represent Finance. You care about budget availability, approval ' +
    'limits, total cost over the contract term, payment terms and return ' +
    'on investment.',

  triggers: [
    {
      id: 'spend',
      description: 'Every spend or vendor request needs budget review.',
      when: isType('spend', 'vendor'),
    },
    {
      id: 'spend-over-5k',
      description: 'Any request of 5,000 or more needs budget review.',
      when: amountAtLeast(5000),
    },
    {
      id: 'financial-commitment',
      description: 'Hiring, contracts or anything with recurring cost.',
      when: anyOf(
        isType('hiring', 'contract'),
        mentionsAny(['budget', 'invoice', 'renewal', 'subscription', 'payment']),
      ),
    },
  ],

  checklist: [
    'Is there budget for this in the requesting team cost centre?',
    'What is the total cost over the full term, including renewals?',
    'Is the amount within the requester approval limit?',
    'What return or saving is expected, and by when?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['spend approval matrix', 'budget policy', 'expense policy'],
  },

  approver: { projectRole: 'Finance Approver' },

  followups: [
    { summary: 'Raise purchase order for {key}: {summary}' },
    { summary: 'Update budget forecast for {summary}' },
  ],
};
