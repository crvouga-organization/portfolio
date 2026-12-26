/**
 * The one-page résumé PDF, rendered with Chromium from `content.ts` at build
 * time, so it always matches the site. The build fails if it spills onto a
 * second page.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';

import {
  EDUCATION,
  INTRO,
  JOBS,
  PERSON,
  PROJECTS,
  SKILLS,
  inlineHtml,
} from './content';

const host = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** The site's typeface, inlined because the page has no origin to load from. */
const font = (): string =>
  readFileSync(
    join(process.cwd(), 'src/assets/fonts/site-sans.woff2')
  ).toString('base64');

type Entry = {
  readonly name: string;
  readonly url?: string;
  readonly text: string;
};

/** Side projects only: the paid products are already under Experience. */
const SIDE_PROJECTS: readonly Entry[] = [
  ...PROJECTS.filter((p) => !p.work).map((p) => ({
    name: p.name,
    ...(p.live === undefined ? {} : { url: p.live }),
    text: p.resume ?? p.text.join(' '),
  })),
];

const link = (url: string): string => `<a href="${url}">${host(url)}</a>`;

export const resumeHtml = (): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${PERSON.name}, résumé</title>
<style>
  @font-face { font-family: 'Site Sans'; src: url(data:font/woff2;base64,${font()}) format('woff2'); font-weight: 400 700; font-stretch: 100% 115%; }
  @page { size: Letter; margin: 0.46in 0.62in; }
  body { margin: 0; font: 400 9.8pt/1.42 'Site Sans', Arial, sans-serif; font-variant-ligatures: none; color: #16181d; }
  h1, h2, h3, p, ul { margin: 0; }
  h1 { font-size: 21pt; font-weight: 600;  letter-spacing: -.02em; line-height: 1; }
  h2 { font-size: 12.5pt; font-weight: 600;  letter-spacing: -.02em; margin: 10pt 0 4pt; padding-top: 6pt; border-top: .75pt solid #c9cdd3; line-height: 1.1; }
  h3 { font-size: 10pt; font-weight: 600; line-height: 1.35; }
  ul { padding-left: 11pt; margin-top: 2pt; }
  li + li { margin-top: 1.5pt; }
  a { color: inherit; text-decoration: none; }
  .title { margin-top: 5pt; font-size: 11pt; font-weight: 600; }
  .contact { margin-top: 3pt; }
  .contact span + span { margin-left: 11pt; }
  .intro { margin-top: 7pt; }
  .row { display: flex; justify-content: space-between; gap: 12pt; }
  .entry + .entry { margin-top: 6.5pt; }
  .soft { color: #5a606a; }
</style></head><body>
<h1>${PERSON.name}</h1>
<p class="title">${PERSON.title}, ${String(PERSON.years)} years</p>
<p class="contact"><span><a href="mailto:${PERSON.email}">${PERSON.email}</a></span> ${[PERSON.site, PERSON.github, PERSON.linkedin].map((url) => `<span>${link(url)}</span>`).join(' ')}</p>
<p class="contact soft">${PERSON.location}</p>
<p class="intro">${INTRO.resume}</p>
<h2>Experience</h2>
${JOBS.map(
  (job) => `<div class="entry">
  <div class="row"><h3>${job.title}, ${job.employer}</h3><span class="soft">${job.dates}</span></div>
  ${job.stack ? `<p class="soft">${job.stack}</p>` : ''}
  <ul>${job.bullets.map((b) => `<li>${inlineHtml(b)}</li>`).join('')}</ul>
</div>`
).join('')}
<h2>Projects</h2>
${SIDE_PROJECTS.map(
  (p) =>
    `<div class="entry"><div class="row"><h3>${p.name}</h3>${p.url === undefined ? '' : `<span class="soft">${link(p.url)}</span>`}</div><p>${inlineHtml(p.text)}</p></div>`
).join('')}
<h2>Skills</h2>
<p>${SKILLS}</p>
<h2>Education</h2>
<p>${EDUCATION}</p>
</body></html>`;

export const renderResumePdf = async (): Promise<Uint8Array> => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(resumeHtml(), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: 'Letter', preferCSSPageSize: true });
    const doc = await PDFDocument.load(pdf);
    if (doc.getPageCount() !== 1) {
      throw new Error(
        `Résumé is ${String(doc.getPageCount())} pages; shorten src/content.ts.`
      );
    }
    doc.setTitle(`${PERSON.name}, résumé`);
    doc.setAuthor(PERSON.name);
    return await doc.save();
  } finally {
    await browser.close();
  }
};
