'use client';

// Pantalla que se puede tocar de la página "Despachos". Datos ilustrativos; el día de ejemplo es el martes 15 de
// diciembre. Sigue al panel (components/panel/dispatch.tsx): una tarjeta por canal, el plazo de Mercado Libre lo pone
// Mercado Libre y el de Tiendanube y Shopify lo elige la tienda, en días hábiles desde que se cobró la venta.
import './despachos-mercado-libre.css';
import { useState } from 'react';
import { Check } from 'lucide-react';

type Channel = 'tiendanube' | 'mercadolibre' | 'shopify';
const CHANNELS: Record<Channel, { name: string; logo: string }> = {
  tiendanube: { name: 'Tiendanube', logo: '/brands/tiendanube-icon.png' },
  mercadolibre: { name: 'Mercado Libre', logo: '/brands/mercado-libre-icon.png' },
  shopify: { name: 'Shopify', logo: '/brands/shopify.svg' },
};
// paid: días hábiles que pasaron desde que se cobró. due + time: el plazo que pone Mercado Libre.
type Sale = { channel: Channel; number: string; title: string; units?: number; packed?: number; paid?: number; due?: number; time?: string };
const SALES: Sale[] = [
  { channel: 'tiendanube', number: '1187', title: 'Kit hidratación', paid: 3 },
  { channel: 'tiendanube', number: '1190', title: 'Sérum vitamina C', paid: 2 },
  { channel: 'tiendanube', number: '1192', title: 'Crema niacinamida', units: 2, paid: 2 },
  { channel: 'tiendanube', number: '1196', title: 'Protector solar FPS 50', paid: 0 },
  { channel: 'mercadolibre', number: '2000011234', title: 'Protector solar FPS 50', units: 2, due: 0, time: '13:00' },
  { channel: 'mercadolibre', number: '2000011270', title: 'Sérum vitamina C', due: 0, time: '15:00' },
  { channel: 'mercadolibre', number: '2000011288', title: 'Agua micelar 400 ml', units: 2, packed: 2, due: 1, time: '13:00' },
  { channel: 'shopify', number: '2041', title: 'Crema niacinamida', paid: 2 },
  { channel: 'shopify', number: '2043', title: 'Tónico exfoliante', paid: 1 },
];
const DAYS = [0, 1, 2, 3, 5, 7];
const daysLabel = (days: number) => days === 0 ? 'El mismo día' : days === 1 ? '1 día hábil' : `${days} días hábiles`;
// Días hábiles alrededor del martes 15 de diciembre de 2026.
const WHEN: Record<string, string> = { '-3': 'jueves 10 de diciembre', '-2': 'viernes 11 de diciembre', '-1': 'ayer', 0: 'hoy', 1: 'mañana', 2: 'jueves 17 de diciembre', 3: 'viernes 18 de diciembre', 4: 'lunes 21 de diciembre', 5: 'martes 22 de diciembre', 6: 'miércoles 23 de diciembre', 7: 'jueves 24 de diciembre' };

// Reputación de ejemplo: 412 ventas en los últimos 60 días, color verde. Límites del verde en Argentina.
const SALES_60 = 412;
const METRICS = [
  { label: 'Reclamos', value: 2, limit: 0.015 },
  { label: 'Cancelaciones', value: 0, limit: 0.01 },
  { label: 'Despachos con demora', value: 38, limit: 0.10 },
].map(metric => {
  const rate = metric.value / SALES_60, left = Math.max(0, Math.floor(metric.limit * SALES_60) - metric.value);
  return { ...metric, rate, left, tone: rate >= metric.limit * 0.8 || left <= 2 ? 'a' : 'g' };
});
const pct = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
const plural = (count: number, one: string, many: string) => count === 1 ? one : `${count} ${many}`;

