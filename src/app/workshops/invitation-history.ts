import { DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MembershipRole } from '../auth/auth.service';

type Kind = 'all' | 'customer' | 'team';
type Status = 'all' | 'pending' | 'accepted' | 'revoked' | 'inactive';
type History = {
  invitations: {
    id: string; kind: 'customer' | 'team'; role: string | null; email: string; customerId: string | null;
    status: Exclude<Status, 'all'>; delivery: 'accepted' | 'not_confirmed' | null; createdAt: string; expiresAt: string;
  }[];
  pagination: { page: number; pageSize: number; total: number };
  hasMore: boolean;
};

@Component({
  selector: 'app-invitation-history',
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
  template: `
    <div class="history-filters">
      <label for="history-kind">Tipo
        <select id="history-kind" [formControl]="kind">
          <option value="all">Todos</option>
          <option value="customer">Clientes</option>
          @if (workshop().role === roles.Owner) { <option value="team">Equipo</option> }
        </select>
      </label>
      <label for="history-status">Estado
        <select id="history-status" [formControl]="status">
          <option value="all">Todos</option>
          <option value="pending">Pendientes</option>
          <option value="accepted">Aceptadas</option>
          <option value="revoked">Revocadas registradas</option>
          <option value="inactive">Vencidas o revocadas</option>
        </select>
      </label>
    </div>
    <p class="help">Una invitación pendiente también debe cumplir los permisos y requisitos vigentes al aceptarse. Zoho aceptó no significa que el correo llegó al buzón.</p>
    @if (loading()) {
      <p role="status">Cargando invitaciones…</p>
    } @else if (error()) {
      <p class="message" role="alert">No pudimos consultar el historial de invitaciones.</p>
      <button type="button" class="secondary" (click)="load(1)">Reintentar</button>
    } @else if (history(); as result) {
      @if (result.invitations.length) {
        <ul class="history-list">
          @for (item of result.invitations; track item.kind + item.id) {
            <li>
              <strong>{{ item.email }}</strong>
              <span>{{ item.kind === 'customer' ? 'Cliente' : item.role === 'staff' ? 'Empleado' : item.role === 'manager' ? 'Encargado' : 'Administrador' }}</span>
              <span>Estado: {{ item.status === 'pending' ? 'Pendiente' : item.status === 'accepted' ? 'Aceptada' : item.status === 'revoked' ? 'Revocada' : 'Vencida o reemplazada sin registro' }}</span>
              <span>Envío: {{ item.delivery === 'accepted' ? 'Aceptado por Zoho' : item.delivery === 'not_confirmed' ? 'No confirmado' : 'Sin registro' }}</span>
              <span>Creada: {{ item.createdAt | date:'dd/MM/yyyy':'-0400' }} · Vence: {{ item.expiresAt | date:'dd/MM/yyyy':'-0400' }}</span>
              @if (item.kind === 'customer' && item.customerId) {
                <a routerLink="/invitar-cliente" [queryParams]="{ cliente: item.customerId }">Gestionar invitación del cliente</a>
              }
            </li>
          }
        </ul>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="result.pagination.page <= 1" (click)="load(result.pagination.page - 1)">Anterior</button>
          <span>Página {{ result.pagination.page }} · {{ result.pagination.total }} invitaciones</span>
          <button type="button" class="secondary" [disabled]="!result.hasMore" (click)="load(result.pagination.page + 1)">Siguiente</button>
        </div>
      } @else {
        <p>No hay invitaciones para estos filtros.</p>
      }
    }
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitationHistory {
  readonly workshop = input.required<{ id: string; role: MembershipRole }>();
  readonly refresh = input(0);
  protected readonly roles = MembershipRole;
  protected readonly kind = new FormControl<Kind>('all', { nonNullable: true });
  protected readonly status = new FormControl<Status>('all', { nonNullable: true });
  protected readonly history = signal<History | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private requestVersion = 0;

  constructor() {
    effect(() => {
      const workshop = this.workshop();
      this.refresh();
      untracked(() => {
        if (workshop.role !== MembershipRole.Owner && this.kind.value === 'team') {
          this.kind.setValue('all', { emitEvent: false });
        }
        this.load(1);
      });
    });
    this.kind.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(1));
    this.status.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(1));
  }

  protected load(page: number): void {
    const version = ++this.requestVersion;
    const workshop = this.workshop();
    this.loading.set(true);
    this.error.set(false);
    this.history.set(null);
    const params = new HttpParams().set('kind', this.kind.value).set('status', this.status.value)
      .set('page', page).set('pageSize', 10);
    this.http.get<History>(`/api/workshops/${workshop.id}/invitations`, { params })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
