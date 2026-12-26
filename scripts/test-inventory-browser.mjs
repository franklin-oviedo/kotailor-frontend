import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import axe from 'axe-core';
import { chromium } from 'playwright';

const root = new URL('../dist/kotailor/browser/', import.meta.url);
const types = {
  js: 'text/javascript', css: 'text/css', html: 'text/html', ico: 'image/x-icon',
  png: 'image/png', svg: 'image/svg+xml', ttf: 'font/ttf',
};
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  const name = pathname === '/' || pathname.startsWith('/inventario') ? 'index.html' : pathname.slice(1);
  if (!/^(?:assets\/)?[\w.-]+(?:\/[\w.-]+)*\.(?:js|css|html|ico|png|svg|ttf)$/.test(name)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(name, root));
    response.writeHead(200, { 'Content-Type': types[name.split('.').at(-1)] }).end(body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

const workshopId = '11111111-1111-4111-8111-111111111111';
const order = {
  id: 'order-1', number: 12, customerName: 'Cliente sintético', catalogName: 'Chaqueta',
  status: 'received', quantity: 1, subtotalCents: 1600010, taxCents: null,
  deliveryLocal: '2026-12-27T15:00',
};
let categories = [{ id: 'category-1', name: 'Servicios', active: true }];
let expenses = [];
let materials = [];
let receipts = [];

let browser;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  browser = await chromium.launch({ channel: process.env.INVENTORY_BROWSER_CHANNEL || undefined });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  const errors = [];
  const unexpected = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && url.origin !== 'https://tailor-api.kolectiv.com.do') {
      return route.abort();
    }
    if (!url.pathname.startsWith('/api/')) return route.continue();

    const method = route.request().method();
    const path = url.pathname;
    let status = 200;
    let data;

    if (path === '/api/auth/me') {
      data = {
        user: { id: 'synthetic-user', name: 'Propietario sintético', email: 'owner@example.invalid' },
        workshops: [{ id: workshopId, name: 'Sastrería sintética', role: 'owner' }],
        platformAdministrator: false,
        canCreateWorkshop: false,
      };
    } else if (path === `/api/workshops/${workshopId}/order-settings`) {
      data = { role: 'owner', itbisBasisPoints: null, members: [] };
    } else if (path === `/api/workshops/${workshopId}/orders`) {
      data = { orders: [order], hasMore: false, counts: { all: 1, production: 1, ready: 0, delivered: 0 } };
    } else if (path === `/api/workshops/${workshopId}/orders/${order.id}`) {
      data = { ...order, taxBasisPoints: null, taxTreatment: 'taxable', instructions: '',
        responsibleName: null, createdAt: '2026-12-25T12:00:00Z', createdBy: 'Propietario sintético',
        measurementSnapshots: [], history: [], historyHasMore: false };
    } else if (path === `/api/workshops/${workshopId}/orders/${order.id}/payments`) {
      data = { totalCents: null, paidCents: 0, payments: [] };
    } else if (path === `/api/workshops/${workshopId}/orders/${order.id}/production-costs`) {
      data = { costs: [], salesCents: 0, totalCents: 0, grossMarginCents: 0, grossMarginPercent: null,
        pagination: { page: 1, pageSize: 25 }, hasMore: false };
    } else if (path === `/api/workshops/${workshopId}/employees`) {
      data = { employees: [], hasMore: false };
    } else if (path === `/api/workshops/${workshopId}/expense-categories`) {
      if (method === 'POST') {
        const body = route.request().postDataJSON();
        categories = [...categories, { id: 'category-2', name: body.name, active: true }];
        data = categories.at(-1);
        status = 201;
      } else {
        data = { categories };
      }
    } else if (path === `/api/workshops/${workshopId}/expenses`) {
      if (method === 'POST') {
        const body = route.request().postDataJSON();
        expenses = [{
          id: 'expense-1', categoryId: body.categoryId, categoryName: 'Servicios',
          occurredOn: body.occurredOn, amountCents: body.amountCents, description: body.description,
          supplierName: body.supplierName, reference: body.reference,
          createdAt: '2026-12-25T12:00:00Z', createdBy: 'Propietario sintético',
        }, ...expenses];
        data = expenses[0];
        status = 201;
      } else {
        data = { expenses };
      }
    } else if (path === `/api/workshops/${workshopId}/inventory/materials`) {
      if (method === 'POST') {
        const body = route.request().postDataJSON();
        materials = [{
          id: 'material-1', name: body.name, unitFamily: 'length', baseUnitCode: body.baseUnitCode,
          balance: '0.000000000000000000', averageCostCentsPerBaseUnit: '0.000000000000000000',
          units: [
            { id: 'unit-m', unitCode: 'm', label: 'Metro', factorToBase: '1' },
            { id: 'unit-cm', unitCode: 'cm', label: 'Centímetro', factorToBase: '0.01' },
          ],
        }, ...materials];
        data = { id: 'material-1' };
        status = 201;
      } else {
        data = { materials };
      }
    } else if (path === `/api/workshops/${workshopId}/inventory/receipts`) {
      data = { receipts };
    } else {
      unexpected.push(`${method} ${path}`);
      status = 404;
      data = { message: 'Unexpected test request' };
    }

    return route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  });

  const checkAxe = async (label) => {
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => globalThis.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    }));
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({
      id, targets: nodes.map((node) => node.target),
    })), [], label);
  };

  await page.goto(`${origin}/inventario`);
  try {
    await page.getByRole('heading', { name: 'Gastos e inventario', exact: true }).waitFor({ timeout: 10_000 });
  } catch (error) {
    console.error('Inventory page body:', await page.locator('body').textContent());
    console.error('Inventory page URL:', page.url());
    throw error;
  }

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Gastos: overflow at ${width}px`);
    const primarySize = await page.getByRole('button', { name: 'Agregar', exact: true }).boundingBox();
    assert.ok(primarySize && primarySize.height >= 44, `Gastos: button touch target at ${width}px`);
    await checkAxe(`Gastos at ${width}px`);
  }

  await page.setViewportSize({ width: 1024, height: 900 });
  const userMenu = page.getByRole('button', { name: 'Opciones de usuario' });
  const menuSize = await userMenu.boundingBox();
  assert.ok(menuSize && menuSize.width >= 44 && menuSize.height >= 44, 'User menu touch target');
  const menuAxe = await page.evaluate(async () => globalThis.axe.run('.user-menu-trigger', {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
  }));
  assert.deepEqual(menuAxe.violations.map(({ id }) => id), [], 'User menu AXE violations');
  assert.deepEqual(menuAxe.incomplete.map(({ id }) => id), [], 'User menu AXE needs manual review');
  const contrast = await userMenu.evaluate((button) => {
    const color = (value) => value.match(/\d+/g).slice(0, 3).map(Number);
    const luminance = (rgb) => rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const foreground = luminance(color(getComputedStyle(button).color));
    const background = luminance(color(getComputedStyle(button.closest('.topbar')).backgroundColor));
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  assert.ok(contrast >= 4.5, `User menu contrast: ${contrast}`);
  await userMenu.focus();
  await page.keyboard.press('Enter');
  await page.locator('.user-menu-trigger[aria-expanded="true"]').waitFor();
  await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.user-menu-trigger[aria-expanded="false"]').waitFor();

  await page.getByLabel('Nueva categoría').fill('Mantenimiento');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await page.getByText('Categoría creada.', { exact: true }).waitFor();

  await page.getByLabel('Categoría', { exact: true }).selectOption('category-2');
  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-25');
  await page.getByLabel('Importe (DOP)', { exact: true }).fill('125.50');
  await page.getByLabel('Descripción', { exact: true }).fill('Electricidad del taller');
  await page.getByLabel('Proveedor (opcional)', { exact: true }).fill('Proveedor sintético');
  await page.getByRole('button', { name: 'Registrar gasto', exact: true }).click();
  await page.getByText('Gasto registrado.', { exact: true }).waitFor();
  await page.getByText('Electricidad del taller', { exact: true }).waitFor();

  await page.getByRole('tab', { name: 'Inventario y compras', exact: true }).click();
  await page.locator('#inventory-panel').waitFor();

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Inventario: overflow at ${width}px`);
    await checkAxe(`Inventario at ${width}px`);
  }

  await page.getByLabel('Nombre del material').fill('Lino');
  await page.getByLabel('Unidad base', { exact: true }).selectOption('m');
  await page.locator('.unit-add-row select').first().selectOption('cm');
  await page.getByLabel('Nombre de presentación').fill('Centímetro');
  await page.getByRole('button', { name: 'Agregar unidad', exact: true }).click();
  const removeUnit = page.getByRole('button', { name: 'Quitar Centímetro', exact: true });
  assert.equal(await removeUnit.evaluate((element) => getComputedStyle(element).borderTopWidth), '0px');
  await page.getByRole('button', { name: 'Agregar unidad', exact: true }).focus();
  await page.keyboard.press('Tab');
  assert.equal(await removeUnit.evaluate((element) => document.activeElement === element), true);
  assert.equal(await removeUnit.evaluate((element) => element.matches(':focus-visible')), true);
  await page.getByRole('button', { name: 'Crear material', exact: true }).click();
  await page.getByText('Material creado con sus unidades de compra.', { exact: true }).waitFor();
  await page.getByRole('cell', { name: 'Lino', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Ver movimientos', exact: true }).waitFor();

  await page.getByRole('link', { name: 'Órdenes', exact: true }).first().click();
  await page.locator('.order').click();
  await page.getByRole('heading', { name: 'Orden #OT-0012', exact: true }).waitFor();
  await page.getByRole('group', { name: 'Cambiar etapa de la orden' }).waitFor();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Detalle de orden: overflow at ${width}px`);
    await checkAxe(`Detalle de orden at ${width}px`);
  }
  const orderMenuAxe = await page.evaluate(async () => globalThis.axe.run('.user-menu-trigger', {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
  }));
  assert.deepEqual(orderMenuAxe.violations.map(({ id }) => id), [], 'Order user menu AXE violations');
  assert.deepEqual(orderMenuAxe.incomplete.map(({ id }) => id), [], 'Order user menu AXE needs manual review');

  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log('Inventario y detalle de orden: cinco viewports y AXE aprobados; API sintética sin datos reales.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
