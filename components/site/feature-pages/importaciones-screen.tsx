'use client';

// Pantalla que se puede tocar de la página "Importaciones". Datos ilustrativos. Sigue al panel (components/panel/imports.tsx,
// import-card.tsx e import-worth.tsx) y usa su misma cuenta: lo pagado queda con el dólar de ese día y lo que falta usa la
// cotización de hoy; todo, dividido por las unidades. Las que están en evaluación muestran si conviene traerlas.
import './importaciones.css';
import { useMemo, useState } from 'react';
import { Check, PackageOpen, Ship } from 'lucide-react';
import { importWorth } from '../../../lib/import-worth';
import { rangeFill } from './range-fill';

type Concept = 'Seña' | 'Saldo' | 'Flete' | 'Impuestos' | 'Despachante';
type Payment = { concept: Concept; amount: number; currency: 'USD' | 'ARS'; date: string; paid: boolean; rate?: number };
type Import = { name: string; short: string; unit: string; product: string; sku: string; units: number; arrival: string; received: boolean; currentCost: number; applied: number | null; payments: Payment[]; planned?: boolean; sale?: { price: number; perDay: number }; before?: number };

const TODAY = '2026-12-19';
const IMPORTS: Import[] = [
  { name: 'Set de brochas x12', short: 'Brochas', unit: 'set', product: 'Set de brochas x12', sku: 'SB-12', units: 1500, arrival: '2027-01-08', received: false, currentCost: 5200, applied: null, payments: [
    { concept: 'Seña', amount: 1080, currency: 'USD', date: '2026-10-02', paid: true },
    { concept: 'Saldo', amount: 2520, currency: 'USD', date: '2026-11-20', paid: true },
    { concept: 'Flete', amount: 950, currency: 'USD', date: '2026-12-22', paid: false },
    { concept: 'Impuestos', amount: 3480000, currency: 'ARS', date: '2027-01-06', paid: false },
    { concept: 'Despachante', amount: 621000, currency: 'ARS', date: '2027-01-08', paid: false },
  ] },
  { name: 'Rodillo de cuarzo rosa', short: 'Rodillo', unit: 'rodillo', product: 'Rodillo facial de cuarzo', sku: 'RC-01', units: 800, arrival: '2027-01-20', received: false, currentCost: 6900, applied: null, before: 5.9, payments: [
    { concept: 'Seña', amount: 960, currency: 'USD', date: '2026-11-05', paid: true },
    { concept: 'Saldo', amount: 2240, currency: 'USD', date: '2026-12-17', paid: false },
    { concept: 'Flete', amount: 520, currency: 'USD', date: '2027-01-05', paid: false },
    { concept: 'Impuestos', amount: 2150000, currency: 'ARS', date: '2027-01-18', paid: false },
  ] },
  { name: 'Neceser de viaje', short: 'Neceser', unit: 'neceser', product: 'Neceser de viaje', sku: 'NV-02', units: 1200, arrival: '2026-11-28', received: true, currentCost: 10225, applied: 10225, payments: [
    { concept: 'Seña', amount: 1300, currency: 'USD', date: '2026-08-12', paid: true },
    { concept: 'Saldo', amount: 3000, currency: 'USD', date: '2026-10-01', paid: true },
    { concept: 'Flete', amount: 1100, currency: 'USD', date: '2026-10-20', paid: true },
    { concept: 'Impuestos', amount: 3900000, currency: 'ARS', date: '2026-11-25', paid: true },
    { concept: 'Despachante', amount: 540000, currency: 'ARS', date: '2026-11-28', paid: true },
  ] },
  { name: 'Espejo con luz LED', short: 'Espejo', unit: 'espejo', product: 'Espejo con luz LED', sku: 'EL-01', units: 600, arrival: '2027-03-15', received: false, currentCost: 0, applied: null, planned: true, sale: { price: 46900, perDay: 5 }, payments: [
    { concept: 'Seña', amount: 1260, currency: 'USD', date: '2027-01-04', paid: false },
    { concept: 'Saldo', amount: 2940, currency: 'USD', date: '2027-02-15', paid: false },
    { concept: 'Flete', amount: 900, currency: 'USD', date: '2027-02-26', paid: false },
    { concept: 'Impuestos', amount: 3250000, currency: 'ARS', date: '2027-03-12', paid: false },
    { concept: 'Despachante', amount: 480000, currency: 'ARS', date: '2027-03-15', paid: false },
  ] },
];
// Comisiones e impuestos (18 % del precio) y envío por venta de ejemplo: en Rentia salen de tus ventas.
const SALE_COSTS = { rate: 0.18, shipping: 2345 };
const WORTH = { conviene: ['Conviene', 'g'], lento: ['Traés de más', 'a'], justo: ['Muy justo', 'a'], pierde: ['Perdés plata', 'r'] } as const;
const PARTS: [string, Concept[], string][] = [['Proveedor', ['Seña', 'Saldo'], 'imp1'], ['Flete', ['Flete'], 'imp2'], ['Impuestos', ['Impuestos'], 'imp3'], ['Despachante', ['Despachante'], 'imp4']];

