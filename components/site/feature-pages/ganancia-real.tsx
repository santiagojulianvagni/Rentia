// Página "Ganancia real" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel: la ganancia de cada orden es antes de publicidad, y la publicidad y
// los gastos fijos se restan una sola vez del total del período.
import type { ReactNode } from 'react';
import GananciaRealScreen from './ganancia-real-screen';
import type { FeaturePageData } from './types';

export const gananciaRealPage: FeaturePageData = {
  slug: 'ganancia-real',
  title: 'Ganancia real de cada venta de tu tienda',
  description: 'Mirá cuánto te queda de cada orden después de producto, envío, comisión e impuestos, y la ganancia neta del mes después de publicidad y gastos fijos.',
  tag: 'GANANCIA REAL',
  heading: ['Tus ventas no son tu ganancia.', 'Mirá lo que te queda de cada una.'],
  lead: 'Rentia arma la cuenta de cada orden con su envío, su comisión y el costo de lo que vendiste, y después resta la publicidad y tus gastos fijos para mostrarte la ganancia neta del mes. Si falta un dato, te lo dice.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <GananciaRealScreen/>,
  vs: {
    title: 'Lo que cambia cuando lo ves orden por orden',
    today: ['Mirás la facturación y calculás la ganancia "a ojo" a fin de mes.', 'El envío y la comisión de cada venta se pierden en un promedio.', 'Una venta en cuotas con envío gratis puede perder plata y no te enterás.', 'Si te falta un costo, la planilla igual te da un número lindo.'],
    rentia: ['Ves la ganancia de cada orden, venta por venta.', 'Envío y comisión salen de cada orden cuando la plataforma los informa.', 'Las órdenes que pierden plata aparecen con su cuenta completa.', 'Lo que falta queda marcado y la ganancia figura como provisoria.'],
  },
  calc: {
    lead: 'Una venta de 2 protectores solares en Mercado Libre, de punta a punta:',
    items: [['Venta', '$\u00a029.800', 'de la orden'], ['Productos', '−\u00a0$\u00a014.600', 'cargás una vez'], ['Envío', '−\u00a0$\u00a04.300', 'informado por Mercado Libre'], ['Comisión', '−\u00a0$\u00a04.470', 'informada por Mercado Libre'], ['Impuestos', '−\u00a0$\u00a0894', 'configurás una vez'], ['Te queda', '$\u00a05.536 (18,6 %)', 'antes de publicidad']],
    note: <>La publicidad y los gastos fijos, como alquiler o sueldos, <b>se restan una sola vez del total del mes</b>, no de cada orden. Así ves la ganancia neta sin inventar cuánta publicidad le toca a cada venta.</>,
  },
  features: [
    {
      title: 'Cada costo dice de dónde sale.',
      text: 'En cada orden ves si el envío y la comisión los informó la plataforma, si salen de tu configuración o si son una estimación. Cuando Tiendanube todavía no informó el cargo de un pago con Pago Nube en una cuota, lo calculamos con la tarifa pública de tu plan, lo marcamos como estimado y la ganancia queda provisoria hasta que llegue el cargo real.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Orden #10511 · Crema niacinamida</b><span><i className="pnState p">Estimada</i></span></div>
        {([['Producto', 'Costo cargado por SKU', '−\u00a0$\u00a06.800'], ['Envío', 'Real, de la orden', '−\u00a0$\u00a03.900'], ['Comisión', 'Tarifa pública de Pago Nube', '−\u00a0$\u00a01.090'], ['Impuestos', 'Tu configuración: 3 %', '−\u00a0$\u00a0645'], ['Te queda', 'Provisoria, antes de publicidad', '$\u00a09.065']] as const).map(([label, source, value]) => <div key={label} className="pnCostRow" style={{ gridTemplateColumns: '78px 1fr auto' }}><small>{label}</small><span>{source}</span><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Lo provisorio no se disfraza.',
      text: 'Rentia revisa cada orden y separa lo confirmado de lo que todavía necesita un dato: un costo sin cargar, una comisión que no llegó, un reclamo abierto o un reembolso por conciliar. En Calidad de datos ves qué falta y dónde completarlo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Calidad de datos · noviembre</b><span>398 de 412 órdenes completas</span></div><div className="pnProgress"><i style={{ width: '97%' }}/></div>
        {([['Costo de productos', '97 %', 97], ['Envíos', '100 %', 100], ['Comisiones', '99 %', 99], ['Impuestos', '100 %', 100]] as const).map(([name, value, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className="g" style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Publicidad y gastos fijos, una sola vez.',
      text: 'Las órdenes te muestran lo que deja cada venta. Después, Rentia resta lo que invertiste en publicidad (Meta, Google, TikTok y Product Ads de Mercado Libre) y tus gastos fijos del mes, y te queda la ganancia neta. Es el mismo número que ves en el inicio del panel y en el estado de resultados.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre 2026</b><span>412 órdenes</span></div>
        {([['Órdenes', 'Ganancia antes de publicidad', '$\u00a06.871.200'], ['Publicidad', 'Meta, Google y TikTok', '−\u00a0$\u00a03.101.000'], ['Fijos', 'Alquiler, sueldos y apps', '−\u00a0$\u00a01.950.000'], ['Neto', 'Ganancia del mes', '$\u00a01.820.200']] as const).map(([label, text, value]) => <div key={label} className="pnCostRow" style={{ gridTemplateColumns: '78px 1fr auto' }}><small>{label}</small><span>{text}</span><b>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Ganancia real está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y cargar el costo de cada producto una vez (si ya lo tenés en Tiendanube o Shopify, se trae solo). En Configuración cargás el porcentaje de impuestos, un envío promedio por si tu tienda no lo informa, la comisión de los medios de pago que no la informan y tus gastos fijos.'],
    ['¿Las comisiones son las reales?', 'En Mercado Libre, sí: es el cargo que informa por cada venta. En Tiendanube con Pago Nube usamos el cargo que informa Tiendanube; si todavía no llegó y es un pago en una cuota, lo calculamos con la tarifa pública de tu plan y lo marcamos como estimado. En Shopify y en otros medios de pago, como transferencia, usamos la regla que cargues. Si falta la comisión de una venta, te lo marcamos.'],
    ['¿La ganancia de cada orden incluye la publicidad?', 'No. Se muestra antes de publicidad, porque un anuncio no se puede asignar a una sola venta. La publicidad y los gastos fijos se restan una vez del total del período, y ahí ves la ganancia neta.'],
    ['¿Qué pasa con las ventas sin cobrar o reembolsadas?', 'Las que todavía no se cobraron o se cancelaron no suman. Una venta reembolsada deja de contar como venta y queda "por conciliar"; en Mercado Libre podés confirmar si el cliente se quedó con el producto o si nunca se envió, y qué cargos te retuvieron, para registrar la pérdida.'],
    ['¿Rentia cambia algo en mi tienda?', 'No cambia productos, precios, stock ni campañas: Rentia lee tus ventas y tus cuentas de publicidad. Tampoco reemplaza a tu contador; es una lectura para decidir mejor.'],
  ],
  more: ['estado-de-resultados', 'flujo-de-caja', 'productos'],
  close: { title: 'Dejá de mirar solo la facturación.', text: 'Conectá tu tienda y en minutos ves cuánto te queda de cada venta.' },
};

// Mini pantalla para las tarjetas de "Seguí explorando" de otras páginas. Datos ilustrativos.
export const gananciaRealMini: { label: string; visual: ReactNode } = {
  label: 'Ganancia por orden',
  visual: <><div className="pnBig">−&nbsp;$&nbsp;2.827</div><small>en una venta de $&nbsp;9.900 con envío gratis y 6 cuotas</small></>,
};
