/**
 * Marketing team service.
 *
 * Marketing owns the brand and how the company talks to the outside world.
 * Its seat checks messaging, brand consistency, channels and timing against
 * the marketing calendar.
 */
import { anyOf, isType, isCustomerFacing, mentionsAny } from './rules.js';

export default {
  key: 'marketing',
  name: 'Marketing',
  summary: 'Brand, messaging, channels and the marketing calendar.',

  persona:
    'You represent Marketing. You care about brand and message consistency, ' +
    'claims that can be backed up, channel choice and calendar conflicts.',

  triggers: [
    {
      id: 'go-to-market',
      description: 'Campaigns and launches are owned or supported by Marketing.',
      when: isType('campaign', 'launch'),
    },
    {
      id: 'public-announcement',
      description: 'Partnerships or anything customers will see.',
      when: anyOf(isType('partnership'), isCustomerFacing()),
    },
    {
      id: 'brand-and-channels',
      description: 'Requests mentioning brand, press, social or events.',
      when: mentionsAny(['brand', 'press', 'social', 'event', 'webinar', 'newsletter']),
    },
  ],

  checklist: [
    'Is the message consistent with current brand and positioning?',
    'Can every public claim be backed up?',
    'Does the timing clash with anything on the marketing calendar?',
    'Which channels and audience are planned, and is there budget for them?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['brand guidelines', 'marketing calendar', 'messaging framework'],
  },

  approver: { projectRole: 'Marketing Approver' },

  followups: [
    { summary: 'Add {summary} to the marketing calendar' },
    { summary: 'Draft messaging and channel plan for {key}' },
  ],
};
