import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { PortalHeader } from './portal-header';
import { ClientWorkshop, PortalWorkshopPicker } from './portal-workshop-picker';

interface WorkshopContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoDataUrl: string | null;
}

@Component({
  selector: 'app-portal-contact',
  imports: [PortalHeader, PortalWorkshopPicker],
  template: `
    <app-portal-header [userName]="auth.session()?.user?.name || ''" [loggingOut]="loggingOut()"
      [workshopId]="workshop()?.id || ''" [workshopName]="workshop()?.name || ''" (signOut)="logout()" />
    <main>
      <h1>Información de contacto</h1>
      <p class="subtitle">Comunícate directamente con tu sastrería para consultas sobre sus servicios y tus encargos.</p>
      <app-portal-workshop-picker (selected)="selectWorkshop($event)" />
      @if (workshop()) {
        @if (loading()) {
          <p class="status" role="status">Cargando información de contacto…</p>
        } @else if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
          <button class="secondary" type="button" (click)="load()">Reintentar</button>
        } @else if (contact(); as info) {
          <section class="card contact" aria-labelledby="contact-name">
            @if (info.logoDataUrl) { <img class="workshop-logo" [src]="info.logoDataUrl" [alt]="'Logo de ' + info.name" /> }
            <h2 id="contact-name">{{ info.name }}</h2>
            @if (info.phone || info.email || info.address) {
              <dl>
                @if (info.phone) {
                  <div><dt>Teléfono</dt><dd>
                    @if (phoneHref(info.phone); as href) { <a [href]="href">{{ info.phone }}</a> }
                    @else { {{ info.phone }} }
                  </dd></div>
                }
                @if (info.email) {
                  <div><dt>Correo electrónico</dt><dd><a [href]="'mailto:' + info.email">{{ info.email }}</a></dd></div>
                }
                @if (info.address) { <div><dt>Dirección registrada</dt><dd class="address">{{ info.address }}</dd></div> }
              </dl>
            } @else {
              <p class="muted">La sastrería todavía no ha configurado sus datos de contacto.</p>
            }
          </section>
        }
      }
      @if (logoutError()) { <p class="error" role="alert">{{ logoutError() }}</p> }
    </main>
  `,
  styleUrl: './portal-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalContact {
  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  protected readonly workshop = signal<ClientWorkshop | null>(null);
  protected readonly contact = signal<WorkshopContact | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly loggingOut = signal(false);
  protected readonly logoutError = signal('');

  constructor() { this.destroyRef.onDestroy(() => this.request?.unsubscribe()); }

  protected selectWorkshop(workshop: ClientWorkshop | null): void {
    this.request?.unsubscribe();
    this.workshop.set(workshop);
    this.contact.set(null);
    this.error.set('');
    this.loading.set(false);
    if (workshop) this.load();
  }

  protected load(): void {
    const workshop = this.workshop();
    if (!workshop) return;
    this.request?.unsubscribe();
    this.contact.set(null);
    this.error.set('');
    this.loading.set(true);
    this.request = this.http.get<WorkshopContact>(
      `/api/client/workshops/${encodeURIComponent(workshop.id)}/contact`,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => { this.contact.set(data); this.loading.set(false); },
      error: () => { this.loading.set(false); this.error.set('No pudimos cargar la información de contacto. Comprueba tu conexión y tu acceso a la sastrería.'); },
    });
  }

  protected phoneHref(phone: string): string | null {
    const value = phone.replace(/[\s().-]/g, '');
    return /^\+?\d{7,15}$/.test(value) ? `tel:${value}` : null;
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
