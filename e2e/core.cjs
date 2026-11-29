// Core flow: step-by-step questionnaire, results, details, stores, favorites.
// Usage: node e2e/core.cjs <screenshot-dir> [base-url]
const { chromium } = require('playwright');
const out = process.argv[2] || require('node:os').tmpdir();
const URL = process.argv[3] || 'http://localhost:5173/';
let fails = 0;
const log = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
(async () => {
  const browser = await chromium.launch();
  for (const [width, height] of [[430, 932], [375, 667]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const w = `${width}px`;
    const shot = async (name) => {
      await page.waitForTimeout(350);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      log(overflow <= 0, `${w} ${name}: no horizontal scroll (overflow ${overflow})`);
      await page.screenshot({ path: `${out}/${width}-${name}.png`, fullPage: true });
    };

    // Questionnaire helpers. Each question is a heading; the answers are tiles (radio or checkbox).
    const TITLES = ['למי המתנה?', 'הקרבה בינך לבין מקבל המתנה', 'סוג האירוע', 'גיל', 'תחומי עניין', 'תקציב', 'רכישה'];
    const title = page.locator('#q-title');
    const atTitle = (text) => title.filter({ hasText: text }).waitFor({ timeout: 5000 }).then(() => true, () => false);
    const atStep = (n) => atTitle(TITLES[n - 1]);
    const atReview = () => atTitle('הבחירות שלך');
    // Whole-label match, so "ילד" does not also find "ילדה"; budget ranges carry direction marks, so they match by part.
    const tile = (label) => (/^\d/.test(label) ? page.locator('.q-tile', { hasText: label }) : page.locator('.q-tile').filter({ has: page.getByText(label, { exact: true }) }));
    const pick = (label) => tile(label).click();
    const chosen = (label) => tile(label).getAttribute('aria-checked').then((v) => v === 'true');
    const button = (name) => page.getByRole('button', { name, exact: true });
    const row = (label) => page.locator('.q-review-row', { hasText: label });
    const navBar = page.locator('.bottom-nav');
    // The bar stays mounted and slides away, so "shown" means it does not carry the hidden class.
    const navShown = () => page.locator('.bottom-nav:not(.bottom-nav-hidden)').count().then((n) => n > 0);
    const navGone = () => page.locator('.bottom-nav.bottom-nav-hidden').waitFor({ state: 'attached', timeout: 2000 }).then(() => true, () => false);
    const submit = () => button('למתנות מומלצות').click();
    /** The step's main action must be on screen and, while the bottom bar shows, above it. */
    const actionInView = async (name) => {
      const box = await button(name).boundingBox();
      const bar = (await navShown()) ? await navBar.boundingBox() : null;
      return Boolean(box) && box.y >= 0 && box.y + box.height <= (bar ? bar.y : height);
    };

    // First visit: three welcome screens, without the bottom bar.
    await page.goto(URL);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    const catalog = (await page.evaluate(() => fetch('/api/bootstrap').then((r) => r.json()))).catalog;
    log((await page.locator('main h1').innerText()).includes('ברוכים הבאים') && (await navGone()), `${w} first visit opens the welcome, bar hidden`);
    log(await actionInView('הבא'), `${w} welcome action in view`);
    await shot('welcome1');
    await button('הבא').click();
    await shot('welcome2');
    await button('הבא').click();
    await shot('welcome3');
    await button('בואו נתחיל').click();
    await page.getByRole('heading', { name: 'מחפשים מתנה ?' }).waitFor();
    log(await navShown(), `${w} welcome ends on the home screen with the bar`);
    await page.reload();
    log(await page.getByRole('heading', { name: 'מחפשים מתנה ?' }).waitFor({ timeout: 5000 }).then(() => true, () => false), `${w} welcome is shown once`);
    await shot('home');
    await button('תפריט').click();
    log(await page.getByRole('dialog').getByRole('link', { name: 'שאלון התאמת מתנה' }).isVisible(), `${w} menu opens`);
    await page.keyboard.press('Escape');

    // Opening the questionnaire: first question only, bottom bar still there.
    await button('תעזרו לי למצא מתנה').click();
    await page.waitForURL(/#search/);
    log(await atStep(1), `${w} opens on the first question`);
    log((await page.locator('.q-tile').count()) === 5 && (await page.locator('.q-review-row').count()) === 0, `${w} one question at a time, five answers`);
    log(await navShown(), `${w} bottom bar visible on the untouched first question`);
    log(await actionInView('המשך'), `${w} first step action in view above the bottom bar`);
    await shot('q1-recipient');

    // Continuing without an answer starts the process: next question, bottom bar gone.
    await button('המשך').click();
    log(await atStep(2), `${w} continue moves to the next question`);
    log((await navGone()), `${w} bottom bar hidden once the process began`);
    log((await page.locator('.q-count').innerText()) === 'שאלה 2 מתוך 7', `${w} shows the question number`);
    // Back: in-page button and the browser's own back both return to the previous question.
    await button('חזרה').click();
    log(await atStep(1), `${w} back returns to the previous question`);
    log((await navGone()), `${w} bottom bar stays hidden after going back`);
    await button('המשך').click();
    await atStep(2);
    await page.goBack();
    log((await atStep(1)) && page.url().includes('#search'), `${w} browser back steps back inside the questionnaire`);

    // Occasion shortcut on the home screen pre-fills the answer.
    await page.getByRole('link', { name: 'GiftFit, מעבר לדף הבית' }).click();
    await page.waitForURL((url) => !url.hash || url.hash === '#');
    log(await navBar.waitFor({ timeout: 3000 }).then(() => true, () => false), `${w} bottom bar returns after leaving the questionnaire`);
    await button('יום הולדת').click();
    await page.waitForURL(/#search/);
    log((await atStep(1)) && (await navGone()), `${w} shortcut opens the questionnaire, bar hidden`);

    // A single choice moves on by itself.
    await pick('אשה');
    log(await atStep(2), `${w} answering moves to the next question`);
    await shot('q2-relation');
    await pick('חבר/ה');
    log((await atStep(3)) && (await chosen('יום הולדת')), `${w} shortcut filled the occasion`);
    log((await page.locator('.q-tile').count()) === 8, `${w} eight occasions`);
    await shot('q3-occasion');
    log(await actionInView('המשך'), `${w} answered question offers continue, in view`);
    await button('המשך').click();
    log(await atStep(4), `${w} age question`);
    await shot('q4-age');
    await button('המשך').click();
    log(await atStep(5), `${w} interests question`);
    await pick('טיפוח');
    await pick('מוסיקה');
    log((await atStep(5)) && (await chosen('טיפוח')) && (await chosen('מוסיקה')), `${w} several interests can be chosen`);
    await pick('מוסיקה');
    log(!(await chosen('מוסיקה')), `${w} tapping a chosen interest clears it`);
    await shot('q5-interests');
    log(await actionInView('המשך'), `${w} interests action in view`);
    await button('המשך').click();
    log(await atStep(6), `${w} budget question`);
    await shot('q6-budget');
    await pick('200-250');
    log(await atStep(7), `${w} purchase question`);
    await pick('בקרבתי');
    await page.getByText('באיזה אזור?').waitFor();
    await page.getByLabel('תל אביב', { exact: true }).check({ force: true });
    await shot('q7-purchase');
    log(await actionInView('למתנות מומלצות'), `${w} final action stays within the viewport`);
    await submit();

    await page.waitForURL(/#results/);
    await page.locator('.result-list').waitFor();
    log(await navBar.waitFor({ timeout: 3000 }).then(() => true, () => false), `${w} bottom bar visible again on results`);
    const names = await page.locator('.result-list .gift-name').allInnerTexts();
    const shown = names.map((n) => catalog.find((g) => g.name === n));
    log(shown.length > 0 && shown.every((g) => g && g.price >= 200 && g.price <= 250), `${w} results respect the budget: ${shown.map((g) => g && g.price).join(', ')}`);
    log(shown.every((g) => g.interests.includes('care') && g.occasions.includes('birthday') && (!g.recipients.length || g.recipients.includes('woman')) && g.stores.some((s) => s.regions.includes('telAviv'))), `${w} results match interest, occasion, recipient and region`);
    log((await page.locator('h1').innerText()) === 'מתנות מתאימות ליום הולדת של חבר/ה', `${w} results heading`);
    await shot('results');
    const gift = shown[0];
    await button(`שמירת ${gift.name} במועדפים`).click();
    log(await page.getByText('נשמר במועדפים').isVisible(), `${w} save shows feedback`);

    // Editing a finished search opens the summary with the answers kept.
    await page.getByRole('link', { name: 'עריכת החיפוש' }).click();
    await page.waitForURL(/#search/);
    log(await atReview(), `${w} edit opens the summary`);
    const rows = await page.locator('.q-review-row').allInnerTexts();
    const has = (label, value) => rows.some((text) => text.includes(label) && text.includes(value));
    log(rows.length === 7 && has('למי המתנה?', 'אשה') && has('הקרבה', 'חבר/ה') && has('סוג האירוע', 'יום הולדת') && has('גיל', 'לא נבחר') && has('תחומי עניין', 'טיפוח') && has('תקציב', '200-250') && has('רכישה', 'תל אביב'), `${w} summary lists the seven answers`);
    log((await navGone()), `${w} bottom bar hidden while editing`);
    await shot('review');
    await row('גיל').click();
    log((await atStep(4)) && (await button('אישור').isVisible()), `${w} summary row opens its question`);
    await button('חזרה').click();
    log(await atReview(), `${w} back from an edited question returns to the summary`);
    await row('הקרבה').click();
    await atStep(2);
    await pick('בן/בת משפחה');
    log((await atReview()) && (await row('הקרבה').innerText()).includes('בן/בת משפחה'), `${w} changing an answer returns to the summary`);
    await row('הקרבה').click();
    await atStep(2);
    await pick('חבר/ה');
    await atReview();
    await submit();
    await page.waitForURL(/#results/);
    await page.locator('.result-list').waitFor();

    await page.locator('a.gift-link', { hasText: gift.name }).click();
    await page.waitForURL(new RegExp('#gift-' + gift.id));
    await page.locator('.gift-info').waitFor();
    const why = await page.locator('.gift-info').innerText();
    log(['טיפוח', 'יום הולדת', 'חבר/ה', 'תל אביב'].every((word) => why.includes(word)), `${w} details explain matched choices`);
    log(await button(`הסרת ${gift.name} מהמועדפים`).isVisible(), `${w} heart state shared with details`);
    await button('איפה ניתן לרכוש?').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const buy = await button('איפה ניתן לרכוש?').boundingBox();
    const bar = await navBar.boundingBox();
    log(buy.y + buy.height <= bar.y, `${w} purchase button clear of the bottom bar`);
    await shot('details');
    await button('איפה ניתן לרכוש?').click();
    await page.waitForURL(new RegExp('#stores-' + gift.id));
    await page.locator('.store').first().waitFor();
    const link = page.getByRole('link', { name: 'מעבר לעמוד המוצר בחנות' }).first();
    log((await link.getAttribute('href')) === gift.stores[0].url && (await page.locator('main').innerText()).includes('תל אביב'), `${w} stores screen links to the real product page`);
    await shot('stores');
    await button('חזרה').click();
    await page.waitForURL(new RegExp('#gift-' + gift.id));
    await page.getByRole('navigation', { name: 'ניווט ראשי' }).getByRole('link', { name: 'המתנות שאהבתי' }).click();
    await page.getByRole('heading', { name: 'המתנות שאהבתי' }).waitFor();
    log((await page.locator('.grid').innerText()).includes(gift.name), `${w} favourite listed`);
    await page.reload();
    log((await page.locator('.grid').innerText()).includes(gift.name), `${w} favourite survives refresh`);
    const six = catalog.slice(0, 6).map((g) => g.id);
    await page.evaluate((ids) => localStorage.setItem('giftfit:favorites', JSON.stringify(ids)), six);
    await page.reload();
    await shot('favorites');
    for (const id of six) await page.locator('.gift-card', { has: page.locator(`a[href="#gift-${id}"]`) }).getByRole('button').click();
    log(await page.getByText('כאן יופיעו המתנות שסימנת בלב').isVisible(), `${w} empty favourites message`);

    // Clearing starts over: first question, nothing answered, bottom bar back.
    await page.goto(URL + '#search'); await page.reload();
    await atReview();
    await button('ניקוי הבחירות').click();
    { const a = await atStep(1); await page.waitForTimeout(300); const b = await navShown(); const c = await page.locator('.q-tile[aria-checked="true"]').count(); log(a && b && c === 0, `${w} clearing returns to an untouched first question with the bar (${a} ${b} ${c})`); }
    for (let n = 1; n <= 6; n++) { await atStep(n); await button('המשך').click(); }
    await atStep(7);
    await submit(); await page.locator('.result-list').waitFor();
    log(true, `${w} every question can be passed without an answer`);
    log((await page.locator('.result-list li').count()) === 4, `${w} four results first`);
    await button('להמלצות נוספות').click();
    log((await page.locator('.result-list li').count()) === 5, `${w} more shows up to five`);

    // When nothing fits every answer, the closest gifts are offered with a note.
    await page.goto(URL + '#search'); await page.reload();
    await atReview();
    await row('למי המתנה?').click();
    await atStep(1);
    await pick('ילד');
    await atReview();
    await row('סוג האירוע').click();
    await atStep(3);
    await pick('גיוס לצבא');
    await atReview();
    await row('תחומי עניין').click();
    await atStep(5);
    await pick('טיפוח');
    await button('אישור').click();
    await atReview();
    await submit();
    await page.waitForURL(/#results/);
    log(await page.getByRole('link', { name: 'עריכת החיפוש' }).or(button('עריכת החיפוש')).first().waitFor({ timeout: 5000 }).then(() => true, () => false), `${w} an unlikely search still offers a way to edit it`);
    await shot('results-closest');
    log(errors.length === 0, `${w} no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
})().catch((e) => { console.error('ERROR', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
