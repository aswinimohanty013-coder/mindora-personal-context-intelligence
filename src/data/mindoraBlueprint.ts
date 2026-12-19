import {
  CheckInEntry,
  ContextLoopScenario,
  IntentionRecord,
  MemoryRecord,
} from '../types/mindora';

export const HERO_MEDIA = {
  videoUrl:
    'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260818_072341_50851634-bbc3-4c33-9acc-7647d4db44aa.mp4',
};

export const CONTEXT_LOOP_SCENARIOS: ContextLoopScenario[] = [
  {
    id: 'python-project',
    label: 'Learning Python',
    earlierIntention: 'I want to learn Python and build my first application within 30 days.',
    earlierDate: 'Nov 18',
    laterUpdate: "I've spent most of my time watching tutorials but haven't built anything.",
    laterDate: 'Dec 12',
    connection:
      'Mindora links the Dec 12 update to the Nov 18 intention and notices passive study has not produced working project output.',
    observation:
      'Shifting half of your weekly tutorial time toward building one small working utility will realign daily effort with your 30-day goal.',
    suggestedNextStep:
      'Choose one small project (such as a CSV expense parser) and define a 45-minute starter milestone.',
    supportingRecords: [
      {
        id: 'mem-1',
        date: 'Nov 18',
        excerpt: 'I want to learn Python and build my first application within 30 days.',
        kind: 'Intention',
      },
      {
        id: 'mem-2',
        date: 'Dec 08',
        excerpt: 'Spent most evenings this week watching Python tutorial playlists instead of writing code.',
        kind: 'Experience',
      },
      {
        id: 'chk-1',
        date: 'Dec 12',
        excerpt: 'Completed video module 4, still have not initialized a local Python project folder.',
        kind: 'Check-in',
      },
    ],
  },
  {
    id: 'deep-work',
    label: 'Morning Deep Work',
    earlierIntention: 'Protect 08:30–11:00 every weekday for deep work before opening messages.',
    earlierDate: 'Dec 01',
    laterUpdate: 'Accepted recurring morning calls three days in a row, pushing writing to Fridays.',
    laterDate: 'Dec 16',
    connection:
      'Mindora connects three consecutive morning meetings to the protected focus boundary declared on Dec 01.',
    observation:
      'Your actual schedule quietly shifted from protected solo work toward reactive coordination.',
    suggestedNextStep:
      'Either reclaim Tuesday and Thursday mornings or intentionally revise your focus schedule.',
    supportingRecords: [
      {
        id: 'mem-5',
        date: 'Dec 01',
        excerpt: 'Protect 08:30–11:00 on weekdays for deep work before opening messages.',
        kind: 'Decision',
      },
      {
        id: 'chk-3',
        date: 'Dec 16',
        excerpt: 'Took morning standup syncs three days in a row.',
        kind: 'Check-in',
      },
    ],
  },
  {
    id: 'creative-focus',
    label: 'Creative Focus',
    earlierIntention: 'Finish and share my personal photography portfolio by the end of the month.',
    earlierDate: 'Nov 24',
    laterUpdate: 'Spent three nights tweaking custom font animations instead of selecting final photos.',
    laterDate: 'Dec 14',
    connection:
      'Mindora detects styling polish overtaking your core milestone of curating and publishing your best work.',
    observation:
      'Finishing the photo selection first gets the portfolio published faster than endlessly tuning layout details.',
    suggestedNextStep:
      'Lock 12 final photos tonight and publish the first version before customizing animations.',
    supportingRecords: [
      {
        id: 'cap-11',
        date: 'Nov 24',
        excerpt: 'Finish and share my personal photography portfolio by the end of the month.',
        kind: 'Intention',
      },
      {
        id: 'cap-12',
        date: 'Dec 14',
        excerpt: 'Spent three nights tweaking custom font animations instead of selecting final photos.',
        kind: 'Thought',
      },
    ],
  },
];

