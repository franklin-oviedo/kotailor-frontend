import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { formatDop } from '../shared/money';

type CostKind = 'material' | 'labor' | 'external' | 'other';
interface Material { id: string; name: string; balance: string; baseUnitCode: string; units: { id: string; label: string }[] }
interface Employee { id: string; name: string; active: boolean }
interface Cost {
  id: string; kind: CostKind; description: string; amountCents: number; materialName: string | null;
  employeeName: string | null; createdBy: string; createdAt: string; reversed: boolean;
  reversesId: string | null; materialReturned: boolean | null;
}
interface CostSummary {
  costs: Cost[]; totalCents: number; salesCents: number; grossMarginCents: number; grossMarginPercent: number | null;
  pagination: { page: number; pageSize: number }; hasMore: boolean;
}

@Component({
  selector: 'app-order-costs',
  imports: [ReactiveFormsModule],
  templateUrl: './order-costs.html',
  styleUrl: './order-payments.scss',
  styles: [`
    .check { display: flex; align-items: center; gap: 8px; }
    .check input { width: auto; min-height: 0; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderCosts {
  readonly workshopId = input.required<string>();
  readonly orderId = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private pending: { fingerprint: string; requestId: string } | null = null;
  private scopeRevision = 0;
  private loadRevision = 0;
  private employeeRevision = 0;
  protected readonly summary = signal<CostSummary | null>(null);
  protected readonly materials = signal<Material[]>([]);
  protected readonly employees = signal<Employee[]>([]);
  protected readonly moreEmployees = signal(false);
  protected readonly employeePage = signal(1);
  protected readonly selectedMaterial = signal('');
  protected readonly units = computed(() => this.materials().find((item) => item.id === this.selectedMaterial())?.units ?? []);
  protected readonly loading = signal(false);
  protected readonly loadingEmployees = signal(false);
  protected readonly saving = signal(false);
  protected readonly uncertain = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly correcting = signal<Cost | null>(null);
  protected readonly form = new FormGroup({
    kind: new FormControl<CostKind>('material', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(300)] }),
    materialId: new FormControl('', { nonNullable: true }),
    unitId: new FormControl('', { nonNullable: true }),
    quantity: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true }),
    employeeId: new FormControl('', { nonNullable: true }),
    tax: new FormControl('0', { nonNullable: true }),
    taxIncluded: new FormControl(false, { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }),
    returnMaterial: new FormControl(true, { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      this.workshopId(); this.orderId();
      this.scopeRevision++;
      this.summary.set(null); this.materials.set([]); this.employees.set([]);
      this.correcting.set(null); this.saving.set(false); this.notice.set('');
      this.resetForm();
      this.pending = null; this.uncertain.set(false);
      this.refresh();
    });
  }

  private get base(): string { return `/api/workshops/${this.workshopId()}`; }
  private get url(): string { return `${this.base}/orders/${this.orderId()}/production-costs`; }
  protected readonly money = formatDop;
  protected label(kind: CostKind): string {
    return { material: 'Material', labor: 'Mano de obra', external: 'Servicio externo', other: 'Otro costo' }[kind];
  }
  protected date(value: string): string {
    return new Intl.DateTimeFormat('es-DO', { dateStyle: 'medium', timeStyle: 'short',
      timeZone: 'America/Santo_Domingo' }).format(new Date(value));
  }
  protected refresh(page = 1): void {
    const revision = ++this.loadRevision;
    this.employeeRevision++;
    this.loadingEmployees.set(false);
    this.loading.set(true); this.error.set('');
    forkJoin({
      summary: this.http.get<CostSummary>(this.url, page === 1 ? {} : { params: { page } }),
      materials: this.http.get<{ materials: Material[] }>(`${this.base}/inventory/materials`),
      employees: this.http.get<{ employees: Employee[]; hasMore: boolean }>(`${this.base}/employees`, { params: { page: 1, pageSize: 100 } }),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        if (revision !== this.loadRevision) return;
        this.summary.set(data.summary); this.materials.set(data.materials.materials);
        this.employees.set(data.employees.employees.filter((employee) => employee.active));
        this.moreEmployees.set(data.employees.hasMore); this.employeePage.set(1); this.loading.set(false);
      },
      error: () => {
        if (revision !== this.loadRevision) return;
        this.loading.set(false); this.error.set('No pudimos cargar los costos y recursos. Inténtalo de nuevo.');
      },
    });
  }
  protected loadMoreEmployees(): void {
    if (this.loadingEmployees()) return;
    const revision = ++this.employeeRevision;
    this.loadingEmployees.set(true);
    const page = this.employeePage() + 1;
    this.http.get<{ employees: Employee[]; hasMore: boolean }>(`${this.base}/employees`, { params: { page, pageSize: 100 } })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          if (revision !== this.employeeRevision) return;
          this.employees.update((items) => [...items, ...result.employees.filter((employee) => employee.active)]);
          this.moreEmployees.set(result.hasMore); this.employeePage.set(page); this.loadingEmployees.set(false);
        },
        error: () => {
          if (revision !== this.employeeRevision) return;
          this.loadingEmployees.set(false); this.error.set('No pudimos cargar más empleados. Inténtalo de nuevo.');
        },
      });
  }
  protected chooseMaterial(id: string): void {
    this.selectedMaterial.set(id);
    this.form.controls.unitId.setValue('');
  }
  protected beginCorrection(cost: Cost): void {
    if (this.uncertain()) return;
    this.correcting.set(cost); this.form.controls.reason.setValue(''); this.form.controls.returnMaterial.setValue(true);
    this.error.set(''); this.notice.set('');
  }
  protected cancelCorrection(): void {
    if (!this.uncertain()) this.correcting.set(null);
  }
  protected submit(): void {
    if (this.saving() || !this.summary()) return;
    const value = this.form.getRawValue();
    const correction = this.correcting();
    let payload: Record<string, unknown>;
    let url = this.url;
    if (correction) {
      if (!value.reason.trim() || this.form.controls.reason.invalid) {
        this.error.set('Indica el motivo de la corrección.'); return;
      }
      payload = { reason: value.reason.trim(),
        ...(correction.kind === 'material' ? { returnMaterial: value.returnMaterial } : {}) };
      url += `/${correction.id}/reverse`;
    } else {
      if (this.form.controls.description.invalid || !value.description.trim()) {
        this.error.set('Indica la descripción del costo.'); return;
      }
      const description = value.description.trim();
      if (value.kind === 'material') {
        if (!value.materialId || !value.unitId || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(value.quantity)
            || !/[1-9]/.test(value.quantity)) {
          this.error.set('Selecciona el material y su unidad e indica una cantidad mayor que cero.'); return;
        }
        payload = { kind: value.kind, description, materialId: value.materialId, unitId: value.unitId, quantity: value.quantity };
      } else {
        const amountCents = this.parseCents(value.amount);
        if (amountCents === null || amountCents <= 0) { this.error.set('Indica un monto válido mayor que cero.'); return; }
        payload = { kind: value.kind, description, amountCents };
        if (value.kind === 'labor') payload['employeeId'] = value.employeeId || null;
        if (value.kind === 'external') {
          const taxCents = this.parseCents(value.tax);
          if (taxCents === null) { this.error.set('Indica el impuesto informado o escribe cero.'); return; }
          payload['taxCents'] = taxCents; payload['taxIncluded'] = value.taxIncluded;
        }
      }
    }
    const fingerprint = JSON.stringify({ url, payload });
    if (this.uncertain() && this.pending?.fingerprint !== fingerprint) {
      this.error.set('El resultado anterior es incierto. Reintenta con los mismos datos antes de cambiar el formulario.'); return;
    }
    if (this.pending?.fingerprint !== fingerprint) this.pending = { fingerprint, requestId: crypto.randomUUID() };
    const revision = this.scopeRevision;
    this.saving.set(true); this.error.set(''); this.notice.set('');
    this.http.post(url, { ...payload, requestId: this.pending.requestId }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (revision !== this.scopeRevision) return;
        this.pending = null; this.uncertain.set(false); this.saving.set(false); this.correcting.set(null);
        this.resetForm(); this.notice.set('Movimiento registrado.'); this.refresh();
      },
      error: (error: HttpErrorResponse) => {
        if (revision !== this.scopeRevision) return;
        this.saving.set(false);
        this.uncertain.set(error.status === 0 || error.status >= 500);
        this.error.set(error.status === 409
          ? 'El costo ya cambió o no hay existencias suficientes. Actualiza los datos.'
          : this.uncertain() ? 'No pudimos confirmar el resultado. Reintenta sin cambiar los datos.'
            : 'No pudimos registrar el movimiento. Revisa los datos y permisos.');
      },
    });
  }
  private parseCents(value: string): number | null {
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
    const [whole, fraction = ''] = value.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }
  private resetForm(): void {
    this.form.reset({ kind: 'material', description: '', materialId: '', unitId: '', quantity: '',
      amount: '', employeeId: '', tax: '0', taxIncluded: false, reason: '', returnMaterial: true });
    this.selectedMaterial.set('');
  }
}
