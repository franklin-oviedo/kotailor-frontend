import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';
import { allocateCharge, parseMoneyCents, previewReceipt } from './inventory-preview';
import { formatDop } from '../shared/money';

type Section = 'expenses' | 'inventory';
type InventoryUnitCode = 'm' | 'cm' | 'mm' | 'yd' | 'g' | 'kg' | 'lb' | 'ml' | 'l' | 'unit' | 'dozen' | 'hundred' | 'package';
type UnitFamily = 'length' | 'mass' | 'volume' | 'count';
type PaymentMethod = 'cash' | 'transfer' | 'card' | 'other';

interface ExpenseCategory { id: string; name: string; active: boolean }
interface Expense {
  id: string; categoryId: string; categoryName: string; occurredOn: string; amountCents: number;
  description: string; supplierName: string | null; reference: string | null; createdAt: string; createdBy: string;
}
interface MaterialUnit { id: string; unitCode: string; label: string; factorToBase: string }
interface Material {
  id: string; name: string; unitFamily: UnitFamily; baseUnitCode: InventoryUnitCode;
  balance: string; averageCostCentsPerBaseUnit: string; units: MaterialUnit[];
}
interface Receipt {
  id: string; receivedOn: string; supplierName: string | null; documentReference: string | null;
  subtotalCents: number; taxCents: number; additionalChargesCents: number; totalCents: number;
  paidCents: number; balanceCents: number; createdAt: string; createdBy: string;
}
interface ReceiptLine {
  id: string; materialId: string; materialName: string; quantity: string; unitCode: string;
  unitLabel: string; factorToBase: string; baseQuantity: string; unitPriceCents: number;
  discountCents: number; subtotalCents: number; taxCents: number | null;
  taxIncludedInInventoryCost: boolean | null; additionalChargeCents: number; inventoryCostCents: number;
}
interface ReceiptPayment {
  id: string; amountCents: number; method: PaymentMethod; reference: string | null;
  createdAt: string; createdBy: string;
}
interface ReceiptDetail extends Receipt { lines: ReceiptLine[]; payments: ReceiptPayment[] }
interface Movement {
  id: string; materialId: string; materialName: string; kind: 'receipt' | 'adjustment_in' | 'adjustment_out';
  quantityBase: string; unitCode: string; unitLabel: string; factorToBase: string; balanceAfter: string;
  unitCostCentsPerBaseUnit: string; totalCostCents: number; receiptId: string | null;
  correctsMovementId: string | null; correctedByMovementId: string | null;
  reason: string | null; createdAt: string; createdBy: string;
}
interface PurchaseUnitDraft { unitCode: InventoryUnitCode; label: string; factorToBase?: string }
interface ReceiptDraftLine {
  lineId: string; materialId: string; quantity: string; unitId: string;
  unitPrice: string; discount: string; tax: string; taxIncludedInInventoryCost: boolean;
}
const units: Array<{ code: InventoryUnitCode; label: string; family: UnitFamily }> = [
  { code: 'm', label: 'Metro', family: 'length' },
  { code: 'cm', label: 'Centímetro', family: 'length' },
  { code: 'mm', label: 'Milímetro', family: 'length' },
  { code: 'yd', label: 'Yarda', family: 'length' },
  { code: 'g', label: 'Gramo', family: 'mass' },
  { code: 'kg', label: 'Kilogramo', family: 'mass' },
  { code: 'lb', label: 'Libra', family: 'mass' },
  { code: 'ml', label: 'Mililitro', family: 'volume' },
  { code: 'l', label: 'Litro', family: 'volume' },
  { code: 'unit', label: 'Unidad', family: 'count' },
  { code: 'dozen', label: 'Docena', family: 'count' },
  { code: 'hundred', label: 'Centena', family: 'count' },
  { code: 'package', label: 'Presentación comercial', family: 'length' },
];

