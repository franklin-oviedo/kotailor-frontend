import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router, UrlTree } from '@angular/router';
import { isObservable } from 'rxjs';
import { authGuard, workshopSelectionGuard } from '../auth/auth.guard';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Invitation } from './invitation';
import { ManageInvitations } from './manage-invitations';
import { InviteCustomer } from './invite-customer';
import { CreateWorkshop } from './create-workshop';
import { Shell } from '../shell/shell';

const user = { id: 'user-id', name: 'Test', email: 'test@example.invalid' };
const first = { id: 'first', name: 'Primera sastrería', role: MembershipRole.Owner };
const second = { id: 'second', name: 'Segunda sastrería', role: MembershipRole.Staff };

describe('Workshop selection', () => {
  it.each([
    { platformAdministrator: false, canCreateWorkshop: false, allowed: false },
    { platformAdministrator: true, canCreateWorkshop: false, allowed: true },
    { platformAdministrator: false, canCreateWorkshop: true, allowed: true },
  ])('checks authorization for users without a workshop: $platformAdministrator / $canCreateWorkshop', (scenario) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    for (const guard of [workshopSelectionGuard, authGuard]) {
      const result = TestBed.runInInjectionContext(() => guard(null!, null!));
      if (!isObservable(result)) throw new Error('Expected asynchronous guard');
      let destination: boolean | UrlTree | undefined;
      result.subscribe((value) => { if (typeof value === 'boolean' || value instanceof UrlTree) destination = value; });
      http.expectOne('/api/auth/me').flush({
        user, workshops: [], platformAdministrator: scenario.platformAdministrator,
        canCreateWorkshop: scenario.canCreateWorkshop,
      });
      if (scenario.allowed) {
        expect(destination).toBe(true);
      } else {
        expect(destination).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(destination as UrlTree)).toBe('/acceso');
      }
    }
    http.verify();
  });

  it('submits an authorized workshop creation form', () => {
    TestBed.configureTestingModule({
      imports: [CreateWorkshop],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CreateWorkshop);
    fixture.detectChanges();
    http.expectOne('/api/workshops/creation-permission').flush({ canCreate: true });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const name = element.querySelector<HTMLInputElement>('#workshop-name')!;
    name.value = 'Sastrería nueva';
    name.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    const created = http.expectOne('/api/workshops');
    expect(created.request.body).toEqual({ name: 'Sastrería nueva' });
    created.flush({ id: 'first' });
    http.expectOne('/api/auth/me').flush({ user, workshops: [first], platformAdministrator: false });
    http.verify();
  });

  it('restores the session before redirecting a multi-workshop user to selection', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const result = TestBed.runInInjectionContext(() => workshopSelectionGuard(null!, null!));
    if (!isObservable(result)) throw new Error('Expected asynchronous guard');
    let destination: boolean | UrlTree | undefined;
    result.subscribe((value) => { if (typeof value === 'boolean' || value instanceof UrlTree) destination = value; });
    http.expectOne('/api/auth/me').flush({ user, workshops: [first, second], platformAdministrator: false });
    expect(destination).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(destination as UrlTree)).toBe('/seleccionar-taller');
    http.verify();
  });

  it('only selects current memberships and clears a revoked selection', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const auth = TestBed.inject(AuthService);
    const http = TestBed.inject(HttpTestingController);
    auth.restore().subscribe();
    http.expectOne('/api/auth/me').flush({ user, workshops: [first, second], platformAdministrator: false });
    expect(auth.currentWorkshop()).toBeNull();
    expect(auth.selectWorkshop('foreign')).toBe(false);
    expect(auth.selectWorkshop('second')).toBe(true);
    expect(auth.currentWorkshop()).toEqual(second);
    auth.restore().subscribe();
    http.expectOne('/api/auth/me').flush({ user, workshops: [first], platformAdministrator: false });
    expect(auth.currentWorkshop()).toEqual(first);
    http.verify();
  });
});

