import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RequestForm } from './request-form';

describe('Public request form', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RequestForm],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
  });

  function setup(kind: 'access' | 'information') {
    const fixture = TestBed.createComponent(RequestForm);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const fill = (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = () => element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    return { fixture, element, fill, submit, http: TestBed.inject(HttpTestingController) };
  }

  it('requires all access details and submits only the access request fields', () => {
    const { fixture, element, fill, submit, http } = setup('access');
    submit();
    fixture.detectChanges();
    expect(element.textContent).toContain('Revisa los campos indicados');
    http.expectNone('/api/public/requests');
    fill('request-workshop', ' Taller de prueba ');
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-phone', '809-555-0101');
    fill('request-address', 'Calle de prueba 1');
    submit();
    const request = http.expectOne('/api/public/requests');
    expect(request.request.body).toEqual({
      kind: 'access', workshopName: 'Taller de prueba', contactName: 'Persona Prueba',
      email: 'person@example.invalid', phone: '809-555-0101', address: 'Calle de prueba 1',
    });
    request.flush({ sent: true, confirmationSent: true });
    fixture.detectChanges();
    expect(element.textContent).toContain('Solicitud enviada');
    expect(element.textContent).toContain('Un administrador podrá revisarla y contactarte');
    expect(element.textContent).toContain('Enviamos una confirmación a tu correo');
    http.verify();
  });

  it('does not ask for a retry when only the confirmation email could not be verified', () => {
    const { fixture, element, fill, submit, http } = setup('information');
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-phone', '809-555-0101');
    fill('request-message', 'Deseo más información');
    submit();
    http.expectOne('/api/public/requests').flush(
      { sent: true, confirmationSent: false }, { status: 202, statusText: 'Accepted' },
    );
    fixture.detectChanges();
    expect(element.textContent).toContain('Solicitud enviada');
    expect(element.textContent).toContain('No necesitas enviar de nuevo la solicitud');
    expect(element.querySelector('form')).toBeNull();
    http.verify();
  });

  it('requires a phone number for information and retains data after a delivery error', () => {
    const { fixture, element, fill, submit, http } = setup('information');
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-message', 'Deseo más información');
    submit();
    fixture.detectChanges();
    expect(element.textContent).toContain('teléfono válido');
    http.expectNone('/api/public/requests');
    fill('request-phone', '809-555-0101');
    submit();
    const request = http.expectOne('/api/public/requests');
    expect(request.request.body).toEqual({
      kind: 'information', contactName: 'Persona Prueba', email: 'person@example.invalid',
      phone: '809-555-0101', message: 'Deseo más información',
    });
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(element.textContent).toContain('No pudimos confirmar el envío');
    expect(element.querySelector<HTMLTextAreaElement>('#request-message')!.value).toBe('Deseo más información');
    http.verify();
  });

  it('includes the selected plan in the information request without losing the user message', () => {
    const { fixture, element, fill, submit, http } = setup('information');
    fixture.componentRef.setInput('planInterest', 'Professional (anual)');
    fixture.detectChanges();
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-phone', '809-555-0101');
    fill('request-message', 'Deseo más información');
    submit();
    const request = http.expectOne('/api/public/requests');
    expect(request.request.body.message).toBe('Consulta sobre Professional (anual).\nDeseo más información');
    request.flush({ sent: true, confirmationSent: true });
    http.verify();
  });

  it('reports when the message and plan exceed the supported request size', () => {
    const { fixture, element, fill, submit, http } = setup('information');
    fixture.componentRef.setInput('planInterest', 'Professional (anual)');
    fixture.detectChanges();
    fill('request-contact', 'Persona Prueba');
    fill('request-email', 'person@example.invalid');
    fill('request-phone', '809-555-0101');
    fill('request-message', 'a'.repeat(2000));
    submit();
    fixture.detectChanges();
    expect(element.textContent).toContain('no puede superar 2000 caracteres');
    http.expectNone('/api/public/requests');
    http.verify();
  });
});
