import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

export enum DocumentKind {
  Help = 'help',
  Terms = 'terms',
  Privacy = 'privacy',
}

interface DocumentContent {
  title: string;
  introduction: string;
  sections: { title: string; paragraphs: string[]; links?: { label: string; href: string }[] }[];
}

const documents: Record<DocumentKind, DocumentContent> = {
  [DocumentKind.Help]: {
    title: 'Centro de ayuda',
    introduction: 'Encuentra cómo solicitar acceso, utilizar las funciones disponibles de tu sastrería y contactar a soporte. La disponibilidad depende de la versión habilitada. Última actualización: 26 de diciembre de 2026.',
    sections: [
      {
        title: 'Solicitar acceso para mi sastrería',
        paragraphs: [
          'En la pantalla de acceso, selecciona «Solicitar acceso para mi sastrería» para abrir el formulario. Indica el nombre y la dirección del negocio, tu nombre de contacto, el correo de Google que deseas utilizar y tu teléfono. Todos los campos son obligatorios.',
          'Selecciona «Enviar solicitud de acceso». La administración recibirá la información para revisarla y contactarte. Enviar el formulario no crea una sastrería, no activa una cuenta, no contrata el servicio ni genera un cargo. La contratación comercial se gestiona mediante cotización.',
          'Si la pantalla confirma «Solicitud enviada», no necesitas repetirla aunque no se haya podido confirmar el correo de respuesta. Revisa también la carpeta de correo no deseado. Si aparece «No pudimos confirmar el envío», contacta a soporte antes de reenviar para evitar solicitudes duplicadas.',
          'Si solo deseas conocer la plataforma, utiliza «Solicitar información» en la página principal. Esta consulta es independiente de la solicitud de acceso.',
        ],
        links: [
          { label: 'Ir a solicitar acceso', href: '/acceso' },
          { label: 'Consultar información en la página principal', href: '/#informacion' },
        ],
      },
      {
        title: 'Ingresar con Google',
        paragraphs: [
          'Para acceder como equipo, tu cuenta necesita una membresía, invitación válida o autorización de plataforma. Desde la pantalla de acceso, selecciona «Continuar con Google» y elige la cuenta autorizada. El acceso de clientes se realiza por el portal con una invitación o vínculo válido. La aplicación no solicita ni almacena tu contraseña de Google.',
          'El acceso solicita tu identificador de Google, nombre y correo verificado. No da acceso a tu correo, archivos ni calendario.',
          'Si tu cuenta no tiene membresía, invitación vigente ni autorización de plataforma, no se concede una sesión autenticada en KOTAILOR y se muestra el formulario de solicitud de acceso. Puedes completarlo o seleccionar «Intentar con otra cuenta de Google» si ya tienes otra cuenta autorizada.',
        ],
      },
      {
        title: 'Si no puedes acceder',
        paragraphs: [
          'Si cancelaste la selección de cuenta, vuelve a intentarlo. Si la solicitud venció, inicia un nuevo acceso desde la pantalla principal. No reutilices el enlace de retorno de Google ni lo compartas.',
          'Si tu cuenta no tiene una sastrería asociada, solicitar información o disponer de una cuenta Google no concede acceso automáticamente. Envía tu solicitud y espera el contacto de la administración.',
          'Si el servidor no responde, verifica tu conexión y vuelve a intentarlo. Si Google muestra redirect_uri_mismatch o acceso bloqueado, comunícalo a soporte; no necesitas modificar la configuración de tu cuenta ni crear otra para resolver un error de la plataforma.',
        ],
        links: [{ label: 'Solicitar ayuda con el acceso', href: 'mailto:soporte@kolectiv.com.do?subject=Ayuda%20de%20acceso%20KOTAILOR' }],
      },
      {
        title: 'Cerrar sesión',
        paragraphs: [
          'Después de ingresar, abre «Opciones de usuario» en la cabecera y selecciona «Cerrar sesión»; en móvil también está disponible desde «Más». Hazlo especialmente en equipos compartidos. Esto finaliza tu sesión en la aplicación, no la de Google.',
          'La sesión tiene una duración máxima de ocho horas. Para continuar después de su vencimiento debes ingresar de nuevo.',
          'Cerrar sesión no cancela la contratación ni elimina tu cuenta o los datos de la sastrería. Para esas gestiones, escribe a soporte.',
        ],
      },
      {
        title: 'Seleccionar sastrería y comprender los permisos',
        paragraphs: [
          'Si perteneces a varias sastrerías, selecciona la que deseas utilizar. Puedes cambiarla desde el nombre de la sastrería en la cabecera. La selección se mantiene durante la sesión de la aplicación y se solicita de nuevo al recargar la página.',
          'Las opciones disponibles dependen de tu rol. Pagos y cobros, Facturación, Reportes y la gestión de citas y Google Calendar están reservados al propietario y los encargados. Solo el propietario puede modificar la configuración fiscal.',
          'En móvil, abre «Más» para encontrar Clientes, Servicios, Producción y las demás opciones permitidas. Si una opción no aparece o se deniega el acceso, consulta a la administración; no compartas credenciales con otra persona.',
        ],
      },
      {
        title: 'Clientes',
        paragraphs: [
          'Selecciona una sastrería y entra en «Clientes» desde el menú lateral o desde «Más» en la navegación móvil. Puedes buscar por nombre, teléfono o documento, y registrar un cliente con «Nuevo cliente».',
          'El nombre y teléfono son obligatorios. La identificación es opcional; si la indicas, completa tanto el tipo como el número. La autorización de contacto es opcional. Para localizar otros resultados, ajusta la búsqueda.',
          'En escritorio, selecciona un cliente en el directorio para consultar su ficha; en móvil, abre su ficha desde la lista. Registra las medidas en centímetros y confirma su verificación para guardar una nueva versión; cada prenda conserva su propio historial.',
          'Guarda o descarta las modificaciones antes de cambiar de cliente o salir de la ficha. Antes de recargar o cerrar la página, guarda los cambios: el navegador no los conserva automáticamente.',
          'El propietario y los encargados pueden editar los datos de la ficha. El correo se cambia por separado: solicitar un cambio revoca invitaciones pendientes y suspende el portal hasta verificar la cuenta; si hay un vínculo, cierra las sesiones del portal de esa persona, incluidas las de otras sastrerías. El enlace de verificación vence en 24 horas.',
          'La eliminación de la ficha no está disponible como acción automática. Para solicitar la supresión o consultar sobre autorizaciones de contacto, comunica la solicitud a la administración o a soporte; no dupliques la ficha para intentar corregirla.',
          'Registra únicamente datos necesarios para el encargo y para los que tengas autorización. La sastrería debe informar al cliente sobre su tratamiento; marcar la autorización de contacto no sustituye todos los deberes de privacidad.',
        ],
      },
      {
        title: 'Servicios',
        paragraphs: [
          'Desde «Servicios» en el menú lateral o «Más» en móvil puedes buscar, crear y editar servicios. Indica el nombre, categoría, precio base sin impuestos y tratamiento de ITBIS; también puedes seleccionar plantillas de medidas y escribir instrucciones. Los servicios de lavandería no requieren medidas corporales.',
          'Si otra persona modifica una plantilla mientras la editas, cancela y vuelve a abrirla para revisar los cambios. La sastrería debe confirmar el tratamiento tributario aplicable.',
        ],
      },
      {
        title: 'Órdenes',
        paragraphs: [
          'En «Inicio» puedes consultar las órdenes sin entregar y las entregas pendientes del día, según la hora de República Dominicana. Las próximas entregas se ordenan por fecha acordada e incluyen las vencidas.',
          'Desde «Órdenes» puedes crear un encargo seleccionando un cliente, un servicio y una versión verificada para cada plantilla de medidas requerida. Indica la cantidad de unidades, revisa el precio por unidad y el subtotal, y selecciona la fecha y hora de entrega en horario de República Dominicana. Los servicios de lavandería no requieren medidas corporales.',
          'El propietario puede configurar la tasa de ITBIS para nuevas órdenes gravadas. Si no está configurada, se mostrará una advertencia y la orden se guardará sin calcular el impuesto ni el total. La configuración posterior no modifica órdenes anteriores.',
          'La orden conserva una copia de las medidas seleccionadas. Los propietarios y encargados pueden avanzar o retroceder una etapa a la vez desde su ficha; una orden entregada puede volver a «Lista para entregar». Cada cambio se registra en la actividad con su autor y fecha.',
          'Si se informa de un cambio concurrente o no se puede confirmar una actualización, selecciona «Actualizar orden» antes de continuar. Las órdenes creadas no se pueden editar.',
          'El propietario y los encargados pueden registrar cobros parciales y devoluciones desde la ficha de la orden. El registro no procesa pagos; comprueba el movimiento antes de registrarlo. Una orden sin total calculado no admite cobros.',
        ],
      },
      {
        title: 'Costos de producción, gastos e inventario',
        paragraphs: [
          'El propietario y los encargados pueden registrar gastos operativos y administrar materiales desde «Gastos e inventario». Las recepciones y los ajustes conservan movimientos históricos; registra los pagos a proveedores desde la recepción correspondiente.',
          'En una orden pueden registrar costos de materiales, mano de obra, servicios externos y otros costos directos. El consumo de material descuenta existencias y conserva el costo registrado. Una corrección crea un movimiento compensatorio; si se trata de material, indica si regresa físicamente al inventario.',
          'Los importes y el tratamiento del impuesto son datos proporcionados por la sastrería. Las compras de inventario no se suman automáticamente como gastos operativos; evita registrar el mismo importe dos veces. Estas funciones requieren la versión y migraciones correspondientes y siguen sujetas a verificación integral.',
        ],
      },
      {
        title: 'Facturación administrativa',
        paragraphs: [
          'Propietarios y encargados pueden abrir «Facturación» para crear un borrador manual o desde una orden. El número interno consecutivo se asigna al crear el borrador y no se reutiliza. Los cobros existentes de una orden se vinculan al mismo registro de cobros, sin duplicarlos.',
          'Puedes editar un borrador antes de emitirlo. Al emitirlo queda inmutable; para corregirlo, anúlalo con un motivo y crea otro documento administrativo. Solo puede haber una factura no anulada por orden. Si tiene cobros registrados, deben reembolsarse antes de anularla.',
          'La tasa ITBIS configurada por la sastrería se usa para calcular las líneas gravadas. Si falta, el total queda sin calcular y no se puede emitir la factura hasta configurar la tasa o clasificar los conceptos como exentos, según corresponda.',
          'Solo se pueden registrar cobros y devoluciones en facturas emitidas. Estos registros no procesan pagos en línea ni representan una confirmación bancaria. El perfil comercial/fiscal y el logo se administran por el propietario.',
          'En «Configuración fiscal», el propietario puede guardar los datos del negocio, el logo y el sello. Al emitir una factura se conserva una copia de esa identidad; los cambios posteriores no modifican las facturas ya emitidas.',
          'Desde la ficha puedes descargar o imprimir el PDF e imprimir el ticket. El PDF incluye el sello cuando se ha configurado; el ticket no lo incluye. Para impresión térmica, configura el papel de 80 mm y el corte en el controlador de tu impresora.',
          'Estos documentos son administrativos y no sustituyen un comprobante fiscal autorizado por la DGII. La sastrería debe verificar sus obligaciones con su asesor fiscal o contable.',
        ],
      },
      {
        title: 'Pagos y cobros',
        paragraphs: [
          'El propietario y los encargados pueden consultar «Pagos y cobros» para revisar lo cobrado hoy, lo cobrado durante el mes y los importes pendientes. Los movimientos pueden filtrarse por mes, método y búsqueda.',
          'Comprueba el cliente, la orden o factura, el importe y el método antes de registrar un cobro o una devolución. La aplicación registra el movimiento; no cobra una tarjeta ni ejecuta una transferencia bancaria. Puedes imprimir el recibo de un movimiento registrado.',
          'Selecciona «Exportar» en los movimientos recientes para descargar un archivo CSV con los filtros aplicados. Este archivo contiene información del negocio: compártelo solo con personas autorizadas.',
          'Si el resultado de un registro es incierto, no cambies los datos ni registres otro movimiento para sustituirlo. Revisa el estado y utiliza el reintento indicado; si continúa la duda, contacta a soporte.',
        ],
      },
      {
        title: 'Producción',
        paragraphs: [
          'Desde «Producción» puedes consultar las órdenes sin entregar por etapa, en tablero o lista. El filtro «Esta semana» comprende de lunes a domingo según la hora de República Dominicana y excluye las entregas vencidas de semanas anteriores. Se muestran hasta 20 órdenes por etapa, ordenadas por fecha acordada; para localizar otras utiliza la búsqueda de Órdenes.',
          'Puedes filtrar por responsable o por órdenes sin asignar. Las asignaciones históricas que solo conservan un nombre se muestran por separado porque no es posible identificar su cuenta de forma segura.',
          'Selecciona una orden para buscarla por número y abre su ficha para consultar la actividad o cambiar su etapa si eres propietario o encargado. Las tareas individuales aún no están disponibles.',
        ],
      },
      {
        title: 'Agenda',
        paragraphs: [
          'El propietario y los encargados pueden crear, consultar, reprogramar y cancelar citas. Los horarios corresponden a República Dominicana y se comprueban conflictos con citas registradas en la sastrería, no con eventos externos de Google.',
          'Selecciona la fecha, hora y responsable al registrar una cita. Si se informa de un conflicto de horario o de un cambio realizado por otra persona, actualiza la información antes de reintentar.',
          'La lista muestra hasta 100 citas por semana. La conexión con Google Calendar se configura por separado y la sincronización aún no está activa.',
        ],
      },
      {
        title: 'Conectar Google Calendar',
        paragraphs: [
          'Desde «Agenda» el propietario o un encargado puede iniciar una autorización independiente, continuar con Google y seleccionar un calendario con permiso de escritura. El permiso permite listar calendarios y gestionar eventos en los calendarios accesibles por la cuenta autorizada.',
          'La sincronización de citas todavía no está disponible. Por ahora tampoco se puede cambiar el calendario seleccionado, porque el traslado seguro de eventos está pendiente.',
          'Para desconectar, confirma la acción en la pantalla de Calendar. La aplicación elimina la conexión activa y conserva los eventos existentes en Google. Esta acción no revoca automáticamente el permiso en Google: revócalo también desde las conexiones de tu cuenta.',
        ],
        links: [{ label: 'Gestionar conexiones de la cuenta de Google', href: 'https://myaccount.google.com/linkedapps' }],
      },
      {
        title: 'Reportes y resumen ejecutivo',
        paragraphs: [
          'El propietario y los encargados pueden abrir «Reportes» para consultar el resumen ejecutivo de la sastrería seleccionada. Elige las fechas «Desde» y «Hasta» y selecciona «Aplicar filtros». También puedes filtrar por estado de orden y buscar un cliente escribiendo al menos dos caracteres.',
          'El resumen muestra ventas, cobros, pendientes, facturación administrativa y actividad de órdenes y clientes, junto con tendencias mensuales y servicios más solicitados. Cuando la versión disponible incluye costos, también muestra costos directos y margen de órdenes creadas en el período y gastos operativos de toda la sastrería. Los importes se presentan en pesos dominicanos.',
          'El margen considera los costos registrados actuales, incluso los posteriores al período, y no descuenta gastos generales ni costos aún no registrados. Los gastos del taller no se filtran por cliente ni estado. Venta, factura, cobro y saldo son conceptos distintos.',
          'El indicador de ingresos del año calendario acumula desde enero hasta la fecha final seleccionada; no representa únicamente el intervalo «Desde» y «Hasta». Distingue las ventas registradas de los importes efectivamente cobrados.',
          'Si no hay resultados, revisa los filtros y la sastrería seleccionada. Si aparece un error de carga, utiliza «Reintentar»; la ausencia de datos y un error de conexión no significan lo mismo.',
        ],
      },
      {
        title: 'Auditoría',
        paragraphs: [
          'El propietario y los encargados pueden consultar «Auditoría» para revisar los eventos disponibles de la sastrería seleccionada, con actor y fecha. No todas las acciones ni los cambios históricos aparecen todavía en esta consulta.',
          'La ausencia de un evento en esta pantalla no demuestra que la acción no haya ocurrido. La atención de solicitudes de eliminación y los bloqueos están en preparación y no se ofrecen como un proceso de supresión automático.',
        ],
      },
      {
        title: 'Invitaciones, portal del cliente y funciones pendientes',
        paragraphs: [
          'Desde la ficha del cliente, el propietario o encargado puede generar una invitación vinculada a esa ficha. El propietario puede invitar administradores o empleados desde «Invitaciones». La aplicación puede intentar enviar el enlace por correo; que el proveedor acepte el envío no confirma su entrega. También puedes compartirlo de forma segura.',
          'Un enlace válido debe corresponder al correo de Google de la persona invitada y no estar vencido. La vigencia predeterminada es de siete días y puede cambiar según la configuración; consulta el vencimiento en el historial de invitaciones. Generar otro enlace revoca los pendientes anteriores para esa persona o ficha según corresponda. Revocar una invitación no suspende un acceso ya vinculado.',
          'El propietario puede consultar el acceso al portal de un cliente y suspenderlo o reactivarlo. La suspensión cierra todas las sesiones del portal de esa persona, también en otras sastrerías, pero conserva sus datos y borradores. La gestión de empleados se encuentra en «Invitaciones».',
          'Los cupos internos incluyen a propietarios, administradores, encargados y empleados. La reserva de cupos para invitaciones pendientes, la prueba de 14 días, el consumo mensual y el modo de solo lectura están preparados para una versión posterior; su disponibilidad depende de la migración y de la validación del motor. La activación y reactivación de pago aún no están disponibles.',
          'El acceso independiente muestra únicamente las fichas y talleres vinculados a tu cuenta. Tener una membresía administrativa no sustituye la vinculación de cliente.',
          'El portal organiza «Mis medidas», «Catálogo», «Contacto» y «Mis citas». En citas puedes consultar, agendar, reprogramar o cancelar tus propias citas, sujeto a disponibilidad. Puedes registrar o editar un borrador de medidas aunque aún no tengas una ficha verificada; el envío requiere confirmación y revisión por la sastrería.',
          'El catálogo permite buscar y filtrar los servicios de la sastrería vinculada; muestra precios base en DOP, sin impuestos, y no realiza compras ni registra existencias. Contacto muestra solo los datos configurados por la sastrería. El perfil del portal permite consultar el nombre y correo de tu cuenta de acceso.',
          'La sincronización de citas con Google Calendar, el cambio de calendario seleccionado, las tareas individuales de producción y las solicitudes de compra del portal no están habilitados en la interfaz actual.',
          'La vista de la sastrería en la pantalla de acceso es ilustrativa: no contiene información de tu negocio.',
        ],
      },
      {
        title: 'Soporte, contratación y privacidad',
        paragraphs: [
          'Escribe a soporte@kolectiv.com.do para consultas de uso, incidencias, cotizaciones o cancelación del servicio. Indica la sastrería, la pantalla afectada, el mensaje de error y los pasos que realizaste. Puedes adjuntar una captura ocultando datos de clientes y otras personas.',
          'No envíes contraseñas, códigos de Google, cookies de sesión, credenciales ni documentos personales innecesarios. Si la acción involucra datos o acceso a una sastrería, la administración verificará tu autorización antes de tramitarla.',
          'Puedes enviar solicitudes de acceso, corrección, entrega o supresión de datos al mismo correo para su revisión por la administración. Consulta el borrador de política de privacidad para conocer las finalidades, proveedores y conservación previstos; los términos explican la contratación y la cancelación propuestas.',
        ],
        links: [
          { label: 'Contactar a soporte', href: 'mailto:soporte@kolectiv.com.do' },
          { label: 'Consultar la política de privacidad', href: '/privacidad' },
          { label: 'Consultar los términos de uso', href: '/terminos' },
        ],
      },
    ],
  },
  [DocumentKind.Terms]: {
    title: 'Términos de uso',
    introduction: 'Borrador para revisión legal en República Dominicana. Describe condiciones propuestas de KOTAILOR y no constituye una validación jurídica definitiva. Última actualización: 26 de diciembre de 2026.',
    sections: [
      {
        title: 'Prestador y contacto',
        paragraphs: [
          'Las consultas de contratación, soporte, cancelación y reclamaciones se reciben en soporte@kolectiv.com.do. Estos términos no sustituyen la identificación que deba constar en la cotización, el contrato o los documentos comerciales del prestador.',
        ],
        links: [{ label: 'Contactar a soporte de KOLECTIV', href: 'mailto:soporte@kolectiv.com.do' }],
      },
      {
        title: 'Servicio y autorización de acceso',
        paragraphs: [
          'KOTAILOR permite gestionar información de clientes, medidas, servicios, órdenes, producción, citas, cobros y documentos administrativos, según las funciones habilitadas y el alcance contratado. Los desarrollos futuros no se consideran incluidos por el solo hecho de anunciarse.',
          'Google permite verificar la identidad, pero no concede por sí solo autorización sobre una sastrería. El acceso del equipo depende de una membresía o invitación válida; el acceso del cliente requiere una invitación y un vínculo con su ficha. El permiso de plataforma es independiente de las membresías.',
          'Enviar una solicitud de información o acceso no crea una sastrería, no activa una cuenta, no confirma una contratación y no genera por sí mismo un cargo.',
        ],
      },
      {
        title: 'Cotización y contratación',
        paragraphs: [
          'El servicio es comercial y actualmente se contrata mediante cotización previa. Los precios publicados son una propuesta comercial; visitar el sitio, enviar un formulario o iniciar sesión no activa una suscripción automática.',
          'Antes de aceptar una contratación, solicita una cotización que identifique al prestador y describa el alcance, precio, moneda, impuestos o cargos aplicables, forma de pago, duración, soporte, renovación, cancelación y reembolsos. No se fija aquí una tasa tributaria ni se presume que un cargo esté incluido si no se ha informado.',
          'La aceptación de una oferta debe ser expresa y permitir conservar sus condiciones. Los cambios de precio o alcance requieren información previa y el acuerdo que corresponda; publicar una nueva versión de esta página no modifica por sí solo una contratación ya aceptada.',
          'Los planes que puedan ofrecerse en el futuro deberán informar sus propias condiciones antes de ser contratados. Ninguna cotización o cláusula puede eliminar derechos que la legislación aplicable reconozca de forma irrenunciable.',
        ],
      },
      {
        title: 'Uso responsable y datos de la sastrería',
        paragraphs: [
          'Utiliza únicamente cuentas e información para las que tengas autorización. No intentes acceder a otras sastrerías, evadir controles, introducir contenido malicioso ni usar datos personales para fines incompatibles con su recopilación.',
          'La sastrería determina la finalidad del tratamiento de los datos de sus clientes y debe informarles, obtener las autorizaciones que correspondan y limitar el acceso de su personal. Usar KOTAILOR no sustituye esas obligaciones.',
          'La información que incorporas sigue correspondiendo a su titular o a quien tenga derechos sobre ella. Su uso por el prestador se limita a la prestación del servicio, sus instrucciones legítimas y las obligaciones legales aplicables.',
          'Los documentos y registros de cobros de la aplicación son administrativos: registrar un pago no procesa una transacción bancaria ni acredita su recepción. La aplicación no sustituye asesoramiento fiscal, contable o jurídico ni convierte un documento en comprobante fiscal autorizado por la DGII.',
        ],
      },
      {
        title: 'Soporte, continuidad y cancelación',
        paragraphs: [
          'Puedes comunicar incidencias o solicitar la cancelación en soporte@kolectiv.com.do. Indica la sastrería y una descripción suficiente para identificar la contratación, sin enviar contraseñas ni datos innecesarios de clientes. Se verificará tu autorización antes de actuar sobre la cuenta.',
          'La fecha de efecto de la cancelación, la renovación y los reembolsos se rigen por la cotización o contrato aceptado y por los derechos legales aplicables. Estos términos no imponen una penalidad, una renovación automática ni una prohibición general de reembolso.',
          'Puedes solicitar a soporte la entrega de la información para la que tengas autorización antes de cerrar el servicio. El procedimiento de atención debe confirmarse; no existe una exportación general ni eliminación automática desde la interfaz.',
          'Los compromisos de disponibilidad, respaldo, recuperación y atención deben constar en el alcance contratado. No se promete disponibilidad ininterrumpida ni se excluyen responsabilidades que legalmente correspondan al prestador.',
        ],
      },
      {
        title: 'Reclamaciones, cambios y legislación aplicable',
        paragraphs: [
          'Para una reclamación, escribe a soporte@kolectiv.com.do describiendo los hechos, la contratación afectada y la solución solicitada. Conserva la cotización y las comunicaciones relacionadas.',
          'La aplicabilidad de la legislación dominicana, los derechos de consumo y las vías de reclamación debe confirmarse con asesoría jurídica. Este borrador no pretende limitar los derechos que correspondan a cada persona.',
          'La asesoría jurídica debe revisar las condiciones de contratación electrónica y la posible aplicación de la Ley 126-02. Iniciar sesión no equivale por sí solo a firmar una cotización ni a aceptar condiciones comerciales no informadas.',
          'La asesoría jurídica debe determinar si las condiciones comerciales constituyen un contrato de adhesión y si requieren algún registro o trámite ante Pro Consumidor. Esta página no acredita que se haya realizado ninguno.',
          'Las modificaciones de estos términos se publicarán con su fecha de actualización. Los cambios relevantes para una contratación vigente deberán comunicarse por un canal de contacto disponible, respetando lo acordado y la normativa aplicable.',
        ],
        links: [
          { label: 'Pro Consumidor: orientación y reclamaciones', href: 'https://proconsumidor.gob.do/' },
          { label: 'Pro Consumidor: requisitos de los contratos de adhesión, Ley 358-05', href: 'https://proconsumidor.gob.do/conoce-sobre-los-contratos-de-adhesion-y-como-registrarlos-ante-pro-consumidor/' },
        ],
      },
    ],
  },
  [DocumentKind.Privacy]: {
    title: 'Política de privacidad',
    introduction: 'Borrador para revisión legal y fiscal en República Dominicana. Describe el tratamiento previsto y las capacidades conocidas de KOTAILOR; no acredita cumplimiento ni validación jurídica definitiva. Última actualización: 26 de diciembre de 2026.',
    sections: [
      {
        title: 'Quién trata tus datos y cómo contactar',
        paragraphs: [
          'KOLECTIV gestiona los datos de las solicitudes de información y acceso, la relación comercial, la autenticación y la seguridad del servicio. Para los datos que una sastrería incorpora sobre sus clientes, la sastrería determina la finalidad y debe informar al titular; KOTAILOR los trata para prestar el servicio conforme a las instrucciones legítimas y obligaciones aplicables.',
          'Puedes contactar a la administración en soporte@kolectiv.com.do para asuntos de privacidad, consultas sobre proveedores y solicitudes de derechos. No utilices una dirección noreply para estas gestiones.',
        ],
        links: [{ label: 'Ejercer derechos o consultar sobre privacidad', href: 'mailto:soporte@kolectiv.com.do?subject=Privacidad%20KOTAILOR' }],
      },
      {
        title: 'Datos tratados y finalidades',
        paragraphs: [
          'Para identificarte mediante Google se verifican y almacenan el identificador de tu cuenta, nombre, correo electrónico verificado y fechas del registro. La comprobación de identidad puede dejar un registro de usuario aunque no se autorice una sesión por falta de membresía; ese registro no habilita acceso a una sastrería.',
          'Según las funciones utilizadas, se tratan datos de la sastrería, sus usuarios y clientes: nombre, contacto, dirección, identificación facilitada, medidas corporales, citas, encargos, documentos administrativos, cobros registrados y actividad de los usuarios autorizados.',
          'Estos datos se utilizan para responder solicitudes, gestionar la contratación, controlar el acceso, operar las funciones contratadas, mantener la trazabilidad y proteger el servicio. Facilita únicamente información necesaria, exacta y para la que tengas autorización; no incluyas datos de salud u otra información ajena al encargo en campos de texto libre.',
        ],
      },
      {
        title: 'Google y permisos independientes',
        paragraphs: [
          'La aplicación no almacena tu contraseña de Google. El inicio de sesión usa OpenID Connect para verificar tu identidad; no guarda sus tokens ni solicita acceso a Gmail, Drive o Calendar. El identificador, nombre y correo verificado se utilizan para identificarte y controlar el acceso autorizado.',
          'Calendar requiere una autorización independiente. Si la concedes, la aplicación puede consultar la lista y los datos necesarios para identificar calendarios con permiso de escritura. Solicita además acceso para consultar y modificar eventos de los calendarios accesibles por esa cuenta. La sincronización de citas no está activa.',
          'La conexión guarda el identificador y correo de la cuenta de Google, el identificador del calendario seleccionado y un token de renovación cifrado en la base de datos. Estos datos se usan para gestionar la conexión y la selección del calendario, no para iniciar sesión. La configuración y conservación de respaldos requieren revisión.',
          'Desconectar Calendar elimina la conexión activa de la base de datos, pero no borra los eventos en Google. La desconexión no revoca automáticamente el permiso concedido. Para quitar el acceso de la aplicación, revócalo también en tu cuenta de Google. La retirada del acceso de Google no elimina por sí sola los datos ya guardados en KOTAILOR; puedes solicitar su revisión a soporte.',
          'Google trata la información relacionada con tu cuenta conforme a su propia política. Los proveedores de infraestructura descritos abajo intervienen en el alojamiento y almacenamiento de los datos de la aplicación; el acceso autorizado dentro de KOTAILOR depende del rol y la sastrería.',
        ],
        links: [
          { label: 'Gestionar conexiones de la cuenta de Google', href: 'https://myaccount.google.com/linkedapps' },
          { label: 'Política de privacidad de Google', href: 'https://policies.google.com/privacy?hl=es' },
          { label: 'Política de datos de servicios de Google API', href: 'https://developers.google.com/terms/api-services-user-data-policy' },
        ],
      },
      {
        title: 'Solicitudes de información y acceso',
        paragraphs: [
          'Las solicitudes de información incluyen nombre, correo, teléfono y consulta. Las solicitudes de acceso incluyen además el nombre y la dirección de la sastrería y el correo de Google indicado por la persona solicitante.',
          'La aplicación envía estos datos al buzón de atención mediante Zoho Mail para que la administración revise la solicitud y responda. También puede enviar un correo de confirmación. Las solicitudes no se guardan como expedientes en una tabla propia de la aplicación; los mensajes sí quedan sujetos al tratamiento y conservación del correo.',
          'Los campos indicados como obligatorios se necesitan para tramitar la solicitud. No es obligatorio enviar un formulario ni contratar el servicio; si no facilitas la información necesaria, no podremos tramitar esa solicitud. No envíes documentos de identidad, contraseñas ni datos de terceros en la consulta.',
          'La base legal y, cuando corresponda, la forma de obtener y registrar el consentimiento deben confirmarse en la revisión legal. La mera visita al sitio no constituye una autorización general.',
          'La información facilitada para responder una consulta no constituye una autorización general para publicidad. Cualquier uso promocional distinto requiere la información y autorización que correspondan.',
        ],
      },
      {
        title: 'Sesiones y cookies',
        paragraphs: [
          'Se utiliza una cookie técnica de sesión HttpOnly y SameSite=Lax. En producción requiere HTTPS y el atributo Secure. El servidor conserva los datos de sesión en PostgreSQL.',
          'La transacción de ingreso vence en cinco minutos; la sesión autenticada dura como máximo ocho horas. Cerrar sesión elimina la sesión del servidor y solicita al navegador borrar su cookie.',
          'Esta cookie permite mantener el acceso y proteger el proceso de autenticación; no se presenta como una autorización para publicidad. La caducidad de la sesión no elimina la cuenta ni los registros comerciales de la sastrería.',
        ],
      },
      {
        title: 'Proveedores, destinatarios y transferencias',
        paragraphs: [
          'Los proveedores comunicados para la operación incluyen Cloudflare para alojamiento y entrega del servicio, Prisma para la infraestructura de base de datos, Google para identidad y las conexiones que autorices, y Zoho Mail para solicitudes, confirmaciones, invitaciones y avisos de cambio de correo.',
          'La operación del servicio se dirige a República Dominicana, pero puede implicar tratamiento en Estados Unidos mediante esos proveedores. No se afirma que todos los datos permanezcan en territorio dominicano ni que el país de operación sea una garantía de residencia de datos.',
          'Las condiciones de transferencia internacional, ubicaciones, destinatarios, contratos y garantías deben ser revisadas por asesoría jurídica antes de operar. Publicar esta política o continuar navegando no sustituye esa revisión.',
          'El personal autorizado accede a la información necesaria para su función. Los datos de una sastrería no se ponen a disposición de otras por el solo hecho de utilizar KOTAILOR. Cualquier entrega a una autoridad debe contar con el fundamento o requerimiento legal que corresponda.',
        ],
        links: [
          { label: 'Privacidad de Cloudflare', href: 'https://www.cloudflare.com/privacypolicy/' },
          { label: 'Privacidad de Prisma', href: 'https://www.prisma.io/legal/privacy' },
          { label: 'Privacidad de Zoho', href: 'https://www.zoho.com/privacy.html' },
        ],
      },
      {
        title: 'Conservación y cancelación del servicio',
        paragraphs: [
          'La política funcional propuesta contempla revisar o archivar fichas sin actividad comercial después de 24 meses, sin eliminación automática inicial. Para información comercial, financiera y auditoría administrativa prevé conservación de diez años cuando corresponda, y 24 meses para registros de seguridad y autenticación.',
          'Estos plazos y sus excepciones requieren validación legal y fiscal en República Dominicana. No son una confirmación de las obligaciones aplicables a cada documento ni implican que existan procesos automáticos de archivo o eliminación. Una solicitud debe evaluarse considerando obligaciones y bloqueos aplicables.',
          'Las solicitudes de información o acceso que no lleguen a una contratación se reciben por correo. Su plazo de conservación y el procedimiento para revisarlas o suprimirlas aún deben definirse; puedes pedir su revisión a soporte. No se les atribuye un plazo contado desde una cancelación comercial que no ha ocurrido.',
          'Las solicitudes se remiten a la administración para revisión; los mecanismos de atención y conservación siguen en preparación. La aplicación no dispone de un mecanismo operativo de supresión ni de un proceso automático general de eliminación. El cierre de sesión no equivale a cancelación contractual ni a supresión de datos.',
        ],
      },
      {
        title: 'Tus derechos y cómo ejercerlos',
        paragraphs: [
          'Puedes solicitar información y acceso a tus datos, su rectificación, actualización o supresión cuando corresponda y oponerte al tratamiento en los casos previstos por la legislación. Puedes retirar una autorización para tratamientos que dependan de ella, sin convertir en ilícito el tratamiento anterior que haya sido legítimo.',
          'Escribe a soporte@kolectiv.com.do indicando el derecho que deseas ejercer, la cuenta o sastrería relacionada y un medio para responder. No envíes contraseñas ni una copia de tu documento de identidad de forma inicial. El procedimiento de verificación de identidad y representación por medios proporcionales está pendiente de definición.',
          'Si la solicitud se refiere a datos que administra una sastrería, puedes dirigirte a ella o pedir a soporte que coordine la atención con el responsable correspondiente. El procedimiento operativo de coordinación está pendiente de definición.',
          'La inexistencia de una herramienta automática no elimina tus derechos. Si una solicitud no puede atenderse total o parcialmente, deben informarse el motivo y las vías legales disponibles; se mantienen las acciones ante las autoridades y tribunales competentes de República Dominicana.',
          'Los plazos, procedimientos y vías aplicables a cada solicitud deben confirmarse durante la revisión legal. La tramitación manual no sustituye los derechos ni las obligaciones que resulten aplicables.',
        ],
        links: [{ label: 'Enviar una solicitud sobre datos personales', href: 'mailto:soporte@kolectiv.com.do?subject=Derechos%20sobre%20datos%20personales' }],
      },
      {
        title: 'Seguridad y cambios de esta política',
        paragraphs: [
          'La aplicación incorpora controles de sesión, autorización por sastrería y roles, validación de solicitudes y protección de credenciales de integraciones. Ninguna medida técnica constituye una garantía de seguridad absoluta ni una certificación de cumplimiento.',
          'Comunica incidentes o accesos no reconocidos a soporte@kolectiv.com.do, sin incluir secretos ni datos innecesarios de otras personas. La administración debe evaluar y gestionar los incidentes y las comunicaciones que legalmente correspondan.',
          'Esta política se actualizará cuando cambien las finalidades, proveedores o condiciones relevantes del tratamiento. Si un cambio requiere una nueva autorización, no se presume obtenida por la mera publicación del texto.',
        ],
      },
      {
        title: 'Normativa y fuentes de consulta',
        paragraphs: [
          'Esta información toma como referencia el derecho a la intimidad y a los datos personales del artículo 44.2 de la Constitución dominicana y la Ley 172-13, incluidos los deberes de información y consentimiento, la atención de derechos, la seguridad y las reglas aplicables a transferencias internacionales. Los enlaces permiten consultar los textos oficiales; esta publicación no constituye una certificación de cumplimiento.',
        ],
        links: [
          { label: 'Constitución dominicana de 2024, artículo 44', href: 'https://tribunalsitestorage.blob.core.windows.net/media/60020/constitucion-de-la-republica-dominicana-2024.pdf' },
          { label: 'Ley 172-13 sobre protección de datos personales', href: 'https://tribunalsitestorage.blob.core.windows.net/media/16031/ley_172_13.pdf' },
        ],
      },
    ],
  },
};

