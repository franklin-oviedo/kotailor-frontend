import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnChanges, OnInit, SimpleChanges, afterNextRender, computed, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, FormRecord, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, forkJoin, takeUntil, timeout } from 'rxjs';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';
import { PrivacyRequests } from '../privacy/privacy-requests';
import { PrivacyHolds } from '../privacy/privacy-holds';
import { environment } from '../../environments/environment';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';

enum MeasurementGarment {
  WomensTrousers = 'womens_trousers',
}

interface MeasurementField {
  key: string;
  label: string;
}

interface GarmentDefinition {
  id: string;
  label: string;
  fields: MeasurementField[];
}

interface CustomerDetailData {
  address?: string | null;
  id: string;
  name: string;
  phone: string;
  email: string | null;
  kind: 'person' | 'company';
  documentKind: 'cedula' | 'rnc' | 'passport' | null;
  documentNumber: string | null;
  contactAuthorized: boolean;
  revision: number;
  createdAt: string;
  measurementCatalog: GarmentDefinition[];
}

interface MeasurementVersion {
  id: string;
  version: number;
  measurements: Record<string, number>;
  verifiedAt: string;
  verifiedBy: string;
}

interface VersionList {
  versions: MeasurementVersion[];
  pagination?: PageInfo;
}
interface PendingSubmission {
  id: string;
  measurements: Record<string, number>;
  submittedAt: string;
  submittedBy: string;
}
interface SubmissionResponse { submission: PendingSubmission | null }
interface EmailChangeStatus {
  status: 'none' | 'pending' | 'expired';
  newEmail?: string;
  expiresAt?: string;
  verificationDelivery?: 'pending' | 'accepted' | 'not_confirmed';
  previousNotification?: 'pending' | 'accepted' | 'not_confirmed' | 'not_required';
}

function centimetres(control: AbstractControl<number | null>): ValidationErrors | null {
  const value = control.value;
  return value === null || (Number.isFinite(value) && value > 0 && value <= 999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-8) ? null : { centimetres: true };
}

