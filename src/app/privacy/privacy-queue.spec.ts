import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { PrivacyQueue } from './privacy-queue';

describe('PrivacyQueue', () => {
  const url = '/api/workshops/workshop/deletion-requests?page=1&pageSize=10';
  const item = { id: 'request', customerId: 'customer', customerName: 'Cliente de prueba', requestedByName: 'Persona',
    status: 'REQUESTED', channel: 'portal', identityVerified: false, createdAt: '2027-01-01T04:00:00Z' };
  const result = (record = item) => ({ requests: [record], pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false });

  function setup(role: MembershipRole) {
    const workshop = { id: 'workshop', name: 'Taller de prueba', role };
    TestBed.configureTestingModule({
      imports: [PrivacyQueue],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), {
        provide: AuthService,
        useValue: { currentWorkshop: signal(workshop), session: signal({ user: { name: 'Persona' }, workshops: [workshop] }) },
      }],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PrivacyQueue);
    fixture.detectChanges();
    return { fixture, http };
  }

  function button(element: HTMLElement, label: string): HTMLButtonElement {
    return Array.from(element.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!;
  }

  it('starts review and requires explicit confirmation before recording identity verification', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    http.expectOne(url).flush(result());
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('no elimina datos');
    expect(element.querySelector('a[href="/clientes/customer"]')).not.toBeNull();
    button(element, 'Consultar referencias').click();
    http.expectOne('/api/workshops/workshop/deletion-requests/request/references').flush({
      customerId: 'customer', identityVerified: false, activeHolds: 1, orders: 2, invoices: 1, appointments: 0,
      verifiedMeasurements: 1, measurementDrafts: 0, measurementSubmissions: 0, invitations: 0,
      emailChanges: 0, portalAccessEvents: 0, linkedAccounts: 1,
    });
    fixture.detectChanges();
    expect(element.textContent).toContain('Bloqueos activos: 1');
    expect(element.textContent).toContain('no autoriza la eliminación');
    button(element, 'Iniciar revisión').click();
    http.expectOne('/api/workshops/workshop/deletion-requests/request/review').flush({ status: 'UNDER_REVIEW' });
    http.expectOne(url).flush(result({ ...item, status: 'UNDER_REVIEW' }));
    fixture.detectChanges();
    button(element, 'Registrar identidad verificada').click();
    fixture.detectChanges();
    expect(button(element, 'Registrar verificación').disabled).toBe(true);
    const confirmation = element.querySelector<HTMLInputElement>('.confirmation input')!;
    confirmation.checked = true;
    confirmation.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    button(element, 'Registrar verificación').click();
    const verification = http.expectOne('/api/workshops/workshop/deletion-requests/request/identity-attestation');
    expect(verification.request.body).toEqual({ confirmed: true });
    verification.flush({ status: 'UNDER_REVIEW', identityVerified: true });
    http.expectOne(url).flush(result({ ...item, status: 'UNDER_REVIEW', identityVerified: true }));
    fixture.detectChanges();
    expect(element.textContent).toContain('Identidad registrada como verificada');
    http.verify();
  });

  it('does not request the queue for an employee', () => {
    const { fixture, http } = setup(MembershipRole.Staff);
    expect(fixture.nativeElement.textContent).toContain('Solo el propietario o el encargado');
    http.expectNone(url);
    http.verify();
  });

  it('retries an uncertain decision with the same operation and displays the recorded outcome', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    const underReview = { ...item, status: 'UNDER_REVIEW', identityVerified: true };
    http.expectOne(url).flush(result(underReview));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    button(element, 'Bloquear solicitud').click();
    fixture.detectChanges();
    button(element, 'Confirmar decisión').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Indica un motivo');
    const reason = element.querySelector<HTMLTextAreaElement>('textarea')!;
    reason.value = 'Bloqueo sintético';
    reason.dispatchEvent(new Event('input'));
    button(element, 'Confirmar decisión').click();
    const attempt = http.expectOne('/api/workshops/workshop/deletion-requests/request/decisions');
    const body = attempt.request.body;
    expect(body).toMatchObject({ outcome: 'BLOCKED', reason: 'Bloqueo sintético' });
    attempt.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(button(element, 'Cancelar').disabled).toBe(true);
    button(element, 'Confirmar decisión').click();
    const retry = http.expectOne('/api/workshops/workshop/deletion-requests/request/decisions');
    expect(retry.request.body).toEqual(body);
    retry.flush({ id: 'decision', outcome: 'BLOCKED' });
    const blocked = { ...underReview, status: 'BLOCKED',
      latestDecision: { outcome: 'BLOCKED', reason: 'Bloqueo sintético', actorName: 'Responsable',
        createdAt: '2027-01-01T04:00:00Z' } };
    http.expectOne(url).flush(result(blocked));
    fixture.detectChanges();
    expect(element.textContent).toContain('Motivo: Bloqueo sintético');
    expect(element.textContent).toContain('No se eliminaron datos');
    expect(button(element, 'Reanudar revisión')).toBeTruthy();
    http.verify();
  });

  it('surfaces loading errors and allows retrying', () => {
    const { fixture, http } = setup(MembershipRole.Owner);
    http.expectOne(url).error(new ProgressEvent('error'));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos consultar');
    button(element, 'Reintentar').click();
    http.expectOne(url).flush({ requests: [], pagination: { page: 1, pageSize: 10, total: 0 }, hasMore: false });
    fixture.detectChanges();
    expect(element.textContent).toContain('No hay solicitudes registradas');
    http.verify();
  });
});
