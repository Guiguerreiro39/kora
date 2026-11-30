// Renders design/mockups/src/*.html to PNGs at desktop 1440x900 and mobile 390x844.
// Usage: NODE_PATH=<dir with playwright> node design/mockups/scripts/screenshot.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const src = path.join(__dirname, '..', 'src');
const out = path.join(__dirname, '..');
const sizes = { desktop: { width: 1440, height: 900, scale: 1 }, mobile: { width: 390, height: 844, scale: 2 } };
(async () => {
  const browser = await chromium.launch();
  const pages = fs.readdirSync(src).filter((f) => f.endsWith('.html'));
  for (const file of pages) {
    for (const [name, s] of Object.entries(sizes)) {
      const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await page.goto('file://' + path.join(src, file));
      await page.evaluate(() => document.fonts.ready);
      const base = file.replace('.html', '');
      const overlay = await page.$('.overlay');
      if (!overlay) {
        // Grow the viewport to the full document so fixed bars (bottom nav, toast) sit at the real bottom.
        const h = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: s.width, height: Math.max(h, s.height) });
      }
      await page.screenshot({ path: path.join(out, `${base}-${name}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
})();
