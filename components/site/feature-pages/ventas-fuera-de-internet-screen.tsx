'use client';

// Pantalla que se puede tocar de la página "Ventas fuera de internet". Datos ilustrativos. Sigue a la
// sección Otros canales del panel: tarjetas, «Tus canales» con una venta o el total del día, el
// formulario «Cargar una venta» y «Te deben» (components/panel/own-channels.tsx, own-channel-detail.tsx,
// own-sale-form.tsx y own-owed.tsx).
import './ventas-fuera-de-internet.css';
import { useState } from 'react';
import { Check, ChevronDown, FileSpreadsheet, Plus } from 'lucide-react';

type Parts = { product: number; shipping: number; commissions: number; taxes: number };
type Channel = { name: string; last: string; orders: number; revenue: number; costPercent: number; feePercent: number; single?: Parts; days: [string, number, number][]; sheet?: [string, string] };
type Sale = { number: string; channel: string; total: number; profit: number | null };
type Owed = { number: string; customer: string; age: string; total: number; paid: number; channel: string; profit: number | null };
const TAX_PERCENT = 3.5, FEE_AVERAGE = 4.5, ONLINE_REVENUE = 6120000 + 3990000;
const CHANNELS: Channel[] = [
  { name: 'Local Palermo', last: '31 dic', orders: 214, revenue: 4860000, costPercent: 38, feePercent: 3.5, days: [['Jue 31 dic', 6, 142000], ['Mié 30 dic', 9, 201500], ['Mar 29 dic', 7, 158300]], sheet: ['ventas-diciembre.xlsx', '31 días'] },
  { name: 'Mayorista', last: '29 dic', orders: 9, revenue: 5640000, costPercent: 62, feePercent: 0, days: [['Mar 29 dic', 1, 620000], ['Mar 22 dic', 2, 1180000], ['Jue 17 dic', 1, 540000]] },
  { name: 'Feria de diseño', last: '20 dic', orders: 58, revenue: 1180000, costPercent: 40, feePercent: 6, days: [['Dom 20 dic', 12, 246000], ['Sáb 19 dic', 15, 318000], ['Vie 18 dic', 8, 164000]] },
  { name: 'WhatsApp', last: '30 dic', orders: 17, revenue: 512000, costPercent: 0, feePercent: 0, single: { product: 204800, shipping: 42000, commissions: 9200, taxes: 17920 }, days: [] },
  { name: 'Revendedoras', last: '27 dic', orders: 23, revenue: 856000, costPercent: 0, feePercent: 0, days: [['Dom 27 dic', 6, 221000], ['Dom 20 dic', 5, 198000], ['Dom 13 dic', 7, 247000]], sheet: ['revendedoras.xlsx', '4 días'] },
];
const PRODUCTS = [
  { name: 'Crema niacinamida', price: 21500, cost: 6800, stock: 34 },
  { name: 'Sérum vitamina C', price: 24800, cost: 9200, stock: 21 },
  { name: 'Protector solar FPS 50', price: 14900, cost: 7300, stock: 58 },
  { name: 'Kit hidratación', price: 38900, cost: 0, stock: 12 },
];
const PAYMENTS = ['Transferencia', 'Efectivo', 'Mercado Pago', 'Tarjeta'] as const;
const OWED: Owed[] = [
  { number: 'V-9', customer: 'Perfumería Lola', age: 'Hace 34 días', total: 480000, paid: 240000, channel: 'Mayorista', profit: 165600 },
  { number: 'V-14', customer: 'Carla', age: 'Hace 12 días', total: 86000, paid: 0, channel: 'WhatsApp', profit: 49000 },
  { number: 'V-16', customer: 'Laura', age: 'Hace 4 días', total: 21500, paid: 0, channel: 'WhatsApp', profit: 13948 },
];

const money = (value: number) => `$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const pct = (value: number) => `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
const missing = (row: Channel) => !row.single && !row.costPercent;
const partsOf = (row: Channel): [string, number][] => row.single
  ? [['Productos', row.single.product], ['Envío', row.single.shipping], ['Comisión', row.single.commissions], ['Impuestos', row.single.taxes]]
  : [[`Mercadería (${pct(row.costPercent)})`, row.revenue * row.costPercent / 100], [`Comisión de cobro (${pct(row.feePercent)})`, row.revenue * row.feePercent / 100], [`Impuestos (${pct(TAX_PERCENT)})`, row.revenue * TAX_PERCENT / 100]];
