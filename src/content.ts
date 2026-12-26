/**
 * What the site and the résumé show: a short selection from the knowledge
 * base (`src/knowledge/`). Facts live there; this file only picks which ones
 * a visitor sees, so the page stays short without deleting anything.
 */
import { WORKSPACE_CASE_STUDY } from './knowledge/case-studies/workspace-platform';
import type { CaseStudy } from './knowledge/case-studies/types';
import { EDUCATION as DEGREES } from './knowledge/education';
import { IDENTITY, LOGISTICS, WORK_PREFERENCE } from './knowledge/identity';
import { yearsOfExperience } from './knowledge/index';
import { JOBS as JOB_FACTS } from './knowledge/jobs';
import { PROJECT_FACTS } from './knowledge/projects';
import { ARCHIVE_PROJECT_FACTS } from './knowledge/projects-archive';
import {
  GAMEZILLA_SPECS,
  GITHUB_CONTRIBUTIONS,
} from './knowledge/measured/evidence';
import platformFacts from './knowledge/measured/platform-facts.json';
import verification from './knowledge/measured/verification.json';
import { PROJECT_MEDIA } from './knowledge/media';
import { TOPIC_NAMES, type Topic } from './knowledge/topic';
import type { Job as JobFact, ProjectFact } from './knowledge/types';

/** Achievements left off the page (still in the knowledge base). */
const HIDDEN_ACHIEVEMENTS: ReadonlySet<string> = new Set([
  'sun-devils-features',
  'earned-admissions-backend',
  'freelance-client-relationship',
]);

/**
 * Links shown as plain text. The Triangulator demo video is titled "e2e
 * tests complete low quality" on YouTube; link it again once it is retitled.
 */
const UNLINKED: ReadonlySet<string> = new Set([
  'https://www.youtube.com/watch?v=yQCrMBHQrDM',
]);

/** Projects whose code link stays off until their default branch is green. */
const HIDDEN_CODE: ReadonlySet<string> = new Set(['gamezilla']);

/** The one long-form write-up the page links. */
export const CASE_STUDY: CaseStudy = WORKSPACE_CASE_STUDY;
export const CASE_STUDY_PATH = `/case-studies/${CASE_STUDY.slug}/`;

/** Side-project skills appended after the ones paid work proves. */
const SIDE_SKILLS: readonly Topic[] = ['docker', 'opentofu', 'github-actions'];

const MAX_STACK = 6;

export const PERSON = {
  name: IDENTITY.name,
  title: IDENTITY.title,
  years: yearsOfExperience(),
  /** Search results and link previews. */
  description:
    'Senior full-stack engineer in Phoenix. I work across the whole Geviti product, from the member app to the backend and CI, and maintain emulates, an open-source testing library.',
  location: [
    `${IDENTITY.location.city}, ${IDENTITY.location.region}`,
    WORK_PREFERENCE,
    LOGISTICS.authorization,
  ]
    .filter(Boolean)
    .join(', ')
    .replace(' · ', ', '),
  email: IDENTITY.email,
  site: IDENTITY.siteUrl,
  github: IDENTITY.profiles.github,
  linkedin: IDENTITY.profiles.linkedin,
} as const;

export type Job = {
  readonly employer: string;
  readonly url?: string;
  readonly title: string;
  readonly dates: string;
  /** The technologies this role's work used, most used first. */
  readonly stack: string;
  /** One line for the page, which shows the detail on the project cards. */
  readonly summary: string;
  /** Markdown-lite: `[text](url)` links and `**bold**`. */
  readonly bullets: readonly string[];
};

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const when = (date: JobFact['start']): string =>
  date.month === undefined
    ? String(date.year)
    : `${MONTHS[date.month - 1] ?? ''} ${String(date.year)}`;

/** Topics ranked by how many facts use them; ties keep first-seen order. */
const ranked = (lists: readonly (readonly Topic[])[]): Topic[] => {
  const counts = new Map<Topic, number>();
  for (const topic of lists.flat())
    counts.set(topic, (counts.get(topic) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([topic]) => topic);
};

const jobTopics = (job: JobFact): Topic[] =>
  ranked([job.topics ?? [], ...job.achievements.map((a) => a.topics ?? [])]);

const unlink = (text: string): string =>
  text.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (match, label: string, url: string) => (UNLINKED.has(url) ? label : match)
  );

