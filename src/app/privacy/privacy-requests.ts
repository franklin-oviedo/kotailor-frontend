import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';

interface PrivacyRequest {
  id: string;
  status: string;
  channel: 'portal' | 'workshop';
  identityVerified: boolean;
  createdAt: string;
}

@Component({
  selector: 'app-privacy-requests',
  imports: [DatePipe, Pagination],
  template: `
    <section aria-labelledby="privacy-requests-title">
      <h3 id="privacy-requests-title">Solicitudes de eliminación</h3>
      <p>{{ channel() === 'portal' ? 'La solicitud abarca tus datos personales en esta sastrería.' : 'La solicitud abarca los datos personales del cliente en esta sastrería.' }} La sastrería deberá verificar la identidad y revisar qué información puede eliminarse o debe conservarse.</p>
      <p>El registro no elimina datos. La aprobación y la ejecución aún no están disponibles en esta pantalla.
        {{ channel() === 'portal' ? 'Contacta a la sastrería para dar seguimiento.' : 'Da seguimiento a la solicitud por el procedimiento acordado.' }}</p>
      @if (loading()) { <p role="status">Consultando solicitudes…</p> }
      @if (error()) { <p class="error" role="alert">No pudimos consultar las solicitudes. <button type="button" (click)="load()">Reintentar</button></p> }
      @if (actionError()) { <p class="error" role="alert">{{ actionError() }}</p> }
      @if (notice()) { <p role="status">{{ notice() }}</p> }
      @if (!loading() && !error()) {
        @if (requests().length) {
          <ul>
            @for (item of requests(); track item.id) {
              <li><strong>{{ statusLabel(item.status) }}</strong>
                <span>{{ item.createdAt | date:'dd/MM/yyyy, HH:mm':'-0400' }}</span>
                <span>{{ item.identityVerified ? 'Identidad registrada como verificada' : 'Identidad pendiente de verificación' }}</span>
              </li>
            }
          </ul>
          <app-pagination [info]="pagination()" [busy]="loading() || saving()" label="Paginación de solicitudes de eliminación" (change)="load($event)" />
        } @else { <p>No hay solicitudes registradas.</p> }
        @if (confirming()) {
          <div class="confirmation">
            <label><input type="checkbox" [checked]="confirmed()" (change)="confirm($event)" />
              {{ channel() === 'portal' ? 'Confirmo que deseo solicitar la eliminación de mis datos personales.' : 'Confirmo que el cliente solicitó la eliminación de sus datos personales.' }}
            </label>
            <div>
              <button type="button" [disabled]="saving() || !confirmed()" (click)="submit()">{{ saving() ? 'Registrando…' : 'Registrar solicitud' }}</button>
              <button type="button" [disabled]="saving()" (click)="cancel()">Cancelar</button>
            </div>
          </div>
        } @else {
          <button type="button" (click)="begin()">Solicitar eliminación de datos</button>
        }
      }
    </section>
  `,
  styles: [`
    section { margin-top: 20px; padding: 18px; border: 1px solid #d5e4e6; border-radius: 8px; background: white; }
    h3, p { margin: 0; } h3 { font-size: 18px; } p { margin-top: 10px; color: #4c5659; }
    .error { color: #9c2020; } button { min-height: 44px; margin-top: 12px; padding: 8px 14px; border: 1px solid #005d74;
      border-radius: 6px; background: white; color: #005d74; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: not-allowed; } ul { display: grid; gap: 8px; padding: 0; list-style: none; }
    li { display: grid; gap: 5px; padding: 12px; border: 1px solid #e2e9eb; border-radius: 6px; }
    .confirmation { margin-top: 14px; padding: 14px; border-radius: 6px; background: #e7f5f6; }
    label { display: flex; align-items: flex-start; gap: 8px; } .confirmation button + button { margin-left: 8px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyRequests implements OnInit {
  readonly workshopId = input.required<string>();
  readonly customerId = input<string | null>(null);
  readonly channel = input.required<'portal' | 'workshop'>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private requestId: string | null = null;
  protected readonly requests = signal<PrivacyRequest[]>([]);
  protected readonly pagination = signal<PageInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal(false);
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly confirming = signal(false);
  protected readonly confirmed = signal(false);

  ngOnInit(): void { this.load(); }

  private get url(): string {
    const workshop = encodeURIComponent(this.workshopId());
    if (this.channel() === 'portal') return `/api/client/workshops/${workshop}/deletion-requests`;
    return `/api/workshops/${workshop}/customers/${encodeURIComponent(this.customerId() ?? '')}/deletion-requests`;
  }

  protected load(page: PageRequest = this.pagination() ?? initialPage): void {
    if (this.loading()) return;
    this.loading.set(true); this.error.set(false);
    this.http.get<{ requests: PrivacyRequest[]; pagination: PageInfo }>(this.url, {
      params: { page: page.page, pageSize: page.pageSize },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => { this.requests.set(result.requests); this.pagination.set(result.pagination); this.loading.set(false); },
      error: () => { this.loading.set(false); this.error.set(true); },
    });
  }

  protected begin(): void { this.confirming.set(true); this.confirmed.set(false); this.actionError.set(''); this.notice.set(''); }
  protected cancel(): void { this.confirming.set(false); this.confirmed.set(false); }
  protected confirm(event: Event): void { this.confirmed.set(event.target instanceof HTMLInputElement && event.target.checked); }

  protected submit(): void {
    if (this.saving() || !this.confirmed()) return;
    this.requestId ??= crypto.randomUUID();
    this.saving.set(true); this.actionError.set('');
    this.http.post(this.url, { requestId: this.requestId }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false); this.requestId = null; this.cancel();
        this.notice.set('Solicitud registrada. Todavía no se ha eliminado ningún dato.');
        this.load(initialPage);
      },
      error: () => {
        this.saving.set(false);
        this.actionError.set('No pudimos confirmar el registro. Reintenta para comprobar la misma solicitud.');
      },
    });
  }

  protected statusLabel(status: string): string {
    const labels: Record<string, string> = {
      REQUESTED: 'Solicitada', UNDER_REVIEW: 'En revisión', PARTIALLY_APPROVED: 'Aprobada parcialmente',
      BLOCKED: 'Bloqueada', PROCESSING: 'En proceso', COMPLETED: 'Completada', REJECTED: 'Rechazada',
    };
    return labels[status] ?? 'Estado desconocido';
  }
}
