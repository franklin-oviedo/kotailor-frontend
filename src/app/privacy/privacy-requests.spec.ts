import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PrivacyRequests } from './privacy-requests';

describe('PrivacyRequests', () => {
  function setup(channel: 'portal' | 'workshop') {
    TestBed.configureTestingModule({ imports: [PrivacyRequests], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PrivacyRequests);
    fixture.componentRef.setInput('channel', channel);
    fixture.componentRef.setInput('workshopId', 'workshop');
    fixture.componentRef.setInput('customerId', 'customer');
    fixture.detectChanges();
    const url = channel === 'portal' ? '/api/client/workshops/workshop/deletion-requests'
      : '/api/workshops/workshop/customers/customer/deletion-requests';
    return { fixture, http, url };
  }

  function button(element: HTMLElement, label: string): HTMLButtonElement {
    return Array.from(element.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!;
  }

  it('requires confirmation and retries an uncertain submission with the same identifier', () => {
    const { fixture, http, url } = setup('portal');
    const listUrl = `${url}?page=1&pageSize=10`;
    const empty = { requests: [], pagination: { page: 1, pageSize: 10, total: 0 }, hasMore: false };
    http.expectOne(listUrl).flush(empty);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('El registro no elimina datos');
    button(element, 'Solicitar eliminación de datos').click();
    fixture.detectChanges();
    expect(button(element, 'Registrar solicitud').disabled).toBe(true);
    const confirmation = element.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    confirmation.checked = true;
    confirmation.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    button(element, 'Registrar solicitud').click();
    const first = http.expectOne(url);
    const id = first.request.body.requestId as string;
    first.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('No pudimos confirmar');
    button(element, 'Registrar solicitud').click();
    const retry = http.expectOne(url);
    expect(retry.request.body).toEqual({ requestId: id });
    retry.flush({ id: 'request', status: 'REQUESTED' });
    http.expectOne(listUrl).flush({ requests: [{ id: 'request', status: 'REQUESTED', channel: 'portal',
      identityVerified: false, createdAt: '2027-01-01T04:00:00Z' }], pagination: { page: 1, pageSize: 10, total: 1 } });
    fixture.detectChanges();
    expect(element.textContent).toContain('Todavía no se ha eliminado ningún dato');
    expect(element.textContent).toContain('Solicitada');
    http.verify();
  });

  it('uses the selected customer and explains workshop responsibility', () => {
    const { fixture, http, url } = setup('workshop');
    http.expectOne(`${url}?page=1&pageSize=10`).flush({ requests: [], pagination: { page: 1, pageSize: 10, total: 0 } });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('datos personales del cliente');
    button(element, 'Solicitar eliminación de datos').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('el cliente solicitó');
    http.verify();
  });
});
