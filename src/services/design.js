/**
 * Design team service.
 *
 * Design owns the look, feel and usability of everything the company ships.
 * Its seat checks design effort, brand and accessibility standards, and
 * whether the right design work is planned before launch.
 */
import { anyOf, isType, isCustomerFacing, mentionsAny } from './rules.js';

export default {
  key: 'design',
  name: 'Design',
  summary: 'Product and brand design, assets, usability and accessibility.',

  persona:
    'You represent Design. You care about usability, accessibility, brand ' +
    'visual standards and the design effort needed to do the work well.',

  triggers: [
    {
      id: 'design-work',
      description: 'Direct requests for design work or assets.',
      when: isType('design-request'),
    },
    {
      id: 'customer-facing-launch',
      description: 'Launches and campaigns customers will see need design input.',
      when: anyOf(isType('launch', 'campaign'), isCustomerFacing()),
    },
    {
      id: 'visual-assets',
      description: 'Requests mentioning UI, assets, logos or templates.',
      when: mentionsAny(['ui', 'ux', 'logo', 'mockup', 'assets', 'template', 'landing page']),
    },
  ],

  checklist: [
    'What design work is needed, and is there capacity for it?',
    'Does it follow brand visual guidelines?',
    'Does it meet accessibility standards?',
    'Has the user experience been considered for the intended audience?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['design system', 'brand visual guidelines', 'accessibility'],
  },

  approver: { projectRole: 'Design Approver' },

  followups: [
    { summary: 'Design brief for {key}: {summary}' },
    { summary: 'Accessibility review for {summary}' },
  ],
};
