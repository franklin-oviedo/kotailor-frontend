import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import { Landing } from './landing';

describe('Landing subscription catalog', () => {
  const plans = [
    { code: 'starter', monthlyUsdCents: 2900, annualUsdCents: 27000, administratorLimit: 2, monthlyOrderLimit: 50 },
    { code: 'professional', monthlyUsdCents: 5000, annualUsdCents: 50000, administratorLimit: 5, monthlyOrderLimit: 200 },
    { code: 'business', monthlyUsdCents: 9500, annualUsdCents: 95000, administratorLimit: 15, monthlyOrderLimit: 500 },
    { code: 'enterprise', monthlyUsdCents: null, annualUsdCents: null, administratorLimit: null, monthlyOrderLimit: null },
  ];
  beforeEach(() => {
    environment.subscriptionCatalogEnabled = true;
    TestBed.configureTestingModule({ imports: [Landing], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  });
  afterEach(() => { environment.subscriptionCatalogEnabled = false; });

  it('uses the backend catalog rather than the illustrative static values', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Consultando planes');
    expect(fixture.nativeElement.textContent).not.toContain('Starter permite actualmente');
    http.expectOne('/api/subscription-plans').flush({ plans });
    fixture.detectChanges();
    const pricing = (fixture.nativeElement as HTMLElement).querySelector('#precios')!;
    expect(pricing.textContent).toContain('US$29.00');
    expect(pricing.textContent).not.toContain('US$25.00');
    expect(pricing.textContent).not.toContain('ahorra dos meses');
    expect(pricing.textContent).not.toContain('diez mensualidades');
    expect(pricing.textContent).toContain('Starter permite actualmente hasta 2 usuarios internos, incluido el propietario.');
    http.verify();
  });

  it('shows an error instead of stale prices and permits retry', () => {
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    http.expectOne('/api/subscription-plans').flush(null);
    fixture.detectChanges();
    const pricing = (fixture.nativeElement as HTMLElement).querySelector('#precios')!;
    expect(pricing.querySelector('[role=alert]')?.textContent).toContain('No pudimos consultar');
    expect(pricing.textContent).not.toContain('US$25.00');
    expect(pricing.textContent).not.toContain('Starter permite actualmente');
    pricing.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    http.expectOne('/api/subscription-plans').flush({ plans });
    fixture.detectChanges();
    expect(pricing.textContent).toContain('US$29.00');
    http.verify();
  });
});