const profitOf = (row: Channel) => row.revenue - partsOf(row).reduce((sum, [, value]) => sum + value, 0);
const plural = (value: number, one: string, many: string) => `${value.toLocaleString('es-AR')} ${value === 1 ? one : many}`;

type Detail = 'dias' | 'planilla' | 'ajustes';
const DETAIL_TABS: [Detail, string][] = [['dias', 'Total de cada día'], ['planilla', 'Subir una planilla'], ['ajustes', 'Costos del canal']];

function ChannelDetail({ row }: { row: Channel }) {
  const [tab, setTab] = useState<Detail>('ajustes'), profit = profitOf(row);
  return <div className="pnBreak vfiOpen">
    <div className="vfiChips" role="group" aria-label={`Qué ver de ${row.name}`}>{DETAIL_TABS.map(([key, label]) => <button type="button" key={key} className={tab === key ? 'on' : ''} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === 'dias' && (row.days.length ? <><ol>{row.days.map(([day, orders, total]) => <li key={day}><span>{day} · {plural(orders, 'venta', 'ventas')}</span><b>{money(total)}</b></li>)}</ol><small>Los últimos días cargados. Tocás un día y lo corregís.</small></> : <p>Las {row.orders} ventas de {row.name} están cargadas una por una. También podrías poner el total del día.</p>)}
    {tab === 'planilla' && (row.sheet ? <><div className="vfiFile"><FileSpreadsheet aria-hidden="true"/><span>{row.sheet[0]}</span><small>{row.sheet[1]}</small></div><small>Es la última planilla de este canal. Si te equivocaste, la deshacés y esos días vuelven a como estaban.</small></> : <p>Subís el Excel de tu sistema de caja o tu propia planilla, con una fila por venta o una por día. También hay una planilla modelo para completar.</p>)}
    {tab === 'ajustes' && (missing(row) ? <p>A {row.name} le falta el costo de la mercadería. Sus {money(row.revenue)} cuentan como venta, pero no como ganancia, para no inflar tu resultado. Poné el porcentaje y elegí desde qué día vale.</p> : <>
      <ol>
        <li><span>Ventas</span><b>{money(row.revenue)}</b></li>
        {partsOf(row).filter(([, value]) => value > 0).map(([name, value]) => <li key={name}><span>{name}</span><b>− {money(value)}</b></li>)}
        <li className="pnTotal"><span>Te quedó</span><b>{money(profit)} ({pct(profit / row.revenue * 100)})</b></li>
      </ol>
      <small>{row.single ? 'Cada venta usa el costo de los productos que vendiste.' : 'El costo y la comisión son de este canal. Los impuestos son los de toda tu tienda.'}</small>
    </>)}
  </div>;
}

function Channels({ sales, owed, onLoad }: { sales: Sale[]; owed: Owed[]; onLoad: (channel: string) => void }) {
  const [open, setOpen] = useState('Mayorista');
  const extra = (name: string) => sales.filter(sale => sale.channel === name).reduce((sum, sale) => ({ orders: sum.orders + 1, revenue: sum.revenue + sale.total, profit: sum.profit + (sale.profit || 0) }), { orders: 0, revenue: 0, profit: 0 });
  const added = sales.reduce((sum, sale) => ({ revenue: sum.revenue + sale.total, profit: sum.profit + (sale.profit || 0) }), { revenue: 0, profit: 0 });
  const revenue = CHANNELS.reduce((sum, row) => sum + row.revenue, 0) + added.revenue, orders = CHANNELS.reduce((sum, row) => sum + row.orders, 0) + sales.length;
  const profit = CHANNELS.filter(row => !missing(row)).reduce((sum, row) => sum + profitOf(row), 0) + added.profit, without = CHANNELS.filter(missing).reduce((sum, row) => sum + row.orders, 0) + sales.filter(sale => sale.profit === null).length;
  const due = owed.reduce((sum, sale) => sum + sale.total - sale.paid, 0);
  const local = CHANNELS[0], wholesale = CHANNELS[1];
  return <>
    <div className="vfiKpis">
      <div><small>Vendiste por fuera</small><b>{money(revenue)}</b><span>{plural(orders, 'venta', 'ventas')} en el período</span></div>
      <div><small>Te quedó</small><b className="pos">{money(profit)}</b><span>Sin contar {plural(without, 'venta a la que le', 'ventas a las que les')} falta el costo</span></div>
      <div><small>De todo lo que vendiste</small><b>{Math.round(revenue / (revenue + ONLINE_REVENUE) * 100)} %</b><span>vino de estos canales</span></div>
      <div><small>Te deben</small><b className={due ? 'amber' : ''}>{money(due)}</b><span>{owed.length ? `${plural(owed.length, 'venta', 'ventas')} sin cobrar` : 'Está todo cobrado'}</span></div>
    </div>
    <p className="pnHurt"><b>Vender más no siempre deja más:</b> el mayorista vendió {money(wholesale.revenue)} y el local {money(local.revenue)}, pero el local te dejó {money(profitOf(local) - profitOf(wholesale))} más.</p>
    <div className="vfiHead"><b>Tus canales</b><small>Cargá cada venta por separado o el total del día.</small></div>
    <ul className="vfiChannels">{CHANNELS.map(row => { const more = extra(row.name), isOpen = open === row.name; return <li key={row.name}>
      <div className={`vfiChannel${isOpen ? ' open' : ''}`}>
        <button type="button" className="vfiWho" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : row.name)}><ChevronDown aria-hidden="true"/><span><b>{row.name}</b><small>Última venta: {row.last}</small></span></button>
        <span className="vfiMoney"><b>{money(row.revenue + more.revenue)}</b>{missing(row) ? <small className="miss">Falta el costo</small> : <small>Te quedó {money(profitOf(row) + more.profit)}</small>}</span>
        <button type="button" className="vfiSmall" onClick={() => onLoad(row.name)}>Una venta</button>
      </div>
      {isOpen && <ChannelDetail key={row.name} row={row}/>}
    </li>; })}</ul>
    <small className="pnNote">Lo que te quedó es antes de publicidad y gastos fijos. Vista ilustrativa con datos de ejemplo: tocá un canal para ver la cuenta.</small>
  </>;
}

