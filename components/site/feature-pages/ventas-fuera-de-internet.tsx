// Página "Ventas fuera de internet" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra la sección Otros canales del panel (30/12/2026):
// components/panel/own-channels.tsx, own-channel-detail.tsx, own-sale-form.tsx, own-owed.tsx, own-sheet.tsx
// y own-sales-list.tsx; lib/own-channels.ts, lib/direct-sales.ts y lib/sales-import.ts; db/direct-sales.ts.
import type { ReactNode } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import OtherChannelsScreen from './ventas-fuera-de-internet-screen';
import type { FeaturePageData } from './types';

export const ventasFueraDeInternetPage: FeaturePageData = {
  slug: 'ventas-fuera-de-internet',
  title: 'Ventas de local, mayorista, ferias y WhatsApp junto a tu tienda online',
  description: 'Sumá lo que vendés en un local, por mayor, en ferias, con revendedores o por WhatsApp. Mirá cuánto te dejó cada canal y quién te debe, al lado de tu tienda online.',
  tag: 'VENTAS FUERA DE INTERNET',
  heading: ['Todo lo que vendés,', 'en el mismo resultado.'],
  lead: 'Local, mayorista, ferias, revendedores o una venta por WhatsApp: cargalas en Rentia y mirá cuánto vendió y cuánto te dejó cada canal, al lado de Tiendanube, Shopify o Mercado Libre. Una por una, el total del día o el Excel de tu caja.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <OtherChannelsScreen/>,
  vs: {
    title: 'Lo que cambia cuando todo está en un lugar',
    today: ['La tienda online está en un panel y el local en un cuaderno o en el sistema de caja.', 'Sabés cuánto vendió el mayorista, pero no cuánto te dejó.', 'Las ventas por WhatsApp no figuran en ningún lado, y quién te debe está en un chat.', 'Para ver el mes entero sumás planillas a mano.'],
    rentia: ['Cada canal en el mismo resumen, con su facturación y su ganancia.', 'Cada venta entra con sus productos y su costo real.', 'Una lista de quién te debe, cuánto y hace cuántos días.', 'Subís el Excel de tu caja y se cargan todos los días juntos.'],
  },
  calc: {
    title: 'Cómo se calcula la ganancia de un canal',
    lead: 'El Local Palermo en diciembre, cargado con el Excel de la caja:',
    items: [['Ventas', '$\u00a04.860.000', 'Excel de la caja'], ['Mercadería', '−\u00a0$\u00a01.846.800', '38 % de lo vendido'], ['Comisiones', '−\u00a0$\u00a0170.100', '3,5 %: posnet y QR'], ['Impuestos', '−\u00a0$\u00a0170.100', '3,5 %, los de tu tienda'], ['Te queda', '$\u00a02.673.000 (55 %)', 'antes de publicidad y gastos fijos']],
    note: <>El mayorista vendió más ($&nbsp;5.640.000), pero con la mercadería al 62 % te dejó <b>$&nbsp;1.945.800, un 34,5 %</b>. El costo y la comisión son de cada canal. Si el Excel trae el costo de cada día, Rentia usa ese en lugar del porcentaje.</>,
  },
  features: [
    {
      title: 'Una venta por WhatsApp, con lo que te queda.',
      text: 'Elegís el canal, los productos de tu catálogo y cómo te pagó. Rentia usa el costo que ya cargaste, resta la comisión si fue con tarjeta o Mercado Pago y te muestra cuánto te queda antes de guardarla. Si no querés elegir productos, ponés solo el monto. Después la podés corregir o repetir.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Venta V-18 · WhatsApp</b><span>Transferencia</span></div>
        <ul className="vfiSum">
          <li><span>1 × Crema niacinamida · 1 × Sérum vitamina C</span><b>$&nbsp;46.300</b></li>
          <li><span>Productos</span><b>−&nbsp;$&nbsp;16.000</b></li>
          <li><span>Impuestos (3,5 %)</span><b>−&nbsp;$&nbsp;1.621</b></li>
          <li className="total"><span>Te queda</span><b>$&nbsp;28.679</b></li>
        </ul>
      </div>,
    },
    {
      title: 'Quién te debe, y hace cuánto.',
      text: 'Si te dejaron una seña o todavía no te pagaron, lo marcás en la venta. Rentia arma la lista con el nombre, lo que falta y los días que pasaron. Anotás cada pago, aunque sea una parte, y la venta suma en tu ganancia recién cuando está toda cobrada.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Te deben</b><span>$&nbsp;347.500</span></div>
        <ul className="vfiSum">
          <li><span>Perfumería Lola · hace 34 días</span><b>$&nbsp;240.000</b></li>
          <li><span>Carla · hace 12 días</span><b>$&nbsp;86.000</b></li>
          <li><span>Laura · hace 4 días</span><b>$&nbsp;21.500</b></li>
        </ul>
      </div>,
    },
    {
      title: 'El Excel de tu caja, todos los días juntos.',
      text: 'Para un local o una feria con muchas ventas, subís el archivo que exporta tu sistema de caja o completás nuestra planilla modelo. Antes de cargar ves qué entendió Rentia y qué filas dejó afuera. Si un día ya estaba, se reemplaza. Y si te equivocaste de archivo, lo deshacés.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Local Palermo</b><span>Subir una planilla</span></div>
        <div className="vfiFile"><FileSpreadsheet aria-hidden="true"/><span>ventas-diciembre.xlsx</span><small>31 días</small></div>
        <ul className="vfiSum"><li><span>Jueves 31 de diciembre · 6 ventas</span><b>$&nbsp;142.000</b></li><li><span>Miércoles 30 de diciembre · 9 ventas</span><b>$&nbsp;201.500</b></li><li className="total"><span>Vamos a cargar 31 días</span><b>$&nbsp;4.860.000</b></li></ul>
      </div>,
    },
    {
      title: 'El stock que te falta descontar.',
      text: 'Lo que vendés por fuera también sale de tu depósito. Rentia no cambia el stock de tu tienda, pero te dice, producto por producto, en cuánto lo tenés que dejar. Lo corregís en tu tienda y lo marcás como listo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Falta descontar en tu tienda</b><span>Tiendanube</span></div>
        <ul className="vfiSum">
          <li><span>Crema niacinamida · hoy dice 34</span><b>Dejalo en 33</b></li>
          <li><span>Sérum vitamina C · hoy dice 21</span><b>Dejalo en 20</b></li>
        </ul>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Ventas fuera de internet está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones. Y estas ventas no suman a la cantidad de tu plan.'],
    ['¿Qué tengo que configurar?', 'Casi nada. Una venta suelta la cargás y listo: usa el costo de tus productos. Si vas a cargar el total del día, creás el canal (WhatsApp, Instagram, local, mayorista, showroom, feria, revendedores u otro) y ponés qué porcentaje es el costo de la mercadería y cuánto te sacan la tarjeta o el posnet. Los impuestos son los de toda tu tienda.'],
    ['¿Qué pasa si cambia el costo de un canal?', 'Ponés el porcentaje nuevo y desde qué día vale. Lo que vendiste antes queda con el costo que tenía. Si a un canal le falta el costo, sus ventas se muestran, pero no se cuentan como ganancia.'],
    ['¿Puedo cargar muchos días juntos?', 'Sí: subís un Excel (.xlsx) o un CSV de hasta 15 MB, con una fila por venta o por día. Los .xls viejos no se pueden leer: guardalos como .xlsx o CSV. También podés cargar día por día a mano.'],
    ['¿Se descuenta el stock?', 'Si cargás la venta con sus productos, el stock que ves en Rentia ya la tiene en cuenta. En Tiendanube, Shopify o Mercado Libre lo descontás vos: Rentia te dice en cuánto dejarlo. Los totales por día no tocan el stock.'],
    ['¿La publicidad se reparte entre los canales?', 'No. Lo que invertís en Meta, Google o TikTok se descuenta en tu resultado total. Lo que te quedó en tus otros canales es antes de publicidad y de gastos fijos.'],
    ['¿Rentia factura estas ventas en ARCA?', 'No. Facturación ARCA factura solo las ventas cobradas de Tiendanube, Shopify y Mercado Libre. Las de tu local, mayorista o WhatsApp las seguís facturando como hoy.'],
  ],
  more: ['estado-de-resultados', 'ganancia-real', 'inventario'],
  close: { title: 'Mirá tu negocio entero, no solo la tienda online.', text: 'Conectá tu tienda, sumá tus otros canales y mirá cuánto te deja cada uno.' },
};

export const ventasFueraDeInternetMini: { label: string; visual: ReactNode } = {
  label: 'Otros canales',
  visual: <>{([['Local Palermo', 80, 'g', '55 %'], ['Feria de diseño', 72, 'g', '50,5 %'], ['Mayorista', 50, 'a', '34,5 %']] as const).map(([name, width, tone, value]) => <div key={name}><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>)}</>,
};

