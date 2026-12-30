// Página "Facturación ARCA" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel y el facturador (components/panel/invoicing.tsx, invoicing-setup.tsx,
// invoicing-iva.tsx, lib/invoice-book.ts, server/arca-invoicing.ts, server/invoicing-daily.ts y lib/arca/rules.ts):
// Factura B y C con sus notas de crédito, sin Factura A; IVA por producto, buscador, Excel y avisos.
import type { ReactNode } from 'react';
import { ArrowRight, Check, FileText, ShieldCheck } from 'lucide-react';
import InvoicingScreen from './facturacion-arca-screen';
import type { FeaturePageData } from './types';

export const facturacionArcaPage: FeaturePageData = {
  slug: 'facturacion-arca',
  title: 'Facturación electrónica en ARCA para tu tienda online',
  description: 'Rentia factura en ARCA las ventas cobradas de Tiendanube, Shopify y Mercado Libre, con Factura B o C. En Tiendanube y Mercado Libre le hace llegar el PDF con QR al comprador. Al principio aprobás cada una antes de que salga.',
  tag: 'FACTURACIÓN ARCA',
  heading: ['Cada venta cobrada,', 'facturada y enviada.'],
  lead: 'Rentia arma la factura de cada venta cobrada con sus productos, el envío y el descuento, la emite en ARCA a tu nombre y, en Tiendanube y Mercado Libre, le hace llegar el PDF al comprador. Las primeras las aprobás vos; lo que no cierra queda para que lo revises.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <InvoicingScreen/>,
  vs: {
    title: 'Lo que cambia cuando factura Rentia',
    today: ['Copiás cada venta a mano en el facturador de ARCA.', 'Mandás el PDF uno por uno, o el comprador nunca lo recibe.', 'Una venta se factura dos veces, o ninguna.', 'Para anular una factura tenés que buscarla y rehacer los números.'],
    rentia: ['Cada venta cobrada se arma sola, con productos, envío y descuento.', 'En Tiendanube el PDF con QR le llega por mail con el nombre de tu tienda; en Mercado Libre, se sube a la venta.', 'Cada venta se factura una sola vez, y en Mercado Libre Rentia se fija si ya tiene factura de otro sistema.', 'Si se anula una venta ya facturada, Rentia te lo dice y hacés la nota de crédito con un clic.'],
  },
  calc: {
    title: 'Cómo se arma cada factura',
    lead: 'La venta #1046 de Tiendanube, en Factura B:',
    items: [['Crema niacinamida', '$\u00a021.500', 'precio cobrado'], ['Sérum vitamina C', '$\u00a024.800', 'precio cobrado'], ['Envío', '$\u00a03.500', 'lo pagó el comprador'], ['Total de la factura', '$\u00a049.800', 'igual a lo cobrado']],
    note: <>En Factura B el IVA va incluido en el precio: de esos $&nbsp;49.800, <b>$&nbsp;41.157,02 son neto y $&nbsp;8.642,98 son IVA 21 %</b>. Si hubo descuento, se reparte entre los productos para que el total sea exactamente lo que cobraste. En Factura C (monotributo) el total es el mismo y el IVA no se separa.</>,
  },
  features: [
    {
      title: 'Lo configurás una vez, en 4 pasos.',
      text: 'Ponés tu CUIT y Rentia trae de ARCA tu razón social, tu domicilio y cómo estás inscripto. Le das permiso a Rentia con tu clave fiscal (nunca te la pedimos), creás un punto de venta solo para Rentia y elegís qué canales facturar y desde qué fecha.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Configurar en 4 pasos</b><span>4 de 4 listos</span></div>
        <ol className="arcSteps">{([['Tu CUIT', 'Responsable inscripto · vas a emitir Factura B'], ['Permiso para Rentia en ARCA', 'Confirmado por ARCA'], ['Punto de venta solo para Rentia', 'Punto de venta 5, activo'], ['Qué facturar', 'Tiendanube y Mercado Libre, desde el 1/12']] as const).map(([title, text]) => <li key={title}><i><Check aria-hidden="true"/></i><span><b>{title}</b><small>{text}</small></span></li>)}</ol>
      </div>,
    },
    {
      title: 'El comprador recibe su factura.',
      text: 'En Tiendanube, el PDF con el código QR le llega por mail con el nombre de tu tienda, y si no lo encuentra se lo reenviás con un clic. En Mercado Libre, la factura se sube a la venta y Mercado Libre le avisa al comprador. Shopify no nos pasa el mail del comprador: lo escribís y se la mandamos, o descargás el PDF.',
      visual: <div className="pnCard arcMail"><small>Para el comprador · de parte de tu tienda</small><h4>Tu factura · compra #1046</h4><p>Gracias por tu compra. Te adjuntamos la factura electrónica de tu compra #1046.</p>
        <div className="arcFile"><FileText aria-hidden="true"/><span>Factura B 00005-00000042</span><small>PDF con QR</small></div>
      </div>,
    },
    {
      title: 'Lo que no cierra, no sale.',
      text: 'Si una venta no se puede facturar bien, Rentia no la emite: la deja para que la revises, con el motivo. Y si una venta ya facturada se anula o se devuelve, te sugiere hacer la nota de crédito. Lo decidís vos.',
      visual: <div className="pnCard pnAlert"><ShieldCheck aria-hidden="true"/><div><b>Venta #1044 · para revisar</b><small>El comprador cargó datos de empresa: puede necesitar Factura A, que Rentia todavía no hace.</small>
        <ul className="arcChecks">{['Ventas de Mercado Libre que ya tienen factura: no se repiten.', 'Compras de carrito de Mercado Libre: quedan para vos.', 'Ventas desde $\u00a010.000.000: hay que identificar al comprador, van a mano.'].map(text => <li key={text}><Check aria-hidden="true"/>{text}</li>)}</ul>
        <span>Ver para revisar <ArrowRight aria-hidden="true"/></span></div></div>,
    },
    {
      title: 'El mes, listo para tu contador.',
      text: 'Descargás un Excel con cada comprobante del mes: el neto, el IVA y el CAE, con las notas de crédito restadas. Si vendés algo con otro IVA, lo elegís producto por producto. Y buscás cualquier factura por número de venta, de factura o por producto.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre 2026</b><span>Factura B</span></div>
        {([['74 facturas', '$\u00a03.751.000'], ['3 notas de crédito', '−\u00a0$\u00a0121.000'], ['Neto', '$\u00a03.000.000'], ['IVA 21 %', '$\u00a0630.000'], ['Total del mes', '$\u00a03.630.000']] as const).map(([name, amount]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{name}</span><b>{amount}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Facturación ARCA está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Tu CUIT, un permiso a Rentia en ARCA y un punto de venta nuevo, solo para Rentia. Son trámites con tu clave fiscal que hacés vos; te guiamos paso a paso y nunca te la pedimos. ARCA puede tardar algunos días hábiles en habilitar el punto de venta.'],
    ['¿Qué comprobantes hace?', 'Factura B si sos responsable inscripto y le vendés a consumidor final, y Factura C si sos monotributista o exento, con sus notas de crédito. La Factura A todavía no: en Tiendanube, si el comprador cargó datos de empresa, la venta queda para que la factures por tu cuenta. En Shopify y Mercado Libre Rentia no ve esos datos, así que si ahí le vendés a empresas, conviene que apruebes cada factura vos.'],
    ['¿Factura todas mis ventas?', 'Solo las cobradas y no canceladas de los canales que elegís, desde la fecha que elegís. Las ventas que cargás a mano (WhatsApp, local, mayorista) no se facturan. Si ya facturás un canal con otro sistema, lo dejás afuera.'],
    ['¿Y si vendo productos con distinto IVA?', 'Si hacés Factura B, elegís un IVA general y, si hace falta, otro para cada producto: 21 %, 10,5 %, 27 %, 5 %, 2,5 % o 0 %. Rentia arma cada factura con el que corresponde. Ante la duda, consultalo con tu contador.'],
    ['¿Qué pasa si se cancela una venta?', 'Si todavía no se facturó, no se factura. Si ya tenía factura, queda en «Para revisar» y elegís: hacer la nota de crédito por el total o dejarla así. No se hace sola y todavía no hay notas de crédito parciales. En Tiendanube le llega al comprador por mail; en Shopify la mandás vos desde Rentia, y en Mercado Libre queda para descargar.'],
    ['¿Y si ARCA falla o se corta el permiso?', 'Si ARCA no responde, Rentia lo vuelve a intentar sola. Si se cae el permiso o hay un problema con el punto de venta, te avisamos en el panel y por mail. Tus ventas no se pierden: cuando se arregla, se facturan las que quedaron esperando. También te avisamos si se termina el mes y te falta facturar algo.'],
    ['¿Ya puedo usarlo?', 'Lo estamos habilitando tienda por tienda. Podés dejar todo configurado y, si te interesa, escribinos y te avisamos cuando esté listo para la tuya.'],
  ],
  more: ['ganancia-real', 'despachos-mercado-libre', 'ventas-fuera-de-internet'],
  close: { title: 'Dejá de facturar venta por venta.', text: 'Conectá tu tienda, configurá ARCA una vez y aprobá tus primeras facturas.' },
};

export const facturacionArcaMini: { label: string; visual: ReactNode } = {
  label: 'Facturación ARCA',
  visual: <><div className="pnBig">Factura B</div><small>de la venta #1046, emitida en ARCA y enviada al comprador</small></>,
};
