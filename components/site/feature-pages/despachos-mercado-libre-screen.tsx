'use client';

// Pantalla que se puede tocar de la página "Despachos de Mercado Libre". Datos ilustrativos. Sigue
// las reglas del panel: atrasada si ya pasó la hora límite que da Mercado Libre, "vence hoy" si es
// hoy y todavía no pasó; primero las atrasadas. La reputación usa los límites del verde (Argentina).
import './despachos-mercado-libre.css';
import { useState } from 'react';
import { PackageCheck } from 'lucide-react';

type Day = 'ayer' | 'hoy' | 'mañana' | 'lunes';
type Sale = { number: string; title: string; units: number; day: Day; time: string; at: number };
// "at": horas desde las 0:00 de hoy, para comparar con la hora elegida.
const SALES: Sale[] = [
  { number: '2000011190', title: 'Kit hidratación', units: 1, day: 'ayer', time: '18:00', at: -6 },
  { number: '2000011234', title: 'Protector solar FPS 50', units: 2, day: 'hoy', time: '13:00', at: 13 },
  { number: '2000011251', title: 'Crema niacinamida', units: 1, day: 'hoy', time: '13:00', at: 13 },
  { number: '2000011263', title: 'Agua micelar 400 ml', units: 1, day: 'hoy', time: '13:00', at: 13 },
  { number: '2000011270', title: 'Sérum vitamina C', units: 1, day: 'hoy', time: '15:00', at: 15 },
  { number: '2000011288', title: 'Protector solar FPS 50', units: 1, day: 'mañana', time: '13:00', at: 37 },
  { number: '2000011295', title: 'Tónico exfoliante', units: 1, day: 'mañana', time: '13:00', at: 37 },
  { number: '2000011301', title: 'Crema niacinamida', units: 3, day: 'lunes', time: '13:00', at: 109 },
];
type State = 'overdue' | 'today' | 'upcoming';
const clock = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;
const plural = (count: number, one: string, many: string) => count === 1 ? one : many.replace('{n}', String(count));

// Reputación de ejemplo: 412 ventas en los últimos 60 días, color verde. Límites del verde en Argentina.
const SALES_60 = 412;
const METRICS = [
  { label: 'Reclamos', value: 2, limit: 0.015 },
  { label: 'Cancelaciones', value: 0, limit: 0.01 },
  { label: 'Despachos con demora', value: 38, limit: 0.10 },
].map(metric => {
  const rate = metric.value / SALES_60, left = Math.max(0, Math.floor(metric.limit * SALES_60) - metric.value);
  const tone = rate > metric.limit ? 'r' : rate >= metric.limit * 0.8 || left <= 2 ? 'a' : 'g';
  return { ...metric, rate, left, tone, word: tone === 'r' ? 'Pasaste el límite' : tone === 'a' ? 'Ajustado' : 'Bien' };
});
const pct = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
const delayLeft = METRICS[2].left;

export default function DispatchDemo() {
  const [now, setNow] = useState(10);
  const rank: Record<State, number> = { overdue: 0, today: 1, upcoming: 2 };
  const items = SALES.map(sale => ({ ...sale, state: (sale.at < now ? 'overdue' : sale.day === 'hoy' ? 'today' : 'upcoming') as State }))
    .sort((a, b) => rank[a.state] - rank[b.state] || a.at - b.at);
  const count = (state: State) => items.filter(item => item.state === state).length;
  const overdue = count('overdue'), today = count('today'), upcoming = count('upcoming');
  const firstToday = items.find(item => item.state === 'today');
  return <div className="pnDemo">
    <div className="pnDemoBar"><b>Despachos de Mercado Libre</b><span>Ejemplo de un día de trabajo</span></div>
    <div className="dspClock" style={{ marginTop: 14 }}>
      <label htmlFor="dsp-clock">Mové la hora y mirá cómo cambia la lista: son las <b>{clock(now)}</b><input id="dsp-clock" type="range" min={8} max={17} step={0.5} value={now} onChange={event => setNow(Number(event.target.value))}/></label>
    </div>
    <p className="pnHurt">{today > 0
      ? <><b>{overdue ? plural(overdue, '1 venta atrasada', '{n} ventas atrasadas') + ' y ' : ''}{plural(today, '1 vence hoy', '{n} vencen hoy')}:</b> la primera hay que despacharla antes de las {firstToday?.time}. Te quedan {delayLeft} despachos con demora antes de bajar de verde.</>
      : <><b>Se pasaron los plazos de hoy: {plural(overdue, '1 venta atrasada', '{n} ventas atrasadas')}.</b> Despachalas cuanto antes: cada venta que sale tarde cuenta como demora, y te quedan {delayLeft} antes de bajar de verde.</>}</p>
    <div className="dspGrid">
      <section className="dspBox" aria-label="Para despachar">
        <h3><PackageCheck aria-hidden="true"/>Para despachar</h3>
        <div className="dspSummary">
          {overdue > 0 && <i className="pnState r">{plural(overdue, '1 atrasada', '{n} atrasadas')}</i>}
          {today > 0 && <i className="pnState a">{plural(today, '1 vence hoy', '{n} vencen hoy')}</i>}
          {upcoming > 0 && <i className="pnState p">{plural(upcoming, '1 para los próximos días', '{n} para los próximos días')}</i>}
        </div>
        <ul className="dspList">
          {items.map(item => <li key={item.number} className={item.state}>
            <span><b>#{item.number}</b><small>{item.title}{item.units > 1 ? ` · ${item.units} unidades` : ''}</small></span>
            <span className="dspWhen"><small>Despachar antes de</small><b>{item.day}, {item.time}</b>{item.state === 'overdue' ? <i className="pnState r">Atrasada</i> : item.state === 'today' ? <i className="pnState a">Vence hoy</i> : null}</span>
          </li>)}
        </ul>
        <p className="dspFoot">El plazo de cada venta lo informa Mercado Libre. Si sale después, cuenta como despacho con demora en tu reputación.</p>
      </section>
      <section className="dspBox" aria-label="Tu reputación en Mercado Libre">
        <h3>Tu reputación</h3>
        <div className="dspRepHead"><span className="dspColor"><i/>Verde</span></div>
        <div className="dspScale" role="img" aria-label="Color actual: verde">{[0, 1, 2, 3, 4].map(index => <i key={index} className={index === 4 ? 'on' : ''}/>)}</div>
        <p className="dspRepLine">Te quedan {delayLeft} despachos con demora antes de bajar de color.</p>
        <ul className="dspMetrics">{METRICS.map(metric => <li key={metric.label} className="dspMetric">
          <div><span>{metric.label}</span><b>{metric.value} <small>({pct(metric.rate)})</small></b></div>
          <div className="dspBar" aria-hidden="true"><i className={metric.tone} style={{ width: `${Math.min(100, metric.rate / metric.limit * 100)}%` }}/></div>
          <div><small>{metric.word} · te {metric.left === 1 ? 'queda' : 'quedan'} {metric.left} antes de bajar</small><small>Límite {pct(metric.limit)}</small></div>
        </li>)}</ul>
        <p className="dspFoot">Sobre {SALES_60} ventas de los últimos 60 días: cuantas más ventas tenés, más lejos quedás del límite.</p>
      </section>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. En Rentia la hora es la real y la lista se actualiza sola.</small>
  </div>;
}
