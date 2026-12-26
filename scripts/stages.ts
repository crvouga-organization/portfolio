#!/usr/bin/env bun
/**
 * Draws the picture for each project on the homepage: the real product on a
 * tinted ground, all framed the same way. Public pages are captured live;
 * screens behind a sign-in come from `assets/`.
 *
 *     bun run stages [project id...]
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import sharp from 'sharp';

import {
  desktopChromeUserAgent,
  ensureReachableDocument,
} from './screenshot-browser';

const ROOT = path.join(import.meta.dir, '..');
const WIDTH = 1200;
const HEIGHT = 750;
const SETTLE_MS = 3500;

type Shot = {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  /** Runs in the page before the picture is taken. */
  readonly prepare?: (page: Page) => Promise<void>;
};

const dataUrl = (type: string, bytes: Buffer): string =>
  `data:image/${type};base64,${bytes.toString('base64')}`;

const file = async (name: string, width: number): Promise<string> =>
  dataUrl(
    'webp',
    await sharp(readFileSync(path.join(ROOT, name)))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 95 })
      .toBuffer()
  );

const HIDE_CHAT =
  '[class*="intercom"], [id*="intercom"], iframe { display: none !important; }';

const shoot = async (browser: Browser, shot: Shot): Promise<string> => {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 3,
    colorScheme: 'light',
    userAgent: desktopChromeUserAgent(browser.version()),
  });
  const page = await context.newPage();
  const response = await page.goto(shot.url, { waitUntil: 'load' });
  await ensureReachableDocument(page, response?.status() ?? 0);
  await page.waitForTimeout(SETTLE_MS);
  await page.addStyleTag({ content: HIDE_CHAT });
  await shot.prepare?.(page);
  const png = await page.screenshot();
  await context.close();
  return dataUrl('png', png);
};

const GEVITI_APP = 'https://app.gogeviti.com/';

/** Leaves only the sky behind the sign-in card. */
const hideSignIn = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent.includes('Apple')
    );
    let card: HTMLElement | null = button ?? null;
    while (card?.parentElement && card.parentElement.clientWidth < 700)
      card = card.parentElement;
    if (card) card.style.visibility = 'hidden';
    card?.querySelectorAll<HTMLElement>('*').forEach((child) => {
      child.style.visibility = 'hidden';
    });
  });
};

/** Closes the seasonal offer, so the picture does not date. */
const closeOffer = async (page: Page): Promise<void> => {
  await page
    .getByRole('button', { name: /close|dismiss/i })
    .first()
    .click({ timeout: 3000 })
    .catch(() => undefined);
  await page.waitForTimeout(600);
};

const window_ = (src: string, css: string): string =>
  `<img class="window" style="${css}" src="${src}">`;
const phone = (src: string, css: string): string =>
  `<div class="phone" style="${css}"><img src="${src}"></div>`;

/** One lightness and strength for every ground; only the hue differs. */
const ground = (hue: number): string => `oklch(0.9 0.035 ${String(hue)})`;

type Stage = (browser: Browser) => Promise<{ ground: string; body: string }>;

const STAGES: Readonly<Record<string, Stage>> = {
  'geviti-app': async (browser) => {
    const [sky, site, app] = await Promise.all([
      shoot(browser, {
        url: GEVITI_APP,
        width: WIDTH,
        height: HEIGHT,
        prepare: hideSignIn,
      }),
      shoot(browser, {
        url: 'https://www.gogeviti.com/',
        width: 1440,
        height: 980,
        prepare: closeOffer,
      }),
      shoot(browser, { url: GEVITI_APP, width: 390, height: 844 }),
    ]);
    return {
      ground: `url(${sky}) center / cover`,
      body:
        window_(site, 'left:56px;top:76px;width:900px') +
        phone(app, 'right:56px;top:142px;width:250px'),
    };
  },
  emulates: async (browser) => ({
    ground: ground(262),
    body: window_(
      await shoot(browser, {
        url: 'https://emulates.dev/',
        width: 1000,
        height: 720,
      }),
      'left:110px;top:76px;width:980px'
    ),
  }),
  gamezilla: async () => {
    const [one, two] = await Promise.all(
      ['gamezilla-1', 'gamezilla-2'].map((name) =>
        file(`assets/captures/${name}.webp`, 748)
      )
    );
    return {
      ground: ground(70),
      body:
        phone(one ?? '', 'left:262px;top:70px;width:318px') +
        phone(two ?? '', 'right:262px;top:130px;width:318px'),
    };
  },
  triangulator: async () => ({
    ground: ground(130),
    body: window_(
      await file('assets/captures/triangulator.webp', 2200),
      'left:80px;top:76px;width:1040px'
    ),
  }),
  'study-hall': async () => ({
    ground: ground(25),
    body: window_(
      await file('assets/captures/study-hall.webp', 2200),
      'left:110px;top:92px;width:980px'
    ),
  }),
  orchard: async () => ({
    ground: ground(95),
    body: window_(
      await file('assets/captures/orchard.webp', 1432),
      'left:160px;top:76px;width:880px'
    ),
  }),
};

const CSS = `
  body { margin: 0; width: ${String(WIDTH)}px; height: ${String(HEIGHT)}px; overflow: hidden; position: relative; }
  .window, .phone { position: absolute; }
  .window { border-radius: 12px; box-shadow: 0 0 0 1px rgb(20 24 32 / .08), 0 2px 6px rgb(20 24 32 / .08), 0 28px 60px rgb(20 24 32 / .2); }
  .phone { box-sizing: border-box; padding: 8px; border-radius: 44px; background: #101114; box-shadow: 0 0 0 1px rgb(255 255 255 / .14) inset, 0 30px 60px rgb(20 24 32 / .36); }
  .phone img { display: block; width: 100%; border-radius: 36px; }
`;

const wanted = process.argv.slice(2);
const browser = await chromium.launch();
await Promise.all(
  Object.entries(STAGES)
    .filter(([id]) => wanted.length === 0 || wanted.includes(id))
    .map(async ([id, stage]) => {
      const { ground: background, body } = await stage(browser);
      const page = await browser.newPage({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 2,
      });
      await page.setContent(
        `<style>${CSS} body { background: ${background}; }</style>${body}`
      );
      await page.evaluate(() =>
        Promise.all(Array.from(document.images).map((image) => image.decode()))
      );
      await sharp(await page.screenshot())
        .webp({ quality: 90 })
        .toFile(path.join(ROOT, 'src/assets/work', `${id}.webp`));
      await page.close();
      process.stdout.write(`✓ ${id}\n`);
    })
);
await browser.close();
