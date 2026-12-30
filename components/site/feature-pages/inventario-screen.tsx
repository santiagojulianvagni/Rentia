'use client';

// Pantalla que se puede tocar de la página "Inventario". Datos ilustrativos; el día de ejemplo es el martes 15 de
// diciembre. Usa la misma cuenta que el panel (lib/inventory-plan y lib/stock-orders): ritmo de los últimos 30 días,
// tiempo de llegada, colchón y días que se quieren cubrir.
import './inventario.css';
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { DEFAULT_PLAN, INVENTORY_LABELS, inventoryPlan, orderNow, type InventoryStatus } from '../../../lib/inventory-plan';
import { fitBudget } from '../../../lib/stock-orders';
import { rangeFill } from './range-fill';

type Channel = 'tiendanube' | 'mercadolibre';
const LOGOS: Record<Channel, string> = { tiendanube: '/brands/tiendanube-icon.png', mercadolibre: '/brands/mercado-libre-icon.png' };
type Product = { id: number; name: string; channels: Channel[]; supplier: string; stock: number; full: number; sold: number; cost: number; floor?: number };
const PRODUCTS: Product[] = [
  { id: 1, name: 'Sérum vitamina C', channels: ['tiendanube'], supplier: 'Laboratorio Norte', stock: 66, full: 0, sold: 180, cost: 9200 },
  { id: 2, name: 'Tónico exfoliante', channels: ['tiendanube'], supplier: 'Laboratorio Norte', stock: 0, full: 0, sold: 42, cost: 7900 },
  { id: 3, name: 'Protector solar FPS 50', channels: ['tiendanube', 'mercadolibre'], supplier: 'Cosmética Sur', stock: 930, full: 84, sold: 730, cost: 7300 },
  { id: 4, name: 'Crema niacinamida', channels: ['tiendanube'], supplier: 'Laboratorio Norte', stock: 480, full: 0, sold: 212, cost: 6800 },
  { id: 5, name: 'Agua micelar 400 ml', channels: ['mercadolibre'], supplier: 'Cosmética Sur', stock: 2400, full: 620, sold: 305, cost: 5200 },
  { id: 6, name: 'Contorno de ojos', channels: ['tiendanube'], supplier: 'Cosmética Sur', stock: 58, full: 0, sold: 0, cost: 8900, floor: 11300 },
];
const TONE: Record<InventoryStatus, 'g' | 'a' | 'r' | 'p'> = { pedir: 'r', pronto: 'a', saludable: 'g', sobrestock: 'a', sin_movimiento: 'r', sin_stock: 'r', no_controla: 'p' };
const FILTERS = [['todos', 'Todos'], ['pedir', 'Para pedir'], ['sobre', 'Stock de más'], ['sinmov', 'Sin movimiento']] as const;
type Filter = typeof FILTERS[number][0];
type Tab = 'stock' | 'pedido' | 'depositos' | 'packs';
const TABS: [Tab, string][] = [['stock', 'Tu stock'], ['pedido', 'Armar pedido'], ['depositos', 'Depósitos'], ['packs', 'Combos y packs']];
const count = (value: number) => Math.round(value).toLocaleString('es-AR');
const money = (value: number) => `$\u00a0${count(value)}`;
const dayIn = (days: number) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 15 + Math.round(days), 12)));
const Logos = ({ of }: { of: Channel[] }) => <>{of.map(channel => <img key={channel} src={LOGOS[channel]} alt={channel === 'tiendanube' ? 'Tiendanube' : 'Mercado Libre'}/>)}</>;

