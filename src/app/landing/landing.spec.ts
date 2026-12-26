import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { routes } from '../app.routes';
import { Access } from '../access/access';
import { MembershipRole } from '../auth/auth.service';

describe('Public landing and access navigation', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows illustrative DOP prices, official USD prices and annual savings without promising unavailable features', async () => {
    const harness = await RouterTestingHarness.create('/');
    const section = harness.routeNativeElement!.querySelector<HTMLElement>('#precios')!;
    const cards = section.querySelectorAll('article');
    expect(cards).toHaveLength(4);
    for (const [index, name, dop, usd] of [
      [0, 'Starter', 'DOP$1,550', 'US$25.00'],
      [1, 'Professional', 'DOP$3,100', 'US$50.00'],
      [2, 'Business', 'DOP$5,890', 'US$95.00'],
    ] as const) {
      expect(cards[index].textContent).toContain(name);
      expect(cards[index].textContent).toContain(dop);
      expect(cards[index].textContent).toContain(usd);
      expect(cards[index].querySelector('a')?.getAttribute('href')).toBe('#informacion');
    }
    expect(cards[3].textContent).toContain('Enterprise');
    expect(cards[3].textContent).toContain('Personalizado');
    expect(cards[1].textContent).toContain('RECOMENDADO');
    expect(cards[1].querySelector('a')?.classList.contains('primary')).toBe(true);
    expect(section.textContent).toContain('no es una cotización ni la tasa de PayPal');
    const annual = section.querySelector<HTMLInputElement>('input[value="annual"]')!;
    annual.checked = true;
    annual.dispatchEvent(new Event('change'));
    harness.detectChanges();
    for (const [index, dop, usd, savings] of [
      [0, 'DOP$15,500', 'US$250.00', 'US$50.00'],
      [1, 'DOP$31,000', 'US$500.00', 'US$100.00'],
      [2, 'DOP$58,900', 'US$950.00', 'US$190.00'],
    ] as const) {
      expect(cards[index].textContent).toContain(dop);
      expect(cards[index].textContent).toContain(usd);
      expect(cards[index].textContent).toContain(savings);
    }
    expect(section.textContent).toContain('diez mensualidades');
    expect(section.textContent).toContain('la contratación aún no están disponibles');
    expect(section.textContent).toContain('Las sucursales múltiples aún no están disponibles');
    cards[1].querySelector<HTMLAnchorElement>('a')!.click();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('.selected-plan')?.textContent).toContain('Professional (anual)');
    const fill = (id: string, value: string) => {
      const input = harness.routeNativeElement!.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-phone', '809-555-0101');
    fill('request-message', 'Deseo más información');
    harness.routeNativeElement!.querySelector('app-request-form form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    const request = http.expectOne('/api/public/requests');
    expect(request.request.body.message).toBe('Consulta sobre Professional (anual).\nDeseo más información');
    request.flush({ sent: true, confirmationSent: true });
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.selected-plan button')!.click();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('.selected-plan')).toBeNull();
  });

  it('opens publicly without an API session and keeps Google login on the access page', async () => {
    const harness = await RouterTestingHarness.create('/');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toContain('Cada puntada');
    const companyLink = page.querySelector<HTMLAnchorElement>('.site-footer a[href="https://kolectiv.com.do"]');
    expect(companyLink?.textContent).toBe('KOLECTIV');
    expect(page.querySelector('.site-footer')?.textContent).toContain('KOTAILOR © 2026');
    http.expectNone('/api/auth/me');
    const access = page.querySelector<HTMLAnchorElement>('.hero a[href="/acceso"]')!;
    const navigation = firstValueFrom(
      TestBed.inject(Router).events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    access.click();
    await navigation;
    await harness.fixture.whenStable();
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/acceso');
    expect(harness.routeNativeElement!.querySelector('a.google-button')?.getAttribute('href')).toBe(
      '/api/auth/google',
    );
    expect(harness.routeNativeElement!.querySelector('.google-mark')).not.toBeNull();
    const dialog = harness.routeNativeElement!.querySelector<HTMLDialogElement>('dialog')!;
    const showModal = vi.fn();
    dialog.showModal = showModal;
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.request-button')!.click();
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.querySelector('#request-workshop')).not.toBeNull();
    expect(harness.routeNativeElement!.querySelectorAll('#request-workshop')).toHaveLength(1);
  });

  it('preserves existing Google error callbacks to the root URL', async () => {
    const harness = await RouterTestingHarness.create('/?authError=cancelled');
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/acceso?authError=cancelled');
    expect(harness.routeNativeElement!.textContent).toContain('Cancelaste el acceso con Google');
  });

  it('shows the request form without a session when Google sign-in is denied', async () => {
    const harness = await RouterTestingHarness.create('/?authError=no_workshop');
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(TestBed.inject(Router).url).toBe('/acceso?authError=no_workshop');
    expect(page.querySelector('.inline-request #request-workshop')).not.toBeNull();
    expect(page.querySelector('dialog app-request-form')).toBeNull();
    expect(page.querySelector('a[href="/api/auth/google"]')?.textContent).toContain('otra cuenta');
    expect(page.textContent).not.toContain('Sesión iniciada');
  });

  it('shows the form when a previously authenticated session loses its workshop', async () => {
    const harness = await RouterTestingHarness.create('/acceso');
    http.expectOne('/api/auth/me').flush({ message: 'no_workshop' }, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('.inline-request #request-workshop')).not.toBeNull();
    expect(harness.routeNativeElement!.textContent).not.toContain('Sesión iniciada');
  });

  it('sends protected-page requests to login, not back to the public landing', async () => {
    const navigation = RouterTestingHarness.create('/inicio');
    await vi.waitFor(() => {
      http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    });
    const harness = await navigation;
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/acceso');
    expect(harness.routeNativeElement!.querySelector('a.google-button')).not.toBeNull();
  });

  it('shows the request form to an authenticated user without authorization and supports logout', async () => {
    const harness = await RouterTestingHarness.create('/acceso');
    http.expectOne('/api/auth/me').flush({
      user: { id: 'user-id', name: 'Test', email: 'test@example.invalid' },
      workshops: [], platformAdministrator: false, canCreateWorkshop: false,
    });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/acceso');
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain('aún no está asociada a una sastrería');
    expect(page.textContent).toContain('Sesión iniciada como Test');
    expect(page.querySelector('.inline-request #request-workshop')).not.toBeNull();
    expect(page.querySelectorAll('#request-workshop')).toHaveLength(1);
    expect(page.querySelector('dialog app-request-form')).toBeNull();
    expect(page.querySelector('a.google-button')).toBeNull();
    expect(page.querySelector('a[href="/portal"]')).not.toBeNull();

    page.querySelector<HTMLButtonElement>('.request-button')!.click();
    http.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(page.textContent).toContain('No pudimos cerrar la sesión');
    expect(page.querySelector('.inline-request #request-workshop')).not.toBeNull();

    page.querySelector<HTMLButtonElement>('.request-button')!.click();
    http.expectOne('/api/auth/logout').flush(null);
    harness.detectChanges();
    expect(page.querySelector('.inline-request')).toBeNull();
    expect(page.querySelector('a.google-button')).not.toBeNull();
    expect(page.querySelector('dialog #request-workshop')).not.toBeNull();
    expect(page.querySelectorAll('#request-workshop')).toHaveLength(1);
    expect(page.textContent).toContain('Cerraste tu sesión de forma segura');
  });

  it.each([
    { workshops: [{ id: 'workshop-id', name: 'Sastrería', role: MembershipRole.Owner }], platformAdministrator: false, canCreateWorkshop: false },
    { workshops: [], platformAdministrator: true, canCreateWorkshop: false },
    { workshops: [], platformAdministrator: false, canCreateWorkshop: true },
  ])('redirects authorized sessions to the workshop area', (permissions) => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Access);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({
      user: { id: 'user-id', name: 'Test', email: 'test@example.invalid' },
      ...permissions,
    });
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/inicio']);
    expect(fixture.nativeElement.querySelector('.inline-request')).toBeNull();
  });
});