const JOB_SUMMARY: Readonly<Record<string, string>> = {
  geviti:
    'The whole product: the member app on web and mobile, the marketing site, the backend lab engine, the software factory and CI.',
  'one-origin':
    'Technical lead on Triangulator. Payments, integrations and backend work on four Arizona State University products: Study Hall, Orchard, Earned Admissions and Sun Devils. Four quarterly recognition awards, 2024–2025.',
  freelancing:
    'Websites and web apps for small businesses, from scoping to handoff.',
};

const summaryOf = (id: string): string => {
  const summary = JOB_SUMMARY[id];
  if (summary === undefined) throw new Error(`No summary for job "${id}"`);
  return summary;
};

export const JOBS: readonly Job[] = JOB_FACTS.map((job) => ({
  employer: job.employer,
  ...(job.employerUrl === undefined ? {} : { url: job.employerUrl }),
  title: job.title,
  summary: summaryOf(job.id),
  dates: `${when(job.start)} – ${job.end === 'Present' ? 'Present' : when(job.end)}`,
  stack: jobTopics(job)
    .slice(0, MAX_STACK)
    .map((t) => TOPIC_NAMES[t])
    .join(', '),
  bullets: [
    ...job.achievements
      .filter((a) => !HIDDEN_ACHIEVEMENTS.has(a.id))
      .map((a) => unlink(a.text)),
    ...(job.awards ?? []),
  ],
}));

type ShownProject = {
  readonly id:
    | 'geviti-app'
    | 'emulates'
    | 'gamezilla'
    | 'triangulator'
    | 'study-hall'
    | 'orchard';
  /** The link to show, when not the project fact's own. */
  readonly link?: string;
  /** Chris's part in it, in a few words. */
  readonly role: string;
  /** What it is and what Chris did, one plain paragraph each (Markdown-lite). */
  readonly text: readonly string[];
  /** The one-line version for the résumé. */
  readonly resume?: string;
  /** The technologies to name, most telling first; each must be a known fact. */
  readonly tools: readonly Topic[];
  /** The interface shown, listed in the knowledge base's media. */
  readonly media: string;
  readonly alt: string;
};

const { emulatesCatalog } = verification;

/**
 * Projects on the page, all at the same size: the best of the current job,
 * side projects and earlier work, recent first. The rest are on /projects/.
 */
const count = (n: number): string => n.toLocaleString('en-US');

const SHOWN: readonly ShownProject[] = [
  {
    id: 'geviti-app',
    link: 'https://www.gogeviti.com/',
    role: 'Senior engineer, 2026 to now',
    text: [
      'Geviti turns a member’s lab results into a personalized health protocol, with prescriptions and a care team behind it. I work on all of it: the member app on web and mobile, the marketing site, the backend lab engine, and the software factory and CI we ship through.',
    ],
    tools: ['typescript', 'react', 'react-native', 'postgres', 'aws'],
    media: '/geviti-app-screenshot.optimized.webp',
    alt: 'The Geviti marketing site, with the member app on a phone in front of it',
  },
  {
    id: 'emulates',
    role: 'Open source',
    text: [
      `Lets TypeScript tests use Stripe, Postgres, S3 and other services with no network, containers or accounts. There are [${String(emulatesCatalog.services)} emulators](${emulatesCatalog.url}) so far.`,
    ],
    resume: `Open-source emulators of Stripe, Postgres, S3 and other services that run inside a TypeScript test, with no containers or accounts. ${String(emulatesCatalog.services)} emulators so far.`,
    tools: ['typescript', 'nodejs', 'bun'],
    media: '/emulates-screenshot.optimized.webp',
    alt: 'The emulates site: in-process emulators for APIs and databases',
  },
  {
    id: 'gamezilla',
    role: 'Side project',
    text: [
      `Real-time chess and puzzles with friends. It keeps working offline and syncs when you reconnect. Its behavior is written as [${count(GAMEZILLA_SPECS.features)} specs](${GAMEZILLA_SPECS.source}) that run as tests.`,
    ],
    resume: `Real-time, offline-first chess app. ${count(GAMEZILLA_SPECS.features)} executable specs covering ${count(GAMEZILLA_SPECS.scenarios)} scenarios define its behavior.`,
    tools: ['typescript', 'react', 'websocket', 'sqlite'],
    media: '/gamezilla.optimized.webp',
    alt: 'One chess game on two phones, each from its own player’s side',
  },
  {
    id: 'triangulator',
    role: 'Technical lead, One Origin',
    text: [
      'Suggests which courses should transfer between universities. Staff accept, adjust or reject each match, and it has made millions of suggestions. I led the engineering, chose the stack, and set up CI/CD and feature flags.',
    ],
    tools: ['python', 'graphql', 'vue', 'postgres', 'aws'],
    media: '/triangulator/suggestion-details.optimized.webp',
    alt: 'Triangulator: English 100 at Northern Arizona University matched to First-Year Composition at Arizona State University with a score of 89, and buttons to reject or accept',
  },
  {
    id: 'study-hall',
    role: 'Senior engineer, One Origin',
    text: [
      'Online college courses from Arizona State and Crash Course. About 5% of payments had problems. I rebuilt payment processing and that went to zero.',
    ],
    tools: ['nodejs', 'vue', 'dynamodb', 'aws'],
    media: '/studyhall.optimized.webp',
    alt: 'Study Hall course page: Code and Programming for Beginners, with its modules and enrollment details',
  },
  {
    id: 'orchard',
    role: 'Senior engineer, One Origin',
    text: [
      'Arizona State’s platform for building assignments. I built its connection to the university’s learning management system: single sign-on, grade sync, and recovery when a grade fails to post.',
    ],
    tools: ['php', 'mysql', 'javascript'],
    media: '/orchard.optimized.webp',
    alt: 'Orchard assignment page: an embedded precalculus video with subject and attribution details',
  },
];