const money = (value: number) => `$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const usd = (value: number, decimals = 0) => `US$\u00a0${value.toLocaleString('es-AR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
const amountOf = (payment: Payment) => payment.currency === 'USD' ? usd(payment.amount) : money(payment.amount);
const day = (date: string) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)).replace('.', '');
const PAID_RATE = 1450;
const toArs = (payment: Payment, rate: number) => payment.currency === 'USD' ? payment.amount * (payment.paid ? payment.rate ?? PAID_RATE : rate) : payment.amount;
const stateOf = (payment: Payment, planned?: boolean): [string, string] => planned ? [`Sería el ${day(payment.date)}`, 'p'] : payment.paid ? ['Pagado', 'g'] : payment.date < TODAY ? [`Venció el ${day(payment.date)}`, 'r'] : [`Vence el ${day(payment.date)}`, 'a'];

function totals(item: Import, rate: number) {
  const totalArs = item.payments.reduce((sum, payment) => sum + toArs(payment, rate), 0);
  const pendingArs = item.payments.filter(payment => !payment.paid).reduce((sum, payment) => sum + toArs(payment, rate), 0);
  const supplierUsd = item.payments.filter(payment => payment.concept === 'Seña' || payment.concept === 'Saldo').reduce((sum, payment) => sum + (payment.currency === 'USD' ? payment.amount : payment.amount / rate), 0);
  return { totalArs, pendingArs, unitArs: totalArs / item.units, unitUsd: item.payments.reduce((sum, payment) => sum + (payment.currency === 'USD' ? payment.amount : payment.amount / rate), 0) / item.units, supplierUnitUsd: supplierUsd / item.units, paid: item.payments.filter(payment => payment.paid).length };
}