export default function DispatchDemo() {
  const [only, setOnly] = useState<Channel | null>(null);
  const [days, setDays] = useState(2);
  const [done, setDone] = useState<string[]>([]);
  const items = SALES.filter(sale => !done.includes(sale.number)).map(sale => {
    const left = sale.due ?? days - (sale.paid ?? 0);
    return { ...sale, left, state: left < 0 ? 'overdue' : left === 0 ? 'today' : 'upcoming' };
  }).sort((a, b) => a.left - b.left || (a.time ?? '').localeCompare(b.time ?? ''));
  const today = items.filter(item => item.state === 'today').length, overdue = items.filter(item => item.state === 'overdue').length;
  const last = done.at(-1), groups = (Object.keys(CHANNELS) as Channel[]).filter(channel => !only || only === channel);
  return <div className="pnDemo">
    <div className="pnDemoBar"><b>Despachos</b><span>Lo que te falta mandar en cada canal y hasta cuándo tenés</span></div>
    <div className="dspChips" role="group" aria-label="Ver un canal">
      <button type="button" className={only ? '' : 'on'} aria-pressed={!only} onClick={() => setOnly(null)}>Todos <b>{items.length}</b></button>
      {(Object.keys(CHANNELS) as Channel[]).map(channel => <button type="button" key={channel} className={only === channel ? 'on' : ''} aria-pressed={only === channel} onClick={() => setOnly(channel)}><img src={CHANNELS[channel].logo} alt=""/>{CHANNELS[channel].name} <b>{items.filter(item => item.channel === channel).length}</b></button>)}
    </div>
    <p className="pnHurt">{overdue + today > 0
      ? <><b>{[overdue ? plural(overdue, '1 venta atrasada', 'ventas atrasadas') : '', today ? plural(today, '1 vence hoy', 'vencen hoy') : ''].filter(Boolean).join(' y ')}.</b> Cada venta tiene su fecha: la de Mercado Libre la pone Mercado Libre y la de tu tienda la elegís vos en «Mi plazo».</>
      : <><b>Hoy no te vence nada.</b> Lo que queda tiene fecha para más adelante.</>}</p>
    {last && <p className="dspDone" role="status"><Check aria-hidden="true"/><span>Listo, sacamos la venta #{last} de la lista.</span><button type="button" onClick={() => setDone(list => list.slice(0, -1))}>Deshacer</button></p>}
    <div className={`dspGrid n${groups.length}`}>
      {groups.map(channel => { const rows = items.filter(item => item.channel === channel), meli = channel === 'mercadolibre', late = rows.filter(row => row.state === 'overdue').length, due = rows.filter(row => row.state === 'today').length, later = rows.length - late - due;
        return <section key={channel} className="dspBox" aria-label={`Para despachar: ${CHANNELS[channel].name}`}>
          <header className="dspHead"><img src={CHANNELS[channel].logo} alt=""/><div><h3>{CHANNELS[channel].name}</h3><small>El plazo {meli ? 'lo pone Mercado Libre' : 'lo elegís vos'}</small></div>
            {!meli && <label><small>Mi plazo</small><select value={days} aria-label={`Mi plazo para ${CHANNELS[channel].name}`} onChange={event => setDays(Number(event.target.value))}>{DAYS.map(value => <option key={value} value={value}>{daysLabel(value)}</option>)}</select></label>}</header>
          <div className="dspSummary">
            {late > 0 && <i className="pnState r">{plural(late, '1 atrasada', 'atrasadas')}</i>}
            {due > 0 && <i className="pnState a">{plural(due, '1 vence hoy', 'vencen hoy')}</i>}
            {later > 0 && <i className="pnState p">{plural(later, '1 con tiempo', 'con tiempo')}</i>}
          </div>
          {rows.length ? <ul className="dspList">{rows.map(row => <li key={row.number} className={row.state}>
            <span><b>#{row.number}</b><small>{row.title}{(row.units ?? 1) > 1 ? ` · ${row.units} unidades` : ''}</small>{row.packed && <small>{row.packed} ventas en el mismo paquete</small>}</span>
            <span className="dspWhen"><small>{row.state === 'overdue' ? 'Tenías hasta' : 'Tenés hasta'}</small><b>{WHEN[row.left]}{row.time ? `, ${row.time}` : ''}</b></span>
            {!meli && <button type="button" onClick={() => setDone(list => [...list, row.number])}>Ya la despaché</button>}
          </li>)}</ul> : <p className="dspFoot">No tenés nada para despachar acá.</p>}
          {rows.length > 0 && <p className="dspFoot">{meli ? 'Si sale después de esa hora, cuenta como demora en tu reputación.' : `Se cuenta en días hábiles desde que se cobró. Cuando la marcás como enviada en ${CHANNELS[channel].name}, sale sola de acá.`}</p>}
        </section>; })}
    </div>
    {(!only || only === 'mercadolibre') && <section className="dspBox dspRep" aria-label="Tu reputación en Mercado Libre">
      <header className="dspHead"><img src="/brands/mercado-libre-icon.png" alt=""/><div><h3>Tu reputación en Mercado Libre</h3><small>{SALES_60} ventas en los últimos 60 días</small></div><span className="dspColor"><i/>Verde</span></header>
      <ul className="dspMetrics">{METRICS.map(metric => <li key={metric.label} className="dspMetric">
        <div><span>{metric.label}</span><b>{metric.value} <small>({pct(metric.rate)})</small></b></div>
        <div className="dspBar" aria-hidden="true"><i className={metric.tone} style={{ width: `${Math.min(100, metric.rate / metric.limit * 100)}%` }}/></div>
        <div><small>Te quedan {metric.left} antes de bajar de color</small><small>Límite {pct(metric.limit)}</small></div>
      </li>)}</ul>
    </section>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: elegí un canal, cambiá «Mi plazo» o marcá una venta como despachada.</small>
  </div>;
}
