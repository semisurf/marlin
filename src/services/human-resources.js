/**
 * Human Resources team service.
 *
 * Human Resources owns hiring, people policies and employee wellbeing. Its
 * seat checks headcount approval, fair process and any impact on employees.
 */
import { allOf, isType, dataAtLeast, mentionsAny } from './rules.js';

export default {
  key: 'human-resources',
  name: 'Human Resources',
  summary: 'Hiring, headcount, people policies and employee experience.',

  persona:
    'You represent Human Resources. You care about approved headcount, fair ' +
    'and compliant hiring, employee data, people policies and the impact of ' +
    'changes on employees.',

  triggers: [
    {
      id: 'hiring',
      description: 'Every hiring or contractor request.',
      when: isType('hiring'),
    },
    {
      id: 'people-impact',
      description: 'Changes affecting employees, policies or org structure.',
      when: mentionsAny([
        'headcount',
        'contractor',
        'employee',
        'onboarding',
        'training',
        'benefits',
        'reorg',
      ]),
    },
    {
      id: 'employee-data',
      description: 'Process changes or tools handling personal employee data.',
      when: allOf(isType('process-change'), dataAtLeast('personal')),
    },
  ],

  checklist: [
    'Is the headcount or contractor spend approved?',
    'Does the process follow hiring and people policies?',
    'Is employee personal data handled appropriately?',
    'How are affected employees informed and supported?',
  ],

  policySources: {
    confluenceSpaceKeys: [],
    pageTitleHints: ['hiring process', 'people policies', 'employee handbook'],
  },

  approver: { projectRole: 'HR Approver' },

  followups: [
    { summary: 'Open requisition for {key}: {summary}' },
    { summary: 'Plan onboarding for {summary}' },
  ],
};