export default function ImportsScreen() {
  const [imports, setImports] = useState(IMPORTS);
  const [index, setIndex] = useState(0);
  const [rate, setRate] = useState(1450);
  const item = imports[index];
  const sum = totals(item, rate);
  const unitRounded = Math.round(sum.unitArs);
  const summary = useMemo(() => {
    const real = imports.filter(entry => !entry.planned), onTheWay = real.filter(entry => !entry.received);
    const pending = real.flatMap(entry => entry.payments.filter(payment => !payment.paid).map(payment => ({ entry, payment }))).sort((a, b) => a.payment.date.localeCompare(b.payment.date));
    return { onTheWay: onTheWay.length, arriving: onTheWay.map(entry => entry.arrival).sort()[0], pendingArs: real.reduce((total, entry) => total + totals(entry, rate).pendingArs, 0), paidArs: onTheWay.reduce((total, entry) => { const sums = totals(entry, rate); return total + sums.totalArs - sums.pendingArs; }, 0), next: pending[0] ?? null };
  }, [imports, rate]);
  const togglePaid = (paymentIndex: number) => setImports(list => list.map((entry, current) => current !== index ? entry : { ...entry, payments: entry.payments.map((payment, position) => position === paymentIndex ? { ...payment, paid: !payment.paid, rate } : payment) }));
  const apply = () => setImports(list => list.map((entry, current) => current !== index ? entry : { ...entry, applied: unitRounded }));
  const applied = item.applied !== null && item.applied === unitRounded;
  const order = () => setImports(list => list.map((entry, current) => current !== index ? entry : { ...entry, planned: false }));
  const extra = (sum.unitUsd / sum.supplierUnitUsd - 1) * 100;
  const change = item.before ? Math.round((sum.unitUsd / item.before - 1) * 100) : 0;
  const worth = item.planned && item.sale ? importWorth({ unit: sum.unitArs, spend: sum.totalArs, units: item.units, price: item.sale.price, costs: SALE_COSTS, adRate: 0, perDay: item.sale.perDay, stock: 0 }) : null;
  const [status, tone] = item.planned ? ['En evaluación', 'p'] : item.received ? ['Recibida', 'g'] : ['En camino', 'a'];

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Importaciones</b><span>Hoy, {day(TODAY)}</span>
      <div className="pnSeg impPick" role="group" aria-label="Importación">{imports.map((entry, current) => <button type="button" key={entry.sku} className={current === index ? 'on' : ''} aria-pressed={current === index} onClick={() => setIndex(current)}>{entry.short}</button>)}</div>
    </div>

    <div className="impKpis">
      <div className="impKpi"><small>En camino</small><b>{summary.onTheWay}</b><span>{summary.arriving ? `La próxima llega el ${day(summary.arriving)}` : 'No esperás nada'}</span></div>
      <div className="impKpi"><small>Falta pagar</small><b>{money(summary.pendingArs)}</b><span>Ya pagaste {money(summary.paidArs)} de lo que viene en camino</span></div>
      <div className="impKpi"><small>Próximo pago</small><b>{summary.next ? amountOf(summary.next.payment) : '—'}</b>
        <span className={summary.next && summary.next.payment.date < TODAY ? 'late' : ''}>{summary.next ? `${summary.next.payment.concept} · ${summary.next.entry.name} · ${summary.next.payment.date < TODAY ? 'venció el' : 'vence el'} ${day(summary.next.payment.date)}` : 'No hay pagos pendientes'}</span></div>
    </div>

    <p className="pnHurt"><b>El precio del proveedor no es tu costo:</b> te cobra {usd(sum.supplierUnitUsd, 2)} por unidad, pero cada {item.unit} te sale {usd(sum.unitUsd, 2)} puesto acá. El resto de los pagos le suma un {Math.round(extra)} %.</p>

    <div className="impBody">
      <div className="impBox">
        <div className="impTop"><h3>{item.name}</h3><i className={`pnState ${tone}`}>{status}</i></div>
        <span className="impSub">{item.units.toLocaleString('es-AR')} unidades · {item.received ? 'llegó el' : 'llega el'} {day(item.arrival)} · {item.product} ({item.sku})</span>
        <ol className="impPays">{item.payments.map((payment, position) => { const [label, color] = stateOf(payment, item.planned); return <li key={payment.concept} className="impPay">
          <button type="button" disabled={item.planned} aria-pressed={payment.paid} aria-label={`Marcar ${payment.concept} como ${payment.paid ? 'no pagado' : 'pagado'}`} onClick={() => togglePaid(position)}>{payment.paid && <Check aria-hidden="true"/>}</button>
          <span>{payment.concept}<i className={`pnState ${color}`}>{label}</i></span>
          <b>{amountOf(payment)}</b>
        </li>; })}</ol>
        <p className="impFoot">{item.planned ? <>Tendrías que poner <b>{money(sum.totalArs)}</b></> : <>Total de la importación <b>{money(sum.totalArs)}</b> · {sum.pendingArs > 0 ? `Falta pagar ${money(sum.pendingArs)}` : 'Todo pagado'}</>}</p>
      </div>

      <div className="impBox">
        <div className="impRate">
          <label htmlFor="imp-rate"><span>El dólar de hoy</span><b>{money(rate)}</b></label>
          <input id="imp-rate" type="range" min={1200} max={1800} step={10} value={rate} onChange={event => setRate(Number(event.target.value))} style={rangeFill(rate, 1200, 1800)}/>
          <small>Movelo: cambia lo que falta pagar. Lo que ya pagaste queda con el dólar de ese día.</small>
        </div>
        <div className="impUnit"><small>Cada una, puesta acá</small><b>{money(sum.unitArs)}</b><span>{usd(sum.unitUsd, 2)}</span>{item.before && <small className={change > 0 ? 'up' : ''}>{change === 0 ? 'Igual que tu compra anterior' : `${Math.abs(change)} % más ${change > 0 ? 'cara' : 'barata'} que tu compra anterior (${usd(item.before, 2)})`}</small>}</div>
        <span className="impSub impParts">De qué se arma el costo</span>
        <div className="impStack" aria-hidden="true">{PARTS.map(([name, concepts, color]) => { const part = item.payments.filter(payment => concepts.includes(payment.concept)).reduce((total, payment) => total + toArs(payment, rate), 0); return part ? <i key={name} className={color} style={{ width: `${part / sum.totalArs * 100}%` }}/> : null; })}</div>
        <ul className="impLegend">{PARTS.map(([name, concepts, color]) => { const part = item.payments.filter(payment => concepts.includes(payment.concept)).reduce((total, payment) => total + toArs(payment, rate), 0); return part ? <li key={name}><i className={color}/><span>{name}</span><b>{money(part / item.units)} c/u</b></li> : null; })}</ul>
        {worth && item.sale ? <div className="impWorth">
          <div className="impTop"><b>¿Conviene traerlo?</b><i className={`pnState ${WORTH[worth.state][1]}`}>{WORTH[worth.state][0]}</i></div>
          {([['Lo venderías a', item.sale.price], ['Costo puesto acá', -sum.unitArs], ['Comisiones, impuestos y envío', -(worth.fees + worth.shipping)], ['Te deja cada venta', worth.perSale]] as const).map(([label, value]) => <div key={label} className="impFeatPay"><span>{label}</span><b>{value < 0 ? '−\u00a0' : ''}{money(Math.abs(value))}</b></div>)}
          <small className="impHint">Te alcanza para {Math.round(worth.lasts ?? 0)} días. {worth.recoverUnits !== null && worth.recoverDays !== null ? `Recuperás la plata después de vender ${worth.recoverUnits}: en ${Math.round(worth.recoverDays)} días, a tu ritmo.` : 'Ni vendiendo todas recuperás la plata que ponés.'}</small>
          <button type="button" className="impApply" onClick={order}><Ship aria-hidden="true"/>Ya la encargué</button>
        </div>
          : applied ? <p className="impDone" role="status"><Check aria-hidden="true"/><span>Usado como costo del producto: {item.product} cuesta {money(unitRounded)} por unidad en Rentia.</span></p>
          : <>
            <button type="button" className="impApply" onClick={apply}><PackageOpen aria-hidden="true"/>Usar como costo</button>
            <small className="impHint">{item.applied !== null ? `Usaste ${money(item.applied)}, pero el costo cambió.` : item.currentCost ? `El costo de ${item.product} pasa de ${money(item.currentCost)} a ${money(unitRounded)} por unidad.` : `${item.product} pasa a costar ${money(unitRounded)} por unidad.`} Las ventas de antes no cambian.</small>
          </>}
      </div>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. Tocá los casilleros para marcar pagos y mové el dólar. En «Espejo» ves cómo Rentia te dice si conviene antes de comprar.</small>
  </div>;
}
