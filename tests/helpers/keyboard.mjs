import assert from 'node:assert/strict';

export async function tabTo(page, locator, maxSteps = 60) {
  await locator.waitFor();
  for (let step = 0; step < maxSteps; step++) {
    if (await locator.evaluate(element => document.activeElement === element)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('The control was not reached with Tab');
}
