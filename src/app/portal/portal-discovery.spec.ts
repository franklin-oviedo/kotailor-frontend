import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PortalCatalog } from './portal-catalog';
import { PortalContact } from './portal-contact';

const workshops = { workshops: [{ id: 'one', name: 'Primera sastrería' }, { id: 'two', name: 'Segunda sastrería' }], hasMore: false };
const catalog = {
  items: [{ id: 'item', name: 'Camisa a medida', category: 'tailoring', basePriceCents: 150050,
    taxTreatment: 'taxable', measurementGarments: ['shirts'] }],
  categories: ['tailoring', 'alteration'], measurementCatalog: [{ id: 'shirts', label: 'Camisas' }],
  pagination: { page: 1, pageSize: 10, total: 11 },
};

describe('Client catalog and workshop contact', () => {
  beforeEach(() => TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ taller: 'two' }) } } },
    ],
  }));

  it('uses the linked workshop, applies search and category filters and preserves them when paging', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PortalCatalog);
    fixture.detectChanges();
    http.expectOne('/api/client/workshops').flush(workshops);
    const initial = http.expectOne((req) => req.url === '/api/client/workshops/two/catalog');
    expect(initial.request.params.get('pageSize')).toBe('10');
    initial.flush(catalog);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Camisa a medida');
    expect(element.querySelector('.price')?.textContent).toContain('1,500.50');
    expect(element.textContent).toContain('Camisas');
    expect(element.querySelector('button.action-card')).toBeNull();
    const search = element.querySelector<HTMLInputElement>('#catalog-search')!;
    search.value = 'camisa';
    search.dispatchEvent(new Event('input'));
    const category = element.querySelector<HTMLSelectElement>('#catalog-category')!;
    category.value = 'tailoring';
    category.dispatchEvent(new Event('change'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    const filtered = http.expectOne((req) => req.url.endsWith('/two/catalog'));
    expect(filtered.request.params.get('search')).toBe('camisa');
    expect(filtered.request.params.get('category')).toBe('tailoring');
    expect(filtered.request.params.get('page')).toBe('1');
    filtered.flush(catalog);
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[aria-label="Página siguiente"]')!.click();
    const next = http.expectOne((req) => req.url.endsWith('/two/catalog'));
    expect(next.request.params.get('search')).toBe('camisa');
    expect(next.request.params.get('category')).toBe('tailoring');
    expect(next.request.params.get('page')).toBe('2');
    next.flush({ ...catalog, pagination: { page: 2, pageSize: 10, total: 11 } });
    http.verify();
  });

  it('cancels the previous catalog on workshop change and distinguishes failure from an empty catalog', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PortalCatalog);
    fixture.detectChanges();
    http.expectOne('/api/client/workshops').flush(workshops);
    const previous = http.expectOne((req) => req.url.endsWith('/two/catalog'));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const select = element.querySelector<HTMLSelectElement>('#client-workshop')!;
    select.value = 'one';
    select.dispatchEvent(new Event('change'));
    expect(previous.cancelled).toBe(true);
    http.expectOne((req) => req.url.endsWith('/one/catalog')).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos cargar');
    expect(element.querySelector('.empty')).toBeNull();
    element.querySelector<HTMLButtonElement>('main > .secondary')!.click();
    http.expectOne((req) => req.url.endsWith('/one/catalog')).flush({
      ...catalog, items: [], categories: [], pagination: { page: 1, pageSize: 10, total: 0 },
    });
    fixture.detectChanges();
    expect(element.querySelector('.empty')?.textContent).toContain('Aún no hay prendas ni servicios');
    expect(element.querySelector('[role="alert"]')).toBeNull();
    http.verify();
  });

  it('shows only configured workshop contact data and clears it when switching workshops', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PortalContact);
    fixture.detectChanges();
    http.expectOne('/api/client/workshops').flush(workshops);
    http.expectOne('/api/client/workshops/two/contact').flush({
      id: 'two', name: 'Segunda sastrería', phone: '+1 (809) 555-0100', email: 'contact@example.invalid',
      address: 'Dirección sintética', logoDataUrl: null,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.contact a[href="tel:+18095550100"]')).not.toBeNull();
    expect(element.querySelector('.contact a[href="mailto:contact@example.invalid"]')).not.toBeNull();
    expect(element.querySelector('.workshop-logo')).toBeNull();
    expect(element.querySelector('a[href*="wa.me"]')).toBeNull();
    const select = element.querySelector<HTMLSelectElement>('#client-workshop')!;
    select.value = 'one';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(element.querySelector('.contact')).toBeNull();
    http.expectOne('/api/client/workshops/one/contact').flush({
      id: 'one', name: 'Primera sastrería', phone: null, email: null, address: null, logoDataUrl: null,
    });
    fixture.detectChanges();
    expect(element.querySelector('.contact')?.textContent).toContain('todavía no ha configurado');
    expect(element.querySelector('.contact dl')).toBeNull();
    http.verify();
  });

  it('keeps an unconfigured workshop distinct from a contact load error and supports retry', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PortalContact);
    fixture.detectChanges();
    http.expectOne('/api/client/workshops').flush(workshops);
    http.expectOne('/api/client/workshops/two/contact').flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos cargar');
    expect(element.querySelector('.contact')).toBeNull();
    element.querySelector<HTMLButtonElement>('main > .secondary')!.click();
    http.expectOne('/api/client/workshops/two/contact').flush({
      id: 'two', name: 'Segunda sastrería', phone: 'Número no válido', email: null, address: null, logoDataUrl: null,
    });
    fixture.detectChanges();
    expect(element.querySelector('.contact')?.textContent).toContain('Número no válido');
    expect(element.querySelector('.contact a[href^="tel:"]')).toBeNull();
    http.verify();
  });
});