@Component({
  selector: 'app-customer-detail',
  imports: [DatePipe, NgTemplateOutlet, ReactiveFormsModule, RouterLink, Shell, Pagination, PrivacyRequests, PrivacyHolds],
  templateUrl: './customer-detail.html',
  styleUrl: './customer-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.embedded]': 'embedded()' },
})
export class CustomerDetail implements OnInit, OnChanges {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly garmentSelector = viewChild<ElementRef<HTMLSelectElement>>('garmentSelector');
  private readonly garmentButtons = viewChildren<ElementRef<HTMLButtonElement>>('garmentButton');
  private readonly editName = viewChild<ElementRef<HTMLInputElement>>('editName');
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly emailDialog = viewChild<ElementRef<HTMLDialogElement>>('emailDialog');
  private readonly emailButton = viewChild<ElementRef<HTMLButtonElement>>('emailButton');
  private readonly customerChanged = new Subject<void>();
  readonly customerId = input<string | null>(null);
  readonly embedded = input(false);
  readonly updated = output<void>();
  private resolvedCustomerId: string | null = null;
  private restoreGarmentFocus = false;
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly roles = MembershipRole;
  protected readonly customer = signal<CustomerDetailData | null>(null);
  protected readonly selectedGarment = signal<string>(MeasurementGarment.WomensTrousers);
  protected readonly fields = computed(() =>
    this.customer()?.measurementCatalog.find((item) => item.id === this.selectedGarment())?.fields ?? []);
  protected readonly versions = signal<MeasurementVersion[]>([]);
  protected readonly pendingSubmission = signal<PendingSubmission | null>(null);
  protected readonly historyPage = signal<PageInfo | null>(null);
  private latestVersion: MeasurementVersion | undefined;
  protected readonly loading = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly saving = signal(false);
  protected readonly requiresRefresh = signal(false);
  protected readonly loadError = signal('');
  protected readonly historyError = signal('');
  protected readonly saveError = signal('');
  protected readonly switchError = signal('');
  protected readonly success = signal('');
  protected readonly editing = signal(false);
  protected readonly editingSaving = signal(false);
  protected readonly editError = signal('');
  protected readonly editRequiresRefresh = signal(false);
  protected readonly emailDialogOpen = signal(false);
  protected readonly emailLoading = signal(false);
  protected readonly emailSaving = signal(false);
  protected readonly emailStatus = signal<EmailChangeStatus | null>(null);
  protected readonly emailError = signal('');
  protected readonly emailNotice = signal('');
  protected readonly showPrivacy = signal(false);
  protected readonly privacyEnabled = environment.privacyRequestsEnabled;
  protected readonly email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] });
  protected readonly editForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(120)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(7), Validators.maxLength(30), Validators.pattern(/^[0-9+().\s-]+$/)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    kind: new FormControl<'person' | 'company'>('person', { nonNullable: true }),
    documentKind: new FormControl<'cedula' | 'rnc' | 'passport' | ''>('', { nonNullable: true }),
    documentNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    contactAuthorized: new FormControl(false, { nonNullable: true }),
  });
  protected readonly form = new FormGroup({
    measurements: new FormRecord<FormControl<number | null>>({}),
    confirmed: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
  });

  ngOnInit(): void {
    if (this.embedded()) {
      this.openCustomer(this.customerId());
    } else {
      this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        this.openCustomer(params.get('customerId'));
      });
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.embedded() && changes['customerId'] && !changes['customerId'].firstChange) {
      this.openCustomer(this.customerId());
    }
  }

  private openCustomer(id: string | null): void {
    if (id === this.resolvedCustomerId) return;
    this.customerChanged.next();
    this.resolvedCustomerId = id;
    this.restoreGarmentFocus = false;
    this.customer.set(null);
    this.versions.set([]);
    this.pendingSubmission.set(null);
    this.selectedGarment.set(MeasurementGarment.WomensTrousers);
    this.historyPage.set(null);
    this.latestVersion = undefined;
    this.loadingMore.set(false);
    this.requiresRefresh.set(false);
    this.loadError.set('');
    this.historyError.set('');
    this.saveError.set('');
    this.switchError.set('');
    this.success.set('');
    this.form.reset();
    this.editing.set(false);
    this.editError.set('');
    this.editRequiresRefresh.set(false);
    this.emailDialogOpen.set(false);
    this.emailStatus.set(null);
    this.emailError.set('');
    this.emailNotice.set('');
    this.showPrivacy.set(false);
    this.email.reset();
    if (this.workshop && id) this.load();
  }

  private get url(): string {
    return `/api/workshops/${this.workshop!.id}/customers/${encodeURIComponent(this.resolvedCustomerId!)}`;
  }

  protected load(): void {
    if (!this.workshop || !this.resolvedCustomerId) return;
    this.loading.set(true);
    this.loadError.set('');
    forkJoin({
      customer: this.http.get<CustomerDetailData>(this.url),
      history: this.fetchHistory(),
      pending: this.http.get<SubmissionResponse>(`${this.url}/measurement-submissions`, { params: { garment: this.selectedGarment() } }),
    }).pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ customer, history, pending }) => {
        const definition = customer.measurementCatalog?.find((item) => item.id === this.selectedGarment());
        if (!definition || definition.fields.length === 0) {
          this.loading.set(false);
          this.loadError.set('No pudimos cargar los tipos de medidas. Inténtalo de nuevo.');
          return;
        }
        this.customer.set(customer);
        this.versions.set(history.versions);
        this.historyPage.set(history.pagination ?? null);
        this.latestVersion = history.versions[0];
        this.pendingSubmission.set(pending.submission);
        this.setFields(definition.fields);
        this.resetForm();
        this.loading.set(false);
        if (this.restoreGarmentFocus) {
          this.restoreGarmentFocus = false;
          afterNextRender(() => {
            const button = this.garmentButtons().find((item) =>
              item.nativeElement.dataset['garment'] === this.selectedGarment() &&
              item.nativeElement.getClientRects().length > 0);
            (button?.nativeElement ?? this.garmentSelector()?.nativeElement)?.focus();
          }, { injector: this.injector });
        }
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set('No pudimos cargar la ficha y las medidas. Comprueba el acceso e inténtalo de nuevo.');
      },
    });
  }

  private setFields(fields: MeasurementField[]): void {
    const controls = this.form.controls.measurements;
    for (const key of Object.keys(controls.controls)) controls.removeControl(key);
    for (const field of fields) {
      controls.addControl(field.key, new FormControl<number | null>(null, [Validators.required, centimetres]));
    }
  }

  private resetForm(): void {
    this.form.reset({ measurements: this.pendingSubmission()?.measurements ?? this.latestVersion?.measurements ?? {}, confirmed: false });
  }

  protected changeGarment(select: HTMLSelectElement): void {
    this.selectGarment(select.value);
    select.value = this.selectedGarment();
  }

  protected selectGarment(next: string): void {
    if (this.editing()) {
      this.editError.set('Guarda o descarta la edición de la ficha antes de cambiar de prenda.');
      return;
    }
    if (!this.customer()?.measurementCatalog.some((item) => item.id === next)) {
      this.switchError.set('El tipo de prenda seleccionado no está disponible.');
      return;
    }
    if (next === this.selectedGarment()) return;
    if (this.form.dirty || this.requiresRefresh() || this.saving() || this.loadingMore()) {
      this.switchError.set(this.requiresRefresh()
        ? 'Actualiza y revisa el historial antes de cambiar de prenda.'
        : 'Guarda o descarta los cambios antes de cambiar de prenda.');
      return;
    }
    this.switchError.set('');
    this.saveError.set('');
    this.success.set('');
    this.historyError.set('');
    this.selectedGarment.set(next);
    this.restoreGarmentFocus = true;
    this.load();
  }

  protected discardChanges(): void {
    if (this.requiresRefresh() || this.saving() || this.loadingMore()) return;
    this.resetForm();
    this.switchError.set('');
    this.saveError.set('');
    this.success.set('Cambios descartados.');
  }

  private fetchHistory(page: PageRequest = initialPage) {
    return this.http.get<VersionList>(`${this.url}/measurements`, { params: { garment: this.selectedGarment(), ...page } });
  }

  protected changeHistoryPage(page: PageRequest): void {
    if (this.loadingMore() || this.saving() || this.loading()) return;
    this.loadingMore.set(true);
    this.historyError.set('');
    this.fetchHistory(page)
      .pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (history) => {
          this.versions.set(history.versions);
          this.historyPage.set(history.pagination ?? null);
          this.loadingMore.set(false);
        },
        error: () => {
          this.loadingMore.set(false);
          this.historyError.set('No pudimos cargar las versiones anteriores.');
        },
      });
  }

  protected save(): void {
    if (this.editing() || this.saving() || this.loading() || this.loadingMore() || this.requiresRefresh() || !this.customer()) return;
    this.form.markAllAsTouched();
    const raw = this.form.getRawValue();
    const measurements: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw.measurements)) {
      if (value !== null) measurements[key] = value;
    }
    if (this.form.invalid || Object.keys(measurements).length !== this.fields().length) {
      this.saveError.set('Completa todas las medidas válidas y confirma que fueron verificadas.');
      return;
    }
    this.saving.set(true);
    this.success.set('');
    this.saveError.set('');
    const pending = this.pendingSubmission();
    const target = pending ? `${this.url}/measurement-submissions/${pending.id}/verify` : `${this.url}/measurements`;
    this.http.post(target, {
      garment: this.selectedGarment(), measurements, confirmed: raw.confirmed,
    }).pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.switchError.set('');
        this.success.set('Versión verificada guardada.');
        this.restoreGarmentFocus = true;
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.requiresRefresh.set(true);
        this.saveError.set('No pudimos confirmar el guardado. Actualiza y revisa el historial antes de intentarlo de nuevo.');
      },
    });
  }

  protected refreshHistory(): void {
    if (this.loadingMore()) return;
    this.loadingMore.set(true);
    forkJoin({
      history: this.fetchHistory(),
      pending: this.http.get<SubmissionResponse>(`${this.url}/measurement-submissions`, { params: { garment: this.selectedGarment() } }),
    })
      .pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ history, pending }) => {
          this.versions.set(history.versions);
          this.historyPage.set(history.pagination ?? null);
          this.latestVersion = history.versions[0];
          this.pendingSubmission.set(pending.submission);
          this.loadingMore.set(false);
          this.requiresRefresh.set(false);
          this.saveError.set('');
          this.switchError.set('');
          this.success.set('Historial actualizado. Comprueba si la versión ya fue guardada.');
        },
        error: () => {
          this.loadingMore.set(false);
          this.saveError.set('No pudimos actualizar el historial. Inténtalo de nuevo antes de guardar.');
        },
      });
  }

  protected maskedDocument(customer: CustomerDetailData): string {
    if (!customer.documentNumber) return 'No registrada';
    return customer.documentNumber.length > 4 ? `••••${customer.documentNumber.slice(-4)}` : '••••';
  }

  protected beginEdit(): void {
    const customer = this.customer();
    if (!customer || this.form.dirty || this.saving() || this.loadingMore() || this.requiresRefresh()) return;
    this.editForm.reset({
      name: customer.name, phone: customer.phone, address: customer.address ?? '', kind: customer.kind,
      documentKind: customer.documentKind ?? '', documentNumber: customer.documentNumber ?? '',
      contactAuthorized: customer.contactAuthorized,
    });
    this.editError.set('');
    this.editing.set(true);
    afterNextRender(() => this.editName()?.nativeElement.focus(), { injector: this.injector });
  }

  protected openEmailDialog(): void {
    if (this.form.dirty || this.saving() || this.loadingMore() || this.requiresRefresh() || this.editing()) return;
    this.email.reset();
    this.emailError.set('');
    this.emailNotice.set('');
    this.emailStatus.set(null);
    this.emailDialogOpen.set(true);
    this.emailDialog()?.nativeElement.showModal();
    this.loadEmailStatus();
  }

  protected loadEmailStatus(): void {
    if (this.emailLoading() || !this.customer()) return;
    this.emailLoading.set(true);
    this.emailError.set('');
    this.http.get<EmailChangeStatus>(`${this.url}/email-change`)
      .pipe(timeout(15000), takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (status) => {
          this.emailLoading.set(false);
          if (!['none', 'pending', 'expired'].includes(status.status) ||
              (status.status !== 'none' && (typeof status.newEmail !== 'string' || typeof status.expiresAt !== 'string'))) {
            this.emailStatus.set(null);
            this.emailError.set('La respuesta del servidor no es válida. Inténtalo de nuevo.');
            return;
          }
          this.emailStatus.set(status);
        },
        error: () => {
          this.emailLoading.set(false);
          this.emailStatus.set(null);
          this.emailError.set('No pudimos consultar el cambio de correo. Inténtalo de nuevo.');
        },
      });
  }

  protected requestEmailChange(): void {
    if (this.emailSaving() || this.emailLoading() || !this.emailStatus()) return;
    this.email.markAsTouched();
    const newEmail = this.email.value.trim();
    if (this.email.invalid || !newEmail) {
      this.emailError.set('Escribe un correo electrónico válido.');
      return;
    }
    this.emailSaving.set(true);
    this.emailError.set('');
    this.emailNotice.set('');
    this.http.post<{ verificationDelivery: string; previousNotification: string }>(
      `${this.url}/email-change`, { newEmail },
    ).pipe(timeout(45000), takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.emailSaving.set(false);
        this.email.markAsPristine();
        if (result.verificationDelivery === 'accepted') {
          this.emailNotice.set(result.previousNotification === 'not_confirmed'
            ? 'El proveedor aceptó el enlace, pero no se pudo confirmar el aviso al correo anterior.'
            : 'El proveedor aceptó el enlace de verificación. El cambio está pendiente de confirmación.');
        } else {
          this.emailNotice.set('El cambio quedó pendiente, pero no se pudo confirmar el envío del enlace. Solicita uno nuevo.');
        }
        this.loadEmailStatus();
      },
      error: () => {
        this.emailSaving.set(false);
        this.emailStatus.set(null);
        this.emailError.set('No pudimos confirmar el resultado. Consulta el estado antes de solicitar otro enlace.');
      },
    });
  }

  protected emailDialogCancel(event: Event): void {
    if (this.emailSaving() || this.emailLoading()) event.preventDefault();
  }

  protected emailDialogClosed(): void {
    this.emailDialogOpen.set(false);
    this.email.markAsPristine();
    afterNextRender(() => this.emailButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cancelEdit(): void {
    if (this.editingSaving() || this.editRequiresRefresh()) return;
    this.editing.set(false);
    this.editError.set('');
    this.editForm.markAsPristine();
    afterNextRender(() => this.editButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected saveEdit(): void {
    const customer = this.customer();
    if (!customer || this.editingSaving() || this.editRequiresRefresh()) return;
    this.editForm.markAllAsTouched();
    const value = this.editForm.getRawValue();
    const name = value.name.trim();
    const phone = value.phone.trim();
    const documentNumber = value.documentNumber.trim();
    if (this.editForm.invalid || name.length < 2 || phone.length < 7 ||
      Boolean(value.documentKind) !== Boolean(documentNumber)) {
      this.editError.set('Revisa los datos e indica el tipo y número de documento juntos.');
      return;
    }
    this.editError.set('');
    this.editingSaving.set(true);
    this.http.put<Omit<CustomerDetailData, 'measurementCatalog'>>(this.url, {
      name, phone, address: value.address.trim() || null, kind: value.kind,
      documentKind: value.documentKind || null, documentNumber: documentNumber || null,
      contactAuthorized: value.contactAuthorized, revision: customer.revision,
    }).pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (updated) => {
        this.customer.set({ ...updated, measurementCatalog: customer.measurementCatalog });
        this.editingSaving.set(false);
        this.editing.set(false);
        this.editForm.markAsPristine();
        this.success.set('Ficha actualizada.');
        this.updated.emit();
        afterNextRender(() => this.editButton()?.nativeElement.focus(), { injector: this.injector });
      },
      error: () => {
        this.editingSaving.set(false);
        this.editRequiresRefresh.set(true);
        this.editError.set('No pudimos confirmar el guardado o la ficha cambió. Actualiza la ficha y revisa sus datos.');
      },
    });
  }

  protected refreshCustomer(): void {
    if (this.editingSaving()) return;
    this.editingSaving.set(true);
    this.http.get<CustomerDetailData>(this.url).pipe(takeUntil(this.customerChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (customer) => {
        this.customer.set(customer);
        this.editingSaving.set(false);
        this.editRequiresRefresh.set(false);
        this.editing.set(false);
        this.editForm.markAsPristine();
        this.editError.set('');
        this.success.set('Ficha actualizada. Revisa los datos antes de volver a editarlos.');
        this.updated.emit();
        afterNextRender(() => this.editButton()?.nativeElement.focus(), { injector: this.injector });
      },
      error: () => {
        this.editingSaving.set(false);
        this.editError.set('No pudimos actualizar la ficha. Inténtalo de nuevo.');
      },
    });
  }

  canLeave(): boolean {
    if (this.emailSaving() || this.emailLoading() || (this.emailDialogOpen() && this.email.dirty)) {
      this.emailError.set('Termina o cancela el cambio de correo antes de salir.');
      return false;
    }
    if (this.editingSaving() || this.editRequiresRefresh() || (this.editing() && this.editForm.dirty)) {
      this.editError.set(this.editRequiresRefresh()
        ? 'Actualiza la ficha antes de salir.'
        : 'Guarda o descarta los cambios de la ficha antes de salir.');
      return false;
    }
    if (this.form.dirty || this.saving() || this.requiresRefresh()) {
      this.saveError.set(this.requiresRefresh()
        ? 'Actualiza y revisa el historial antes de salir.'
        : 'Guarda o descarta los cambios antes de salir.');
      return false;
    }
    return true;
  }
}
