import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { isIssuedInvitation, IssuedInvitation } from './issued-invitation';
import { PlatformInvitationHistory } from './platform-invitation-history';

@Component({
  selector: 'app-platform-invitations',
  imports: [PlatformInvitationHistory, ReactiveFormsModule],
  template: `
    <section class="invitation-section" aria-labelledby="platform-title">
      <h2 id="platform-title">Administración de KOLECTIV</h2>
      <p class="help">Gestiona el alta de nuevas sastrerías como administrador de soporte.</p>
      <form [formGroup]="form" (ngSubmit)="issue()">
        <label for="platform-kind">Tipo de invitación
          <select id="platform-kind" formControlName="kind">
            <option value="authorize_creator">Autorizar a la persona a crear su sastrería</option>
            <option value="create_workshop">Crear una sastrería e invitar a su primer administrador</option>
          </select>
        </label>
        @if (form.controls.kind.value === 'create_workshop') {
          <label for="platform-workshop">Nombre de la sastrería
            <input id="platform-workshop" formControlName="workshopName" maxlength="200" autocomplete="organization" required />
          </label>
          <p class="help">Al generar la invitación se creará la sastrería, incluso si el correo no se entrega.</p>
        }
        <label for="platform-email">Correo de Google de la persona invitada
          <input id="platform-email" type="email" formControlName="email" maxlength="254" autocomplete="email" required />
        </label>
        <p class="help">Solo la cuenta con este correo puede aceptar el enlace. Consulta su vencimiento en el historial de invitaciones.</p>
        <button type="submit" [disabled]="saving()">{{ saving() ? 'Generando…' : 'Generar invitación de plataforma' }}</button>
      </form>
      @if (error()) { <p class="message" role="alert">{{ error() }}</p> }
      @if (invitation(); as issued) {
        <div class="stack">
          @if (issued.delivery === 'accepted') {
            <p class="success" role="status">Zoho aceptó el envío. Esto no confirma la entrega en el buzón.</p>
          } @else if (issued.delivery === 'not_confirmed') {
            <p class="message" role="alert">No pudimos confirmar el envío. Comparte este enlace de forma segura o reintenta.</p>
          } @else {
            <p class="success" role="status">Invitación creada. Copia el enlace antes de salir.</p>
          }
          <label for="platform-link">Enlace de invitación</label>
          <textarea #link id="platform-link" class="link-box" readonly rows="3" [value]="issued.link" (focus)="link.select()"></textarea>
          @if (issued.id) {
            <p class="help">Al reintentar se invalida el enlace anterior; no se crea otra sastrería.</p>
            <button type="button" class="secondary" [disabled]="saving()" (click)="resend(issued.id)">Generar y enviar nuevo enlace</button>
          }
        </div>
      }
      <section class="invitation-section" aria-labelledby="platform-history-title">
        <h3 id="platform-history-title">Historial de plataforma</h3>
        @if (showHistory()) {
          <app-platform-invitation-history [refresh]="historyRefresh()" [saving]="saving()" (resend)="resend($event)" />
        } @else {
          <button type="button" class="secondary" (click)="showHistory.set(true)">Consultar invitaciones de plataforma</button>
        }
      </section>
    </section>
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformInvitations {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly invitation = signal<IssuedInvitation | null>(null);
  protected readonly showHistory = signal(false);
  protected readonly historyRefresh = signal(0);
  protected readonly form = new FormGroup({
    kind: new FormControl<'authorize_creator' | 'create_workshop'>('authorize_creator', { nonNullable: true }),
    workshopName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] }),
  });

  protected issue(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const { kind, workshopName, email } = this.form.getRawValue();
    const name = workshopName.trim();
    if (this.form.controls.email.invalid) {
      this.error.set('Completa un correo válido.');
      return;
    }
    if (kind === 'create_workshop' && (name.length < 2 || name.length > 200)) {
      this.error.set('Completa un nombre de sastrería de entre 2 y 200 caracteres.');
      return;
    }
    const body = kind === 'create_workshop' ? { kind, workshopName: name, email: email.trim() } : { kind, email: email.trim() };
    this.error.set('');
    this.invitation.set(null);
    this.saving.set(true);
    this.send('/api/admin/invitations', body);
  }

  protected resend(id: string): void {
    if (this.saving()) return;
    this.error.set('');
    this.invitation.set(null);
    this.saving.set(true);
    this.send(`/api/admin/invitations/${id}/resend`, {});
  }

  private send(url: string, body: object): void {
    this.http.post<unknown>(url, body).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.historyRefresh.update((value) => value + 1);
        if (!isIssuedInvitation(result)) {
          this.error.set('No recibimos un enlace válido. La invitación o sastrería pudo haberse creado; verifica antes de reintentar.');
          return;
        }
        this.invitation.set(result);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.historyRefresh.update((value) => value + 1);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.error.set('La invitación ya fue aceptada. Consulta el historial antes de continuar.');
        } else if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
          this.error.set('No pudimos generar la invitación. Verifica los datos y tus permisos.');
        } else {
          this.error.set('No pudimos confirmar el resultado. La invitación pudo haberse creado y un enlace anterior podría quedar invalidado; verifica antes de reintentar.');
        }
      },
    });
  }
}
