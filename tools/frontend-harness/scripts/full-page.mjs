// Let a React Native Web page grow to its content height before a full-page screenshot.
//
// A React Native Web ScrollView is an inner scroll box. The html and body elements keep the viewport height, so a
// Playwright `fullPage` screenshot shows only the first screen. This helper makes the html element taller by the
// hidden content height. The body, the app root, and the flex chain to the scroll box use percentage or flex
// heights, so they grow with it, and the scroll box then shows all of its content. The viewport does not change,
// so `vh` units and breakpoints keep their real values. The helper does not stitch screenshots.
//
// Sticky and fixed bars: a sticky element goes back to its place in the page flow, so the phone tab bar is at the
// end of the shot and a sticky header is at the top. A fixed bar at the bottom of the viewport moves to the bottom
// of the page. Other fixed elements, such as a toast at the top, stay where they are.

/** Scroll boxes this tall or taller (as a fraction of the viewport height) are page scroll boxes, not menus. */
const PAGE_BOX = 0.5;

/** The most content height that one page scroll box hides, in CSS pixels. */
function hiddenHeight(pageBox) {
  let most = 0;
  for (const el of document.querySelectorAll('*')) {
    if (el.clientHeight < innerHeight * pageBox) continue;
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
    most = Math.max(most, el.scrollHeight - el.clientHeight);
  }
  return most;
}

/**
 * Put sticky elements back in the page flow. In a grown page, a sticky bar sticks to the first screen: the bottom
 * tab bar then covers content in the middle of the shot. In the flow, a top bar is at the top of the page and a
 * bottom bar is at the end, where a person sees them after a scroll. The offsets go to auto, because a relative
 * element moves by its offsets. Mark each fixed bar at the bottom of the viewport, for `moveFixedBars`.
 */
function unstick(pageBox) {
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.position === 'sticky') {
      el.style.setProperty('position', 'relative', 'important');
      for (const side of ['top', 'bottom', 'left', 'right']) el.style.setProperty(side, 'auto', 'important');
    } else if (cs.position === 'fixed') {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom >= innerHeight - 1 && r.top >= innerHeight * pageBox) el.dataset.fullPageBar = '';
    }
  }
}

/** Move each marked fixed bar from the bottom of the first screen to the bottom of the grown page. */
function moveFixedBars() {
  const drop = document.documentElement.scrollHeight - innerHeight;
  for (const el of document.querySelectorAll('[data-full-page-bar]')) el.style.setProperty('translate', `0 ${drop}px`, 'important');
}

/**
 * Grow the page until no page scroll box hides content. Returns the new page height in CSS pixels. Call it after
 * the page has settled, just before `page.screenshot({ fullPage: true })`. Load the page again to undo it.
 */
export async function growToContent(page, { rounds = 4 } = {}) {
  await page.evaluate(unstick, PAGE_BOX);
  for (let round = 0; round < rounds; round += 1) {
    const hidden = await page.evaluate(hiddenHeight, PAGE_BOX);
    if (hidden <= 1) break;
    await page.evaluate((extra) => {
      const html = document.documentElement;
      const now = html.getBoundingClientRect().height;
      html.style.setProperty('height', `${Math.ceil(now + extra)}px`, 'important');
    }, hidden);
    // A taller layout can load more images or move content: wait for the network and one layout pass.
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  await page.evaluate(moveFixedBars);
  // The taller page can bring a section into view, and the kit reveal then fades it in. Shoot the settled frame.
  await settleMotion(page);
  return page.evaluate(() => document.documentElement.scrollHeight);
}

/**
 * Wait two frames for the kit's IntersectionObserver, then for every finite animation (a reveal, a page
 * transition, a color fade) to end. Endless hero effects are skipped. Call it before a screenshot or an axe run.
 */
export async function settleMotion(page) {
  await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const finite = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => {})));
  });
}
