// Página "Resumen semanal y alertas" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel: components/panel/weekly-summary.tsx, actions-center.tsx,
// alert-settings.tsx y alerts-bell.tsx, lib/alerts.ts y los mails (lib/team-notices.ts dice cuáles hay y a
// quién le llegan; server/weekly-email.ts, alert-email.ts, cart-notices.ts, connection-notices.ts,
// lib/dispatch-notices.ts y lib/import-payment-notices.ts los mandan).
import type { ReactNode } from 'react';
import WeeklyAlertsDemo from './resumen-semanal-y-alertas-screen';
import type { FeaturePageData } from './types';

export const resumenSemanalYAlertasPage: FeaturePageData = {
  slug: 'resumen-semanal-y-alertas',
  title: 'Resumen semanal por mail y alertas de tu tienda',
  description: 'Tu semana en un minuto: ventas, ganancia y margen, también por mail cada lunes. Y una lista de lo que tenés que resolver hoy, con lo más urgente primero.',
  tag: 'RESUMEN SEMANAL Y ALERTAS',
  heading: ['Lo importante de tu tienda,', 'sin salir a buscarlo.'],
  lead: 'Cada lunes, tu semana resumida en un minuto: cuánto vendiste, cuánto ganaste y qué conviene revisar, también por mail. Y todos los días, una lista de lo que necesita tu atención: una campaña que pierde plata, un producto para pedir ya o una venta sin despachar.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <WeeklyAlertsDemo/>,
  vs: {
    title: 'Lo que cambia cuando tus números te avisan',
    today: ['Te enterás a fin de mes de que una campaña venía perdiendo plata.', 'Para saber cómo te fue la semana, abrís cinco pantallas y una planilla.', 'El stock se termina y te das cuenta cuando ya no podés vender.', 'Se te pasa una venta sin despachar y el comprador reclama.'],
    rentia: ['Acciones te muestra qué resolver hoy, y cuánta plata hay en juego.', 'El lunes tenés la semana resumida en un minuto, también por mail.', 'Te avisa cuando conviene pedir un producto, según lo que tarda en llegarte.', 'A la mañana te llega un mail con las ventas que tenés que despachar hoy.'],
  },
  calc: {
    title: 'A dónde se fue la plata de la semana',
    lead: 'La semana del 7 al 13 de diciembre, de punta a punta:',
    items: [['Vendiste', '$\u00a07.420.000', 'en 158 ventas'], ['Costo de los productos', '−\u00a0$\u00a02.227.200', 'lo que vendiste'], ['Envíos, comisiones e impuestos', '−\u00a0$\u00a01.612.800', 'en el panel, por separado'], ['Anuncios', '−\u00a0$\u00a01.310.000', 'todas tus cuentas'], ['Gastos fijos', '−\u00a0$\u00a0980.000', 'la parte de esa semana'], ['Te quedó', '$\u00a01.290.000', '17,4 % de margen real']],
    note: <>De cada $&nbsp;100 que vendiste, te quedaron <b>$&nbsp;17</b>. La semana anterior habían sido $&nbsp;21: el margen real bajó 3,9 puntos. Cuando cae más de 3, el mail del lunes te lo marca.</>,
  },
  features: [
    {
      title: 'Tu semana en un minuto, también por mail.',
      text: 'De lunes a domingo, comparada con la semana anterior: cuánto vendiste, cuánto ganaste y a dónde se fue el resto. En el panel ves además el día por día, los productos que más dejaron y qué campañas perdieron. También podés mirar cómo viene esta semana, hasta hoy. El mail lo activás vos y llega cada lunes.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tu semana en Rentia</b><span>Lunes · 7 al 13 dic</span></div>
        <ul className="rsList">{([['Ganancia real', '▼ -12 %', '$\u00a01.290.000'], ['Facturación', '▲ +8 %', '$\u00a07.420.000'], ['Margen', 'antes 21,3 %', '17,4 %'], ['Órdenes', '▲ +6 %', '158'], ['Inversión publicitaria', '▲ +17 %', '$\u00a01.310.000']] as const).map(([label, delta, value]) => <li key={label}><span>{label}</span><small>{delta}</small><b>{value}</b></li>)}</ul>
      </div>,
    },
    {
      title: 'Qué resolver hoy, en orden.',
      text: 'Acciones junta todo en una lista: lo urgente primero y después lo que más plata mueve. Cada aviso te lleva a donde se arregla. Lo marcás como hecho o pedís que te lo recuerde en 7 días: si sigue pasando, vuelve. Aparte te muestra ideas para ganar más.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para resolver</b><span>últimos 30 días</span></div>
        <ul className="rsList">{([['1 campaña activa pierde plata', 'Urgente', 'r', '$\u00a0182.000'], ['6 carritos para escribirles', 'Para revisar', 'a', '$\u00a0214.500'], ['3 productos sin vender', 'Oportunidad', 'p', '$\u00a0412.000']] as const).map(([label, chip, tone, value]) => <li key={label}><span>{label}</span><i className={`pnState ${tone}`}>{chip}</i><b>{value}</b></li>)}</ul>
      </div>,
    },
    {
      title: 'Alertas con tus propios límites.',
      text: 'Elegís el margen mínimo, cuánto puede caer el margen o las ventas y desde qué inversión mirar una campaña. Las alertas miran siempre tus últimos 30 días y te dicen qué costo fue el que más subió. Las ves en la campana y en Acciones.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Cuándo avisarte</b><span>valores de fábrica</span></div>
        <ul className="rsList">{([['Margen mínimo', 'margen real', '10 %'], ['Caída de margen', 'frente al período anterior', '5 pts'], ['Caída de ventas', 'frente al período anterior', '30 %'], ['Inversión mínima por campaña', 'para tenerla en cuenta', '$\u00a00']] as const).map(([label, hint, value]) => <li key={label}><span>{label}</span><small>{hint}</small><b>{value}</b></li>)}</ul>
      </div>,
    },
    {
      title: 'Los mails justos, para quien los necesita.',
      text: 'Las ventas para despachar, los carritos nuevos, los pagos de tus importaciones que vencen o una conexión que se cortó. Al dueño le llegan todos. En Equipo elegís cuáles le llegan también a cada persona.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Qué mails le llegan</b><span>además de a vos</span></div>
        <ul className="rsList">{([['Ventas para despachar', 'cada mañana', 'Depósito'], ['Carritos abandonados', 'los nuevos', 'Atención'], ['Resumen semanal', 'los lunes', 'Tu socia'], ['Importaciones', 'pagos que vencen', 'Compras']] as const).map(([label, hint, who]) => <li key={label}><span>{label}</span><small>{hint}</small><b>{who}</b></li>)}</ul>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El resumen semanal y las alertas están en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada obligatorio: las alertas vienen con valores de fábrica, como margen mínimo de 10 %, y los cambiás en Acciones → Cuándo avisarte. El aviso de stock sale según lo que tarda en llegarte cada producto. El resumen por mail y el aviso de cosas urgentes vienen apagados: los prendés ahí mismo con una casilla.'],
    ['¿Qué alertas hay?', 'Campañas y productos que pierden plata, productos sin costo cargado, margen o ventas en caída, productos para pedir ya, ventas sin despachar, carritos nuevos, pagos de importaciones, facturas con problemas, el dólar cuando se mueve fuerte, una conexión que falló y, desde la segunda semana del mes, si a este ritmo no cubrís tus gastos fijos.'],
    ['¿Me llegan todas las alertas por mail?', 'No, para no llenarte la casilla. Podés prender un aviso de cosas urgentes: como mucho un mail por día, a la mañana, y solo si hay algo nuevo. Aparte llegan los mails de despachos, carritos, importaciones y conexiones cortadas. El resto lo ves en la campana y en Acciones.'],
    ['¿Le llega a mi equipo?', 'Sí, si vos querés. En Equipo marcás qué mails recibe cada persona, según lo que puede ver. En el panel, cada uno marca sus alertas como vistas u ocultas por su cuenta.'],
    ['¿Y si marco algo como hecho y sigue pasando?', 'Vuelve a aparecer a los 7 días y te lo dice. Lo que ocultás también vuelve si empeora.'],
    ['¿Rentia hace algo solo cuando salta una alerta?', 'No. Te avisa y te lleva a donde se arregla, pero la decisión es tuya. Rentia no cambia tus precios, tu stock ni tus campañas.'],
  ],
  more: ['publicidad', 'inventario', 'despachos-mercado-libre'],
  close: { title: 'Que tus números te avisen a vos.', text: 'Conectá tu tienda, elegí tus límites y empezá cada semana sabiendo qué revisar.' },
};

export const resumenSemanalYAlertasMini: { label: string; visual: ReactNode } = {
  label: 'Acciones',
  visual: <><div className="pnBig">3 urgentes</div><small>una venta sin despachar, una campaña que pierde plata y 4 productos sin costo</small></>,
};
