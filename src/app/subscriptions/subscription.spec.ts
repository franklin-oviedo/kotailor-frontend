import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Shell } from '../shell/shell';
import { Subscription } from './subscription';

@Component({ selector: 'app-shell', template: '<ng-content />' })
class ShellStub {}

describe('Subscription', () => {
  it('does not offer activation or trial while a subscription awaits review', async () => {
    TestBed.configureTestingModule({
      imports: [Subscription],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          currentWorkshop: () => ({ id: 'synthetic-workshop', role: MembershipRole.Owner }),
          session: signal(null),
        } },
      ],
    }).overrideComponent(Subscription, { remove: { imports: [Shell] }, add: { imports: [ShellStub] } });

    const fixture = TestBed.createComponent(Subscription);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/workshops/synthetic-workshop/subscription').flush({
      status: 'PENDING_PAYMENT', planCode: 'business', readOnly: true, trialUsed: false,
      trialEndsAt: null, currentPeriodEndsAt: null, monthlyOrderLimit: 500,
      usedOrders: 0, internalLimit: 15, internalUsed: 1, pendingReservations: 0,
    });
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('modo de solo lectura');
    expect(page.textContent).toContain('activación de suscripciones de pago aún no está disponible');
    expect(page.querySelector('button')).toBeNull();
    http.verify();
  });
});
