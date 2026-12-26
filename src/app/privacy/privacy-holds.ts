import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';

type HoldKind = 'LEGAL_HOLD' | 'FINANCIAL_OBLIGATION' | 'TAX_RETENTION' | 'DISPUTE' | 'CONTRACTUAL_OBLIGATION';
type HoldScope = 'CUSTOMER_PROFILE' | 'MEASUREMENTS' | 'PORTAL_ACCESS' | 'ORDER' | 'INVOICE';
interface PrivacyHold {
  id: string; kind: HoldKind; scope: HoldScope; recordId: string | null; justification: string;
  reviewAt: string; createdAt: string; createdByName: string; releasedAt: string | null;
  releasedByName: string | null; releaseReason: string | null;
}
interface HoldInput {
  requestId: string; kind: HoldKind; scope: HoldScope; recordId: string | null; justification: string; reviewAt: string;
}

@Component({
  selector: 'app-privacy-holds',
  imports: [DatePipe, Pagination, ReactiveFormsModule],
  template: `
    <section aria-labelledby="privacy-holds-title">
      <h3 id="privacy-holds-title">Bloqueos de conservación</h3>
      <p>Registra únicamente el alcance afectado y el motivo proporcionado. La revisión y la ejecución de eliminación aún no están disponibles.</p>
      @if (loading()) { <p role="status">Consultando bloqueos…</p> }
      @if (loadError()) { <p class="error" role="alert">No pudimos consultar los bloqueos. <button type="button" (click)="load()">Reintentar</button></p> }
      @if (actionError()) { <p class="error" role="alert">{{ actionError() }}</p> }
      @if (notice()) { <p role="status">{{ notice() }}</p> }
      @if (!loading() && !loadError()) {
        @if (holds().length) {
          <ul>
            @for (hold of holds(); track hold.id) {
              <li>
                <strong>{{ kindLabel(hold.kind) }} · {{ scopeLabel(hold.scope) }}</strong>
                <span>{{ hold.releasedAt ? 'Liberado' : 'Activo' }} · Registrado por {{ hold.createdByName }}</span>
                @if (hold.recordId) { <span>Registro: {{ hold.recordId }}</span> }
                <span>Motivo: {{ hold.justification }}</span>
                <span>Revisión prevista: {{ hold.reviewAt | date:'dd/MM/yyyy':'-0400' }}</span>
                @if (hold.releasedAt) {
                  <span>Liberado por {{ hold.releasedByName }}: {{ hold.releaseReason }}</span>
                } @else if (releaseFor() === hold.id) {
                  <label [for]="'release-' + hold.id">Motivo de liberación</label>
                  <textarea [id]="'release-' + hold.id" maxlength="1000" [formControl]="releaseReason"></textarea>
                  <div>
                    <button type="button" [disabled]="saving()" (click)="release(hold)">Confirmar liberación</button>
                    <button type="button" [disabled]="saving()" (click)="cancelRelease()">Cancelar</button>
                  </div>
                } @else {
                  <button type="button" [disabled]="saving()" (click)="beginRelease(hold)">Liberar bloqueo</button>
                }
              </li>
            }
          </ul>
          <app-pagination [info]="pagination()" [busy]="loading() || saving()" label="Paginación de bloqueos" (change)="load($event)" />
        } @else { <p>No hay bloqueos registrados.</p> }
        @if (creating()) {
          <form [formGroup]="form" (ngSubmit)="create()" novalidate>
            <label for="hold-kind">Tipo de bloqueo</label>
            <select id="hold-kind" formControlName="kind">
              <option value="LEGAL_HOLD">Bloqueo legal</option><option value="FINANCIAL_OBLIGATION">Obligación financiera</option>
              <option value="TAX_RETENTION">Conservación fiscal</option><option value="DISPUTE">Reclamación</option>
              <option value="CONTRACTUAL_OBLIGATION">Obligación contractual</option>
            </select>
            <label for="hold-scope">Alcance</label>
            <select id="hold-scope" formControlName="scope">
              <option value="CUSTOMER_PROFILE">Ficha del cliente</option><option value="MEASUREMENTS">Medidas</option>
              <option value="PORTAL_ACCESS">Acceso al portal</option><option value="ORDER">Una orden</option><option value="INVOICE">Una factura</option>
            </select>
            @if (form.controls.scope.value === 'ORDER' || form.controls.scope.value === 'INVOICE') {
              <label for="hold-record">Identificador del registro afectado</label>
              <input id="hold-record" formControlName="recordId" maxlength="36" />
            }
            <label for="hold-reason">Justificación</label>
            <textarea id="hold-reason" formControlName="justification" maxlength="1000"></textarea>
            <label for="hold-review">Fecha de revisión (Santo Domingo)</label>
            <input id="hold-review" type="date" formControlName="reviewDate" />
            <div>
              <button type="submit" [disabled]="saving()">Registrar bloqueo</button>
              <button type="button" [disabled]="saving()" (click)="cancelCreate()">Cancelar</button>
            </div>
          </form>
        } @else { <button type="button" [disabled]="saving()" (click)="beginCreate()">Registrar bloqueo</button> }
      }
    </section>
  `,
  styles: [`
    section { margin-top: 20px; padding: 18px; border: 1px solid #d5e4e6; border-radius: 8px; background: white; }
    h3, p { margin: 0; } h3 { font-size: 18px; } p { margin-top: 10px; color: #4c5659; } .error { color: #9c2020; }
    ul { display: grid; gap: 8px; padding: 0; list-style: none; } li { display: grid; gap: 8px; padding: 12px;
      border: 1px solid #e2e9eb; border-radius: 6px; overflow-wrap: anywhere; }
    form { display: grid; gap: 8px; margin-top: 16px; max-width: 600px; } label { margin-top: 8px; }
    input, select, textarea { width: 100%; padding: 10px; border: 1px solid #aebfc2; border-radius: 6px; font: inherit; }
    textarea { min-height: 76px; resize: vertical; } button { min-height: 44px; margin: 12px 8px 0 0; padding: 8px 14px;
      border: 1px solid #005d74; border-radius: 6px; background: white; color: #005d74; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: not-allowed; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyHolds implements OnInit {
  readonly workshopId = input.required<string>();
  readonly customerId = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private pending: HoldInput | null = null;
  protected readonly holds = signal<PrivacyHold[]>([]);
  protected readonly pagination = signal<PageInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly creating = signal(false);
  protected readonly releaseFor = signal<string | null>(null);
  protected readonly releaseReason = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(1000)] });
  protected readonly form = new FormGroup({
    kind: new FormControl<HoldKind>('LEGAL_HOLD', { nonNullable: true }),
    scope: new FormControl<HoldScope>('CUSTOMER_PROFILE', { nonNullable: true }),
    recordId: new FormControl('', { nonNullable: true }),
    justification: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(1000)] }),
    reviewDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  ngOnInit(): void { this.load(); }
  private get url(): string {
    return `/api/workshops/${encodeURIComponent(this.workshopId())}/customers/${encodeURIComponent(this.customerId())}/privacy-holds`;
  }
  protected load(page: PageRequest = this.pagination() ?? initialPage): void {
    if (this.loading()) return;
    this.loading.set(true); this.loadError.set(false);
    this.http.get<{ holds: PrivacyHold[]; pagination: PageInfo }>(this.url, { params: { page: page.page, pageSize: page.pageSize } })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => { this.holds.set(result.holds); this.pagination.set(result.pagination); this.loading.set(false); },
        error: () => { this.loading.set(false); this.loadError.set(true); },
      });
  }
  protected beginCreate(): void { this.creating.set(true); this.actionError.set(''); this.notice.set(''); }
  protected cancelCreate(): void { this.creating.set(false); this.actionError.set(''); }
  protected beginRelease(hold: PrivacyHold): void { this.releaseFor.set(hold.id); this.releaseReason.reset(); this.actionError.set(''); }
  protected cancelRelease(): void { this.releaseFor.set(null); this.releaseReason.reset(); this.actionError.set(''); }

  protected create(): void {
    if (this.saving()) return;
    const value = this.form.getRawValue();
    const record = value.scope === 'ORDER' || value.scope === 'INVOICE' ? value.recordId.trim() : null;
    if (this.form.invalid || value.justification.trim().length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(value.reviewDate)
      || (record !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record))) {
      this.actionError.set('Completa el motivo, la fecha y el identificador válido del registro cuando corresponda.');
      return;
    }
    const data = { kind: value.kind, scope: value.scope, recordId: record,
      justification: value.justification.trim(), reviewAt: `${value.reviewDate}T04:00:00.000Z` };
    if (this.pending && JSON.stringify({ ...this.pending, requestId: undefined }) !== JSON.stringify({ ...data, requestId: undefined })) {
      this.actionError.set('Reintenta el bloqueo anterior sin modificarlo antes de registrar otro.');
      return;
    }
    this.pending ??= { ...data, requestId: crypto.randomUUID() };
    this.saving.set(true); this.actionError.set('');
    this.http.post(this.url, this.pending).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false); this.pending = null; this.creating.set(false); this.form.reset({ kind: 'LEGAL_HOLD', scope: 'CUSTOMER_PROFILE',
          recordId: '', justification: '', reviewDate: '' }); this.notice.set('Bloqueo registrado.'); this.load(initialPage);
      },
      error: () => { this.saving.set(false); this.actionError.set('No pudimos confirmar el bloqueo. Reintenta sin modificar los datos.'); },
    });
  }

  protected release(hold: PrivacyHold): void {
    const reason = this.releaseReason.value.trim();
    if (this.saving()) return;
    if (this.releaseReason.invalid || reason.length < 3) { this.actionError.set('Indica un motivo de liberación de al menos tres caracteres.'); return; }
    this.saving.set(true); this.actionError.set('');
    this.http.post(`${this.url}/${hold.id}/release`, { reason }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saving.set(false); this.cancelRelease(); this.notice.set('Bloqueo liberado.'); this.load(); },
      error: () => { this.saving.set(false); this.actionError.set('No pudimos confirmar la liberación. Reintenta con el mismo motivo.'); },
    });
  }

  protected kindLabel(kind: HoldKind): string {
    return { LEGAL_HOLD: 'Bloqueo legal', FINANCIAL_OBLIGATION: 'Obligación financiera', TAX_RETENTION: 'Conservación fiscal',
      DISPUTE: 'Reclamación', CONTRACTUAL_OBLIGATION: 'Obligación contractual' }[kind];
  }
  protected scopeLabel(scope: HoldScope): string {
    return { CUSTOMER_PROFILE: 'Ficha del cliente', MEASUREMENTS: 'Medidas', PORTAL_ACCESS: 'Acceso al portal', ORDER: 'Orden', INVOICE: 'Factura' }[scope];
  }
}
