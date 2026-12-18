import assert from 'node:assert/strict';
import { launchBrowser } from './browser.mjs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4188/').href;
const browser = await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for (const [label, motion] of [['desktop','no-preference'],['phone','reduce']]) {
    const phone = label === 'phone';
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1152,height:720},hasTouch:phone,isMobile:phone,deviceScaleFactor:.6,reducedMotion:motion});
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.getByRole('link', {name:'Guided highlights'}).click();
    await page.waitForURL('**/ocean.html#highlights');
    await page.getByRole('dialog', {name:'Take the short dive'}).waitFor({timeout:90000});
    assert.equal(await page.evaluate(() => window.oceanTour.status), 'off', 'requires opt-in confirmation');
    const estimate = await page.evaluate(() => window.oceanTour.plan({mode:'highlights'}));
    assert.equal(estimate.stops, 1);
    assert.ok(estimate.seconds > 55 && estimate.seconds < 95, `unexpected planning estimate ${estimate.seconds}`);
    await page.getByRole('button', {name:'Start dive'}).click();
    const tick = seconds => page.evaluate(time => window.oceanControls.step(time), seconds);
    await tick(9);
    await page.waitForFunction(() => window.oceanTour.status === 'intro', null, {timeout:90000});
    await tick(5);
    await page.locator('.tour-card [data-tour="next"]').click();
    let reached = false, sawBarracuda = false, travelSeconds = 0, routeIssue = false;
    for (; travelSeconds < 108; travelSeconds += 2) {
      await tick(2);
      const state = await page.evaluate(() => window.oceanDiagnostics.tour);
      sawBarracuda ||= state.sight === 'barracuda';
      routeIssue ||= state.routeIssue;
      if (state.status === 'done') { reached = true; break; }
    }
    assert.ok(reached && !routeIssue, `route did not arrive cleanly: ${JSON.stringify(await page.evaluate(() => window.oceanDiagnostics.tour))}`);
    if (!phone) assert.ok(sawBarracuda, 'normal motion shows the only scripted encounter');
    if (phone) assert.ok(travelSeconds <= 4, 'reduced motion moves directly to the wreck');
    await page.getByRole('link', {name:'Read the Rae case'}).click();
    await page.waitForURL('**/projects/rae/index.html#case-evidence');
    await page.locator('#case-evidence').waitFor({state:'visible', timeout:15000});
    assert.deepEqual(errors,[]);
    console.log(`PASS ${label}: explicit start, ${Math.round(estimate.seconds)}s planned, ${travelSeconds}s simulated, Rae outcome link`);
    await page.close();
  }
} finally { await browser.close(); }
