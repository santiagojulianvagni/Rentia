// Página "Eventos especiales" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (components/panel/sales-events.tsx y lib/sales-events.ts):
// días normales = 4 semanas anteriores salteando la semana previa, ganancia antes de gastos fijos,
// semana siguiente comparada recién cuando pasaron 7 días, hasta 31 días por evento.
import type { ReactNode } from 'react';
import { Lightbulb } from 'lucide-react';
import SalesEventsDemo from './eventos-especiales-screen';
import type { FeaturePageData } from './types';

export const eventosEspecialesPage: FeaturePageData = {
  slug: 'eventos-especiales',
  title: 'Resultados de Hot Sale, Cyber Monday y tus promos',
  description: '¿El Hot Sale, el Cyber Monday o tu promo te dejaron más plata, o solo más ventas? Rentia compara cada evento con tus días normales y con la semana siguiente.',
  tag: 'EVENTOS ESPECIALES',
  heading: ['¿El Hot Sale te dejó más plata', 'o solo más ventas?'],
  lead: 'Cargá el evento y Rentia lo compara con tus días normales: ventas, margen, publicidad y, sobre todo, cuánta ganancia de más te dejó. También mira la semana siguiente, para saber si solo adelantaste ventas.',
  worksWith: ['tiendanube', 'shopify', 'mercadolibre', 'meta', 'google', 'tiktok'],
  screen: <SalesEventsDemo/>,
  vs: {
    title: 'Lo que cambia cuando medís el evento por ganancia',
    today: ['Mirás cuánto vendiste en el Hot Sale y das por hecho que te fue bien.', 'Comparás con "la semana pasada", que justo fue floja porque todos esperaban las ofertas.', 'Los descuentos y la publicidad extra se pierden en el total del mes.', 'No sabés si el evento le sacó ventas a la semana siguiente.'],
    rentia: ['Ves cuánta ganancia de más te dejó, después de costos y publicidad.', 'Lo compara con tus días normales, salteando la semana previa.', 'Margen, publicidad y ROAS del evento, al lado de días normales.', 'Revisa la semana siguiente y te dice si las ventas solo se adelantaron.'],
  },
  calc: {
    lead: 'El Cyber Monday 2026, 3 días, contra 3 días normales:',
    items: [['Ventas', '$\u00a08.250.000', 'del evento'], ['Costos de esas ventas', '−\u00a0$\u00a05.527.500', 'producto, envío, comisiones, impuestos y otros'], ['Publicidad', '−\u00a0$\u00a01.350.000', 'de esos 3 días'], ['Ganancia del evento', '$\u00a01.372.500', 'antes de gastos fijos'], ['3 días normales', '−\u00a0$\u00a0885.000', '$\u00a0295.000 por día'], ['Te dejó de más', '$\u00a0487.500', 'frente a días normales']],
    note: <>Los días normales salen de tus 4 semanas anteriores (28 de septiembre al 25 de octubre), salteando la semana previa. Pero ojo: la semana siguiente ganaste <b>18 % menos</b> que una normal, así que parte de esas ventas solo se adelantaron.</>,
  },
  features: [
    {
      title: 'Contra tus días normales, no contra cualquier semana.',
      text: 'Rentia toma tu promedio por día de las 4 semanas anteriores y saltea la semana previa al evento, cuando mucha gente deja de comprar para esperar las ofertas. Así el evento no parece mejor de lo que fue.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Cómo arma la comparación</b><span>Hot Sale 2026</span></div>
        <div className="eeWindow"><span>4 semanas normales<br/>6 abr al 3 may</span><span className="skip">Semana previa<br/>no cuenta</span><span className="ev">Evento<br/>11 al 13 may</span><span className="after">Semana siguiente<br/>14 al 20 may</span></div>
        <small className="pnNote" style={{ marginTop: 0 }}>Los gastos fijos quedan afuera: se pagan igual haya evento o no.</small>
      </div>,
    },
    {
      title: 'Cualquier fecha, también las que ya pasaron.',
      text: 'Hot Sale, Cyber Monday, Black Friday, el Día de la Madre o tu propia promo: le ponés nombre y días, hasta 31. Si ya pasó, se calcula con tu historial; si está en curso, se actualiza a medida que entran ventas.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Tus eventos</b><span>tocás uno y ves la comparación</span></div>
        {([['11–13 may', 'Hot Sale 2026', '3 días'], ['12–18 oct', 'Día de la Madre', '7 días'], ['2–4 nov', 'Cyber Monday 2026', '3 días']] as const).map(([days, name, length]) => <div key={name} className="pnCostRow" style={{ gridTemplateColumns: '76px 1fr auto' }}><small>{days}</small><span>{name}</span><b>{length}</b></div>)}
        <div className="eeChips">{['Black Friday', 'Navidad', 'Lanzamiento', 'Promoción propia'].map(name => <span key={name}>+ {name}</span>)}</div>
      </div>,
    },
    {
      title: 'Lo que tenés que mirar para el próximo.',
      text: 'Si el margen cayó mucho o si pusiste más publicidad y cada peso vendió menos, Rentia te lo marca. Así decidís con números si conviene repetirlo, con qué descuento y cuánta publicidad.',
      visual: <div className="pnCard pnAlert"><Lightbulb aria-hidden="true"/><div><b>El margen bajó de 43 % a 29 %</b><small>Revisá descuentos y cuotas en los productos de menor margen. Además, invertiste bastante más en publicidad y cada peso trajo menos ventas que en días normales.</small></div></div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Eventos especiales está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Solo el nombre del evento y los días que duró. Para que la ganancia sea real, conviene tener cargado el costo de tus productos y conectadas tus cuentas de publicidad. Los eventos los crea el propietario o un administrador de la tienda.'],
    ['¿Contra qué lo compara?', 'Contra tu promedio por día de las 4 semanas anteriores, salteando la semana previa al evento. Si en esas 4 semanas hubo otra promo, también entra en el promedio: tenelo en cuenta al leer el resultado.'],
    ['¿Cuándo veo la semana siguiente?', 'Cuando pasaron 7 días desde que terminó el evento. Si cae 15 % o más por debajo de una semana normal, te avisa que parte de las ventas solo se adelantaron.'],
    ['¿Por qué la ganancia es antes de gastos fijos?', 'Porque el alquiler, los sueldos o las herramientas se pagan igual haya evento o no. Así ves solo lo que cambió por el evento: las ventas, el costo de esas ventas y la publicidad.'],
    ['¿Lo puedo ver por producto o por canal?', 'No: el evento se mide con el total de tus canales conectados. Para ver qué productos vendiste esos días, elegí las mismas fechas en Productos. Rentia tampoco sabe qué descuento pusiste: lo ves reflejado en el margen.'],
  ],
  more: ['publicidad', 'productos', 'resumen-semanal-y-alertas'],
  close: { title: 'El próximo evento, medilo por lo que te deja.', text: 'Conectá tu tienda, cargá tu último Hot Sale o Cyber Monday y mirá si de verdad te convino.' },
};

export const eventosEspecialesMini: { label: string; visual: ReactNode } = {
  label: 'Eventos',
  visual: <><div className="pnBig">+ $&nbsp;487.500</div><small>de ganancia extra dejó el Cyber Monday frente a 3 días normales</small></>,
};
