// Página "Ventas fuera de internet" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel (components/panel/physical-stores.tsx, direct-sale.tsx,
// lib/physical-stores.ts y lib/sales-import.ts): canales con ventas por día y ventas sueltas a mano.
import type { ReactNode } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import OtherChannelsScreen from './ventas-fuera-de-internet-screen';
import type { FeaturePageData } from './types';

export const ventasFueraDeInternetPage: FeaturePageData = {
  slug: 'ventas-fuera-de-internet',
  title: 'Ventas de local, mayorista, ferias y WhatsApp junto a tu tienda online',
  description: 'Sumá lo que vendés en un local, por mayor, en ferias, con revendedores o por WhatsApp. Cada canal aparece en tu resumen con su facturación y su ganancia, al lado de tu tienda online.',
  tag: 'VENTAS FUERA DE INTERNET',
  heading: ['Todo lo que vendés,', 'en el mismo resultado.'],
  lead: 'Local, mayorista, ferias, revendedores o una venta por WhatsApp: cargalas en Rentia y cada canal aparece en tu resumen con lo que facturó y lo que te dejó, al lado de Tiendanube, Shopify o Mercado Libre. No hace falta tener local.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <OtherChannelsScreen/>,
  vs: {
    title: 'Lo que cambia cuando todo está en un lugar',
    today: ['La tienda online está en un panel y el local en un cuaderno o en el sistema de caja.', 'Sabés cuánto vendió el mayorista, pero no cuánto te dejó.', 'Las ventas por WhatsApp no figuran en ningún lado.', 'Para ver el mes entero sumás planillas a mano.'],
    rentia: ['Cada canal en el mismo resumen, con su facturación y su ganancia.', 'Costo de mercadería, comisiones e impuestos propios de cada canal.', 'Cada venta suelta entra con sus productos y su costo real.', 'Subís el Excel de tu caja y se cargan todos los días juntos.'],
  },
  calc: {
    title: 'Cómo se calcula la ganancia de un canal',
    lead: 'El Local Palermo en diciembre, con sus porcentajes:',
    items: [['Ventas', '$\u00a04.860.000', 'Excel de la caja'], ['Mercadería', '−\u00a0$\u00a01.846.800', '38 % de lo vendido'], ['Comisiones', '−\u00a0$\u00a0170.100', '3,5 %: posnet y QR'], ['Impuestos', '−\u00a0$\u00a0170.100', '3,5 %: Ingresos Brutos'], ['Te queda', '$\u00a02.673.000 (55 %)', 'antes de publicidad']],
    note: <>El mayorista vendió más ($&nbsp;5.640.000) pero con mercadería al 62 % te dejó <b>$&nbsp;1.945.800, un 34,5 %</b>. Si el Excel trae el costo de cada día, Rentia usa ese en lugar del porcentaje.</>,
  },
  features: [
    {
      title: 'Una venta por WhatsApp, con su ganancia real.',
      text: 'Elegís el canal, los productos de tu catálogo y cómo te pagó. Rentia usa el costo que ya cargaste, suma la comisión si fue con tarjeta o Mercado Pago y te muestra cuánto te dejó antes de guardarla. Si no querés elegir productos, ponés solo el monto.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Venta V-18 · WhatsApp</b><span>Transferencia</span></div>
        <ul className="vfiSum">
          <li><span>1 × Crema niacinamida · 1 × Sérum vitamina C</span><b>$&nbsp;46.300</b></li>
          <li><span>Productos</span><b>−&nbsp;$&nbsp;16.000</b></li>
          <li><span>Impuestos (3,5 %)</span><b>−&nbsp;$&nbsp;1.621</b></li>
          <li className="total"><span>Ganancia de esta venta</span><b>$&nbsp;28.679 · 62 %</b></li>
        </ul>
      </div>,
    },
    {
      title: 'El Excel de tu caja, todos los días juntos.',
      text: 'Para un local o una feria con muchas ventas, subís el archivo que exporta tu sistema de caja. Rentia reconoce la fecha, el total, la cantidad de tickets y el costo si viene, y agrupa por día. Si un día ya estaba cargado, se reemplaza: no se duplica.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Local Palermo</b><span>Subir Excel o CSV</span></div>
        <div className="vfiFile"><FileSpreadsheet aria-hidden="true"/><span>ventas-diciembre.xlsx</span><small>31 días</small></div>
        <div className="vfiCols"><span>Fecha</span><span>Total</span><span>Tickets</span></div>
        <ul className="vfiSum"><li><span>Ventas</span><b>$&nbsp;4.860.000</b></li><li><span>Tickets</span><b>214</b></li><li className="total"><span>Días nuevos o reemplazados</span><b>31</b></li></ul>
      </div>,
    },
    {
      title: 'Cada canal con sus propios costos.',
      text: 'El mayorista tiene otro costo de mercadería que el local, y la feria cobra con QR. Por eso cada canal lleva sus porcentajes, que cargás una sola vez. Si a un canal le falta el costo, sus ventas se muestran aparte y no inflan tu ganancia.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Margen por canal</b><span>diciembre, antes de publicidad</span></div>
        {([['Local Palermo', '55 %', 'g', 55], ['Feria de diseño', '50,5 %', 'g', 50], ['Tiendanube', '48 %', 'g', 48], ['Mayorista', '34,5 %', 'a', 34], ['Revendedoras (sin costo)', '—', 'p', 0]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className={tone === 'p' ? '' : tone} style={{ width: `${width}%` }}/></div><b style={tone === 'p' ? { color: 'var(--amber)', fontFamily: 'inherit', fontSize: 12.5 } : undefined}>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Ventas fuera de internet está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones. Y estas ventas no suman a las órdenes de tu plan.'],
    ['¿Qué tengo que configurar?', 'No hace falta tener local. Creás un canal (local, mayorista, showroom, feria, revendedores u otro) con su costo de mercadería, comisiones e impuestos en porcentaje, y cargás sus ventas por día. Para una venta suelta, solo la registrás: usa el costo de tus productos.'],
    ['¿Puedo cargar muchos días juntos?', 'Sí: subís un Excel (.xlsx) o un CSV de hasta 15 MB, con una fila por venta o por día. Los .xls viejos no se pueden leer: guardalos como .xlsx o CSV. También podés cargar día por día a mano.'],
    ['¿Se descuenta el stock?', 'Una venta suelta con productos descuenta el stock en Rentia, pero no en Tiendanube, Shopify ni Mercado Libre: Rentia no toca tus canales online, así que ahí lo descontás vos. Las ventas cargadas por día son totales y no tocan el stock.'],
    ['¿La publicidad se reparte entre los canales?', 'No. Lo que invertís en Meta, Google o TikTok se descuenta en tu resultado total, no en cada canal, porque no hay forma de saber qué venta del local vino de un anuncio. La ganancia de tus otros canales es antes de publicidad; solo Mercado Libre resta en su canal sus propios anuncios.'],
    ['¿Rentia factura estas ventas en ARCA?', 'No. Facturación ARCA factura solo las ventas cobradas de Tiendanube, Shopify y Mercado Libre. Las de tu local, mayorista o WhatsApp las seguís facturando como hoy.'],
  ],
  more: ['estado-de-resultados', 'ganancia-real', 'inventario'],
  close: { title: 'Mirá tu negocio entero, no solo la tienda online.', text: 'Conectá tu tienda, sumá tus otros canales y mirá cuánto te deja cada uno.' },
};

export const ventasFueraDeInternetMini: { label: string; visual: ReactNode } = {
  label: 'Otros canales',
  visual: <>{([['Local Palermo', 80, 'g', '55 %'], ['Feria de diseño', 72, 'g', '50,5 %'], ['Mayorista', 50, 'a', '34,5 %']] as const).map(([name, width, tone, value]) => <div key={name}><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>)}</>,
};

