// Página "Resumen semanal y alertas" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel: components/panel/weekly-summary.tsx, alert-settings.tsx,
// alerts-bell.tsx, lib/alerts.ts, server/weekly-email.ts y los avisos por mail de despachos de
// Mercado Libre (lib/meli-dispatch-notices.ts) y de pagos de importaciones (lib/import-payment-notices.ts).
// Las alertas generales NO se mandan por mail: solo se ven en la campana del panel.
import type { ReactNode } from 'react';
import { PackageCheck } from 'lucide-react';
import WeeklyAlertsDemo from './resumen-semanal-y-alertas-screen';
import type { FeaturePageData } from './types';

export const resumenSemanalYAlertasPage: FeaturePageData = {
  slug: 'resumen-semanal-y-alertas',
  title: 'Resumen semanal por mail y alertas de tu tienda',
  description: 'Tu semana en un minuto: ventas, ganancia y margen, también por mail cada lunes. Y alertas cuando una campaña pierde plata, el stock se termina o vence un despacho de Mercado Libre.',
  tag: 'RESUMEN SEMANAL Y ALERTAS',
  heading: ['Lo importante de tu tienda,', 'sin salir a buscarlo.'],
  lead: 'Cada lunes, tu semana resumida en un minuto: cuánto vendiste, cuánto ganaste y qué conviene revisar, también por mail. Y en el panel, alertas cuando algo se sale de lo normal: una campaña que pierde plata, un producto que se queda sin stock o un despacho que vence.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <WeeklyAlertsDemo/>,
  vs: {
    title: 'Lo que cambia cuando tus números te avisan',
    today: ['Te enterás a fin de mes de que una campaña venía perdiendo plata.', 'Para saber cómo te fue la semana, abrís cinco pantallas y una planilla.', 'El stock se termina y te das cuenta cuando ya no podés vender.', 'Un despacho de Mercado Libre se atrasa y te baja la reputación.'],
    rentia: ['La campana del panel te avisa cuando una campaña activa pierde plata.', 'El lunes tenés la semana resumida en un minuto, también por mail.', 'Te avisa cuando el stock alcanza para menos días de los que elegiste.', 'A la mañana te llega un mail con los despachos que vencen ese día.'],
  },
  calc: {
    title: 'El margen que vigilan las alertas, sin letra chica',
    lead: 'La semana del 7 al 13 de diciembre, de punta a punta:',
    items: [['Ventas', '$\u00a07.420.000', 'de la semana'], ['Costos de las ventas', '−\u00a0$\u00a03.840.000', 'producto, envío, comisiones, impuestos y otros'], ['Publicidad', '−\u00a0$\u00a01.310.000', 'Meta, Google, TikTok, Mercado Libre'], ['Gastos fijos', '−\u00a0$\u00a0980.000', 'la parte de esa semana'], ['Ganancia real', '$\u00a01.290.000 (17,4 %)', 'margen real']],
    note: <>La semana anterior el margen real fue 21,3 %: bajó <b>3,9 puntos</b>. Con el aviso de caída en 5 puntos, que es el que viene de fábrica, la alerta todavía no aparece; si lo bajás a 3, sí. El mail del lunes te marca &quot;Tu margen bajó&quot; cuando cae más de 3 puntos.</>,
  },
  features: [
    {
      title: 'Tu semana en un minuto, también por mail.',
      text: 'De lunes a domingo, comparada con la semana anterior: facturación, ganancia, margen, órdenes, ticket y publicidad. En el panel ves además el día por día, los productos que más dejaron y qué campañas ganaron o perdieron. El mail lo activás vos y llega cada lunes.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tu semana en Rentia</b><span>Lunes · 7 al 13 dic</span></div>
        <ul className="rsList">{([['Ganancia real', '▼ -12 %', '$\u00a01.290.000'], ['Facturación', '▲ +8 %', '$\u00a07.420.000'], ['Margen', 'antes 21,3 %', '17,4 %'], ['Órdenes', '▲ +6 %', '158'], ['Inversión publicitaria', '▲ +17 %', '$\u00a01.310.000']] as const).map(([label, delta, value]) => <li key={label}><span>{label}</span><small>{delta}</small><b>{value}</b></li>)}</ul>
      </div>,
    },
    {
      title: 'Alertas con tus propios límites.',
      text: 'Elegís el margen mínimo, cuánto puede caer el margen o las ventas, para cuántos días de stock querés tener y desde qué inversión mirar una campaña. La campana del panel te avisa cuando algo se pasa y cada alerta te lleva a la sección para resolverlo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Cuándo avisarte</b><span>valores de fábrica</span></div>
        <ul className="rsList">{([['Margen mínimo', 'margen real', '10 %'], ['Caída de margen', 'frente al período anterior', '5 pts'], ['Caída de ventas', 'frente al período anterior', '30 %'], ['Stock mínimo', 'días que alcanza', '14 días'], ['Inversión mínima por campaña', 'para tenerla en cuenta', '$\u00a00']] as const).map(([label, hint, value]) => <li key={label}><span>{label}</span><small>{hint}</small><b>{value}</b></li>)}</ul>
      </div>,
    },
    {
      title: 'Lo urgente de Mercado Libre y tus importaciones, por mail.',
      text: 'Si vendés en Mercado Libre, a la mañana te llega un mail con los despachos que vencen ese día, y otro si alguno se atrasa. Si cargaste importaciones, te avisa cuando faltan 3 días para un pago y si alguno venció sin marcarse como pagado.',
      visual: <div className="pnCard pnAlert"><PackageCheck aria-hidden="true"/><div><b>Hoy vencen 3 despachos de Mercado Libre</b><small>Despachalos antes de la hora que pide Mercado Libre para cuidar tu reputación. El primero, antes de las 13:00.</small></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. El resumen semanal y las alertas están en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Nada obligatorio: las alertas vienen con valores de fábrica, como margen mínimo de 10 % y stock para 14 días, y los cambiás en Acciones → Cuándo avisarte. El resumen por mail viene apagado: lo activás con una casilla. Los límites y el mail los cambia el propietario o un administrador.'],
    ['¿Qué alertas hay?', 'Campañas activas que pierden plata, productos que pierden, SKU sin costo, margen bajo o en caída, ventas en caída, stock que se termina, despachos de Mercado Libre atrasados o que vencen hoy, cambios en el envío gratis de Mercado Libre, pagos de importaciones, una conexión que falló y, desde la segunda semana del mes, si a este ritmo no cubrís tus gastos fijos.'],
    ['¿Me llegan todas las alertas por mail?', 'No. Por mail llegan el resumen de los lunes, si lo activás, los despachos de Mercado Libre y los pagos de importaciones. Las demás alertas las ves en la campana del panel. El resumen lo apagás cuando quieras.'],
    ['¿Le llega a mi equipo?', 'Los mails llegan a la casilla del propietario de la cuenta. Las alertas de la campana las ve el equipo en el panel, y cada persona las marca como vistas u ocultas por su cuenta. Si la situación cambia, vuelven a aparecer.'],
    ['¿Rentia hace algo solo cuando salta una alerta?', 'No. Rentia te avisa y te lleva a la sección para mirarlo, pero la decisión es tuya. Nunca pausa campañas ni cambia precios o stock.'],
  ],
  more: ['publicidad', 'inventario', 'despachos-mercado-libre'],
  close: { title: 'Que tus números te avisen a vos.', text: 'Conectá tu tienda, elegí tus límites y empezá cada semana sabiendo qué revisar.' },
};

export const resumenSemanalYAlertasMini: { label: string; visual: ReactNode } = {
  label: 'Alertas',
  visual: <><div className="pnBig">3 urgentes</div><small>un despacho atrasado, una campaña que pierde plata y 4 SKU sin costo</small></>,
};
