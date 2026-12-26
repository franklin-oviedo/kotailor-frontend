import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';
import { isIssuedInvitation, IssuedInvitation } from './issued-invitation';
import { InvitationHistory } from './invitation-history';
import { PlatformInvitations } from './platform-invitations';

@Component({
  selector: 'app-manage-invitations',
  imports: [InvitationHistory, PlatformInvitations, ReactiveFormsModule, RouterLink, Shell],
  template: `
    <app-shell><div class="page invitations-page">
      <section class="card wide" aria-labelledby="title">
        <h1 id="title">Invitaciones</h1>
        <p class="intro">Gestiona las invitaciones disponibles para tu cuenta y sastrería.</p>
        @if (auth.session()?.platformAdministrator) { <app-platform-invitations /> }
        @if (auth.currentWorkshop()?.role === roles.Owner || auth.currentWorkshop()?.role === roles.Manager) {
          <section class="invitation-section" aria-labelledby="customer-invitations">
            <h2 id="customer-invitations">Clientes</h2>
            <p class="help">Genera un enlace de invitación para un cliente de {{ auth.currentWorkshop()?.name }}.</p>
            <a class="button secondary" routerLink="/invitar-cliente">Invitar cliente</a>
          </section>
        }
        @if (auth.currentWorkshop()?.role === roles.Owner) {
          <section class="invitation-section" aria-labelledby="administrator-invitations">
          <h2 id="administrator-invitations">Equipo de la sastrería</h2>
          <p class="help">Genera un enlace para invitar a un administrador o empleado de {{ auth.currentWorkshop()?.name }}.</p>
          <p class="help">Cada miembro del equipo consume un cupo. La reserva de cupos para invitaciones pendientes depende de la versión habilitada.</p>
          <form [formGroup]="form" (ngSubmit)="issue()">
            <label for="invite-role">Tipo de acceso
              <select id="invite-role" formControlName="role">
                <option value="owner">Administrador</option>
                <option value="staff">Empleado</option>
              </select>
            </label>
            <p class="help">El empleado conserva acceso operativo, sin administrar el equipo ni gestionar pagos o facturas.</p>
            <label for="invite-email">Correo de Google de la persona invitada
              <input id="invite-email" type="email" formControlName="email" maxlength="254" autocomplete="email" required />
            </label>
            <p class="help">El enlace solo puede aceptarlo la cuenta de Google con este correo. Consulta su vencimiento en el historial de invitaciones.</p>
            <p class="help">Al generar un enlace se revocan los enlaces pendientes anteriores para ese correo en esta sastrería.</p>
            <button type="submit" [disabled]="saving()">{{ saving() ? 'Generando…' : 'Generar invitación' }}</button>
          </form>
          @if (invitation(); as issued) {
            <div class="stack">
              @if (issued.delivery === 'accepted') {
                <p class="success" role="status">Zoho aceptó el envío. Esto no confirma la entrega en el buzón.</p>
              } @else if (issued.delivery === 'not_confirmed') {
                <p class="message" role="alert">No pudimos confirmar el envío. Puedes generar un nuevo enlace para reintentar o compartir este manualmente.</p>
              } @else {
                <p class="success" role="status">Invitación creada. Copia el enlace antes de salir de esta página.</p>
              }
              <label for="invitation-link">Enlace de invitación</label>
              <textarea #inviteLink id="invitation-link" class="link-box" readonly rows="3" [value]="issued.link" (focus)="inviteLink.select()"></textarea>
              <p class="help">Si lo compartes, hazlo de forma segura y solo con la persona invitada.</p>
            </div>
          }
          </section>
        } @else if (auth.currentWorkshop()?.role !== roles.Manager && !auth.session()?.platformAdministrator) {
          <p class="intro">No tienes permisos para generar invitaciones en la sastrería seleccionada.</p>
        }
        @if (auth.currentWorkshop(); as workshop) {
          @if (workshop.role === roles.Owner || workshop.role === roles.Manager) {
            <section class="invitation-section" aria-labelledby="employees-title">
              <h2 id="employees-title">Empleados</h2>
              <p class="help">Consulta el equipo y sus accesos. El propietario puede retirar el acceso de un empleado.</p>
              <a class="button secondary" routerLink="/empleados">Gestionar empleados</a>
            </section>
            <section class="invitation-section" aria-labelledby="history-title">
              <h2 id="history-title">Historial de invitaciones</h2>
              @if (showHistory()) {
                <app-invitation-history [workshop]="workshop" [refresh]="historyRefresh()" />
              } @else {
                <button type="button" class="secondary" (click)="showHistory.set(true)">Consultar historial</button>
              }
            </section>
          }
        }
        @if (error()) { <p class="message" role="alert">{{ error() }}</p> }
        <div class="actions"><a routerLink="/inicio">Volver al inicio</a></div>
      </section>
    </div></app-shell>
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManageInvitations {
  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly roles = MembershipRole;
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly invitation = signal<IssuedInvitation | null>(null);
  protected readonly showHistory = signal(false);
  protected readonly historyRefresh = signal(0);
  protected readonly form = new FormGroup({
    role: new FormControl<'owner' | 'staff'>('owner', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
  });

  protected issue(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const { email, role } = this.form.getRawValue();
    if (this.form.controls.email.invalid) {
      this.error.set('Completa un correo válido.');
      return;
    }
    const workshop = this.auth.currentWorkshop();
    if (!workshop || workshop.role !== MembershipRole.Owner) {
      this.error.set('Selecciona una sastrería que administres.');
      return;
    }
    const url = `/api/workshops/${workshop.id}/${role === 'staff' ? 'staff' : 'administrator'}-invitations`;
    const body = role === 'staff' ? { email: email.trim(), resend: true }
      : { kind: 'authorize_creator', email: email.trim(), resend: true };
    this.error.set('');
    this.invitation.set(null);
    this.saving.set(true);
    this.http.post<unknown>(url, body).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.historyRefresh.update((value) => value + 1);
        if (!isIssuedInvitation(result)) {
          this.error.set('No recibimos un enlace válido. La invitación pudo haberse creado; consulta antes de generar otra.');
          return;
        }
        this.invitation.set(result);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.historyRefresh.update((value) => value + 1);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.error.set('La sastrería alcanzó el límite de usuarios de su plan. Libera un cupo o consulta con soporte.');
        } else if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
          this.error.set('No pudimos generar la invitación. Verifica los datos y tus permisos.');
        } else {
          this.error.set('No pudimos confirmar si se creó la invitación. Antes de reintentar, ten en cuenta que el enlace anterior podría quedar invalidado.');
        }
      },
    });
  }
}
