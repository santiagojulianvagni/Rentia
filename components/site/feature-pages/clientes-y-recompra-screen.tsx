'use client';

// Pantalla que se puede tocar de la página "Clientes y recompra". Datos ilustrativos de una tienda de cosmética.
// Copia dos secciones del panel: «Clientes» (components/panel/customers.tsx, customer-people.tsx y
// customer-when-where.tsx) y «Cuánto vale un cliente» (components/panel/lifetime.tsx y lifetime-months.tsx).
import './clientes-y-recompra.css';
import { useState } from 'react';
import { Check, MessageCircle, Star } from 'lucide-react';
import { rangeFill } from './range-fill';

const money = (value: number) => `${Math.round(value) < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const count = (value: number) => value.toLocaleString('es-AR');

// Clientes · noviembre: 402 nuevos (1 compra cada uno) y 76 que volvieron (118 compras). 520 ventas, $ 21.978.600.
const NEW = { customers: 402, sale: 41200, profit: 15656 }, BACK = { customers: 76, orders: 118, sale: 45900, profit: 17442 };
const NOVEMBER_ADS = 6600000, BUYERS = NEW.customers + BACK.customers, ORDERS = NEW.customers + BACK.orders;
const ADS_EACH = NOVEMBER_ADS / NEW.customers, NEW_LEFT = NEW.profit - ADS_EACH;

type Person = { id: string; product: string; when: string; times: number; total: number; profit: number; note?: string };
type PeopleTab = 'ahora' | 'viejos' | 'escritos' | 'volvieron';
const PEOPLE: Record<PeopleTab, { label: string; note: string; total: number; rows: Person[] }> = {
  ahora: { label: 'Es el momento', note: 'Compraron por última vez hace entre 40 y 94 días. Primero, los que más veces te compraron.', total: 96, rows: [
    { id: '4821', product: 'Crema hidratante 50 g', when: 'hace 44 días', times: 3, total: 142700, profit: 54200 },
    { id: '4790', product: 'Sérum vitamina C 30 ml', when: 'hace 51 días', times: 2, total: 96300, profit: 36600 },
    { id: '4803', product: 'Jabón de avena', when: 'hace 48 días', times: 1, total: 38900, profit: 14800 },
  ] },
  viejos: { label: 'Hace mucho que no vuelven', note: 'Pasaron más de 94 días. Es más difícil que vuelvan: probá con los que más te compraron.', total: 214, rows: [
    { id: '3967', product: 'Protector solar FPS 50', when: 'hace 4 meses', times: 4, total: 187400, profit: 71200 },
    { id: '3812', product: 'Agua micelar 400 ml', when: 'hace 5 meses', times: 2, total: 61200, profit: 23300 },
  ] },
  escritos: { label: 'Ya les escribiste', note: 'Les escribiste y todavía no compraron. No te los volvemos a sugerir hasta que pasen 90 días.', total: 18, rows: [
    { id: '4688', product: 'Crema niacinamida 50 g', when: 'hace 57 días', times: 2, total: 88500, profit: 33600 },
  ] },
  volvieron: { label: 'Volvieron', note: 'Compraron hasta 30 días después de tu mensaje: $\u00a0203.400 en total.', total: 4, rows: [
    { id: '4944', product: 'Sérum vitamina C 30 ml', when: 'hace 6 días', times: 3, total: 131900, profit: 50100, note: 'Volvió después de tu mensaje: $\u00a052.300' },
  ] },
};

const WHO: Record<string, [string, number][]> = {
  'Dónde están': [['Buenos Aires', 239], ['CABA', 109], ['Córdoba', 47], ['Santa Fe', 36], ['Mendoza', 21], ['Otras', 68]],
  'Cómo pagan': [['Tarjeta de crédito', 250], ['Transferencia', 114], ['Dinero en cuenta', 73], ['Tarjeta de débito', 57], ['Efectivo', 26]],
  'En cuántas cuotas': [['3 cuotas', 213], ['1 pago', 198], ['6 cuotas', 109]],
};

// Cuánto vale un cliente · últimos 12 meses: 2.660 clientes nuevos, $ 19.000.000 en publicidad.
const FIRST = 17550, LATER = 5782, WORTH = FIRST + LATER, CUSTOMERS = 2660, SPEND = 19000000, COST = SPEND / CUSTOMERS, RATE = 24;
const NOW = { spend: 4100000, customers: 250 }, NOW_COST = NOW.spend / NOW.customers;
const RETURNS: [number, number, number][] = [[30, 9, 2246], [60, 15, 1890], [90, 19, 1610], [180, 23, 980]];
// Por mes de primera compra. rate: % que volvió a comprar en cada mes; value: lo que había dejado cada cliente hasta ese mes.
const COHORTS: { month: string; customers: number; cost: number; recovered: string; rate: number[]; value: number[] }[] = [
  { month: 'Dic 2026', customers: 214, cost: 16000, recovered: 'En la primera compra', rate: [2], value: [16568] },
  { month: 'Nov 2026', customers: 402, cost: ADS_EACH, recovered: '1 mes después', rate: [3, 6], value: [15656, 16758] },
  { month: 'Oct 2026', customers: 312, cost: 8333, recovered: 'En la primera compra', rate: [5, 11, 7], value: [17974, 20140, 21622] },
  { month: 'Sep 2026', customers: 266, cost: 7143, recovered: 'En la primera compra', rate: [4, 8, 6, 5], value: [17062, 18658, 19912, 20938] },
  { month: 'Ago 2026', customers: 251, cost: 6900, recovered: 'En la primera compra', rate: [3, 10, 7, 5, 4], value: [17404, 19266, 20634, 21622, 22420] },
  { month: 'Jul 2026', customers: 238, cost: 6500, recovered: 'En la primera compra', rate: [4, 9, 6, 5, 4, 3], value: [17556, 19342, 20558, 21660, 22534, 23256] },
];

type Tab = 'Clientes' | 'Cuánto vale un cliente';

function Bars({ rows }: { rows: { label: string; value: string; width: number; foot: string }[] }) {
  return <ul className="crBars">{rows.map(row => <li key={row.label}>
    <div><span>{row.label}</span><b>{row.value}</b></div>
    <i><i style={{ width: `${row.width}%` }}/></i>
    <small>{row.foot}</small>
  </li>)}</ul>;
}

function Clients() {
  const [tab, setTab] = useState<PeopleTab>('ahora');
  const [written, setWritten] = useState<string[]>([]);
  const [who, setWho] = useState('Dónde están');
  const moved = (['ahora', 'viejos'] as const).map(key => PEOPLE[key].rows.filter(row => written.includes(row.id)));
  const rows = tab === 'ahora' || tab === 'viejos' ? PEOPLE[tab].rows.filter(row => !written.includes(row.id)) : tab === 'escritos' ? [...moved.flat(), ...PEOPLE.escritos.rows] : PEOPLE.volvieron.rows;
  const totals: Record<PeopleTab, number> = { ahora: PEOPLE.ahora.total - moved[0].length, viejos: PEOPLE.viejos.total - moved[1].length, escritos: PEOPLE.escritos.total + written.length, volvieron: PEOPLE.volvieron.total };
  const line = (label: string, value: string, tone = '') => <div className={tone}><span>{label}</span><b>{value}</b></div>;
  return <>
    <div className="crKpis">
      <div><small>Clientes que compraron</small><b>{BUYERS}</b><span>107 más que en el período anterior</span></div>
      <div><small>Nuevos</small><b>{NEW.customers}</b><span>{Math.round(NEW.customers / BUYERS * 100)} % de los que compraron</span></div>
      <div><small>Volvieron a comprar</small><b>{BACK.customers}</b><span>{Math.round(BACK.customers / BUYERS * 100)} % de los que compraron</span></div>
      <div><small>Gasto por cliente</small><b>{money((NEW.customers * NEW.sale + BACK.orders * BACK.sale) / BUYERS)}</b><span>{(ORDERS / BUYERS).toFixed(2).replace('.', ',')} compras cada uno</span></div>
    </div>

    <div className="crBox crGap">
      <div className="crBoxHead"><div><b>¿Cuánto te deja cada uno?</b><small>Por venta, en promedio, con tus costos, envíos, comisiones e impuestos.</small></div></div>
      <div className="crWorth">
        <section><h4>Un cliente nuevo</h4>{line('Compra', money(NEW.sale))}{line('Te deja la venta', money(NEW.profit))}{line('Publicidad para conseguirlo', money(-ADS_EACH))}{line(NEW_LEFT < 0 ? 'Perdés' : 'Te queda', money(Math.abs(NEW_LEFT)), NEW_LEFT < 0 ? 'total bad' : 'total')}</section>
        <section><h4>Uno que vuelve</h4>{line('Compra', money(BACK.sale))}{line('Te deja la venta', money(BACK.profit))}{line('Publicidad para conseguirlo', 'Ya lo tenías')}{line('Te queda', money(BACK.profit), 'total')}</section>
      </div>
      <p className="pnHurt">Una venta a alguien que vuelve te deja <b>{money(BACK.profit - NEW_LEFT)} más</b> que una a un cliente nuevo: por eso conviene escribirles.</p>
    </div>

    <div className="crBox crGap">
      <div className="crBoxHead"><div><b>A quién escribirle</b><small>Tus clientes vuelven a los 47 días, más o menos. Escribirles justo antes ayuda a que no se olviden.</small></div></div>
      <div className="crMini" role="tablist" aria-label="Clientes">{(Object.keys(PEOPLE) as PeopleTab[]).map(key => <button type="button" role="tab" key={key} aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{PEOPLE[key].label} {totals[key]}</button>)}</div>
      <p className="crTabNote">{PEOPLE[tab].note}</p>
      <ul className="crPeople">{rows.map(row => <li key={row.id}>
        <div><b>Venta #{row.id}</b><span>Llevó {row.product}</span><small>Última compra {row.when} · Compró {row.times} {row.times === 1 ? 'vez' : 'veces'}</small>{row.note && <i className="pnState g">{row.note}</i>}</div>
        <div><b>{money(row.total)}</b><small>Te dejó {money(row.profit)}</small></div>
        {written.includes(row.id) ? <em><Check aria-hidden="true"/>Le escribiste hoy</em> : tab === 'ahora' || tab === 'viejos' ? <button type="button" onClick={() => setWritten(current => [...current, row.id])}><MessageCircle aria-hidden="true"/>Escribirle</button> : null}
      </li>)}</ul>
      {!rows.length && <p className="crTabNote">Ya les escribiste a los de este ejemplo. Los ves en «Ya les escribiste».</p>}
    </div>

    <p className="crBest"><Star aria-hidden="true"/><span>Te compran más <b>los domingos</b> y <b>a la noche, de 19 a 24 h</b>. Es un buen momento para publicar o lanzar una promo.</span></p>
    <div className="crBox crGap">
      <div className="crBoxHead"><div><b>Quiénes te compran y cómo</b><small>Noviembre · {ORDERS} ventas</small></div>
        <div className="crMini">{Object.keys(WHO).map(item => <button type="button" key={item} aria-pressed={who === item} className={who === item ? 'on' : ''} onClick={() => setWho(item)}>{item}</button>)}</div></div>
      <Bars rows={WHO[who].map(([label, orders]) => ({ label, value: `${Math.round(orders / ORDERS * 100)} %`, width: orders / WHO[who][0][1] * 100, foot: `${orders} ventas` }))}/>
    </div>
  </>;
}

function CustomerValue() {
  const [value, setValue] = useState(30);
  const [view, setView] = useState<'rate' | 'value'>('rate');
  const scale = WORTH * 1.35, at = (amount: number) => `${amount / scale * 100}%`;
  const more = LATER * (value / RATE - 1);
  const all = COHORTS.flatMap(cohort => cohort[view]), low = view === 'rate' ? 0 : Math.min(...all), span = Math.max(...all) - low;
  return <>
    <div className="crKpis">
      <div><small>Te deja cada cliente</small><b>{money(WORTH)}</b><span>Con todas sus compras, antes de publicidad y gastos fijos</span></div>
      <div><small>Te costó conseguirlo</small><b>{money(COST)}</b><span>{money(SPEND)} en publicidad ÷ {count(CUSTOMERS)} clientes nuevos</span></div>
      <div><small>Te queda por cliente</small><b className="pos">{money(WORTH - COST)}</b><span>Por cada $&nbsp;1 de publicidad te volvieron $&nbsp;{(WORTH / COST).toFixed(2).replace('.', ',')}</span></div>
      <div><small>Vuelven a comprar</small><b>{RATE} de cada 100</b><span>A los 47 días, más o menos</span></div>
    </div>

    <div className="crBox crGap">
      <div className="crBoxHead"><div><b>¿Hasta cuánto te conviene pagar por un cliente nuevo?</b><small>En publicidad, con lo que te dejan los clientes que llegan ahora.</small></div></div>
      <div className="crScale" aria-hidden="true"><span style={{ left: at(NOW_COST) }}>Hoy pagás {money(NOW_COST)}</span><div><i className="g" style={{ width: at(WORTH / 2) }}/><i className="a" style={{ width: at(WORTH / 2) }}/><i className="r"/></div><p><small style={{ width: at(WORTH / 2) }}>Ganás bien</small><small style={{ width: at(WORTH / 2) }}>Ganás poco</small><small>Perdés</small></p></div>
      <div className="crCheck">
        <div><small>Para ganar bien</small><b>Hasta {money(WORTH / 2)}</b><span>La mitad de lo que te deja cada cliente va a publicidad y la otra mitad te queda.</span></div>
        <div><small>Para no perder</small><b>Hasta {money(WORTH)}</b><span>Si pagás más que esto, cada cliente nuevo te hace perder plata.</span></div>
        <div><small>Lo que pagás hoy</small><b>{money(NOW_COST)}</b><span>{money(NOW.spend)} en publicidad ÷ {NOW.customers} clientes nuevos de los últimos 30 días.</span></div>
      </div>
      <p className="crVerdict"><i className="pnState a">Ganás poco</i>Con cada cliente nuevo te quedan {money(WORTH - NOW_COST)}. Antes de invertir más, conviene bajar lo que pagás o lograr que vuelvan más.</p>
    </div>

    <div className="crBox crGap">
      <div className="crBoxHead"><div><b>Mes por mes: ¿recuperaste la publicidad?</b><small>Los clientes que llegaron en cada mes: cuánto te costó cada uno y cuánto te dejó hasta hoy.</small></div></div>
      <div className="crMonths">
        <div className="head"><span>Llegaron en</span><span>Clientes nuevos</span><span>Te costó cada uno</span><span>La primera compra</span><span>Te dejó después</span><span>Te queda</span><span>¿La recuperaste?</span></div>
        {COHORTS.map(row => { const total = row.value[row.value.length - 1], later = total - row.value[0]; return <div key={row.month}>
          <span>{row.month}</span><span>{row.customers}</span><span>{money(row.cost)}</span><span>{money(row.value[0])}</span><span>{later ? money(later) : '—'}</span><span className="pos">{money(total - row.cost)}</span><span><i className={`pnState ${row.recovered === 'En la primera compra' ? 'g' : 'a'}`}>{row.recovered}</i></span>
        </div>; })}
      </div>
    </div>

    <div className="crCols">
      <div className="crBox">
        <div className="crBoxHead"><div><b>¿Y si volvieran más?</b><small>Hoy vuelven {RATE} de cada 100. Mové el control para probar.</small></div></div>
        <label className="crSlide">Si volvieran {value} de cada 100<input type="range" min={RATE} max={44} step={1} value={value} onChange={event => setValue(Number(event.target.value))} style={rangeFill(value, RATE, 44)}/></label>
        <div className="crMore"><small>Te habrían quedado de más</small><b>{money(more * CUSTOMERS)}</b><span>{value === RATE ? 'Es lo que pasa hoy.' : `Con los mismos ${count(CUSTOMERS)} clientes y sin gastar más en publicidad.`}</span></div>
        <p className="crTabNote">Cada cliente valdría <b>{money(WORTH + more)}</b></p>
      </div>
      <div className="crBox">
        <div className="crBoxHead"><div><b>¿Cuándo vuelven?</b><small>Cuántos volvieron dentro de cada plazo desde su primera compra.</small></div></div>
        <Bars rows={RETURNS.map(([days, rate, eligible]) => ({ label: `Dentro de ${days} días`, value: `${rate} de cada 100`, width: rate / 23 * 100, foot: `Sobre ${count(eligible)} clientes que ya tuvieron ese tiempo para volver` }))}/>
      </div>
    </div>

    <div className="crBoxHead crGap">
      <div><b>¿Qué pasó después con los clientes de cada mes?</b><small>{view === 'rate' ? 'De los que compraron por primera vez en cada mes, cuántos volvieron a comprar después.' : 'Cuánto te había dejado cada cliente, en promedio, sumando sus compras hasta ese momento.'}</small></div>
      <div className="crMini">{([['rate', 'Cuántos volvieron'], ['value', 'Cuánto dejaron']] as const).map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} className={view === key ? 'on' : ''} onClick={() => setView(key)}>{label}</button>)}</div>
    </div>
    <div className="crCohort" role="table" aria-label="Clientes por mes de primera compra">
      <div className="crHead" role="row"><span role="columnheader">Primera compra</span><span role="columnheader" className="crN">Clientes</span>{[0, 1, 2, 3, 4, 5].map(offset => <span role="columnheader" key={offset} className={`m${offset}`}>{offset ? `${offset} ${offset === 1 ? 'mes' : 'meses'} después` : 'Mismo mes'}</span>)}</div>
      {COHORTS.map(cohort => <div key={cohort.month} role="row">
        <span role="rowheader">{cohort.month}</span><span role="cell" className="crN">{cohort.customers}</span>
        {[0, 1, 2, 3, 4, 5].map(offset => { const cell = cohort[view][offset]; return cell === undefined ? <span role="cell" key={offset} className={`m${offset}`}/> : <span role="cell" key={offset} className={`m${offset}`} style={{ background: `rgba(33,212,194,${.1 + (cell - low) / span * .5})` }}>{view === 'rate' ? `${cell} %` : money(cell)}</span>; })}
      </div>)}
    </div>
  </>;
}

export default function CustomersDemo() {
  const [tab, setTab] = useState<Tab>('Clientes');
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>{tab}</b><span>{tab === 'Clientes' ? 'Noviembre' : 'Últimos 12 meses'}</span>
      <div className="pnSeg crTabs" role="tablist" aria-label="Secciones">{(['Clientes', 'Cuánto vale un cliente'] as const).map(item => <button type="button" role="tab" aria-selected={tab === item} key={item} className={tab === item ? 'on' : ''} onClick={() => setTab(item)}>{item}</button>)}</div>
    </div>
    {tab === 'Clientes' ? <Clients/> : <CustomerValue/>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. De cada comprador, Rentia guarda solo un código, nunca su nombre, su mail ni su teléfono.</small>
  </div>;
}
