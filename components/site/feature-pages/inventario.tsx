// Página "Inventario" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel: stock que informa cada canal, ritmo = ventas del período ÷ días,
// crítico hasta 7 días, bajo hasta 14, aviso en el panel con los días que elegís (14 por defecto).
// Rentia no cambia el stock, no hace pedidos y no maneja depósitos.
import { ArrowRight, Package } from 'lucide-react';
import type { ReactNode } from 'react';
import InventoryScreen from './inventario-screen';
import type { FeaturePageData } from './types';

export const inventarioPage: FeaturePageData = {
  slug: 'inventario',
  title: 'Inventario: días de stock y qué reponer primero',
  description: 'Mirá para cuántos días te alcanza el stock de cada producto según tu ritmo de venta, qué se está por terminar y qué no se mueve. Con Tiendanube, Shopify y Mercado Libre.',
  tag: 'INVENTARIO',
  heading: ['Sabé qué se termina primero,', 'antes de quedarte sin stock.'],
  lead: 'Rentia cruza el stock de cada producto con lo que venís vendiendo y te dice para cuántos días te alcanza. Ves qué reponer primero, qué está agotado y qué no se vende, sin armar planillas.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <InventoryScreen/>,
  vs: {
    title: 'Lo que cambia cuando lo ves en días',
    today: ['Mirás las unidades que quedan, pero no cuánto te duran.', 'Te enterás de que algo se agotó cuando ya no se vende.', 'Revisás producto por producto en cada canal.', 'Lo que no se mueve queda escondido en el depósito.'],
    rentia: ['Cada producto con su duración estimada según tu ritmo de venta.', 'Lo crítico y lo agotado primero, con un aviso en el panel.', 'Todos tus productos y variantes en una sola lista.', 'Los productos sin ventas en el período, marcados aparte.'],
  },
  calc: {
    title: 'Cómo calculamos los días de stock',
    lead: 'El Protector solar FPS 50, con las ventas de los últimos 30 días:',
    items: [['Stock hoy', '84 u.', 'lo informa tu canal'], ['Vendidas', '640 u.', 'en los últimos 30 días'], ['Ritmo diario', '21,3 u./día', '640 ÷ 30'], ['Alcanza para', '≈ 4 días', '84 ÷ 21,3']],
    note: <>Es una estimación con ventas pasadas, no una promesa: si elegís otro período o cambia la demanda, cambia la duración. Con la última semana (27 por día), el mismo stock <b>alcanza para 3 días</b>.</>,
  },
  features: [
    {
      title: 'Cuánto te dura cada producto.',
      text: 'Dividimos el stock por lo que vendés por día en el período que elijas. Hasta 7 días es crítico y hasta 14, stock bajo. Así ordenás la reposición por urgencia, no por intuición.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Duración estimada</b><span>últimos 30 días</span></div>
        {([['Protector solar FPS 50', '4 días', 'r', 7], ['Tónico exfoliante', '9 días', 'a', 15], ['Sérum vitamina C', '11 días', 'a', 18], ['Crema niacinamida', '18 días', 'g', 30]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas"><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b>{value}</b></div>)}
      </div>,
    },
    {
      title: 'Un aviso cuando hay que reponer.',
      text: 'Elegís para cuántos días de stock querés que te avisemos (14 por defecto) y Rentia te lo marca en el panel cuando un producto que se vende baja de ese número.',
      visual: <div className="pnCard pnAlert"><Package aria-hidden="true"/><div><b>4 SKU requieren reposición</b><small>Protector solar FPS 50 tiene 84 unidades y 4 días estimados de stock.</small><span>Revisar inventario <ArrowRight aria-hidden="true"/></span></div></div>,
    },
    {
      title: 'Lo que no se mueve, también a la vista.',
      text: 'Los productos sin ventas en el período aparecen como "sin movimiento", sin inventar una duración. Y si tu tienda no controla el stock de un producto, lo decimos en vez de contarlo como cero.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para revisar</b><span>3 productos</span></div>
        {([['KH-03', 'Kit hidratación', 'Sin stock', 'r'], ['CO-15', 'Contorno de ojos', 'Sin movimiento', 'p'], ['BF-100', 'Bruma facial', 'No controla', 'p']] as const).map(([sku, name, label, tone]) => <div key={sku} className="pnCostRow"><small>{sku}</small><span>{name}</span><i className={`pnState ${tone}`}>{label}</i></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Inventario está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada más que conectar tu tienda: el stock llega de Tiendanube, Shopify o Mercado Libre. Si querés, cambiás para cuántos días de stock te avisamos.'],
    ['¿Cómo se calculan los días de stock?', 'Dividimos las unidades disponibles por las ventas diarias promedio del período que elegiste. Es una estimación con ventas pasadas: si la demanda cambia, cambia también.'],
    ['¿Junta el stock de todos mis canales?', 'No. Cada canal se ve con el stock que informa: si vendés el mismo producto en Tiendanube y en Mercado Libre, aparece en dos filas. Tampoco separa depósitos: ves el total disponible de cada canal.'],
    ['¿Rentia cambia mi stock o le pide mercadería a mis proveedores?', 'No. Rentia solo lee tu stock: nunca lo modifica en tu tienda ni hace pedidos. La compra y la reposición las decidís vos.'],
    ['¿Qué pasa con un producto que no vendió nada?', 'Aparece como "sin movimiento", sin una duración inventada. Probá con un período más largo para ver si se vende de a poco.'],
  ],
  more: ['productos', 'despachos-mercado-libre', 'resumen-semanal-y-alertas'],
  close: { title: 'Reponé antes de quedarte sin ventas.', text: 'Conectá tu tienda y en minutos ves para cuántos días te alcanza cada producto.' },
};

const Bar = ({ name, width, tone, value }: { name: string; width: number; tone: 'g' | 'a' | 'r'; value: string }) => <div><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>;
export const inventarioMini: { label: string; visual: ReactNode } = {
  label: 'Stock',
  visual: <><Bar name="Protector solar" width={16} tone="r" value="4 días"/><Bar name="Sérum vitamina C" width={44} tone="a" value="11 días"/><Bar name="Crema niacinamida" width={72} tone="g" value="18 días"/></>,
};
