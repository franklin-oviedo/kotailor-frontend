import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Inventory } from './inventory';

const workshop = { id: 'workshop-id', name: 'Sastrería', role: MembershipRole.Owner };
const session = {
  user: { id: 'user-id', name: 'Owner', email: 'owner@example.invalid' },
  workshops: [workshop],
  platformAdministrator: false,
  canCreateWorkshop: false,
};

describe('Inventory', () => {
  let http: HttpTestingController;
  let role = MembershipRole.Owner;

  beforeEach(() => {
    role = MembershipRole.Owner;
    TestBed.configureTestingModule({
      imports: [Inventory],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            currentWorkshop: () => ({ ...workshop, role }),
            session: () => session,
            logout: () => ({ subscribe() {} }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads categories, expenses, materials and receipts only for a manager-capable workshop', () => {
    const fixture = TestBed.createComponent(Inventory);
    fixture.detectChanges();
    http.expectOne('/api/workshops/workshop-id/expense-categories').flush({ categories: [] });
    http.expectOne('/api/workshops/workshop-id/expenses').flush({ expenses: [] });
    http.expectOne('/api/workshops/workshop-id/inventory/materials').flush({ materials: [] });
    http.expectOne('/api/workshops/workshop-id/inventory/receipts').flush({ receipts: [] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Gastos operativos');
    expect(fixture.nativeElement.textContent).toContain('Inventario y compras');
    expect(fixture.nativeElement.textContent).toContain('Todavía no hay gastos registrados.');
  });

  it('does not request workshop finance data for staff', () => {
    role = MembershipRole.Staff;
    const fixture = TestBed.createComponent(Inventory);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Solo propietarios y encargados');
    http.expectNone(() => true);
  });
});
