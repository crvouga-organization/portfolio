#!/usr/bin/env bun
/**
 * Retakes the screenshot of every public site the portfolio shows, into
 * `assets/<name>-screenshot.png`, for the archive.
 * `bun run stages` draws the homepage pictures. Sites behind a sign-in keep their hand-made captures.
 *
 *     bun run screenshots [name...]
 */
import path from 'node:path';
import { chromium, type Browser } from 'playwright';

import { JOBS as JOB_FACTS } from '../src/knowledge/jobs';
import { PROJECT_MEDIA } from '../src/knowledge/media';
import { PROJECT_FACTS } from '../src/knowledge/projects';
import { ARCHIVE_PROJECT_FACTS } from '../src/knowledge/projects-archive';
import {
  ensureReachableDocument,
  openScreenshotContext,
} from './screenshot-browser';

const ROOT = path.join(import.meta.dir, '..');
const VIEWPORT = { width: 1920, height: 1080 } as const;
const TIMEOUT_MS = 45_000;
const SETTLE_MS = 2_000;
const ATTEMPTS = 2;
const CONCURRENCY = 4;

type Job = { readonly name: string; readonly url: string };

/** `/foo-screenshot.optimized.webp` names the capture `foo`. */
const SCREENSHOT = /\/([^/]+)-screenshot\.optimized\.webp$/;

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const projectJobs: readonly Job[] = [
  ...PROJECT_FACTS,
  ...ARCHIVE_PROJECT_FACTS,
].flatMap((fact) => {
  if (fact.deployment.t !== 'public') return [];
  const declared = PROJECT_MEDIA[fact.id]?.imageSrc
    .map((src) => SCREENSHOT.exec(src)?.[1])
    .find((name) => name !== undefined);
  return [{ name: declared ?? slug(fact.title), url: fact.deployment.url }];
});

const employerJobs: readonly Job[] = JOB_FACTS.flatMap((job) =>
  job.employerUrl === undefined
    ? []
    : [{ name: slug(job.employer), url: job.employerUrl }]
);

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const capture = async (browser: Browser, job: Job): Promise<void> => {
  const context = await openScreenshotContext(browser, VIEWPORT);
  try {
    const page = await context.newPage();
    const response = await page.goto(job.url, {
      waitUntil: 'load',
      timeout: TIMEOUT_MS,
    });
    if (response === null) throw new Error('No response');
    await ensureReachableDocument(page, response.status());
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({
      path: path.join(ROOT, 'assets', `${job.name}-screenshot.png`),
    });
  } finally {
    await context.close();
  }
};

const attempt = async (browser: Browser, job: Job): Promise<string | null> => {
  let error = '';
  for (let n = 0; n < ATTEMPTS; n++) {
    try {
      await capture(browser, job);
      return null;
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
  }
  return error.split('\n')[0] ?? error;
};

const wanted = new Set(process.argv.slice(2));
const jobs = [...employerJobs, ...projectJobs].filter(
  (job) => wanted.size === 0 || wanted.has(job.name)
);

const browser = await chromium.launch();
const failed: string[] = [];
const queue = [...jobs];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const error = await attempt(browser, job);
      say(error === null ? `✓ ${job.name}` : `✗ ${job.name}: ${error}`);
      if (error !== null) failed.push(job.name);
    }
  })
);
await browser.close();

if (failed.length > 0) {
  console.error(`${String(failed.length)} of ${String(jobs.length)} failed.`);
  process.exit(1);
}
