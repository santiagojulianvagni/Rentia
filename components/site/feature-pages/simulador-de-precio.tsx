// Página "Simulador de precio" con la plantilla nueva. Los números y tarifas son ilustrativos; lo que dice
// de Rentia está revisado contra el panel: pestaña «Cambiar un precio» de Simuladores
// (components/panel/price-simulator.tsx), con la lista de publicaciones que pierden plata
// (meli-losing-listings.tsx), el simulador de Mercado Libre con tarifas pedidas en el momento
// (meli-price-simulator.tsx) y el de la tienda online con sus comisiones reales (store-price-simulator.tsx).
// La regla de envío gratis y las tarifas se revisan todos los días (lib/meli-shipping-rule.ts,
// server/meli-listing-watch.ts). Calcula una unidad y no cambia nada en la publicación.
import type { ReactNode } from 'react';
import PriceSimulatorScreen from './simulador-de-precio-screen';
import type { FeaturePageData } from './types';

const Line = ({ label, value, tone }: { label: string; value: string; tone?: 'miss' }) => <div className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{label}</span><b className={tone}>{value}</b></div>;

export const simuladorDePrecioPage: FeaturePageData = {
  slug: 'simulador-de-precio',
  title: 'Simulador de precio para Mercado Libre, Tiendanube y Shopify',
  description: 'Probá otro precio en Mercado Libre, Tiendanube o Shopify y mirá cuánto te queda por venta y cuánto tenés que vender para ganar lo mismo. Y encontrá las publicaciones que te hacen perder plata.',
  tag: 'SIMULADOR DE PRECIO',
  heading: ['Antes de cambiar un precio,', 'mirá cuánto te queda.'],
  lead: 'Elegí un producto de Mercado Libre, Tiendanube o Shopify y probá otro precio. Rentia te muestra cuánto te queda por venta y cuánto tenés que vender para ganar lo mismo. Sin tocar tu tienda.',
  worksWith: ['mercadolibre', 'tiendanube', 'shopify'],
  screen: <PriceSimulatorScreen/>,
  vs: {
    title: 'Lo que cambia cuando simulás antes',
    today: ['Subís el precio y no sabés cuánto se llevan las comisiones de la diferencia.', 'No sabés cuántas ventas podés perder sin ganar menos.', 'Cruzás el monto de envío gratis obligatorio sin darte cuenta.', 'Una publicación pierde plata y te enterás tarde.'],
    rentia: ['Ves cuánto te queda de más o de menos por cada venta.', 'Te dice cuánto tenés que vender para ganar lo mismo.', 'Te avisa cuando un precio cruza el monto de envío gratis.', 'Las publicaciones que pierden plata aparecen primero.'],
  },
  calc: {
    lead: 'El pack de Protector solar a $\u00a032.999 en Mercado Libre, sin envío gratis (tarifas de ejemplo):',
    items: [['Precio', '$\u00a032.999', 'el que probás'], ['Cargo por venta', '−\u00a0$\u00a04.620', '14 %, de Mercado Libre'], ['Costo fijo', '−\u00a0$\u00a02.810', 'de Mercado Libre'], ['Impuestos', '−\u00a0$\u00a01.155', '3,5 % · el que cargaste'], ['Producto', '−\u00a0$\u00a014.600', 'cargás una vez'], ['Te queda', '$\u00a09.814 (29,7 %)', 'por venta']],
    note: <>A $&nbsp;33.400 el envío gratis es obligatorio: pagás $&nbsp;5.400 de envío y no hay costo fijo, así que te quedan $&nbsp;7.555. Bajando $&nbsp;401, <b>te quedan $&nbsp;2.259 más por venta</b>: podés vender hasta 23 % menos y ganar lo mismo.</>,
  },
  features: [
    {
      title: 'Las publicaciones que te hacen perder plata.',
      text: 'Rentia revisa cada publicación de Mercado Libre con lo que te cobraron de verdad en los últimos 60 días. Primero ves las que pierden y las que están al límite. Abrís una y te dice el precio mínimo para no perder. Si querés, te avisa por mail cuando una pasa a perder plata o Mercado Libre le cambia la tarifa.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Agua micelar 400 ml · $&nbsp;9.900</b><i className="pnState r">Pierde plata</i></div>
        <Line label="Te queda por venta" value="−&nbsp;$&nbsp;748"/><Line label="Perdiste en 305 ventas" value="−&nbsp;$&nbsp;228.140"/><Line label="Precio mínimo sin perder" value="$&nbsp;10.810"/>
      </div>,
    },
    {
      title: 'Cuánto tenés que vender para ganar lo mismo.',
      text: 'Si subís el precio, te dice cuántas ventas podés perder sin ganar menos. Si lo bajás, cuántas más necesitás. Sirve para Mercado Libre y también para Tiendanube y Shopify, donde usa las comisiones y el envío de tus ventas y podés elegir cómo te pagan.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Sérum vitamina C · Tiendanube</b><span>+10 % de precio</span></div>
        <Line label="Le subís al precio" value="+ $&nbsp;2.480"/><Line label="Te quedan de más por venta" value="+ $&nbsp;2.232"/><Line label="Podés vender hasta" value="20 % menos"/><Line label="Vendiste 142: ganás lo mismo con" value="114"/>
      </div>,
    },
    {
      title: 'El envío gratis obligatorio, siempre a la vista.',
      text: 'Desde $\u00a033.000, Mercado Libre obliga a ofrecer envío gratis y lo pagás vos. El simulador te avisa cuando un precio cruza ese monto. Revisamos la regla todos los días y, si Mercado Libre la cambia, te avisamos en el panel.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Mismo producto, dos precios</b><span>te queda por venta</span></div>
        {([['$\u00a033.400 · envío gratis obligatorio', '$\u00a07.555', 'a', 58], ['$\u00a032.999 · paga el comprador', '$\u00a09.814', 'g', 76]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) auto' }}><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: '¿Clásica o Premium? Mirá las dos.',
      text: 'Probá la misma publicación como Clásica y como Premium y compará cuánto te queda. Clásica cobra menos comisión, pero no ofrece cuotas sin interés. Las tarifas se las pedimos a Mercado Libre en el momento, para tu publicación y ese precio.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Sérum vitamina C · $&nbsp;24.800</b><span>te queda por venta</span></div>
        <Line label="Premium (la de hoy)" value="$&nbsp;5.240"/><Line label="Clásica" value="$&nbsp;8.960"/><Line label="Como Clásica te quedan de más" value="+ $&nbsp;3.720"/>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El Simulador de precio está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Solo conectar Mercado Libre o tu tienda. El costo del producto es el que cargaste en Rentia; si falta, lo escribís para probar. Los impuestos también son los que cargaste: si no lo hiciste, te avisa y podés ver la cuenta con un porcentaje de ejemplo.'],
    ['¿Cambia el precio de mi publicación?', 'No. Simular no cambia nada en tu tienda ni en Mercado Libre. Si te convence un precio, lo cambiás vos.'],
    ['¿Sirve para Tiendanube y Shopify?', 'Sí. Usa las comisiones y el envío promedio de tus ventas de los últimos 60 días en ese canal, así que necesitás haber vendido en ese tiempo. Para un producto o combo que todavía no vendés, está el Simulador de lanzamiento.'],
    ['¿Tiene en cuenta si vendo más o menos con otro precio?', 'Te dice cuántas ventas necesitás con el precio nuevo para ganar lo mismo que hoy, sin contar la publicidad. No adivina cuántas vas a vender: eso lo evaluás vos.'],
    ['¿Puedo comparar Clásica con Premium?', 'Sí. Elegís el tipo de publicación para el precio nuevo y ves las dos cuentas lado a lado. Tu publicación no cambia.'],
    ['¿De dónde salen las tarifas de Mercado Libre?', 'De Mercado Libre, en el momento: el cargo por venta, el costo fijo y el envío para tu publicación y el precio que probás. Si no puede darnos el envío, lo contamos en cero y te lo decimos.'],
    ['¿Cómo me avisa si una publicación empieza a perder?', 'Prendés «Avisame», para todas o solo para las que elijas, y te llega un mail si una publicación pasa a perder plata o si Mercado Libre cambia su tarifa.'],
  ],
  more: ['productos', 'simulador-de-lanzamiento', 'despachos-mercado-libre'],
  close: { title: 'Probá el precio antes de cambiarlo.', text: 'Conectá tu tienda o Mercado Libre y mirá cuánto te queda de verdad.' },
};

export const simuladorDePrecioMini: { label: string; visual: ReactNode } = {
  label: 'Cambiar un precio',
  visual: <><div className="pnBig">+ $&nbsp;2.259</div><small>por venta si bajás el pack de $&nbsp;33.400 a $&nbsp;32.999 y el envío lo paga el comprador</small></>,
};