export default function InventoryDemo() {
  const [tab, setTab] = useState<Tab>('stock');
  const [filter, setFilter] = useState<Filter>('todos');
  const [lead, setLead] = useState(DEFAULT_PLAN.leadDays);
  const [cover, setCover] = useState(DEFAULT_PLAN.coverDays);
  const [budget, setBudget] = useState<number | null>(null);
  const [same, setSame] = useState<boolean | null>(null);
  const rows = PRODUCTS.map(product => ({ ...product, plan: inventoryPlan({ stock: product.stock, unitsSold: product.sold, unitCost: product.cost }, { ...DEFAULT_PLAN, leadDays: lead, coverDays: cover }) }))
    .sort((a, b) => (a.plan.daysToOrder ?? 999) - (b.plan.daysToOrder ?? 999));
  type Row = typeof rows[number];
  const inFilter = (row: Row, id: Filter) => id === 'todos' || (id === 'pedir' ? orderNow(row.plan) || row.plan.status === 'pronto' : id === 'sobre' ? row.plan.status === 'sobrestock' : row.plan.status === 'sin_movimiento');
  const total = rows.reduce((sum, row) => sum + row.plan.value, 0), dead = rows.filter(row => row.plan.status === 'sin_movimiento'), extra = rows.filter(row => row.plan.status === 'sobrestock');
  const advice = ({ plan, floor }: Row): [string, string] => plan.status === 'sin_movimiento' ? [`Podés bajarlo hasta ${money(floor ?? 0)} sin perder`, 'Última venta: 28 de octubre']
    : plan.status === 'sobrestock' ? ['No compres más', `Te sobran ${count(plan.extraUnits)} u. (${money(plan.extraValue)})`]
    : [orderNow(plan) ? `Pedí ${count(plan.orderQty)} u. hoy` : `Pedí ${count(plan.orderQty)} u. ${plan.status === 'pronto' ? 'antes del' : 'el'} ${dayIn(plan.daysToOrder ?? 0)}`, `Son ${money(plan.orderValue)} al costo`];
  // Armar pedido: lo que hay que pedir ya o pronto, ajustado al tope de plata si se elige uno.
  const list = rows.filter(row => inFilter(row, 'pedir'));
  const fitted = budget === null ? null : fitBudget(list.map(row => ({ id: row.id, cost: row.cost, rate: row.plan.rate, stock: row.stock, units: row.plan.orderQty, box: 1 })), budget);
  const unitsOf = (row: Row) => fitted ? fitted.get(row.id) ?? 0 : row.plan.orderQty;
  const buying = list.reduce((sum, row) => sum + unitsOf(row) * row.cost, 0);
  const suppliers = [...new Set(list.map(row => row.supplier))];
  return <div className="pnDemo">
    <div className="pnDemoBar"><b>Inventario</b><span>Ritmo de venta de los últimos 30 días</span></div>
    <div className="invTabs" role="group" aria-label="Partes de Inventario">{TABS.map(([id, label]) => <button type="button" key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
    {tab === 'stock' && <>
      <div className="invKpis">
        <div><small>Valor de tu stock</small><b>{money(total)}</b><em>al costo · {count(rows.reduce((sum, row) => sum + row.stock, 0))} unidades</em></div>
        <div className="r"><small>Plata parada</small><b>{money(dead.reduce((sum, row) => sum + row.plan.value, 0))}</b><em>1 producto sin ventas en 30 días</em></div>
        <div className="a"><small>Stock de más</small><b>{money(extra.reduce((sum, row) => sum + row.plan.extraValue, 0))}</b><em>para más de 6 meses</em></div>
        <div className="c"><small>Próximo pedido</small><b>Hoy</b><em>{rows[0].name} · {count(rows[0].plan.orderQty)} u.</em></div>
      </div>
      <p className="invOver"><AlertTriangle aria-hidden="true"/><span><b>1 publicación ofrece más de lo que tenés.</b> El Kit hidratación ofrece 90 en Mercado Libre y te alcanza para 66: ponelo en 66 para no vender algo que no tenés.</span></p>
      <div className="invTools"><div className="pnSeg" role="group" aria-label="Filtrar productos">{FILTERS.map(([id, label]) => <button type="button" key={id} className={filter === id ? 'on' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {rows.filter(row => inFilter(row, id)).length}</button>)}</div></div>
      <div className="invList" role="table" aria-label="Inventario de ejemplo">
        <div className="invRow head" role="row"><span role="columnheader">Producto</span><span role="columnheader">Stock</span><span role="columnheader">Vende por día</span><span role="columnheader">Te alcanza para</span><span role="columnheader">Qué hacer</span></div>
        {rows.filter(row => inFilter(row, filter)).map(row => { const { plan } = row, [text, note] = advice(row); return <div className="invRow" role="row" key={row.id}>
          <span role="cell" className="invName"><b>{row.name}</b><small><Logos of={row.channels}/><i className={`pnState ${TONE[plan.status]}`}>{INVENTORY_LABELS[plan.status]}</i></small></span>
          <span role="cell" data-label="Stock"><b>{count(row.stock)}</b>{row.full > 0 && <small>{row.full} en Full</small>}</span>
          <span role="cell" data-label="Vende por día"><b>{plan.rate ? plan.rate.toFixed(1).replace('.', ',') : '0'}</b></span>
          <span role="cell" data-label="Te alcanza para" className="invDur">{plan.days === null ? <small>No se vendió en 30 días</small> : plan.days === 0 ? <small>Sin stock</small> : <><i className="invBar" aria-hidden="true"><u className={TONE[plan.status]} style={{ width: `${Math.min(100, plan.days / 240 * 100)}%` }}/></i><b>{count(plan.days)} días</b></>}</span>
          <span role="cell" className="invDo"><b>{text}</b><small>{note}</small></span>
        </div>; })}
      </div>
    </>}
    {tab === 'pedido' && <>
      <div className="invSet">
        <label>Tarda en llegarte: <b>{lead} días</b><input type="range" min={5} max={90} step={5} value={lead} onChange={event => setLead(Number(event.target.value))} style={rangeFill(lead, 5, 90)}/></label>
        <label>Querés stock para: <b>{cover} días</b><input type="range" min={15} max={120} step={15} value={cover} onChange={event => setCover(Number(event.target.value))} style={rangeFill(cover, 15, 120)}/></label>
        <label>Tope de plata<select value={budget ?? ''} onChange={event => setBudget(event.target.value ? Number(event.target.value) : null)}><option value="">Sin tope</option><option value={3000000}>{money(3000000)}</option><option value={5000000}>{money(5000000)}</option><option value={8000000}>{money(8000000)}</option></select></label>
      </div>
      {suppliers.map(name => { const mine = list.filter(row => row.supplier === name); return <section className="invBox" key={name}>
        <header><b>{name}</b><span>{money(mine.reduce((sum, row) => sum + unitsOf(row) * row.cost, 0))}</span></header>
        {mine.map(row => <div className={`invBuy ${unitsOf(row) ? '' : 'off'}`} key={row.id}><span><b>{row.name}</b><small>Tenés {count(row.stock)} · {row.stock ? `te dura ${count(row.plan.days ?? 0)} días` : 'sin stock'}</small></span><span><b>{count(unitsOf(row))} u.</b><small>{money(unitsOf(row) * row.cost)}</small></span></div>)}
      </section>; })}
      <p className="invTotal"><span>Tu pedido</span><b>{money(buying)}</b></p>
      <p className="pnNote">{budget === null ? 'Suma lo que vas a vender mientras llega, una semana de colchón y los días que querés cubrir.' : `Entra en tu tope y te quedan ${money(budget - buying)}. Primero va lo que se termina antes.`} Lo copiás para mandárselo a tu proveedor por WhatsApp: Rentia no le manda nada.</p>
    </>}
    {tab === 'depositos' && <>
      <div className="invKpis two">
        <div><small>Tu depósito</small><b>{money(rows.reduce((sum, row) => sum + (row.stock - row.full) * row.cost, 0))}</b><em>Desde acá despachás vos</em></div>
        <div className="c"><small>Full de Mercado Libre</small><b>{money(rows.reduce((sum, row) => sum + row.full * row.cost, 0))}</b><em>Lo guarda y lo envía Mercado Libre</em></div>
      </div>
      {([['Protector solar FPS 50', 846, 84, '4 días', 'r', 'Mandá 556 a Full'], ['Agua micelar 400 ml', 1780, 620, '61 días', 'g', 'Está bien']] as const).map(([name, own, full, days, tone, todo]) => <div className="invBuy" key={name}><span><b>{name}</b><small>Tu depósito {count(own)} · Full {count(full)}</small></span><span><i className={`pnState ${tone}`}>En Full te dura {days}</i><small>{todo}</small></span></div>)}
      <p className="pnNote">Ejemplo con la meta de tener stock para 30 días en Full. Si cargaste otros depósitos en Tiendanube, también los ves acá.</p>
    </>}
    {tab === 'packs' && <>
      <section className="invBox"><header><b>¿Es el mismo producto?</b><span>mismo SKU</span></header>
        <div className="invBuy"><span><b><Logos of={['tiendanube']}/> Protector solar FPS 50</b><small>846 unidades</small></span><span><b><Logos of={['mercadolibre']}/> Protector Solar Facial 50ml</b><small>846 unidades</small></span></div>
        {same === null ? <p className="invAnswer"><button type="button" className="main" onClick={() => setSame(true)}>Sí, es el mismo stock</button><button type="button" onClick={() => setSame(false)}>No, son distintos</button></p>
          : <p className="invAnswer"><span>{same ? `Listo: se cuentan una sola vez. Antes figuraban ${money(846 * 7300)} de más en tu stock.` : 'Listo: cada uno sigue con su stock.'}</span><button type="button" onClick={() => setSame(null)}>Cambiar</button></p>}
      </section>
      <section className="invBox"><header><b>Kit hidratación</b><span>combo</span></header>
        <div className="invBuy"><span><b>1 × Crema niacinamida + 1 × Sérum vitamina C</b><small>Sale del stock de esos dos productos</small></span><span><b>Podés armar 66</b><small>Te cuesta {money(16000)}</small></span></div>
      </section>
      <p className="pnNote">Lo que confirmás acá se cuenta una sola vez, y sus ventas suman para saber cuánto te dura y cuándo pedir.</p>
    </>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: recorré las cuatro partes, cambiá los días o poné un tope de plata.</small>
  </div>;
}