function SaleForm({ channel, setChannel, number, onSave }: { channel: string; setChannel: (name: string) => void; number: string; onSave: (sale: Sale, owed: Owed | null) => void }) {
  const [payment, setPayment] = useState<typeof PAYMENTS[number]>('Transferencia'), [quantities, setQuantities] = useState([1, 1, 0, 0]);
  const [settled, setSettled] = useState(true), [advance, setAdvance] = useState(''), [customer, setCustomer] = useState(''), [stockDone, setStockDone] = useState(false);
  const [message, setMessage] = useState(''), [stock, setStock] = useState([0, 0, 0, 0]);
  const total = PRODUCTS.reduce((sum, item, index) => sum + item.price * quantities[index], 0), productCost = PRODUCTS.reduce((sum, item, index) => sum + item.cost * quantities[index], 0);
  const costMissing = PRODUCTS.some((item, index) => quantities[index] > 0 && !item.cost), paid = settled ? total : Math.min(total, Number(advance) || 0), owes = paid < total;
  const hasFee = paid > 0 && (payment === 'Mercado Pago' || payment === 'Tarjeta'), fee = hasFee ? Math.round(paid * FEE_AVERAGE / 100) : 0, taxes = Math.round(total * TAX_PERCENT / 100), profit = total - productCost - fee - taxes;
  const change = (index: number, delta: number) => { setMessage(''); setQuantities(list => list.map((value, position) => position === index ? Math.max(0, Math.min(PRODUCTS[index].stock - stock[index], value + delta)) : value)); };
  const save = () => {
    const known = costMissing ? null : profit;
    onSave({ number, channel, total, profit: known }, owes ? { number, customer: customer.trim() || 'Sin nombre', age: 'Hoy', total, paid, channel, profit: known } : null);
    setMessage(owes ? `Venta ${number} guardada. Va a sumar en tu ganancia cuando te la paguen.` : `Venta ${number} guardada. Ya está sumada.`);
    if (!stockDone) setStock(list => list.map((value, index) => value + quantities[index]));
    setQuantities([0, 0, 0, 0]); setSettled(true); setAdvance(''); setCustomer('');
  };
  const pending = PRODUCTS.map((item, index) => ({ ...item, units: stock[index] })).filter(item => item.units > 0);
  return <div className="vfiReg">
    <div className="vfiBox">
      <div className="vfiField"><span>¿Por dónde vendiste?</span><div className="vfiChips" role="group" aria-label="Canal de la venta">{CHANNELS.map(({ name }) => <button type="button" key={name} className={channel === name ? 'on' : ''} aria-pressed={channel === name} onClick={() => setChannel(name)}>{name}</button>)}</div></div>
      <div className="vfiField"><span>¿Qué vendiste?</span>
        <ul className="vfiProds">{PRODUCTS.map((item, index) => <li key={item.name} className="vfiProd">
          <span><b>{item.name}</b><small className={item.cost ? '' : 'miss'}>{money(item.price)} · {item.cost ? `te cuesta ${money(item.cost)}` : 'sin costo cargado'} · quedan {item.stock - stock[index]}</small></span>
          <span className="vfiStep"><button type="button" aria-label={`Sacar un ${item.name}`} disabled={!quantities[index]} onClick={() => change(index, -1)}>−</button><output aria-live="polite">{quantities[index]}</output><button type="button" aria-label={`Sumar un ${item.name}`} disabled={quantities[index] >= item.stock - stock[index]} onClick={() => change(index, 1)}>+</button></span>
        </li>)}</ul>
      </div>
      <div className="vfiField"><span>¿Ya te pagó?</span><div className="vfiChips" role="group" aria-label="¿Ya te pagó?">{([[true, 'Sí, todo'], [false, 'Todavía no']] as const).map(([value, label]) => <button type="button" key={label} className={settled === value ? 'on' : ''} aria-pressed={settled === value} onClick={() => setSettled(value)}>{label}</button>)}</div>
        {!settled && <div className="vfiTwo"><label>Seña o parte que ya pagó<input inputMode="numeric" placeholder="0" value={advance} onChange={event => setAdvance(event.target.value.replace(/\D/g, '').slice(0, 8))}/></label><label>¿Quién te debe?<input placeholder="Ej.: Laura" maxLength={40} value={customer} onChange={event => setCustomer(event.target.value)}/></label></div>}</div>
      {(settled || paid > 0) && <div className="vfiField"><span>{settled ? '¿Cómo te pagó?' : '¿Cómo pagó esa parte?'}</span><div className="vfiChips" role="group" aria-label="Medio de pago">{PAYMENTS.map(item => <button type="button" key={item} className={payment === item ? 'on' : ''} aria-pressed={payment === item} onClick={() => setPayment(item)}>{item}</button>)}</div>
        <small>{hasFee ? `Si no sabés la comisión, usamos ${pct(FEE_AVERAGE)}.` : 'Con transferencia o efectivo no hay comisión de cobro.'}</small></div>}
      <label className="vfiCheck"><input type="checkbox" checked={stockDone} onChange={event => setStockDone(event.target.checked)}/><span>Ya lo desconté del stock en Tiendanube</span></label>
    </div>
    <div className="vfiBox">
      <ul className="vfiSum" aria-live="polite">
        <li><span>{owes ? 'Te va a entrar' : 'Te entra'}</span><b>{money(total)}</b></li>
        <li><span>Productos</span><b>− {money(productCost)}</b></li>
        {fee > 0 && <li><span>Comisión</span><b>− {money(fee)}</b></li>}
        <li><span>Impuestos ({pct(TAX_PERCENT)})</span><b>− {money(taxes)}</b></li>
        <li className="total"><span>{owes ? 'Te queda cuando te pague' : 'Te queda'}</span>{!total ? <b>—</b> : costMissing ? <b className="miss">Falta el costo</b> : <b className={profit < 0 ? 'neg' : ''}>{money(profit)}</b>}</li>
      </ul>
      <button type="button" className="vfiGo" disabled={!total} onClick={save}><Check aria-hidden="true"/>Guardar venta</button>
      <small className={`vfiMsg${message ? ' ok' : ''}`} role="status">{message || 'Entra en tu resumen con su ganancia real.'}</small>
      {pending.length > 0 && <div className="vfiStock"><b>Falta descontar en tu tienda</b>{pending.map(item => <p key={item.name}><span>{item.name}<small>Hoy dice {item.stock}</small></span><strong>Dejalo en {item.stock - item.units}</strong></p>)}<button type="button" className="vfiSmall" onClick={() => setStock([0, 0, 0, 0])}>Ya lo desconté</button></div>}
    </div>
  </div>;
}

