# Aplicación de gestión para sastrerías

## Estado de la implementación

La página pública `/` presenta las funciones disponibles: clientes y contornos,
órdenes y producción, agenda, pagos, facturación con identidad fiscal, PDF A4,
ticket de 80 mm, resumen ejecutivo y portal del cliente. El acceso con Google se
mantiene en `/acceso`, con el diseño aprobado para escritorio y móvil. La
actividad mostrada en la presentación del acceso es únicamente un ejemplo visual.
Los enlaces anteriores de error OAuth a `/?authError=...` se redirigen al acceso
conservando el mensaje. La landing no requiere una sesión ni consulta datos del negocio.
El formulario informativo de la landing y la solicitud de acceso del modal de
`/acceso` envían mensajes distintos al buzón configurado en el backend. La
solicitud no concede acceso: un administrador debe revisarla. La configuración
de Zoho Mail y las migraciones están documentadas
en el backend; hasta configurarlas, los formularios muestran un error de envío.

La landing presenta los precios oficiales propuestos en USD para Starter
(25/250), Professional (50/500) y Business (95/950), mensuales/anuales.
Professional aparece recomendado. La referencia DOP usa 62 por USD como
ejemplo explícito, no como tasa vigente o de PayPal. Al consultar un plan se
incluyen el plan y período en el formulario informativo existente; no se
contrata ni activa una suscripción. Starter conserva el límite actual de dos
miembros. El motor comercial, las restricciones por plan, la prueba, la tasa
administrada, los pagos y la contratación siguen pendientes.

El centro de ayuda en `/ayuda` describe los requisitos de autorización para iniciar
sesión, la solicitud pública de acceso, los permisos por rol y las funciones
disponibles, incluidos pagos y reportes. Distingue las invitaciones administrativas
de las vinculaciones independientes de clientes; enlaza soporte,
términos y privacidad sin requerir autenticación.

Los textos de `/terminos` y `/privacidad` son borradores para revisión legal y
describen la contratación mediante cotización y el contacto
`soporte@kolectiv.com.do`. La política funcional propuesta contempla revisión
de clientes inactivos a los 24 meses y conservación diferenciada, sujeta a
validación legal; los mecanismos de conservación y supresión no están completos
ni hay borrado automático. La identificación legal completa y el domicilio comercial siguen
sin aportarse y el RNC está en trámite; no se presenta la publicación como
certificación de cumplimiento. Deben verificarse los contratos, regiones y
garantías de las transferencias internacionales con los proveedores efectivos.
Los documentos enlazan las fuentes oficiales de la Constitución (art. 44),
la Ley 172-13 y las orientaciones de Pro Consumidor sobre la Ley 358-05.
El procedimiento manual debe respetar los plazos legales de atención: la
publicación no implementa por sí sola el consentimiento documentado, la
supresión en proveedores/copias ni el registro de contratos de adhesión que
pueda corresponder. La revisión de fuentes no fue una comprobación exhaustiva
de reformas o resoluciones posteriores; se mantiene necesaria la validación
jurídica local y operativa antes de presentar el servicio como conforme.

