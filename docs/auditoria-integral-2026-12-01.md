# Auditoría técnica de KOTAILOR — 1 de diciembre de 2026

## Estado general

**Parcial; no aprobado para producción.** Ambos servicios compilan y responden
localmente y las suites indicadas abajo pasan. La revisión no constituye una
auditoría exhaustiva de seguridad, rendimiento, cumplimiento legal o impresión
física. No se validó una sesión real de Google ni un recorrido completo con
usuario autenticado en el navegador.

## Arquitectura y entorno

- Frontend: Angular 21, TypeScript 5.9, RxJS, Vitest y Playwright. Las rutas de
  funcionalidad se cargan de forma diferida. El proxy de desarrollo dirige
  `/api` al backend.
- Backend: NestJS 12, TypeScript 6, Express, Zod, PostgreSQL, PDFKit y Vitest.
  La autenticación utiliza Google OAuth y sesiones en PostgreSQL, no JWT de la
  aplicación. Google Calendar es una integración separada y opcional.
- Infraestructura: Node.js 24.12.0, npm 11.6.2 y PostgreSQL 17 mediante el
  servicio Compose local. Compose solo define PostgreSQL; frontend y backend
  se ejecutan como procesos de desarrollo.
- La configuración necesaria se documenta en
  [`.env.example`](../../kotailor-backend/.env.example) y el
  [README del backend](../../kotailor-backend/README.md). Las variables
  requeridas y las opcionales de Calendar estaban configuradas; no se
  inspeccionaron ni divulgaron sus valores.
- No se detectaron dependencias directas faltantes con `npm ls --depth=0`.
  Faltaba el navegador administrado por Playwright y se instaló para ejecutar
  la prueba. No se identificó un script de seeds.
- La base local tenía las 33 migraciones aplicadas. Se aplicaron de nuevo solo
  en una instancia PostgreSQL aislada para integración, eliminada al finalizar.
  No se insertaron datos de prueba en la base existente.

## Validaciones

| Comprobación | Resultado |
| --- | --- |
| Build frontend de producción | Aprobado; 311,29 kB iniciales sin comprimir. |
| Pruebas frontend | 102 aprobadas en 19 archivos; después de corregir acceso, 3 pruebas específicas aprobadas. |
| Build backend | Aprobado. |
| Pruebas unitarias backend | 27 aprobadas en 9 archivos. |
| Integración backend con PostgreSQL aislado | 51 aprobadas en 14 archivos, incluidas autorización, invitaciones, citas, pagos, facturas, perfil fiscal y snapshots. Google se simula en estas pruebas. |
| Frontend, backend y proxy | HTTP 200 en `/`, `/api` del backend y `/api` del proxy. |
| Protección básica de API | `/api/auth/me` y facturas sin sesión respondieron 401. |
| Páginas públicas | AXE y desbordamiento en 320, 768 y 1440 px para landing, acceso, portal, ayuda, términos y privacidad; sin infracciones tras la corrección y sin excepciones de página observadas. |
| Reportes demo | Chromium y Edge aprobados con datos ficticios: escenarios, filtros, teclado, aislamiento de red y AXE en cinco tamaños. |
| Linter backend | **Bloqueado**: la política de control de aplicaciones de Windows impide cargar el módulo nativo de `oxlint`. Solicitar al administrador que autorice el binario firmado o ejecute el linter en un entorno autorizado. |

El build frontend mantiene advertencias previas de presupuesto de estilos para
acceso, agenda, facturas y reportes. No se cambió el límite para ocultarlas.

## Correcciones aplicadas

### Accesibilidad del acceso

- Archivos: [plantilla](../src/app/access/access.html),
  [estilos](../src/app/access/access.scss) y
  [pruebas](../src/app/app.spec.ts).
- Causa: en móvil se ocultaba el `h2` anterior al título de Calendar, dejando
  un salto de `h1` a `h3`. En escritorio dos textos claros sobre el fondo del
  panel no alcanzaban el contraste exigido por AXE.
- Antes: `<h3>Tú decides qué conectar</h3>`; colores `#a6e5e9` y `#9de2e6`.
- Después: `<h2>Tú decides qué conectar</h2>`; ambos textos usan `#fff`,
  conservando el tamaño y el diseño mediante selectores actualizados.
- Impacto: jerarquía accesible en móvil y contraste suficiente sin alterar el
  inicio de sesión con Google. AXE volvió a pasar en los tres tamaños.

