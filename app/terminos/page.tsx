import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage from '../../components/site/legal-page';
import { LEGAL, TERMS_UPDATED } from '../../lib/legal';
import { TERMS_VERSION } from '../../lib/terms';
import { RENTIA_PLANS, SHOPIFY_PLAN_IDS, TRIAL_DAYS, TRIAL_TEAM_SIZE } from '../../lib/plans';
import { AREA_IDS, AREA_LABELS } from '../../lib/team-permissions';
import { DAILY_QUESTIONS, MAX_QUESTION_CHARS } from '../../lib/assistant-limits';
import '../landing-v2.css';
import { siteOrigin } from '../../lib/site-origin';

export const metadata: Metadata = { title: 'Términos y condiciones — Rentia', description: 'Condiciones de uso de Rentia: qué hace en tus plataformas, prueba gratuita, planes, cobro, baja, Renti con IA y facturación con ARCA.', alternates: { canonical: `${siteOrigin()}/terminos` } };

const operator = LEGAL.company ? `${LEGAL.company}${LEGAL.taxId ? `, CUIT ${LEGAL.taxId}` : ''}${LEGAL.address ? `, con domicilio legal en ${LEGAL.address}` : ''}` : 'el titular de Rentia';
const areas = AREA_IDS.map(id => AREA_LABELS[id].label).join(', ');
const number = (value: number) => value.toLocaleString('es-AR');
const planLine = (plan: (typeof RENTIA_PLANS)[number]) => {
  const price = plan.monthlyPrice === null ? 'precio a medida' : plan.monthlyPrice === 0 ? 'sin cargo' : `USD ${plan.monthlyPrice} por mes`;
  const orders = plan.orders === null ? 'más de 10.000 órdenes por mes' : `hasta ${number(plan.orders)} órdenes por mes`;
  const users = plan.users === null ? 'usuarios a medida' : plan.users === 1 ? '1 usuario' : `${plan.users} usuarios`;
  return `${price}, ${orders}, ${users}, historial visible: ${plan.history.toLowerCase()}, soporte ${plan.support.toLowerCase()}.`;
};
const shopifyPlans = RENTIA_PLANS.filter(plan => SHOPIFY_PLAN_IDS.includes(plan.id)).map(plan => plan.name);
const otherPlans = RENTIA_PLANS.filter(plan => !SHOPIFY_PLAN_IDS.includes(plan.id)).map(plan => plan.name);
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : items.join('');
const quotas = `Gratis ${DAILY_QUESTIONS.free}, Starter ${DAILY_QUESTIONS.starter}, Growth ${DAILY_QUESTIONS.growth}, prueba gratuita ${DAILY_QUESTIONS.trial}, Pro ${DAILY_QUESTIONS.pro}, Scale ${DAILY_QUESTIONS.scale} y Enterprise ${DAILY_QUESTIONS.enterprise}`;

