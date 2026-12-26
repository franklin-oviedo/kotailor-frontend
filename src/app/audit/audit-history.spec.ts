import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { AuditHistory } from './audit-history';

describe('AuditHistory', () => {
  function setup(role: MembershipRole) {
    const workshop = { id: 'workshop', name: 'Taller de prueba', role };
    TestBed.configureTestingModule({
      imports: [AuditHistory],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          currentWorkshop: signal(workshop),
          session: signal({ user: { id: 'user', name: 'Persona', email: 'user@example.invalid' }, workshops: [workshop] }),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AuditHistory);
    fixture.detectChanges();
    return { fixture, http };
  }

  it('shows recorded changes to a manager without exposing field values', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: [{ id: 'event', action: 'customer.profile_updated', entityId: 'customer', actorId: 'user',
        actorName: 'Persona de prueba', changedFields: ['name', 'phone'], createdAt: '2027-01-01T04:00:00Z' }],
      pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Ficha de cliente actualizada');
    expect(element.textContent).toContain('nombre, teléfono');
    expect(element.querySelector('a[href="/clientes/customer"]')).not.toBeNull();
    http.verify();
  });

  it('does not request audit history for an employee', () => {
    const { fixture, http } = setup(MembershipRole.Staff);
    expect(fixture.nativeElement.textContent).toContain('Solo el propietario o el encargado');
    http.expectNone('/api/workshops/workshop/audit-events?page=1&pageSize=10');
    http.verify();
  });

  it('displays the previous and new tax settings without treating an undefined rate as zero', () => {
    const { fixture, http } = setup(MembershipRole.Owner);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: [{ id: 'tax', action: 'workshop.order_tax_settings_updated', entityId: 'workshop', actorId: 'user',
        actorName: 'Persona', changedFields: ['itbisBasisPoints'], previousValue: null, nextValue: 1800,
        createdAt: '2027-01-01T04:00:00Z' }],
      pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Anterior: Sin definir');
    expect(fixture.nativeElement.textContent).toContain('Nuevo: 18 %');
    http.verify();
  });

  it('identifies invitation events without displaying a recipient or link', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: [{ id: 'invite', action: 'team_invitation.accepted', entityId: 'invitation', actorId: 'user',
        actorName: 'Persona', changedFields: [], previousValue: null, nextValue: null, createdAt: '2027-01-01T04:00:00Z' }],
      pagination: { page: 1, pageSize: 10, total: 1 }, hasMore: false,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Invitación de equipo aceptada');
    expect(element.querySelector('.event-list a')).toBeNull();
    http.verify();
  });

  it('labels operational activity without displaying transaction details', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: ['order.status_changed', 'invoice.issued', 'payment.refund', 'expense.created',
        'inventory.adjustment_out', 'production_cost.reversed'].map((action) => ({
        id: action, action, entityId: 'record', actorId: 'user', actorName: 'Persona',
        changedFields: [], previousValue: null, nextValue: null, createdAt: '2027-01-01T04:00:00Z',
      })),
      pagination: { page: 1, pageSize: 10, total: 6 }, hasMore: false,
    });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    for (const label of ['Estado de orden actualizado', 'Factura emitida', 'Devolución registrada',
      'Gasto registrado', 'Salida de inventario registrada', 'Costo de producción corregido']) {
      expect(text).toContain(label);
    }
    http.verify();
  });

  it('links email and measurement events to the customer without displaying their contents', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: ['customer.email_change_requested', 'customer.email_change_verified',
        'customer.measurement_submitted', 'customer.measurement_verified'].map((action) => ({
        id: action, action, entityId: 'customer', actorId: 'user', actorName: 'Persona',
        changedFields: [], previousValue: null, nextValue: null, createdAt: '2027-01-01T04:00:00Z',
      })),
      pagination: { page: 1, pageSize: 10, total: 4 }, hasMore: false,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    for (const label of ['Cambio de correo solicitado', 'Cambio de correo verificado',
      'Medidas enviadas por el cliente', 'Medidas verificadas']) {
      expect(element.textContent).toContain(label);
    }
    expect(element.querySelectorAll('a[href="/clientes/customer"]')).toHaveLength(4);
    http.verify();
  });

  it('allows retrying a failed request', () => {
    const { fixture, http } = setup(MembershipRole.Owner);
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').error(new ProgressEvent('error'));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('No pudimos consultar');
    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne('/api/workshops/workshop/audit-events?page=1&pageSize=10').flush({
      events: [], pagination: { page: 1, pageSize: 10, total: 0 }, hasMore: false,
    });
    fixture.detectChanges();
    expect(element.textContent).toContain('Aún no hay actividad registrada');
    http.verify();
  });
});
