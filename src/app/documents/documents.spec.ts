import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';

describe('Public help and legal documents', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
  });

  it('explains current access requirements and available reports without promoting paused onboarding', async () => {
    const harness = await RouterTestingHarness.create('/ayuda');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toBe('Centro de ayuda');
    expect(page.textContent).toContain('no se concede una sesión autenticada en KOTAILOR');
    expect(page.textContent).toContain('desde «Invitaciones»');
    expect(page.textContent).toContain('La reserva de cupos para invitaciones pendientes');
    expect(page.textContent).toContain('pueden abrir «Reportes» para consultar el resumen ejecutivo');
    expect(page.textContent).toContain('pueden editar los datos de la ficha');
    expect(page.textContent).toContain('una invitación vinculada a esa ficha');
    expect(page.textContent).toContain('el modo de solo lectura están preparados');
    expect(page.textContent).toContain('La activación y reactivación de pago aún no están disponibles');
    expect(page.textContent).toContain('agendar, reprogramar o cancelar tus propias citas');
    expect(page.textContent).toContain('no revoca automáticamente el permiso en Google');
    expect(page.textContent).not.toContain('La invitación de clientes aún no está vinculada');
    expect(page.textContent).not.toContain('Los reportes, la sincronización');
    expect(page.querySelector('a[href="/acceso"]')).not.toBeNull();
    expect(page.querySelector('a[href="mailto:soporte@kolectiv.com.do"]')).not.toBeNull();
  });

  it('provides actionable privacy contact without claiming automatic deletion or local-only hosting', async () => {
    const harness = await RouterTestingHarness.create('/privacidad');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toBe('Política de privacidad');
    expect(page.querySelector('a[href^="mailto:soporte@kolectiv.com.do"]')).not.toBeNull();
    expect(page.textContent).toContain('sin eliminación automática inicial');
    expect(page.textContent).toContain('requieren validación legal y fiscal');
    expect(page.textContent).not.toContain('un año desde la cancelación');
    expect(page.textContent).toContain('Estados Unidos');
    expect(page.textContent).toContain('no dispone de un mecanismo operativo de supresión');
    expect(page.textContent).toContain('La sincronización de citas no está activa');
    expect(page.textContent).toContain('no revoca automáticamente el permiso concedido');
    expect(page.textContent).toContain('no elimina por sí sola los datos ya guardados');
    expect(page.textContent).toContain('El procedimiento operativo de coordinación está pendiente de definición');
    expect(page.querySelector('a[href="https://myaccount.google.com/linkedapps"]')).not.toBeNull();
    expect(page.textContent).not.toContain('El canal de solicitudes todavía no está habilitado');
    expect(page.querySelector('.introduction')?.textContent).toContain('Borrador para revisión legal');
    expect(page.querySelector('a[href="/terminos"]')).not.toBeNull();
  });

  it('describes quotation-based contracting and provides a support channel', async () => {
    const harness = await RouterTestingHarness.create('/terminos');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toBe('Términos de uso');
    expect(page.textContent).toContain('cotización previa');
    expect(page.querySelector('a[href="mailto:soporte@kolectiv.com.do"]')).not.toBeNull();
    expect(page.textContent).toContain('no imponen una penalidad');
    expect(page.textContent).toContain('La asesoría jurídica debe determinar');
    expect(page.querySelector('a[href="https://proconsumidor.gob.do/"]')).not.toBeNull();
    expect(page.querySelector('.introduction')?.textContent).toContain('Borrador para revisión legal');
    expect(page.querySelector('a[href="/privacidad"]')).not.toBeNull();
  });
});
