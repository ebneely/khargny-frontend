import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// row 247: a sheet closed within ~100 ms of opening must not leave the page inert (the arrival timer used to fire after the close)
test('closing a sheet right after opening it leaves the page tappable', async ({ app, screen, browser }) => {
  await browser.addInitScript(() => { try { localStorage.setItem('kh.getApp', String(Date.now())); } catch { /* storage blocked */ } });
  await app.open('/explorer/');
  await expect(screen.getByRole('link', '5argny home')).toBeVisible();

  await browser.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    document.querySelector<HTMLElement>('[data-act="city"]')!.click();
    await wait(80);
    document.querySelector('.scrim')!.dispatchEvent(new CustomEvent('k-close-top', { bubbles: true }));
  });
  await expect.poll(() => browser.evaluate(() => document.querySelectorAll('.sheet').length), { message: 'the sheet did not leave' }).toBe(0);
  await expect.poll(() => browser.evaluate(() => (document.getElementById('app') as HTMLElement).inert), { message: 'the page stayed inert' }).toBe(false);

  // and a real tap still lands on the page
  await screen.getByRole('link', '5argny home').tap();
  await expect(browser).toHaveURL('/');
});
