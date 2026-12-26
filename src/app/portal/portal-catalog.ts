import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { initialPage, Pagination, PageInfo, PageRequest } from '../shared/pagination';
import { PortalHeader } from './portal-header';
import { ClientWorkshop, PortalWorkshopPicker } from './portal-workshop-picker';
import { formatDop } from '../shared/money';

type Category = 'tailoring' | 'alteration' | 'laundry';
interface CatalogItem {
  id: string;
  name: string;
  category: Category;
  basePriceCents: number;
  taxTreatment: 'taxable' | 'exempt';
  measurementGarments: string[];
}
interface CatalogResponse {
  items: CatalogItem[];
  categories: Category[];
  measurementCatalog: { id: string; label: string }[];
  pagination: PageInfo;
}

@Component({
  selector: 'app-portal-catalog',
  imports: [PortalHeader, PortalWorkshopPicker, ReactiveFormsModule, Pagination],
  templateUrl: './portal-catalog.html',
  styleUrl: './portal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalCatalog {
  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private applied: { search: string; category: Category | '' } = { search: '', category: '' };
  private requestedPage = initialPage;
  protected readonly workshop = signal<ClientWorkshop | null>(null);
  protected readonly data = signal<CatalogResponse | null>(null);
  protected readonly categories = signal<Category[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly loggingOut = signal(false);
  protected readonly logoutError = signal('');
  protected readonly labels: Record<Category, string> = {
    tailoring: 'Confección', alteration: 'Arreglos', laundry: 'Lavandería',
  };
  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
    category: new FormControl<Category | ''>('', { nonNullable: true }),
  });

  constructor() { this.destroyRef.onDestroy(() => this.request?.unsubscribe()); }

  protected selectWorkshop(workshop: ClientWorkshop | null): void {
    this.request?.unsubscribe();
    this.workshop.set(workshop);
    this.data.set(null);
    this.categories.set([]);
    this.error.set('');
    this.loading.set(false);
    this.filters.reset({ search: '', category: '' });
    this.applied = { search: '', category: '' };
    this.requestedPage = initialPage;
    if (workshop) this.load();
  }

  protected apply(): void {
    this.filters.markAllAsTouched();
    if (this.filters.invalid) return;
    const values = this.filters.getRawValue();
    this.applied = { search: values.search.trim(), category: values.category };
    this.load({ ...this.requestedPage, page: 1 });
  }

  protected load(page: PageRequest = this.requestedPage): void {
    const workshop = this.workshop();
    if (!workshop) return;
    this.request?.unsubscribe();
    this.requestedPage = page;
    this.loading.set(true);
    this.error.set('');
    this.data.set(null);
    let params = new HttpParams().set('search', this.applied.search)
      .set('page', page.page).set('pageSize', page.pageSize);
    if (this.applied.category) params = params.set('category', this.applied.category);
    this.request = this.http.get<CatalogResponse>(
      `/api/client/workshops/${encodeURIComponent(workshop.id)}/catalog`, { params },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.data.set(data);
        this.categories.set(data.categories);
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); this.error.set('No pudimos cargar el catálogo. Comprueba tu conexión y tu acceso a la sastrería.'); },
    });
  }

  protected money(cents: number): string { return formatDop(cents); }

  protected garmentLabel(id: string): string {
    return this.data()?.measurementCatalog.find((garment) => garment.id === id)?.label ?? id;
  }

  protected logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.logoutError.set('');
    this.auth.logout().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => void this.router.navigate(['/portal']),
      error: () => { this.loggingOut.set(false); this.logoutError.set('No pudimos cerrar la sesión. Inténtalo nuevamente.'); },
    });
  }
}
