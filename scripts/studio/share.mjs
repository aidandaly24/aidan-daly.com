// Use the real homepage paths and wordmark for the social card.
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../public/', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/' || pathname === '/style.css' || pathname.startsWith('/assets/portrait-v8/')) {
      return route.fulfill({ path: join(root, pathname === '/' ? 'index.html' : pathname) });
    }
    return route.abort();
  });
  await page.goto('https://studio.invalid/');
  await page.addStyleTag({
    content: `
    body { display:block; padding:0 42px }
    header { position:absolute; inset:0 0 auto; padding-top:30px; justify-content:center }
    .identity { font-size:27px; gap:12px }
    .location, footer { display:none }
    main { height:100vh }
    h1 { top:51.5%; height:288px }
    .coming { width:calc(52.75% - 60px) }
    .soon { width:calc(47.25% - 60px) }
    .stage { top:51%; height:530px }
  `,
  });
  const png = await page.screenshot();
  await sharp(png)
    .resize(1200, 630)
    .jpeg({ quality: 94, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toFile(join(root, 'assets/aidan-daly-studio-v8.jpg'));
} finally {
  await browser.close();
}
