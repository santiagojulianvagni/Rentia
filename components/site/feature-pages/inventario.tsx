// Página "Inventario" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia está revisado contra
// el panel (components/panel/inventory.tsx, stock-order.tsx, stock-depots.tsx, stock-packs.tsx y lib/inventory-plan.ts):
// ritmo de los últimos 30 días, cuándo y cuánto pedir según lo que tarda en llegar, pedido por proveedor con tope de
// plata, Full y depósitos, combos y packs. Rentia no cambia el stock de los canales ni le escribe a los proveedores.
import { AlertTriangle, ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import InventoryScreen from './inventario-screen';
import type { FeaturePageData } from './types';

export const inventarioPage: FeaturePageData = {
  slug: 'inventario',
  title: 'Inventario: cuándo pedir, cuánto pedir y cuánta plata tenés parada',
  description: 'Rentia te dice qué producto pedir, cuántas unidades y antes de qué día, según lo que vendés y lo que tarda en llegarte. Con stock de Tiendanube, Shopify, Mercado Libre y Full.',
  tag: 'INVENTARIO',
  heading: ['Sabé qué pedir y cuándo,', 'antes de quedarte sin stock.'],
  lead: 'Rentia cruza tu stock con lo que vendés y con lo que tarda en llegarte cada producto. Te dice cuántas unidades pedir y antes de qué día, cuánta plata tenés parada y qué no conviene comprar más.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <InventoryScreen/>,
  vs: {
    title: 'Lo que cambia cuando el stock te dice qué hacer',
    today: ['Mirás las unidades que quedan, pero no cuánto te duran.', 'Pedís cuando ya no queda, y la mercadería tarda un mes.', 'El mismo producto se cuenta dos veces: en tu tienda y en Mercado Libre.', 'No sabés cuánta plata tenés en productos que no se venden.'],
    rentia: ['Cada producto con la fecha en que conviene pedirlo y cuántas unidades.', 'El pedido armado por proveedor, listo para copiar.', 'Tus canales juntos: una sola fila y un solo stock por producto.', 'La plata parada a la vista, y hasta qué precio bajar para no perder.'],
  },
  calc: {
    title: 'Cómo sabe cuánto pedir',
    lead: 'El Sérum vitamina C, que tarda 30 días en llegar, para tener stock por 60 días más:',
    items: [['Vendés por día', '6 u.', '180 en los últimos 30 días'], ['Mientras llega', '180 u.', '30 días × 6'], ['Colchón', '42 u.', '7 días por si se atrasa'], ['Para después', '360 u.', '60 días × 6'], ['Ya tenés', '−\u00a066 u.', 'stock de hoy'], ['Pedí', '516 u.', 'hoy']],
    note: <>Los 66 que quedan <b>alcanzan para 11 días</b> y el pedido tarda 30: por eso es hoy. Si ya hay un pedido o una importación en camino, se descuenta. Es una estimación con tus ventas pasadas, no una promesa.</>,
  },
  features: [
    {
      title: 'El pedido, armado por proveedor.',
      text: 'Rentia junta todo lo que hay que pedir y lo separa por proveedor, en cajas enteras si viene así. ¿No te alcanza la plata? Poné cuánto tenés y arma el pedido con lo más urgente. Lo copiás para WhatsApp y, cuando lo pedís, queda «en camino» y el pago va a tu flujo de caja.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Laboratorio Norte</b><span>Llega el 14 de enero</span></div>
        {([['516 u.', 'Sérum vitamina C', '$\u00a04.747.200'], ['136 u.', 'Tónico exfoliante', '$\u00a01.074.400'], ['Total', 'Se anota en tu flujo de caja', '$\u00a05.821.600']] as const).map(([units, name, value]) => <div key={name} className="pnCostRow"><small>{units}</small><span>{name}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'La plata que tenés dormida.',
      text: 'Cuánto vale tu stock al costo, qué no se vendió en 30 días y de qué tenés para más de 6 meses. Para lo que está parado, Rentia te dice hasta qué precio podés bajarlo sin perder, con tus comisiones y tu envío.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Plata parada y stock de más</b><span>diciembre</span></div>
        {([['Contorno de ojos', 'Podés bajarlo hasta $\u00a011.300 sin perder', '$\u00a0516.200', 'Sin movimiento', 'r'], ['Agua micelar 400 ml', 'Te sobran 570 u.: no compres más', '$\u00a02.964.000', 'Stock de más', 'a']] as const).map(([name, text, value, label, tone]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span><b style={{ fontFamily: 'inherit' }}>{name}</b> <i className={`pnState ${tone}`}>{label}</i><br/><small style={{ fontFamily: 'inherit' }}>{text}</small></span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Combos y packs, sin contar dos veces.',
      text: 'Si vendés el mismo producto en tu tienda y en Mercado Libre, o en un pack de 3, sale todo del mismo stock. Rentia lo detecta, vos lo confirmás y desde ahí cuenta una sola vez. Y si una publicación ofrece más de lo que podés armar, te avisa.',
      visual: <div className="pnCard pnAlert"><AlertTriangle aria-hidden="true"/><div><b>1 publicación ofrece más de lo que tenés</b><small>El Kit hidratación ofrece 90 en Mercado Libre y te alcanza para 66. Ponelo en 66 para no vender algo que no tenés.</small><span>Ver de qué stock sale <ArrowRight aria-hidden="true"/></span></div></div>,
    },
    {
      title: 'Qué mandar a Full y cuándo.',
      text: 'Si usás Full de Mercado Libre o tenés más de un depósito en Tiendanube, ves cuánto hay en cada lugar. Para Full, además, cuánto te dura con tus ventas de Mercado Libre y cuántas unidades conviene mandar.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>En Full te dura</b><span>meta: 30 días</span></div>
        {([['Protector solar FPS 50', '4 días', 'r', 7, 'Mandá 556 a Full'], ['Agua micelar 400 ml', '61 días', 'g', 100, 'Está bien']] as const).map(([name, value, tone, width, todo]) => <div key={name}><div className="pnRoas"><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div><small style={{ color: 'var(--dim)', fontSize: 13 }}>{todo}</small></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Inventario está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y decir cuánto tarda en llegarte la mercadería: uno general y, si querés, uno distinto por producto o proveedor. Viene con 30 días de demora, una semana de colchón y stock para 60 días. Con el costo cargado, además ves todo en plata.'],
    ['¿Junta el stock de todos mis canales?', 'Sí. Si el producto tiene el mismo SKU o un nombre muy parecido, Rentia te pregunta si es el mismo y, cuando lo confirmás, lo muestra en una sola fila con las ventas sumadas.'],
    ['¿Cómo se calculan los días de stock?', 'Dividimos lo que tenés por lo que vendiste por día en los últimos 30 días. Es una estimación con ventas pasadas: si la demanda cambia, cambia también.'],
    ['¿Rentia cambia mi stock o le pide mercadería a mis proveedores?', 'No. Rentia solo lee tu stock: nunca lo modifica en tu tienda ni en Mercado Libre, y no le escribe a nadie. El pedido lo mandás vos.'],
    ['¿Qué pasa con un producto que no vendió nada?', 'Aparece como «Sin movimiento», con la plata que tenés ahí y la fecha de su última venta. No inventamos una duración.'],
    ['¿Lo puedo bajar a Excel?', 'Sí: la lista completa, con lo que conviene pedir de cada producto, y también la planilla del pedido.'],
  ],
  more: ['productos', 'importaciones', 'despachos-mercado-libre'],
  close: { title: 'Pedí a tiempo y no compres de más.', text: 'Conectá tu tienda y en minutos ves qué pedir, cuánto y cuándo.' },
};

const Bar = ({ name, width, tone, value }: { name: string; width: number; tone: 'g' | 'a' | 'r'; value: string }) => <div><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>;
export const inventarioMini: { label: string; visual: ReactNode } = {
  label: 'Stock',
  visual: <><Bar name="Sérum vitamina C" width={14} tone="r" value="11 días"/><Bar name="Protector solar" width={44} tone="a" value="38 días"/><Bar name="Crema niacinamida" width={72} tone="g" value="68 días"/></>,
};