describe('Invitation', () => {
  it.each([
    { linked: true, suspended: false, message: 'Ya puedes acceder al portal' },
    { linked: true, suspended: true, message: 'El acceso sigue suspendido' },
    { linked: false, suspended: false, message: 'no concede acceso al portal' },
  ])('explains the outcome of an email verification', ({ linked, suspended, message }) => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({ user, workshops: [], platformAdministrator: false });
    http.expectOne('/api/invitations/pending').flush({
      kind: 'customer_email_change', workshopName: 'Sastrería', expiresAt: '2027-01-01T00:00:00Z',
    });
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button')!.click();
    http.expectOne('/api/invitations/accept').flush({ kind: 'customer_email_change', workshopId: 'first', linked, suspended });
    if (linked && !suspended) {
      http.expectOne('/api/auth/me').flush({ user, workshops: [], platformAdministrator: false });
    } else {
      http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(message);
    http.verify();
  });

  it.each([
    { kind: 'administrator', path: '/api/auth/google' },
    { kind: 'customer', path: '/api/auth/google/client' },
  ])('stages the invitation and selects the appropriate Google login: $kind', ({ kind, path }) => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'test-token' } } },
      ],
    });

    const http = TestBed.inject(HttpTestingController);
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    expect(replace).toHaveBeenCalledWith('/invitacion');
    const staged = http.expectOne('/api/invitations/stage');
    expect(staged.request.body).toEqual({ token: 'test-token' });
    staged.flush({ staged: true, kind });
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a.button')?.getAttribute('href')).toBe(path);
    http.verify();
  });

  it('accepts a pending membership and selects the invited workshop', () => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({ user, workshops: [first], platformAdministrator: false });
    http.expectOne('/api/invitations/pending')
      .flush({ kind: 'workshop_member', workshopName: second.name, expiresAt: '2027-01-01T00:00:00Z' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    http.expectOne('/api/invitations/accept').flush({ kind: 'workshop_member', workshopId: second.id });
    http.expectOne('/api/auth/me').flush({ user, workshops: [first, second], platformAdministrator: false });
    expect(TestBed.inject(AuthService).currentWorkshop()).toEqual(second);
    expect(navigate).toHaveBeenCalledWith(['/inicio']);
    http.verify();
  });

  it('describes employee access and reports an existing different role', () => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({ user, workshops: [first], platformAdministrator: false });
    http.expectOne('/api/invitations/pending')
      .flush({ kind: 'workshop_member', role: 'staff', workshopName: second.name, expiresAt: '2027-01-01T00:00:00Z' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('colaborar como empleado');
    fixture.nativeElement.querySelector('button').click();
    http.expectOne('/api/invitations/accept').flush(
      { message: 'Existing membership has another role' }, { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('otro tipo de acceso');
    http.verify();
  });

  it('does not present acceptance when the invitation belongs to another account', () => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({ user, workshops: [], platformAdministrator: false });
    http.expectOne('/api/invitations/pending').flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('no está disponible');
    expect(fixture.nativeElement.textContent).toContain(user.email);
    expect(fixture.nativeElement.textContent).not.toContain('Aceptar invitación');
    http.verify();
  });

  it('distinguishes a server failure from an unavailable invitation', () => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'synthetic-token' } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/invitations/stage').flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('servidor');
    expect(fixture.nativeElement.textContent).not.toContain('ha vencido');
    http.verify();
  });

  it('explains when a membership invitation cannot be accepted because the plan is full', () => {
    TestBed.configureTestingModule({
      imports: [Invitation],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Invitation);
    fixture.detectChanges();
    http.expectOne('/api/auth/me').flush({ user, workshops: [first], platformAdministrator: false });
    http.expectOne('/api/invitations/pending')
      .flush({ kind: 'workshop_member', workshopName: second.name, expiresAt: '2027-01-01T00:00:00Z' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    http.expectOne('/api/invitations/accept').flush(
      { message: 'Workshop administrator limit reached' }, { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('límite de usuarios');
    expect(fixture.nativeElement.textContent).toContain('liberar un cupo');
    http.verify();
  });
});

describe('Manage invitations', () => {
  it('allows only platform support to create a workshop invitation without a selected workshop', () => {
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: [], platformAdministrator: true, canCreateWorkshop: false }),
          currentWorkshop: signal(null),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Consultar invitaciones de plataforma');
    const kind = element.querySelector<HTMLSelectElement>('#platform-kind')!;
    kind.value = 'create_workshop';
    kind.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const name = element.querySelector<HTMLInputElement>('#platform-workshop')!;
    name.value = 'Taller sintético';
    name.dispatchEvent(new Event('input'));
    const email = element.querySelector<HTMLInputElement>('#platform-email')!;
    email.value = 'creator@example.invalid';
    email.dispatchEvent(new Event('input'));
    email.closest('form')!.dispatchEvent(new Event('submit'));
    const request = http.expectOne('/api/admin/invitations');
    expect(request.request.body).toEqual({ kind: 'create_workshop', workshopName: 'Taller sintético', email: email.value });
    request.flush({ id: '11111111-1111-4111-8111-111111111111', link: 'http://localhost:4200/invitacion#token',
      expiresAt: '2027-01-01T00:00:00Z', delivery: 'not_confirmed' });
    fixture.detectChanges();
    expect(element.querySelector<HTMLTextAreaElement>('#platform-link')?.value).toContain('#token');
    expect(element.textContent).toContain('No pudimos confirmar el envío');
    expect(element.querySelector('#invite-email')).toBeNull();
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Generar y enviar nuevo enlace'))!.click();
    const renewed = http.expectOne('/api/admin/invitations/11111111-1111-4111-8111-111111111111/resend');
    expect(renewed.request.body).toEqual({});
    renewed.flush({ id: '22222222-2222-4222-8222-222222222222', link: 'http://localhost:4200/invitacion#new-token',
      expiresAt: '2027-01-01T00:00:00Z', delivery: 'accepted' });
    fixture.detectChanges();
    expect(element.querySelector<HTMLTextAreaElement>('#platform-link')?.value).toContain('#new-token');
    expect(element.textContent).toContain('Esto no confirma la entrega en el buzón');
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Consultar invitaciones de plataforma'))!.click();
    fixture.detectChanges();
    http.expectOne((req) => req.url === '/api/admin/invitations' && req.method === 'GET').flush({
      invitations: [{ id: '22222222-2222-4222-8222-222222222222', kind: 'workshop_member',
        email: 'creator@example.invalid', workshopName: 'Taller sintético', status: 'pending',
        createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z' }],
      pagination: { page: 1, total: 1 }, hasMore: false,
    });
    fixture.detectChanges();
    expect(element.querySelector('app-platform-invitation-history')?.textContent).toContain('Taller sintético');
    element.querySelector<HTMLButtonElement>('app-platform-invitation-history li button')!.click();
    http.expectOne('/api/admin/invitations/22222222-2222-4222-8222-222222222222/resend')
      .flush({ message: 'Unavailable' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    http.expectOne((req) => req.url === '/api/admin/invitations' && req.method === 'GET')
      .flush({ invitations: [], pagination: { page: 1, total: 0 }, hasMore: false });
    http.verify();
  });

  it('loads and filters the selected workshop history without showing stale results', () => {
    const currentWorkshop = signal(first);
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
          currentWorkshop,
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Consultar historial'))!.click();
    fixture.detectChanges();
    const firstRequest = http.expectOne((req) => req.url === '/api/workshops/first/invitations');
    const status = element.querySelector<HTMLSelectElement>('#history-status')!;
    status.value = 'inactive';
    status.dispatchEvent(new Event('change'));
    const filtered = http.expectOne((req) => req.url === '/api/workshops/first/invitations' && req.params.get('status') === 'inactive');
    firstRequest.flush({ invitations: [{
      id: 'old', kind: 'team', role: 'owner', email: 'old@example.invalid', customerId: null, status: 'pending',
      createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z',
    }], pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false });
    filtered.flush({ invitations: [{
      id: 'new', kind: 'customer', role: null, email: 'client@example.invalid', customerId: 'customer-id', status: 'inactive',
      delivery: 'not_confirmed', createdAt: '2027-01-01T04:00:00Z', expiresAt: '2027-01-08T04:00:00Z',
    }], pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false });
    fixture.detectChanges();
    expect(element.textContent).toContain('client@example.invalid');
    expect(element.textContent).not.toContain('old@example.invalid');
    expect(element.textContent).toContain('Vencida o reemplazada sin registro');
    expect(element.textContent).toContain('No confirmado');
    expect(element.querySelector<HTMLAnchorElement>('a[href*="cliente=customer-id"]')).not.toBeNull();
    currentWorkshop.set({ ...first, id: 'other', role: MembershipRole.Manager });
    fixture.detectChanges();
    http.expectOne((req) => req.url === '/api/workshops/other/invitations').flush(
      { invitations: [], pagination: { page: 1, pageSize: 10, total: 0 }, hasMore: false },
    );
    fixture.detectChanges();
    expect(element.textContent).not.toContain('client@example.invalid');
    expect(element.querySelector('#history-kind option[value="team"]')).toBeNull();
    http.verify();
  });

  it.each([
    { role: MembershipRole.Owner, platform: false, customer: true, administrator: true },
    { role: MembershipRole.Manager, platform: false, customer: true, administrator: false },
    { role: MembershipRole.Staff, platform: false, customer: false, administrator: false },
    { role: MembershipRole.Owner, platform: true, customer: true, administrator: true },
    { role: null, platform: true, customer: false, administrator: false },
  ])('shows the permitted invitation options: $role / $platform', ({ role, platform, customer, administrator }) => {
    const workshop = role ? { ...first, role } : null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: workshop ? [workshop] : [], platformAdministrator: platform, canCreateWorkshop: false }),
          currentWorkshop: signal(workshop),
        } },
      ],
    });
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(Boolean(element.querySelector('a[href="/invitar-cliente"]'))).toBe(customer);
    expect(Boolean(element.querySelector('a[href="/empleados"]'))).toBe(customer);
    expect(Boolean(element.querySelector('#invite-email'))).toBe(administrator);
    expect(Boolean(element.querySelector('#platform-email'))).toBe(platform);
    if (administrator) expect(element.textContent).toContain('La reserva de cupos para invitaciones pendientes depende de la versión habilitada');
  });

  it('explains when a workshop cannot issue an invitation because its plan is full', () => {
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
          currentWorkshop: signal(first),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const email = fixture.nativeElement.querySelector('#invite-email') as HTMLInputElement;
    email.value = 'recipient@example.invalid';
    email.dispatchEvent(new Event('input'));
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    http.expectOne('/api/workshops/first/administrator-invitations').flush(
      { message: 'Workshop administrator limit reached' }, { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('límite de usuarios');
    http.verify();
  });

  it('requires a valid email for a workshop invitation', () => {
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: [first], platformAdministrator: true, canCreateWorkshop: false }),
          currentWorkshop: signal(first),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const submit = () => element.querySelector('#invite-email')!.closest('form')!.dispatchEvent(new Event('submit'));
    submit();
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toBe('Completa un correo válido.');
    http.expectNone('/api/workshops/first/administrator-invitations');
    http.verify();
  });

  it('issues an employee invitation for the selected workshop', () => {
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
          currentWorkshop: signal(first),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const role = element.querySelector<HTMLSelectElement>('#invite-role')!;
    role.value = 'staff';
    role.dispatchEvent(new Event('change'));
    const email = element.querySelector<HTMLInputElement>('#invite-email')!;
    email.value = 'employee@example.invalid';
    email.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    const request = http.expectOne('/api/workshops/first/staff-invitations');
    expect(request.request.body).toEqual({ email: email.value, resend: true });
    request.flush({ link: 'http://localhost:4200/invitacion#token', expiresAt: '2027-01-01T00:00:00Z', delivery: 'accepted' });
    fixture.detectChanges();
    expect(element.querySelector<HTMLTextAreaElement>('#invitation-link')?.value).toContain('#token');
    expect(element.textContent).toContain('Esto no confirma la entrega en el buzón');
    http.verify();
  });

  it('invites only to the selected workshop even when the owner is also a platform administrator', () => {
    const session = signal({ user, workshops: [first], platformAdministrator: true, canCreateWorkshop: false });
    TestBed.configureTestingModule({
      imports: [ManageInvitations],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { session, currentWorkshop: () => first } },
      ],
    });

    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ManageInvitations);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const email = element.querySelector<HTMLInputElement>('#invite-email')!;
    expect(element.querySelector('#invite-workshop')).toBeNull();
    expect([...element.querySelectorAll<HTMLSelectElement>('#invite-role option')].map((option) => option.value))
      .toEqual(['owner', 'staff']);
    email.value = 'recipient@example.invalid';
    email.dispatchEvent(new Event('input'));
    email.closest('form')!.dispatchEvent(new Event('submit'));
    const request = http.expectOne('/api/workshops/first/administrator-invitations');
    expect(request.request.body).toEqual({ kind: 'authorize_creator', email: email.value, resend: true });
    request.flush({ link: 'http://localhost:4200/invitacion#token', expiresAt: '2027-01-01T00:00:00Z', delivery: 'not_confirmed' });
    fixture.detectChanges();
    expect(element.querySelector<HTMLTextAreaElement>('#invitation-link')?.value).toContain('#token');
    expect(element.textContent).toContain('No pudimos confirmar el envío');
    expect(element.textContent).toContain('compartir este manualmente');
    email.closest('form')!.dispatchEvent(new Event('submit'));
    http.expectOne('/api/workshops/first/administrator-invitations').flush({ user, workshops: [first] });
    fixture.detectChanges();
    expect(element.querySelector('#invitation-link')).toBeNull();
    expect(element.textContent).not.toContain('Invitación creada.');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No recibimos un enlace válido');
    email.closest('form')!.dispatchEvent(new Event('submit'));
    http.expectOne('/api/workshops/first/administrator-invitations')
      .flush({}, { status: 500, statusText: 'Server error' });
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos confirmar si se creó');
    http.verify();
  });
});

