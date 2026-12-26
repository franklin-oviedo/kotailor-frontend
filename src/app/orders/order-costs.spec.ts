import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OrderCosts } from './order-costs';

describe('OrderCosts', () => {
  let http: HttpTestingController;
  const url = '/api/workshops/workshop/orders/order/production-costs';
  const ledger = { costs: [], totalCents: 0, salesCents: 10000, grossMarginCents: 10000, grossMarginPercent: 100,
    pagination: { page: 1, pageSize: 25 }, hasMore: false };
  const material = { id: 'material', name: 'Tela', balance: '5', baseUnitCode: 'm', units: [{ id: 'unit', label: 'm' }] };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [OrderCosts], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function setup() {
    const fixture = TestBed.createComponent(OrderCosts);
    fixture.componentRef.setInput('workshopId', 'workshop');
    fixture.componentRef.setInput('orderId', 'order');
    fixture.detectChanges();
    return fixture;
  }
  function load(summary: object = ledger) {
    http.expectOne(url).flush(summary);
    http.expectOne('/api/workshops/workshop/inventory/materials').flush({ materials: [material] });
    http.expectOne((request) => request.url === '/api/workshops/workshop/employees').flush({ employees: [], hasMore: false });
  }
  function value(element: HTMLElement, selector: string, text: string, event = 'input') {
    const field = element.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    field.value = text;
    field.dispatchEvent(new Event(event));
  }

  it('retries an uncertain material consumption with the same request ID', () => {
    const fixture = setup();
    load();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    value(element, '#cost-description', 'Corte');
    value(element, '#cost-material', 'material', 'change');
    fixture.detectChanges();
    value(element, '#cost-unit', 'unit', 'change');
    value(element, '#cost-quantity', '2');
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    const first = http.expectOne(url);
    expect(first.request.body).toMatchObject({ kind: 'material', quantity: '2', materialId: 'material', unitId: 'unit' });
    const requestId = first.request.body.requestId;
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(element.textContent).toContain('Reintenta sin cambiar los datos');
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(http.expectOne(url).request.body.requestId).toBe(requestId);
  });

  it('records whether corrected material is returned', () => {
    const fixture = setup();
    load({ ...ledger, costs: [{ id: 'cost', kind: 'material', description: 'Tela', amountCents: 200,
      materialName: 'Tela', employeeName: null, createdBy: 'Usuario', createdAt: '2026-01-01T10:00:00Z',
      reversed: false, reversesId: null, materialReturned: null }] });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.entries button')!.click();
    fixture.detectChanges();
    value(element, '#cost-reason', 'No recuperable');
    const select = element.querySelector<HTMLSelectElement>('#cost-return')!;
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    const request = http.expectOne(`${url}/cost/reverse`);
    expect(request.request.body).toMatchObject({ reason: 'No recuperable', returnMaterial: false });
    request.flush({ id: 'correction' });
    load();
  });

  it('navigates through cost history without changing the order totals', () => {
    const fixture = setup();
    load({ ...ledger, hasMore: true });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelectorAll<HTMLButtonElement>('nav button')[1].click();
    const page = http.expectOne((request) => request.url === url && request.params.get('page') === '2');
    page.flush({ ...ledger, pagination: { page: 2, pageSize: 25 }, hasMore: false });
    http.expectOne('/api/workshops/workshop/inventory/materials').flush({ materials: [material] });
    http.expectOne((request) => request.url === '/api/workshops/workshop/employees').flush({ employees: [], hasMore: false });
    fixture.detectChanges();
    expect(element.textContent).toContain('Página 2');
    expect(element.querySelectorAll<HTMLButtonElement>('nav button')[1].disabled).toBe(true);
  });

  it('does not display an earlier order when its request completes after navigation', () => {
    const fixture = setup();
    const oldSummary = http.expectOne(url);
    const oldMaterials = http.expectOne('/api/workshops/workshop/inventory/materials');
    const oldEmployees = http.expectOne((request) => request.url === '/api/workshops/workshop/employees');
    fixture.componentRef.setInput('orderId', 'new-order');
    fixture.detectChanges();
    http.expectOne('/api/workshops/workshop/orders/new-order/production-costs')
      .flush({ ...ledger, salesCents: 50000, grossMarginCents: 50000 });
    http.expectOne('/api/workshops/workshop/inventory/materials').flush({ materials: [] });
    http.expectOne((request) => request.url === '/api/workshops/workshop/employees').flush({ employees: [], hasMore: false });
    oldSummary.flush({ ...ledger, salesCents: 100, grossMarginCents: 100 });
    oldMaterials.flush({ materials: [material] });
    oldEmployees.flush({ employees: [], hasMore: false });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('500.00');
    expect(element.textContent).not.toContain('1.00');
    expect(element.querySelector('#cost-material')?.textContent).not.toContain('Tela');
  });
});
