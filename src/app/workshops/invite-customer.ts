import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';
import { isIssuedInvitation, IssuedInvitation } from './issued-invitation';

@Component({
  selector: 'app-invite-customer',
  imports: [RouterLink, Shell],
  template: `
    <app-shell><div class="page invitations-page">
      <section class="card" aria-labelledby="title">
        <h1 id="title">Invitar cliente</h1>
        @if (workshop && (workshop.role === roles.Owner || workshop.role === roles.Manager)) {
          <p class="intro">Invita a un cliente a vincularse con {{ workshop.name }}.</p>
          @if (!customerId) {
            <p>Selecciona la ficha del cliente y utiliza la opción «Invitar al portal».</p>
            <a class="button secondary" routerLink="/clientes">Seleccionar cliente</a>
          } @else if (loading()) {
            <p role="status">Cargando ficha…</p>
          } @else if (customer(); as selected) {
            <p><strong>{{ selected.name }}</strong></p>
            @if (selected.email) {
              <p>Correo de Google: {{ selected.email }}</p>
              <p class="help">El enlace solo vincula esta ficha. Consulta su vencimiento en el historial de invitaciones.</p>
              @if (pendingCount()) { <p class="help">Al generar un nuevo enlace se revocarán los anteriores pendientes de esta ficha.</p> }
              <button type="button" [disabled]="saving() || revoking() || statusLoading() || pendingCount() === null" (click)="issue()">{{ saving() ? 'Generando…' : pendingCount() ? 'Generar nuevo enlace' : 'Generar invitación' }}</button>
            } @else {
              <p class="message" role="alert">La ficha necesita un correo válido para recibir una invitación.</p>
            }
            <section class="invitation-section" aria-labelledby="pending-title">
              <h2 id="pending-title">Invitaciones pendientes</h2>
              @if (statusLoading()) {
                <p role="status">Consultando invitaciones…</p>
              } @else if (pendingCount() !== null) {
                <p>{{ pendingCount() }} {{ pendingCount() === 1 ? 'invitación pendiente' : 'invitaciones pendientes' }} para esta ficha.</p>
                @if (pendingCount()! > 0) {
                  <button type="button" class="secondary" [disabled]="saving() || revoking()" (click)="revokeDialog.showModal()">Revocar invitaciones pendientes</button>
                }
              } @else {
                <p role="alert">No pudimos consultar las invitaciones pendientes. {{ statusError() }}</p>
                <button type="button" class="secondary" (click)="loadStatus()">Reintentar</button>
              }
            </section>
            @if (workshop.role === roles.Owner) {
              <section class="invitation-section" aria-labelledby="access-title">
                <h2 id="access-title">Acceso al portal</h2>
                @if (accessLoading()) {
                  <p role="status">Consultando acceso…</p>
                } @else if (accessStatus() === 'NOT_LINKED') {
                  <p>Este cliente todavía no tiene una cuenta vinculada.</p>
                } @else if (accessStatus(); as status) {
                  <p>Estado: {{ status === 'ACTIVE' ? 'Activo' : 'Suspendido' }}</p>
                  <button type="button" class="secondary" [disabled]="accessSaving()" (click)="accessDialog.showModal()">
                    {{ status === 'ACTIVE' ? 'Suspender acceso' : 'Reactivar acceso' }}
                  </button>
                } @else {
                  <p role="alert">No pudimos consultar el acceso al portal.</p>
                  <button type="button" class="secondary" (click)="loadAccess()">Reintentar</button>
                }
              </section>
              <dialog #accessDialog aria-labelledby="access-dialog-title" aria-describedby="access-dialog-description">
                <h2 id="access-dialog-title">{{ accessStatus() === 'ACTIVE' ? 'Suspender acceso' : 'Reactivar acceso' }}</h2>
                <p id="access-dialog-description">
                  @if (accessStatus() === 'ACTIVE') {
                    Se cerrarán todas las sesiones del portal de esta persona, incluso las de otras sastrerías. Sus datos y borradores se conservan.
                  } @else {
                    Se restaurará el acceso de la identidad vinculada a esta sastrería.
                  }
                </p>
                <div class="actions">
                  <button type="button" class="secondary" autofocus (click)="accessDialog.close()">Cancelar</button>
                  <button type="button" [disabled]="accessSaving()" (click)="changeAccess(); accessDialog.close()">Confirmar</button>
                </div>
              </dialog>
            }
            <dialog #revokeDialog aria-labelledby="revoke-title" aria-describedby="revoke-description">
              <h2 id="revoke-title">Revocar invitaciones pendientes</h2>
              <p id="revoke-description">Los enlaces pendientes de esta ficha dejarán de funcionar. Esto no desactiva un acceso ya vinculado.</p>
              <div class="actions">
                <button type="button" class="secondary" autofocus (click)="revokeDialog.close()">Cancelar</button>
                <button type="button" [disabled]="revoking()" (click)="revoke(); revokeDialog.close()">Confirmar revocación</button>
              </div>
            </dialog>
          }
          @if (invitation(); as issued) {
            <div class="stack">
              @if (issued.delivery === 'accepted') {
                <p class="success" role="status">Zoho aceptó el envío. Esto no confirma la entrega en el buzón.</p>
              } @else if (issued.delivery === 'not_confirmed') {
                <p class="message" role="alert">No pudimos confirmar el envío. Puedes generar un nuevo enlace para reintentar o compartir este manualmente.</p>
              } @else {
                <p class="success" role="status">Invitación creada. Copia el enlace antes de salir.</p>
              }
              <label for="customer-link">Enlace de invitación</label>
              <textarea #link id="customer-link" class="link-box" readonly rows="3" [value]="issued.link" (focus)="link.select()"></textarea>
              <p class="help">Si lo compartes, hazlo de forma segura y solo con la persona invitada.</p>
            </div>
          }
        } @else {
          <p class="intro">Necesitas administrar la sastrería seleccionada para invitar clientes.</p>
        }
        @if (error()) { <p class="message" role="alert">{{ error() }}</p> }
        @if (notice()) { <p class="success" role="status">{{ notice() }}</p> }
        <div class="actions"><a routerLink="/administrar-invitaciones">Volver a invitaciones</a></div>
      </section>
    </div></app-shell>
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteCustomer {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly roles = MembershipRole;
  protected readonly customerId = this.route.snapshot.queryParamMap.get('cliente');
  protected readonly customer = signal<{ id: string; name: string; email: string | null } | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly revoking = signal(false);
  protected readonly statusLoading = signal(false);
  protected readonly pendingCount = signal<number | null>(null);
  protected readonly statusError = signal('');
  protected readonly accessStatus = signal<'NOT_LINKED' | 'ACTIVE' | 'SUSPENDED' | null>(null);
  protected readonly accessLoading = signal(false);
  protected readonly accessSaving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly invitation = signal<IssuedInvitation | null>(null);

  constructor() {
    if (this.customerId && this.workshop && (this.workshop.role === MembershipRole.Owner || this.workshop.role === MembershipRole.Manager)) {
      this.loading.set(true);
      this.http.get<{ id: string; name: string; email: string | null }>(
        `/api/workshops/${this.workshop.id}/customers/${encodeURIComponent(this.customerId)}`,
      ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (customer) => {
          this.customer.set(customer);
          this.loading.set(false);
          this.loadStatus();
          if (this.workshop?.role === MembershipRole.Owner) this.loadAccess();
        },
        error: () => { this.error.set('No pudimos cargar la ficha de este cliente.'); this.loading.set(false); },
      });
    }
  }

  private get invitationsUrl(): string {
    return `/api/workshops/${this.workshop!.id}/customers/${encodeURIComponent(this.customerId!)}/customer-invitations`;
  }

  protected loadStatus(): void {
    if (!this.workshop || !this.customerId || this.statusLoading()) return;
    this.statusLoading.set(true);
    this.statusError.set('');
    this.http.get<unknown>(this.invitationsUrl)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (status) => {
          this.statusLoading.set(false);
          const count = typeof status === 'object' && status !== null && 'pendingCount' in status ? status.pendingCount : undefined;
          if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
            this.pendingCount.set(null);
            this.statusError.set('La respuesta del estado de invitaciones no es válida.');
            return;
          }
          this.pendingCount.set(count);
        },
        error: () => { this.statusLoading.set(false); this.pendingCount.set(null); },
      });
  }

  protected loadAccess(): void {
    if (!this.workshop || !this.customerId || this.workshop.role !== MembershipRole.Owner || this.accessLoading()) return;
    this.accessLoading.set(true);
    this.http.get<unknown>(`/api/workshops/${this.workshop.id}/customers/${encodeURIComponent(this.customerId)}/portal-access`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (response) => {
          this.accessLoading.set(false);
          const status = typeof response === 'object' && response !== null && 'status' in response ? response.status : undefined;
          this.accessStatus.set(status === 'NOT_LINKED' || status === 'ACTIVE' || status === 'SUSPENDED' ? status : null);
        },
        error: () => { this.accessLoading.set(false); this.accessStatus.set(null); },
      });
  }

  protected changeAccess(): void {
    if (!this.workshop || !this.customerId || this.accessSaving() || this.workshop.role !== MembershipRole.Owner) return;
    const status = this.accessStatus();
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') return;
    const action = status === 'ACTIVE' ? 'suspend' : 'reactivate';
    this.accessSaving.set(true);
    this.error.set('');
    this.notice.set('');
    this.http.post<unknown>(`/api/workshops/${this.workshop.id}/customers/${encodeURIComponent(this.customerId)}/portal-access/${action}`, {})
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.accessSaving.set(false);
          const expected = action === 'suspend' ? 'SUSPENDED' : 'ACTIVE';
          if (typeof result === 'object' && result !== null && 'status' in result && result.status === expected) {
            this.notice.set(action === 'suspend' ? 'Acceso suspendido.' : 'Acceso reactivado.');
          } else {
            this.error.set('No pudimos confirmar el cambio de acceso. Consulta el estado.');
          }
          this.loadAccess();
        },
        error: () => {
          this.accessSaving.set(false);
          this.error.set('No pudimos cambiar el acceso. Si cambió el correo, debe verificarse antes de reactivar.');
          this.loadAccess();
        },
      });
  }

  protected issue(): void {
    if (!this.customer() || !this.customerId || this.saving() || this.revoking() || this.statusLoading()
      || this.pendingCount() === null || !this.workshop) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.invitation.set(null);
    this.http.post<unknown>(`/api/workshops/${this.workshop.id}/customer-invitations`,
      { customerId: this.customerId, ...(this.pendingCount() ? { resend: true } : {}) })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.saving.set(false);
          if (!isIssuedInvitation(result)) {
            this.error.set('No recibimos un enlace válido. La invitación pudo haberse creado; consulta antes de generar otra.');
            this.loadStatus();
            return;
          }
          this.invitation.set(result);
          this.loadStatus();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.error.set('Esta ficha ya está vinculada o tiene un cambio de correo pendiente.');
          } else if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
            this.error.set('No pudimos generar la invitación. Verifica el correo de la ficha y tus permisos.');
          } else {
            this.error.set('No pudimos confirmar si se creó la invitación. Consulta las invitaciones pendientes antes de reintentar.');
          }
          this.loadStatus();
        },
      });
  }

  protected revoke(): void {
    if (!this.workshop || !this.customerId || this.revoking() || this.saving() || this.statusLoading() || !this.pendingCount()) return;
    this.revoking.set(true);
    this.error.set('');
    this.notice.set('');
    this.invitation.set(null);
    this.http.post<unknown>(`${this.invitationsUrl}/revoke`, {})
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.revoking.set(false);
          const count = typeof result === 'object' && result !== null && 'revoked' in result ? result.revoked : undefined;
          if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
            this.error.set('No pudimos confirmar la revocación. Consulta el estado antes de continuar.');
          } else {
            this.notice.set(count ? 'Invitaciones pendientes revocadas.' : 'No quedaban invitaciones pendientes.');
          }
          this.loadStatus();
        },
        error: () => {
          this.revoking.set(false);
          this.error.set('No pudimos confirmar la revocación. Consulta el estado antes de continuar.');
          this.loadStatus();
        },
      });
  }
}
