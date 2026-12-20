/**
 * Sales team service.
 *
 * Sales owns revenue and customer relationships. Its seat checks that a
 * request supports pipeline goals, respects pricing rules and won't surprise
 * existing customers.
 */
import { allOf, isType, isCustomerFacing, mentionsAny } from './rules.js';

export default {
  key: 'sales',
  name: 'Sales',
  summary: 'Pipeline, pricing, partners and customer relationships.',

  persona:
    'You represent Sales. You care about revenue impact, pricing and ' +
    'discount rules, partner commitments and how customers will react.',

  triggers: [
    {
      id: 'go-to-market',
      description: 'Campaigns, launches and partnerships affect pipeline.',
      when: isType('campaign', 'launch', 'partnership'),
    },
    {
      id: 'pricing',
      description: 'Anything touching pricing, discounts or deals.',
      when: mentionsAny(['pricing', 'discount', 'deal', 'quota', 'reseller']),
    },
    {
      id: 'customer-facing-spend',
      description: 'Customer-facing spend should support sales goals.',
      when: allOf(isType('spend', 'vendor'), isCustomerFacing()),
    },
  ],

  checklist: [
    'Which customer segment or pipeline goal does this support?',
    'Does it follow current pricing and discount rules?',
    'Does it conflict with existing partner or customer commitments?',
    'How will success be measured in pipeline or revenue?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['pricing policy', 'discount approval', 'partner program'],
  },

  approver: { projectRole: 'Sales Approver' },

  followups: [
    { summary: 'Brief the sales team on {key}: {summary}' },
    { summary: 'Update sales enablement material for {summary}' },
  ],
};