@Component({
  selector: 'app-documents',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <a routerLink="/acceso">← Volver al acceso</a>
      <h1>{{ content().title }}</h1>
      <p class="introduction">{{ content().introduction }}</p>
      @for (section of content().sections; track section.title) {
        <section>
          <h2>{{ section.title }}</h2>
          @for (paragraph of section.paragraphs; track paragraph) {
            <p>{{ paragraph }}</p>
          }
          @if (section.links; as links) {
            <ul>
              @for (link of links; track link.href) {
                <li><a [href]="link.href">{{ link.label }}</a></li>
              }
            </ul>
          }
        </section>
      }
      <nav aria-label="Información y ayuda">
        <a routerLink="/ayuda">Ayuda</a>
        <a routerLink="/terminos">Términos</a>
        <a routerLink="/privacidad">Privacidad</a>
      </nav>
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: #f5f8f9; color: #16343c; }
    main { max-width: 800px; margin: auto; padding: 32px 20px 64px; }
    h1 { font-size: clamp(26px, 5vw, 36px); margin-block: 32px 20px; }
    h2 { font-size: 21px; margin-top: 32px; }
    p { line-height: 1.7; }
    a { color: #005d74; text-underline-offset: 3px; }
    .introduction { padding: 20px; border-left: 4px solid #005d74; background: #e7f5f6; }
    nav { display: flex; flex-wrap: wrap; gap: 24px; margin-top: 40px; }
  `,
})
export class Documents {
  private readonly route = inject(ActivatedRoute);
  protected readonly content = toSignal(
    this.route.data.pipe(map((data) => documents[data['document'] as DocumentKind])),
    { initialValue: documents[this.route.snapshot.data['document'] as DocumentKind] },
  );
}