export type Project = {
  readonly id: ShownProject['id'];
  readonly name: string;
  readonly role: string;
  /** Built in a paid role. */
  readonly work: boolean;
  readonly text: readonly string[];
  readonly resume?: string;
  readonly tools: string;
  readonly alt: string;
  readonly live?: string;
  readonly code?: string;
};

/** Stops the build when the page claims what the knowledge base does not. */
const assertKnown = (shown: ShownProject, fact: ProjectFact): void => {
  const media = PROJECT_MEDIA[shown.id];
  if (media === undefined) throw new Error(`No media for ${shown.id}`);
  if (![...media.imageSrc, ...media.galleryImageSrc].includes(shown.media))
    throw new Error(`${shown.media} is not in the media of ${shown.id}`);
  for (const tool of shown.tools)
    if (!fact.topics.includes(tool))
      throw new Error(`${shown.id} does not use "${tool}"`);
};

const linksOf = (fact: ProjectFact): Pick<Project, 'live' | 'code'> => ({
  ...(fact.deployment.t === 'public' ? { live: fact.deployment.url } : {}),
  ...(fact.code.t === 'public' && !HIDDEN_CODE.has(fact.id)
    ? { code: fact.code.url }
    : {}),
});

export const PROJECTS: readonly Project[] = SHOWN.map((shown) => {
  const fact = PROJECT_FACTS.find((p) => p.id === shown.id);
  if (fact === undefined) throw new Error(`No project fact "${shown.id}"`);
  assertKnown(shown, fact);
  return {
    id: shown.id,
    name: fact.title,
    role: shown.role,
    work: fact.setting === 'work',
    text: shown.text,
    ...(shown.resume === undefined ? {} : { resume: shown.resume }),
    tools: shown.tools.map((t) => TOPIC_NAMES[t]).join(', '),
    alt: shown.alt,
    ...linksOf(fact),
    ...(shown.link === undefined ? {} : { live: shown.link }),
  };
});

/** Who Chris is, for the top of the page and of the résumé. */
export const INTRO = {
  /** One short paragraph each. */
  page: [
    'I work across the whole product at Geviti, a health company: the member app on web and mobile, the marketing site, the lab engine behind them, and CI.',
    'Before that I spent three years at One Origin building software for universities, one product as technical lead. On my own time I maintain an open-source testing library and a chess app.',
  ],
  place: `${IDENTITY.location.city}, ${IDENTITY.location.region}, or remote`,
  resume: `Senior full-stack engineer with ${String(yearsOfExperience())} years of experience shipping web and mobile products in health and education. Currently works across the whole Geviti platform: member app, marketing site, backend lab engine and CI. Previously technical lead on a university transfer-credit product. Maintains emulates, an open-source testing library. Works daily with AI coding agents, behind written specs, automated tests and code review.`,
} as const;

/**
 * How the work gets done, said once. The homelab is not a project: it is why
 * the contribution count is high, and the picture sits beside that sentence.
 */
