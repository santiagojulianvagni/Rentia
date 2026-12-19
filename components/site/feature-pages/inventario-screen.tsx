'use client';

// Pantalla que se puede tocar de la página "Inventario". Datos ilustrativos. Sigue las reglas del
// panel: días de stock = stock ÷ ventas diarias del período; crítico hasta 7 días, bajo hasta 14.
import './inventario.css';
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';

type Period = 7 | 30 | 90;
type Row = { name: string; sku: string; channel: 'Tiendanube' | 'Mercado Libre'; stock: number | null; sold: Record<Period, number> };
const ROWS: Row[] = [
  { name: 'Protector solar FPS 50', sku: 'PS-50', channel: 'Mercado Libre', stock: 84, sold: { 7: 189, 30: 640, 90: 1150 } },
  { name: 'Sérum vitamina C', sku: 'SV-30', channel: 'Tiendanube', stock: 66, sold: { 7: 49, 30: 180, 90: 470 } },
  { name: 'Crema niacinamida', sku: 'CN-01', channel: 'Tiendanube', stock: 127, sold: { 7: 46, 30: 212, 90: 610 } },
  { name: 'Kit hidratación', sku: 'KH-03', channel: 'Tiendanube', stock: 0, sold: { 7: 9, 30: 96, 90: 240 } },
  { name: 'Agua micelar 400 ml', sku: 'AM-400', channel: 'Mercado Libre', stock: 410, sold: { 7: 61, 30: 305, 90: 880 } },
  { name: 'Tónico exfoliante', sku: 'TE-200', channel: 'Tiendanube', stock: 12, sold: { 7: 4, 30: 41, 90: 95 } },
  { name: 'Contorno de ojos', sku: 'CO-15', channel: 'Tiendanube', stock: 58, sold: { 7: 0, 30: 0, 90: 6 } },
  { name: 'Bruma facial', sku: 'BF-100', channel: 'Tiendanube', stock: null, sold: { 7: 12, 30: 50, 90: 130 } },
];
type Status = 'saludable' | 'bajo' | 'critico' | 'sin_stock' | 'sin_movimiento' | 'no_controla';
const LABEL: Record<Status, [string, 'g' | 'a' | 'r' | 'p']> = {
  saludable: ['Saludable', 'g'], bajo: ['Stock bajo', 'a'], critico: ['Crítico', 'r'], sin_stock: ['Sin stock', 'r'], sin_movimiento: ['Sin movimiento', 'p'], no_controla: ['No controla', 'p'],
};
const num = (value: number, digits = 1) => value.toLocaleString('es-AR', { maximumFractionDigits: digits });
const FILTERS = [['todos', 'Todos'], ['alertas', 'Alertas'], ['sin_stock', 'Sin stock'], ['sin_movimiento', 'Sin movimiento']] as const;
type Filter = typeof FILTERS[number][0];

function compute(row: Row, period: Period) {
  const perDay = row.sold[period] / period;
  const days = row.stock === null || perDay <= 0 ? null : Math.max(0, row.stock) / perDay;
  const status: Status = row.stock === null ? 'no_controla' : row.stock <= 0 ? 'sin_stock' : perDay <= 0 ? 'sin_movimiento' : (days ?? 0) <= 7 ? 'critico' : (days ?? 0) <= 14 ? 'bajo' : 'saludable';
  return { ...row, units: row.sold[period], perDay, days, status };
}
type Computed = ReturnType<typeof compute>;
const durationText = (row: Computed) => row.stock === null ? 'No controla' : row.perDay <= 0 ? 'Sin ventas' : (row.days ?? 0) > 365 ? 'Más de 1 año' : `${num(row.days ?? 0, 0)} días`;

