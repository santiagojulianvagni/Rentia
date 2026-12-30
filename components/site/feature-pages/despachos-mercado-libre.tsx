// Página "Despachos" (la dirección sigue siendo /producto/despachos-mercado-libre). Los números son ilustrativos; lo
// que dice de Rentia está revisado contra el panel (components/panel/dispatch.tsx, lib/store-dispatch.ts,
// lib/dispatch-notices.ts y lib/meli-reputation.ts): plazo de Mercado Libre por venta, plazo propio en días hábiles
// para Tiendanube y Shopify, un mail a las 6 con todos los canales y otro si una de Mercado Libre se atrasa.
// Rentia no despacha ni imprime etiquetas; Full no aparece.
import { Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import DispatchScreen from './despachos-mercado-libre-screen';
import type { FeaturePageData } from './types';

export const despachosMercadoLibrePage: FeaturePageData = {
  slug: 'despachos-mercado-libre',
  title: 'Despachos de Tiendanube, Shopify y Mercado Libre: qué mandar hoy',
  description: 'Todas las ventas que te falta despachar, separadas por canal y con la fecha límite de cada una. Un mail a la mañana con lo que vence ese día y tu reputación de Mercado Libre al lado.',
  tag: 'DESPACHOS',
  heading: ['Qué tenés que mandar hoy,', 'en cada canal.'],
  lead: 'Rentia junta lo que te falta despachar de Tiendanube, Shopify y Mercado Libre, cada canal por su lado, y en cada venta te dice hasta cuándo tenés. A la mañana te llega un mail con lo que vence ese día.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre'],
  screen: <DispatchScreen/>,
  vs: {
    title: 'Lo que cambia en tu día de despachos',
    today: ['Entrás a cada canal varias veces por día para ver qué falta mandar.', 'En tu tienda nadie te avisa que una venta lleva días esperando.', 'Te enterás de un atraso de Mercado Libre cuando ya contó en tu reputación.', 'Una venta que quedó sin mandar aparece cuando el comprador reclama.'],
    rentia: ['Todos los canales en una pantalla, sin mezclarlos.', 'Elegís en cuántos días despachás y cada venta muestra su fecha.', 'Un mail a las 6 de la mañana con lo que vence ese día.', 'Lo cobrado que nunca salió y los envíos trabados, en una lista aparte.'],
  },
  calc: {
    title: 'En Mercado Libre, cuántas demoras te quedan',
    lead: 'Un vendedor verde con 412 ventas en los últimos 60 días:',
    items: [['Ventas del período', '412', 'dato de Mercado Libre'], ['Límite del verde', '10 %', 'despachos con demora'], ['Máximo permitido', '41', '10 % de 412'], ['Tus demoras', '38', 'dato de Mercado Libre'], ['Te quedan', '3', 'antes de bajar de color']],
    note: <>Usamos los límites que publica Mercado Libre para Argentina, para reclamos, cancelaciones y despachos con demora. Si ya bajaste de color, Rentia te dice cuánto falta para volver a subir y qué ventas te bajaron.</>,
  },
  features: [
    {
      title: 'Cada venta dice hasta cuándo tenés.',
      text: 'En Mercado Libre, el día y la hora que pone Mercado Libre. En Tiendanube y Shopify, el plazo que elegís vos, en días hábiles desde que se cobró. Arriba lo atrasado, después lo de hoy. Tocás la venta y se abre en su canal.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para despachar</b><span>martes 15 de diciembre</span></div>
        {([['tiendanube-icon.png', '#1187 · Kit hidratación', 'Tenías hasta ayer', 'Atrasada', 'r'], ['mercado-libre-icon.png', '#2000011234 · Protector solar', 'Tenés hasta hoy, 13:00', 'Vence hoy', 'a'], ['shopify.svg', '#2043 · Tónico exfoliante', 'Tenés hasta mañana', 'Con tiempo', 'p']] as const).map(([logo, name, when, label, tone]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: '24px minmax(0,1fr) auto', alignItems: 'center' }}><img src={`/brands/${logo}`} alt="" width={22} height={22} style={{ objectFit: 'contain' }}/><span><b style={{ display: 'block', fontSize: 13, fontFamily: 'inherit' }}>{name}</b><small style={{ fontFamily: 'inherit' }}>{when}</small></span><i className={`pnState ${tone}`}>{label}</i></div>)}
      </div>,
    },
    {
      title: 'Un mail a la mañana, con todos los canales.',
      text: 'Si ese día vence alguna venta, a las 6 te llega un solo mail con lo de cada canal y lo que quedó atrasado. Y si una venta de Mercado Libre se pasa de la hora, te avisamos una sola vez por ese atraso. Lo apagás cuando quieras.',
      visual: <div className="pnCard pnAlert"><Mail aria-hidden="true"/><div><b>Hoy vencen 5 despachos</b><small><b style={{ fontSize: 14 }}>Mercado Libre</b>#2000011234 · Protector solar · antes de las 13:00<br/>#2000011270 · Sérum vitamina C · antes de las 15:00</small><small><b style={{ fontSize: 14 }}>Tiendanube</b>#1190 · Sérum vitamina C<br/>#1192 · Crema niacinamida</small><small style={{ marginBottom: 0 }}><b style={{ fontSize: 14 }}>Shopify</b>#2041 · Crema niacinamida</small></div></div>,
    },
    {
      title: 'Las que se te pueden haber pasado.',
      text: 'Aparte, Rentia te muestra las ventas cobradas que nunca figuraron como enviadas y los envíos que salieron hace mucho y no figuran entregados. Los revisás antes de que el comprador reclame.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para revisar</b><span>2 ventas</span></div>
        {([['tiendanube-icon.png', '#1042 · Agua micelar 400 ml', 'Se cobró hace 46 días y nunca figuró como enviada'], ['tiendanube-icon.png', '#1151 · Kit hidratación', 'Salió hace 14 días y no figura entregada']] as const).map(([logo, name, when]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: '24px minmax(0,1fr)', alignItems: 'center' }}><img src={`/brands/${logo}`} alt="" width={22} height={22} style={{ objectFit: 'contain' }}/><span><b style={{ display: 'block', fontSize: 13.5, fontFamily: 'inherit' }}>{name}</b><small style={{ fontFamily: 'inherit' }}>{when}</small></span></div>)}
      </div>,
    },
    {
      title: 'Tu reputación, en números que se entienden.',
      text: 'De Mercado Libre, Rentia trae tu color y las tres cosas que lo mueven: reclamos, cancelaciones y despachos con demora. En vez de un porcentaje suelto, te dice cuántos te quedan antes de bajar.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tu reputación · Verde</b><span>últimos 60 días</span></div>
        {([['Reclamos', '2 · te quedan 4', 'g', 33], ['Cancelaciones', '0 · te quedan 4', 'g', 2], ['Despachos con demora', '38 · te quedan 3', 'a', 92]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas" style={{ gridTemplateColumns: 'minmax(0,1fr) 1fr auto' }}><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b style={{ fontFamily: 'inherit', fontSize: 13 }}>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Despachos está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tus canales. Para Tiendanube y Shopify elegís en cuántos días hábiles despachás: viene en 2 y lo cambiás cuando quieras. En Mercado Libre no hay nada que elegir: el plazo lo pone Mercado Libre.'],
    ['¿Rentia despacha o imprime las etiquetas por mí?', 'No. Rentia te muestra qué mandar y para cuándo. La etiqueta y el despacho los seguís haciendo en cada canal.'],
    ['¿Cuándo sale una venta de la lista?', 'Cuando figura como enviada en su canal. En Tiendanube y Shopify también podés tocar «Ya la despaché» en Rentia, que la saca de la lista sin cambiar nada en tu tienda.'],
    ['¿Y si nunca marco los envíos en mi tienda?', 'Entonces no podemos saber cuáles ya salieron, y te lo decimos en vez de mostrarte todo como atrasado. Cuando empezás a marcarlos, ves las que faltan.'],
    ['¿Aparecen las ventas de Full?', 'No, porque las despacha Mercado Libre desde su depósito y no tenés un plazo que cumplir.'],
    ['¿Los límites de reputación sirven para cualquier país?', 'Los límites que usamos para decirte cuánto te queda son los de Mercado Libre Argentina. Tu color y tus números los vas a ver igual.'],
  ],
  more: ['inventario', 'simulador-de-precio', 'resumen-semanal-y-alertas'],
  close: { title: 'Que ninguna venta quede sin salir.', text: 'Conectá tus canales y empezá cada mañana sabiendo qué tenés que despachar.' },
};

export const despachosMercadoLibreMini: { label: string; visual: ReactNode } = {
  label: 'Despachos',
  visual: <><div className="pnBig">5</div><small>ventas vencen hoy, entre tu tienda y Mercado Libre</small></>,
};
