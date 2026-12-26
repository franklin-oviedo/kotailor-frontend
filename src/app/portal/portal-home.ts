import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { PortalHeader } from './portal-header';
import { ClientWorkshop, PortalWorkshopPicker } from './portal-workshop-picker';
import { PrivacyRequests } from '../privacy/privacy-requests';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-portal-home',
  imports: [PortalHeader, PortalWorkshopPicker, RouterLink, PrivacyRequests],
  template: `
    <app-portal-header [userName]="auth.session()?.user?.name || ''" [loggingOut]="loggingOut()"
      [workshopId]="selectedWorkshop()?.id || ''" [workshopName]="selectedWorkshop()?.name || ''"
      (signOut)="logout()" />
    <main>
      <h1>Mi espacio en la sastrería</h1>
      <p class="subtitle">Hola, {{ auth.session()?.user?.name }}. Consulta tus medidas y encuentra lo que necesitas.</p>
      <app-portal-workshop-picker (selected)="selectWorkshop($event)" />
      @if (selectedWorkshop(); as workshop) {
        <section class="welcome">
          <h2>{{ workshop.name }}</h2>
          <p>Tu información, tus medidas y el contacto de tu sastrería, en un solo lugar.</p>
        </section>
        <div class="actions">
          @for (action of actions; track action.path) {
            <a class="action-card" [routerLink]="action.path" [queryParams]="{ taller: workshop.id }">
              <strong>{{ action.title }}</strong><span>{{ action.description }}</span>
              <span class="action-link">{{ action.link }} <span aria-hidden="true">→</span></span>
              <span class="mobile-arrow" aria-hidden="true">→</span>
            </a>
          }
        </div>
        <section class="measurements">
          <h2>Tus medidas, con su origen claro.</h2>
          <p>Guarda tus borradores personales y compártelos cuando estén listos. Solo la sastrería puede verificar una ficha.</p>
        </section>
        <section class="panel appointment">
          <h2>Tus citas</h2>
          <p>También puedes consultar y gestionar las citas que tienes con tu sastrería.</p>
          <a routerLink="/portal/citas" [queryParams]="{ taller: workshop.id }">Ir a mis citas →</a>
        </section>
        @if (privacyEnabled) {
          <section class="panel">
            <h2>Privacidad de tus datos</h2>
            <p>Consulta o registra una solicitud de eliminación de datos para esta sastrería.</p>
            <button type="button" [attr.aria-expanded]="showPrivacy()" (click)="showPrivacy.set(!showPrivacy())">
              {{ showPrivacy() ? 'Cerrar solicitudes' : 'Gestionar solicitudes' }}
            </button>
            @if (showPrivacy()) {
              <app-privacy-requests [workshopId]="workshop.id" channel="portal" />
            }
          </section>
        }
      }
      @if (notice()) { <p class="error" role="alert">{{ notice() }}</p> }
    </main>
  `,
  styleUrl: './portal-home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalHome {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly selectedWorkshop = signal<ClientWorkshop | null>(null);
  protected readonly showPrivacy = signal(false);
  protected readonly privacyEnabled = environment.privacyRequestsEnabled;
  protected readonly loggingOut = signal(false);
  protected readonly notice = signal('');
  protected readonly actions = [
    { path: '/portal/medidas', title: 'Mis medidas', description: 'Consulta tus fichas y registra o actualiza tus medidas.', link: 'Ir a mis medidas' },
    { path: '/portal/catalogo', title: 'Catálogo de prendas y servicios', description: 'Explora los servicios y precios base de tu sastrería.', link: 'Explorar catálogo' },
    { path: '/portal/contacto', title: 'Información de contacto', description: 'Encuentra los datos de contacto de tu sastrería.', link: 'Contactar a mi sastrería' },
  ];

  protected selectWorkshop(workshop: ClientWorkshop | null): void {
    this.showPrivacy.set(false);
    this.selectedWorkshop.set(workshop);
  }

  protected logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.auth.logout().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => void this.router.navigate(['/portal']),
      error: () => { this.loggingOut.set(false); this.notice.set('No pudimos cerrar la sesión. Inténtalo nuevamente.'); },
    });
  }
}
