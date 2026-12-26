import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

export interface ClientWorkshop { id: string; name: string }

@Component({
  selector: 'app-portal-workshop-picker',
  imports: [RouterLink],
  template: `
    @if (loading()) {
      <p role="status">Cargando tus sastrerías…</p>
    } @else if (error()) {
      <p class="error" role="alert">{{ error() }}
        <button class="text-button" type="button" (click)="load()">Reintentar</button>
      </p>
    } @else if (!workshops().length) {
      <section>
        <h2>Aún no tienes una sastrería vinculada</h2>
        <p>Contacta a la administración de tu sastrería para consultar tu vinculación.</p>
        <a routerLink="/ayuda">Centro de ayuda →</a>
      </section>
    } @else {
      @if (workshops().length > 1) {
        <label for="client-workshop">Sastrería
          <select id="client-workshop" [value]="selectedId()" (change)="select($event)">
            <option value="">Selecciona una sastrería</option>
            @for (workshop of workshops(); track workshop.id) {
              <option [value]="workshop.id">{{ workshop.name }}</option>
            }
          </select>
        </label>
      }
      @if (hasMore()) {
        <p role="status">No se muestran todas tus sastrerías. Contacta al soporte para acceder a las restantes.</p>
      }
      @if (!selectedId()) { <p role="status">Selecciona una sastrería para continuar.</p> }
    }
  `,
  styles: `
    :host { display: block; margin-top: 24px; font-size: 14px; }
    label { display: grid; gap: 8px; max-width: 400px; font-weight: 600; }
    select { width: 100%; min-height: 44px; padding: 8px; border: 1px solid #aebfc2; border-radius: 6px; background: white; color: #16343c; font: inherit; }
    section { padding: 24px; border: 1px solid #e2e9eb; border-radius: 10px; background: white; }
    h2 { font-size: 18px; }
    a, .text-button { color: #005d74; }
    .text-button { min-height: 44px; border: 0; background: none; font: inherit; text-decoration: underline; cursor: pointer; }
    .error { color: #a32b25; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalWorkshopPicker {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly selected = output<ClientWorkshop | null>();
  protected readonly workshops = signal<ClientWorkshop[]>([]);
  protected readonly selectedId = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly hasMore = signal(false);

  constructor() { this.load(); }

  protected load(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<{ workshops: ClientWorkshop[]; hasMore: boolean }>('/api/client/workshops')
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.workshops.set(result.workshops);
          this.hasMore.set(result.hasMore);
          const requested = this.route.snapshot.queryParamMap.get('taller');
          const workshop = result.workshops.find((item) => item.id === requested) ??
            (result.workshops.length === 1 ? result.workshops[0] : null);
          this.selectedId.set(workshop?.id ?? '');
          this.loading.set(false);
          this.selected.emit(workshop);
        },
        error: () => { this.loading.set(false); this.error.set('No pudimos cargar tus sastrerías.'); },
      });
  }

  protected select(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const id = event.target.value;
    const workshop = this.workshops().find((item) => item.id === id) ?? null;
    this.selectedId.set(workshop?.id ?? '');
    this.selected.emit(workshop);
  }
}
