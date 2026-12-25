// Página "Simulador de precio" con la plantilla nueva. Los números y tarifas son ilustrativos; lo
// que dice de Rentia está revisado contra el panel: solo publicaciones de Mercado Libre, tarifas que
// da Mercado Libre en el momento para cada precio (con el tipo de publicación y la logística que ya
// tiene), monto de envío gratis obligatorio revisado todos los días, impuestos de tus ventas de
// Mercado Libre de los últimos 60 días. Calcula una unidad y no cambia nada en la publicación.
import type { ReactNode } from 'react';
import PriceSimulatorScreen from './simulador-de-precio-screen';
import type { FeaturePageData } from './types';

const Line = ({ label, value, tone }: { label: string; value: string; tone?: 'miss' }) => <div className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{label}</span><b className={tone}>{value}</b></div>;

export const simuladorDePrecioPage: FeaturePageData = {
  slug: 'simulador-de-precio',
  title: 'Simulador de precio para Mercado Libre, con tarifas reales',
  description: 'Probá otro precio en una publicación de Mercado Libre y mirá cuánto te queda de verdad: comisión, costo fijo y envío que da Mercado Libre para ese precio, impuestos y costo del producto.',
  tag: 'SIMULADOR DE PRECIO · MERCADO LIBRE',
  heading: ['Antes de cambiar un precio,', 'mirá cuánto te queda.'],
  lead: 'Elegí una publicación de Mercado Libre, probá otro precio y Rentia te muestra cuánto te queda por venta, con la comisión, el costo fijo y el envío que da Mercado Libre para ese precio. Sin tocar tu publicación.',
  worksWith: ['mercadolibre'],
  screen: <PriceSimulatorScreen/>,
  vs: {
    title: 'Lo que cambia cuando simulás antes',
    today: ['Subís el precio y no sabés cuánto se lleva Mercado Libre de la diferencia.', 'Calculás la comisión con un porcentaje viejo.', 'Cruzás el monto de envío gratis obligatorio sin darte cuenta.', 'Mirás la comisión, pero no lo que te queda después del producto.'],
    rentia: ['Ves cuánto te queda de más o de menos por cada venta.', 'Las tarifas se las pedimos a Mercado Libre para ese precio.', 'Te avisamos cuando un precio cruza el monto de envío gratis.', 'Llegás hasta tu ganancia real, con impuestos y costo del producto.'],
  },
  calc: {
    lead: 'El pack de Protector solar a $\u00a032.999, sin envío gratis (tarifas de ejemplo):',
    items: [['Precio', '$\u00a032.999', 'el que probás'], ['Cargo por venta', '−\u00a0$\u00a04.620', '14 %, de Mercado Libre'], ['Costo fijo', '−\u00a0$\u00a02.810', 'de Mercado Libre'], ['Impuestos', '−\u00a0$\u00a01.155', 'de tus ventas'], ['Producto', '−\u00a0$\u00a014.600', 'cargás una vez'], ['Te queda', '$\u00a09.814 (29,7 %)', 'por venta']],
    note: <>A $&nbsp;33.400 el envío gratis es obligatorio: pagás $&nbsp;5.400 de envío y no hay costo fijo, así que te quedan $&nbsp;7.555. Bajando $&nbsp;401, <b>te quedan $&nbsp;2.259 más por venta</b>, si tus compradores aceptan pagar el envío.</>,
  },
  features: [
    {
      title: 'Las tarifas de Mercado Libre, para cada precio.',
      text: 'Para cada precio que probás, Rentia le pide a Mercado Libre el cargo por venta, el costo fijo y el envío, con el tipo de publicación y la logística que ya tiene. Si Mercado Libre cambia sus tarifas, el cálculo cambia solo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Pack Protector solar · $&nbsp;32.999</b><span>Clásica</span></div>
        <Line label="Cargo por venta (14 %)" value="−&nbsp;$&nbsp;4.620"/><Line label="Costo fijo por unidad" value="−&nbsp;$&nbsp;2.810"/><Line label="Envío" value="Lo paga el comprador" tone="miss"/>
      </div>,
    },
    {
      title: 'El envío gratis obligatorio, siempre a la vista.',
      text: 'Desde $\u00a033.000, Mercado Libre obliga a ofrecer envío gratis y lo pagás vos. El simulador te avisa cuando un precio cruza ese monto. Revisamos la regla todos los días y, si Mercado Libre la cambia, te avisamos en el panel.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Mismo producto, dos precios</b><span>te queda por venta</span></div>
        {([['$\u00a033.400 · envío gratis obligatorio', '$\u00a07.555', 'a', 58], ['$\u00a032.999 · paga el comprador', '$\u00a09.814', 'g', 76]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas" style={{ gridTemplateColumns: 'minmax(0,1.4fr) 1fr auto' }}><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Hasta tu ganancia real, no solo la comisión.',
      text: 'Al resultado le restamos el costo del producto que cargaste en Rentia y los impuestos y otros costos variables de tus ventas de Mercado Libre de los últimos 60 días. Si cobrás más pero te queda menos, te lo decimos con todas las letras.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Sérum vitamina C · Premium</b><span>+10 % de precio</span></div>
        <Line label="Le subís al precio" value="+ $&nbsp;2.480"/><Line label="Mercado Libre e impuestos se llevan" value="−&nbsp;$&nbsp;1.316"/><Line label="Te quedan de más por venta" value="+ $&nbsp;1.164"/>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El Simulador de precio está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Solo conectar Mercado Libre. El costo del producto sale del que cargaste en Rentia; si falta, lo escribís en el simulador para probar. Los impuestos salen de tus ventas de Mercado Libre de los últimos 60 días.'],
    ['¿Cambia el precio de mi publicación?', 'No. Rentia solo consulta tarifas: simular no cambia nada en Mercado Libre. Si te convence un precio, lo cambiás vos en tu publicación.'],
    ['¿Sirve para Tiendanube o Shopify?', 'No, es solo para publicaciones de Mercado Libre. Para pensar el precio de un producto o combo nuevo en cualquiera de tus canales, está el Simulador de lanzamiento.'],
    ['¿Tiene en cuenta si vendo más o menos con otro precio?', 'No. Te dice cuánto te queda por cada venta de una unidad. Si con un precio más alto o sin envío gratis vendés menos, eso lo evaluás vos.'],
    ['¿Puedo comparar Clásica contra Premium?', 'No. El simulador usa el tipo de publicación y la logística que ya tiene tu publicación. Si Mercado Libre no puede cotizar el envío, lo contamos en cero y te lo avisamos.'],
  ],
  more: ['productos', 'simulador-de-lanzamiento', 'despachos-mercado-libre'],
  close: { title: 'Probá el precio antes de cambiarlo.', text: 'Conectá Mercado Libre y simulá cuánto te queda con las tarifas de verdad.' },
};

export const simuladorDePrecioMini: { label: string; visual: ReactNode } = {
  label: 'Precio en Mercado Libre',
  visual: <><div className="pnBig">+ $&nbsp;2.259</div><small>por venta si bajás el pack de $&nbsp;33.400 a $&nbsp;32.999 y el envío lo paga el comprador</small></>,
};
