import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';
import { Shell } from '../shell/shell';
import { environment } from '../../environments/environment';

interface AuditEvent {
  id: string;
  action: string;
  entityId: string;
  actorId: string;
  actorName: string;
  changedFields: string[];
  previousValue: number | boolean | null;
  nextValue: number | boolean | null;
  createdAt: string;
}

@Component({
  selector: 'app-audit-history',
  imports: [DatePipe, RouterLink, Shell, Pagination],
  template: `
    <app-shell><section class="audit" aria-labelledby="audit-title">
      <h1 id="audit-title">Auditoría</h1>
      <p>Actividad registrada de {{ workshop?.name }}. Incluye cambios de fichas y configuración fiscal desde su habilitación, y eventos existentes de correos, medidas, invitaciones, accesos, órdenes y operaciones financieras; no muestra toda la actividad histórica.</p>
      @if (!allowed) {
        <p role="alert">Solo el propietario o el encargado pueden consultar esta información.</p>
      } @else {
        @if (privacyEnabled) { <p><a routerLink="/solicitudes-privacidad">Consultar solicitudes de eliminación</a></p> }
        @if (loading()) { <p role="status">Cargando actividad…</p> }
        @if (error()) { <p class="error" role="alert">No pudimos consultar la actividad. <button type="button" (click)="load()">Reintentar</button></p> }
        @if (!loading() && !error()) {
          @if (events().length) {
            <ul class="event-list">
              @for (event of events(); track event.action + event.id) {
                <li>
                  <strong>{{ actionLabel(event.action) }}</strong>
                  <span>{{ event.createdAt | date:'dd/MM/yyyy, HH:mm':'-0400' }} · {{ event.actorName }}</span>
                  @if (event.changedFields.length) { <span>Campos: {{ fieldLabels(event.changedFields) }}</span> }
                  @if (event.action.startsWith('workshop.')) {
                    <span>Anterior: {{ settingValue(event.action, event.previousValue) }} · Nuevo: {{ settingValue(event.action, event.nextValue) }}</span>
                  }
                  @if (event.action.startsWith('customer.')) {
                    <a [routerLink]="['/clientes', event.entityId]">Ver ficha del cliente</a>
                  } @else if (event.action.startsWith('customer_portal.')) {
                    <a [routerLink]="['/clientes', event.entityId]">Ver ficha del cliente</a>
                  } @else if (event.action.startsWith('employee.')) {
                    <span>Empleado: {{ event.entityId }}</span>
                  }
                </li>
              }
            </ul>
          } @else { <p>Aún no hay actividad registrada de estos tipos.</p> }
        }
        @if (!error() && pagination()?.total) {
          <app-pagination [info]="pagination()" [busy]="loading()" label="Paginación de actividad" (change)="load($event)" />
        }
      }
    </section></app-shell>
  `,
  styles: [`
    :host { display: block; } h1, p { margin: 0; } h1 { font-size: clamp(24px, 2.1vw, 30px); }
    p { margin-top: 10px; color: #4c5659; } .error { color: #9c2020; }
    button, a { font: inherit; } button { cursor: pointer; } a { color: #005d74; }
    .event-list { display: grid; gap: 12px; max-width: 760px; padding: 0; margin: 24px 0; list-style: none; }
    li { display: grid; gap: 8px; padding: 18px; border: 1px solid #e2e9eb; border-radius: 9px;
      background: white; overflow-wrap: anywhere; } li span { color: #4c5659; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditHistory {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly allowed = this.workshop?.role === MembershipRole.Owner || this.workshop?.role === MembershipRole.Manager;
  protected readonly privacyEnabled = environment.privacyRequestsEnabled;
  protected readonly events = signal<AuditEvent[]>([]);
  protected readonly pagination = signal<PageInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);

  constructor() { if (this.allowed) this.load(); }

  protected load(page: PageRequest = this.pagination() ?? initialPage): void {
    if (!this.workshop || !this.allowed || this.loading()) return;
    this.error.set(false);
    this.loading.set(true);
    this.http.get<{ events: AuditEvent[]; pagination: PageInfo }>(`/api/workshops/${this.workshop.id}/audit-events`, {
      params: { page: page.page, pageSize: page.pageSize },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ events, pagination }) => { this.events.set(events); this.pagination.set(pagination); this.loading.set(false); },
      error: () => { this.loading.set(false); this.error.set(true); },
    });
  }

  protected actionLabel(action: string): string {
    const labels: Record<string, string> = {
      'customer.profile_updated': 'Ficha de cliente actualizada',
      'customer.email_change_requested': 'Cambio de correo solicitado',
      'customer.email_change_verified': 'Cambio de correo verificado',
      'customer.measurement_verified': 'Medidas verificadas',
      'customer.measurement_submitted': 'Medidas enviadas por el cliente',
      'customer_portal.suspended': 'Acceso de cliente suspendido',
      'customer_portal.reactivated': 'Acceso de cliente reactivado',
      'employee.granted': 'Acceso de empleado otorgado',
      'employee.removed': 'Acceso de empleado retirado',
      'customer_invitation.created': 'Invitación de cliente creada',
      'customer_invitation.accepted': 'Invitación de cliente aceptada',
      'customer_invitation.revoked': 'Invitación de cliente revocada',
      'team_invitation.created': 'Invitación de equipo creada',
      'team_invitation.accepted': 'Invitación de equipo aceptada',
      'team_invitation.revoked': 'Invitación de equipo revocada',
      'workshop.order_tax_settings_updated': 'Tasa fiscal de órdenes actualizada',
      'workshop.invoice_tax_settings_updated': 'Configuración de facturas actualizada',
      'order.status_changed': 'Estado de orden actualizado',
      'invoice.created': 'Factura creada',
      'invoice.updated': 'Factura actualizada',
      'invoice.issued': 'Factura emitida',
      'invoice.voided': 'Factura anulada',
      'payment.payment': 'Cobro registrado',
      'payment.refund': 'Devolución registrada',
      'expense.created': 'Gasto registrado',
      'inventory.receipt': 'Entrada de inventario registrada',
      'inventory.adjustment_in': 'Entrada de inventario ajustada',
      'inventory.adjustment_out': 'Salida de inventario registrada',
      'inventory.supplier_payment': 'Pago a proveedor registrado',
      'production_cost.created': 'Costo de producción registrado',
      'production_cost.reversed': 'Costo de producción corregido',
    };
    return labels[action] ?? action;
  }

  protected fieldLabels(fields: string[]): string {
    const labels: Record<string, string> = {
      name: 'nombre', phone: 'teléfono', address: 'dirección', kind: 'tipo',
      documentKind: 'tipo de documento', documentNumber: 'número de documento', contactAuthorized: 'autorización de contacto',
      itbisBasisPoints: 'tasa de ITBIS', allowInvoicesWithoutTax: 'facturas sin impuesto',
    };
    return fields.map((field) => labels[field] ?? field).join(', ');
  }

  protected settingValue(action: string, value: number | boolean | null): string {
    if (action === 'workshop.order_tax_settings_updated' && typeof value === 'number') {
      return `${(value / 100).toLocaleString('es-DO', { maximumFractionDigits: 2 })} %`;
    }
    if (typeof value === 'boolean') return value ? 'Permitidas' : 'No permitidas';
    return 'Sin definir';
  }
}
