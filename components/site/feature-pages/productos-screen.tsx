'use client';

// Pantalla que se puede tocar de la página "Productos y márgenes". Datos ilustrativos. Sigue al panel
// (app/panel/sections/products.tsx, components/panel/product-table.tsx y product-detail.tsx): una fila por producto
// aunque se venda en varios canales, lo que quedó después de publicidad, de cada $ 100 cuánto se va y el precio mínimo.
import './productos.css';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

type Provider = 'tiendanube' | 'mercadolibre';
const NAMES: Record<Provider, string> = { tiendanube: 'Tiendanube', mercadolibre: 'Mercado Libre' };
const LOGOS: Record<Provider, string> = { tiendanube: '/brands/tiendanube-icon.png', mercadolibre: '/brands/mercado-libre-icon.png' };
type Sold = { provider: Provider; units: number; price: number; cost: number; shipping: number; commission: number; taxes: number; ads: number };
type Item = { name: string; channels: Sold[]; change: number; why: string };
const ITEMS: Item[] = [
  { name: 'Protector solar FPS 50', change: -214000, why: 'Más envío por unidad', channels: [
    { provider: 'mercadolibre', units: 640, price: 14900, cost: 7300, shipping: 2600, commission: 2240, taxes: 450, ads: 1150000 },
    { provider: 'tiendanube', units: 90, price: 16900, cost: 7300, shipping: 1500, commission: 1100, taxes: 510, ads: 180000 }] },
  { name: 'Crema niacinamida', change: 386000, why: 'Vendiste más unidades', channels: [{ provider: 'tiendanube', units: 212, price: 21500, cost: 6800, shipping: 1500, commission: 1080, taxes: 650, ads: 690000 }] },
  { name: 'Sérum vitamina C', change: -640000, why: 'Gastaste más en publicidad', channels: [{ provider: 'tiendanube', units: 180, price: 24800, cost: 9200, shipping: 1500, commission: 1240, taxes: 740, ads: 1980000 }] },
  { name: 'Tónico exfoliante', change: 41000, why: 'Lo vendiste más caro', channels: [{ provider: 'tiendanube', units: 42, price: 18500, cost: 7900, shipping: 1500, commission: 925, taxes: 555, ads: 0 }] },
  { name: 'Agua micelar 400 ml', change: -98000, why: 'Más comisión por unidad', channels: [{ provider: 'mercadolibre', units: 305, price: 9900, cost: 5200, shipping: 2600, commission: 1490, taxes: 300, ads: 240000 }] },
];
const sum = (list: Sold[], pick: (item: Sold) => number) => list.reduce((total, item) => total + pick(item) * item.units, 0);
const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const percent = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
const PARTS = [['cost', 'Costo del producto', '#3b8cff'], ['commission', 'Comisión', '#a78bfa'], ['shipping', 'Envío', '#f5c451'], ['taxes', 'Impuestos', '#e0709f'], ['ads', 'Publicidad', '#ff8a4c']] as const;
const ROWS = ITEMS.map(item => {
  const { channels } = item, units = channels.reduce((total, channel) => total + channel.units, 0), revenue = sum(channels, channel => channel.price), ads = channels.reduce((total, channel) => total + channel.ads, 0);
  const costs = { cost: sum(channels, c => c.cost), commission: sum(channels, c => c.commission), shipping: sum(channels, c => c.shipping), taxes: sum(channels, c => c.taxes), ads };
  const before = revenue - costs.cost - costs.commission - costs.shipping - costs.taxes, final = before - ads;
  // Rentable desde un 15 % por encima de su mínimo; entre el mínimo y ahí, al límite.
  const state: [string, string] = !ads ? ['Sin publicidad propia', 'p'] : before < ads ? ['Pierde plata', 'r'] : before < ads * 1.15 ? ['Al límite', 'a'] : ['Rentable', 'g'];
  return { ...item, units, revenue, ads, costs, before, final, margin: final / revenue, state };
});
type Row = typeof ROWS[number];
type Sort = 'final' | 'units' | 'margin' | 'ads';
const SORTS: [Sort, string][] = [['units', 'Unidades'], ['ads', 'Publicidad'], ['final', 'Te quedó'], ['margin', 'Margen']];
const FILTERS = [['todos', 'Todos'], ['dejan', 'Dejan plata'], ['pierden', 'Pierden plata']] as const;
const inFilter = (row: Row, id: typeof FILTERS[number][0]) => id === 'todos' || (id === 'pierden' ? row.final < 0 : row.final >= 0);

