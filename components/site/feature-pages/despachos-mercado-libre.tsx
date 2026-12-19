// Página "Despachos de Mercado Libre" con la plantilla nueva. Los números son ilustrativos; lo que
// dice de Rentia está revisado contra el panel: hora límite de Mercado Libre para cada venta, mail a
// las 6 de la mañana con lo que vence ese día, mail cuando una venta se atrasa (una sola vez) y la
// reputación con los límites del color. Rentia no despacha ni imprime etiquetas; Full no aparece.
import { Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import DispatchScreen from './despachos-mercado-libre-screen';
import type { FeaturePageData } from './types';

export const despachosMercadoLibrePage: FeaturePageData = {
  slug: 'despachos-mercado-libre',
  title: 'Despachos de Mercado Libre: qué despachar hoy y tu reputación',
  description: 'Las ventas de Mercado Libre que tenés que despachar, con la hora límite de cada una, un mail a la mañana con lo que vence ese día y cuánto margen te queda antes de bajar de color.',
  tag: 'DESPACHOS DE MERCADO LIBRE',
  heading: ['Despachá a tiempo', 'y cuidá tu reputación.'],
  lead: 'Rentia te muestra qué ventas de Mercado Libre tenés que despachar y la hora límite de cada una, primero lo atrasado. Te avisa por mail a la mañana y cuando algo se atrasa, y te dice cuántas demoras te quedan antes de bajar de color.',
  worksWith: ['mercadolibre'],
  screen: <DispatchScreen/>,
  vs: {
    title: 'Lo que cambia en tu día de despachos',
    today: ['Entrás a Mercado Libre varias veces por día para ver qué vence.', 'Te enterás de un atraso cuando ya contó en tu reputación.', 'No sabés cuántas demoras más aguanta tu color.', 'Lo urgente se mezcla con lo que puede esperar a mañana.'],
    rentia: ['Cada venta con la hora límite que da Mercado Libre.', 'Un mail a las 6 de la mañana con lo que vence ese día.', 'Cuántas demoras te quedan antes de bajar de color.', 'Primero lo atrasado, después lo de hoy y al final lo que viene.'],
  },
  calc: {
    title: 'Cómo sabemos cuánto margen te queda',
    lead: 'Un vendedor verde con 412 ventas en los últimos 60 días:',
    items: [['Ventas del período', '412', 'dato de Mercado Libre'], ['Límite del verde', '10 %', 'despachos con demora'], ['Máximo permitido', '41', '10 % de 412'], ['Tus demoras', '38', 'dato de Mercado Libre'], ['Te quedan', '3', 'antes de bajar de color']],
    note: <>Usamos los límites que publica Mercado Libre para Argentina, para reclamos, cancelaciones y despachos con demora. <b>Cada venta nueva agranda el margen</b>; cada despacho tarde lo achica.</>,
  },
  features: [
    {
      title: 'Primero lo atrasado, después lo de hoy.',
      text: 'La lista se ordena sola con la hora actual: arriba lo que ya pasó el plazo, después lo que vence hoy y al final lo de los próximos días. Una venta sale de la lista cuando Mercado Libre registra que el paquete ya no está en tus manos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para despachar</b><span>hoy, 10:00</span></div>
        {([['#2000011190', 'Kit hidratación', 'ayer, 18:00', 'Atrasada', 'r'], ['#2000011234', 'Protector solar · 2 u.', 'hoy, 13:00', 'Vence hoy', 'a'], ['#2000011288', 'Protector solar', 'mañana, 13:00', 'Próximos días', 'p']] as const).map(([number, name, when, label, tone]) => <div key={number} className="pnCostRow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center' }}><span><b style={{ display: 'block', fontSize: 13 }}>{number}</b><small style={{ fontFamily: 'inherit' }}>{name} · antes de {when}</small></span><i className={`pnState ${tone}`}>{label}</i></div>)}
      </div>,
    },
    {
      title: 'Un mail a la mañana y otro si algo se atrasa.',
      text: 'Si ese día vence alguna venta, a las 6 te llega un mail con cada una y su hora límite, y con lo que haya quedado atrasado. Si una venta se pasa del plazo, te avisamos cuando Rentia actualiza tus ventas, una sola vez por ese atraso, sin llenarte la casilla.',
      visual: <div className="pnCard pnAlert"><Mail aria-hidden="true"/><div><b>Hoy vencen 4 despachos de Mercado Libre</b><small>#2000011234 · Protector solar FPS 50 — antes de las 13:00<br/>#2000011251 · Crema niacinamida — antes de las 13:00<br/>#2000011263 · Agua micelar 400 ml — antes de las 13:00<br/>#2000011270 · Sérum vitamina C — antes de las 15:00<br/>Y 1 despacho atrasado de ayer.</small></div></div>,
    },
    {
      title: 'Tu reputación, en números que se entienden.',
      text: 'Rentia trae tu color y las tres cosas que lo mueven: reclamos, cancelaciones y despachos con demora. En vez de un porcentaje suelto, te dice cuántos te quedan antes de bajar.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tu reputación · Verde</b><span>últimos 60 días</span></div>
        {([['Reclamos', '2 · te quedan 4', 'g', 33], ['Cancelaciones', '0 · te quedan 4', 'g', 2], ['Despachos con demora', '38 · te quedan 3', 'a', 92]] as const).map(([name, value, tone, width]) => <div key={name} className="pnRoas" style={{ gridTemplateColumns: 'minmax(0,1fr) 1fr auto' }}><span>{name}</span><div><i className={tone} style={{ width: `${width}%` }}/></div><b style={{ fontFamily: 'inherit', fontSize: 13 }}>{value}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Despachos de Mercado Libre está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Solo conectar tu cuenta de Mercado Libre. Los avisos llegan al mail de tu cuenta de Rentia.'],
    ['¿Rentia despacha o imprime las etiquetas por mí?', 'No. Rentia solo lee tus ventas y envíos: te muestra qué despachar y para cuándo. La etiqueta y el despacho los seguís haciendo en Mercado Libre.'],
    ['¿Aparecen las ventas de Full?', 'No, porque las despacha Mercado Libre desde su depósito y no tenés un plazo que cumplir.'],
    ['¿Cada cuánto se actualiza?', 'Con cada aviso que manda Mercado Libre y en una revisión diaria. En el panel, "atrasada" y "vence hoy" se recalculan cada minuto con la hora actual.'],
    ['¿Los límites de reputación sirven para cualquier país?', 'Los límites que usamos para decirte cuánto te queda son los de Mercado Libre Argentina. Tu color y tus números los vas a ver igual.'],
  ],
  more: ['inventario', 'simulador-de-precio', 'resumen-semanal-y-alertas'],
  close: { title: 'Que ninguna venta se te pase de hora.', text: 'Conectá Mercado Libre y empezá cada mañana sabiendo qué tenés que despachar.' },
};

export const despachosMercadoLibreMini: { label: string; visual: ReactNode } = {
  label: 'Despachos',
  visual: <><div className="pnBig">4</div><small>ventas vencen hoy · la primera, antes de las 13:00</small></>,
};
