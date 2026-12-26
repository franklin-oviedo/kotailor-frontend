import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { initialPage, Pagination, type PageInfo, type PageRequest } from '../shared/pagination';
import { Shell } from '../shell/shell';

interface Employee { id: string; name: string; email: string; active: boolean; role: MembershipRole | null }

@Component({
  selector: 'app-employees',
  imports: [RouterLink, Shell, Pagination],
  template: `
    <app-shell><section class="employees" aria-labelledby="employees-title">
      <h1 #heading id="employees-title" tabindex="-1">Empleados</h1>
      <p>Consulta el equipo de {{ workshop?.name }} y gestiona su acceso a esta sastrería.</p>
      @if (workshop?.role === roles.Owner) {
        <a class="primary" routerLink="/administrar-invitaciones">Invitar empleado</a>
      }
      @if (loading()) { <p role="status">Cargando empleados…</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }} <button type="button" (click)="load()">Reintentar</button></p> }
      @if (notice()) { <p class="notice" role="status">{{ notice() }}</p> }
      @if (!loading() && !error()) {
        @if (employees().length) {
          <ul class="employee-list">
            @for (employee of employees(); track employee.id) {
              <li>
                <div><strong>{{ employee.name }}</strong><span>{{ employee.email }}</span>
                  <span>{{ employee.active ? 'Acceso activo' : employee.role ? 'Acceso administrativo' : 'Acceso retirado' }}</span></div>
                @if (employee.active && workshop?.role === roles.Owner) {
                  <button class="secondary" type="button" (click)="confirmRemoval(employee)">Retirar acceso<span class="visually-hidden"> a {{ employee.name }}</span></button>
                }
              </li>
            }
          </ul>
        } @else { <p>Aún no hay empleados con una invitación aceptada.</p> }
      }
      @if (!error() && pagination()?.total) {
        <app-pagination [info]="pagination()" [busy]="loading()" label="Paginación de empleados" (change)="changePage($event)" />
      }
      <dialog #confirmDialog aria-labelledby="remove-title" aria-describedby="remove-description" (cancel)="cancelDialog($event)">
        <h2 id="remove-title">Retirar acceso</h2>
        <p id="remove-description">Se retirará el acceso de {{ selected()?.name }} solo de esta sastrería y se liberará su cupo.
          Sus asignaciones anteriores se conservarán. Para devolverle el acceso deberás enviar una nueva invitación.</p>
        @if (removeError()) { <p class="error" role="alert">{{ removeError() }}</p> }
        <div class="dialog-actions">
          @if (removeError()) {
            <button class="secondary" type="button" (click)="refreshAfterFailure()">Actualizar lista</button>
          } @else {
            <button class="secondary" type="button" [disabled]="saving()" (click)="confirmDialog.close()">Cancelar</button>
          }
          <button class="primary" type="button" [disabled]="saving() || !!removeError()" (click)="remove()">{{ saving() ? 'Retirando…' : 'Retirar acceso' }}</button>
        </div>
      </dialog>
    </section></app-shell>
  `,
  styles: [`
    :host { display: block; } h1, h2, p { margin: 0; }
    h1 { font-size: clamp(24px, 2.1vw, 30px); } p { margin-top: 10px; color: #4c5659; }
    button, a { font: inherit; } button { cursor: pointer; } button:disabled { opacity: .65; cursor: not-allowed; }
    .primary, .secondary { display: inline-flex; align-items: center; justify-content: center; min-height: 44px;
      padding: 10px 18px; border: 1px solid #005d74; border-radius: 6px; background: #005d74; color: white; text-decoration: none; font-weight: 600; }
    .employees > .primary { margin-top: 20px; } .secondary { background: white; color: #005d74; }
    .employee-list { display: grid; gap: 12px; max-width: 760px; padding: 0; margin: 24px 0; list-style: none; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px;
      border: 1px solid #e2e9eb; border-radius: 9px; background: white; }
    li div { display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; } li span { color: #4c5659; }
    .error { color: #9c2020; } .notice { color: #005d74; }
    dialog { width: min(460px, calc(100vw - 32px)); max-height: calc(100vh - 32px); padding: 24px;
      border: 0; border-radius: 9px; box-shadow: 0 8px 32px #0004; } dialog::backdrop { background: #102b35a6; }
    .dialog-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 10px; margin-top: 24px; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
      clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    @media (max-width: 700px) { li { align-items: stretch; flex-direction: column; } li button { width: 100%; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Employees {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('confirmDialog');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly workshop = this.auth.currentWorkshop();
  protected readonly roles = MembershipRole;
  protected readonly employees = signal<Employee[]>([]);
  protected readonly pagination = signal<PageInfo | null>(null);
  protected readonly selected = signal<Employee | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly removeError = signal('');
  protected readonly notice = signal('');

  constructor() { this.load(); }

  protected load(page: PageRequest = this.pagination() ?? initialPage): void {
    if (!this.workshop || this.loading()) return;
    this.error.set('');
    this.loading.set(true);
    this.http.get<{ employees: Employee[]; pagination: PageInfo }>(`/api/workshops/${this.workshop.id}/employees`, {
      params: { page: page.page, pageSize: page.pageSize },
    })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ employees, pagination }) => { this.employees.set(employees); this.pagination.set(pagination); this.loading.set(false); },
        error: () => { this.loading.set(false); this.error.set('No pudimos cargar los empleados.'); },
      });
  }

  protected changePage(page: PageRequest): void { this.load(page); }

  protected confirmRemoval(employee: Employee): void {
    this.selected.set(employee);
    this.removeError.set('');
    this.dialog()?.nativeElement.showModal();
  }

  protected cancelDialog(event: Event): void { if (this.saving()) event.preventDefault(); }

  protected refreshAfterFailure(): void {
    this.dialog()?.nativeElement.close();
    this.heading()?.nativeElement.focus();
    this.load();
  }

  protected remove(): void {
    const employee = this.selected();
    if (!employee || !this.workshop || this.saving()) return;
    this.saving.set(true);
    this.removeError.set('');
    this.http.post<{ active: false }>(`/api/workshops/${this.workshop.id}/employees/${employee.id}/remove`, {})
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.saving.set(false);
          this.dialog()?.nativeElement.close();
          this.heading()?.nativeElement.focus();
          this.notice.set(`Se retiró el acceso de ${employee.name}.`);
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.removeError.set(error instanceof HttpErrorResponse && error.status === 409
            ? 'El acceso cambió. Cierra este diálogo y actualiza la lista.'
            : 'No pudimos confirmar el resultado. Cierra este diálogo y actualiza la lista antes de reintentar.');
        },
      });
  }
}
