import { Locator, Page, expect } from '@playwright/test';

/** Console errors, uncaught exceptions and CSP violations seen while a test
 *  runs. Every walkthrough ends by asserting this is empty: a page that
 *  "works" while the console fills with errors is not working. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  page.on('response', (r) => {
    // Same-origin requests that fail are broken links or missing files.
    const u = new URL(r.url());
    if (u.origin === new URL(page.url() || r.url()).origin && r.status() >= 400) {
      problems.push(`HTTP ${r.status()}: ${u.pathname}`);
    }
  });
  page.on('requestfailed', (r) => {
    const failure = r.failure()?.errorText ?? '';
    // A navigation away aborts in-flight lazy images; that is not a fault.
    if (!/ABORTED|cancelled|NS_BINDING_ABORTED/i.test(failure)) problems.push(`failed: ${r.url()} ${failure}`);
  });
  return problems;
}

/** Scroll the whole page in steps, so lazy pictures load and reveals fire,
 *  then return to the top. */
export async function scrollThrough(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.7));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 120));
  });
}

/** Every <img> on the page has arrived and decoded: none broken, none still
 *  waiting.
 *
 *  WebKit starts a lazy picture only while it is near the viewport, and a
 *  quick scroll past (scrollThrough) can leave it unrequested once the view
 *  has moved on; a reader who stops at it gets it. So each poll brings the
 *  first picture still missing into view, as that reader would, and only a
 *  picture that never arrives there fails. */
export async function expectAllPicturesLoaded(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const missing = Array.from(document.images).filter((img) => !img.complete || img.naturalWidth === 0);
          missing[0]?.scrollIntoView({ block: 'center' });
          return missing.map((img) => img.currentSrc || img.src);
        }),
      { timeout: 20_000, message: 'pictures that did not load' },
    )
    .toEqual([]);
}

/** Tap on a phone, click on a desktop: what a visitor there would do. */
export async function press(page: Page, isMobile: boolean, locator: Locator): Promise<void> {
  if (isMobile) await locator.tap();
  else await locator.click();
}

/** Open the nth work in the enlarged view, as a visitor would, and return the
 *  dialog once it shows. */
export async function openWork(page: Page, isMobile: boolean, n = 0): Promise<Locator> {
  await press(page, isMobile, page.locator('figure.work .frame').nth(n));
  const box = page.locator('dialog.lightbox');
  await expect(box).toBeVisible();
  return box;
}

/** How wide each picture is drawn, beside how wide its `sizes` said it would
 *  be: with a srcset in widths, a picture's naturalWidth is that promise. When
 *  the two agree, the browser fetched the file that fits. */
export async function drawnAndPromised(pictures: Locator): Promise<{ src: string; drawn: number; promised: number }[]> {
  return pictures.evaluateAll((imgs) =>
    (imgs as HTMLImageElement[]).map((img) => ({
      src: new URL(img.currentSrc).pathname,
      drawn: img.getBoundingClientRect().width,
      promised: img.naturalWidth,
    })),
  );
}