export default function TermsPage() {
  const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
  return <LegalPage eyebrow="Términos y condiciones" title="Las reglas, claras desde el principio." updated={TERMS_UPDATED}
    intro="Estos términos explican qué hace Rentia, cómo se cobra, cómo te das de baja y qué te toca a vos y qué nos toca a nosotros. Los escribimos en simple a propósito: si algo no se entiende, escribinos."
    highlight={<div className="legalCallout"><b>En resumen</b><ul>
      <li>Rentia lee los datos de tu tienda y de tu publicidad para mostrarte tu ganancia real. No toca tus productos, precios, stock, pedidos ni campañas.</li>
      <li>Afuera, Rentia solo: registra los avisos técnicos que las plataformas necesitan para mandarnos tus ventas al instante (se activan solos al conectar); crea el cobro de tu plan en Shopify si pagás por ahí; y, solo si activás la facturación, emite facturas en ARCA a nombre de tu tienda, las manda por mail a tus compradores de Tiendanube y las sube a Mercado Libre.</li>
      <li>Tenés {TRIAL_DAYS} días de prueba gratis, sin tarjeta. Después seguís en el plan Gratis o elegís un plan pago.</li>
      <li>El plan pago se cobra por adelantado y se renueva solo. Te das de baja cuando quieras desde Plan y facturación, sin penalidades. Si tenés el plan anual, te devolvemos lo que pagaste menos los meses usados a precio mensual.</li>
      <li>Renti, el asistente con IA, te ayuda a leer tus números, pero se puede equivocar y no es asesoramiento contable, impositivo, legal ni financiero. Tus chats con Renti se guardan, son privados y se borran solos a los 90 días sin usarse. Lo podés apagar desde Configuración.</li>
      <li>Tus datos son tuyos. Cómo los cuidamos está en la <Link href="/privacidad">Política de privacidad</Link>.</li>
    </ul><Link className="button small" href="/baja">Cómo darte de baja</Link></div>}
    sections={[
      { id: 'quienes', title: 'Quiénes somos', body: <>
        <p>Rentia es un servicio que presta {operator}, República Argentina (en adelante, «Rentia» o «nosotros»).</p>
        <p>Contacto para todo, incluidos reclamos y pedidos sobre tus datos: {mail}.</p>
        <p>Cuando decimos «vos» o «la tienda», hablamos de la persona o el comercio que crea una cuenta en Rentia, y de quienes usan Rentia en su nombre.</p>
      </> },
      { id: 'aceptacion', title: 'Aceptación de estos términos', body: <>
        <p>Para usar Rentia, cada persona tiene que aceptar estos términos y la <Link href="/privacidad">Política de privacidad</Link>. Te pedimos que los aceptes tildando una casilla:</p>
        <ul>
          <li>cuando creás tu cuenta y tu tienda en www.rentiaapp.com;</li>
          <li>en el panel, si todavía no los aceptaste: por ejemplo, si instalaste Rentia desde la tienda de apps de Tiendanube o de Shopify, o si te sumaste al equipo de una tienda por invitación. Hasta que los aceptes, no podés usar el panel. Si la cuenta de tu tienda es anterior a esta versión, te avisamos en el panel y podés aceptarla hasta el día en que empieza a regir (mirá «Cambios en estos términos»);</li>
          <li>cuando elegís un plan o empezás un pago con Mercado Pago o Shopify.</li>
        </ul>
        <p>Cada vez que alguien acepta, guardamos la versión aceptada, la fecha y la hora, quién aceptó (su usuario), la tienda, dónde aceptó (registro, panel, elección de plan o pago), un código derivado (hash) de su IP, nunca la IP, y los datos de su navegador. Esos registros no se cambian ni se pisan: son la prueba de cada aceptación.</p>
        <p>Si no estás de acuerdo con estos términos, no uses Rentia. Los tenés siempre disponibles en www.rentiaapp.com/terminos.</p>
      </> },
      { id: 'servicio', title: 'Qué es Rentia', body: <>
        <p>Rentia es un servicio en línea de gestión para tiendas online. Junta en un solo panel:</p>
        <ul>
          <li>tus ventas de Tiendanube, Shopify y Mercado Libre;</li>
          <li>las ventas que cargás a mano (por ejemplo WhatsApp, Instagram, local, mayorista o ferias, o desde un Excel o CSV);</li>
          <li>tu inversión en publicidad de Meta, Google Ads, TikTok Ads y Mercado Libre Product Ads;</li>
          <li>los costos, gastos fijos, importaciones y cuentas de caja que cargás vos.</li>
        </ul>
        <p>Con todo eso calcula tu ganancia, tus márgenes, tu punto de equilibrio y otras métricas, y te muestra avisos y resúmenes. También tiene funciones opcionales: el asistente con IA Renti y la facturación electrónica con ARCA, que se explican más abajo.</p>
        <p>Para mostrar montos en otra moneda usamos cotizaciones públicas del dólar. Al consultarlas no mandamos ningún dato tuyo.</p>
        <p><b>Rentia es una herramienta de gestión.</b> No reemplaza tu contabilidad, tus libros ni el asesoramiento de un contador o de otro profesional.</p>
      </> },
      { id: 'plataformas', title: 'Qué hace Rentia en tus plataformas', body: <>
        <p>Rentia se conecta a tus plataformas para <b>leer</b> datos. <b>No cambia tus productos, precios, stock, pedidos, envíos ni campañas, ni crea, pausa o modifica anuncios.</b></p>
        <p>Para ser transparentes, estas son las únicas acciones que Rentia hace en otras plataformas:</p>
        <ul>
          <li><b>Registra avisos automáticos (webhooks) en Tiendanube y Shopify</b>, para que esas plataformas nos avisen cuando hay una venta, un producto nuevo o una desinstalación. Se activan solos al conectar y no cambian nada de tu tienda.</li>
          <li><b>Crea, cambia o cancela el cobro de tu plan en Shopify</b>, solo si pagás por Shopify y cuando elegís un plan o te das de baja.</li>
          <li><b>Facturación electrónica, solo si la activás:</b> emite comprobantes en ARCA a nombre de tu tienda, sube el PDF de la factura a la venta en Mercado Libre y manda el PDF por email a tus compradores de Tiendanube (mirá «Facturación electrónica con ARCA»).</li>
        </ul>
        <p>Algunas plataformas no tienen un permiso de «solo lectura» y piden uno más amplio:</p>
        <ul>
          <li><b>Google Ads</b> solo ofrece un permiso general de acceso a la cuenta publicitaria. Rentia lo usa únicamente para leer tus cuentas y los resultados de tus campañas. Nunca hace cambios.</li>
          <li><b>Meta</b> pide el permiso de administración del negocio (<code>business_management</code>) para poder listar tus cuentas publicitarias. Rentia lo usa solo para eso.</li>
        </ul>
      </> },
      { id: 'cuenta', title: 'Tu cuenta', body: <ul>
        <li>Rentia es un servicio para negocios. Para usarlo tenés que ser <b>mayor de 18 años</b> y actuar por vos o en nombre de un comercio que te autorizó.</li>
        <li>Creás tu cuenta con tu email o con Google (o con tu cuenta de Shopify, si entrás desde ahí). Los datos que cargues tienen que ser verdaderos y estar actualizados.</li>
        <li>En la configuración inicial te pedimos algunos datos <b>opcionales</b>: CUIT, celular y perfil del negocio (rubro, órdenes por mes, condición fiscal y objetivo). Si cargás tu CUIT, lo consultamos en el padrón de ARCA para completar tu nombre y tu condición fiscal.</li>
        <li>Si entrás desde Shopify, Rentia crea tu cuenta sola con el email y el nombre del dueño de la tienda que nos pasa Shopify.</li>
        <li><b>Cuidá tu acceso.</b> No compartas tu contraseña ni tus códigos. Sos responsable de lo que se haga desde tu cuenta. Si ves un uso que no autorizaste, avisanos enseguida a {mail}.</li>
        <li>Nunca te vamos a pedir la contraseña de Tiendanube, Shopify, Mercado Libre, Meta, Google, TikTok, Mercado Pago ni ARCA. Las conexiones se hacen con el sistema de autorización de cada plataforma.</li>
      </ul> },
      { id: 'equipo', title: 'Tu equipo y sus permisos', body: <ul>
        <li>Cada tienda tiene un <b>propietario</b>, que puede invitar a otras personas dentro del cupo de usuarios de su plan. Las invitaciones pendientes ocupan un lugar hasta que se aceptan, vencen o se cancelan.</li>
        <li>A cada persona se le pueden dar permisos por área: {areas}. En cada área puede no tener acceso, solo ver o editar. Los permisos se controlan en nuestros servidores, no solo en la pantalla.</li>
        <li>Mientras una invitación está pendiente, guardamos los permisos asociados al email de la persona invitada.</li>
        <li>El contacto de los carritos abandonados (nombre, email, teléfono) solo lo ven el propietario y quienes tengan permiso para editar Ventas y clientes.</li>
        <li><b>Sos responsable de a quién invitás y de lo que haga tu equipo en Rentia.</b> Si alguien deja de trabajar con vos, sacalo del equipo.</li>
      </ul> },
      { id: 'conexiones', title: 'Conexiones con otras plataformas', body: <>
        <ul>
          <li>Conectás tus canales (Tiendanube, Shopify, Mercado Libre, Meta, Google Ads y TikTok Ads) aprobando los permisos en la pantalla de cada plataforma. Guardamos las credenciales de acceso cifradas.</li>
          <li>Usamos los datos de cada plataforma <b>solo para prestarte Rentia</b>. No los vendemos, no los usamos para publicidad y respetamos las condiciones para desarrolladores de cada plataforma.</li>
          <li><b>Podés desconectar Shopify, Mercado Libre, Meta, Google Ads y TikTok Ads desde Rentia cuando quieras:</b> borramos la credencial al instante y dejamos de leer datos nuevos. Tiendanube se desconecta desinstalando la app. Si desinstalás desde Tiendanube o Shopify, borramos la credencial cuando la plataforma nos pide borrar los datos de la tienda. Los datos que ya habíamos importado se conservan en tu cuenta hasta que pidas borrarlos (mirá «Tus datos y tu privacidad»). Para revocar del todo el permiso, quitá también la app desde la configuración de cada plataforma; en Google lo hacemos nosotros cuando desconectás.</li>
          <li><b>No todo depende de nosotros.</b> La disponibilidad, la exactitud y la demora de los datos dependen de cada plataforma, que puede cambiar sus servicios, limitarlos o suspenderlos. Si una plataforma deja de funcionar o cambia sus reglas, puede que una función de Rentia deje de estar disponible.</li>
          <li>Usar esas plataformas también te obliga a cumplir sus propias condiciones.</li>
        </ul>
        <p><b>Reglas específicas por plataforma</b></p>
        <ul>
          <li><b>Google Ads.</b> El uso que hace Rentia de la información recibida de las API de Google, y su transferencia a cualquier otra aplicación, se ajusta a la <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Política de Datos del Usuario de los Servicios de API de Google</a>, incluidos los requisitos de Uso Limitado. En concreto: usamos esos datos solo para mostrarte tus resultados publicitarios en Rentia y para las funciones que vos usás, como Renti; no los usamos para publicidad, no los vendemos y no los cedemos, salvo a los proveedores necesarios para prestarte el servicio y en los casos que exige la ley; ninguna persona de Rentia los lee, salvo que vos lo autorices, que sea necesario por seguridad o que lo exija la ley; y no los usamos para entrenar modelos generales de inteligencia artificial. Cuando usás Renti, los nombres y los resultados de tus campañas se mandan a Anthropic solo para responderte (mirá «Renti, el asistente con inteligencia artificial»).</li>
          <li><b>Shopify.</b> Si desinstalás Rentia de tu tienda Shopify, dejamos de leer datos y Shopify deja de cobrarte el plan. Atendemos los pedidos de privacidad que manda Shopify, en la medida que explica la <Link href="/privacidad">Política de privacidad</Link>: si un comprador pide sus datos, te avisamos; si pide borrarlos, borramos los que indica la Política; y cuando Shopify nos pide borrar los datos de la tienda, borramos la conexión, los datos de compradores asociados y los avisos guardados de esa tienda.</li>
          <li><b>Tiendanube.</b> Hacemos lo mismo con los pedidos de privacidad y de desinstalación que manda Tiendanube.</li>
          <li><b>Meta.</b> Para que borremos los datos que obtuvimos de Meta, escribinos a {mail} desde el email de tu cuenta con el asunto «Borrar mis datos de Meta». Los borramos dentro de los 5 días hábiles y te confirmamos por email. Si además querés cortar el acceso, desconectá Meta en Rentia o quitá la app en Configuración de Facebook → Integraciones comerciales.</li>
          <li><b>Mercado Libre y TikTok.</b> Usamos sus datos solo para tu panel y respetamos sus términos para desarrolladores. Podés quitar el permiso desde la configuración de aplicaciones de cada cuenta.</li>
        </ul>
      </> },
      { id: 'prueba', title: 'Prueba gratuita', body: <p>Cada tienda nueva tiene <b>{TRIAL_DAYS} días de prueba sin cargar tarjeta y sin cobro</b>: órdenes sin límite, hasta {TRIAL_TEAM_SIZE} usuarios, los últimos 12 meses de historial y las funciones de los planes pagos (como los avisos diarios de Renti, cuando Renti esté activo en tu cuenta). Al terminar la prueba, si no elegiste un plan pago, la cuenta pasa sola al plan Gratis y <b>conserva todos sus datos</b>.</p> },
      { id: 'limites', title: 'Planes y límites', body: <>
        <ul>{RENTIA_PLANS.map(plan => <li key={plan.id}><b>{plan.name}:</b> {planLine(plan)}</li>)}</ul>
        <p>El pago anual equivale a diez meses del precio mensual. Si pagás por Shopify, podés elegir {list(shopifyPlans)}. {list(otherPlans)} se contratan pagando con Mercado Pago.</p>
        <ul>
          <li><b>Si superás las órdenes de tu plan</b>, las órdenes nuevas de ese mes quedan pendientes de importar. No se pierden: se importan solas si pasás a un plan con más capacidad. Las órdenes ya importadas se siguen actualizando. Las órdenes pendientes de importar tampoco se facturan: si usás la facturación automática, revisá tu cupo para no dejar ventas sin factura.</li>
          <li><b>Historial:</b> al conectar cada canal traemos los últimos 12 meses y desde ahí guardamos todo, aunque tu plan muestre menos. Si subís de plan, ves enseguida todo lo que ya tenemos guardado.</li>
          <li>Algunas funciones (por ejemplo, los avisos diarios de Renti) están solo en los planes pagos y en la prueba. Cada plan muestra lo que incluye en la página de precios.</li>
          <li>Podemos ofrecer <b>planes sin cargo</b> o condiciones especiales a algunas cuentas, por ejemplo por acuerdos comerciales. Esos beneficios son personales, no se pueden transferir y pueden tener vencimiento.</li>
        </ul>
      </> },
      { id: 'cobro', title: 'Cobro, renovación y cambios de precio', body: <>
        <p><b>Si pagás con Mercado Pago</b></p>
        <ul>
          <li>Los precios están en <b>dólares estadounidenses</b> y son <b>precios finales con IVA incluido</b>. Si sos responsable inscripto, la factura discrimina el IVA.</li>
          <li>Se cobran en <b>pesos argentinos</b> por Mercado Pago, al <b>dólar oficial (valor de venta) que tomamos cada mañana</b>: todos los días actualizamos el monto en pesos de tu suscripción. El valor en dólares no cambia, pero el monto en pesos sube o baja con el dólar. <b>Si el monto en pesos sube más de un 10 % respecto del último cobro, te avisamos por email al actualizarlo.</b> Si ese último cobro tuvo el descuento de un cambio a un plan más caro, comparamos con el precio completo del plan en ese momento.</li>
          <li>Rentia no ve ni guarda los datos de tu tarjeta. Los maneja Mercado Pago.</li>
          <li>Si un cobro falla, te avisamos y Mercado Pago lo reintenta. Mantenés tu plan durante <b>7 días</b>. Si en ese plazo no se puede cobrar, la cuenta pasa al plan Gratis sin perder datos.</li>
          <li><b>Si pasás a un plan más caro</b> (o del pago mensual al anual con el mismo plan o uno más caro), el cambio rige apenas lo autorizás en Mercado Pago. En el primer cobro te descontamos lo que no usaste del período ya pagado: lo que pagaste en pesos por ese período, en proporción al tiempo que le queda. Si ese período todavía no se cobró (por ejemplo, si el último cobro falló), no hay descuento. El cobro mínimo es de $15. Después se cobra el precio completo en cada período, y damos de baja el débito anterior para que no se cobren los dos. Por ejemplo: pagaste Starter mensual (USD 15) y te queda medio mes; si pasás a Growth (USD 39), el primer cobro es el equivalente en pesos de USD 31,50.</li>
          <li><b>Si pasás a un plan más barato</b> (o del pago anual al mensual, o a un plan anual más barato), seguís con tu plan actual hasta el final del período ya pagado. Ese día empieza el plan nuevo, con su primer cobro. Damos de baja el débito actual para que no se renueve.</li>
          <li>Podés cancelar un cambio a un plan más barato antes de que empiece. En ese caso tu plan actual termina al final del período ya pagado, salvo que lo vuelvas a elegir, porque Mercado Pago no permite reactivar un débito dado de baja.</li>
        </ul>
        <p><b>Si pagás por Shopify</b></p>
        <ul>
          <li>Si tu tienda Shopify está conectada a Rentia, el plan se cobra a través de Shopify, <b>en dólares dentro de tu factura de Shopify</b>. Shopify puede agregar los impuestos que correspondan en tu país. Si ya pagabas con Mercado Pago antes de conectar Shopify, seguís pagando por Mercado Pago.</li>
          <li>Se aplican también las condiciones de cobro de Shopify, incluidas sus reglas cuando un cobro falla. Si no se puede cobrar, la cuenta pasa al plan Gratis sin perder datos.</li>
          <li>Si cambiás de plan, el nuevo rige cuando lo aprobás en Shopify, y Shopify ajusta en tu factura lo que ya pagaste del anterior, según sus propias reglas.</li>
        </ul>
        <p><b>Para todos</b></p>
        <ul>
          <li>Al suscribirte autorizás un <b>cobro automático y recurrente</b>. El plan se cobra <b>por adelantado</b> y se renueva solo cada mes (o cada año, si elegiste pago anual) hasta que te des de baja.</li>
          <li><b>Cambios de precio:</b> si cambiamos el precio en dólares, te avisamos por email con <b>al menos 30 días de anticipación</b>, y el precio nuevo recién se aplica pasado ese plazo. Si pagaste el año, el precio nuevo se aplica en tu próxima renovación anual. Podés darte de baja antes sin costo.</li>
        </ul>
      </> },
      { id: 'baja', title: 'Baja y botón de arrepentimiento', body: <>
        <p><b>Baja</b></p>
        <ul>
          <li>Te das de baja cuando quieras desde <b>Plan y facturación → Dar de baja</b>, sin penalidades, sin llamados y sin tener que escribirnos. Para evitar bajas por error, te pedimos escribir «DAR DE BAJA» y confirmar tu identidad con tu contraseña o un código. También tenés el acceso directo en la <Link href="/baja">página de baja</Link>.</li>
          <li>Si pagás por Shopify, también podés dar de baja el plan desinstalando Rentia de tu tienda. Con el plan anual, la devolución es la misma que si te das de baja desde el panel.</li>
          <li>Te mandamos un email que confirma la baja.</li>
          <li>La baja <b>corta las renovaciones en el momento</b>: no se te cobra más.</li>
          <li><b>Plan mensual:</b> seguís usando el plan hasta el final del mes ya pagado y después pasás al plan Gratis, con tus datos intactos. El mes en curso no se devuelve.</li>
          <li><b>Plan anual:</b> el pago anual equivale a diez meses del precio mensual. Si te das de baja antes de terminar el año, los meses usados se cobran a precio mensual y te devolvemos el resto. Cada mes empezado cuenta entero, incluido el actual. Seguís usando el plan hasta el final del mes en curso y después pasás al plan Gratis. Si ya usaste 10 meses o más, no hay devolución y seguís hasta el final del año pagado. Si el débito anual ya no se renueva (por ejemplo, porque cancelaste un cambio de plan o lo diste de baja desde Mercado Pago), igual podés pedir esta devolución desde <b>Plan y facturación → Dar de baja con devolución</b>, una vez por cada año pagado.</li>
          <li>Por ejemplo: pagaste Growth anual, USD 390. Si te das de baja en el mes 3 y medio, se cuentan 4 meses a USD 39, o sea USD 156, y te devolvemos USD 234. Si pagaste con Mercado Pago, la devolución es en pesos y en la misma proporción de lo que pagaste en pesos (en el ejemplo, el 60 %).</li>
          <li><b>Cómo te devolvemos:</b> revisamos cada devolución y la hacemos dentro de los 10 días hábiles desde la baja. Con Mercado Pago va al mismo medio con el que pagaste (por ejemplo, la misma tarjeta), y después Mercado Pago tarda unos días en acreditarla. Si Mercado Pago ya no lo permite (pasados unos 180 días del pago), te la devolvemos por otro medio. Si pagaste por Shopify, la procesamos nosotros por Shopify, en dólares.</li>
          <li>Darte de baja <b>no borra tu cuenta</b>. Si querés cerrarla y borrar tus datos, mirá «Tus datos y tu privacidad».</li>
        </ul>
        <p><b>Botón de arrepentimiento</b></p>
        <p>Si te arrepentís dentro de los <b>10 días corridos</b> desde que contrataste un plan pago (o desde que pasaste a un plan anual), podés revocar esa contratación y <b>te devolvemos el total cobrado por ella</b>. Lo pedís desde el <Link href="/arrepentimiento">botón de arrepentimiento</Link>, sin necesidad de tener una cuenta, y te damos un código de trámite en el momento. Cuando lo resolvemos, damos de baja el plan en el momento y te devolvemos el total cobrado por el mismo medio con el que pagaste (si pagaste por Shopify, lo procesamos nosotros por Shopify).</p>
      </> },
      { id: 'renti', title: 'Renti, el asistente con inteligencia artificial', body: <>
        <p>Renti responde preguntas sobre los números de tu tienda y arma avisos diarios («Renti te avisa»). Preguntarle es opcional. Los avisos diarios se arman solos en la prueba y en los planes pagos.</p>
        <p><b>Lo podés apagar.</b> Renti viene prendido. El propietario o un administrador de la tienda lo puede apagar, y volver a prender, desde <b>Configuración → Renti con IA</b>; también podés escribirnos y lo apagamos nosotros. El cambio rige en el momento para todo el equipo: desde ahí no mandamos nada más de tu tienda a Anthropic, el chat se oculta, «Renti te avisa» deja de armarse y borramos los avisos que teníamos guardados. Los chats guardados dejan de verse y se borran solos a los 90 días sin usarse. Guardamos cuándo y quién hizo el cambio. El resto de Rentia funciona igual.</p>
        <p><b>Renti está en lanzamiento gradual.</b> Si tu cuenta todavía no lo tiene, te avisamos cuando se active. Mientras tanto, no forma parte de lo que pagás.</p>
        <p><b>Cómo funciona</b></p>
        <ul>
          <li>Para responderte, Rentia arma un <b>resumen en texto de tus números</b>: nombre, rubro y condición fiscal de la tienda; ventas, costos, ganancia y margen por período y por canal; hasta 15 campañas de Meta, Google Ads, TikTok y Mercado Libre con su nombre, estado, gasto, ventas atribuidas, retorno y ganancia estimada; productos con su nombre, unidades, facturación, ganancia, margen y stock; punto de equilibrio y proyección.</li>
          <li>Ese resumen, tu pregunta y los últimos mensajes del chat se mandan a <b>Anthropic, PBC</b> (Estados Unidos), que provee el modelo de IA Claude. Si un modelo de Claude no puede responder, el servicio de Anthropic puede usar otro modelo de Claude. Los datos que se mandan son los mismos.</li>
          <li><b>En el resumen no mandamos nombres, emails, teléfonos ni otros datos de contacto de tus compradores.</b> Lo que escribís en tus preguntas se manda tal cual, así que no escribas datos personales de tus clientes.</li>
          <li>Según sus condiciones comerciales, Anthropic no usa los datos que recibe por su API para entrenar sus modelos. Rentia tampoco los usa para entrenar modelos de IA.</li>
          <li><b>Tus chats con Renti se guardan</b> (tus preguntas y sus respuestas) para que puedas retomarlos. Cada chat es privado: solo lo ve la persona que lo escribió, no el resto del equipo ni el propietario. Podés borrar cada chat desde la lista de chats, y no se puede recuperar. Si dejás de ver a Renti (porque lo apagaron o cambió tu permiso), escribinos y los borramos. Los chats que no se usan durante 90 días se borran solos, y todos se borran al cerrar la cuenta. Hay un máximo de 100 chats por persona y de 200 mensajes por chat.</li>
          <li>El resumen de los números de tu tienda no se guarda: queda unos minutos en la memoria del servidor. También guardamos cuántas preguntas se hacen por día y su costo, sin el texto, durante 13 meses, y el texto de los avisos diarios, durante 30 días.</li>
        </ul>
        <p><b>Lo que tenés que saber</b></p>
        <ul>
          <li><b>Las respuestas de Renti son orientativas y pueden tener errores</b>, ser incompletas o basarse en datos desactualizados. Revisalas antes de tomar decisiones.</li>
          <li><b>Renti no es asesoramiento contable, impositivo, legal, financiero ni de inversiones.</b> Para eso, consultá a un profesional.</li>
          <li>Las decisiones que tomes a partir de lo que dice Renti son tuyas.</li>
          <li>Solo pueden usar Renti las personas del equipo que tienen permiso para ver ventas, finanzas, productos y publicidad.</li>
        </ul>
        <p><b>Límites de uso</b></p>
        <ul>
          <li>Preguntas por día y por tienda: {quotas}.</li>
          <li>Cada pregunta puede tener hasta {MAX_QUESTION_CHARS} caracteres, y hay una espera de unos segundos entre una pregunta y otra.</li>
          <li>Podemos pausar Renti un tiempo, por ejemplo si se alcanza el límite de uso mensual de Rentia o si el proveedor tiene problemas. En ese caso Renti vuelve a funcionar cuando se resuelve, y el resto de Rentia sigue igual.</li>
        </ul>
      </> },
      { id: 'facturacion', title: 'Facturación electrónica con ARCA', body: <>
        <p>Es una función opcional que se activa desde Rentia. Sirve para emitir <b>Factura B o C y sus notas de crédito</b> por las ventas de tus canales.</p>
        <p><b>Cómo funciona</b></p>
        <ul>
          <li><b>Tu tienda es la emisora legal de cada factura.</b> Rentia es la herramienta técnica que la emite por vos.</li>
          <li>Para activarla, en ARCA <b>delegás el servicio web de facturación electrónica a la CUIT de Rentia</b> y creás un <b>punto de venta exclusivo</b> para Rentia. Esa delegación técnicamente permite emitir y consultar comprobantes de tus puntos de venta por web service, pero Rentia solo usa el punto de venta que creaste para Rentia. Rentia se conecta a ARCA con su propio certificado y en cada pedido indica la CUIT de tu tienda.</li>
          <li>Los datos fiscales de tu tienda (CUIT, razón social, domicilio y condición frente al IVA) se leen del padrón de ARCA y se actualizan cada 30 días. Vos cargás o confirmás el resto: punto de venta, ingresos brutos, inicio de actividades, categoría de monotributo, alícuotas de IVA por producto y canales que querés facturar.</li>
          <li><b>Arranca en modo manual:</b> vos revisás y aprobás cada factura. Recién después de tus primeras <b>3 facturas aprobadas</b> podés pasar al modo automático, si querés. Podés volver al modo manual cuando quieras. Para dejar de facturar, sacá todos los canales en la configuración de facturación (o escribinos) y quitá la delegación en ARCA. Los comprobantes que ya aprobaste se terminan de emitir.</li>
          <li>Hoy Rentia emite facturas a <b>consumidor final sin identificar al comprador</b>. En las ventas de Tiendanube, si tu tienda emite Factura B y el comprador cargó datos de empresa, la venta queda para que la revises y no se factura sola. En Mercado Libre y Shopify ese control no está disponible. Si una venta supera el monto a partir del cual ARCA exige identificar al comprador, o le corresponde Factura A (que Rentia no emite), tenés que facturarla por otro medio.</li>
        </ul>
        <p><b>Qué pasa con tus compradores</b></p>
        <ul>
          <li><b>Tiendanube:</b> consultamos en el momento el email del comprador en Tiendanube y le mandamos el PDF de la factura por email, desde una dirección de Rentia y con el nombre de tu tienda como remitente, por medio de nuestro proveedor de emails (Resend). No guardamos ese email en nuestra base; Resend conserva un registro del envío por un tiempo limitado.</li>
          <li><b>Mercado Libre:</b> subimos el PDF de la factura a la venta, como pide Mercado Libre.</li>
          <li><b>Shopify:</b> no tenemos el contacto del comprador, así que la factura no se envía por email.</li>
          <li>Estos emails son la única comunicación que Rentia manda a tus compradores, y solo cuando activás la facturación.</li>
        </ul>
        <p><b>Qué te toca a vos</b></p>
        <ul>
          <li><b>Sos responsable de tus datos fiscales y de lo que facturás:</b> que tu condición frente al IVA, el punto de venta, las alícuotas de IVA, los precios y los productos estén bien; que corresponda el tipo de factura; que identifiques al comprador cuando la normativa lo exija; y que cumplas tus obligaciones ante ARCA y otros organismos.</li>
          <li><b>Revisá los comprobantes</b> que emite Rentia, sobre todo al principio, y consultá con tu contador cualquier duda.</li>
          <li><b>Guardá tus comprobantes.</b> ARCA registra cada factura autorizada. Desde el panel podés descargar el PDF de cada una. Si pedís cerrar tu cuenta de Rentia, antes descargá las copias que necesites conservar.</li>
          <li>Si dejás de usar la función, quitá la delegación en ARCA.</li>
        </ul>
        <p><b>Qué no depende de nosotros</b></p>
        <ul>
          <li>Si <b>ARCA no funciona</b> o rechaza un comprobante, la factura queda pendiente o con error y la volvemos a intentar o te la mostramos para que la revises. No somos responsables de las demoras, caídas ni cambios de ARCA, ni de los recargos o sanciones que surjan de <b>datos incorrectos que cargaste vos</b> o que vinieron mal de tus plataformas de venta.</li>
          <li>Sí respondemos por los errores que sean de Rentia, dentro de lo previsto en «Límite de responsabilidad».</li>
        </ul>
      </> },
      { id: 'uso', title: 'Uso aceptable', body: <>
        <p>No podés usar Rentia para:</p>
        <ul>
          <li>hacer algo ilegal o facturar operaciones que no existieron;</li>
          <li>acceder a cuentas, tiendas o datos de otras personas sin autorización;</li>
          <li>intentar vulnerar la seguridad del servicio, saltear sus límites o sobrecargarlo;</li>
          <li>copiar, descompilar o revender Rentia, o armar un producto que compita usando nuestro servicio, sin un acuerdo previo por escrito;</li>
          <li>automatizar consultas masivas (scraping) o usar Renti para cosas que no tengan que ver con tu negocio;</li>
          <li>cargar contenido ajeno sin derecho a hacerlo o datos personales que no necesitás.</li>
        </ul>
      </> },
      { id: 'propiedad', title: 'Propiedad intelectual', body: <ul>
        <li><b>Rentia es nuestra:</b> el software, el diseño, la marca, los textos y los cálculos son propiedad de {LEGAL.company} o de quienes nos dieron licencia. Te damos una licencia personal, no exclusiva e intransferible para usar Rentia mientras tengas una cuenta y cumplas estos términos.</li>
        <li><b>Tus datos son tuyos.</b> Nos das permiso para usarlos solo para prestarte el servicio, como se explica en estos términos y en la Política de privacidad.</li>
        <li>Si nos mandás sugerencias o ideas, podemos usarlas para mejorar Rentia sin ninguna obligación con vos.</li>
      </ul> },
      { id: 'datos', title: 'Tus datos y tu privacidad', body: <ul>
        <li>Cómo tratamos tus datos está explicado en detalle en la <Link href="/privacidad">Política de privacidad</Link>, que forma parte de estos términos.</li>
        <li><b>Proveedores.</b> La lista actualizada de proveedores, qué datos recibe cada uno y dónde los procesa está en la Política de privacidad. Además, intercambiamos datos con las plataformas que conectás y, si activás la facturación, con ARCA. Algunos proveedores están fuera de Argentina. Al aceptar estos términos prestás tu consentimiento para esa transferencia, en los términos del art. 12 de la Ley 25.326.</li>
        <li><b>Cerrar la cuenta y borrar tus datos.</b> Pedilo escribiendo a {mail} desde el email de tu cuenta. Borramos tus datos dentro de los 5 días hábiles desde tu pedido, salvo los que la ley nos obliga a conservar (por ejemplo, los comprobantes de los cobros de tu suscripción), y te confirmamos por email.</li>
        <li><b>Tus derechos.</b> Podés pedir acceso, rectificación, actualización y supresión de tus datos escribiendo a {mail}. El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley Nº 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley Nº 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.</li>
      </ul> },
      { id: 'tratamiento', title: 'Datos de tus compradores', body: <>
        <p>Cuando conectás tus plataformas, Rentia trata por cuenta tuya algunos datos de tus compradores. <b>Vos sos el responsable de esos datos y Rentia es el encargado del tratamiento</b> (art. 25 de la Ley 25.326). Por eso, Rentia:</p>
        <ul>
          <li>los usa solo para prestarte el servicio, y no para fines propios;</li>
          <li>aplica medidas de seguridad, como el cifrado de los contactos de carritos abandonados, y borra esos contactos a los 90 días de creado el carrito;</li>
          <li>de los avisos que mandan las plataformas guarda solo el número de la orden o del producto, nunca los datos del comprador, y los borra a los 30 días;</li>
          <li>no los cede a terceros, salvo a los proveedores que necesita para funcionar, a los que nos autorizás a usar como subencargados;</li>
          <li>borra los datos del comprador que la plataforma le pida, en la medida explicada en la Política de privacidad, y destruye los datos de tus compradores cuando cerrás tu cuenta.</li>
        </ul>
      </> },
      { id: 'seguridad', title: 'Seguridad', body: <>
        <p>Cuidamos tus datos con medidas razonables:</p>
        <ul>
          <li>credenciales de las plataformas y contactos de compradores cifrados;</li>
          <li>sesiones guardadas de forma segura;</li>
          <li>verificación de las firmas de los avisos de Shopify y Tiendanube;</li>
          <li>permisos por área controlados en el servidor;</li>
          <li>confirmación de identidad para acciones sensibles como la baja.</li>
        </ul>
        <p>Ningún sistema es infalible. Si detectamos un incidente que afecte tus datos, te avisamos y tomamos las medidas que correspondan.</p>
      </> },
      { id: 'disponibilidad', title: 'Disponibilidad y soporte', body: <ul>
        <li>Trabajamos para que Rentia funcione siempre y para que sus cálculos sean correctos, pero <b>no garantizamos que esté disponible sin interrupciones ni que no tenga errores</b>. Puede haber cortes por mantenimiento, por problemas de nuestros proveedores o de las plataformas conectadas, o por causas que no controlamos.</li>
        <li>Los números de Rentia dependen de los datos que informan tus plataformas y de los costos que cargás vos. <b>Si un dato de origen está mal o falta, el cálculo también va a estar mal.</b></li>
        <li><b>Soporte:</b> por email a {mail}. El nivel de prioridad depende de tu plan. Respondemos lo antes posible en días hábiles, sin un plazo garantizado, salvo que lo acordemos por escrito (por ejemplo, en Enterprise).</li>
        <li>Podemos mejorar, cambiar o dejar de ofrecer funciones. Si sacamos una función importante de un plan pago, te avisamos con al menos 30 días de anticipación y podés darte de baja sin costo.</li>
      </ul> },
      { id: 'responsabilidad', title: 'Límite de responsabilidad', body: <>
        <p>En la medida en que lo permita la ley aplicable:</p>
        <ul>
          <li>Rentia se presta «tal como está». Es una herramienta de apoyo para tu gestión: <b>las decisiones comerciales, contables e impositivas son tuyas.</b></li>
          <li><b>No respondemos por:</b> pérdidas indirectas, ganancias que dejaste de percibir o pérdida de oportunidades de negocio; decisiones tomadas solo a partir de los cálculos de Rentia o de las respuestas de Renti; fallas, cambios o interrupciones de las plataformas que vos conectás (Tiendanube, Shopify, Mercado Libre, Meta, Google, TikTok), de Mercado Pago o de ARCA; consecuencias de datos incorrectos que cargaste vos o tu equipo; ni accesos indebidos causados por no cuidar tus credenciales.</li>
          <li><b>Nuestra responsabilidad total</b> por cualquier reclamo vinculado con Rentia se limita al <b>monto que nos pagaste en los 12 meses anteriores</b> al hecho que lo originó. Si usás un plan sin cargo, ese límite es de USD 100.</li>
          <li>Estos límites <b>no se aplican</b> en casos de dolo o culpa grave de Rentia, ni a los daños causados por el incumplimiento de nuestras obligaciones de seguridad y confidencialidad de los datos (arts. 9 y 10 de la Ley 25.326), ni cuando la ley no permite limitar la responsabilidad. Si te corresponde la protección de la Ley 24.240 de Defensa del Consumidor, conservás todos los derechos que esa ley te da, y cualquier cláusula de estos términos que los limite se tiene por no escrita.</li>
        </ul>
      </> },
      { id: 'suspension', title: 'Suspensión y cierre', body: <ul>
        <li><b>Vos</b> podés dejar de usar Rentia, darte de baja o pedir el cierre de tu cuenta cuando quieras.</li>
        <li><b>Nosotros</b> podemos suspender o cerrar tu cuenta, o cortar el acceso de una persona de tu equipo, si incumplís estos términos o el uso aceptable, si lo exige una autoridad o la ley, o si hay riesgo para la seguridad de Rentia, de otras tiendas o de tus compradores. Cuando sea posible, te avisamos antes y te damos un plazo razonable para corregirlo. Si la situación es grave o urgente, podemos actuar de inmediato y avisarte después.</li>
        <li>Si un cobro no se puede hacer, la cuenta pasa al plan Gratis, como se explica en «Cobro, renovación y cambios de precio». No la cerramos por eso.</li>
        <li>Si decidimos dejar de prestar Rentia, te avisamos con al menos 30 días de anticipación, te devolvemos la parte proporcional de lo que pagaste por adelantado y no usaste, y te damos tiempo para descargar tus datos.</li>
      </ul> },
      { id: 'cambios', title: 'Cambios en estos términos', body: <ul>
        <li>Podemos actualizar estos términos para reflejar funciones nuevas, cambios legales o de las plataformas.</li>
        <li><b>Si el cambio es importante, te avisamos por email y en el panel con al menos 30 días de anticipación.</b> Hasta esa fecha podés aceptar la versión nueva o dejarlo para más tarde. Si no estás de acuerdo, podés darte de baja antes de que el cambio empiece a regir, sin costo. Desde esa fecha, para seguir usando Rentia tenés que aceptarla.</li>
        <li>Los cambios menores (redacción, aclaraciones, datos de contacto) rigen desde que se publican.</li>
        <li>Arriba de esta página siempre vas a ver la fecha de la última actualización. Versión vigente: {TERMS_VERSION}.</li>
      </ul> },
      { id: 'ley', title: 'Ley aplicable, jurisdicción y reclamos', body: <ul>
        <li>Estos términos se rigen por las <b>leyes de la República Argentina</b>.</li>
        <li>Ante cualquier conflicto, primero escribinos a {mail}: queremos resolverlo rápido y de buena fe.</li>
        <li>Si no llegamos a un acuerdo, son competentes los <b>tribunales ordinarios de la Ciudad Autónoma de Buenos Aires</b>, salvo que seas consumidor según la Ley 24.240. En ese caso podés reclamar ante los tribunales que correspondan a tu domicilio.</li>
        <li>Si sos consumidor, también podés hacer tu reclamo ante <a href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario" target="_blank" rel="noopener noreferrer">Defensa de las y los Consumidores</a>.</li>
        <li>Si una parte de estos términos fuera inválida, el resto sigue vigente.</li>
      </ul> },
      { id: 'contacto', title: 'Contacto', body: <>
        <p>{operator}. Email: {mail}.</p>
        <p>Atajos: <Link href="/privacidad">Política de privacidad</Link> · <Link href="/baja">Cómo darte de baja</Link> · <Link href="/arrepentimiento">Botón de arrepentimiento</Link></p>
      </> },
    ]}/>;
}