function OwedSales({ owed, onPaid }: { owed: Owed[]; onPaid: (number: string, amount: number) => void }) {
  const [open, setOpen] = useState(''), [amount, setAmount] = useState(''), [message, setMessage] = useState('');
  const save = (sale: Owed) => {
    const left = sale.total - sale.paid, value = Math.min(left, Number(amount) || 0);
    if (!value) return;
    setMessage(value === left ? `La venta ${sale.number} quedó cobrada. Ya suma en tu ganancia.` : `Pago anotado. Todavía te debe ${money(left - value)}.`);
    onPaid(sale.number, value); setOpen('');
  };
  return <>
    <div className="vfiHead"><b>Te deben {money(owed.reduce((sum, sale) => sum + sale.total - sale.paid, 0))}</b><small>Estas ventas suman en tu ganancia cuando te las terminan de pagar.</small></div>
    <ul className="vfiChannels">{owed.map(sale => <li key={sale.number}>
      <div className="vfiChannel">
        <span className="vfiWho"><span><b>{sale.customer}</b><small>Venta {sale.number} · {sale.age}</small></span></span>
        <span className="vfiMoney"><b>{money(sale.total - sale.paid)}</b><small>{sale.paid ? `Pagó ${money(sale.paid)} de ${money(sale.total)}` : 'Todavía no pagó nada'}</small></span>
        <button type="button" className="vfiSmall" onClick={() => { setOpen(open === sale.number ? '' : sale.number); setAmount(String(sale.total - sale.paid)); setMessage(''); }}>Anotar un pago</button>
      </div>
      {open === sale.number && <div className="pnBreak vfiPay"><label>¿Cuánto te pagó?<input inputMode="numeric" value={amount} onChange={event => setAmount(event.target.value.replace(/\D/g, '').slice(0, 9))}/></label><button type="button" className="vfiGo" onClick={() => save(sale)}>Guardar pago</button></div>}
    </li>)}</ul>
    <small className={`vfiMsg${message ? ' ok' : ''}`} role="status">{message || (owed.length ? 'Podés anotar una parte: te queda el saldo.' : 'Está todo cobrado.')}</small>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo.</small>
  </>;
}