function Detail({ row }: { row: Row }) {
  const left = row.final / row.revenue * 100;
  return <div className="prDetail">
    <section><h4>De cada $&nbsp;100 que vende</h4>
      <div className="prBar" aria-hidden="true">{PARTS.map(([key, , color]) => <i key={key} style={{ width: `${row.costs[key] / Math.max(row.revenue, row.revenue - row.final) * 100}%`, background: color }}/>)}{left > 0 && <i style={{ width: `${left}%`, background: '#32d583' }}/>}</div>
      <ul>{PARTS.filter(([key]) => row.costs[key] > 0).map(([key, label, color]) => <li key={key}><i style={{ background: color }}/><span>{label}</span><b>$&nbsp;{Math.round(row.costs[key] / row.revenue * 100)}</b></li>)}
        <li className="left"><i style={{ background: left < 0 ? '#ff6678' : '#32d583' }}/><span>{left < 0 ? 'Perdés' : 'Te quedan'}</span><b className={left < 0 ? 'neg' : 'pos'}>$&nbsp;{Math.abs(Math.round(left))}</b></li></ul>
    </section>
    <section><h4>{row.channels.length > 1 ? 'Cada canal por separado' : 'Precio'}</h4>
      {row.channels.map(channel => {
        const rate = (channel.commission + channel.taxes) / channel.price, floor = (channel.cost + channel.shipping + channel.ads / channel.units) / (1 - rate), unit = channel.price - channel.cost - channel.shipping - channel.commission - channel.taxes - channel.ads / channel.units;
        return <div className="prChannel" key={channel.provider}><b><img src={LOGOS[channel.provider]} alt=""/>{NAMES[channel.provider]}<small>{channel.units} unidades</small></b>
          <dl><div><dt>Precio promedio</dt><dd>{money(channel.price)}</dd></div><div><dt>Mínimo para no perder</dt><dd className={channel.price < floor ? 'neg' : ''}>{money(floor)}</dd></div><div><dt>Te quedó por unidad</dt><dd className={unit < 0 ? 'neg' : 'pos'}>{money(unit)}</dd></div></dl></div>;
      })}
    </section>
  </div>;
}

export default function ProductsDemo() {
  const [sort, setSort] = useState<Sort>('final');
  const [filter, setFilter] = useState<typeof FILTERS[number][0]>('todos');
  const [open, setOpen] = useState('Sérum vitamina C');
  const shown = ROWS.filter(row => inFilter(row, filter)).sort((a, b) => b[sort] - a[sort]);
  const revenue = ROWS.reduce((total, row) => total + row.revenue, 0), before = ROWS.reduce((total, row) => total + row.before, 0), ads = ROWS.reduce((total, row) => total + row.ads, 0);
  const cream = ROWS[1], serum = ROWS[2];
  return <div className="pnDemo">
    <div className="pnDemoBar"><b>Rentabilidad por producto</b><span>Noviembre 2026 · todos tus canales</span></div>
    <div className="prKpis">
      <div><small>Facturación</small><b>{money(revenue)}</b></div>
      <div><small>Antes de publicidad</small><b>{money(before)}</b></div>
      <div className="r"><small>Publicidad del período</small><b>{money(-ads)}</b></div>
      <div className="c"><small>Te quedó</small><b>{money(before - ads)}</b></div>
    </div>
    <p className="pnHurt"><b>Venden casi lo mismo, pero no te dejan lo mismo:</b> la Crema niacinamida te dejó {money(cream.final)} y el Sérum vitamina C, {money(serum.final)}. La diferencia es la publicidad.</p>
    <div className="prTools"><div className="pnSeg" role="group" aria-label="Filtrar productos">{FILTERS.map(([id, label]) => <button type="button" key={id} className={filter === id ? 'on' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {ROWS.filter(row => inFilter(row, id)).length}</button>)}</div></div>
    <div className="prTable">
      <div className="prRow head"><span>Producto</span>{SORTS.map(([key, label]) => <button type="button" key={key} className={sort === key ? 'on' : ''} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}{sort === key ? ' ↓' : ''}</button>)}<span>Contra octubre</span></div>
      {shown.map(row => { const isOpen = open === row.name; return <div key={row.name}>
        <button type="button" className={`prRow ${isOpen ? 'open' : ''}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : row.name)}>
          <span className="prName"><ChevronDown aria-hidden="true"/><span><b>{row.name}</b><small>{row.channels.map(channel => <img key={channel.provider} src={LOGOS[channel.provider]} alt={NAMES[channel.provider]}/>)}<i className={`pnState ${row.state[1]}`}>{row.state[0]}</i></small></span></span>
          <span data-label="Unidades">{row.units}</span>
          <span data-label="Publicidad">{row.ads ? money(-row.ads) : '—'}</span>
          <span data-label="Te quedó" className={row.final < 0 ? 'neg' : 'pos'}>{money(row.final)}</span>
          <span data-label="Margen">{percent(row.margin)}</span>
          <span data-label="Contra octubre" className="prChange"><b className={row.change < 0 ? 'neg' : 'pos'}>{row.change > 0 ? '+ ' : ''}{money(row.change)}</b><small>{row.why}</small></span>
        </button>
        {isOpen && <Detail row={row}/>}
      </div>; })}
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: ordená por una columna o tocá un producto para ver en qué se va la plata.</small>
  </div>;
}