describe('Customer invitations', () => {
      it.each([
        { role: MembershipRole.Owner, platform: false, visible: true },
        { role: MembershipRole.Manager, platform: false, visible: true },
        { role: MembershipRole.Staff, platform: false, visible: false },
        { role: null, platform: false, visible: false },
        { role: MembershipRole.Owner, platform: true, visible: true },
        { role: null, platform: true, visible: false },
      ])('shows one invitation entry in both menus: $role / $platform', ({ role, platform, visible }) => {
        const workshop = role ? { ...first, role } : null;
        TestBed.configureTestingModule({
          providers: [
            provideRouter([]),
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: workshop ? [workshop] : [], platformAdministrator: platform, canCreateWorkshop: false }),
              currentWorkshop: signal(workshop),
            } },
          ],
        });
        const fixture = TestBed.createComponent(Shell);
        fixture.detectChanges();
        const link = (fixture.nativeElement as HTMLElement)
          .querySelector<HTMLAnchorElement>('.sidebar a[href="/administrar-invitaciones"]');
        expect(Boolean(link)).toBe(visible || platform);
        expect((fixture.nativeElement as HTMLElement).querySelector('.sidebar a[href="/empleados"]')).toBeNull();
        if (link) {
          expect(link.textContent).toContain('Invitaciones');
          expect(link.querySelector('img')?.getAttribute('src')).toContain('assets/invitation.svg');
        }
        const element = fixture.nativeElement as HTMLElement;
        element.querySelector<HTMLButtonElement>('.mobile-navigation button')!.click();
        fixture.detectChanges();
        expect(element.querySelectorAll('.mobile-more a[href="/administrar-invitaciones"]').length).toBe(visible || platform ? 1 : 0);
        expect(element.querySelector('.mobile-more a[href="/empleados"]')).toBeNull();
        expect(element.querySelector('.mobile-more a[href="/administrar-invitaciones"] img')).toBeNull();
        expect(element.querySelector('.mobile-more a[href="/invitar-cliente"]')).toBeNull();
        expect(element.querySelector('.mobile-more a[href="/portal/inicio"]')).toBeNull();
        if (visible) {
          expect(element.querySelector('.sidebar a[href="/auditoria"] img')?.getAttribute('src')).toContain('assets/audit.svg');
          expect(element.querySelector('.sidebar a[href="/reportes"] img')?.getAttribute('src')).toContain('assets/reports.svg');
        }
      });

      it('keeps invitations highlighted while managing employees', () => {
        TestBed.configureTestingModule({
          providers: [
            provideRouter([]),
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: signal(first),
            } },
          ],
        });
        vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/empleados');
        const fixture = TestBed.createComponent(Shell);
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        const invitationLink = element.querySelector<HTMLAnchorElement>('.sidebar a[href="/administrar-invitaciones"]')!;
        expect(invitationLink.classList.contains('active')).toBe(true);
        expect(invitationLink.hasAttribute('aria-current')).toBe(false);
        expect(element.querySelector('.mobile-navigation button')?.classList.contains('active')).toBe(true);
      });

      it('lets a manager generate an invitation for the selected workshop', () => {
        const manager = { ...first, role: MembershipRole.Manager };
        TestBed.configureTestingModule({
          imports: [InviteCustomer],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => 'customer-id' } } } },
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [manager], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: () => manager,
            } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(InviteCustomer);
        http.expectOne('/api/workshops/first/customers/customer-id')
          .flush({ id: 'customer-id', name: 'Cliente', email: 'recipient@example.invalid' });
        http.expectOne('/api/workshops/first/customers/customer-id/customer-invitations').flush({ pendingCount: 0 });
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        expect(element.querySelector('.invitations-page a[href="/administrar-invitaciones"]')?.textContent).toContain('Volver a invitaciones');
        expect(element.textContent).toContain('recipient@example.invalid');
        element.querySelector<HTMLButtonElement>('.invitations-page button')!.click();
        const request = http.expectOne('/api/workshops/first/customer-invitations');
        expect(request.request.body).toEqual({ customerId: 'customer-id' });
        request.flush({ link: 'http://localhost:4200/invitacion#token', expiresAt: '2027-01-01T00:00:00Z', delivery: 'not_confirmed' });
        http.expectOne('/api/workshops/first/customers/customer-id/customer-invitations').flush({ pendingCount: 1 });
        fixture.detectChanges();
        expect(element.querySelector<HTMLTextAreaElement>('#customer-link')?.value).toContain('#token');
        expect(element.textContent).toContain('No pudimos confirmar el envío');
        expect(element.textContent).toContain('se revocarán los anteriores pendientes');
        element.querySelector<HTMLButtonElement>('.invitations-page button')!.click();
        const renewed = http.expectOne('/api/workshops/first/customer-invitations');
        expect(renewed.request.body).toEqual({ customerId: 'customer-id', resend: true });
        renewed.flush({ link: 'undefined', expiresAt: '2027-01-01T00:00:00Z' });
        http.expectOne('/api/workshops/first/customers/customer-id/customer-invitations').flush({ pendingCount: 1 });
        fixture.detectChanges();
        expect(element.querySelector('#customer-link')).toBeNull();
        expect(element.textContent).not.toContain('Invitación creada.');
        expect(element.querySelector('[role="alert"]')?.textContent).toContain('No recibimos un enlace válido');
        element.querySelector<HTMLButtonElement>('.invitations-page button')!.click();
        http.expectOne('/api/workshops/first/customer-invitations')
          .flush({}, { status: 500, statusText: 'Server error' });
        http.expectOne('/api/workshops/first/customers/customer-id/customer-invitations').flush({ pendingCount: 1 });
        fixture.detectChanges();
        expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos confirmar si se creó');
        http.verify();
      });

      it('confirms revocation and refreshes the pending invitations without disabling an active access', () => {
        TestBed.configureTestingModule({
          imports: [InviteCustomer],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => 'customer-id' } } } },
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: () => first,
            } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(InviteCustomer);
        const url = '/api/workshops/first/customers/customer-id/customer-invitations';
        http.expectOne('/api/workshops/first/customers/customer-id')
          .flush({ id: 'customer-id', name: 'Cliente', email: 'recipient@example.invalid' });
        http.expectOne(url).flush({ pendingCount: 2 });
        http.expectOne('/api/workshops/first/customers/customer-id/portal-access').flush({ status: 'NOT_LINKED' });
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        const dialog = element.querySelector<HTMLDialogElement>('dialog[aria-labelledby="revoke-title"]')!;
        dialog.showModal = vi.fn();
        dialog.close = vi.fn();
        const revokeButton = [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Revocar invitaciones pendientes'))!;
        expect(element.textContent).toContain('2 invitaciones pendientes');
        revokeButton.click();
        expect(dialog.showModal).toHaveBeenCalledOnce();
        expect(dialog.textContent).toContain('Esto no desactiva un acceso ya vinculado');
        http.expectNone(`${url}/revoke`);
        [...dialog.querySelectorAll('button')].find((button) => button.textContent?.includes('Confirmar'))!.click();
        const revoke = http.expectOne(`${url}/revoke`);
        expect(revoke.request.body).toEqual({});
        revoke.flush({ revoked: 2 });
        http.expectOne(url).flush({ pendingCount: 0 });
        fixture.detectChanges();
        expect(element.textContent).toContain('Invitaciones pendientes revocadas.');
        expect(element.textContent).toContain('0 invitaciones pendientes');
        expect([...element.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Revocar invitaciones pendientes')).toBe(false);
        http.verify();
      });

      it('shows uncertain revocation and invalid status errors rather than claiming success', () => {
        TestBed.configureTestingModule({
          imports: [InviteCustomer],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => 'customer-id' } } } },
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: () => first,
            } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(InviteCustomer);
        const url = '/api/workshops/first/customers/customer-id/customer-invitations';
        http.expectOne('/api/workshops/first/customers/customer-id')
          .flush({ id: 'customer-id', name: 'Cliente', email: 'recipient@example.invalid' });
        http.expectOne(url).flush({ pendingCount: 1 });
        http.expectOne('/api/workshops/first/customers/customer-id/portal-access').flush({ status: 'NOT_LINKED' });
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        const dialog = element.querySelector<HTMLDialogElement>('dialog[aria-labelledby="revoke-title"]')!;
        dialog.close = vi.fn();
        [...dialog.querySelectorAll('button')].find((button) => button.textContent?.includes('Confirmar'))!.click();
        http.expectOne(`${url}/revoke`).flush(null, { status: 500, statusText: 'Error' });
        http.expectOne(url).flush(null);
        fixture.detectChanges();
        expect(element.textContent).toContain('La respuesta del estado de invitaciones no es válida');
        expect(element.textContent).toContain('No pudimos consultar las invitaciones pendientes');
        expect(element.textContent).toContain('No pudimos confirmar la revocación');
        expect(element.textContent).not.toContain('Invitaciones pendientes revocadas.');
        [...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Reintentar')!.click();
        http.expectOne(url).flush({ pendingCount: 0 });
        fixture.detectChanges();
        expect(element.textContent).not.toContain('La respuesta del estado de invitaciones no es válida');
        http.verify();
      });

      it('confirms portal suspension and refreshes the access state for the owner', () => {
        TestBed.configureTestingModule({
          imports: [InviteCustomer],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => 'customer-id' } } } },
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [first], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: () => first,
            } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(InviteCustomer);
        const url = '/api/workshops/first/customers/customer-id/portal-access';
        http.expectOne('/api/workshops/first/customers/customer-id')
          .flush({ id: 'customer-id', name: 'Cliente', email: 'recipient@example.invalid' });
        http.expectOne('/api/workshops/first/customers/customer-id/customer-invitations').flush({ pendingCount:  0 });
        http.expectOne(url).flush({ status: 'ACTIVE' });
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        const dialog = element.querySelector<HTMLDialogElement>('dialog[aria-labelledby="access-dialog-title"]')!;
        dialog.showModal = vi.fn();
        dialog.close = vi.fn();
        [...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Suspender acceso')!.click();
        expect(dialog.showModal).toHaveBeenCalledOnce();
        expect(dialog.textContent).toContain('incluso las de otras sastrerías');
        http.expectNone(`${url}/suspend`);
        [...dialog.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Confirmar')!.click();
        http.expectOne(`${url}/suspend`).flush({ status: 'SUSPENDED' });
        http.expectOne(url).flush({ status: 'SUSPENDED' });
        fixture.detectChanges();
        expect(element.textContent).toContain('Estado: Suspendido');
        expect(element.textContent).toContain('Acceso suspendido.');
        expect(element.textContent).toContain('Reactivar acceso');
        http.verify();
      });

      it('accepts only the customer record selected by the workshop', () => {
        TestBed.configureTestingModule({
          imports: [Invitation],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(Invitation);
        fixture.detectChanges();
        http.expectOne('/api/auth/me').flush({ user, workshops: [], platformAdministrator: false });
        http.expectOne('/api/invitations/pending').flush({
          kind: 'customer', workshopName: 'Sastrería', alreadyLinked: false,
        });
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        expect(element.querySelector('input')).toBeNull();
        element.querySelector<HTMLButtonElement>('button')!.click();
        const request = http.expectOne('/api/invitations/accept');
        expect(request.request.body).toEqual({});
        request.flush({ kind: 'customer', workshopId: 'first', customerId: 'existing-id' });
        http.expectOne('/api/auth/me').flush({ user, workshops: [], platformAdministrator: false });
        fixture.detectChanges();
        expect(element.textContent).toContain('Tu cuenta está vinculada');
        expect(element.querySelector<HTMLAnchorElement>('a.button')?.getAttribute('href')).toBe('/portal/inicio');
        http.verify();
      });

      it('directs the issuer to select a customer when no record is specified', () => {
        const manager = { ...first, role: MembershipRole.Manager };
        TestBed.configureTestingModule({
          imports: [InviteCustomer],
          providers: [
            provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
            { provide: AuthService, useValue: {
              session: signal({ user, workshops: [manager], platformAdministrator: false, canCreateWorkshop: false }),
              currentWorkshop: () => manager,
            } },
          ],
        });
        const http = TestBed.inject(HttpTestingController);
        const fixture = TestBed.createComponent(InviteCustomer);
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        expect(element.querySelector('a[href="/clientes"]')).not.toBeNull();
        http.expectNone('/api/workshops/first/customer-invitations');
        http.verify();
      });
    });