export const VOLUME = {
  title: 'How I work',
  text: [
    `Coding agents write a lot of my code. I use Claude Code and Cursor every day, through T3 Code so several can run at once on five computers at home. That is why [my GitHub](${GITHUB_CONTRIBUTIONS.source}) shows ${count(GITHUB_CONTRIBUTIONS.lastYear)} contributions in the last year, across my job and my own projects.`,
    `Before an agent starts, I write down what done looks like. Afterward I read the diff, and CI has to pass before anything merges. This went wrong once: a check was skipped and a bad change merged. [I wrote up what happened and what I changed](${CASE_STUDY_PATH}).`,
  ],
  alt: '3D render of the five computers: a laptop, two stacked mini PCs, a Mac Studio and a Mac mini, with a pair of drumsticks',
} as const;

/** Tools by kind. Each one appears in a job or a project. */
export const STACK: readonly {
  readonly label: string;
  readonly items: readonly Topic[];
}[] = [
  { label: 'Languages', items: ['typescript', 'python', 'go', 'rust', 'php'] },
  {
    label: 'Front end',
    items: ['react', 'react-native', 'vue', 'nuxt', 'tailwind'],
  },
  {
    label: 'Back end',
    items: [
      'nodejs',
      'bun',
      'graphql',
      'postgres',
      'dynamodb',
      'mysql',
      'sqlite',
    ],
  },
  {
    label: 'Infrastructure',
    items: [
      'aws',
      'docker',
      'opentofu',
      'github-actions',
      'cloudflare',
      'ansible',
    ],
  },
];

export const stackLine = (group: (typeof STACK)[number]): string =>
  group.items.map((t) => TOPIC_NAMES[t]).join(', ');

export const EDUCATION = DEGREES.map(
  (d) => `${d.degree}, ${d.institution}, ${String(d.yearEnd)}`
).join('; ');

/** What paid work proves first (applicant-tracking systems match on it), then side work. */
export const SKILLS = [
  ...[
    ...new Set([
      ...ranked(JOB_FACTS.map(jobTopics)).filter((t) => t !== 'bun'),
      ...SIDE_SKILLS,
    ]),
  ].map((t) => TOPIC_NAMES[t]),
  'T3 Code',
  // The AI coding tools the commit history names as co-authors.
  ...platformFacts.aiCoAuthorTrailers.byTool.map((t) => t.tool),
].join(', ');

export const RESUME_PATH = '/chris-vouga-resume.pdf';

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
const BOLD = /\*\*([^*]+)\*\*/g;

const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** Escapes `text` and turns its `[text](url)` links into anchors. */
export const inlineHtml = (text: string): string =>
  escapeHtml(text.replace(BOLD, '$1')).replace(LINK, '<a href="$2">$1</a>');

/** `text` without its link or bold syntax, for plain-text surfaces. */
export const plainText = (text: string): string =>
  text.replace(BOLD, '$1').replace(LINK, '$1');

/** `text` with links written as `label (url)`, for screeners reading text. */
export const plainTextWithUrls = (text: string): string =>
  text.replace(BOLD, '$1').replace(LINK, '$1 ($2)');

export const ALL_PROJECTS_PATH = '/projects/';

export type ListedProject = {
  readonly name: string;
  readonly kind: string;
  readonly description: string;
  readonly links: readonly { readonly label: string; readonly href: string }[];
};

const listed = (fact: ProjectFact, archived: boolean): ListedProject => ({
  name: fact.title,
  kind: `${fact.setting === 'work' ? 'Work' : 'Side project'}${archived ? ', archived' : ''}`,
  description: fact.description,
  links: [
    ...(CASE_STUDY.projectId === fact.id
      ? [{ label: 'Case study', href: CASE_STUDY_PATH }]
      : []),
    ...(fact.deployment.t === 'public'
      ? [{ label: 'Live', href: fact.deployment.url }]
      : []),
    ...(fact.code.t === 'public'
      ? [{ label: 'Code', href: fact.code.url }]
      : []),
  ],
});

/** Every project in the knowledge base, for the unlisted `/projects/` page. */
export const ALL_PROJECTS: readonly ListedProject[] = [
  // The homelab is how the work gets done, not a project.
  ...PROJECT_FACTS.filter((fact) => fact.id !== 'homelab').map((fact) =>
    listed(fact, false)
  ),
  ...ARCHIVE_PROJECT_FACTS.map((fact) => listed(fact, true)),
];