export const CONTEXT_LOOP_STAGES = [
  { stage: 'Capture', detail: 'Record thoughts, goals, decisions, and moments in seconds.' },
  { stage: 'Connect', detail: 'Link related people, projects, intentions, and history.' },
  { stage: 'Understand', detail: 'Spot recurring themes, quiet drift, and contradictions.' },
  { stage: 'Act', detail: 'Surface one grounded next step backed by your own entries.' },
];

export const CORE_CAPABILITIES = [
  {
    number: '01',
    tabId: 'capture' as const,
    title: 'Thought Capture',
    kicker: 'Instant Intake',
    description:
      'Write or dictate thoughts, goals, decisions, and experiences in seconds. Mindora organizes them automatically.',
    sample: '“Met with Elena about my Python expense script.” → Linked to 30-day goal',
  },
  {
    number: '02',
    tabId: 'graph' as const,
    title: 'Personal Memory Graph',
    kicker: 'Living Connections',
    description:
      'See how people, goals, projects, decisions, and milestones connect into one inspectable web of context.',
    sample: 'Python ↔ 30-Day App ↔ Tutorial Study ↔ Elena',
  },
  {
    number: '03',
    tabId: 'ai' as const,
    title: 'Contextual AI',
    kicker: 'Evidence-Backed',
    description:
      'Ask questions and receive answers grounded strictly in your saved memories, with explicit citations for every claim.',
    sample: 'Fact vs. inference separated · Cites mem-1, mem-2',
  },
  {
    number: '04',
    tabId: 'intentions' as const,
    title: 'Intention Tracker',
    kicker: 'Reality Check',
    description:
      'Compare what you intended to do against what actually happened, and catch subtle shifts before weeks slip away.',
    sample: 'Intended: Build app · Actual: 14h tutorials · Status: Stalled',
  },
  {
    number: '05',
    tabId: 'review' as const,
    title: 'Weekly Context Review',
    kicker: 'Weekly Clarity',
    description:
      'Surface recurring themes, unfinished commitments, changing priorities, and past decisions worth revisiting.',
    sample: '2 recurring themes · 3 active intentions · 2 decisions to review',
  },
  {
    number: '06',
    tabId: 'control' as const,
    title: 'Memory Control',
    kicker: 'User Owned',
    description:
      'Inspect every extracted fact, correct misunderstandings, export clean JSON, or delete any record permanently.',
    sample: 'Inspect · Correct · Export JSON · Delete anytime',
  },
];

export const MINDORA_COMPARISON = [
  { typical: 'Stores isolated journal entries', mindora: 'Connects personal context across time' },
  { typical: 'Answers one-off prompts', mindora: 'Considers relevant history and goals' },
  { typical: 'Tracks static to-do checkboxes', mindora: 'Tracks intentions vs. actual outcomes' },
  { typical: 'Gives generic advice', mindora: 'Cites your own saved records as evidence' },
  { typical: 'Summarizes yesterday', mindora: 'Helps prepare for tomorrow’s decisions' },
];

export const PRIVACY_PROMISES = [
  {
    number: '01',
    title: 'Private by default',
    body: 'Your memories belong solely to you. Nothing is public, shared, or used to serve advertising.',
  },
  {
    number: '02',
    title: 'Zero hidden scraping',
    body: 'No automatic access to your emails, private messages, contacts, or background location.',
  },
  {
    number: '03',
    title: 'Explicit AI consent',
    body: 'Clear disclosure before sending content for reasoning, and never training on personal thoughts without consent.',
  },
  {
    number: '04',
    title: 'Zero memory lock-in',
    body: 'Inspect, edit, export your complete context graph as clean JSON, or permanently delete anything anytime.',
  },
];

