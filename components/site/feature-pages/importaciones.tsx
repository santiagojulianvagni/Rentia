// Página "Importaciones" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel (components/panel/imports.tsx y lib/imports.ts): una importación por
// producto, pagos en dólares o pesos con una sola cotización, costo por unidad y avisos 3 días antes.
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
  lead: 'Sumá cada pago de una importación, en dólares o en pesos, y Rentia te dice cuánto te sale cada unidad puesta acá. Con un clic, ese número pasa a ser el costo del producto, y los pagos que faltan aparecen en tu flujo de caja.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <ImportsScreen/>,
  vs: {
    title: 'Lo que cambia cuando cargás la importación entera',
    today: ['Usás el precio del proveedor como costo y el flete y la aduana quedan afuera.', 'Los pagos en dólares y en pesos están en planillas distintas.', 'Te acordás de un vencimiento cuando ya pasó.', 'Llega mercadería nueva y el costo del producto queda viejo.'],
    rentia: ['Seña, saldo, flete, impuestos y despachante suman al costo de cada unidad.', 'Cada pago en su moneda, pasado a pesos con tu cotización.', 'Te avisamos 3 días antes de cada pago, en el panel y por mail.', 'Con un clic, el costo final pasa a ser el costo del producto.'],
  },
  calc: {
    title: 'Cómo se calcula el costo por unidad',
    lead: '1.500 sets de brochas, con el dólar a $\u00a01.450:',
    items: [['Proveedor', '$\u00a05.220.000', 'US$\u00a03.600 × 1.450'], ['Flete', '$\u00a01.377.500', 'US$\u00a0950 × 1.450'], ['Impuestos', '$\u00a03.480.000', 'en pesos'], ['Despachante', '$\u00a0621.000', 'en pesos'], ['Cada unidad', '$\u00a07.132', '$\u00a010.698.500 ÷ 1.500']],
    note: <>El proveedor cobra <b>US$&nbsp;2,40 por set</b>, pero puesto acá cada uno sale <b>US$&nbsp;4,92</b>. Si usaras el precio del proveedor como costo, cada venta parecería dejarte $&nbsp;3.652 más de lo que te deja de verdad.</>,
  },
  features: [
    {
      title: 'Cada pago, en su moneda y con su fecha.',
      text: 'Seña y saldo al proveedor, flete, impuestos de aduana, despachante u otro gasto: hasta 12 pagos por importación. Marcás los que ya pagaste y Rentia te muestra cuánto falta y cuál viene primero.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Set de brochas x12</b><span>2 de 5 pagados</span></div>
        {([['Seña', 'US$\u00a01.080', 'Pagado', 'g'], ['Saldo', 'US$\u00a02.520', 'Pagado', 'g'], ['Flete', 'US$\u00a0950', 'Vence el 22 dic', 'a'], ['Impuestos', '$\u00a03.480.000', 'Vence el 6 ene', 'a'], ['Despachante', '$\u00a0621.000', 'Vence el 8 ene', 'a']] as const).map(([name, amount, label, tone]) => <div key={name} className="impFeatPay"><span>{name}</span><b>{amount}</b><i className={`pnState ${tone}`}>{label}</i></div>)}
      </div>,
    },
    {
      title: 'Del costo de la importación al costo del producto.',
      text: 'Vinculás la importación a un producto de tu tienda y tocás "Usar como costo del producto". Antes de cambiarlo te mostramos el costo de antes y el nuevo. Desde ahí, la ganancia de ese producto se calcula con lo que te costó de verdad.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>¿Usar este costo en el producto?</b><span>SB-12</span></div>
        <div className="impSwap"><div><small>Costo de hoy</small><b>$&nbsp;5.200</b></div><ArrowRight aria-hidden="true"/><div className="new"><small>Costo final</small><b>$&nbsp;7.132</b></div></div>
        <small style={{ color: 'var(--muted)', fontSize: 13.5 }}>Se recalcula la ganancia de las ventas que usan ese costo. En tu tienda no cambia nada.</small>
      </div>,
    },
    {
      title: 'Los pagos que vienen, antes de que vengan.',
      text: 'Los pagos sin marcar aparecen en el calendario de tu flujo de caja, en la semana en que vencen. Y 3 días antes te avisamos en el panel y por mail; si uno vence sin marcarse, te avisamos otra vez.',
      visual: <div className="pnCard pnAlert"><BellRing aria-hidden="true"/><div><b>Flete de Set de brochas x12</b><small>US$&nbsp;950 vence el martes 22/12. Ya figura en tu flujo de caja.</small><span>Ver importación <ArrowRight aria-hidden="true"/></span></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Importaciones está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Elegir una vez qué cotización del dólar usa Rentia y cargar cada importación: cuántas unidades trae, cuándo llega, sus pagos y, si querés usar el costo, a qué producto corresponde. Las carga el propietario, un administrador o alguien del equipo con permiso para editar.'],
    ['¿Qué cotización usa?', 'La que elegiste en Configuración: oficial, blue, MEP o un valor manual. Rentia usa la de hoy para todos los pagos en dólares, no la del día en que pagaste cada uno. Si querés fijar lo que pagaste de verdad, cargá ese pago en pesos.'],
    ['¿Y si un contenedor trae varios productos?', 'Cada importación se vincula a un solo producto. Si trae varios, cargá una importación por producto y repartí el flete, los impuestos y el despachante entre ellas.'],
    ['¿Cambia el costo de mis ventas anteriores?', 'Sí: cuando usás el costo final, pasa a ser el costo del producto en Rentia y se recalcula la ganancia de todas sus ventas, también las anteriores, salvo las que tengan un costo cargado a mano en la orden. En tu tienda no cambia nada: Rentia no toca precios ni stock.'],
    ['¿Me avisa los vencimientos?', 'Sí. Cada pago con fecha te llega como aviso en la campanita del panel y por mail cuando faltan 3 días o menos, y otra vez si vence sin marcarse como pagado.'],
  ],
  more: ['flujo-de-caja', 'productos', 'inventario'],
  close: { title: 'Sabé cuánto te cuesta de verdad lo que traés.', text: 'Cargá tu próxima importación y en minutos tenés el costo por unidad, con todos sus pagos.' },
};

export const importacionesMini: { label: string; visual: ReactNode } = {
  label: 'Importaciones',
  visual: <><div className="pnBig">US$&nbsp;4,92</div><small>cuesta cada unidad puesta acá. El proveedor cobra US$&nbsp;2,40</small></>,
};
