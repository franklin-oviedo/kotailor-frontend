import { DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

type Status = 'all' | 'pending' | 'accepted' | 'revoked' | 'inactive';
type History = {
  invitations: { id: string; kind: 'workshop_creator' | 'workshop_member'; email: string; workshopName: string | null;
    status: Exclude<Status, 'all'>; delivery: 'accepted' | 'not_confirmed' | null; createdAt: string; expiresAt: string }[];
  pagination: { page: number; total: number };
  hasMore: boolean;
};

@Component({
  selector: 'app-platform-invitation-history',
  imports: [DatePipe, ReactiveFormsModule],
  template: `
    <label for="platform-history-status">Estado
      <select id="platform-history-status" [formControl]="status">
        <option value="all">Todos</option>
        <option value="pending">Pendientes</option>
        <option value="accepted">Aceptadas</option>
        <option value="revoked">Revocadas registradas</option>
        <option value="inactive">Vencidas o revocadas</option>
      </select>
    </label>
    <p class="help">El reenvío genera un enlace nuevo y revoca los pendientes anteriores para el mismo destinatario y alta; no crea otra sastrería. Zoho aceptó no significa que el correo llegó al buzón.</p>
    @if (loading()) {
      <p role="status">Cargando invitaciones de plataforma…</p>
    } @else if (error()) {
      <p class="message" role="alert">No pudimos consultar las invitaciones de plataforma.</p>
      <button type="button" class="secondary" (click)="load(1)">Reintentar</button>
    } @else if (history(); as result) {
      @if (result.invitations.length) {
        <ul class="history-list">
          @for (item of result.invitations; track item.id) {
            <li>
              <strong>{{ item.email }}</strong>
              <span>{{ item.kind === 'workshop_creator' ? 'Autorizar creación' : 'Primer administrador' }}</span>
              @if (item.workshopName) { <span>Sastrería: {{ item.workshopName }}</span> }
              <span>Estado: {{ item.status === 'pending' ? 'Pendiente' : item.status === 'accepted' ? 'Aceptada' : item.status === 'revoked' ? 'Revocada' : 'Vencida o reemplazada sin registro' }}</span>
              <span>Envío: {{ item.delivery === 'accepted' ? 'Aceptado por Zoho' : item.delivery === 'not_confirmed' ? 'No confirmado' : 'Sin registro' }}</span>
              <span>Creada: {{ item.createdAt | date:'dd/MM/yyyy':'-0400' }} · Vence: {{ item.expiresAt | date:'dd/MM/yyyy':'-0400' }}</span>
              @if (item.status !== 'accepted') {
                <button type="button" class="secondary" [disabled]="saving()" (click)="resend.emit(item.id)">Generar y enviar nuevo enlace</button>
              }
            </li>
          }
        </ul>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="result.pagination.page <= 1" (click)="load(result.pagination.page - 1)">Anterior</button>
          <span>Página {{ result.pagination.page }} · {{ result.pagination.total }} invitaciones</span>
          <button type="button" class="secondary" [disabled]="!result.hasMore" (click)="load(result.pagination.page + 1)">Siguiente</button>
        </div>
      } @else { <p>No hay invitaciones para este estado.</p> }
    }
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformInvitationHistory {
  readonly refresh = input(0);
  readonly saving = input(false);
  readonly resend = output<string>();
  protected readonly status = new FormControl<Status>('all', { nonNullable: true });
  protected readonly history = signal<History | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private requestVersion = 0;

  constructor() {
    effect(() => { this.refresh(); untracked(() => this.load(1)); });
    this.status.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(1));
  }

  protected load(page: number): void {
    const version = ++this.requestVersion;
    this.loading.set(true);
    this.error.set(false);
    this.history.set(null);
    const params = new HttpParams().set('status', this.status.value).set('page', page).set('pageSize', 10);
    this.http.get<History>('/api/admin/invitations', { params }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        if (version !== this.requestVersion) return;
        this.history.set(result);
        this.loading.set(false);
      },
      error: () => {
        if (version !== this.requestVersion) return;
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }
}
