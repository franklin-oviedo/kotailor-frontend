import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import axe from 'axe-core';
import { chromium } from 'playwright';

const root = new URL('../dist/kotailor/browser/', import.meta.url);
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', ico: 'image/x-icon',
  png: 'image/png', svg: 'image/svg+xml', ttf: 'font/ttf' };
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  const name = pathname === '/' || pathname === '/administrar-invitaciones' || pathname === '/auditoria' || pathname === '/empleados'
    || pathname === '/solicitudes-privacidad'
    ? 'index.html' : pathname.slice(1);
  if (!/^(?:assets\/)?[\w.-]+(?:\/[\w.-]+)*\.(?:js|css|html|ico|png|svg|ttf)$/.test(name)) {
    response.writeHead(404).end();
    return;
  }
  try {
    response.writeHead(200, { 'Content-Type': types[name.split('.').at(-1)] }).end(await readFile(new URL(name, root)));
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

const workshopId = '11111111-1111-4111-8111-111111111111';
const records = [
  { id: 'one', kind: 'customer', role: null, email: 'customer@example.invalid', customerId: 'customer-id',
    status: 'pending', createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z' },
  { id: 'two', kind: 'team', role: 'staff', email: 'employee@example.invalid', customerId: null,
    status: 'inactive', createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z' },
];
let browser;
let platformSession = false;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  browser = await chromium.launch({ channel: process.env.INVENTORY_BROWSER_CHANNEL || undefined });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  const unexpected = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && url.origin !== 'https://tailor-api.kolectiv.com.do') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    let data;
    if (url.pathname === '/api/auth/me') {
      data = { user: { id: 'synthetic', name: 'Propietario sintético', email: 'owner@example.invalid' },
        workshops: platformSession ? [] : [{ id: workshopId, name: 'Sastrería sintética', role: 'owner' }],
        platformAdministrator: platformSession, canCreateWorkshop: false };
    } else if (url.pathname === '/api/admin/invitations' && platformSession) {
      data = { invitations: [{ id: '11111111-1111-4111-8111-111111111111', kind: 'workshop_member',
        email: 'creator@example.invalid', workshopName: 'Taller sintético', status: 'pending',
        createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z' }],
      pagination: { page: 1, total: 1 }, hasMore: false };
    } else if (url.pathname === `/api/workshops/${workshopId}/invitations`) {
      const kind = url.searchParams.get('kind');
      const status = url.searchParams.get('status');
      const invitations = records.filter((row) => (kind === 'all' || row.kind === kind)
        && (status === 'all' || row.status === status));
      data = { invitations, pagination: { page: 1, pageSize: 10, total: invitations.length }, hasMore: false };
    } else if (url.pathname === `/api/workshops/${workshopId}/employees`) {
      data = { employees: [], pagination: { page: 1, pageSize: 10, total: 0 } };
    } else if (url.pathname === `/api/workshops/${workshopId}/audit-events`) {
      data = { events: [{ id: 'event', action: 'customer.profile_updated', entityId: 'customer-id', actorId: 'synthetic',
        actorName: 'Propietario sintético', changedFields: ['name'], createdAt: '2027-01-01T04:00:00Z' }],
      pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false };
    } else if (url.pathname === `/api/workshops/${workshopId}/deletion-requests`) {
      data = { requests: [{ id: 'request', customerId: 'customer-id', customerName: 'Cliente sintético',
        requestedByName: 'Persona sintética', channel: 'portal', status: 'UNDER_REVIEW',
        identityVerified: false, createdAt: '2027-01-01T04:00:00Z' }],
      pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false };
    } else if (url.pathname === `/api/workshops/${workshopId}/deletion-requests/request/references`) {
      data = { customerId: 'customer-id', identityVerified: false, activeHolds: 1, orders: 2, invoices: 1,
        appointments: 0, verifiedMeasurements: 1, measurementDrafts: 0, measurementSubmissions: 0,
        invitations: 0, emailChanges: 0, portalAccessEvents: 0, linkedAccounts: 1 };
    } else {
      unexpected.push(`${route.request().method()} ${url.pathname}`);
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.goto(`${origin}/administrar-invitaciones`);
  await page.getByRole('heading', { name: 'Invitaciones', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Consultar historial' }).click();
  await page.getByText('customer@example.invalid', { exact: true }).waitFor();
  await page.locator('#history-status').selectOption('inactive');
  await page.getByText('employee@example.invalid', { exact: true }).waitFor();
  assert.equal(await page.getByText('customer@example.invalid', { exact: true }).count(), 0);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Invitaciones: overflow at ${width}px`);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => globalThis.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    }));
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
      [], `Invitaciones: AXE at ${width}px`);
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('.sidebar a[href="/empleados"]').count(), 0);
    if (width === 390) {
      await page.getByRole('button', { name: 'Más', exact: true }).click();
      assert.equal(await page.locator('.mobile-more a[href="/empleados"]').count(), 0);
      await page.getByRole('button', { name: 'Más', exact: true }).click();
    }
    await page.getByRole('link', { name: 'Gestionar empleados' }).click();
    await page.getByRole('heading', { name: 'Empleados', exact: true }).waitFor();
    await page.getByText('Aún no hay empleados con una invitación aceptada.').waitFor();
    if (width === 1440) {
      assert.equal(await page.locator('.sidebar a[href="/administrar-invitaciones"]').evaluate(
        (element) => element.classList.contains('active')), true);
    }
    await page.getByRole('link', { name: 'Invitar empleado' }).click();
    await page.getByRole('heading', { name: 'Invitaciones', exact: true }).waitFor();
  }
  await page.goto(`${origin}/auditoria`);
  await page.getByRole('heading', { name: 'Auditoría', exact: true }).waitFor();
  await page.getByText('Ficha de cliente actualizada', { exact: true }).waitFor();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Auditoría: overflow at ${width}px`);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => globalThis.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    }));
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
      [], `Auditoría: AXE at ${width}px`);
  }
  await page.goto(`${origin}/solicitudes-privacidad`);
  await page.getByRole('heading', { name: 'Solicitudes de eliminación', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Consultar referencias' }).click();
  await page.getByText('Referencias encontradas', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Registrar identidad verificada' }).click();
  await page.getByRole('button', { name: 'Bloquear solicitud' }).click();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Solicitudes: overflow at ${width}px`);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => globalThis.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    }));
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
      [], `Solicitudes: AXE at ${width}px`);
  }
  platformSession = true;
  await page.goto(`${origin}/administrar-invitaciones`);
  await page.getByRole('button', { name: 'Consultar invitaciones de plataforma' }).click();
  await page.getByText('creator@example.invalid', { exact: true }).waitFor();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth > element.clientWidth),
      false, `Soporte: overflow at ${width}px`);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => globalThis.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    }));
    assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
      [], `Soporte: AXE at ${width}px`);
  }
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log('Invitaciones y auditoría: cinco viewports y AXE aprobados con API sintética.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
