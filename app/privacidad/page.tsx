import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage from '../../components/site/legal-page';
import { LEGAL, PRIVACY_UPDATED } from '../../lib/legal';
import { AREA_IDS, AREA_LABELS } from '../../lib/team-permissions';
import { MAX_QUESTION_CHARS } from '../../lib/assistant-limits';
import '../landing-v2.css';
import { siteOrigin } from '../../lib/site-origin';

export const metadata: Metadata = { title: 'Política de privacidad — Rentia', description: 'Qué datos usa Rentia, para qué, con quién se comparten (incluida la IA y la facturación con ARCA), cuánto tiempo se guardan y cómo pedir que los borremos.', alternates: { canonical: `${siteOrigin()}/privacidad` } };

const holder = `${LEGAL.company}${LEGAL.taxId ? `, CUIT ${LEGAL.taxId}` : ''}${LEGAL.address ? `, con domicilio en ${LEGAL.address}` : ''}`;
const areas = AREA_IDS.map(id => AREA_LABELS[id].label).join(', ');

export default function PrivacyPage() {
  const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
  return <LegalPage eyebrow="Política de privacidad" title="Tus datos, cuidados y bajo tu control." updated={PRIVACY_UPDATED}
    intro="Rentia necesita leer los datos de tu tienda para mostrarte cuánto ganás de verdad. Acá te contamos qué datos usamos, para qué, con quién los compartimos, cuánto tiempo los guardamos y cómo podés pedir que los corrijamos o los borremos."
    highlight={<div className="legalCallout"><b>En resumen</b><ul>
      <li>Usamos los datos de tu tienda solo para darte el servicio. No los vendemos ni los usamos para publicidad.</li>
      <li>En las plataformas que conectás, Rentia casi siempre solo lee. Las pocas excepciones (avisos automáticos de ventas, el cobro del plan en Shopify si pagás por ahí y, solo si activás la facturación, emitir facturas en ARCA, mandarlas por mail a tus compradores de Tiendanube y subirlas a Mercado Libre) están en la sección «Qué hace Rentia en tus plataformas».</li>
      <li>Con Renti, el asistente con IA, mandamos un resumen de los números de tu tienda a Anthropic (la empresa que hace Claude) para que pueda responderte. En ese resumen no van datos de tus compradores. Tus chats con Renti se guardan para que puedas retomarlos: solo los ves vos, los podés borrar desde la lista de chats y se borran solos a los 90 días sin usarse. Lo podés apagar desde Configuración.</li>
      <li>No usamos analítica de terceros, píxeles de publicidad ni cookies de seguimiento.</li>
      <li>Podés pedir ver, corregir o borrar tus datos escribiendo a {mail}.</li>
    </ul></div>}
    sections={[
      { id: 'responsable', title: 'Quién es responsable', body: <><p>El responsable de los datos de tu cuenta es {holder}, la empresa argentina que opera Rentia (www.rentiaapp.com).</p><p>Para cualquier consulta sobre privacidad, escribinos a {mail}.</p></> },
      { id: 'que', title: 'Qué datos usamos', body: <>
        <p><b>De tu cuenta</b></p>
        <ul>
          <li><b>Datos para entrar:</b> nombre, email y foto de perfil. El ingreso lo maneja Clerk, nuestro proveedor de inicio de sesión, que guarda tu contraseña o tus códigos de acceso y tus sesiones. Rentia nunca ve tu contraseña.</li>
          <li><b>Datos de la tienda:</b> nombre, país, moneda e idioma.</li>
          <li><b>Lo que nos contás al empezar:</b> rubro (y el detalle si elegís «Otro»), cantidad aproximada de órdenes por mes, condición fiscal, tu objetivo principal y tu objetivo de facturación mensual.</li>
          <li><b>CUIT (opcional):</b> si lo cargás, lo consultamos en el padrón de ARCA para traer el nombre y la condición fiscal y completar tu perfil.</li>
          <li><b>Celular (opcional):</b> lo guardamos para poder contactarte por temas de tu cuenta o de soporte. No lo usamos para mandar mensajes automáticos ni publicidad.</li>
          <li><b>Si entrás desde Shopify:</b> creamos tu cuenta con el email y el nombre del dueño de la tienda que nos da Shopify.</li>
          <li><b>Tus chats con Renti:</b> tus preguntas y sus respuestas, guardadas a nombre de cada persona (mirá «Renti con IA»).</li>
        </ul>
        <p><b>De tu equipo</b></p>
        <ul>
          <li>Si invitás a otras personas, guardamos su email, su rol y los permisos por área que les des ({areas}), cada uno con «sin acceso», «ver» o «editar».</li>
          <li>Mientras la invitación no se acepta, los permisos quedan asociados al email de la persona invitada. Cuando la acepta, pasan a su usuario.</li>
          <li>También registramos algunas acciones dentro del panel, por ejemplo quién marcó un carrito abandonado como contactado y qué avisos leyó cada persona.</li>
        </ul>
        <p><b>De tu tienda</b>, según lo que conectes</p>
        <ul>
          <li><b>Ventas:</b> órdenes, totales, estados, medio de pago y cuotas, envío, descuentos y comisiones, y el origen de la visita (por ejemplo, la campaña que trajo la venta) cuando la plataforma lo informa.</li>
          <li><b>Productos:</b> nombre, imagen, SKU, precio, costo, stock, variantes y categorías.</li>
          <li><b>Mercado Libre:</b> órdenes, cargos y facturación de Mercado Libre, Product Ads, reputación, envíos, despachos, reembolsos y reclamos. De la posventa usamos solo los datos del pago, no los del comprador.</li>
          <li><b>Mercado Pago de tu tienda</b>, si lo conectás: tus cobros de los últimos 12 meses y los nuevos (número, monto, estado, fechas, producto o descripción, comisiones, retenciones y devoluciones), para mostrarte cuánto te queda y usar la comisión real en tu ganancia. No guardamos datos de quien pagó ni podemos mover tu plata. Al desconectarlo, borramos el permiso y esos cobros.</li>
          <li><b>Publicidad (Meta, Google Ads y TikTok Ads):</b> cuentas publicitarias, campañas (nombre, estado, gasto y resultados) y métricas diarias. En Meta, los anuncios activos y sus imágenes se muestran en el momento y no se guardan.</li>
          <li><b>Lo que cargás a mano:</b> costos y reglas de costos, ventas directas (WhatsApp, Instagram, local, mayorista, ferias), otros canales, ventas externas (también desde Excel o CSV), gastos fijos, eventos, cuentas de caja (nombre y saldo) e importaciones (producto, unidades, fecha de llegada y pagos a proveedores con sus vencimientos).</li>
          <li><b>Facturación electrónica</b>, si la activás: tus datos fiscales y los comprobantes emitidos (mirá la sección «Facturación electrónica con ARCA»).</li>
        </ul>
        <p><b>De tus compradores</b>. Rentia trabaja con la menor cantidad posible de datos de las personas que te compran:</p>
        <ul>
          <li><b>De cada venta:</b> provincia y ciudad de envío, forma de envío y medio de pago.</li>
          <li><b>Un código seudónimo por comprador:</b> para saber si alguien volvió a comprar sin guardar su nombre ni su email, generamos un código a partir del identificador del comprador en la plataforma (o de su email, si la plataforma no informa un identificador). No es anónimo: alguien que conozca el dato original podría recalcularlo. Por eso lo tratamos y lo protegemos como un dato personal.</li>
          <li><b>Cuando querés escribirle a un cliente:</b> en Clientes, si lo pedís, le consultamos a Tiendanube el nombre, el teléfono y el mail de quien hizo esa venta para mostrártelos en ese momento. <b>No los guardamos.</b> Solo los ven el propietario y las personas del equipo con permiso para editar Ventas y clientes. Guardamos, junto al código seudónimo, que ya se le escribió: la fecha, el medio y quién de tu equipo lo marcó. Esa marca se borra si el comprador o la tienda piden borrar sus datos, o cuando cerrás tu cuenta. Rentia no le escribe a nadie: el mensaje lo mandás vos.</li>
          <li><b>Carritos abandonados:</b> de Tiendanube y de Shopify guardamos el monto y los productos y, si la tienda lo informa, hasta qué paso llegó la compra y el envío elegido. Solo en Tiendanube guardamos, además, el contacto que deja el comprador (nombre, email, teléfono y el link para recuperar el carrito). Ese contacto se guarda cifrado, solo lo ven el propietario y las personas del equipo con permiso para editar Ventas y clientes, y se borra a los 90 días de creado el carrito, esté o no conectada la tienda. Si antes desinstalás la app, se borra cuando Tiendanube nos pide borrar los datos de la tienda o cuando cerrás tu cuenta. El resumen del carrito (monto, productos y fecha) queda en tu cuenta.</li>
          <li><b>Facturas:</b> si activás la facturación, consultamos algunos datos del comprador en el momento de facturar y no los guardamos en nuestra base (mirá la sección «Facturación electrónica con ARCA»).</li>
          <li><b>Avisos de las plataformas:</b> cuando hay una orden nueva o un cambio, Tiendanube, Shopify y Mercado Libre nos mandan un aviso. El de Shopify trae los datos de la orden, que pueden incluir nombre, email, teléfono, dirección y productos del comprador: los usamos en el momento para procesar la venta y <b>no los guardamos</b>. Del aviso guardamos solo la tienda, el tipo de aviso y el número de la orden o del producto (en los avisos del cobro de tu plan en Shopify, también el número del cobro). Los avisos de Tiendanube traen solo el número de la orden. Todos los avisos se borran a los 30 días.</li>
        </ul>
        <p><b>De tus pagos a Rentia</b></p>
        <ul>
          <li><b>Mercado Pago:</b> el email de quien paga (el de tu cuenta u otro que escribas) y el monto. Rentia nunca ve los datos de tu tarjeta: los maneja Mercado Pago. Guardamos el estado de la suscripción y de cada cobro (número de pago, monto, estado y fecha).</li>
          <li><b>Shopify:</b> si pagás por Shopify, el cobro lo hace Shopify en tu factura de Shopify y nosotros recibimos solo el estado de la suscripción y el monto.</li>
          <li><b>Devoluciones:</b> si te devolvemos dinero (por ejemplo, al dar de baja un plan anual o por el botón de arrepentimiento), guardamos el monto pagado y el devuelto, el medio, el número del pago de Mercado Pago, el motivo, el estado y quién de Rentia la resolvió. Si cerrás la cuenta, el registro queda como comprobante, sin el vínculo con tu cuenta.</li>
        </ul>
        <p><b>Aceptación de los Términos y de esta política</b></p>
        <ul>
          <li>Cada vez que alguien de tu equipo acepta los Términos y esta política (al crear la cuenta, en el panel o al elegir o pagar un plan), guardamos la versión aceptada, la fecha y la hora, quién aceptó (su usuario), la tienda, dónde aceptó, un código derivado (hash) de su IP, nunca la IP, y los datos de su navegador (hasta 300 caracteres).</li>
          <li>Esos registros solo se agregan, no se cambian, para que quede el historial de cada aceptación. Son la prueba de que aceptaste, así que los conservamos aunque se cierre la cuenta, sin el vínculo con la tienda.</li>
          <li>Cuando contratás o cambiás de plan, además guardamos con tu suscripción la versión de los Términos que aceptaste y la fecha.</li>
        </ul>
        <p><b>Datos técnicos</b></p>
        <ul>
          <li><b>Sesión:</b> una cookie de sesión. En nuestra base guardamos solo un código derivado de ella (hash), nunca el código en sí.</li>
          <li><b>Registros de errores:</b> el mensaje de error, la pantalla donde ocurrió y el usuario, para poder arreglarlo. Se borran a los 90 días de la última vez que ocurrió el error.</li>
          <li><b>Protección contra abusos:</b> para limitar la cantidad de pedidos guardamos por poco tiempo el identificador de tu usuario o un código derivado (hash) de tu IP o de tu email. Ese código sigue siendo un dato personal y vence solo.</li>
          <li><b>Registros del alojamiento:</b> nuestro proveedor de alojamiento (Vercel) registra la IP y otros datos técnicos de cada pedido por un plazo limitado.</li>
          <li><b>Mails enviados:</b> registramos a quién y qué tipo de mail le mandamos, para no repetirlos.</li>
        </ul>
      </> },
      { id: 'para', title: 'Para qué los usamos', body: <>
        <ul>
          <li><b>Darte el servicio:</b> calcular ventas, costos, ganancia, margen, punto de equilibrio, rendimiento de campañas y caja.</li>
          <li><b>Avisarte:</b> mails de bienvenida, de la prueba gratuita, del estado de tu plan y de tus cobros, resumen semanal, recordatorios de pagos de importaciones, despachos de Mercado Libre y avisos del panel.</li>
          <li><b>Renti con IA:</b> responder tus preguntas y armar los avisos de «Renti te avisa».</li>
          <li><b>Facturar por vos</b>, si lo activás.</li>
          <li><b>Cobrarte</b> el plan que elegiste.</li>
          <li><b>Cuidar la seguridad</b> del servicio y evitar abusos.</li>
          <li><b>Mejorar Rentia</b> a partir de los errores y del uso general de tu cuenta. No usamos herramientas de analítica de terceros.</li>
          <li><b>Cumplir con la ley</b>, por ejemplo para atender pedidos de arrepentimiento o de privacidad.</li>
        </ul>
        <p><b>En qué nos basamos:</b> en tu consentimiento, que das al crear la cuenta y al conectar cada plataforma, y en que los datos son necesarios para cumplir el contrato con vos (art. 5 de la Ley 25.326).</p>
        <p><b>Lo que no hacemos:</b></p>
        <ul>
          <li>No vendemos ni alquilamos datos.</li>
          <li>No usamos tus datos ni los de tus compradores para publicidad.</li>
          <li>No armamos perfiles de tus compradores para terceros.</li>
          <li>No usamos los datos de tus compradores para mejorar Rentia ni para estadísticas propias.</li>
          <li>No mezclamos los datos de una tienda con los de otra.</li>
        </ul>
      </> },
      { id: 'plataformas', title: 'Qué hace Rentia en tus plataformas', body: <>
        <p>Casi todo lo que hace Rentia es <b>leer</b>. No crea, pausa ni modifica anuncios, productos, precios, stock ni órdenes. Las únicas acciones que hacen cambios son estas:</p>
        <ul>
          <li><b>Tiendanube y Shopify:</b> registra avisos automáticos (webhooks) para enterarse al momento de ventas nuevas, cambios y desinstalaciones. Se activan solos al conectar.</li>
          <li><b>Shopify:</b> crea, cambia o cancela el cobro de tu plan de Rentia, solo cuando lo elegís o te das de baja, para cobrarte en tu factura de Shopify.</li>
          <li><b>ARCA:</b> emite facturas y notas de crédito a nombre de tu tienda, <b>solo si activás la facturación</b>.</li>
          <li><b>Tiendanube:</b> manda por mail la factura a tus compradores, <b>solo si activás la facturación</b>.</li>
          <li><b>Mercado Libre:</b> sube el PDF de la factura a la venta, <b>solo si activás la facturación</b>.</li>
        </ul>
        <p>Sobre los permisos que pedimos:</p>
        <ul>
          <li><b>Google Ads:</b> Google solo ofrece un permiso general (<code>adwords</code>) que también permitiría hacer cambios. Rentia lo usa únicamente para leer tus cuentas y las métricas de tus campañas.</li>
          <li><b>Meta:</b> pedimos <code>ads_read</code> y <code>business_management</code>. El segundo lo usamos solo para listar las cuentas publicitarias a las que tenés acceso, no para cambiar nada.</li>
        </ul>
      </> },
      { id: 'renti', title: 'Renti con IA', body: <>
        <p>Renti es el asistente de Rentia. Responde preguntas sobre tus números y, en la prueba y en los planes pagos, arma cada día los avisos de «Renti te avisa», que ves en el panel. Funciona con los modelos Claude de Anthropic, PBC (Estados Unidos).</p>
        <p><b>Renti está en lanzamiento gradual.</b> Mientras no esté activo en tu cuenta, no mandamos ningún dato tuyo a Anthropic.</p>
        <p><b>Cuándo mandamos datos a Anthropic:</b></p>
        <ul>
          <li>Cuando le hacés una pregunta a Renti.</li>
          <li>Una vez por día, para armar «Renti te avisa»: la primera vez que alguien con permiso abre el panel ese día, aunque no use el chat.</li>
        </ul>
        <p><b>Qué le mandamos:</b></p>
        <ul>
          <li>Un resumen en texto de tu tienda: nombre, rubro y condición fiscal; facturación, costos, envíos, comisiones, impuestos, publicidad, gastos fijos, ganancia y margen del mes en curso, del mes anterior y de las últimas dos semanas; ventas por canal; hasta 15 campañas de Meta, Google Ads, TikTok y Mercado Libre, con su nombre, estado, gasto, ventas atribuidas, retorno y ganancia estimada; alrededor de 20 productos con su nombre, unidades, facturación, ganancia, margen y stock; punto de equilibrio, proyección y desde qué fecha deja ver tu plan.</li>
          <li>Tu pregunta (hasta {MAX_QUESTION_CHARS} caracteres), los últimos mensajes de ese chat (los tomamos de tu chat guardado) y el idioma.</li>
        </ul>
        <p><b>Qué no le mandamos:</b> en el resumen no incluimos nombres, emails, teléfonos, documentos ni direcciones de tus compradores. Ojo: lo que escribís en tus preguntas se manda tal cual, así que no escribas datos personales de tus clientes.</p>
        <p><b>Qué hace Anthropic con esos datos:</b></p>
        <ul>
          <li>Los procesa para generar la respuesta. Si un modelo no puede responder, su servicio puede pasar la consulta a otro modelo de Claude, con los mismos datos.</li>
          <li>Según sus condiciones comerciales vigentes, no usa los datos que recibe por su API para entrenar sus modelos.</li>
          <li>Puede conservarlos por un tiempo limitado según sus propias políticas, por ejemplo para controles de seguridad y prevención de abusos.</li>
        </ul>
        <p><b>Qué guarda Rentia:</b></p>
        <ul>
          <li><b>Tus chats con Renti</b> (tus preguntas y sus respuestas), para que puedas retomarlos. Cada chat es de la persona que lo escribió y es privado: solo lo ve esa persona, no el resto del equipo ni el propietario de la tienda. Solo se guardan las preguntas que Renti llegó a responder.</li>
          <li>Podés borrar cada chat desde la lista de chats: se borra en el momento y no se puede recuperar. Si dejás de ver a Renti (porque lo apagaron en la tienda o porque cambió tu permiso), escribinos a {mail} y borramos tus chats. Los chats que no usás durante 90 días se borran solos, y todos se borran si se cierra la cuenta. Guardamos hasta 100 chats por persona: si pasás ese número, se borran los que llevan más tiempo sin usarse.</li>
          <li>El resumen de los números de tu tienda no se guarda: queda solo unos minutos en la memoria del servidor para responder más rápido.</li>
          <li>Guardamos la cantidad de preguntas, el consumo y el costo por día, sin el texto, durante 13 meses.</li>
          <li>Guardamos el texto de los avisos de «Renti te avisa» para mostrártelos en el panel el día en que se arman. Los borramos a los 30 días.</li>
        </ul>
        <p><b>Quién puede usarlo:</b> solo las personas del equipo con permiso para ver ventas, finanzas, productos y publicidad. Cada plan tiene un cupo de preguntas por día, que figura en los <Link href="/terminos">Términos</Link>. Renti puede quedar pausado un tiempo, por ejemplo si se alcanza el límite de uso del servicio.</p>
        <p><b>Importante:</b> las respuestas de Renti las genera una IA. Pueden tener errores y son orientativas: no reemplazan el consejo de tu contador, abogado o asesor. Renti no toma decisiones por vos ni hace cambios en tu tienda.</p>
        <p><b>Si no querés que tus datos vayan a Anthropic:</b> Renti viene prendido. El propietario o un administrador de la tienda lo puede apagar desde <b>Configuración → Renti con IA</b>, con la opción «Usar Renti en esta tienda». También podés escribirnos a {mail} y lo apagamos nosotros. El cambio rige en el momento para todo el equipo:</p>
        <ul>
          <li>no mandamos nada más de tu tienda a Anthropic: el chat se oculta y «Renti te avisa» deja de armarse;</li>
          <li>borramos los avisos de «Renti te avisa» que teníamos guardados y el resumen de tu tienda que estaba en la memoria del servidor;</li>
          <li>los chats guardados dejan de mostrarse, pero no se borran en ese momento: se borran solos a los 90 días sin usarse. Si querés que los borremos antes, escribinos;</li>
          <li>guardamos cuándo se hizo el cambio y quién lo hizo (su email o su usuario), como prueba de tu elección;</li>
          <li>conservamos el conteo de preguntas y costos ya registrado, que no incluye texto.</li>
        </ul>
        <p>Lo podés volver a prender de la misma forma. El resto de Rentia funciona igual.</p>
      </> },
      { id: 'facturacion', title: 'Facturación electrónica con ARCA', body: <>
        <p>Si la activás, Rentia emite Factura B o C (y sus notas de crédito) <b>a nombre de tu tienda</b>. Para eso, en ARCA le delegás a la CUIT de Rentia el servicio web de facturación electrónica y creás un punto de venta exclusivo para Rentia. Esa delegación técnicamente le permite a Rentia emitir y consultar comprobantes de tus puntos de venta por web service, pero Rentia solo usa el punto de venta que creaste para Rentia. Rentia se conecta con su propio certificado digital y en cada pedido indica tu CUIT. Podés quitar la delegación en ARCA cuando quieras.</p>
        <p><b>Datos de tu tienda que usamos:</b></p>
        <ul>
          <li>CUIT, razón social, domicilio y condición frente al IVA, que traemos del padrón de ARCA y actualizamos cada 30 días.</li>
          <li>Punto de venta, ingresos brutos, inicio de actividades, categoría de monotributo y alícuota de IVA por producto.</li>
          <li>Los canales que elegís facturar.</li>
        </ul>
        <p><b>Qué mandamos a ARCA:</b> los datos de cada comprobante (tipo, punto de venta, fecha, importes e IVA). ARCA nos devuelve el CAE.</p>
        <p><b>Qué guardamos:</b> cada comprobante emitido, con sus importes, IVA, renglones con el nombre de los productos, número, CAE, datos del emisor y si el mail se envió.</p>
        <p><b>Datos de tus compradores:</b></p>
        <ul>
          <li>Las facturas salen a consumidor final, sin nombre, DNI ni CUIT del comprador.</li>
          <li>En las ventas de Tiendanube consultamos en el momento el email del comprador y, si los cargó, su DNI o CUIT y su razón social. No los guardamos en nuestra base. Los usamos solo para mandarle la factura y, si tu tienda emite Factura B, para frenar la venta y que la revises cuando el comprador parece ser una empresa. En Mercado Libre y Shopify ese control no está disponible.</li>
          <li>La factura la mandamos por mail a través de nuestro proveedor de envíos (Resend), desde una dirección de Rentia (facturas@rentiaapp.com) y con el nombre de tu tienda como remitente. Resend conserva un registro del envío (destinatario y contenido) por un tiempo limitado, según su propia política. Si el comprador responde ese mail, la respuesta nos llega a nosotros, no a tu tienda.</li>
          <li>Es el único caso en que Rentia escribe a tus compradores, y solo pasa si activás la facturación.</li>
          <li>En Mercado Libre, el PDF se sube a la venta. En Shopify no tenemos el contacto del comprador, así que no mandamos el mail.</li>
        </ul>
        <p><b>Quién responde por las facturas:</b> el emisor es tu tienda. Rentia es una herramienta que arma y envía los comprobantes según tu configuración, y no reemplaza a tu contador. El registro oficial de tus comprobantes está en ARCA. Te recomendamos descargar tus facturas desde el panel y conservarlas por el plazo que exige la ley, sobre todo antes de cerrar tu cuenta en Rentia.</p>
      </> },
      { id: 'compradores', title: 'Los datos de tus compradores', body: <>
        <ul>
          <li>Respecto de los datos de las personas que te compran, <b>tu tienda es la responsable</b> y <b>Rentia actúa como encargado del tratamiento</b> (art. 25 de la Ley 25.326). Usamos esos datos solo para darte el servicio, siguiendo tus instrucciones, y no para fines propios.</li>
          <li>Al aceptar los Términos nos autorizás a usar como subencargados a los proveedores que figuran en «Con quién compartimos datos», solo para prestarte el servicio.</li>
          <li>Cuando termina el servicio (porque cerrás tu cuenta o porque la plataforma nos pide borrar los datos de la tienda), destruimos los datos de tus compradores.</li>
          <li>Si un comprador le pide a Tiendanube o a Shopify ver sus datos, te avisamos por mail con un resumen de lo que Rentia tiene de esa persona y, si nos lo pedís, te mandamos el detalle completo para que se lo entregues.</li>
          <li>Si la plataforma nos pide borrar los datos de un comprador, borramos su código seudónimo, la ciudad de envío de sus órdenes y el contacto de sus carritos abandonados. De los avisos de las plataformas no guardamos datos del comprador, así que ahí no queda nada suyo.</li>
          <li>Como responsable, te toca informar a tus compradores, en tu propia política de privacidad, que usás herramientas como Rentia.</li>
        </ul>
      </> },
      { id: 'google', title: 'Datos que vienen de Google (uso limitado)', body: <>
        <p>El uso y la transferencia a cualquier otra aplicación de la información que Rentia recibe de las API de Google se ajustan a la <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Política de Datos del Usuario de los Servicios de API de Google</a>, incluidos los requisitos de Uso Limitado.</p>
        <p>En concreto, con los datos de Google Ads:</p>
        <ul>
          <li>Los usamos solo para mostrarte el rendimiento de tus campañas dentro de Rentia y calcular tu ganancia.</li>
          <li>Solo los transferimos a terceros cuando hace falta para darte una función que vos usás. Por ejemplo, el nombre, el gasto y los resultados de tus campañas pueden ir dentro del resumen que mandamos a Anthropic cuando usás Renti. También pasan por nuestros proveedores de infraestructura. Además, se pueden transferir si lo exige la ley o como parte de una fusión o venta de la empresa, con el aviso correspondiente.</li>
          <li><b>No</b> los usamos ni los transferimos para publicidad, incluidos anuncios personalizados o basados en intereses.</li>
          <li><b>No</b> los vendemos.</li>
          <li><b>No</b> los usamos para desarrollar, mejorar ni entrenar modelos generales de inteligencia artificial o aprendizaje automático, ni permitimos que otros lo hagan.</li>
          <li>Ninguna persona de Rentia los lee, salvo que nos des tu permiso expreso, que haga falta por seguridad o para investigar un abuso, que lo exija la ley, o que se usen de forma agregada y anónima para el funcionamiento interno.</li>
        </ul>
        <p>Aplicamos este mismo criterio a los datos que traemos de Meta, TikTok, Mercado Libre, Shopify y Tiendanube.</p>
        <p>Cuando desconectás Google Ads en Rentia, revocamos el permiso en Google. También podés quitarlo vos desde <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">la configuración de tu cuenta de Google</a>.</p>
      </> },
      { id: 'desconectar', title: 'Desconectar una plataforma y borrar sus datos', body: <>
        <p><b>Desde Rentia:</b> Shopify, Mercado Libre, Mercado Pago, Meta, Google Ads y TikTok Ads se desconectan desde la sección de integraciones del panel. Al desconectar borramos al instante la credencial de acceso guardada y dejamos de traer datos. Tiendanube se desconecta desinstalando la app desde el administrador de tu tienda. Lo que ya importamos queda en tu cuenta para que no pierdas tu historial, hasta que pidas borrarlo o cierres la cuenta.</p>
        <p><b>Para pedir el borrado de los datos de una plataforma:</b> escribinos a {mail} desde el email de tu cuenta con el asunto «Borrar mis datos de» y el nombre de la plataforma (por ejemplo, «Borrar mis datos de Meta»). Los borramos dentro de los 5 días hábiles desde que recibimos tu pedido (art. 16 de la Ley 25.326) y te confirmamos por mail. Si además querés cortar el acceso, desconectá la plataforma en Rentia o quitá la app desde la plataforma.</p>
        <p><b>Desde cada plataforma también podés quitar el acceso:</b></p>
        <ul>
          <li><b>Meta (Facebook e Instagram):</b> Configuración de Facebook → Integraciones comerciales → Rentia → Eliminar.</li>
          <li><b>Google:</b> desde la configuración de permisos de tu cuenta de Google.</li>
          <li><b>TikTok Ads:</b> desde la sección de aplicaciones autorizadas de TikTok for Business.</li>
          <li><b>Mercado Libre:</b> Mi cuenta → Seguridad → Aplicaciones conectadas.</li>
          <li><b>Tiendanube y Shopify:</b> desinstalando la app de Rentia desde el administrador de tu tienda.</li>
        </ul>
        <p><b>Qué pasa cuando desinstalás la app de Shopify o de Tiendanube:</b></p>
        <ul>
          <li>Marcamos la conexión como desconectada y, en Shopify, se corta el cobro de tu plan.</li>
          <li>La credencial queda guardada cifrada hasta que la plataforma nos manda el pedido de borrado de la tienda (en Shopify llega unas 48 horas después de desinstalar). En ese momento borramos la conexión, la credencial, los datos de compradores y los avisos guardados de esa tienda.</li>
          <li>Las cifras de ventas quedan en tu cuenta de Rentia hasta que pidas borrarlas o cierres la cuenta. Si volviste a instalar la app antes de que llegue ese pedido, no borramos nada.</li>
        </ul>
      </> },
      { id: 'quien', title: 'Con quién compartimos datos', body: <>
        <p>Para funcionar, Rentia usa estos proveedores. Cada uno recibe solo lo necesario para su tarea:</p>
        <ul>
          <li><b>Vercel Inc.</b> (alojamiento) · Todos los datos que pasan por la app, y los registros técnicos y de errores · Empresa de Estados Unidos, con servidores en San Pablo, Brasil.</li>
          <li><b>Neon</b> (base de datos) · La base de datos de Rentia.</li>
          <li><b>Clerk Inc.</b> (inicio de sesión y equipos) · Nombre, email, foto, sesiones, invitaciones y roles del equipo · Estados Unidos.</li>
          <li><b>Resend Inc.</b> (envío de mails) · Email del destinatario y contenido del mail, incluidas las facturas y el email del comprador cuando las mandamos · Estados Unidos.</li>
          <li><b>Anthropic, PBC</b> (Renti con IA) · El resumen de tu tienda, tus preguntas a Renti y los últimos mensajes de cada chat · Estados Unidos.</li>
          <li><b>Mercado Pago</b> (cobro de la suscripción) · Email de quien paga y monto · Argentina.</li>
          <li><b>Shopify Inc.</b> (cobro de la suscripción a quienes pagan por Shopify) · Estado de la suscripción y monto · Canadá y Estados Unidos.</li>
          <li><b>ARCA</b> (organismo público) · CUIT y datos de los comprobantes, para consultar el padrón y emitir facturas si lo activás · Argentina.</li>
        </ul>
        <p><b>Plataformas que vos conectás:</b> Tiendanube, Shopify, Mercado Libre, Mercado Pago, Meta, Google Ads y TikTok Ads. De ellas traemos datos. A Mercado Libre, además, le subimos las facturas si activás la facturación. Cada una tiene su propia política de privacidad.</p>
        <p><b>Cotizaciones:</b> consultamos las cotizaciones del dólar en servicios públicos (dolarapi.com y argentinadatos.com). No les mandamos ningún dato tuyo ni de tu tienda.</p>
        <p><b>Otros casos:</b></p>
        <ul>
          <li>Podemos dar datos a una autoridad si la ley nos obliga, y solo lo que corresponda.</li>
          <li>Si Rentia se vende o se fusiona con otra empresa, te avisamos por mail al menos 30 días antes de transferir tus datos, y podés pedir que los borremos antes de la transferencia. La nueva empresa tiene que mantener las mismas protecciones.</li>
        </ul>
      </> },
      { id: 'transferencias', title: 'Datos fuera de Argentina', body: <>
        <p>Algunos proveedores procesan datos en <b>Estados Unidos, Brasil y Canadá</b>. La Ley 25.326 (art. 12) pide un nivel de protección adecuado para estas transferencias. Por eso:</p>
        <ul>
          <li>Elegimos proveedores reconocidos que ofrecen a sus clientes acuerdos de tratamiento de datos, con obligaciones de confidencialidad y seguridad.</li>
          <li>Les damos solo los datos necesarios para su tarea.</li>
          <li>Te pedimos tu consentimiento: al crear tu cuenta aceptás esta política, incluido el tratamiento de datos por proveedores fuera de Argentina. Cuando Renti está activo en tu cuenta, eso incluye el envío del resumen de tu tienda a Anthropic.</li>
        </ul>
        <p>Si querés más información sobre estas garantías, pedila a {mail}.</p>
      </> },
      { id: 'seguridad', title: 'Cómo cuidamos tus datos', body: <>
        <ul>
          <li><b>Cifrado:</b> todo viaja por conexiones seguras (HTTPS). Las credenciales de acceso a tus plataformas y los contactos de los carritos abandonados se guardan cifrados (AES-256-GCM).</li>
          <li><b>Sesiones:</b> nuestra cookie propia de sesión no se puede leer desde el navegador, y en la base guardamos solo un código derivado de ella (hash). El inicio de sesión lo maneja Clerk con sus propias cookies.</li>
          <li><b>Avisos verificados:</b> comprobamos la firma de los avisos que nos mandan Shopify y Tiendanube.</li>
          <li><b>Permisos:</b> cada persona del equipo ve y hace solo lo que le permiten sus permisos por área, y eso se controla en el servidor, no solo en la pantalla.</li>
          <li><b>Acciones sensibles:</b> para dar de baja el plan te pedimos que confirmes tu identidad de nuevo.</li>
          <li><b>Límites de uso:</b> limitamos la cantidad de pedidos para evitar abusos.</li>
        </ul>
        <p>Ningún sistema es 100 % seguro. Si ocurre un incidente que afecte tus datos, te vamos a avisar sin demoras y te vamos a contar qué pasó y qué estamos haciendo.</p>
      </> },
      { id: 'tiempo', title: 'Cuánto tiempo guardamos los datos', body: <>
        <ul>
          <li><b>Cuenta, perfil, equipo y permisos, datos de la tienda, historial de cobros y registro de mails enviados:</b> mientras tengas cuenta. Si das de baja el plan, pasás al plan Gratis y tus datos se conservan.</li>
          <li><b>Credenciales de acceso a cada plataforma:</b> si desconectás desde Rentia, se borran al instante. Si desinstalás la app desde Tiendanube o Shopify, se borran cuando la plataforma nos pide borrar los datos de la tienda.</li>
          <li><b>Datos importados de una plataforma desconectada:</b> hasta que pidas borrarlos o cierres la cuenta.</li>
          <li><b>Contacto de carritos abandonados:</b> 90 días desde que se creó el carrito, esté o no conectada la tienda. El resumen del carrito (monto, productos y fecha) queda mientras tengas cuenta.</li>
          <li><b>Avisos de Tiendanube, Shopify y Mercado Libre:</b> 30 días desde que llegan, en cualquier estado.</li>
          <li><b>Registros de errores:</b> 90 días desde la última vez que ocurrió el error.</li>
          <li><b>Avisos de «Renti te avisa»:</b> 30 días. Si apagás Renti, se borran en el momento.</li>
          <li><b>Uso de Renti</b> (cantidad de preguntas, consumo y costo por día, sin el texto): 13 meses.</li>
          <li><b>Chats con Renti:</b> 90 días desde la última vez que se usó cada chat (también con Renti apagado). Cada persona puede borrar los suyos antes, uno por uno (o pedirnos que los borremos si ya no ve a Renti), y se borran al cerrar la cuenta. El resumen de los números de tu tienda no se guarda.</li>
          <li><b>Facturas emitidas:</b> mientras tengas cuenta. El registro oficial queda en ARCA.</li>
          <li><b>Sesiones, autorizaciones de conexión sin terminar, instalaciones pendientes y límites de uso:</b> hasta que vencen (las sesiones duran como máximo 30 días). Después se borran solos.</li>
          <li><b>Pedidos de arrepentimiento y de privacidad:</b> 3 años desde que los recibimos, el plazo para responder posibles reclamos (art. 50 de la Ley 24.240). Después se borran solos.</li>
          <li><b>Aceptaciones de los Términos y registro de devoluciones:</b> los conservamos como prueba, también después de que cierres la cuenta, sin el vínculo con tu cuenta.</li>
        </ul>
        <p>Los borrados por plazo los hace un proceso automático que corre todos los días.</p>
        <p><b>Cerrar la cuenta:</b> dar de baja el plan no borra tus datos. Si querés cerrar la cuenta y que borremos todo, escribinos a {mail} desde el email de tu cuenta. Lo borramos dentro de los 5 días hábiles desde que recibimos tu pedido (art. 16 de la Ley 25.326) y te confirmamos por mail. Eso incluye los registros técnicos, de uso y de errores, y los datos que tienen nuestros proveedores de inicio de sesión y de mails, en la medida en que nos lo permitan. Las copias de seguridad de nuestros proveedores se borran solas cuando vence su plazo de conservación. Solo guardamos aparte, por el plazo que exige la normativa fiscal, los comprobantes de lo que nos pagaste. Antes de cerrar, descargá tus facturas.</p>
      </> },
      { id: 'cookies', title: 'Cookies y almacenamiento en tu navegador', body: <>
        <p>Usamos <b>solo cookies necesarias</b> para que Rentia funcione. No usamos cookies de publicidad ni de analítica, no grabamos lo que hacés en la pantalla y no compartimos datos de navegación con redes sociales. Las fuentes del sitio se sirven desde nuestros propios servidores.</p>
        <ul>
          <li><b><code>rentia_session</code></b> · Mantener tu sesión iniciada · 30 días.</li>
          <li><b>Cookies de Clerk</b> (por ejemplo <code>__session</code>, <code>__client</code> y <code>__client_uat</code>) · Inicio de sesión seguro · <code>__session</code> dura un minuto y se renueva sola; las demás duran lo que dura tu sesión en Clerk.</li>
          <li><b><code>__Host-rentia_tn_install</code></b> · Completar la instalación desde Tiendanube · 1 hora.</li>
          <li><b><code>__Host-rentia_sh_state</code></b> · Completar la conexión con Shopify · 10 minutos.</li>
          <li><b><code>__Host-rentia_sh_signin</code></b> · Entrar a Rentia desde Shopify · 5 minutos.</li>
          <li><b><code>__Host-rentia_meli_oauth</code></b> · Completar la conexión con Mercado Libre · 10 minutos.</li>
          <li><b><code>__Host-rentia_oauth_tiendanube</code>, <code>__Host-rentia_oauth_meta</code>, <code>__Host-rentia_oauth_google_ads</code>, <code>__Host-rentia_oauth_tiktok</code></b> · Asegurar que la conexión la termine la misma persona que la empezó · 10 minutos.</li>
        </ul>
        <p>Además, tu navegador guarda algunas preferencias que no se mandan a nuestros servidores: menú lateral abierto o cerrado, moneda e idioma, cotizaciones, el saldo de caja que escribas, los escenarios del simulador y si ya viste algunas presentaciones. Podés borrarlas desde la configuración de tu navegador.</p>
      </> },
      { id: 'derechos', title: 'Tus derechos', body: <>
        <p>Como titular de tus datos, podés:</p>
        <ul>
          <li><b>Acceder:</b> saber qué datos tuyos tenemos. Te respondemos dentro de los 10 días corridos.</li>
          <li><b>Rectificar y actualizar:</b> corregir datos inexactos o completar los desactualizados. Muchos los podés cambiar vos desde el panel.</li>
          <li><b>Suprimir:</b> pedir que los borremos, salvo los que la ley nos obligue a conservar. Para corregir o borrar te respondemos dentro de los 5 días hábiles. Tus chats con Renti los podés borrar vos mismo, uno por uno, desde la lista de chats; si ya no ves a Renti, escribinos y los borramos.</li>
          <li><b>Retirar tu consentimiento:</b> por ejemplo, apagando Renti desde Configuración (si sos propietario o administrador) o pidiéndonos que lo apaguemos, o desconectando una plataforma.</li>
        </ul>
        <p>Escribinos a {mail} desde el email de tu cuenta. Si nos escribís desde otro, podemos pedirte que confirmes tu identidad. Es gratis.</p>
        <p>Si sos comprador de una tienda que usa Rentia, te conviene escribirle primero a esa tienda, que es la responsable de tus datos. También podés escribirnos a nosotros y le pasamos tu pedido.</p>
        <p>El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley Nº 25.326.</p>
        <p>La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley Nº 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.</p>
      </> },
      { id: 'menores', title: 'Menores de edad', body: <p>Rentia es una herramienta para negocios y solo pueden usarla personas mayores de 18 años. No buscamos datos de menores. Si creés que un menor nos dio sus datos, escribinos y los borramos.</p> },
      { id: 'arrepentimiento', title: 'Arrepentimiento y baja', body: <>
        <ul>
          <li><b>Botón de arrepentimiento:</b> si contrataste un plan pago hace 10 días corridos o menos, podés revocar esa contratación desde el <Link href="/arrepentimiento">botón de arrepentimiento</Link>, sin dar explicaciones (Ley 24.240 de Defensa del Consumidor). Para registrar tu pedido guardamos tu nombre, email, tienda, el motivo si lo escribís y un código derivado (hash) de tu IP para evitar abusos. Te confirmamos por mail.</li>
          <li><b>Baja:</b> podés dar de baja tu plan cuando quieras desde la <Link href="/baja">página de baja</Link>. Si pagás por Shopify, también podés hacerlo desinstalando la app. Si tenés el plan anual, te devolvemos lo que pagaste menos los meses usados a precio mensual, como explican los <Link href="/terminos">Términos</Link>. Dar de baja el plan no borra tus datos: para eso, mirá «Cuánto tiempo guardamos los datos».</li>
        </ul>
      </> },
      { id: 'cambios', title: 'Cambios en esta política', body: <p>Si cambiamos esta política, actualizamos la fecha de arriba. Si el cambio es importante (por ejemplo, un nuevo proveedor que recibe datos o un uso nuevo de tus datos), te avisamos por mail y en el panel con al menos 30 días de anticipación. Desde que entra en vigencia, para seguir usando Rentia te pedimos que aceptes la versión nueva.</p> },
      { id: 'mas', title: 'Contacto y más información', body: <><p>{holder}. Email: {mail}.</p><p>Las condiciones de uso, el cobro y la baja están en los <Link href="/terminos">Términos y condiciones</Link>.</p></> },
    ]}/>;
}
