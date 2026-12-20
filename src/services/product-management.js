/**
 * Product Management team service.
 *
 * Product Management decides what gets built and why. Its seat checks that a
 * request fits the roadmap, solves a real customer problem and has a clear
 * owner and success measure.
 */
import { anyOf, isType, mentionsAny } from './rules.js';

export default {
  key: 'product-management',
  name: 'Product Management',
  summary: 'Roadmap, priorities, customer problems and product decisions.',

  persona:
    'You represent Product Management. You care about roadmap fit, the ' +
    'customer problem being solved, trade-offs against current priorities ' +
    'and how success will be measured.',

  triggers: [
    {
      id: 'launch',
      description: 'Every launch needs a product owner and roadmap fit.',
      when: isType('launch'),
    },
    {
      id: 'product-impact',
      description: 'Partnerships or requests that change the product.',
      when: anyOf(
        isType('partnership'),
        mentionsAny(['feature', 'roadmap', 'beta', 'pricing', 'integration']),
      ),
    },
  ],

  checklist: [
    'Which customer problem does this solve, and what is the evidence?',
    'Does it fit the current roadmap, and what would it displace?',
    'Who is the product owner?',
    'How will success be measured after release?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['product roadmap', 'product strategy', 'launch process'],
  },

  approver: { projectRole: 'Product Approver' },

  followups: [
    { summary: 'Add {summary} to the product roadmap review' },
    { summary: 'Define success metrics for {key}' },
  ],
};
