/**
 * Draws the pictures that are not part of a page: the card shown when the site
 * is shared, and the icons. Run from the repository root:
 *
 *     bun scripts/card.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const data = (type, path) =>
  `data:${type};base64,${readFileSync(path).toString('base64')}`;
const font = data('font/woff2', 'src/assets/fonts/site-sans.woff2');
const work = ['emulates', 'geviti-app', 'gamezilla'].map((id) =>
  data('image/webp', `src/assets/work/${id}.webp`)
);
const icon = readFileSync('public/favicon.svg', 'utf8');

const card = `<style>
  @font-face { font-family: S; src: url(${font}); font-weight: 400 700; font-stretch: 100% 115%; }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #16181d; font-family: S; position: relative; }
  h1, p { margin: 0 72px; font-size: 68px; font-weight: 600; letter-spacing: -.03em; line-height: 1.18; }
  h1 { padding-top: 60px; }
  p { color: #60666f; }
  div { position: absolute; left: 50%; top: 278px; display: flex; gap: 28px; transform: translateX(-50%); }
  img { width: 640px; border-radius: 16px; }
</style><h1>Chris Vouga</h1><p>Senior full-stack engineer</p><div>${work.map((src) => `<img src="${src}">`).join('')}</div>`;

const browser = await chromium.launch();
const shoot = async (html, width, height, path) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  });
  const png = await page.screenshot({ omitBackground: true });
  if (path) writeFileSync(path, png);
  await page.close();
  return png;
};
const iconPage = (size) =>
  `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon}`;

await shoot(card, 1200, 630, 'public/og.png');
await shoot(
  iconPage(180).replace('rx="12"', 'rx="0"'),
  180,
  180,
  'public/apple-touch-icon.png'
);

// An .ico file is a small directory followed by the PNGs it lists.
const sizes = [16, 32, 48];
const pngs = [];
for (const size of sizes) pngs.push(await shoot(iconPage(size), size, size));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
pngs.forEach((png, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(sizes[i], at);
  head.writeUInt8(sizes[i], at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
writeFileSync('public/favicon.ico', Buffer.concat([head, ...pngs]));
await browser.close();
