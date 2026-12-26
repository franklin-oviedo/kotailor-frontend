import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PrivacyHolds } from './privacy-holds';

describe('PrivacyHolds', () => {
  const url = '/api/workshops/workshop/customers/customer/privacy-holds';
  const listUrl = `${url}?page=1&pageSize=10`;
  const pagination = { page: 1, pageSize: 10, total: 0 };
  function setup() {
    TestBed.configureTestingModule({ imports: [PrivacyHolds], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PrivacyHolds);
    fixture.componentRef.setInput('workshopId', 'workshop');
    fixture.componentRef.setInput('customerId', 'customer');
    fixture.detectChanges();
    return { fixture, http };
  }
  function button(element: HTMLElement, label: string): HTMLButtonElement {
    return Array.from(element.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!;
  }
  function setValue(element: HTMLElement, selector: string, value: string): void {
    const field = element.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
  }

  it('validates scoped holds and retries an uncertain registration with the same identifier', () => {
    const { fixture, http } = setup();
    http.expectOne(listUrl).flush({ holds: [], pagination });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    button(element, 'Registrar bloqueo').click();
    fixture.detectChanges();
    setValue(element, '#hold-scope', 'ORDER');
    setValue(element, '#hold-reason', 'Motivo sintético');
    setValue(element, '#hold-review', '2031-02-01');
    fixture.detectChanges();
    button(element, 'Registrar bloqueo').click();
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('identificador válido');
    setValue(element, '#hold-record', '11111111-1111-4111-8111-111111111111');
    button(element, 'Registrar bloqueo').click();
    const first = http.expectOne(url);
    const id = first.request.body.requestId as string;
    expect(first.request.body).toMatchObject({ scope: 'ORDER', recordId: '11111111-1111-4111-8111-111111111111',
      reviewAt: '2031-02-01T04:00:00.000Z' });
    first.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('Reintenta');
    button(element, 'Registrar bloqueo').click();
    const retry = http.expectOne(url);
    expect(retry.request.body.requestId).toBe(id);
    retry.flush({ id: 'hold', releasedAt: null });
    http.expectOne(listUrl).flush({ holds: [], pagination });
    fixture.detectChanges();
    expect(element.textContent).toContain('Bloqueo registrado');
    http.verify();
  });

  it('requires a reason to release a hold', () => {
    const { fixture, http } = setup();
    http.expectOne(listUrl).flush({ holds: [{ id: 'hold', kind: 'LEGAL_HOLD', scope: 'CUSTOMER_PROFILE',
      recordId: null, justification: 'Motivo sintético', reviewAt: '2031-02-01T04:00:00Z',
      createdAt: '2027-01-01T04:00:00Z', createdByName: 'Persona', releasedAt: null,
      releasedByName: null, releaseReason: null }], pagination: { ...pagination, total: 1 } });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    button(element, 'Liberar bloqueo').click();
    fixture.detectChanges();
    button(element, 'Confirmar liberación').click();
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('motivo de liberación');
    setValue(element, '#release-hold', 'Motivo sintético');
    button(element, 'Confirmar liberación').click();
    const release = http.expectOne(`${url}/hold/release`);
    expect(release.request.body).toEqual({ reason: 'Motivo sintético' });
    release.flush({ id: 'hold', releasedAt: '2030-01-01T00:00:00Z' });
    http.expectOne(listUrl).flush({ holds: [], pagination });
    http.verify();
  });
});