function todayInSantoDomingo(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

@Component({
  selector: 'app-inventory',
  imports: [ReactiveFormsModule, Shell],
  templateUrl: './inventory.html',
  styleUrls: ['./inventory.scss', './inventory-buttons.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Inventory {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly canManage = this.workshop?.role === MembershipRole.Owner
    || this.workshop?.role === MembershipRole.Manager;
  protected readonly section = signal<Section>('expenses');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly categories = signal<ExpenseCategory[]>([]);
  protected readonly expenses = signal<Expense[]>([]);
  protected readonly materials = signal<Material[]>([]);
  protected readonly receipts = signal<Receipt[]>([]);
  protected readonly receiptDetail = signal<ReceiptDetail | null>(null);
  protected readonly selectedMaterialId = signal('');
  protected readonly movements = signal<Movement[]>([]);
  protected readonly movementsLoading = signal(false);
  protected readonly purchaseUnits = signal<PurchaseUnitDraft[]>([]);
  protected readonly newUnitCode = signal<InventoryUnitCode>('package');
  protected readonly paymentMethods: Array<{ value: PaymentMethod; label: string }> = [
    { value: 'cash', label: 'Efectivo' },
    { value: 'transfer', label: 'Transferencia' },
    { value: 'card', label: 'Tarjeta' },
    { value: 'other', label: 'Otro' },
  ];
  protected readonly allUnits = units;
  protected readonly activeMaterial = computed(
    () => this.materials().find((material) => material.id === this.selectedMaterialId()) ?? null,
  );
  protected readonly purchasePreview = computed(() => {
    const taxValues = this.receiptLines().map((line) => line.tax.trim() ? parseMoneyCents(line.tax) : 0n);
    if (taxValues.some((value) => value === null)) return null;
    const charge = this.chargeAmount().trim() ? parseMoneyCents(this.chargeAmount()) : 0n;
    if (charge === null) return null;
    const lines = this.receiptLines().map((line) => ({
      id: line.lineId, quantity: line.quantity, unitPrice: line.unitPrice, discount: line.discount || '0',
    }));
    const taxTotal = taxValues.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n);
    const preview = previewReceipt(lines, charge, taxTotal);
    if (!preview) return null;
    const taxByLine = new Map(this.receiptLines().map((line, index) => [
      line.lineId, taxValues[index] ?? 0n,
    ]));
    return {
      ...preview,
      lines: preview.lines.map((line) => ({
        ...line,
        inventoryCostCents: line.subtotalCents
          + (this.receiptLines().find((draft) => draft.lineId === line.id)?.taxIncludedInInventoryCost
            ? taxByLine.get(line.id) ?? 0n : 0n)
          + line.chargeCents,
      })),
    };
  });
  protected readonly categoryForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
  });
  protected readonly expenseForm = new FormGroup({
    categoryId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    occurredOn: new FormControl(todayInSantoDomingo(), { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] }),
    supplierName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
    reference: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
  });
  protected readonly materialForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    baseUnitCode: new FormControl<InventoryUnitCode>('m', { nonNullable: true }),
  });
  protected readonly receiptDate = signal(todayInSantoDomingo());
  protected readonly receiptSupplier = signal('');
  protected readonly receiptDocument = signal('');
  protected readonly receiptLines = signal<ReceiptDraftLine[]>([this.newReceiptLine()]);
  protected readonly chargeDescription = signal('');
  protected readonly chargeAmount = signal('');
  protected readonly paymentAmount = signal('');
  protected readonly paymentMethod = signal<PaymentMethod>('transfer');
  protected readonly paymentReference = signal('');
  protected readonly adjustmentDirection = signal<'in' | 'out'>('out');
  protected readonly adjustmentQuantity = signal('');
  protected readonly adjustmentCost = signal('');
  protected readonly adjustmentReason = signal('');
  protected readonly correctionMovementId = signal('');
  private readonly pendingRequests = new Map<string, { fingerprint: string; id: string }>();
  private readonly dateFormatter = new Intl.DateTimeFormat('es-DO', {
    dateStyle: 'medium', timeZone: 'America/Santo_Domingo',
  });

  constructor() {
    if (this.workshop && this.canManage) this.reload();
  }

  protected get base(): string {
    return `/api/workshops/${encodeURIComponent(this.workshop?.id ?? '')}`;
  }

  protected purchaseUnitChoices(): Array<{ code: InventoryUnitCode; label: string; family: UnitFamily }> {
    const baseCode = this.materialForm.controls.baseUnitCode.value;
    const family = units.find((unit) => unit.code === baseCode)?.family;
    return units.filter((unit) => unit.family === family || unit.code === 'package');
  }

  protected changeBaseUnit(event: Event): void {
    const next = this.inputValue(event) as InventoryUnitCode;
    const previous = this.materialForm.controls.baseUnitCode.value;
    this.materialForm.controls.baseUnitCode.setValue(next);
    if (previous !== next && this.purchaseUnits().length) {
      this.purchaseUnits.set([]);
      this.error.set('Cambiar la unidad base quitó las presentaciones configuradas; vuelve a agregarlas.');
    }
    if (this.newUnitCode() !== 'package'
      && !this.purchaseUnitChoices().some((unit) => unit.code === this.newUnitCode())) {
      this.newUnitCode.set('package');
    }
  }

  protected reload(): void {
    if (!this.workshop || !this.canManage) return;
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      categories: this.http.get<{ categories: ExpenseCategory[] }>(`${this.base}/expense-categories`),
      expenses: this.http.get<{ expenses: Expense[] }>(`${this.base}/expenses`),
      materials: this.http.get<{ materials: Material[] }>(`${this.base}/inventory/materials`),
      receipts: this.http.get<{ receipts: Receipt[] }>(`${this.base}/inventory/receipts`),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.categories.set(data.categories.categories);
        this.expenses.set(data.expenses.expenses);
        this.materials.set(data.materials.materials);
        this.receipts.set(data.receipts.receipts);
        if (!this.receiptLines()[0]?.materialId && data.materials.materials.length) {
          this.setReceiptLineMaterial(0, data.materials.materials[0].id);
        }
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(this.errorText(error, 'No pudimos cargar gastos e inventario.'));
      },
    });
  }

  protected saveCategory(): void {
    if (this.categoryForm.invalid || this.saving()) {
      this.categoryForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.http.post<ExpenseCategory>(`${this.base}/expense-categories`, this.categoryForm.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.categoryForm.reset({ name: '' });
          this.notice.set('Categoría creada.');
          this.saving.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(this.errorText(error, 'No pudimos crear la categoría.'));
        },
      });
  }

  protected saveExpense(): void {
    const amount = parseMoneyCents(this.expenseForm.controls.amount.value);
    if (this.expenseForm.invalid || amount === null || amount <= 0n || this.saving()) {
      this.expenseForm.markAllAsTouched();
      this.error.set('Revisa la categoría y el importe del gasto.');
      return;
    }
    const { amount: _amount, ...raw } = this.expenseForm.getRawValue();
    const payload = {
      ...raw,
      amountCents: Number(amount),
      supplierName: raw.supplierName.trim() || null,
      reference: raw.reference.trim() || null,
    };
    const requestId = this.requestId('expense', payload);
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ id: string }>(`${this.base}/expenses`, { ...payload, requestId })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.clearRequest('expense');
          this.expenseForm.reset({
            categoryId: '', occurredOn: todayInSantoDomingo(), amount: '',
            description: '', supplierName: '', reference: '',
          });
          this.notice.set('Gasto registrado.');
          this.saving.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(this.errorText(error, 'No pudimos registrar el gasto.'));
        },
      });
  }

  protected addPurchaseUnit(): void {
    const code = this.newUnitCode();
    const label = this.unitLabelInput.trim();
    if (!label || this.purchaseUnits().some((unit) => unit.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
      this.error.set('Indica un nombre único para la presentación.');
      return;
    }
    const custom = code === 'package';
    const factor = custom ? this.packageFactorInput.trim() : '';
    if (custom && (!factor || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(factor)
      || BigInt(factor.replace('.', '')) <= 0n)) {
      this.error.set('La presentación requiere una equivalencia positiva con la unidad base.');
      return;
    }
    if (!custom && this.purchaseUnits().some((unit) => unit.unitCode === code)) {
      this.error.set('Esa unidad ya está agregada.');
      return;
    }
    this.purchaseUnits.update((unitsForMaterial) => [...unitsForMaterial, {
      unitCode: code, label, ...(custom ? { factorToBase: factor } : {}),
    }]);
    this.unitLabelInput = '';
    this.packageFactorInput = '';
    this.error.set('');
  }

  protected removePurchaseUnit(index: number): void {
    this.purchaseUnits.update((items) => items.filter((_unit, position) => position !== index));
  }

  protected unitLabelInput = '';
  protected packageFactorInput = '';

  protected saveMaterial(): void {
    if (this.materialForm.invalid || this.saving()) {
      this.materialForm.markAllAsTouched();
      return;
    }
    const payload = { ...this.materialForm.getRawValue(), purchaseUnits: this.purchaseUnits() };
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ id: string }>(`${this.base}/inventory/materials`, payload)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.materialForm.reset({ name: '', baseUnitCode: 'm' });
          this.purchaseUnits.set([]);
          this.notice.set('Material creado con sus unidades de compra.');
          this.saving.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(this.errorText(error, 'No pudimos crear el material.'));
        },
      });
  }

  protected updateReceiptLine(index: number, field: keyof ReceiptDraftLine, value: string | boolean): void {
    this.receiptLines.update((lines) => lines.map((line, position) => {
      if (position !== index) return line;
      if (field === 'taxIncludedInInventoryCost') {
        return { ...line, taxIncludedInInventoryCost: Boolean(value) };
      }
      return { ...line, [field]: String(value) };
    }));
  }

  protected setReceiptLineMaterial(index: number, materialId: string): void {
    const material = this.materials().find((item) => item.id === materialId);
    this.receiptLines.update((lines) => lines.map((line, position) => position === index
      ? { ...line, materialId, unitId: material?.units.find((unit) => unit.unitCode === material.baseUnitCode)?.id ?? '' }
      : line));
  }

  protected lineUnits(line: ReceiptDraftLine): MaterialUnit[] {
    return this.materials().find((material) => material.id === line.materialId)?.units ?? [];
  }

  protected addReceiptLine(): void {
    this.receiptLines.update((lines) => [...lines, this.newReceiptLine(this.materials()[0])]);
  }

  protected removeReceiptLine(index: number): void {
    this.receiptLines.update((lines) => lines.length <= 1
      ? lines : lines.filter((_line, position) => position !== index));
  }

  protected saveReceipt(): void {
    const preview = this.purchasePreview();
    const lines = this.receiptLines();
    if (!this.materials().length || !preview || lines.some((line) =>
      !line.materialId || !line.unitId || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(line.quantity)
      || parseMoneyCents(line.tax || '0') === null)) {
      this.error.set('Completa materiales, cantidades, precios, descuentos e impuestos con valores válidos.');
      return;
    }
    const chargeCents = this.chargeAmount().trim() ? parseMoneyCents(this.chargeAmount()) : 0n;
    if (chargeCents === null || (chargeCents > 0n && preview.subtotalCents === 0n)) {
      this.error.set('Los cargos requieren líneas con subtotal mayor que cero.');
      return;
    }
    const payload = {
      receivedOn: this.receiptDate(),
      supplierName: this.receiptSupplier().trim() || null,
      documentReference: this.receiptDocument().trim() || null,
      lines: lines.map((line) => ({
        lineId: line.lineId,
        materialId: line.materialId,
        quantity: line.quantity,
        unitId: line.unitId,
        unitPriceCents: Number(parseMoneyCents(line.unitPrice)),
        discountCents: Number(parseMoneyCents(line.discount || '0')),
        taxCents: line.tax.trim() ? Number(parseMoneyCents(line.tax)) : null,
        taxIncludedInInventoryCost: line.tax.trim() ? line.taxIncludedInInventoryCost : null,
      })),
      charges: chargeCents > 0n ? [{
        description: this.chargeDescription().trim() || 'Cargo adicional',
        amountCents: Number(chargeCents),
      }] : [],
    };
    if (this.saving()) return;
    const requestId = this.requestId('receipt', payload);
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ id: string }>(`${this.base}/inventory/receipts`, { ...payload, requestId })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.clearRequest('receipt');
          this.notice.set('Recepción confirmada; el inventario se actualizó.');
          this.saving.set(false);
          this.receiptLines.set([this.newReceiptLine(this.materials()[0])]);
          this.receiptSupplier.set('');
          this.receiptDocument.set('');
          this.chargeDescription.set('');
          this.chargeAmount.set('');
          this.openReceipt(result.id);
          this.reload();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(this.errorText(error, 'No pudimos confirmar la recepción.'));
        },
      });
  }

  protected openReceipt(receiptId: string): void {
    this.detailLoading.set(true);
    this.error.set('');
    this.http.get<ReceiptDetail>(`${this.base}/inventory/receipts/${encodeURIComponent(receiptId)}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (detail) => {
          this.receiptDetail.set(detail);
          this.paymentAmount.set('');
          this.paymentReference.set('');
          this.detailLoading.set(false);
        },
        error: (error: unknown) => {
          this.detailLoading.set(false);
          this.error.set(this.errorText(error, 'No pudimos cargar el historial de la recepción.'));
        },
      });
  }

  protected closeReceipt(): void {
    this.receiptDetail.set(null);
  }

  protected savePayment(): void {
    const receipt = this.receiptDetail();
    const amount = parseMoneyCents(this.paymentAmount());
    if (!receipt || amount === null || amount <= 0n || amount > BigInt(receipt.totalCents - receipt.paidCents)) {
      this.error.set('El pago debe ser mayor que cero y no superar el saldo pendiente.');
      return;
    }
    const payload = {
      amountCents: Number(amount), method: this.paymentMethod(),
      reference: this.paymentReference().trim() || null,
    };
    const key = `payment:${receipt.id}`;
    const requestId = this.requestId(key, payload);
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ id: string }>(
      `${this.base}/inventory/receipts/${encodeURIComponent(receipt.id)}/payments`,
      { ...payload, requestId },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.clearRequest(key);
        this.notice.set('Pago registrado en el historial del proveedor.');
        this.saving.set(false);
        this.openReceipt(receipt.id);
        this.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(this.errorText(error, 'No pudimos registrar el pago.'));
      },
    });
  }

  protected selectMaterial(materialId: string): void {
    this.selectedMaterialId.set(materialId);
    this.movements.set([]);
    if (!materialId) return;
    const material = this.materials().find((entry) => entry.id === materialId);
    this.adjustmentUnitId.set(material?.units.find((unit) => unit.unitCode === material.baseUnitCode)?.id ?? '');
    this.movementsLoading.set(true);
    this.http.get<{ movements: Movement[] }>(
      `${this.base}/inventory/materials/${encodeURIComponent(materialId)}/movements`,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.movements.set(result.movements);
        this.movementsLoading.set(false);
      },
      error: (error: unknown) => {
        this.movementsLoading.set(false);
        this.error.set(this.errorText(error, 'No pudimos cargar los movimientos.'));
      },
    });
  }

  protected saveAdjustment(): void {
    const material = this.activeMaterial();
    const quantity = this.adjustmentQuantity().trim();
    const reason = this.adjustmentReason().trim();
    const totalCost = this.adjustmentCost().trim();
    const totalCostCents = totalCost ? parseMoneyCents(totalCost) : null;
    const unitId = material?.units.find((unit) => unit.id === this.adjustmentUnitId())?.id;
    if (!material || !unitId || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(quantity)
      || quantity === '0' || !reason
      || (this.adjustmentDirection() === 'in' && !this.correctionMovementId() && totalCostCents === null)
      || (this.adjustmentDirection() === 'out' && totalCost)) {
      this.error.set('Revisa la cantidad, unidad, motivo y costo de la corrección.');
      return;
    }
    const payload = {
      direction: this.adjustmentDirection(), quantity, unitId, reason,
      ...(this.adjustmentDirection() === 'in' && !this.correctionMovementId()
        ? { totalCostCents: Number(totalCostCents) } : {}),
      ...(this.correctionMovementId() ? { correctsMovementId: this.correctionMovementId() } : {}),
    };
    const key = `adjustment:${material.id}`;
    const requestId = this.requestId(key, payload);
    this.saving.set(true);
    this.error.set('');
    this.http.post<{ id: string }>(
      `${this.base}/inventory/materials/${encodeURIComponent(material.id)}/adjustments`,
      { ...payload, requestId },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.clearRequest(key);
        this.notice.set('Ajuste compensatorio registrado; el movimiento original se conserva.');
        this.saving.set(false);
        this.adjustmentQuantity.set('');
        this.adjustmentCost.set('');
        this.adjustmentReason.set('');
        this.correctionMovementId.set('');
        this.reload();
        this.selectMaterial(material.id);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(this.errorText(error, 'No pudimos registrar el ajuste.'));
      },
    });
  }

  protected setAdjustmentUnitId(value: string): void { this.adjustmentUnitId.set(value); }
  protected readonly adjustmentUnitId = signal('');

  protected money(cents: number | bigint | string): string {
    return formatDop(Number(cents));
  }

  protected date(value: string): string {
    const safeDate = value.length === 10 ? `${value}T12:00:00Z` : value;
    const parsed = new Date(safeDate);
    return Number.isNaN(parsed.getTime()) ? value : this.dateFormatter.format(parsed);
  }

  protected methodLabel(method: PaymentMethod): string {
    return this.paymentMethods.find((entry) => entry.value === method)?.label ?? 'Otro';
  }

  protected movementLabel(kind: Movement['kind']): string {
    return kind === 'receipt' ? 'Recepción' : kind === 'adjustment_in' ? 'Ajuste de entrada' : 'Ajuste de salida';
  }

  protected correctionLabel(movement: Movement): string | null {
    const original = movement.correctsMovementId
      ? this.movements().find((entry) => entry.id === movement.correctsMovementId) : null;
    if (original) return `Compensa ${this.movementLabel(original.kind).toLocaleLowerCase()} · ${this.date(original.createdAt)}`;
    return movement.correctedByMovementId ? 'Movimiento compensado' : null;
  }

  protected receiptTaxCost(line: ReceiptLine): string {
    if (line.taxCents === null) return 'Sin impuesto informado';
    return line.taxIncludedInInventoryCost ? 'Impuesto incluido en costo' : 'Impuesto conservado fuera del costo';
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected setSection(section: Section): void {
    this.section.set(section);
    this.notice.set('');
    this.error.set('');
  }

  protected setReceiptDate(event: Event): void { this.receiptDate.set(this.inputValue(event)); }
  protected setReceiptSupplier(event: Event): void { this.receiptSupplier.set(this.inputValue(event)); }
  protected setReceiptDocument(event: Event): void { this.receiptDocument.set(this.inputValue(event)); }
  protected setChargeDescription(event: Event): void { this.chargeDescription.set(this.inputValue(event)); }
  protected setChargeAmount(event: Event): void { this.chargeAmount.set(this.inputValue(event)); }
  protected setPaymentAmount(event: Event): void { this.paymentAmount.set(this.inputValue(event)); }
  protected setPaymentReference(event: Event): void { this.paymentReference.set(this.inputValue(event)); }
  protected setPaymentMethod(event: Event): void { this.paymentMethod.set(this.inputValue(event) as PaymentMethod); }
  protected setAdjustmentDirection(event: Event): void { this.adjustmentDirection.set(this.inputValue(event) as 'in' | 'out'); }
  protected setAdjustmentQuantity(event: Event): void { this.adjustmentQuantity.set(this.inputValue(event)); }
  protected setAdjustmentCost(event: Event): void { this.adjustmentCost.set(this.inputValue(event)); }
  protected setAdjustmentReason(event: Event): void { this.adjustmentReason.set(this.inputValue(event)); }
  protected setCorrectionMovement(event: Event): void {
    const movementId = this.inputValue(event);
    this.correctionMovementId.set(movementId);
    const movement = this.movements().find((entry) => entry.id === movementId);
    const material = this.activeMaterial();
    if (!movement || !material) {
      this.adjustmentCost.set('');
      return;
    }
    this.adjustmentDirection.set(movement.kind === 'adjustment_out' ? 'in' : 'out');
    this.adjustmentQuantity.set(movement.quantityBase);
    this.adjustmentUnitId.set(material.units.find((unit) => unit.unitCode === material.baseUnitCode)?.id ?? '');
    this.adjustmentCost.set('');
    this.adjustmentReason.set(`Compensación de ${this.movementLabel(movement.kind).toLocaleLowerCase()}`);
  }
  protected setNewUnitCode(event: Event): void { this.newUnitCode.set(this.inputValue(event) as InventoryUnitCode); }
  protected setUnitLabel(event: Event): void { this.unitLabelInput = this.inputValue(event); }
  protected setPackageFactor(event: Event): void { this.packageFactorInput = this.inputValue(event); }

  private newReceiptLine(material?: Material): ReceiptDraftLine {
    return {
      lineId: crypto.randomUUID(), materialId: material?.id ?? '',
      quantity: '1', unitId: material?.units.find((unit) => unit.unitCode === material.baseUnitCode)?.id ?? '',
      unitPrice: '', discount: '0', tax: '', taxIncludedInInventoryCost: false,
    };
  }

  private requestId(key: string, payload: unknown): string {
    const fingerprint = JSON.stringify(payload);
    const pending = this.pendingRequests.get(key);
    if (pending?.fingerprint === fingerprint) return pending.id;
    const id = crypto.randomUUID();
    this.pendingRequests.set(key, { fingerprint, id });
    return id;
  }

  private clearRequest(key: string): void { this.pendingRequests.delete(key); }

  private errorText(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 400) return 'Revisa los datos ingresados y vuelve a intentar.';
    if (error.status === 403) return 'No tienes permiso para gestionar este taller.';
    if (error.status === 404) return 'El registro solicitado ya no está disponible.';
    if (error.status === 409) return 'El saldo, el inventario o la solicitud cambió. Actualiza la información e inténtalo otra vez.';
    return fallback;
  }
}