El acceso con Google está integrado con el backend NestJS y PostgreSQL. Para
iniciar sesión es obligatorio pertenecer a una sastrería; sin membresía no se
crea una sesión y se muestra el formulario de solicitud. Esta restricción
también aplica al portal de clientes y a los administradores sin membresía; los
flujos de invitación y acceso root están pendientes de refinamiento. Si una cuenta
pertenece a varios talleres, debe seleccionar uno;
puede cambiarlo desde la cabecera. La selección se mantiene durante la sesión
de la aplicación y se solicita de nuevo al recargar la página. Los enlaces de
invitación caducan a las 168 horas; se intenta enviarlos mediante Zoho y también
se ofrecen para compartirlos de forma segura si el envío no se confirma. La
aceptación por Zoho no garantiza la entrega en el buzón.
En **Invitaciones**, el propietario puede elegir administrador o empleado.
El administrador de soporte también puede crear y consultar invitaciones de
plataforma, y reenviarlas sin crear una segunda sastrería; esta facultad no se
concede a los propietarios que no tengan el permiso de plataforma.
Los empleados reciben el rol operativo existente y consumen un cupo del plan;
la invitación pendiente no lo reserva. Desde **Invitaciones** se accede a
**Gestionar empleados**, donde el propietario y el encargado consultan la
identidad y el estado del acceso; el propietario puede retirarlo solo para esa sastrería.
Las asignaciones históricas se conservan y reactivar requiere una invitación
nueva. La función requiere la migración 045.
Los administradores y encargados pueden invitar a clientes mediante enlaces.
En **Invitaciones** pueden consultar el historial filtrado de su sastrería; solo
el propietario ve las invitaciones del equipo. El historial distingue las
revocaciones registradas y conserva el resultado del envío con la migración 047.
**Auditoría**, disponible para propietarios y encargados, muestra las ediciones
de fichas desde la migración 048, los cambios de dos ajustes fiscales desde la
049 y los eventos existentes de invitaciones y accesos. La vista es
parcial y no incluye toda la actividad histórica de la sastrería.
Los envíos anteriores o no registrados se muestran como tales; la aceptación de
Zoho no confirma entrega. Cada invitación corresponde a una ficha existente y
exige la cuenta del destinatario autorizado. El acceso y el
inicio del portal permiten consultar y seleccionar talleres vinculados. También
se pueden consultar las últimas medidas verificadas por cada taller y guardar
borradores personales privados, incluso incompletos. Los borradores no se
comparten hasta confirmar su envío y no modifican las medidas verificadas.
Para entrar al portal se requiere un vínculo como cliente; el rol de administrador
por sí solo no concede acceso. Una cuenta con ambos perfiles solo consulta sus
propios datos de cliente.
El inicio del portal organiza **Mis medidas**, **Catálogo** y **Contacto**; la
cabecera conserva las citas y permite consultar el perfil de acceso en un
diálogo de solo lectura. Las rutas `/portal/catalogo` y `/portal/contacto`
consultan los endpoints de cliente, no los administrativos. El catálogo admite
búsqueda, categorías y paginación, muestra precios base en centavos convertidos
a DOP sin impuestos y conserva privadas las instrucciones internas. No inventa
imágenes, descripciones públicas ni disponibilidad de inventario.
Contacto reutiliza nombre comercial, logo, teléfono, correo y dirección
registrada del perfil existente; oculta datos no configurados y no supone que
un teléfono tenga WhatsApp. Horarios y redes sociales no tienen campos propios
en la configuración actual. Cambiar de sastrería cancela las consultas
anteriores y descarta sus resultados visibles.
Las medidas permiten crear el primer borrador sin una ficha verificada previa;
descartarlo requiere confirmación en un diálogo. Se conservan las revisiones
concurrentes, la privacidad del borrador y la verificación por la sastrería.
**El acceso independiente de clientes está habilitado mediante invitaciones y vínculos válidos.**
Estos cambios no conceden membresías administrativas ni acceso a datos de otros clientes.
Un borrador completo puede enviarse para revisión; solo se admite un envío
pendiente por ficha y prenda. El personal autorizado puede revisarlo y crear una
nueva versión verificada; el envío original y las versiones anteriores se
conservan y las órdenes existentes no cambian. El portal permite a cada cliente
agendar, consultar, reprogramar y cancelar sus citas; las solicitudes de compra aún
están pendientes. En el taller seleccionado se pueden probar
la búsqueda y creación de clientes. El propietario y el encargado también pueden
editar la ficha, salvo el correo, y se avisa ante cambios concurrentes; no se
deben introducir datos reales mientras faltan controles de seguridad y revisión
legal. La ficha permite probar versiones verificadas de medidas de **Pantalón**,
camisas, chaquetas y vestidos. Las etiquetas de medidas utilizan **Contorno**
en lugar de **Ancho**, sin modificar ni convertir los valores guardados.
El cambio de correo se solicita por separado desde la ficha: suspende el portal
y requiere verificar el nuevo correo con Google en 24 horas. Se indica si Zoho
aceptó los mensajes o si su envío no pudo confirmarse; la aceptación no garantiza
entrega. Requiere la migración `044` y validación de proveedores reales.
Abre **Servicios** desde el menú lateral en escritorio o desde **Más** en móvil.
En `/servicios` se puede crear y buscar un catálogo por taller con precio base y
plantillas de medidas; también se pueden editar las entradas y se detectan
cambios concurrentes. La categoría de lavandería no requiere medidas corporales.
El enlace anterior `/prendas` redirige al catálogo de servicios.
El tratamiento de ITBIS es una clasificación elegida por el taller, no una
determinación fiscal. Las órdenes permiten seleccionar un cliente, una prenda
y sus versiones de medidas verificadas. La cantidad es entera y el precio indicado corresponde a cada unidad; el
subtotal se calcula multiplicando ambos valores. Al crear una factura desde
una orden, el selector excluye las órdenes sin saldo y las que ya tienen una
factura activa; las órdenes con ITBIS pendiente permanecen disponibles.
Si hay más resultados, se puede buscar por número de orden, cliente o servicio.
El propietario puede configurar una tasa de ITBIS para las nuevas órdenes gravadas; si falta, se advierte que el impuesto
y el total quedan sin calcular. Guardar la tasa no modifica órdenes anteriores.
Para completar las órdenes gravadas pendientes, el propietario debe confirmar
**Aplicar ITBIS a órdenes pendientes** en **Configuración fiscal**. El ajuste
actualiza los saldos y borradores vinculados sin cambiar facturas emitidas ni
órdenes que ya tengan el impuesto calculado.
Los propietarios y encargados pueden consultar el resumen y los movimientos
recientes en `/pagos` y exportar el resultado filtrado. La lista y la exportación
incluyen solo cobros y devoluciones vinculados a facturas (`FA-`); las tarjetas
de resumen conservan sus totales generales. **Registrar pago** admite órdenes
y facturas manuales emitidas, y solo ofrece documentos con saldo disponible
para abonar. Al liquidar un documento, se retira del selector; si una devolución
reabre su saldo, vuelve a estar disponible al actualizar. Puedes escribir `4998.00` o `4998,00`,
o pegar el importe mostrado como `DOP$4,998.00`. El formulario muestra el saldo acumulado del cliente en
el taller, sumando sus órdenes y facturas manuales emitidas, sin duplicar las
facturas vinculadas. La tarjeta **Pendiente de cobrar** aplica la misma regla
a todos los clientes del taller. Ambos saldos incluyen los importes base de
las órdenes con ITBIS pendiente. El máximo de cada abono es el saldo de la orden
o factura seleccionada, no el saldo total del cliente. El documento debe tener
el total calculado. Inicio usa las métricas financieras y las citas del día
consultables para esos mismos roles. El recibo puede conservar la referencia de una transferencia.
El Resumen ejecutivo está disponible en `/reportes` para propietarios y encargados;
consulta agregados reales de órdenes, clientes, pagos y facturas administrativas
con filtros por fecha, cliente y estado. Muestra costos directos y margen de
las órdenes creadas en el período con sus costos actuales, incluidos cambios
posteriores, y gastos operativos del taller por separado, sin filtrar estos
últimos por cliente ni estado. El margen no descuenta gastos generales ni
incluye costos que aún no se hayan registrado. Los reportes no emplean datos ficticios.
La sección **Gastos e inventario** está disponible en `/inventario` para
propietarios y encargados. Permite crear categorías y registrar gastos
operativos separados de las compras y pagos de materiales; configurar materiales,
unidades de compra y conversiones por familia; revisar la distribución exacta
de cargos adicionales; confirmar recepciones; consultar movimientos y registrar
ajustes compensatorios con trazabilidad; y revisar pagos parciales y saldos de
cada recepción. Los recibos de compra y pagos no se convierten en gastos
operativos, y pagar no cambia las existencias. Las compensaciones revierten una
sola vez movimientos completos y conservan su vínculo de auditoría. En el detalle
de una orden, propietarios y encargados pueden registrar materiales, mano de
obra, servicios externos y otros costos directos; las correcciones conservan el
historial y permiten indicar si un material vuelve al inventario. No hay mínimos
de stock. Los importes finales se expresan en centavos DOP. El impuesto informado
se conserva como dato y cada línea permite indicar si forma parte del costo;
KOTAILOR no calcula tasas ni decide su tratamiento fiscal.
Esta funcionalidad requiere la migración de backend `046_order_production_costs.sql`,
aplicada a la base local autorizada, pero no a producción.

