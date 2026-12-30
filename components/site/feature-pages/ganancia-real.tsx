// Página "Ganancia real" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel (30/12/2026): app/panel/sections/orders.tsx y quality.tsx;
// components/panel/order-detail.tsx, order-review.tsx y mercado-pago.tsx; lib/order-list.ts (reparto de la
// publicidad) y lib/cost-engine.ts (de dónde sale cada costo). Cada venta muestra lo que dejó antes de publicidad,
// su parte de publicidad y lo que quedó; los gastos fijos se restan una sola vez del total del mes.
import type { ReactNode } from 'react';
import GananciaRealScreen from './ganancia-real-screen';
import type { FeaturePageData } from './types';

const row = { gridTemplateColumns: '78px minmax(0,1fr) auto' };

export const gananciaRealPage: FeaturePageData = {
  slug: 'ganancia-real',
  title: 'Ganancia real de cada venta de tu tienda',
  description: 'Mirá cuánto te queda de cada venta después de producto, envío, comisión, impuestos y publicidad, y la ganancia del mes después de tus gastos fijos.',
  tag: 'GANANCIA REAL',
  heading: ['Tus ventas no son tu ganancia.', 'Mirá lo que te queda de cada una.'],
  lead: 'Rentia arma la cuenta de cada venta con su envío, su comisión, el costo de lo que vendiste y su parte de la publicidad. Después resta tus gastos fijos y te muestra la ganancia del mes. Si falta un dato, te lo dice.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <GananciaRealScreen/>,
  vs: {
    title: 'Lo que cambia cuando lo ves venta por venta',
    today: ['Mirás la facturación y calculás la ganancia "a ojo" a fin de mes.', 'El envío y la comisión de cada venta se pierden en un promedio.', 'Una venta en cuotas con envío gratis puede perder plata y no te enterás.', 'Si te falta un costo, la planilla igual te da un número lindo.'],
    rentia: ['Ves cuánto te dejó cada venta, con su parte de publicidad.', 'El envío y la comisión son los reales cuando la plataforma los informa.', 'Con un toque ves solo las que perdieron plata, y por qué.', 'Lo que falta queda marcado y la ganancia figura como provisoria.'],
  },
  calc: {
    lead: 'Una venta de 2 protectores solares en Mercado Libre, de punta a punta:',
    items: [['Venta', '$\u00a029.800', 'dos unidades'], ['Productos', '−\u00a0$\u00a014.600', 'el costo que cargaste'], ['Envío', '−\u00a0$\u00a04.300', 'informado por Mercado Libre'], ['Comisión', '−\u00a0$\u00a04.470', 'informada por Mercado Libre'], ['Impuestos', '−\u00a0$\u00a0894', '3 % de la venta'], ['Te queda', '$\u00a05.536 (18,6 %)', 'antes de publicidad']],
    note: <>Después se resta su parte de publicidad. Ese día gastaste $&nbsp;12.400 en Mercado Ads y hubo 5 ventas de Mercado Libre: son $&nbsp;2.480 cada una, y a esta <b>le quedaron $&nbsp;3.056</b>. Los gastos fijos, como alquiler o sueldos, se restan una sola vez del total del mes.</>,
  },
  features: [
    {
      title: 'La comisión real, no un porcentaje a ojo.',
      text: 'Rentia usa lo que te cobraron de verdad cuando Tiendanube o Mercado Libre lo informan. Y si conectás tu Mercado Pago, lo que te descontó en cada cobro. Mientras el dato real no llega, usa lo que te cobraron en ventas parecidas y lo marca como estimado.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Venta #10511 · Crema niacinamida</b><span>$&nbsp;21.500</span></div>
        {([['Productos', 'El costo que cargaste', '−\u00a0$\u00a06.800'], ['Envío', 'El real', '−\u00a0$\u00a03.900'], ['Comisión', 'Estimada: falta la real de Pago Nube', '−\u00a0$\u00a01.090'], ['Impuestos', '3 % de la venta', '−\u00a0$\u00a0645'], ['Queda', 'Antes de publicidad', '$\u00a09.065']] as const).map(([label, source, value]) => <div key={label} className="pnCostRow" style={row}><small>{label}</small><span>{source}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'La publicidad también entra en la cuenta.',
      text: 'Lo que gastaste cada día va a las ventas de ese día que pudieron venir de un anuncio. Quien ya te había comprado y no entró por uno no carga nada. Si preferís, lo repartís igual para todas, según el precio, o solo a las que llegaron por un anuncio. El total no cambia: es lo que gastaste en Meta, Google, TikTok y Mercado Libre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Venta #10482 · $&nbsp;46.300</b><span>llegó por un anuncio de Meta</span></div>
        {([['Antes de publicidad', '', '$\u00a022.831'], ['Según el día', '−\u00a0$\u00a09.240', '$\u00a013.591'], ['Igual para todas', '−\u00a0$\u00a07.527', '$\u00a015.304'], ['Según el precio', '−\u00a0$\u00a09.821', '$\u00a013.010'], ['Solo si llegó por un anuncio', '−\u00a0$\u00a012.000', '$\u00a010.831']] as const).map(([label, ads, value]) => <div key={label} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}><span>{label}</span><small>{ads}</small><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Devoluciones: la pérdida real, no un cero.',
      text: 'Una venta devuelta deja de sumar, pero capaz perdiste el producto o el envío. Le decís a Rentia si el producto lo tenés vos o lo perdiste, y qué cargos no te devolvieron. Esa pérdida se resta de tu ganancia. Sirve en Tiendanube, Shopify y Mercado Libre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>¿Qué pasó con el producto?</b><span>venta de $&nbsp;14.900</span></div>
        {([['Lo tengo yo', 'Perdiste solo el envío', '−\u00a0$\u00a03.900'], ['Lo perdí', 'Producto $\u00a07.300 y envío $\u00a03.900', '−\u00a0$\u00a011.200']] as const).map(([label, text, value]) => <div key={label} className="pnCostRow" style={{ gridTemplateColumns: '86px minmax(0,1fr) auto' }}><small>{label}</small><span>{text}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Lo que falta no se disfraza.',
      text: 'En Calidad de datos ves qué falta, primero lo que más cambia tu ganancia, y cerca de cuánto quedaría con todo completo. También de dónde sale cada costo: cuántas ventas tienen el dato real y cuántas una estimación.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>De dónde sale cada costo</b><span>412 ventas de noviembre</span></div><div className="pnProgress"><i style={{ width: '97%' }}/></div>
        {([['Producto', '398 con su costo cargado', '14 sin el dato'], ['Envío', '371 con el costo real', '41 estimadas'], ['Comisión', '384 con lo que te cobraron', '28 estimadas'], ['Impuestos', '3 % por venta', '']] as const).map(([name, real, rest]) => <div key={name} className="pnCostRow" style={row}><small>{name}</small><span>{real}</span><b style={{ color: 'var(--amber)', fontFamily: 'inherit', fontSize: 12.5 }}>{rest}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Ganancia real está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y cargar el costo de cada producto (si ya lo tenés en Tiendanube o Shopify, se trae solo). En «Envíos, impuestos y gastos» cargás tus impuestos, lo que gastás en cada venta, como la caja o la bolsa, y tus gastos del mes, como alquiler o sueldos.'],
    ['¿Las comisiones son las reales?', 'En Mercado Libre, sí: es lo que informa por cada venta. En Tiendanube con Pago Nube, también; si el dato todavía no llegó, usamos lo que Pago Nube ya te cobró por ese medio y esas cuotas, y lo marcamos como estimado. Si vendés en Tiendanube y cobrás con Mercado Pago, lo conectás y entra lo que te descontó cada cobro. En Shopify usamos el porcentaje que cargues o tu promedio. Si no hay ningún dato, te lo marcamos.'],
    ['¿La ganancia de cada venta incluye la publicidad?', 'Sí. Ves lo que dejó antes de publicidad y lo que quedó después. Cómo repartirla lo elegís vos, y el total siempre es lo que gastaste. Si vendés con suscripciones en Tiendanube, la publicidad va solo a la primera compra: en las renovaciones, a ese cliente ya lo habías ganado.'],
    ['¿Qué pasa si me sube un costo?', 'Cargás el costo nuevo y elegís desde qué día vale. Las ventas anteriores quedan con el que tenían, así tus meses cerrados no cambian. Con los envíos, los impuestos y los gastos es igual.'],
    ['¿Qué pasa con las ventas sin cobrar o devueltas?', 'Las que todavía no se cobraron o se cancelaron no suman. Una devuelta deja de contar como venta y queda por cerrar: nos decís qué pasó con el producto y qué cargos no te devolvieron, y Rentia resta esa pérdida. No le devuelve plata a nadie.'],
    ['¿Rentia cambia algo en mi tienda?', 'No cambia productos, precios, stock ni campañas: Rentia lee tus ventas y tus cuentas de publicidad. Tampoco reemplaza a tu contador; es una lectura para decidir mejor.'],
  ],
  more: ['estado-de-resultados', 'flujo-de-caja', 'productos'],
  close: { title: 'Dejá de mirar solo la facturación.', text: 'Conectá tu tienda y en minutos ves cuánto te queda de cada venta.' },
};

// Mini pantalla para las tarjetas de "Seguí explorando" de otras páginas. Datos ilustrativos.
export const gananciaRealMini: { label: string; visual: ReactNode } = {
  label: 'Ganancia por venta',
  visual: <><div className="pnBig">−&nbsp;$&nbsp;2.827</div><small>en una venta de $&nbsp;9.900 con envío gratis y 6 cuotas</small></>,
};
