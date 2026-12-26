import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import axe from 'axe-core';
import { chromium } from 'playwright';

const root = new URL('../dist/kotailor/browser/', import.meta.url);
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', ico: 'image/x-icon', png: 'image/png', ttf: 'font/ttf' };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const name = path === '/portal' || path.startsWith('/portal/') ? 'index.html' : path.slice(1);
  if (!/^(?:assets\/)?[\w-][\w.-]*\.(js|css|html|ico|png|ttf)$/.test(name)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(name, root));
    response.writeHead(200, { 'Content-Type': types[name.split('.').at(-1)] }).end(body);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(error);
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

const workshop = '11111111-1111-4111-8111-111111111111';
const garment = { id: 'womens_trousers', label: 'Pantalón', fields: [
  { key: 'waist', label: 'Cintura' }, { key: 'hip', label: 'Bacinete' },
  { key: 'totalLength', label: 'Largo total' }, { key: 'kneeWidth', label: 'Contorno de rodilla' },
  { key: 'hemWidth', label: 'Contorno de ruedo' }, { key: 'rise', label: 'Altura de tiro' },
] };
const draftPath = `/portal/medidas/${workshop}/${garment.id}`;
const draftApi = `/api/client/workshops/${workshop}/measurement-drafts/${garment.id}`;
const values = { waist: 70, hip: 90, totalLength: 100, kneeWidth: 40, hemWidth: 30, rise: 25 };
let revision = 0;
let measurements = {};
let saves = 0;
let submits = 0;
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
  const unexpected = [];
  const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const api = url.pathname.startsWith('/api/') &&
      [origin, 'https://tailor-api.kolectiv.com.do'].includes(url.origin);
    if (url.origin !== origin && !api) {
      unexpected.push(url.href);
      return route.abort();
    }
    if (!api) return route.continue();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = url.pathname;
    let data;
    if (path === '/api/auth/me') {
      data = { user: { id: 'synthetic-user', name: 'Cliente de prueba', email: 'client@example.invalid' },
        workshops: [{ id: 'synthetic-membership', name: 'Synthetic account fixture', role: 'staff' }],
        platformAdministrator: false, canCreateWorkshop: false };
    } else if (path === '/api/client/workshops') {
      data = { workshops: [{ id: workshop, name: 'Sastrería de prueba' }], hasMore: false };
    } else if (path === `/api/client/workshops/${workshop}/catalog`) {
      data = { items: [{ id: 'synthetic-service', name: 'Pantalón a medida', category: 'tailoring',
        basePriceCents: 150050, taxTreatment: 'taxable', measurementGarments: [garment.id] }],
        categories: ['tailoring'], measurementCatalog: [{ id: garment.id, label: garment.label }],
        pagination: { page: 1, pageSize: 10, total: 1 } };
    } else if (path === `/api/client/workshops/${workshop}/contact`) {
      data = { id: workshop, name: 'Sastrería de prueba', phone: '+1 (809) 555-0100',
        email: 'workshop@example.invalid', address: 'Dirección sintética', logoDataUrl: null };
    } else if (path === `/api/client/workshops/${workshop}/measurements`) {
      data = { catalog: [garment], versions: [], drafts: [], submissions: [] };
    } else if (path === draftApi) {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON();
        assert.equal(body.revision, revision);
        measurements = body.measurements;
        revision += 1;
        saves += 1;
        data = { revision };
      } else {
        data = { workshopName: 'Sastrería de prueba', garment, measurements, revision };
      }
    } else if (path === `${draftApi}/submit`) {
      submits += 1;
      assert.deepEqual(route.request().postDataJSON(), { revision, confirmed: true });
      data = { id: 'synthetic-submission' };
    } else if (path === `/api/client/workshops/${workshop}/measurement-submissions/synthetic-submission`) {
      data = { workshopName: 'Sastrería de prueba', garment: garment.id, measurements: values,
        submittedAt: '2026-12-23T12:00:00Z', verified: false, catalog: [garment] };
    } else {
      unexpected.push(path);
      return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"message":"Unexpected test request"}' });
    }
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(data) });
  });
  const checkAxe = async (label) => {
    const result = await page.evaluate(async () => globalThis.axe.run());
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })), [], label);
  };
  const screens = [
    ['/portal/inicio', '.actions'],
    ['/portal/catalogo', '.cards'],
    ['/portal/contacto', '.contact'],
    ['/portal/medidas', '.cards'],
    [draftPath, 'main form'],
    [`/portal/medidas/envios/${workshop}/synthetic-submission`, '.receipt'],
  ];
  for (const [path, ready] of screens) {
    await page.goto(`${origin}${path}`);
    await page.locator(ready).waitFor();
    await page.locator('html').evaluate((element) => element.ownerDocument.fonts.ready.then(() => undefined));
    await page.addScriptTag({ content: axe.source });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth), false, `${path}: overflow at ${width}px`);
      await checkAxe(`${path}: AXE at ${width}px`);
    }
  }
  await page.goto(`${origin}/portal/inicio`);
  await page.locator('.actions').waitFor();
  await page.setViewportSize({ width: 390, height: 900 });
  const profile = page.locator('.profile');
  await profile.click();
  const profileDialog = page.getByRole('dialog', { name: 'Mi perfil' });
  await profileDialog.waitFor();
  assert.match(await profileDialog.textContent(), /client@example.invalid/);
  await page.addScriptTag({ content: axe.source });
  await checkAxe('Profile dialog');
  await page.keyboard.press('Escape');
  assert.equal(await profile.evaluate((element) => element === element.ownerDocument.activeElement), true);
  await page.getByRole('navigation', { name: 'Navegación móvil del portal' }).getByRole('link', { name: 'Catálogo', exact: true }).click();
  await page.locator('.cards').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('taller'), workshop);
  await page.getByLabel('Buscar por nombre').fill('Pantalón');
  await page.getByLabel('Categoría', { exact: true }).selectOption('tailoring');
  const filtering = page.waitForRequest((request) => new URL(request.url()).searchParams.get('search') === 'Pantalón');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  assert.equal(new URL((await filtering).url()).searchParams.get('category'), 'tailoring');

  await page.goto(`${origin}${draftPath}`);
  const waist = page.getByLabel('Cintura (cm)', { exact: true });
  await waist.fill('72.5');
  await page.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await page.getByRole('dialog', { name: '¿Descartar los cambios?' }).waitFor();
  await page.addScriptTag({ content: axe.source });
  await checkAxe('Discard confirmation');
  assert.equal(await waist.inputValue(), '72.5');
  await page.getByRole('button', { name: 'Seguir editando' }).click();
  assert.equal(await waist.inputValue(), '72.5');
  await page.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar descarte' }).click();
  assert.equal(await waist.inputValue(), '');
  await waist.fill('0');
  await page.getByRole('button', { name: 'Guardar borrador personal' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(saves, 0);
  for (const field of garment.fields) await page.getByLabel(`${field.label} (cm)`, { exact: true }).fill(String(values[field.key]));
  await page.getByRole('button', { name: 'Guardar borrador personal' }).click();
  await page.getByRole('status').filter({ hasText: 'Borrador personal guardado' }).waitFor();
  assert.equal(saves, 1);
  await page.getByRole('button', { name: 'Revisar y enviar a la sastrería' }).click();
  await page.locator('.review').waitFor();
  assert.equal(submits, 0);
  await page.getByRole('button', { name: 'Confirmar envío', exact: true }).click();
  await page.locator('.receipt').waitFor();
  assert.equal(submits, 1);
  assert.match(page.url(), /synthetic-submission$/);
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log('Portal: six screens, five viewports, AXE, keyboard focus, navigation, filters, validation, discard and submission passed. Synthetic API only; no screenshots.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