`npm run test:inventory-browser` realiza QA sintético de gastos e inventario en
cinco anchos, valida desbordamiento, navegación por teclado accesible y reglas
AXE con Playwright. Usa una API simulada y no envía datos reales.

### Validación del portal del cliente

`npm run test:portal-browser` compila y comprueba seis pantallas del portal en
cinco anchos (320 a 1440 px), AXE, navegación, filtros, perfil y flujo de medidas.
Usa un servidor temporal y respuestas sintéticas interceptadas; no consulta la
API real, no habilita cuentas y no crea capturas. Requiere el navegador de
Playwright instalado; `PORTAL_BROWSER_CHANNEL` permite usar un canal disponible.
Las pruebas unitarias se ejecutan con
`npm test -- --watch=false --include="src/app/portal/*.spec.ts"`.

### Impresión térmica: Epson TM-T88V (M244A)

- En el detalle de una factura, **Descargar PDF** conserva el formato A4.
  **Imprimir ticket** abre la vista previa térmica en otra pestaña. Para cobros
  y devoluciones, usa **Imprimir recibo** en el movimiento o en su historial.
- En el equipo POS instala el controlador Epson compatible y selecciona la
  TM-T88V y el papel de rollo de **80 mm** (no Carta ni A4). En el navegador
  selecciona **100 %**, sin márgenes, sin encabezados ni pies. El ticket utiliza
  hasta **72 mm** de ancho imprimible, centrado sobre el rollo.