export default function OtherChannelsScreen() {
  const [tab, setTab] = useState<'channels' | 'sale' | 'owed'>('channels'), [channel, setChannel] = useState('WhatsApp');
  const [sales, setSales] = useState<Sale[]>([]), [owed, setOwed] = useState(OWED), [next, setNext] = useState(18);
  const load = (name: string) => { setChannel(name); setTab('sale'); };
  const pay = (number: string, amount: number) => {
    const sale = owed.find(item => item.number === number);
    if (!sale) return;
    const settled = sale.paid + amount >= sale.total;
    setOwed(list => settled ? list.filter(item => item.number !== number) : list.map(item => item.number === number ? { ...item, paid: item.paid + amount } : item));
    if (settled) setSales(list => [...list, { number, channel: sale.channel, total: sale.total, profit: sale.profit }]);
  };
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Otros canales</b><span>Diciembre 2026</span>
      <div className="pnSeg" role="group" aria-label="Vista">
        <button type="button" className={tab === 'channels' ? 'on' : ''} aria-pressed={tab === 'channels'} onClick={() => setTab('channels')}>Tus canales</button>
        <button type="button" className={tab === 'owed' ? 'on' : ''} aria-pressed={tab === 'owed'} onClick={() => setTab('owed')}>Te deben</button>
      </div>
      <button type="button" className="vfiGo vfiNew" aria-pressed={tab === 'sale'} onClick={() => setTab('sale')}><Plus aria-hidden="true"/>Cargar una venta</button>
    </div>
    {tab === 'channels' && <Channels sales={sales} owed={owed} onLoad={load}/>}
    {tab === 'owed' && <OwedSales owed={owed} onPaid={pay}/>}
    {tab === 'sale' && <><SaleForm channel={channel} setChannel={setChannel} number={`V-${next}`} onSave={(sale, debt) => { setNext(value => value + 1); if (debt) setOwed(list => [...list, debt]); else setSales(list => [...list, sale]); }}/>
      <small className="pnNote">Vista ilustrativa con datos de ejemplo. Sumá productos, cambiá el medio de pago y mirá cuánto te queda.</small></>}
  </div>;
}
