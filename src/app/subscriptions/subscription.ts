import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';

interface SubscriptionSnapshot {
  status: string;
  planCode: string;
  readOnly: boolean;
  trialEndsAt: string | null;
  trialUsed: boolean;
  currentPeriodEndsAt: string | null;
  monthlyOrderLimit: number;
  usedOrders: number;
  internalLimit: number | null;
  internalUsed: number;
  pendingReservations: number;
}

@Component({
  selector: 'app-subscription',
  imports: [Shell],
  template: `
    <app-shell><section aria-labelledby="subscription-title" class="subscription-page">
      <h1 id="subscription-title">Suscripción y uso</h1>
      @if (loading()) { <p role="status">Consultando suscripción…</p> }
      @if (error()) { <p role="alert">{{ error() }}</p> }
      @if (snapshot(); as subscription) {
        @if (subscription.readOnly) {
          <p role="alert">La sastrería está en modo de solo lectura. Puedes consultar datos, pero no crear o modificar operaciones comerciales nuevas.</p>
        }
        <p>Plan: <strong>{{ subscription.planCode }}</strong></p>
        <p>Estado: <strong>{{ statusLabel(subscription.status) }}</strong></p>
        <p>{{ subscription.internalUsed + subscription.pendingReservations }} de {{ subscription.internalLimit ?? 'contrato' }} usuarios internos utilizados.</p>
        <p>{{ subscription.usedOrders }} de {{ subscription.monthlyOrderLimit }} órdenes utilizadas este mes.</p>
        @if (subscription.trialEndsAt) { <p>Prueba termina: {{ subscription.trialEndsAt }}</p> }
        @if (subscription.currentPeriodEndsAt) { <p>Período termina: {{ subscription.currentPeriodEndsAt }}</p> }
        @if (allowedOwner()) {
          @if (subscription.status === 'ACTIVE' && subscription.planCode === 'starter' && !subscription.readOnly && !subscription.trialUsed) {
            <button type="button" [disabled]="busy()" (click)="trial()">Iniciar prueba Professional de 14 días</button>
          }
          @if (subscription.readOnly) {
            <p>La activación de suscripciones de pago aún no está disponible.</p>
          }
        }
      }
    </section></app-shell>
  `,
  styles: [`
    .subscription-page { max-width: 760px; }
    h1 { margin: 0 0 18px; }
    p { margin: 10px 0; }
    button { min-height: 44px; margin-top: 14px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Subscription {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly snapshot = signal<SubscriptionSnapshot | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly allowedOwner = signal(this.auth.currentWorkshop()?.role === MembershipRole.Owner);

  constructor() { this.load(); }

  private load(): void {
    const workshop = this.auth.currentWorkshop();
    if (!workshop) { this.loading.set(false); this.error.set('Selecciona una sastrería.'); return; }
    this.http.get<SubscriptionSnapshot>(`/api/workshops/${workshop.id}/subscription`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (value) => { this.snapshot.set(value); this.loading.set(false); },
        error: () => { this.loading.set(false); this.error.set('No pudimos consultar la suscripción.'); },
      });
  }

  protected statusLabel(status: string): string {
    return ({
      TRIALING: 'Prueba', PENDING_PAYMENT: 'Pago pendiente', ACTIVE: 'Activa',
      PAST_DUE: 'Pago vencido', EXPIRED: 'Vencida', CANCELED: 'Cancelada', SUSPENDED: 'Suspendida',
    } as Record<string, string>)[status] ?? status;
  }

  protected trial(): void { this.post('trial'); }
  private post(action: 'trial'): void {
    const workshop = this.auth.currentWorkshop();
    if (!workshop || this.busy()) return;
    this.busy.set(true); this.error.set('');
    this.http.post(`/api/workshops/${workshop.id}/subscription/${action}`, { operationId: crypto.randomUUID() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => { this.busy.set(false); this.load(); },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(error instanceof HttpErrorResponse && error.status === 409
            ? 'La operación no pudo completarse por el estado actual de la suscripción.'
            : 'No pudimos confirmar la operación.');
        },
      });
  }
}
