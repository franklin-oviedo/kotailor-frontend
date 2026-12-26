import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, MembershipRole } from '../auth/auth.service';
import { Employees } from './employees';

describe('Employees', () => {
  const employee = { id: 'employee', name: 'Persona de prueba', email: 'employee@example.invalid', active: true, role: MembershipRole.Staff };
  const setup = (role: MembershipRole, employees = [employee], total = employees.length) => {
    const workshop = { id: 'workshop', name: 'Taller de prueba', role };
    TestBed.configureTestingModule({
      imports: [Employees],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: {
          currentWorkshop: signal(workshop),
          session: signal({ user: { id: 'user', name: 'Persona', email: 'user@example.invalid' }, workshops: [workshop] }),
        } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Employees);
    fixture.detectChanges();
    http.expectOne('/api/workshops/workshop/employees?page=1&pageSize=10')
      .flush({ employees, pagination: { page: 1, pageSize: 10, total } });
    fixture.detectChanges();
    return { fixture, http };
  };

  it('lets a manager view the team without removing access', () => {
    const { fixture, http } = setup(MembershipRole.Manager);
    expect(fixture.nativeElement.textContent).toContain(employee.name);
    expect(fixture.nativeElement.querySelector('.employee-list button')).toBeNull();
    http.verify();
  });

  it('distinguishes a promoted administrator from a removed employee', () => {
    const { fixture, http } = setup(MembershipRole.Owner, [{ ...employee, active: false, role: MembershipRole.Owner }]);
    expect(fixture.nativeElement.textContent).toContain('Acceso administrativo');
    expect(fixture.nativeElement.querySelector('.employee-list button')).toBeNull();
    http.verify();
  });

  it('loads the requested page of employee history', () => {
    const { fixture, http } = setup(MembershipRole.Owner, [employee], 11);
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('[aria-label="Página siguiente"]')!.click();
    http.expectOne('/api/workshops/workshop/employees?page=2&pageSize=10')
      .flush({ employees: [{ ...employee, active: false, role: null }], pagination: { page: 2, pageSize: 10, total: 11 } });
    fixture.detectChanges();
    expect(element.textContent).toContain('Acceso retirado');
    expect(element.textContent).toContain('Página 2 de 2');
    http.verify();
  });

  it('confirms removal and refreshes the inactive employee', () => {
    const { fixture, http } = setup(MembershipRole.Owner);
    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    element.querySelector<HTMLButtonElement>('.employee-list button')!.click();
    fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    dialog.querySelector<HTMLButtonElement>('.primary')!.click();
    const removal = http.expectOne('/api/workshops/workshop/employees/employee/remove');
    expect(removal.request.body).toEqual({});
    removal.flush({ active: false });
    http.expectOne('/api/workshops/workshop/employees?page=1&pageSize=10')
      .flush({ employees: [{ ...employee, active: false, role: null }], pagination: { page: 1, pageSize: 10, total: 1 } });
    fixture.detectChanges();
    expect(element.textContent).toContain('Acceso retirado');
    expect(element.querySelector('.employee-list button')).toBeNull();
    http.verify();
  });

  it('requires refreshing before retrying an uncertain removal', () => {
    const { fixture, http } = setup(MembershipRole.Owner);
    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    element.querySelector<HTMLButtonElement>('.employee-list button')!.click();
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne('/api/workshops/workshop/employees/employee/remove').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('confirmar el resultado');
    expect(dialog.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(true);
    dialog.querySelector<HTMLButtonElement>('.secondary')!.click();
    http.expectOne('/api/workshops/workshop/employees?page=1&pageSize=10')
      .flush({ employees: [{ ...employee, active: false, role: null }], pagination: { page: 1, pageSize: 10, total: 1 } });
    fixture.detectChanges();
    expect(element.textContent).toContain('Acceso retirado');
    http.verify();
  });
});
