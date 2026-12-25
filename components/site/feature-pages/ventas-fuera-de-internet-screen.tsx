'use client';

// Pantalla que se puede tocar de la página "Ventas fuera de internet". Datos ilustrativos. Sigue al
// panel: canales con ventas por día (costo de mercadería, comisiones e impuestos en %) y ventas
// sueltas cargadas a mano (components/panel/physical-stores.tsx y direct-sale.tsx).
import './ventas-fuera-de-internet.css';
import { useMemo, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

type ByOrder = { mode: 'orders'; product: number; shipping: number; commissions: number; taxes: number };
type ByPercent = { mode: 'percent'; costPercent: number; feePercent: number; taxPercent: number };
type Channel = { name: string; kind: string; source: string; online: boolean; orders: number; revenue: number; costs: ByOrder | ByPercent };
const CHANNELS: Channel[] = [
  { name: 'Tiendanube', kind: 'Tienda online', source: 'conectada, cada orden con sus costos', online: true, orders: 412, revenue: 6120000, costs: { mode: 'orders', product: 2142000, shipping: 489600, commissions: 367200, taxes: 183600 } },
  { name: 'Mercado Libre', kind: 'Marketplace', source: 'conectado, cada orden con sus costos', online: true, orders: 268, revenue: 3990000, costs: { mode: 'orders', product: 1596000, shipping: 518700, commissions: 598500, taxes: 119700 } },
  { name: 'Local Palermo', kind: 'Local físico', source: 'Excel de la caja, 31 días', online: false, orders: 214, revenue: 4860000, costs: { mode: 'percent', costPercent: 38, feePercent: 3.5, taxPercent: 3.5 } },
  { name: 'Mayorista', kind: 'Venta mayorista', source: 'cargado a mano por día', online: false, orders: 9, revenue: 5640000, costs: { mode: 'percent', costPercent: 62, feePercent: 0, taxPercent: 3.5 } },
  { name: 'Feria de diseño', kind: 'Ferias y eventos', source: 'cargado a mano, 6 días', online: false, orders: 58, revenue: 1180000, costs: { mode: 'percent', costPercent: 40, feePercent: 6, taxPercent: 3.5 } },
  { name: 'WhatsApp', kind: 'Ventas sueltas', source: 'una por una, con sus productos', online: false, orders: 17, revenue: 512000, costs: { mode: 'orders', product: 204800, shipping: 42000, commissions: 9200, taxes: 17920 } },
  { name: 'Revendedoras', kind: 'Revendedores', source: 'Excel, 4 semanas', online: false, orders: 23, revenue: 856000, costs: { mode: 'percent', costPercent: 0, feePercent: 0, taxPercent: 3.5 } },
];
const PRODUCTS = [
  { name: 'Crema niacinamida', price: 21500, cost: 6800, stock: 34 },
  { name: 'Sérum vitamina C', price: 24800, cost: 9200, stock: 21 },
  { name: 'Protector solar FPS 50', price: 14900, cost: 7300, stock: 58 },
  { name: 'Kit hidratación', price: 38900, cost: 0, stock: 12 },
];
const SALE_CHANNELS = ['WhatsApp', 'Instagram', 'Venta en local', 'Mayorista', 'Feria o evento'] as const;
const PAYMENTS = ['Transferencia', 'Efectivo', 'Mercado Pago', 'Tarjeta'] as const;
const TAX_PERCENT = 3.5, FEE_AVERAGE = 4.5, OWN_SHIPPING = 3500;

const money = (value: number) => `$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const pct = (value: number) => `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
const missing = (row: Channel) => row.costs.mode === 'percent' && !row.costs.costPercent;
function split(row: Channel) {
  const c = row.costs;
  const parts: [string, number][] = c.mode === 'orders'
    ? [['Productos', c.product], ['Envíos', c.shipping], ['Comisiones', c.commissions], ['Impuestos', c.taxes]]
    : [[`Mercadería (${pct(c.costPercent)})`, row.revenue * c.costPercent / 100], [`Comisiones de cobro (${pct(c.feePercent)})`, row.revenue * c.feePercent / 100], [`Impuestos (${pct(c.taxPercent)})`, row.revenue * c.taxPercent / 100]];
  return { parts, profit: row.revenue - parts.reduce((sum, [, value]) => sum + value, 0) };
}
const profitOf = (row: Channel) => split(row).profit;
const marginOf = (row: Channel) => profitOf(row) / row.revenue * 100;
const stateOf = (row: Channel): [string, string] => missing(row) ? ['Falta el costo', 'p'] : marginOf(row) >= 45 ? ['Buen margen', 'g'] : marginOf(row) >= 30 ? ['Margen justo', 'a'] : ['Margen bajo', 'r'];

function Channels() {
  const [scope, setScope] = useState<'all' | 'online' | 'offline'>('all');
  const [sort, setSort] = useState<'profit' | 'revenue' | 'margin'>('profit');
  const [open, setOpen] = useState('Mayorista');
  const rows = useMemo(() => CHANNELS.filter(row => scope === 'all' || row.online === (scope === 'online')).sort((a, b) => Number(missing(a)) - Number(missing(b)) || (sort === 'revenue' ? b.revenue - a.revenue : sort === 'margin' ? marginOf(b) - marginOf(a) : profitOf(b) - profitOf(a))), [scope, sort]);
  const local = CHANNELS.find(row => row.name === 'Local Palermo')!, wholesale = CHANNELS.find(row => row.name === 'Mayorista')!;
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const known = rows.filter(row => !missing(row)).reduce((sum, row) => sum + profitOf(row), 0);
  const offline = CHANNELS.filter(row => !row.online).reduce((sum, row) => sum + row.revenue, 0) / CHANNELS.reduce((sum, row) => sum + row.revenue, 0) * 100;
  return <>
    <p className="pnHurt"><b>Vender más no siempre deja más:</b> el mayorista facturó {money(wholesale.revenue)} y el local {money(local.revenue)}, pero de cada $&nbsp;100 el mayorista te deja $&nbsp;{(marginOf(wholesale)).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} y el local $&nbsp;{Math.round(marginOf(local))}. El local te dejó {money(profitOf(local) - profitOf(wholesale))} más.</p>
    <div className="vfiChips" role="group" aria-label="Qué canales ver">{([['all', 'Todos'], ['online', 'Online'], ['offline', `Fuera de internet · ${Math.round(offline)} % de lo que vendés`]] as const).map(([key, label]) => <button type="button" key={key} className={scope === key ? 'on' : ''} aria-pressed={scope === key} onClick={() => setScope(key)}>{label}</button>)}</div>
    <div className="pnTable" role="table" aria-label="Canales de ejemplo">
      <div className="pnRow pnHead" role="row">
        <span>Canal</span><span>Órdenes</span>
        <button type="button" className={sort === 'revenue' ? 'on' : ''} onClick={() => setSort('revenue')}>Facturación</button>
        <button type="button" className={sort === 'margin' ? 'on' : ''} onClick={() => setSort('margin')}>Margen</button>
        <button type="button" className={sort === 'profit' ? 'on' : ''} onClick={() => setSort('profit')}>Ganancia*</button>
        <span>Estado</span>
      </div>
      {rows.map(row => { const [label, tone] = stateOf(row), { parts, profit } = split(row), isOpen = open === row.name; return <div key={row.name}>
        <button type="button" className={`pnRow${isOpen ? ' open' : ''}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : row.name)}>
          <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>{row.name}</b><small>{row.kind}</small></span></span>
          <span>{row.orders.toLocaleString('es-AR')}</span>
          <span>{money(row.revenue)}</span>
          <span>{missing(row) ? '—' : pct(marginOf(row))}</span>
          <span className="pnStrong">{missing(row) ? 'aparte' : money(profit)}</span>
          <span><i className={`pnState ${tone}`}>{label}</i></span>
        </button>
        {isOpen && <div className="pnBreak">
          {missing(row) ? <p>Sin el porcentaje de costo de mercadería, los {money(row.revenue)} de {row.name} se muestran aparte y no entran en la ganancia, para no inflar tu resultado. Cargalo una vez y se calcula todo lo que ya subiste.</p> : <>
            <span><b>{row.name}</b> en diciembre ({row.source}):</span>
            <ol>
              <li><span>Ventas</span><b>{money(row.revenue)}</b></li>
              {parts.filter(([, value]) => value > 0).map(([name, value]) => <li key={name}><span>{name}</span><b>− {money(value)}</b></li>)}
              <li className="pnTotal"><span>Te queda antes de publicidad</span><b>{money(profit)} ({pct(marginOf(row))})</b></li>
            </ol>
            <small>{row.costs.mode === 'percent' ? 'Los porcentajes los ponés una vez por canal. Si el Excel trae el costo de cada día, se usa ese.' : 'Cada costo sale de cada orden, no de un promedio.'}</small>
          </>}
        </div>}
      </div>; })}
      <div className="vfiTotal"><span>Facturación <b>{money(revenue)}</b></span><span>Ganancia conocida <b>{money(known)}</b></span></div>
    </div>
    <small className="pnNote">*Antes de publicidad: Meta, Google y TikTok se descuentan en el resultado total, no en cada canal. Vista ilustrativa con datos de ejemplo: tocá un canal para ver la cuenta.</small>
  </>;
}

function Register() {
  const [channel, setChannel] = useState<typeof SALE_CHANNELS[number]>('WhatsApp');
  const [payment, setPayment] = useState<typeof PAYMENTS[number]>('Transferencia');
  const [quantities, setQuantities] = useState([1, 1, 0, 0]);
  const [ownShipping, setOwnShipping] = useState(false);
  const [done, setDone] = useState<{ number: string; channel: string; total: number }[]>([]);
  const total = PRODUCTS.reduce((sum, item, index) => sum + item.price * quantities[index], 0);
  const productCost = PRODUCTS.reduce((sum, item, index) => sum + item.cost * quantities[index], 0);
  const costMissing = PRODUCTS.some((item, index) => quantities[index] > 0 && !item.cost);
  const fee = payment === 'Mercado Pago' || payment === 'Tarjeta' ? Math.round(total * FEE_AVERAGE / 100) : 0;
  const shipping = ownShipping ? OWN_SHIPPING : 0;
  const taxes = Math.round(total * TAX_PERCENT / 100);
  const profit = total - productCost - shipping - fee - taxes;
  const change = (index: number, delta: number) => setQuantities(list => list.map((value, position) => position === index ? Math.max(0, Math.min(PRODUCTS[index].stock, value + delta)) : value));
  const register = () => { setDone(list => [{ number: `V-${18 + list.length}`, channel, total }, ...list].slice(0, 3)); setQuantities([0, 0, 0, 0]); };

  return <div className="vfiReg">
    <div className="vfiBox">
      <div className="vfiField"><span>Canal</span><div className="vfiChips" role="group" aria-label="Canal de la venta">{SALE_CHANNELS.map(item => <button type="button" key={item} className={channel === item ? 'on' : ''} aria-pressed={channel === item} onClick={() => setChannel(item)}>{item}</button>)}</div></div>
      <div className="vfiField"><span>Productos</span>
        <ul className="vfiProds">{PRODUCTS.map((item, index) => <li key={item.name} className="vfiProd">
          <span><b>{item.name}</b><small className={item.cost ? '' : 'miss'}>{money(item.price)} · {item.cost ? `costo ${money(item.cost)}` : 'sin costo cargado'} · stock {item.stock}</small></span>
          <span className="vfiStep"><button type="button" aria-label={`Sacar un ${item.name}`} disabled={!quantities[index]} onClick={() => change(index, -1)}>−</button><output aria-live="polite">{quantities[index]}</output><button type="button" aria-label={`Sumar un ${item.name}`} disabled={quantities[index] >= item.stock} onClick={() => change(index, 1)}>+</button></span>
        </li>)}</ul>
      </div>
      <div className="vfiField"><span>¿Cómo te pagó?</span><div className="vfiChips" role="group" aria-label="Medio de pago">{PAYMENTS.map(item => <button type="button" key={item} className={payment === item ? 'on' : ''} aria-pressed={payment === item} onClick={() => setPayment(item)}>{item}</button>)}</div>
        <small>{fee ? `Comisión: usamos tu promedio (${pct(FEE_AVERAGE)}) si no sabés la exacta.` : 'Con transferencia o efectivo no hay comisión de cobro.'}</small></div>
      <div className="vfiField"><span>Envío</span><div className="vfiChips" role="group" aria-label="Quién pagó el envío">
        <button type="button" className={!ownShipping ? 'on' : ''} aria-pressed={!ownShipping} onClick={() => setOwnShipping(false)}>Lo pagó el cliente o retiró</button>
        <button type="button" className={ownShipping ? 'on' : ''} aria-pressed={ownShipping} onClick={() => setOwnShipping(true)}>Lo pagué yo ({money(OWN_SHIPPING)})</button>
      </div></div>
    </div>
    <div className="vfiBox">
      <ul className="vfiSum" aria-live="polite">
        <li><span>Cobrado</span><b>{money(total)}</b></li>
        <li><span>Productos</span><b>− {money(productCost)}</b></li>
        {shipping > 0 && <li><span>Envío</span><b>− {money(shipping)}</b></li>}
        {fee > 0 && <li><span>Comisión ({pct(FEE_AVERAGE)})</span><b>− {money(fee)}</b></li>}
        <li><span>Impuestos ({pct(TAX_PERCENT)})</span><b>− {money(taxes)}</b></li>
        <li className="total"><span>Ganancia de esta venta</span>{!total ? <b>—</b> : costMissing ? <b className="miss">Falta el costo</b> : <b className={profit < 0 ? 'neg' : ''}>{money(profit)} · {Math.round(profit / total * 100)} %</b>}</li>
      </ul>
      <button type="button" className="vfiGo" disabled={!total} onClick={register}><Check aria-hidden="true"/>Registrar venta</button>
      <small className={`vfiMsg${done.length ? ' ok' : ''}`} role="status">{done.length ? `Listo: venta ${done[0].number} registrada. Ya está en tu resumen.` : 'Descuenta el stock en Rentia. En tu tienda online lo descontás vos.'}</small>
      {done.length > 0 && <ul className="vfiDone">{done.map(item => <li key={item.number}><span>{item.number} · {item.channel}</span><b>{money(item.total)}</b></li>)}</ul>}
    </div>
  </div>;
}

export default function OtherChannelsScreen() {
  const [tab, setTab] = useState<'channels' | 'register'>('channels');
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>{tab === 'channels' ? 'Ventas por canal' : 'Registrar una venta'}</b><span>Diciembre 2026</span>
      <div className="pnSeg" role="group" aria-label="Vista">
        <button type="button" className={tab === 'channels' ? 'on' : ''} aria-pressed={tab === 'channels'} onClick={() => setTab('channels')}>Por canal</button>
        <button type="button" className={tab === 'register' ? 'on' : ''} aria-pressed={tab === 'register'} onClick={() => setTab('register')}>Venta suelta</button>
      </div>
    </div>
    {tab === 'channels' ? <Channels/> : <>
      <Register/>
      <small className="pnNote">Vista ilustrativa con datos de ejemplo. Sumá productos, cambiá el medio de pago y mirá cómo cambia la ganancia de la venta.</small>
    </>}
  </div>;
}
