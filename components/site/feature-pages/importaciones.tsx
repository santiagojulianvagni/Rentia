// Página "Importaciones" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel (components/panel/imports.tsx, import-card.tsx, import-worth.tsx, import-cost.tsx,
// lib/imports.ts y lib/import-book.ts): varios productos por importación, lo pagado queda con el dólar de ese día,
// comparación con la compra anterior, costo desde una fecha, avisos 3 días antes y Excel.
import type { ReactNode } from 'react';
import { ArrowRight, BellRing } from 'lucide-react';
import ImportsScreen from './importaciones-screen';
import type { FeaturePageData } from './types';

export const importacionesPage: FeaturePageData = {
  slug: 'importaciones',
  title: 'Costo real por unidad de tus importaciones',
  description: 'Cargá cada importación con seña, saldo, flete, impuestos y despachante, en dólares o en pesos. Rentia calcula cuánto te sale cada unidad puesta acá y te avisa antes de cada pago.',
  tag: 'IMPORTACIONES',
  heading: ['Lo que te cobra el proveedor', 'no es lo que te cuesta.'],
  lead: 'Sumá cada pago de una importación, en dólares o en pesos, y Rentia te dice cuánto te sale cada unidad puesta acá. Antes de comprar te dice si te conviene; cuando llega, ese número pasa a ser el costo del producto sin tocar tus ganancias anteriores.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <ImportsScreen/>,
  vs: {
    title: 'Lo que cambia cuando cargás la importación entera',
    today: ['Usás el precio del proveedor como costo y el flete y la aduana quedan afuera.', 'Los pagos en dólares y en pesos están en planillas distintas.', 'Te acordás de un vencimiento cuando ya pasó.', 'Llega mercadería nueva y el costo del producto queda viejo.'],
    rentia: ['Seña, saldo, flete, impuestos y despachante suman al costo de cada unidad.', 'Cada pago en su moneda: lo que ya pagaste queda con el dólar de ese día.', 'Te avisamos 3 días antes de cada pago, en el panel y por mail.', 'El costo final pasa a ser el del producto desde el día que elijas.'],
  },
  calc: {
    title: 'Cómo se calcula el costo por unidad',
    lead: '1.500 sets de brochas, pagados con el dólar a $\u00a01.450:',
    items: [['Proveedor', '$\u00a05.220.000', 'US$\u00a03.600 × 1.450'], ['Flete', '$\u00a01.377.500', 'US$\u00a0950 × 1.450'], ['Impuestos', '$\u00a03.480.000', 'en pesos'], ['Despachante', '$\u00a0621.000', 'en pesos'], ['Cada unidad', '$\u00a07.132', '$\u00a010.698.500 ÷ 1.500']],
    note: <>El proveedor cobra <b>US$&nbsp;2,40 por set</b>, pero puesto acá cada uno sale <b>US$&nbsp;4,92</b>. Si usaras el precio del proveedor como costo, cada venta parecería dejarte $&nbsp;3.652 más de lo que te deja de verdad.</>,
  },
  features: [
    {
      title: 'Antes de comprar, si te conviene.',
      text: 'Cargá la compra como "La estoy evaluando": con tus comisiones, tu envío y tu ritmo de ventas, Rentia calcula cuánto te deja cada venta, cuánto te dura la mercadería y cuándo recuperás la plata. Mientras la evaluás no toca tu flujo de caja ni tu inventario; cuando la encargás, cuenta en los dos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Set de brochas x12</b><i className="pnState g">Conviene</i></div>
        {([['Precio de venta', '$\u00a024.900'], ['Costo puesto acá', '-$\u00a07.132'], ['Comisiones, impuestos y envío', '-$\u00a05.730'], ['Te deja cada venta', '$\u00a012.038']] as const).map(([name, amount]) => <div key={name} className="impFeatPay"><span>{name}</span><b>{amount}</b></div>)}
        <small style={{ color: 'var(--muted)', fontSize: 13.5 }}>Te alcanza para 150 días. Recuperás la plata en 56, a tu ritmo.</small>
      </div>,
    },
    {
      title: 'Cada pago, en su moneda y con su fecha.',
      text: 'Seña y saldo al proveedor, flete, impuestos de aduana, despachante u otro gasto: hasta 12 pagos por importación. Marcás los que ya pagaste con un toque y Rentia guarda el dólar de ese día, así el costo no se mueve después.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Set de brochas x12</b><span>2 de 5 pagados</span></div>
        {([['Seña', 'US$\u00a01.080', 'Pagado', 'g'], ['Saldo', 'US$\u00a02.520', 'Pagado', 'g'], ['Flete', 'US$\u00a0950', 'Vence el 22 dic', 'a'], ['Impuestos', '$\u00a03.480.000', 'Vence el 6 ene', 'a'], ['Despachante', '$\u00a0621.000', 'Vence el 8 ene', 'a']] as const).map(([name, amount, label, tone]) => <div key={name} className="impFeatPay"><span>{name}</span><b>{amount}</b><i className={`pnState ${tone}`}>{label}</i></div>)}
      </div>,
    },
    {
      title: 'Del costo de la importación al costo del producto.',
      text: 'Tocás "Usar como costo" y elegís desde qué día vale. Las ventas de antes quedan como estaban. Si todavía te quedaban unidades de la compra anterior, podés promediar los dos costos. Y si ya habías traído ese producto, te dice cuánto más caro o más barato te salió esta vez.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>¿Desde cuándo usamos este costo?</b><span>SB-12</span></div>
        <div className="impSwap"><div><small>El que tenía</small><b>$&nbsp;5.200</b></div><ArrowRight aria-hidden="true"/><div className="new"><small>Puesto acá</small><b>$&nbsp;7.132</b></div></div>
        <small style={{ color: 'var(--muted)', fontSize: 13.5 }}>Vale desde el 8 de enero. Las ventas de antes de esa fecha no cambian.</small>
      </div>,
    },
    {
      title: 'Los pagos que vienen, antes de que vengan.',
      text: 'Los pagos sin marcar aparecen en el calendario de tu flujo de caja, en la semana en que vencen. Y 3 días antes te avisamos en el panel y por mail; si uno vence sin marcarse, te avisamos otra vez. Cuando pasa la fecha de llegada, te preguntamos si la mercadería ya llegó.',
      visual: <div className="pnCard pnAlert"><BellRing aria-hidden="true"/><div><b>Flete de Set de brochas x12</b><small>US$&nbsp;950 vence el martes 22/12. Ya figura en tu flujo de caja.</small><span>Ver importación <ArrowRight aria-hidden="true"/></span></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Importaciones está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Elegir una vez qué cotización del dólar usa Rentia y cargar cada importación: qué productos trae, cuántas unidades de cada uno, cuándo llega y sus pagos. Las carga el propietario, un administrador o alguien del equipo con permiso para editar.'],
    ['¿Qué cotización usa?', 'La que elegiste en «Cotización dólar»: oficial, blue, MEP, tarjeta u otra, o un valor que ponés vos. Lo que ya pagaste queda con la del día en que lo pagaste, y la podés corregir si pagaste a otro valor. Lo que falta pagar usa la de hoy.'],
    ['¿Y si un contenedor trae varios productos?', 'Cargalos en la misma importación, hasta 20. Rentia reparte el flete, los impuestos y el despachante entre todos, según lo que vale cada uno o según las unidades: lo elegís vos.'],
    ['¿Cambia el costo de mis ventas anteriores?', 'No, salvo que lo pidas. Elegís desde qué día vale el costo nuevo y las ventas de antes quedan con el que tenían. Si preferís cambiarlo en todas, también se puede. En tu tienda no cambia nada: Rentia no toca precios ni stock.'],
    ['¿El IVA cuenta como costo?', 'Lo decidís vos. Si sos responsable inscripto, en general lo descontás después: se cuenta en lo que tenés que pagar, pero no en el costo del producto. Un monotributista no lo recupera. Ante la duda, consultalo con tu contador.'],
    ['¿Y si faltan unidades o vienen falladas?', 'Cuando llega la mercadería ponés cuántas no podés vender y el costo se reparte entre las que sí.'],
    ['¿Se lo puedo pasar a mi contador?', 'Sí. Descargás un Excel con todas tus importaciones: el costo de cada producto, en dólares y en pesos, y todos los pagos, con la fecha y el dólar del día en que los hiciste.'],
  ],
  more: ['flujo-de-caja', 'productos', 'inventario'],
  close: { title: 'Sabé cuánto te cuesta de verdad lo que traés.', text: 'Cargá tu próxima importación y en minutos tenés el costo por unidad, con todos sus pagos.' },
};

export const importacionesMini: { label: string; visual: ReactNode } = {
  label: 'Importaciones',
  visual: <><div className="pnBig">US$&nbsp;4,92</div><small>cuesta cada unidad puesta acá. El proveedor cobra US$&nbsp;2,40</small></>,
};
