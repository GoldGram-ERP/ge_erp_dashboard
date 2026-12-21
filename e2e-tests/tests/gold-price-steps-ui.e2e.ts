import { test, expect, apiAs, M, type Lang } from './lib.ts';

// Gold prices form: a new set starts with the last saved sell prices and their differences; the buy price is read only and follows sell - difference (owner, 2026-12-21);
// -5 / +5 pound steps on the sell prices and the differences, derived 24K, saved set equals the shown values.
const g = (l: Lang, k: string) => M(l, 'system-codes', `goldPrices.${k}`);
const val = (br: any, id: string): Promise<string> => br.evaluate((i: string) => (document.getElementById(i) as HTMLInputElement)?.value ?? '', id);
const disabled = (br: any, id: string): Promise<boolean> => br.evaluate((i: string) => (document.getElementById(i) as HTMLInputElement)?.disabled ?? false, id);
const step = (l: Lang, label: string, plus: boolean) => (plus
  ? (l === 'en' ? `Add 5 pounds to ${label}` : `زيادة 5 جنيهات في ${label}`)
  : (l === 'en' ? `Subtract 5 pounds from ${label}` : `إنقاص 5 جنيهات من ${label}`));
const money = (p: number) => (p / 100).toFixed(2);

for (const lang of ['en', 'ar'] as Lang[]) {
  test(`gold prices: prefilled from the last set, buy = sell - difference and read only, saved equals shown (${lang})`, { tags: ['e2e', 'gold-prices'], requires: ['browser'] }, async ({ go, screen, browser, shot }) => {
    const api = await apiAs('superadmin');
    // The newest saved set is what the form must start with; seed one only when the (own, empty) database has none.
    let last = (await api('GET', '/gold-prices/today')).body;
    if (!last?.sellPrice) {
      expect((await api('POST', '/gold-prices', { date: '2026-01-02', sellPrice: 405000, buyPrice: 400050, silverSellPrice: 505, silverBuyPrice: 405 })).status).toBe(201);
      last = (await api('GET', '/gold-prices/today')).body;
    }
    const seed = { sell: last.sellPrice as number, buy: last.buyPrice as number, silverSell: last.silverSellPrice as number, silverBuy: last.silverBuyPrice as number };
    const diff = seed.sell - seed.buy, silverDiff = seed.silverSell - seed.silverBuy;
    await go('superadmin', '/setup/gold-prices', lang);
    await screen.getByRole('button', g(lang, 'add')).tap();
    await expect.poll(() => val(browser, 'f-sellPrice')).toBe(money(seed.sell));
    // the difference of the last set is what the form starts with, and the buy price (read only) follows it
    expect(await val(browser, 'f-buyDifference')).toBe(money(diff));
    expect(await val(browser, 'f-silverBuyDifference')).toBe(money(silverDiff));
    expect(await val(browser, 'f-buyPrice')).toBe(money(seed.buy));
    expect(await val(browser, 'f-silverBuyPrice')).toBe(money(seed.silverBuy));
    expect(await disabled(browser, 'f-buyPrice')).toBe(true);
    expect(await disabled(browser, 'f-silverBuyPrice')).toBe(true);
    // no stepper on the buy prices any more
    expect(await browser.locator(`[aria-label="${step(lang, g(lang, 'buyPrice'), true)}"]`).count()).toBe(0);
    const k24 = (p: number) => Math.floor((p * 48 + 21) / 42);
    await expect.poll(async () => (await val(browser, 'f-sellPrice24')).replace(/,/g, '')).toBe(money(k24(seed.sell)));
    await shot(`gold-steps-${lang}-1-prefilled`);

    // sell +10.00 (two taps), difference +5.00 (one tap): the buy price is sell - difference
    const sellUp = browser.locator(`[aria-label="${step(lang, g(lang, 'sellPrice'), true)}"]`);
    await sellUp.tap(); await sellUp.tap();
    await browser.locator(`[aria-label="${step(lang, g(lang, 'difference'), true)}"]`).tap();
    const want = { sell: seed.sell + 1000, buy: seed.sell + 1000 - (diff + 500) };
    await expect.poll(() => val(browser, 'f-sellPrice')).toBe(money(want.sell));
    expect(await val(browser, 'f-buyDifference')).toBe(money(diff + 500));
    await expect.poll(() => val(browser, 'f-buyPrice')).toBe(money(want.buy));
    await expect.poll(async () => (await val(browser, 'f-sellPrice24')).replace(/,/g, '')).toBe(money(k24(want.sell)));

    // silver the same: sell +5.00 and difference +5.00 keep its buy price
    await browser.locator(`[aria-label="${step(lang, g(lang, 'silverSellPrice'), true)}"]`).tap();
    await browser.locator(`[aria-label="${step(lang, g(lang, 'silverDifference'), true)}"]`).tap();
    const wantSilver = { sell: seed.silverSell + 500, buy: seed.silverSell + 500 - (silverDiff + 500) };
    await expect.poll(() => val(browser, 'f-silverBuyPrice')).toBe(money(wantSilver.buy));
    // 44px on touch, 36px otherwise
    const h = await browser.evaluate(() => (document.querySelector('.step-btn') as HTMLElement).getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(36);
    await shot(`gold-steps-${lang}-2-stepped`);

    await browser.locator('#save').tap();
    await expect.poll(async () => (await api('GET', '/gold-prices/today')).body?.sellPrice).toBe(want.sell);
    const saved = (await api('GET', '/gold-prices/today')).body;
    expect(saved.buyPrice).toBe(want.buy);
    expect(saved.silverSellPrice).toBe(wantSilver.sell);
    expect(saved.silverBuyPrice).toBe(wantSilver.buy);
    await shot(`gold-steps-${lang}-3-saved`);
  });
}
