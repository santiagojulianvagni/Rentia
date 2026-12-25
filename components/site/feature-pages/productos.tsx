// Página "Productos y márgenes" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel (la ganancia por producto es antes de publicidad).
import { ArrowRight, ShieldCheck } from 'lucide-react';
import ProductsScreen from './productos-screen';
import type { FeaturePageData } from './types';

export const productosPage: FeaturePageData = {
  slug: 'productos',
  title: 'Ganancia y margen de cada producto de tu tienda',
  description: 'Mirá cuánto te queda de cada producto y de cada venta, después de costo, envío, comisión e impuestos, y cuánta publicidad aguanta cada uno.',
  tag: 'PRODUCTOS Y MÁRGENES',
  heading: ['El producto que más vendés', 'no siempre es el que más te deja.'],
  lead: 'Rentia te muestra cuánto te queda de cada producto y de cada venta, después de costo, envío, comisión e impuestos, y cuánta publicidad aguanta cada uno. Así sabés qué empujar, qué revisar y qué dejar de promocionar.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <ProductsScreen/>,
  vs: {
    title: 'Lo que cambia cuando lo ves por producto',
    today: ['Mirás lo que más se vende y asumís que es lo que más deja.', 'El costo de envío y la comisión se reparten "a ojo".', 'Un producto sin costo cargado infla la ganancia y no te enterás.', 'Promocionás sin saber cuánta publicidad aguanta cada producto.'],
    rentia: ['Ves la ganancia real de cada producto y de cada venta.', 'Envío, comisión e impuestos salen de cada orden, no de un promedio.', 'Lo que falta cargar queda marcado y la ganancia figura como provisoria.', 'Cada producto tiene su ROAS de equilibrio: sabés hasta dónde invertir.'],
  },
  calc: {
    lead: 'Una venta del Sérum vitamina C, de punta a punta:',
    items: [['Precio', '$\u00a024.800', 'de la orden'], ['Producto', '−\u00a0$\u00a09.200', 'cargás una vez'], ['Envío', '−\u00a0$\u00a01.500', 'de la orden'], ['Comisión', '−\u00a0$\u00a01.240', 'de la orden'], ['Impuestos', '−\u00a0$\u00a0740', 'configurás una vez'], ['Te queda', '$\u00a012.120 (49 %)', 'antes de publicidad']],
    note: <>Con ese margen, el Sérum necesita vender <b>2 pesos por cada peso de publicidad</b> para no perder plata. Si tus anuncios venden más, ganás; si venden menos, perdés.</>,
  },
  features: [
    {
      title: 'El costo de cada producto, una sola vez.',
      text: 'Si ya lo tenés cargado en Tiendanube o Shopify, Rentia lo trae solo. Si no, lo cargás una vez por SKU y sirve para todos tus canales. Rentia te muestra cuántos te faltan.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Costo de productos</b><span>38 de 42 cargados</span></div><div className="pnProgress"><i style={{ width: '90%' }}/></div>
        {([['CN-01', 'Crema niacinamida', '$\u00a06.800', true], ['SV-30', 'Sérum vitamina C', '$\u00a09.200', true], ['KH-03', 'Kit hidratación', 'Falta cargar', false]] as const).map(([sku, name, cost, ok]) => <div key={sku} className="pnCostRow"><small>{sku}</small><span>{name}</span><b className={ok ? '' : 'miss'}>{cost}</b></div>)}
      </div>,
    },
    {
      title: 'Hasta dónde invertir en cada producto.',
      text: 'Cada producto tiene su ROAS de equilibrio: lo mínimo que tiene que vender por cada peso de publicidad para no perder plata. Cuanto más bajo, más publicidad aguanta. Promocioná primero esos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>ROAS de equilibrio</b><span>por producto</span></div>
        {([['Crema niacinamida', '1,9x', 'g', 84], ['Sérum vitamina C', '2,0x', 'g', 80], ['Protector solar FPS 50', '6,5x', 'a', 30], ['Agua micelar 400 ml', '32x', 'r', 6]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Lo que falta, siempre a la vista.',
      text: 'Si un producto no tiene costo o una comisión todavía no llegó, la ganancia aparece como provisoria. Nunca te mostramos un número más lindo de lo que es.',
      visual: <div className="pnCard pnAlert"><ShieldCheck aria-hidden="true"/><div><b>4 productos sin costo</b><small>La ganancia de 61 órdenes de noviembre es provisoria. Cargá los costos para cerrarla.</small><span>Cargar costos <ArrowRight aria-hidden="true"/></span></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Productos y márgenes está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y cargar el costo de cada producto una vez. Precio, envío y comisiones llegan de cada orden.'],
    ['¿Qué pasa si no cargué el costo de un producto?', 'Lo marcamos como "falta el costo" y su ganancia queda provisoria, a la vista. Nunca lo escondemos en el total.'],
    ['¿Puedo ver variantes, como talle o color?', 'Sí. Cada variante tiene su SKU, su costo y sus ventas.'],
    ['¿La ganancia por producto incluye la publicidad?', 'No: se muestra antes de publicidad, porque un anuncio no siempre se puede asignar a un solo producto. Para eso cada producto tiene su ROAS de equilibrio: cuánto tiene que vender por cada peso de publicidad para no perder plata.'],
    ['¿Mis datos están seguros?', 'Rentia lee tus datos; no cambia productos, precios, stock ni campañas. Las conexiones van cifradas y cada tienda ve solo lo suyo.'],
  ],
  more: ['inventario', 'publicidad', 'simulador-de-precio'],
  close: { title: 'Dejá de adivinar qué producto te conviene.', text: 'Conectá tu tienda y en minutos ves la ganancia real de cada producto.' },
};