### Prueba de navegador de Reportes

- Archivo: [test-reports-browser.mjs](../scripts/test-reports-browser.mjs).
- Causa 1: el servidor estático de pruebas no admitía PNG, por lo que el icono
  institucional devolvía 404. Antes solo aceptaba `js|css|html|ico|ttf`;
  ahora también admite `png` con tipo `image/png`.
- Causa 2: algunas aserciones leían métricas inmediatamente después de cambiar
  filtros o escenarios y podían observar el resultado anterior. Ahora esperan
  explícitamente el valor actualizado antes de comprobarlo.
- Impacto: la prueba detecta fallos reales sin fallar por el recurso ausente o
  por una carrera de renderizado. Estos cambios afectan a la prueba, no a los
  datos ni a la lógica de reportes de producción.

## Facturación

Las pruebas HTTP con datos sintéticos guardaron y recuperaron razón social,
nombre comercial, RNC, dirección, teléfono, correo, logo y sello; verificaron
la copia al emitir, la conservación de snapshots anteriores, el contenido
textual del PDF, sus dos imágenes y la información del ticket. También
verificaron factura emitida, pago parcial, pago completo, múltiples abonos y
devolución. El código del PDF usa `#00A4B4`, `#005D74` y `#61666A`.

Esto no sustituye una revisión visual actual del PDF y ticket ni una impresión
real en Epson TM-T88V. Son documentos administrativos: no generan NCF/e-CF ni
son comprobantes fiscales autorizados por la DGII. Se requiere revisión por un
asesor tributario antes de usarlos para fines fiscales.

## Seguridad

La inspección limitada encontró cookies de sesión `HttpOnly`, `SameSite=Lax` y
`Secure` en producción, Helmet, limitación de solicitudes, validación de origen
en escrituras revisadas, verificación de membresía y roles y pruebas de
aislamiento entre talleres. OAuth utiliza estado y regenera la sesión. Las
pruebas verifican rechazo de origen inválido, errores OAuth y acceso sin sesión.
Los secretos locales no están en archivos de entorno rastreados por Git.

No se completó una prueba de penetración, revisión exhaustiva de todas las
consultas o endpoints, análisis de dependencias vulnerables, búsqueda integral
de secretos en historial ni validación de la configuración real de despliegue.
No se puede afirmar ausencia de vulnerabilidades ni cumplimiento OWASP.

## Alcance no implementado o no validado

- Login real, logout desde navegador y circuito autenticado completo: pendientes
  de una cuenta Google autorizada y un entorno de datos de prueba.
- Registro con contraseña, recuperación y refresh tokens de aplicación no
  corresponden al diseño vigente de acceso exclusivo con Google e invitaciones.
- Inventario con entradas, salidas y existencias no está implementado. El
  usuario decidió no controlar existencias. El catálogo se denomina Servicios e
  incluye lavandería sin medidas corporales.
- CRUD completo de empleados, eliminación de clientes y edición de órdenes
  no se ofrecen como funcionalidades completas; no se consideraron pruebas
  aprobadas. Las medidas verificadas mantienen versiones históricas.
- Reglas de clientes acordadas, aún pendientes de implementación: solo
  propietarios y encargados podrán desactivar o reactivar clientes. La
  desactivación conservará el historial y las citas existentes, bloqueará
  el acceso del cliente al portal de esa sastrería y se rechazará si tiene
  órdenes sin completar o saldos pendientes. Una devolución posterior que
  genere saldo pendiente reactivará automáticamente al cliente. Estas reglas
  requieren validación transaccional y pruebas de autorización y concurrencia
  antes de habilitarlas.
- La gestión de personal no es prioritaria actualmente. Queda pendiente aplicar
  las reglas acordadas: los encargados solo podrán administrar personal, no
  otros encargados ni propietarios; deberá protegerse el último propietario.
- El código de sincronización de Calendar tiene pruebas con proveedores
  simulados; el worker está intencionadamente detenido en el arranque.
- No se midieron consultas representativas, CPU, memoria ni carga; no se
  aplicaron índices o cachés sin datos de rendimiento. Tampoco se validaron
  exportaciones y todas las pantallas autenticadas en navegador real.
- Los avisos de presupuesto, autorización del linter, revisión visual/impresión,
  pruebas de seguridad y pruebas autenticadas son pendientes antes de declarar
  el ecosistema listo para producción.
