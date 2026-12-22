/**
 * Qualities that are easy to lose without noticing: the page works without
 * JavaScript, honours reduced motion, does not jump while loading, stays
 * light on a phone, and the demo sash never gets in the way.
 */
import { test, expect } from '@playwright/test';
import { watchProblems, scrollThrough, expectAllPicturesLoaded, openWork, drawnAndPromised } from './helpers';

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the whole page is still there and every work opens as a picture', async ({ page, request }) => {
    // No page.evaluate here: with scripting off it has nothing to run in.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Nothing is left hidden waiting for a script that never runs.
    for (const el of await page.locator('.reveal').all()) {
      await el.scrollIntoViewIfNeeded();
      await expect(el).toBeVisible();
    }
    for (const img of await page.locator('figure.work img, .portrait img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect(img).toBeVisible();
      const src = (await img.getAttribute('src'))!;
      expect((await request.get(src)).status(), src).toBe(200);
    }
    // Each work links straight to its largest JPEG.
    const links = await page.locator('figure.work a.frame').evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      expect(href).toMatch(/^\/img\/.+\.jpg$/);
      expect((await request.get(href)).status(), href).toBe(200);
    }
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('everything is visible at once, with no slow fades', async ({ page }) => {
    await page.goto('/');
    await page.locator('#about').scrollIntoViewIfNeeded();
    const hidden = await page.locator('.reveal').evaluateAll((els) =>
      els.filter((e) => Number(getComputedStyle(e).opacity) < 1).length,
    );
    expect(hidden).toBe(0);
  });
});

test('nothing jumps while the page loads (layout shift)', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  await scrollThrough(page);
  await expectAllPicturesLoaded(page);
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  // Google's "good" threshold is 0.1; reserved picture sizes keep this near 0.
  expect(cls).toBeLessThan(0.02);
});

test('every work holds its place before its picture arrives', async ({ page }) => {
  // Hold back every picture, as a slow network would. Each work must already
  // take the box its picture will fill: in Firefox and Safari an unsized lazy
  // picture took none, the page grew as they arrived, and a section link
  // stopped short of its section.
  await page.route('**/img/**', () => {});
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const boxes = await page.locator('figure.work .frame img').evaluateAll((imgs) =>
    imgs.map((img) => {
      const r = img.getBoundingClientRect();
      return { w: r.width, h: r.height, aspect: Number(img.getAttribute('width')) / Number(img.getAttribute('height')) };
    }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  for (const b of boxes) {
    expect(b.h, 'a picture with no height before it loads').toBeGreaterThan(100);
    expect(b.w / b.h).toBeCloseTo(b.aspect, 1);
  }
});

test('a phone fetches little, text and pictures together', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone projects only');
  await page.goto('/', { waitUntil: 'load' });
  await scrollThrough(page);
  await expectAllPicturesLoaded(page);
  const entries = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .concat(performance.getEntriesByType('navigation'))
      .map((e) => ({ url: e.name.replace(location.origin, ''), bytes: (e as PerformanceResourceTiming).encodedBodySize })),
  );
  // The page, stylesheet and script, compressed: about 10 KB today.
  const text = entries.filter((e) => !e.url.startsWith('/img/') && !/\.(svg|ico|png)$/.test(e.url));
  expect(text.reduce((n, e) => n + e.bytes, 0)).toBeLessThan(40_000);

  // On average per picture, so adding works does not use the budget up: about
  // 110 KB today.
  const pictures = entries.filter((e) => e.url.startsWith('/img/'));
  expect(pictures.reduce((n, e) => n + e.bytes, 0) / pictures.length).toBeLessThan(150_000);
});

test('every picture is drawn as wide as its `sizes` says, so the file that fits is fetched', async ({ page, isMobile }) => {
  // The page's `sizes` (src/views/page.ts) and the enlarged view's (site.js)
  // repeat the layout in site.css; nothing else notices when they drift apart.
  const screens = isMobile ? [page.viewportSize()!, { width: 750, height: 342 }] : [500, 650, 740, 1000, 1280, 1920].map((width) => ({ width, height: 900 }));
  for (const screen of screens) {
    await page.setViewportSize(screen);
    await page.goto('/');
    await scrollThrough(page);
    await expectAllPicturesLoaded(page);
    const seen = await drawnAndPromised(page.locator('figure.work img, .portrait img'));
    const box = await openWork(page, isMobile);
    await expect(box.locator('.stage img')).not.toHaveClass(/pending/);
    seen.push(...(await drawnAndPromised(box.locator('.stage img'))));
    expect(seen.length).toBeGreaterThan(2);
    for (const { src, drawn, promised } of seen) {
      expect(Math.abs(drawn - promised), `${src} at ${screen.width}px: drawn ${drawn}, sizes ${promised}`).toBeLessThanOrEqual(3);
    }
  }
});

test('on paper everything shows, dark on white, without the bar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('.works')).toBeVisible();
  // As someone who prints right after opening the page, nothing scrolled yet.
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const faded = () =>
    page
      .locator('.reveal, .intro h1, .intro .tagline')
      .evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== '1').map((e) => e.className || e.tagName));
  await expect.poll(faded).toEqual([]);
  for (const screenOnly of ['.bar', 'dialog.lightbox']) await expect(page.locator(screenOnly)).toBeHidden();
  expect(await page.locator('body').evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color])).toEqual([
    'rgb(255, 255, 255)',
    'rgb(43, 40, 37)',
  ]);
});

test('no console errors or CSP violations through a full visit', async ({ page, isMobile }) => {
  const problems = watchProblems(page);
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto('/');
  await scrollThrough(page);
  const box = await openWork(page, isMobile);
  await box.locator('.lb-next').click();
  await page.keyboard.press('Escape');
  expect(problems).toEqual([]);
});

test.describe('the demo sash', () => {
  test('never covers a section link', async ({ page }) => {
    await page.goto('/');
    const sash = page.locator('body > .sash span');
    test.skip((await sash.count()) === 0, 'content is not placeholder data: no sash');
    await expect(sash).toBeVisible();
    // The links stay tappable: the element at each link's centre is the link.
    for (const link of await page.locator('.bar nav a').all()) {
      const b = (await link.boundingBox())!;
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [b.x + b.width / 2, b.y + b.height / 2]);
      expect(hit).toBe(await link.textContent());
    }
    // And the rotated band starts clear of the last link.
    const about = (await page.locator('.bar nav a').last().boundingBox())!;
    const box = (await page.locator('body > .sash').boundingBox())!;
    expect(about.x + about.width).toBeLessThanOrEqual(box.x + box.width * 0.25 + 1);
  });

  test('shows in the enlarged view too, clear of Close', async ({ page, isMobile }) => {
    await page.goto('/');
    test.skip((await page.locator('.sash').count()) === 0, 'content is not placeholder data: no sash');
    const dialog = await openWork(page, isMobile);
    await expect(dialog.locator('.sash span')).toBeVisible();
    // Close and the sash's corner do not overlap.
    const close = (await dialog.locator('.lb-close').boundingBox())!;
    const box = (await dialog.locator('.sash').boundingBox())!;
    const apart =
      close.x + close.width <= box.x || box.x + box.width <= close.x || close.y + close.height <= box.y || box.y + box.height <= close.y;
    expect(apart).toBe(true);
    await dialog.locator('.lb-close').click();
    await expect(dialog).toBeHidden();
  });
});
