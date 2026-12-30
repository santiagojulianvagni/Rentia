// Página "Productos y márgenes" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia está revisado
// contra el panel (app/panel/sections/products.tsx, components/panel/product-detail.tsx, lib/product-profit.ts y
// app/panel/sections/costs.tsx): un producto junta sus canales, la publicidad se reparte por producto y es una
// estimación, y el costo vale desde el día que se elige.
import { ArrowRight, ShieldCheck } from 'lucide-react';
import ProductsScreen from './productos-screen';
import type { FeaturePageData } from './types';

export const productosPage: FeaturePageData = {
  slug: 'productos',
  title: 'Ganancia y margen de cada producto de tu tienda',
  description: 'Mirá cuánto te deja cada producto sumando todos tus canales, después de costo, envío, comisión, impuestos y publicidad, y el precio mínimo para no perder.',
  tag: 'PRODUCTOS Y MÁRGENES',
  heading: ['El producto que más vendés', 'no siempre es el que más te deja.'],
  lead: 'Rentia junta lo que vendiste de cada producto en todos tus canales y te dice cuánto te quedó después de costo, envío, comisión, impuestos y publicidad. Así sabés qué empujar, qué precio revisar y qué dejar de promocionar.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <ProductsScreen/>,
  vs: {
    title: 'Lo que cambia cuando lo ves por producto',
    today: ['Mirás lo que más se vende y asumís que es lo que más deja.', 'El mismo producto está en tu tienda y en Mercado Libre, en dos planillas.', 'Un producto sin costo cargado infla la ganancia y no te enterás.', 'Bajás un precio sin saber hasta dónde podés.'],
    rentia: ['Ves lo que te quedó de cada producto, también después de publicidad.', 'Una sola fila por producto, con cada canal por separado al abrirla.', 'Lo que falta cargar queda marcado, a la vista.', 'Cada producto tiene su precio mínimo para no perder, en cada canal.'],
  },
  calc: {
    lead: 'El Sérum vitamina C en noviembre, por cada unidad vendida:',
    items: [['Precio', '$\u00a024.800', 'lo que pagaron'], ['Producto', '−\u00a0$\u00a09.200', 'cargás una vez'], ['Envío y comisión', '−\u00a0$\u00a02.740', 'de cada venta'], ['Impuestos', '−\u00a0$\u00a0740', 'configurás una vez'], ['Publicidad', '−\u00a0$\u00a011.000', 'su parte del mes'], ['Te queda', '$\u00a01.120 (4,5 %)', 'por unidad']],
    note: <>Antes de publicidad deja un 49 %: parece uno de los mejores. Pero sus anuncios vendieron <b>$&nbsp;2,25 por cada $&nbsp;1</b>, y necesita $&nbsp;2,05 para no perder. Está al límite.</>,
  },
  features: [
    {
      title: 'Todos tus canales en una sola fila.',
      text: 'Si vendés el Protector solar en tu tienda y en Mercado Libre, es un solo producto. Al abrirlo ves cada canal por separado: a cuánto lo vendiste de verdad, cuánto te quedó por unidad y el mínimo para no perder.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Protector solar FPS 50</b><span>730 unidades</span></div>
        {([['tiendanube-icon.png', 'Tiendanube', 'Lo vendés a $\u00a016.900 · mínimo $\u00a011.937', '$\u00a08.139'], ['mercado-libre-icon.png', 'Mercado Libre', 'Lo vendés a $\u00a014.900 · mínimo $\u00a014.274', '$\u00a01.145']] as const).map(([logo, name, text, value]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: '24px minmax(0,1fr) auto', alignItems: 'center' }}><img src={`/brands/${logo}`} alt="" width={22} height={22} style={{ objectFit: 'contain' }}/><span><b style={{ display: 'block', fontFamily: 'inherit' }}>{name}</b><small style={{ fontFamily: 'inherit' }}>{text}</small></span><b>{value}</b></div>)}
        <small className="pnNote">Lo que te quedó por unidad, después de publicidad.</small>
      </div>,
    },
    {
      title: 'Qué cambió, y por qué.',
      text: 'Cada producto se compara con el período anterior y Rentia te dice el motivo: vendiste menos unidades, lo vendiste más barato, te salió más caro o gastaste más en publicidad. En plata, no en porcentajes sueltos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Contra octubre</b><span>lo que te quedó</span></div>
        {([['Crema niacinamida', 'Vendiste más unidades', '+ $\u00a0386.000', '#6ee7a8'], ['Protector solar FPS 50', 'Más envío por unidad', '−\u00a0$\u00a0214.000', '#ff98a4'], ['Sérum vitamina C', 'Gastaste más en publicidad', '−\u00a0$\u00a0640.000', '#ff98a4']] as const).map(([name, why, value, color]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{name}<br/><small style={{ fontFamily: 'inherit' }}>{why}</small></span><b style={{ color }}>{value}</b></div>)}
      </div>,
    },
    {
      title: 'El costo, una vez y desde el día que cambió.',
      text: 'Si ya lo tenés en Tiendanube o Shopify, Rentia lo trae solo. Si no, lo cargás una vez y sirve para todos tus canales, en pesos o en dólares. Cuando tu proveedor aumenta, elegís desde qué día vale: las ventas de antes quedan como estaban.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Costo de productos</b><span>38 de 42 cargados</span></div><div className="pnProgress"><i style={{ width: '90%' }}/></div>
        {([['CN-01', 'Crema niacinamida', '$\u00a06.800', true], ['SV-30', 'Sérum vitamina C · desde el 1 de noviembre', '$\u00a09.200', true], ['KH-03', 'Kit hidratación', 'Falta cargar', false]] as const).map(([sku, name, cost, ok]) => <div key={sku} className="pnCostRow"><small>{sku}</small><span>{name}</span><b className={ok ? '' : 'miss'}>{cost}</b></div>)}
      </div>,
    },
    {
      title: 'Lo que falta, siempre a la vista.',
      text: 'Si un producto no tiene costo o una comisión todavía no llegó, te lo marcamos. Nunca te mostramos un número más lindo de lo que es.',
      visual: <div className="pnCard pnAlert"><ShieldCheck aria-hidden="true"/><div><b>4 productos sin costo</b><small>La ganancia de 61 ventas de noviembre es provisoria. Cargá los costos para cerrarla.</small><span>Cargar costos <ArrowRight aria-hidden="true"/></span></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Productos y márgenes está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y cargar el costo de cada producto una vez. Precio, envío y comisiones llegan de cada venta. También podés subir todos los costos juntos desde un Excel.'],
    ['¿Qué pasa si no cargué el costo de un producto?', 'Queda marcado como «Falta su costo» y te avisamos que en realidad te queda menos. Nunca lo escondemos en el total.'],
    ['¿Puedo ver variantes, como talle o color?', 'Sí. Cada variante tiene su SKU, su costo y sus ventas.'],
    ['¿Cómo se reparte la publicidad entre los productos?', 'Si una campaña nombra un producto, su gasto va a ese producto. El resto se reparte según cuánto vendió cada uno, y la publicidad de Mercado Libre va solo a lo que vendés ahí. Es una estimación: también podés ver cada producto antes de publicidad.'],
    ['¿Mis datos están seguros?', 'Rentia lee tus datos; no cambia productos, precios, stock ni campañas. Las conexiones van cifradas y cada tienda ve solo lo suyo.'],
  ],
  more: ['inventario', 'publicidad', 'simulador-de-precio'],
  close: { title: 'Dejá de adivinar qué producto te conviene.', text: 'Conectá tu tienda y en minutos ves la ganancia real de cada producto.' },
};
