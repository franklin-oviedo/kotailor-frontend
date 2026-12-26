import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-portal-header',
  imports: [NgOptimizedImage, RouterLink, RouterLinkActive],
  template: `
    <header class="header">
      <div class="header-inner">
        <div class="logo"><img ngSrc="assets/access-logo-display.png" width="720" height="240" alt="Logo institucional" priority /></div>
        <div class="brand" [class.logged-in]="!access()"><span>Portal del cliente</span>
          @if (workshopName()) { <strong>{{ workshopName() }}</strong> }
        </div>
        @if (access()) {
          <a class="workshop-access" routerLink="/acceso">← Acceso de la sastrería</a>
        } @else {
          <nav class="desktop-nav" aria-label="Navegación del portal">
            @for (link of links; track link.path) {
              <a [routerLink]="link.path" [queryParams]="{ taller: workshopId() || null }"
                routerLinkActive="active" ariaCurrentWhenActive="page">{{ link.label }}</a>
            }
          </nav>
          <div class="user"><span class="mobile-label">Portal del cliente</span>
            <button class="profile" type="button" aria-haspopup="dialog" (click)="profileDialog.showModal()">
              {{ userName() || 'Mi perfil' }}<span>Ver mi perfil</span>
            </button>
            <button class="logout" type="button" [disabled]="loggingOut()" (click)="signOut.emit()">Cerrar sesión</button>
          </div>
        }
      </div>
    </header>
    @if (!access()) {
      <nav class="mobile-nav" aria-label="Navegación móvil del portal">
        @for (link of links; track link.path) {
          <a [routerLink]="link.path" [queryParams]="{ taller: workshopId() || null }"
            routerLinkActive="active" ariaCurrentWhenActive="page">{{ link.mobileLabel }}</a>
        }
      </nav>
    }
    <dialog #profileDialog aria-labelledby="portal-profile-title">
      <h2 id="portal-profile-title">Mi perfil</h2>
      <dl>
        <dt>Nombre</dt><dd>{{ userName() }}</dd>
        <dt>Correo de acceso</dt><dd>{{ auth.session()?.user?.email }}</dd>
      </dl>
      <p>Estos datos corresponden a tu cuenta de Google. No modifican la ficha que conserva tu sastrería.</p>
      <button class="close-profile" type="button" autofocus (click)="profileDialog.close()">Cerrar perfil</button>
    </dialog>
  `,
  styleUrl: './portal-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalHeader {
  protected readonly auth = inject(AuthService);
  readonly access = input(false);
  readonly userName = input('');
  readonly workshopId = input('');
  readonly workshopName = input('');
  readonly loggingOut = input(false);
  readonly signOut = output<void>();
  protected readonly links = [
    { path: '/portal/inicio', label: 'Inicio', mobileLabel: 'Inicio' },
    { path: '/portal/medidas', label: 'Mis medidas', mobileLabel: 'Medidas' },
    { path: '/portal/catalogo', label: 'Catálogo', mobileLabel: 'Catálogo' },
    { path: '/portal/contacto', label: 'Contacto', mobileLabel: 'Contacto' },
    { path: '/portal/citas', label: 'Mis citas', mobileLabel: 'Citas' },
  ];
}
