import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import axe from 'axe-core';
import { chromium } from 'playwright';

const root = new URL('../dist/kotailor/browser/', import.meta.url);
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', ico: 'image/x-icon', png: 'image/png', ttf: 'font/ttf' };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const name = ['/', '/ayuda', '/terminos', '/privacidad'].includes(path) ? 'index.html' : path.slice(1);
  if (!/^(?:assets\/)?[\w-][\w.-]*\.(js|css|html|ico|png|ttf)$/.test(name)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(name, root));
    response.writeHead(200, { 'Content-Type': types[name.split('.').at(-1)] }).end(data);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(error);
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

let browser;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, 'localhost', resolve);
  });
  browser = await chromium.launch({ channel: process.env.PORTAL_BROWSER_CHANNEL || undefined });
  const origin = `http://localhost:${server.address().port}`;
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin);
    await page.locator('#precios article').first().waitFor();
    assert.equal(await page.locator('#precios article').count(), 4);
    assert.match(await page.locator('#precios article').nth(1).innerText(), /RECOMENDADO/);
    assert.match(await page.locator('#precios article').nth(1).innerText(), /DOP\$3,100/);
    await page.getByRole('radio', { name: /Anual/ }).check();
    await page.locator('#precios article').nth(1).getByText('US$500.00', { exact: false }).waitFor();
    assert.match(await page.locator('#precios article').nth(1).innerText(), /US\$500\.00/);
    assert.match(await page.locator('#precios article').nth(1).innerText(), /Ahorra US\$100\.00/);
    await page.getByRole('link', { name: 'Consultar Professional' }).click();
    assert.match(await page.locator('.selected-plan').innerText(), /Professional \(anual\)/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `overflow at ${width}px`);
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await globalThis.axe.run('#precios')).violations.map(({ id }) => id));
    assert.deepEqual(violations, [], `AXE at ${width}px`);
  }
  for (const [path, title] of [['/ayuda', 'Centro de ayuda'], ['/terminos', 'Términos de uso'], ['/privacidad', 'Política de privacidad']]) {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}${path}`);
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        true, `${path}: overflow at ${width}px`);
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await globalThis.axe.run()).violations.map(({ id }) => id));
      assert.deepEqual(violations, [], `${path}: AXE at ${width}px`);
    }
  }
  assert.deepEqual(errors, []);
  console.log('Pricing and public documents: browser and AXE checks passed at five widths.');
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