export const INITIAL_MEMORIES: MemoryRecord[] = [
  {
    id: 'mem-1',
    content: 'I want to learn Python and build my first working application within 30 days.',
    category: 'goal',
    createdAt: '2026-11-18',
    entities: [
      { id: 'ent-python', label: 'Python', kind: 'project' },
      { id: 'ent-app30', label: '30-Day First App', kind: 'goal' },
    ],
    linkedIntentionId: 'int-1',
  },
  {
    id: 'mem-2',
    content: 'Spent most evenings this week watching Python tutorial playlists instead of writing code.',
    category: 'experience',
    createdAt: '2026-12-08',
    entities: [
      { id: 'ent-python', label: 'Python', kind: 'project' },
      { id: 'ent-tutorials', label: 'Tutorial Study', kind: 'event' },
    ],
    linkedIntentionId: 'int-1',
  },
  {
    id: 'mem-3',
    content: 'Decided to keep Mindora 0.1 scoped to 6 MVP features and avoid email or calendar auto-sync.',
    category: 'decision',
    createdAt: '2026-12-04',
    entities: [
      { id: 'ent-mindora-0-1', label: 'Mindora 0.1', kind: 'project' },
      { id: 'ent-privacy', label: 'Privacy by Default', kind: 'decision' },
    ],
    linkedIntentionId: 'int-2',
  },
  {
    id: 'mem-4',
    content: 'Reviewed early product feedback with Maya; evidence citations made AI suggestions feel far more trustworthy.',
    category: 'thought',
    createdAt: '2026-12-11',
    entities: [
      { id: 'ent-maya', label: 'Maya', kind: 'person' },
      { id: 'ent-mindora-0-1', label: 'Mindora 0.1', kind: 'project' },
    ],
    linkedIntentionId: 'int-2',
  },
  {
    id: 'mem-5',
    content: 'Protect 08:30–11:00 on weekdays for deep work before opening messages.',
    category: 'decision',
    createdAt: '2026-12-01',
    entities: [
      { id: 'ent-deepwork', label: 'Morning Deep Work', kind: 'goal' },
    ],
    linkedIntentionId: 'int-3',
  },
];

export const INITIAL_INTENTIONS: IntentionRecord[] = [
  {
    id: 'int-1',
    title: 'Learn Python and ship first small app in 30 days',
    targetWindow: 'Nov 18 – Dec 18',
    createdAt: '2026-11-18',
    status: 'stalled',
    whatActuallyHappened: 'Watched 14 hours of tutorials, built 0 runnable scripts so far.',
    whatChanged: 'Need to pivot from passive video watching to a 45-minute CSV expense parser build.',
  },
  {
    id: 'int-2',
    title: 'Ship narrow Mindora 0.1 prototype to 15 beta testers',
    targetWindow: 'Dec 01 – Dec 28',
    createdAt: '2026-12-01',
    status: 'active',
    whatActuallyHappened: 'Core 6 MVP modules scoped; Maya validated citation-backed responses.',
    whatChanged: 'Prioritizing memory correction controls before opening public waitlist.',
  },
  {
    id: 'int-3',
    title: 'Keep 08:30–11:00 protected for architectural writing',
    targetWindow: 'Ongoing',
    createdAt: '2026-12-01',
    status: 'shifted',
    whatActuallyHappened: 'Accepted two recurring morning calls, pushing writing to Friday afternoons.',
    whatChanged: 'Morning priority drifted toward reactive coordination.',
  },
];

export const INITIAL_CHECKINS: CheckInEntry[] = [
  {
    id: 'chk-1',
    intentionId: 'int-1',
    note: 'Completed video module 4, still have not initialized a local Python project folder.',
    date: '2026-12-12',
    outcomeType: 'blocker',
  },
  {
    id: 'chk-2',
    intentionId: 'int-2',
    note: 'Feedback session with Maya confirmed evidence links solve the black-box AI skepticism.',
    date: '2026-12-14',
    outcomeType: 'progress',
  },
  {
    id: 'chk-3',
    intentionId: 'int-3',
    note: 'Took morning standup syncs three days in a row.',
    date: '2026-12-16',
    outcomeType: 'pivot',
  },
];
