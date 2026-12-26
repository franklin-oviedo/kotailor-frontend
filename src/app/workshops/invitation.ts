import { Location } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map, Observable, of, switchMap } from 'rxjs';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { apiUrl } from '../api.interceptor';

enum InvitationKind { Creator = 'workshop_creator', Member = 'workshop_member', Customer = 'customer', EmailChange = 'customer_email_change' }
interface PendingInvitation {
  kind: InvitationKind; workshopName: string | null; expiresAt: string;
  role?: MembershipRole | null;
  alreadyLinked?: boolean;
}
interface StagedInvitation { staged: true; kind: 'administrator' | 'customer' }

@Component({
  selector: 'app-invitation',
  imports: [RouterLink],
  template: `
    <main class="page">
      <section class="card" aria-labelledby="title">
        <h1 id="title">Tu invitación</h1>
        @if (loading()) {
          <p role="status">Comprobando invitación…</p>
        } @else if (completed()) {
          @if (pending()?.kind === kinds.EmailChange) {
            <p class="success" role="status">El correo de tu ficha en {{ pending()?.workshopName }} fue verificado.</p>
            @if (emailChangeLinked() && !emailChangeSuspended()) {
              <p class="help">Ya puedes acceder al portal con esta cuenta.</p>
              <div class="actions"><a class="button" routerLink="/portal/inicio">Ir a mi portal</a></div>
            } @else if (emailChangeSuspended()) {
              <p class="help">El acceso sigue suspendido por una decisión anterior. Contacta a la sastrería.</p>
            } @else {
              <p class="help">Verificar el correo no concede acceso al portal. Solicita una invitación a la sastrería.</p>
            }
          } @else {
            <p class="success" role="status">Tu cuenta está vinculada con {{ pending()?.workshopName }}.</p>
            <p class="help">Ya puedes acceder al inicio del portal de clientes. Algunas funciones están en construcción.</p>
            <div class="actions"><a class="button" routerLink="/portal/inicio">Ir a mi portal</a><button type="button" class="secondary" (click)="logout()">Cerrar sesión</button></div>
          }
        } @else if (error()) {
          <p class="message" role="alert">{{ error() }}</p>
          @if (limitReached()) {
            <p class="help">La sastrería debe liberar un cupo o consultar con soporte. Luego vuelve a abrir la invitación.</p>
          } @else if (auth.session(); as session) {
            <p class="help">Sesión iniciada como {{ session.user.email }}. La invitación solo puede utilizarse con el correo indicado.</p>
            <p class="help">Si necesitas cambiar de cuenta, cierra la sesión y vuelve a abrir el enlace original.</p>
          } @else {
            <p class="help">Vuelve a abrir el enlace original o contacta a quien te invitó.</p>
          }
          <div class="actions">
            @if (auth.session()) { <button type="button" class="secondary" (click)="logout()">Cerrar sesión</button> }
            <a routerLink="/ayuda">Obtener ayuda</a>
          </div>
        } @else if (!auth.session()) {
          @if (googleLoginUrl(); as url) {
            <p class="intro">Continúa con la cuenta de Google del correo al que enviaron la invitación.</p>
            <div class="actions"><a class="button" [href]="url">Continuar con Google</a></div>
          } @else {
            <p class="intro">Vuelve a abrir el enlace original para continuar.</p>
          }
        } @else if (pending(); as invitation) {
          @if (invitation.kind === kinds.Creator) {
            <p class="intro">Te han autorizado a crear tu propia sastrería.</p>
          } @else if (invitation.kind === kinds.Member) {
            @if (invitation.role === roles.Staff) {
              <p class="intro">Te han invitado a colaborar como empleado en <strong>{{ invitation.workshopName }}</strong>.</p>
            } @else {
              <p class="intro">Te han invitado a administrar <strong>{{ invitation.workshopName }}</strong>.</p>
            }
          } @else if (invitation.kind === kinds.EmailChange) {
            <p class="intro">Confirma el cambio de correo solicitado por <strong>{{ invitation.workshopName }}</strong>.</p>
          } @else {
            <p class="intro">Te han invitado a vincularte con <strong>{{ invitation.workshopName }}</strong>.</p>
          }
          <p class="help">Sesión iniciada como {{ auth.session()?.user?.email }}. La invitación solo puede utilizarse con el correo indicado.</p>
          <div class="actions"><button type="button" [disabled]="saving()" (click)="accept()">{{ saving() ? 'Confirmando…' : (invitation.kind === kinds.EmailChange ? 'Verificar correo' : (invitation.kind === kinds.Customer ? 'Aceptar y vincular' : 'Aceptar invitación')) }}</button></div>
        }
      </section>
    </main>
  `,
  styleUrl: './workshops.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Invitation {
  protected readonly googleLoginUrl = signal<string | null>(null);
  protected readonly auth = inject(AuthService);
  protected readonly kinds = InvitationKind;
  protected readonly roles = MembershipRole;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly limitReached = signal(false);
  protected readonly completed = signal(false);
  protected readonly emailChangeLinked = signal(false);
  protected readonly emailChangeSuspended = signal(false);
  protected readonly pending = signal<PendingInvitation | null>(null);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const token = inject(ActivatedRoute).snapshot.fragment;
    if (token) inject(Location).replaceState('/invitacion');
    const stage: Observable<StagedInvitation | null> = token
      ? this.http.post<StagedInvitation>('/api/invitations/stage', { token }) : of(null);
    stage.pipe(
      switchMap((staged) => {
        if (staged) {
          if (!staged.staged || (staged.kind !== 'administrator' && staged.kind !== 'customer')) {
            throw new Error('Invalid invitation staging response');
          }
          this.googleLoginUrl.set(apiUrl(staged.kind === 'customer' ? '/api/auth/google/client' : '/api/auth/google'));
        }
        return this.auth.restore();
      }),
      switchMap((session) => session ? this.http.get<PendingInvitation>('/api/invitations/pending') : of(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (result) => {
        this.pending.set(result);
        if (result?.kind === InvitationKind.Customer && result.alreadyLinked) this.completed.set(true);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        if (error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500)) {
          this.error.set('No pudimos conectar con el servidor para comprobar la invitación. Inténtalo más tarde.');
        } else if (error instanceof HttpErrorResponse && error.status === 429) {
          this.error.set('Se realizaron demasiados intentos. Espera un momento y vuelve a abrir el enlace.');
        } else if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 401 || error.status === 403)) {
          this.error.set('La invitación no está disponible para esta cuenta o ha vencido.');
        } else {
          this.error.set('No pudimos comprobar la invitación. Vuelve a abrir el enlace o contacta a soporte.');
        }
      },
    });
  }

  protected accept(): void {
    if (this.saving()) return;
    const invitation = this.pending();
    this.saving.set(true);
    this.http.post<{ kind: InvitationKind; workshopId: string | null; linked?: boolean; suspended?: boolean }>('/api/invitations/accept', {})
      .pipe(switchMap((result) => this.auth.restore().pipe(map(() => result))), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (result.kind === InvitationKind.Customer) { this.completed.set(true); this.saving.set(false); return; }
          if (result.kind === InvitationKind.EmailChange) {
            this.emailChangeLinked.set(result.linked === true);
            this.emailChangeSuspended.set(result.suspended === true);
            this.completed.set(true);
            this.saving.set(false);
            return;
          }
          if (result.workshopId) this.auth.selectWorkshop(result.workshopId);
          void this.router.navigate([result.kind === InvitationKind.Creator ? '/crear-taller' : '/inicio']);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          if (invitation?.kind === InvitationKind.Member && error instanceof HttpErrorResponse && error.status === 409 &&
              error.error?.message === 'Existing membership has another role') {
            this.error.set('Ya tienes otro tipo de acceso a esta sastrería. Contacta al administrador.');
          } else if (invitation?.kind === InvitationKind.Member && error instanceof HttpErrorResponse && error.status === 409) {
            this.limitReached.set(true);
            this.error.set('La sastrería alcanzó el límite de usuarios de su plan.');
          } else {
            this.error.set('No pudimos confirmar el resultado. Revisa tus sastrerías o vuelve a abrir el enlace original.');
          }
        },
      });
  }

  protected logout(): void {
    this.auth.logout().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => void this.router.navigate(['/']),
      error: () => this.error.set('No pudimos cerrar la sesión. Inténtalo nuevamente.'),
    });
  }
}