export default function InventoryDemo() {
  const [period, setPeriod] = useState<Period>(30);
  const [filter, setFilter] = useState<Filter>('todos');
  const [alertDays, setAlertDays] = useState(14);
  const [open, setOpen] = useState('PS-50');
  const all = useMemo(() => ROWS.map(row => compute(row, period)), [period]);
  const rows = useMemo(() => all.filter(row => filter === 'todos' || (filter === 'alertas' && ['bajo', 'critico', 'sin_stock'].includes(row.status)) || row.status === filter)
    .sort((a, b) => { const rank = (row: Computed) => row.stock === null ? 2 : row.perDay <= 0 ? 1 : 0; return rank(a) - rank(b) || (a.days ?? Infinity) - (b.days ?? Infinity) || a.name.localeCompare(b.name, 'es'); }), [all, filter]);
  const tracked = all.filter(row => row.stock !== null);
  const totalStock = tracked.reduce((sum, row) => sum + Math.max(0, row.stock ?? 0), 0);
  const toRestock = all.filter(row => ['bajo', 'critico', 'sin_stock'].includes(row.status)).length;
  const outOfStock = all.filter(row => row.status === 'sin_stock').length;
  // El aviso del panel: SKU con stock controlado, que vendieron en el período y alcanzan para menos días de los elegidos.
  const warned = all.filter(row => row.stock !== null && row.units > 0 && (row.days === null || row.days <= alertDays));
  const first = all.filter(row => row.status === 'critico').sort((a, b) => (a.days ?? 0) - (b.days ?? 0))[0];
  const periodText = period === 7 ? 'la última semana' : `los últimos ${period} días`;
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Inventario</b><span>Ritmo de venta de {periodText}</span>
      <div className="pnSeg" role="group" aria-label="Período para calcular el ritmo">{([7, 30, 90] as const).map(item => <button type="button" key={item} className={period === item ? 'on' : ''} aria-pressed={period === item} onClick={() => setPeriod(item)}>{item} días</button>)}</div>
    </div>
    {first && <p className="pnHurt"><b>El {first.name} se termina primero:</b> te quedan {first.stock} unidades y, al ritmo de {periodText} ({num(first.perDay)} por día), alcanzan para unos {num(first.days ?? 0, 0)} días. Cambiá el período: si vende más rápido últimamente, alcanza para menos.</p>}
    <div className="invKpis">
      <div><small>Unidades en stock</small><b>{totalStock.toLocaleString('es-AR')}</b></div>
      <div><small>SKU con stock controlado</small><b>{tracked.length}</b><em>{all.length - tracked.length === 1 ? '1 no controla stock en la tienda' : `${all.length - tracked.length} no controlan stock en la tienda`}</em></div>
      <div className={toRestock ? 'a' : ''}><small>Para reponer</small><b>{toRestock}</b><em>crítico, bajo o sin stock</em></div>
      <div className={outOfStock ? 'r' : ''}><small>Sin stock</small><b>{outOfStock}</b></div>
    </div>
    <div className="invTools"><div className="pnSeg" role="group" aria-label="Filtrar productos">{FILTERS.map(([id, label]) => <button type="button" key={id} className={filter === id ? 'on' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div></div>
    <div className="pnTable" role="group" aria-label="Inventario de ejemplo">
      <div className="pnRow invRow pnHead" aria-hidden="true">
        <span>Producto</span><span>Stock</span><span>Vendidas</span><span>Ritmo diario</span><span>Duración estimada</span><span>Estado</span>
      </div>
      {rows.map(row => { const [label, tone] = LABEL[row.status]; const isOpen = open === row.sku; return <div key={row.sku}>
        <button type="button" className={`pnRow invRow${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? '' : row.sku)} aria-expanded={isOpen}>
          <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>{row.name}</b><small>{row.sku} · {row.channel}</small></span></span>
          <span>{row.stock === null ? '—' : row.stock.toLocaleString('es-AR')}</span>
          <span>{row.units.toLocaleString('es-AR')} u.</span>
          <span>{num(row.perDay)} u./día</span>
          <span className="invDur pnStrong"><span className="invBar" aria-hidden="true"><i className={tone} style={{ width: `${row.days === null ? 0 : Math.min(100, row.days / 60 * 100)}%` }}/></span>{durationText(row)}</span>
          <span><i className={`pnState ${tone}`}>{label}</i></span>
        </button>
        {isOpen && <div className="pnBreak">
          {row.status === 'no_controla' ? <p>Tu tienda no controla el stock de este producto, así que no hay duración para calcular. Si activás el control de stock en Tiendanube, aparece en la próxima sincronización.</p>
          : row.status === 'sin_stock' ? <p>Está agotado. En {periodText} venía vendiendo {num(row.perDay)} por día: si lo vas a seguir vendiendo, conviene reponerlo primero.</p>
          : row.status === 'sin_movimiento' ? <p>No tuvo ventas en {periodText}: no inventamos una duración. Probá con un período más largo para ver si se mueve de a poco.</p>
          : <>
            <span>Cómo se calcula la duración de <b>{row.name}</b>:</span>
            <ol>
              <li><span>Stock hoy</span><b>{row.stock} u.</b></li>
              <li><span>Vendidas en {periodText}</span><b>{row.units.toLocaleString('es-AR')} u.</b></li>
              <li><span>Ritmo diario ({row.units.toLocaleString('es-AR')} ÷ {period})</span><b>{num(row.perDay)} u./día</b></li>
              <li className="pnTotal"><span>Alcanza para ({row.stock} ÷ {num(row.perDay)})</span><b>{durationText(row)}</b></li>
            </ol>
            <small>Es una estimación con ventas pasadas: si la demanda cambia, la duración también.</small>
          </>}
        </div>}
      </div>; })}
      {!rows.length && <p className="invEmpty">No hay productos para este filtro.</p>}
    </div>
    <div className="invAlert">
      <label htmlFor="inv-alert">Avisame cuando el stock alcance para menos de <b>{alertDays} días</b><input id="inv-alert" type="range" min={3} max={30} value={alertDays} onChange={event => setAlertDays(Number(event.target.value))}/></label>
      <span className={warned.length ? 'out' : ''}>{warned.length === 1 ? '1 SKU genera aviso' : `${warned.length} SKU generan aviso`}</span>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: cambiá el período, filtrá o tocá una fila para ver la cuenta.</small>
  </div>;
}
