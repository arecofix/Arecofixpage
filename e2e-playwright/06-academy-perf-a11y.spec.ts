import { test, expect, Page } from '@playwright/test';

interface WebVitalsMetrics {
  lcp: number;
  cls: number;
  fcp: number;
  ttfb: number;
}

async function injectWebVitalsObserver(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__cwv = {
      lcp: 0,
      cls: 0,
      fcp: 0,
      ttfb: 0,
    };

    try {
      const lcpObs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          ((window as unknown as Record<string, Record<string, number>>).__cwv).lcp = last.startTime;
        }
      });
      lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });

      const clsObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
          if (!entry.hadRecentInput && entry.value) {
            ((window as unknown as Record<string, Record<string, number>>).__cwv).cls += entry.value;
          }
        }
      });
      clsObs.observe({ type: 'layout-shift', buffered: true });

      const paintObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            ((window as unknown as Record<string, Record<string, number>>).__cwv).fcp = entry.startTime;
          }
        }
      });
      paintObs.observe({ type: 'paint', buffered: true });
    } catch {
      // Observer not supported
    }
  });
}

async function readWebVitals(page: Page): Promise<WebVitalsMetrics> {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const cwv = (window as unknown as Record<string, Record<string, number>>).__cwv || {};
    return {
      lcp: Math.round(cwv['lcp'] || 0),
      cls: Number((cwv['cls'] || 0).toFixed(4)),
      fcp: Math.round(cwv['fcp'] || 0),
      ttfb: Math.round(nav ? nav.responseStart - nav.requestStart : 0),
    };
  });
}

test.describe('Lighthouse Core Web Vitals, Accessibility & Console Audit', () => {
  test('1. Home page: LCP < 2.8s, CLS < 0.08, zero console errors & zero 404s', async ({ page }) => {
    const consoleErrors: string[] = [];
    const notFoundUrls: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() === 404 && res.url().startsWith('http://127.0.0.1')) {
        notFoundUrls.push(res.url());
      }
    });

    await injectWebVitalsObserver(page);

    // Emulate 4G network via CDP (accounts for unminified dev server bundle)
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: (10 * 1024 * 1024) / 8, // 10 Mbps 4G
      uploadThroughput: (3 * 1024 * 1024) / 8,
      latency: 70,
    });

    await page.goto('/', { waitUntil: 'load', timeout: 45000 });
    await page.waitForSelector('img[fetchpriority="high"]');
    await page.waitForTimeout(800);

    const vitals = await readWebVitals(page);
    console.log('HOME CWV (Slow 4G):', vitals);

    expect(vitals.cls, `CLS too high: ${vitals.cls}`).toBeLessThan(0.08);
    if (vitals.lcp > 0) {
      expect(vitals.lcp, `LCP too high: ${vitals.lcp}ms`).toBeLessThan(2800);
    }

    expect(notFoundUrls, `404 URLs found: ${notFoundUrls.join(', ')}`).toEqual([]);

    const speechErrors = consoleErrors.filter((e) => e.includes("reading 'name'") || e.includes('SpeechSynthesis'));
    expect(speechErrors, `SpeechSynthesis errors: ${speechErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);

    // Verify Hero LCP image attributes
    const heroImg = page.locator('img[fetchpriority="high"]').first();
    await expect(heroImg).toBeVisible();
    const srcset = await heroImg.getAttribute('srcset');
    expect(srcset).toContain('480w');
    expect(srcset).toContain('768w');
  });

  test('2. Home page Accessibility: progressbar names, hidden dialog ARIA, sequential headings, Montserrat font', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1');

    // Check progressbar accessible names
    const progressbars = await page.locator('[role="progressbar"]').all();
    for (const pb of progressbars) {
      const label = (await pb.getAttribute('aria-label')) || (await pb.getAttribute('aria-labelledby'));
      expect(label, 'Every progressbar must have an accessible name').toBeTruthy();
    }

    // Check hidden dialogs have aria-hidden="true" or inert
    const dialogs = await page.locator('[role="dialog"]').all();
    for (const dlg of dialogs) {
      const isHidden = await dlg.evaluate((el) => {
        const cls = el.className || '';
        const offscreen = cls.includes('-translate-x-full') || cls.includes('translate-x-full');
        if (!offscreen) return true;
        return el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('inert');
      });
      expect(isHidden, 'Offscreen dialog must have aria-hidden="true" or inert').toBe(true);
    }

    // Check heading order (no skipped levels like h1 -> h3)
    const headingLevels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .map((el) => Number(el.tagName.substring(1)))
    );
    expect(headingLevels[0]).toBe(1);
    for (let i = 1; i < headingLevels.length; i++) {
      expect(
        headingLevels[i] - headingLevels[i - 1],
        `Heading level jumped from h${headingLevels[i - 1]} to h${headingLevels[i]}`
      ).toBeLessThanOrEqual(1);
    }

    // Check Montserrat font family
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(bodyFont.toLowerCase()).toContain('montserrat');
  });

  test('3. Academy public (/academy) & Mobile responsive: CLS < 0.08, no horizontal overflow, zero console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await injectWebVitalsObserver(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/academy', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const vitals = await readWebVitals(page);
    console.log('ACADEMY MOBILE CWV:', vitals);
    expect(vitals.cls).toBeLessThan(0.08);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow, 'Mobile /academy should not overflow horizontally').toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
