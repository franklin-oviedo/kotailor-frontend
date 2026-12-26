import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';
import { Shell } from '../shell/shell';

interface PrivacyRequest {
  id: string;
  customerId: string | null;
  customerName: string | null;
  requestedByName: string;
  channel: 'portal' | 'workshop';
  status: string;
  identityVerified: boolean;
  createdAt: string;
  latestDecision?: { outcome: 'BLOCKED' | 'REJECTED'; reason: string; actorName: string; createdAt: string } | null;
}
type DecisionOutcome = 'BLOCKED' | 'REJECTED';
interface PendingDecision { requestId: string; operationId: string; outcome: DecisionOutcome; reason: string }
interface PrivacyReferences {
  customerId: string; identityVerified: boolean; activeHolds: number; orders: number; invoices: number;
  appointments: number; verifiedMeasurements: number; measurementDrafts: number; measurementSubmissions: number;
  invitations: number; emailChanges: number; portalAccessEvents: number; linkedAccounts: number;
}
type ApprovalDisposition = 'APPROVED' | 'PARTIALLY_APPROVED' | 'CONSERVATION' | 'REJECTED';

@Component({
  selector: 'app-privacy-queue',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, Pagination, Shell],
  template: `
    <app-shell><section aria-labelledby="privacy-title">
      <a routerLink="/auditoria">← Volver a auditoría</a>
      <h1 id="privacy-title">Solicitudes de eliminación</h1>
      <p>Revisa las solicitudes de {{ workshop?.name }}. Registrar o revisar una solicitud no elimina datos.</p>
      <p>La aprobación y la ejecución aún no están disponibles. Las decisiones registradas no eliminan datos.</p>
      @if (!allowed) {
        <p role="alert">Solo el propietario o el encargado pueden consultar estas solicitudes.</p>
      } @else {
        @if (loading()) { <p role="status">Cargando solicitudes…</p> }
        @if (loadError()) { <p class="error" role="alert">No pudimos consultar las solicitudes. <button type="button" (click)="load()">Reintentar</button></p> }
        @if (actionError()) { <p class="error" role="alert">{{ actionError() }}</p> }
        @if (notice()) { <p role="status">{{ notice() }}</p> }
        @if (!loading() && !loadError()) {
          @if (!requests().length) {
            <p>No hay solicitudes registradas.</p>
          } @else {
            <ul class="requests">
              @for (item of requests(); track item.id) {
                <li>
                  <h2>{{ item.customerName || 'Ficha desvinculada' }}</h2>
                  <p>{{ item.createdAt | date:'dd/MM/yyyy, HH:mm':'-0400' }} · {{ item.channel === 'portal' ? 'Portal del cliente' : 'Registrada por la sastrería' }}</p>
                  <p>Solicitada por: {{ item.requestedByName }}</p>
                  <p>Estado: <strong>{{ statusLabel(item.status) }}</strong></p>
                  <p>{{ item.identityVerified ? 'Identidad registrada como verificada' : 'Identidad pendiente de verificación' }}</p>
                  @if (item.latestDecision; as decision) {
                    <p>Última decisión: {{ statusLabel(decision.outcome) }} · {{ decision.actorName }}
                      · {{ decision.createdAt | date:'dd/MM/yyyy, HH:mm':'-0400' }}</p>
                    <p>Motivo: {{ decision.reason }}</p>
                  }
                  @if (item.customerId) { <a [routerLink]="['/clientes', item.customerId]">Ver ficha del cliente</a> }
                  @if (item.customerId) {
                    <button type="button" [disabled]="busy()" (click)="inspect(item)">Consultar referencias</button>
                  }
                  @if (referencesFor() === item.id && references(); as refs) {
                    <div class="references">
                      <strong>Referencias encontradas</strong>
                      <p>Bloqueos activos: {{ refs.activeHolds }} · Órdenes: {{ refs.orders }} · Facturas: {{ refs.invoices }} · Citas: {{ refs.appointments }}</p>
                      <p>Medidas verificadas: {{ refs.verifiedMeasurements }} · Borradores: {{ refs.measurementDrafts }} · Envíos: {{ refs.measurementSubmissions }}</p>
                      <p>Invitaciones: {{ refs.invitations }} · Cambios de correo: {{ refs.emailChanges }} · Eventos de acceso: {{ refs.portalAccessEvents }} · Vínculos: {{ refs.linkedAccounts }}</p>
                      <p>Esta consulta no cubre todas las copias y no autoriza la eliminación. Revisa respaldos y documentos protegidos.</p>
                    </div>
                  }
                  @if (item.status === 'REQUESTED' || item.status === 'BLOCKED') {
                    <button type="button" [disabled]="busy() || !!pendingDecision()" (click)="startReview(item)">
                      {{ item.status === 'BLOCKED' ? 'Reanudar revisión' : 'Iniciar revisión' }}</button>
                    @if (item.status === 'BLOCKED') { <p>Libera los bloqueos activos antes de reanudar la revisión.</p> }
                  }
                  @if (item.status === 'UNDER_REVIEW' && !item.identityVerified) {
                    @if (confirmFor() === item.id) {
                      <div class="confirmation">
                        <label><input type="checkbox" [checked]="identityConfirmed()" (change)="setConfirmation($event)" />
                          Confirmo que verifiqué la identidad de la persona por un medio apropiado.</label>
                        <div>
                          <button type="button" [disabled]="busy() || !identityConfirmed()" (click)="attest(item)">Registrar verificación</button>
                          <button type="button" [disabled]="busy()" (click)="cancelConfirmation()">Cancelar</button>
                        </div>
                      </div>
                    } @else {
                      <button type="button" [disabled]="busy()" (click)="beginConfirmation(item)">Registrar identidad verificada</button>
                    }
                  }
                  @if (item.status === 'UNDER_REVIEW') {
                    @if (approvalFor() === item.id) {
                      <div class="confirmation">
                        <strong>Registrar aprobación o conservación</strong>
                        <label [for]="'approval-reason-' + item.id">Justificación</label>
                        <textarea [id]="'approval-reason-' + item.id" maxlength="1000" [formControl]="approvalReason"></textarea>
                        @if (approvalDisposition() === 'CONSERVATION') {
                          <label [for]="'retain-until-' + item.id">Conservar hasta</label>
                          <input [id]="'retain-until-' + item.id" type="datetime-local" [formControl]="retainUntil" />
                        }
                        <div>
                          <button type="button" [disabled]="busy()" (click)="submitApproval(item)">Confirmar</button>
                          <button type="button" [disabled]="busy()" (click)="cancelApproval()">Cancelar</button>
                        </div>
                      </div>
                    } @else {
                      <button type="button" [disabled]="busy()" (click)="beginApproval(item, 'APPROVED')">Aprobar alcance</button>
                      <button type="button" [disabled]="busy()" (click)="beginApproval(item, 'PARTIALLY_APPROVED')">Aprobación parcial</button>
                      <button type="button" [disabled]="busy()" (click)="beginApproval(item, 'CONSERVATION')">Registrar conservación</button>
                    }
                    @if (decisionFor() === item.id) {
                      <div class="confirmation">
                        <strong>{{ decisionOutcome() === 'BLOCKED' ? 'Bloquear solicitud' : 'Rechazar solicitud' }}</strong>
                        <p>{{ decisionOutcome() === 'BLOCKED' ? 'Se requiere al menos un bloqueo de conservación activo.' : 'El rechazo no elimina datos.' }}</p>
                        <label [for]="'decision-reason-' + item.id">Motivo de la decisión</label>
                        <p>No incluyas datos personales innecesarios ni información sensible.</p>
                        <textarea [id]="'decision-reason-' + item.id" maxlength="1000" [formControl]="decisionReason"></textarea>
                        <div>
                          <button type="button" [disabled]="busy()" (click)="decide(item)">Confirmar decisión</button>
                          <button type="button" [disabled]="busy() || !!pendingDecision()" (click)="cancelDecision()">Cancelar</button>
                        </div>
                      </div>
                    } @else {
                      <button type="button" [disabled]="busy() || !!pendingDecision()" (click)="beginDecision(item, 'BLOCKED')">Bloquear solicitud</button>
                      <button type="button" [disabled]="busy() || !!pendingDecision()" (click)="beginDecision(item, 'REJECTED')">Rechazar solicitud</button>
                    }
                  }
                  @if (item.status === 'UNDER_REVIEW' || item.status === 'PARTIALLY_APPROVED' || item.status === 'PROCESSING') {
                    @if (anonymizationFor() === item.id) {
                      <div class="confirmation">
                        <strong>Preparar plan de anonimización segura</strong>
                        <p>Esto prepara un plan; no modifica ni elimina datos.</p>
                        <label [for]="'anonymization-reason-' + item.id">Justificación</label>
                        <textarea [id]="'anonymization-reason-' + item.id" maxlength="1000" [formControl]="anonymizationReason"></textarea>
                        <div>
                          <button type="button" [disabled]="busy()" (click)="prepareAnonymization(item)">Preparar plan</button>
                          <button type="button" [disabled]="busy()" (click)="cancelAnonymization()">Cancelar</button>
                        </div>
                      </div>
                    } @else {
                      <button type="button" [disabled]="busy()" (click)="beginAnonymization(item)">Preparar anonimización</button>
                      <button type="button" [disabled]="busy()" (click)="attemptSuppression(item)">Solicitar ejecución real</button>
                    }
                  }
                </li>
              }
            </ul>
          }
          @if (pagination()?.total) {
            <app-pagination [info]="pagination()" [busy]="loading() || busy() || !!pendingDecision()" label="Paginación de solicitudes" (change)="load($event)" />
          }
        }
      }
    </section></app-shell>
  `,
  styles: [`
    :host { display: block; } h1, h2, p { margin: 0; } h1 { margin-top: 16px; font-size: clamp(24px, 2.1vw, 30px); }
    h2 { font-size: 19px; } p { margin-top: 10px; color: #4c5659; } .error { color: #9c2020; }
    a { color: #005d74; } button { min-height: 44px; padding: 8px 14px; border: 1px solid #005d74; border-radius: 6px;
      background: white; color: #005d74; font: inherit; cursor: pointer; } button:disabled { opacity: .6; cursor: not-allowed; }
    .requests { display: grid; gap: 12px; max-width: 760px; padding: 0; margin: 24px 0; list-style: none; }
    li { padding: 18px; border: 1px solid #e2e9eb; border-radius: 9px; background: white; overflow-wrap: anywhere; }
    li > a, li > button { display: inline-block; margin: 14px 12px 0 0; }
    .confirmation, .references { display: grid; gap: 12px; margin-top: 16px; padding: 14px; background: #e7f5f6; border-radius: 6px; }
    .confirmation label { display: flex; align-items: flex-start; gap: 8px; }
    .confirmation button + button { margin-left: 8px; }
    textarea { width: 100%; min-height: 76px; padding: 10px; border: 1px solid #aebfc2; border-radius: 6px; font: inherit; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyQueue {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly allowed = this.workshop?.role === MembershipRole.Owner || this.workshop?.role === MembershipRole.Manager;
  protected readonly requests = signal<PrivacyRequest[]>([]);
  protected readonly pagination = signal<PageInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly loadError = signal(false);
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly confirmFor = signal<string | null>(null);
  protected readonly identityConfirmed = signal(false);
  protected readonly referencesFor = signal<string | null>(null);
  protected readonly references = signal<PrivacyReferences | null>(null);
  protected readonly decisionFor = signal<string | null>(null);
  protected readonly decisionOutcome = signal<DecisionOutcome>('BLOCKED');
  protected readonly decisionReason = new FormControl('', { nonNullable: true });
  protected readonly pendingDecision = signal<PendingDecision | null>(null);
  protected readonly approvalFor = signal<string | null>(null);
  protected readonly approvalDisposition = signal<ApprovalDisposition>('APPROVED');
  protected readonly approvalReason = new FormControl('', { nonNullable: true });
  protected readonly retainUntil = new FormControl('', { nonNullable: true });
  protected readonly anonymizationFor = signal<string | null>(null);
  protected readonly anonymizationReason = new FormControl('', { nonNullable: true });

  constructor() { if (this.allowed) this.load(); }

  protected load(page: PageRequest = this.pagination() ?? initialPage): void {
    if (!this.workshop || !this.allowed || this.loading()) return;
    this.loading.set(true);
    this.loadError.set(false);
    this.http.get<{ requests: PrivacyRequest[]; pagination: PageInfo }>(`/api/workshops/${this.workshop.id}/deletion-requests`, {
      params: { page: page.page, pageSize: page.pageSize },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => { this.requests.set(result.requests); this.pagination.set(result.pagination); this.loading.set(false); },
      error: () => { this.loading.set(false); this.loadError.set(true); },
    });
  }

  protected startReview(item: PrivacyRequest): void { this.update(item, 'review', {}, 'Solicitud enviada a revisión.'); }
  protected inspect(item: PrivacyRequest): void {
    if (!this.workshop || !this.allowed || this.busy()) return;
    this.busy.set(true); this.actionError.set(''); this.referencesFor.set(null); this.references.set(null);
    this.http.get<PrivacyReferences>(`/api/workshops/${this.workshop.id}/deletion-requests/${item.id}/references`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => { this.busy.set(false); this.references.set(result); this.referencesFor.set(item.id); },
        error: () => { this.busy.set(false); this.actionError.set('No pudimos consultar las referencias. Inténtalo nuevamente.'); },
      });
  }
  protected beginConfirmation(item: PrivacyRequest): void { this.confirmFor.set(item.id); this.identityConfirmed.set(false); }
  protected cancelConfirmation(): void { this.confirmFor.set(null); this.identityConfirmed.set(false); }
  protected setConfirmation(event: Event): void {
    this.identityConfirmed.set(event.target instanceof HTMLInputElement && event.target.checked);
  }
  protected attest(item: PrivacyRequest): void {
    if (this.confirmFor() !== item.id || !this.identityConfirmed()) return;
    this.update(item, 'identity-attestation', { confirmed: true }, 'Se registró tu confirmación de identidad.');
  }

  protected beginDecision(item: PrivacyRequest, outcome: DecisionOutcome): void {
    if (this.pendingDecision()) return;
    this.decisionFor.set(item.id); this.decisionOutcome.set(outcome); this.decisionReason.reset();
    this.actionError.set(''); this.notice.set('');
  }
  protected cancelDecision(): void {
    if (this.pendingDecision()) return;
    this.decisionFor.set(null); this.decisionReason.reset(); this.actionError.set('');
  }
  protected decide(item: PrivacyRequest): void {
    if (!this.workshop || !this.allowed || this.busy() || this.decisionFor() !== item.id) return;
    const reason = this.decisionReason.value.trim();
    if (reason.length < 3 || reason.length > 1000) {
      this.actionError.set('Indica un motivo de entre 3 y 1000 caracteres.');
      return;
    }
    const pending = this.pendingDecision();
    if (pending && (pending.requestId !== item.id || pending.outcome !== this.decisionOutcome() || pending.reason !== reason)) {
      this.actionError.set('Reintenta la decisión anterior sin cambiar el motivo.');
      return;
    }
    const data = pending ?? { requestId: item.id, operationId: crypto.randomUUID(), outcome: this.decisionOutcome(), reason };
    this.pendingDecision.set(data); this.busy.set(true); this.actionError.set('');
    this.http.post(`/api/workshops/${this.workshop.id}/deletion-requests/${item.id}/decisions`,
      { operationId: data.operationId, outcome: data.outcome, reason: data.reason })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.busy.set(false); this.pendingDecision.set(null); this.cancelDecision(); this.referencesFor.set(null);
          this.references.set(null); this.notice.set('Decisión registrada. No se eliminaron datos.'); this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          if (error instanceof HttpErrorResponse && [400, 401, 403, 404, 409].includes(error.status)) {
            this.pendingDecision.set(null);
            this.actionError.set('No se pudo registrar la decisión. Comprueba el estado de la solicitud y sus bloqueos.');
          } else {
            this.actionError.set('No pudimos confirmar la decisión. Reintenta sin modificar el motivo.');
          }
        },
      });
  }

  protected beginApproval(item: PrivacyRequest, disposition: ApprovalDisposition): void {
    this.approvalFor.set(item.id); this.approvalDisposition.set(disposition);
    this.approvalReason.reset(); this.retainUntil.reset(); this.actionError.set('');
  }
  protected cancelApproval(): void {
    this.approvalFor.set(null); this.approvalReason.reset(); this.retainUntil.reset();
  }
  protected submitApproval(item: PrivacyRequest): void {
    if (!this.workshop || this.approvalFor() !== item.id) return;
    const reason = this.approvalReason.value.trim();
    if (reason.length < 3) { this.actionError.set('Indica una justificación de al menos 3 caracteres.'); return; }
    const disposition = this.approvalDisposition();
    if (disposition === 'CONSERVATION') {
      if (!this.retainUntil.value) { this.actionError.set('Indica la fecha de conservación.'); return; }
      const retainUntil = new Date(this.retainUntil.value);
      if (Number.isNaN(retainUntil.getTime())) { this.actionError.set('Indica una fecha válida.'); return; }
      this.postApproval(item, disposition, reason, {
        operationId: crypto.randomUUID(), kind: 'LEGAL_HOLD', scope: 'CUSTOMER_PROFILE',
        recordId: null, justification: reason, retainUntil: retainUntil.toISOString(),
      });
      return;
    }
    this.postApproval(item, disposition, reason);
  }
  private postApproval(item: PrivacyRequest, disposition: ApprovalDisposition, reason: string, conservation?: object): void {
    const workshop = this.workshop;
    if (!workshop || this.busy()) return;
    const operationId = crypto.randomUUID();
    this.busy.set(true); this.actionError.set(''); this.notice.set('');
    this.http.post(`/api/workshops/${workshop.id}/deletion-requests/${item.id}/approvals`,
      { operationId, disposition, reason })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          if (!conservation) {
            this.finishPrivacyAction('Aprobación registrada. No se eliminaron datos.');
            return;
          }
          this.http.post(`/api/workshops/${workshop.id}/deletion-requests/${item.id}/conservation`, conservation)
            .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
              next: () => this.finishPrivacyAction('Conservación registrada. No se eliminaron datos.'),
              error: () => { this.busy.set(false); this.actionError.set('No pudimos registrar la conservación.'); },
            });
        },
        error: () => { this.busy.set(false); this.actionError.set('No pudimos registrar la aprobación.'); },
      });
  }
  private finishPrivacyAction(message: string): void {
    this.busy.set(false); this.cancelApproval(); this.referencesFor.set(null); this.references.set(null);
    this.notice.set(message); this.load();
  }

  protected beginAnonymization(item: PrivacyRequest): void {
    this.anonymizationFor.set(item.id); this.anonymizationReason.reset(); this.actionError.set('');
  }
  protected cancelAnonymization(): void { this.anonymizationFor.set(null); this.anonymizationReason.reset(); }
  protected prepareAnonymization(item: PrivacyRequest): void {
    if (!this.workshop || this.anonymizationFor() !== item.id) return;
    const justification = this.anonymizationReason.value.trim();
    if (justification.length < 3) { this.actionError.set('Indica una justificación de al menos 3 caracteres.'); return; }
    this.busy.set(true); this.actionError.set('');
    this.http.post(`/api/workshops/${this.workshop.id}/deletion-requests/${item.id}/anonymization`, {
      operationId: crypto.randomUUID(),
      categories: ['CUSTOMER_PROFILE', 'MEASUREMENTS', 'PORTAL_ACCESS', 'COMMUNICATIONS', 'CUSTOMER_NOTES'],
      justification,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.cancelAnonymization(); this.notice.set('Plan de anonimización preparado. No se modificaron datos.'); this.load(); },
      error: () => { this.busy.set(false); this.actionError.set('No pudimos preparar el plan. Revisa los bloqueos activos.'); },
    });
  }
  protected attemptSuppression(item: PrivacyRequest): void {
    if (!this.workshop || this.busy()) return;
    this.busy.set(true); this.actionError.set('');
    this.http.post(`/api/workshops/${this.workshop.id}/deletion-requests/${item.id}/suppression-attempt`, {
      operationId: crypto.randomUUID(),
      reason: 'Solicitud de ejecución real registrada para revisión autorizada.',
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.notice.set('Supresión bloqueada. No se eliminaron ni anonimizó datos.'); this.load(); },
      error: () => { this.busy.set(false); this.actionError.set('No pudimos registrar el bloqueo de supresión.'); },
    });
  }

  private update(item: PrivacyRequest, action: string, body: object, message: string): void {
    if (!this.workshop || !this.allowed || this.busy()) return;
    this.busy.set(true); this.actionError.set(''); this.notice.set('');
    this.http.post(`/api/workshops/${this.workshop.id}/deletion-requests/${item.id}/${action}`, body)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.busy.set(false); this.cancelConfirmation(); this.referencesFor.set(null); this.references.set(null);
          this.notice.set(message); this.load();
        },
        error: () => { this.busy.set(false); this.actionError.set('No pudimos actualizar la solicitud. Inténtalo nuevamente.'); },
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