- Activa en el controlador el avance y el corte **al final del documento**.
  La app no envía comandos ESC/POS ni elude el diálogo del navegador; la longitud
  de página y el corte dependen de la configuración del controlador.
- Antes de operar, imprime desde el equipo POS un ticket corto y uno largo.
  Confirma los bordes, la última línea, el logo y, en tickets de factura, la
  legibilidad del QR. Verifica que el corte no interrumpa el contenido.
  El QR de factura apunta a su vista protegida y exige una sesión autorizada;
  no contiene datos personales. Los tickets no incluyen sello; los recibos
  tampoco incluyen QR.

### Demostración aislada de Reportes

- **Demo local:** `npm run start:reports-demo` y abre `http://127.0.0.1:4200/reportes`.
  También puedes ejecutar `$env:useMockReports = 'true'; npm start` en PowerShell.
- **Modo real:** `$env:useMockReports = 'false'; npm start` (también es el
  valor predeterminado si no se define la variable).
- **Demo estática:** `npm run build:reports-demo`. Publica únicamente
  la carpeta de salida generada por el comando en un host de demostración separado, con
  redirección de `/reportes` a `index.html` para servir la SPA. No requiere
  backend, proxy ni credenciales. `npm run build` sigue siendo el build real.

El selector de escenarios y los datos ficticios solo se activan en la
compilación de demostración. Consulta el [informe técnico de QA](./docs/reports-demo-qa.md)
para los casos de prueba, los comandos y las verificaciones de producción.
El registro no procesa pagos en línea ni emite comprobantes fiscales. La facturación administrativa permite
crear, editar, emitir, anular y descargar facturas administrativas desde
`/facturacion`; no genera NCF/e-CF ni se conecta con la DGII. Las facturas manuales
se crean con ITBIS por defecto. El propietario puede activar **Permitir facturas
sin ITBIS** en **Configuración fiscal**; solo entonces se puede elegir **Factura
sin ITBIS** cuando no corresponda cobrarlo. Desactivar el permiso no cambia
facturas emitidas; los borradores manuales sin ITBIS requieren cambiar a la
modalidad con impuesto antes de emitir. Un documento gravado sin tasa
no se puede emitir. Las facturas desde órdenes conservan el tratamiento, la
tasa y los importes de la orden, incluso si es exenta.
Reportes desglosa las facturas emitidas según los filtros seleccionados.
Los estados de cobro se calculan con los abonos netos de devoluciones:
**Emitida** sin abonos netos, **Pago parcial** con saldo pendiente y **Pagada**
cuando el total queda cubierto. El filtro de Facturación usa estos mismos
estados y se combina con la búsqueda por cliente, número de factura (`FA-`) o
número de orden vinculada (`OT-`). Las órdenes sin factura no se listan. Borrador y Anulada
siguen siendo estados del documento, no del cobro.
Pagos y cobros conserva el desglose de facturación del mes en curso. También
desglosa por ITBIS los saldos pendientes (documentos con saldo positivo) y los
cobros netos de hoy (pagos menos devoluciones, con el conteo de movimientos),
según la fecha de República Dominicana. El ITBIS pendiente de cálculo se
muestra por separado.
En **Configuración fiscal** (también en **Más** en móvil), el propietario puede
actualizar los datos fiscales de la sastrería y guardar la tasa de ITBIS por separado.
El **nombre comercial** es el nombre de la sastrería en la aplicación, las
facturas nuevas y los tickets; al guardarlo se actualiza también en la sesión
actual. La razón social es independiente. Los documentos ya emitidos conservan
los nombres, datos e imágenes históricos.
Si una factura se emitió sin datos fiscales, su detalle indica los campos que
faltaban: reimprimirla no incorpora la configuración actual. Para verificar un
perfil recién guardado, crea y emite una factura nueva. PDF y vista previa del
ticket usan la paleta corporativa (#00A4B4, #005D74 y #61666A); la impresión
térmica se adapta a blanco y negro para conservar legibilidad en la Epson.
El logo y el sello se guardan en PostgreSQL; selecciona archivos PNG, JPG o JPEG
de hasta 60 KB cada uno y pulsa **Guardar perfil** para guardar textos e imágenes
juntos. El sello aparece junto al total de la factura PDF y no aparece en los
tickets ni recibos. Si no hay sello, no se reserva espacio. Al recargar o volver a entrar, se
recupera el perfil guardado.
Las facturas toman una copia de los datos e imágenes vigentes al emitirse,
aunque el borrador se haya creado antes. Las facturas ya emitidas no se modifican.
El PDF administrativo utiliza esa copia y no es un comprobante autorizado por DGII.
En una factura emitida, **Descargar PDF** guarda el documento y **Ver e imprimir PDF**
abre el mismo documento en el visor del navegador. Seleccionar una imagen muestra
su vista previa; no confirma el guardado hasta pulsar **Guardar perfil**.
Dejar
la tasa vacía no equivale a 0 % ni cambia las órdenes existentes. La ayuda describe
el estado actual; los términos y la política de privacidad son borradores que
requieren revisión jurídica antes de lanzar el servicio.

En Agenda, propietarios y encargados pueden crear, consultar, reprogramar y cancelar
citas del taller. Al abrir una cita nueva, el selector carga clientes del taller
sin conservar búsquedas anteriores; permite buscar cuando hay más resultados.
Los errores al cargar clientes o responsables se muestran por separado.
Los horarios se muestran en la zona de República Dominicana y
solo se comprueban conflictos con citas de la sastrería. Desde la configuración de
Calendar pueden conectar una cuenta Google y elegir un calendario con permiso de escritura.
La sincronización de citas y el cambio
de calendario aún no están disponibles. Desconectar elimina las credenciales
locales, pero conserva los eventos de Google.

Consulta las instrucciones de configuración en el README del backend. Nunca
incluyas credenciales de Google ni contraseñas en archivos versionados.

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.19.

### Paginación de listas

Las listas paginadas comparten el [paginador](./src/app/shared/pagination.ts).
El pie adapta la cantidad de botones al ancho de la tabla o tarjeta sin ocultar
la página actual, el rango de registros ni el selector de filas.
Cambiar la cantidad de filas vuelve a la primera página y el selector refleja
el tamaño de la página cargada.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## End-to-end tests

The frontend does not currently have an end-to-end test runner configured. The `ng e2e` command is not available; `ng test --watch=false` runs the configured frontend unit tests.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
