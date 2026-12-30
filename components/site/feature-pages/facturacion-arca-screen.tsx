'use client';

// Pantalla que se puede tocar de la página "Facturación ARCA". Datos ilustrativos. Sigue al panel
// (components/panel/invoicing.tsx): para aprobar, para revisar, emitidas y todas; buscador; ventas anuladas que ya tenían
// factura, con la nota de crédito sugerida; reenviar el mail; y automático recién después de 3 facturas emitidas.
import './facturacion-arca.css';
import { useMemo, useState } from 'react';
import { Ban, Check, ChevronDown, FileText, Mail, RotateCcw, Search, Undo2 } from 'lucide-react';

type Channel = 'tiendanube' | 'mercadolibre';
type Status = 'draft' | 'issuing' | 'authorized' | 'needs_review' | 'external' | 'skipped';
type MailState = 'sent' | 'uploaded' | 'pdf' | null;
type Invoice = { id: number; channel: Channel; order: string; date: string; lines: [string, number, number][]; shipping: number; discount: number; status: Status; detail?: string; kind: 'factura' | 'nc'; number: number | null; mail: MailState; credited?: boolean; creditDue?: boolean; resent?: boolean };
type Filter = 'approve' | 'review' | 'issued' | 'all';

const LOGO: Record<Channel, [string, string]> = { tiendanube: ['/brands/tiendanube-icon.png', 'Tiendanube'], mercadolibre: ['/brands/mercado-libre-icon.png', 'Mercado Libre'] };
const START: Invoice[] = [
  { id: 1, channel: 'tiendanube', order: '1046', date: '18/12', lines: [['Crema niacinamida', 1, 21500], ['Sérum vitamina C', 1, 24800]], shipping: 3500, discount: 0, status: 'draft', kind: 'factura', number: null, mail: null },
  { id: 2, channel: 'tiendanube', order: '1047', date: '18/12', lines: [['Kit hidratación', 1, 38900]], shipping: 0, discount: 3890, status: 'draft', kind: 'factura', number: null, mail: null },
  { id: 3, channel: 'mercadolibre', order: '2000010473', date: '19/12', lines: [['Protector solar FPS 50', 2, 14900]], shipping: 0, discount: 0, status: 'draft', kind: 'factura', number: null, mail: null },
  { id: 4, channel: 'tiendanube', order: '1044', date: '17/12', lines: [['Kit hidratación', 2, 38900], ['Crema niacinamida', 1, 21500]], shipping: 0, discount: 0, status: 'needs_review', detail: 'El comprador cargó datos de empresa: puede necesitar Factura A, que Rentia todavía no hace.', kind: 'factura', number: null, mail: null },
  { id: 5, channel: 'mercadolibre', order: '2000010455', date: '17/12', lines: [['Agua micelar 400 ml', 3, 9900]], shipping: 0, discount: 0, status: 'external', detail: 'Esta venta ya tiene factura en Mercado Libre. Rentia no la vuelve a facturar.', kind: 'factura', number: null, mail: null },
  { id: 6, channel: 'tiendanube', order: '1043', date: '16/12', lines: [['Agua micelar 400 ml', 2, 9900]], shipping: 3500, discount: 0, status: 'authorized', kind: 'factura', number: 41, mail: 'sent' },
  { id: 7, channel: 'mercadolibre', order: '2000010412', date: '15/12', lines: [['Protector solar FPS 50', 1, 14900]], shipping: 0, discount: 0, status: 'authorized', kind: 'factura', number: 40, mail: 'uploaded' },
  { id: 8, channel: 'tiendanube', order: '1039', date: '14/12', lines: [['Sérum vitamina C', 1, 24800]], shipping: 3500, discount: 0, status: 'authorized', kind: 'factura', number: 39, mail: 'sent', creditDue: true },
];
const CREDIT_DUE = 'Esta venta se anuló y ya tenía factura. Para dejarla en cero, hacele la nota de crédito.';
const STATUS: Record<Status, [string, string]> = { draft: ['Para aprobar', 'p'], issuing: ['Emitiendo', 'a'], authorized: ['Emitida', 'g'], needs_review: ['Revisar', 'r'], external: ['Facturada aparte', 'p'], skipped: ['No se factura', 'p'] };
const FILTERS: Record<Filter, [string, (invoice: Invoice) => boolean]> = {
  approve: ['Para aprobar', invoice => invoice.status === 'draft'],
  review: ['Para revisar', invoice => invoice.status === 'needs_review' || Boolean(invoice.creditDue)],
  issued: ['Emitidas', invoice => invoice.status === 'authorized'],
  all: ['Todas', () => true],
};
const AUTO_AFTER = 3;
const money = (value: number) => `$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const cents = (value: number) => `$\u00a0${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const totalOf = (invoice: Invoice) => invoice.lines.reduce((sum, [, quantity, price]) => sum + quantity * price, 0) + invoice.shipping - invoice.discount;
const unitsOf = (invoice: Invoice) => invoice.lines.reduce((sum, [, quantity]) => sum + quantity, 0);
const ivaOf = (total: number) => total - Math.round(total / 1.21 * 100) / 100;

export default function InvoicingScreen() {
  const [invoices, setInvoices] = useState(START);
  const [letter, setLetter] = useState<'B' | 'C'>('B');
  const [filter, setFilter] = useState<Filter>('approve');
  const [selected, setSelected] = useState<number[]>([]);
  const [open, setOpen] = useState<number | null>(1);
  const [auto, setAuto] = useState(false);
  const [query, setQuery] = useState('');

  // Con Factura C no hace falta la A: la venta con datos de empresa se factura como las demás.
  const shown = useMemo(() => invoices.map(invoice => letter === 'C' && invoice.status === 'needs_review' ? { ...invoice, status: 'draft' as Status, detail: undefined } : invoice), [invoices, letter]);
  const words = query.trim().toLocaleLowerCase('es-AR');
  const visible = shown.filter(FILTERS[filter][1]).filter(invoice => !words || `${invoice.order} ${invoice.number ? String(invoice.number).padStart(8, '0') : ''} ${invoice.lines.map(([name]) => name).join(' ')}`.toLocaleLowerCase('es-AR').includes(words));
  const count = (key: Filter) => shown.filter(FILTERS[key][1]).length;
  const drafts = shown.filter(invoice => invoice.status === 'draft');
  const approved = shown.filter(invoice => invoice.kind === 'factura' && invoice.status === 'authorized').length;
  const month = useMemo(() => shown.filter(invoice => invoice.status === 'authorized').reduce((acc, invoice) => ({ total: acc.total + (invoice.kind === 'nc' ? -1 : 1) * totalOf(invoice), count: acc.count + 1 }), { total: 0, count: 0 }), [shown]);
  const review = count('review'), waiting = drafts.reduce((sum, invoice) => sum + totalOf(invoice), 0);
  const voucher = (invoice: Invoice) => `${invoice.kind === 'factura' ? 'Factura' : 'Nota de crédito'} ${letter}${invoice.number ? ` 00005-${String(invoice.number).padStart(8, '0')}` : ''}`;

  function approve(ids: number[]) {
    setSelected([]);
    setInvoices(list => list.map(invoice => ids.includes(invoice.id) ? { ...invoice, status: 'issuing' } : invoice));
    window.setTimeout(() => setInvoices(list => {
      let next = Math.max(...list.filter(invoice => invoice.kind === 'factura').map(invoice => invoice.number ?? 0)) + 1;
      return list.map(invoice => ids.includes(invoice.id) && invoice.status === 'issuing' ? { ...invoice, status: 'authorized', number: next++, mail: invoice.channel === 'mercadolibre' ? 'uploaded' : 'sent' } : invoice);
    }), 900);
  }
  function creditNote(invoice: Invoice) {
    setInvoices(list => {
      const number = Math.max(0, ...list.filter(item => item.kind === 'nc').map(item => item.number ?? 0)) + 1;
      const note: Invoice = { ...invoice, id: Math.max(...list.map(item => item.id)) + 1, kind: 'nc', number, status: 'authorized', mail: invoice.channel === 'mercadolibre' ? 'pdf' : 'sent', credited: false, creditDue: false };
      return [note, ...list.map(item => item.id === invoice.id ? { ...item, credited: true, creditDue: false } : item)];
    });
  }
  const patch = (invoice: Invoice, next: Partial<Invoice>) => setInvoices(list => list.map(item => item.id === invoice.id ? { ...item, ...next } : item));
  const reset = () => { setInvoices(START); setQuery(''); setFilter('approve'); setSelected([]); setOpen(1); setAuto(false); };

  const hurt = drafts.length
    ? <><b>{drafts.length} {drafts.length === 1 ? 'venta cobrada espera' : 'ventas cobradas esperan'} tu OK.</b> Miralas y emitilas: recién ahí van a ARCA.{review ? ` Y hay ${review} para revisar, que ${review === 1 ? 'no sale sola' : 'no salen solas'}.` : ''}</>
    : review ? <><b>{review === 1 ? 'Queda 1 para revisar' : `Quedan ${review} para revisar`}.</b> Abrí cada una y elegí qué hacer.</>
      : <><b>Todo en orden:</b> cada venta cobrada tiene su comprobante y el PDF ya le llegó al comprador.</>;

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Facturación electrónica</b><span>Diciembre 2026 · punto de venta 5</span>
      <div className="pnSeg" role="group" aria-label="Cómo estás inscripto">
        <button type="button" className={letter === 'B' ? 'on' : ''} aria-pressed={letter === 'B'} onClick={() => setLetter('B')}>Resp. inscripto</button>
        <button type="button" className={letter === 'C' ? 'on' : ''} aria-pressed={letter === 'C'} onClick={() => setLetter('C')}>Monotributo</button>
      </div>
    </div>

    <div className="arcKpis">
      <div className="arcKpi"><small>Facturado este mes</small><b>{money(month.total)}</b><span>{month.count} comprobantes{letter === 'B' ? ` · IVA ${money(ivaOf(month.total))}` : ''}</span></div>
      <div className="arcKpi"><small>Para aprobar</small><b>{drafts.length}</b><span>{drafts.length ? `por ${money(waiting)}` : 'nada esperando'}</span></div>
      <div className="arcKpi"><small>Para revisar</small><b className={review ? 'bad' : ''}>{review}</b><span>{review ? 'no salen solas' : 'todo en orden'}</span></div>
    </div>

    <p className="pnHurt">{hurt}</p>

    <label className="arcSearch"><Search aria-hidden="true"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Venta, factura o producto" aria-label="Buscar una factura de ejemplo"/></label>
    <div className="arcBar">
      <div className="arcTabs" role="group" aria-label="Qué facturas ver">{(Object.keys(FILTERS) as Filter[]).map(key => <button type="button" key={key} aria-pressed={filter === key} className={filter === key ? 'on' : ''} onClick={() => { setFilter(key); setSelected([]); }}>{FILTERS[key][0]} {count(key)}</button>)}</div>
      {filter === 'approve' && drafts.length > 0 && <button type="button" className="arcGo" onClick={() => approve(selected.length ? selected : drafts.map(invoice => invoice.id))}><Check aria-hidden="true"/>{selected.length ? selected.length === 1 ? 'Emitir la elegida' : `Emitir las ${selected.length} elegidas` : drafts.length === 1 ? 'Emitir' : `Emitir las ${drafts.length}`}</button>}
      {filter !== 'approve' && <button type="button" className="arcGo ghost" onClick={reset}>Volver a empezar</button>}
    </div>

    {!visible.length ? <p className="arcEmpty">{words ? 'No hay ninguna con esa búsqueda.' : filter === 'approve' ? 'No hay facturas esperando tu aprobación.' : filter === 'review' ? 'Nada para revisar. Todo en orden.' : 'Todavía no hay facturas acá.'}</p> : <div role="list" aria-label="Facturas de ejemplo">
      {visible.map(invoice => {
        const total = totalOf(invoice), isOpen = open === invoice.id, [label, tone] = invoice.creditDue ? ['Venta anulada', 'r'] : STATUS[invoice.status], reason = invoice.creditDue ? CREDIT_DUE : invoice.status !== 'authorized' ? invoice.detail : undefined;
        return <div key={invoice.id} className="arcItem" role="listitem">
          <span>{invoice.status === 'draft' ? <input type="checkbox" aria-label={`Elegir la venta #${invoice.order}`} checked={selected.includes(invoice.id)} onChange={event => setSelected(list => event.target.checked ? [...list, invoice.id] : list.filter(id => id !== invoice.id))}/> : null}</span>
          <button type="button" className={`arcRow${isOpen ? ' open' : ''}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : invoice.id)}>
            <span className="arcSale"><img src={LOGO[invoice.channel][0]} alt={LOGO[invoice.channel][1]}/><span><b>#{invoice.order}</b><small>{invoice.date}</small></span></span>
            <span className="arcDoc"><b>{voucher(invoice)}</b><small className={invoice.status === 'needs_review' || invoice.creditDue ? 'warn' : ''}>{reason ??  `${unitsOf(invoice)} ${unitsOf(invoice) === 1 ? 'producto' : 'productos'}${invoice.shipping ? ' + envío' : ''}`}</small></span>
            <span className={`arcTotal${invoice.kind === 'nc' ? ' neg' : ''}`}>{invoice.kind === 'nc' ? '−\u00a0' : ''}{money(total)}</span>
            <span className="arcState"><i className={`pnState ${tone}`}>{label}</i>{invoice.status === 'authorized' && !invoice.creditDue && invoice.mail && invoice.mail !== 'pdf' && <small><Mail aria-hidden="true"/>{invoice.mail === 'uploaded' ? 'En la venta' : 'Mail enviado'}</small>}</span>
            <ChevronDown aria-hidden="true"/>
          </button>
          {isOpen && <div className="arcDetail">
            {reason && <p className="arcWarn">{reason}</p>}
            <ul className="arcLines">
              {invoice.lines.map(([name, quantity, price]) => <li key={name}><span>{quantity} × {name}</span><b>{money(quantity * price)}</b></li>)}
              {invoice.shipping > 0 && <li><span>Envío</span><b>{money(invoice.shipping)}</b></li>}
              {invoice.discount > 0 && <li><span>Descuento</span><b>− {money(invoice.discount)}</b></li>}
              <li className="sum"><span>Total, igual a lo cobrado</span><b>{money(total)}</b></li>
              {letter === 'B' && <li className="soft"><span>IVA incluido (21 %)</span><b>{cents(ivaOf(total))}</b></li>}
            </ul>
            {invoice.status === 'authorized' && <p>CAE 76512{String(invoice.number).padStart(9, '0')} · {invoice.resent ? 'Listo, el mail salió.' : invoice.mail === 'sent' ? 'Mail enviado al comprador.' : invoice.mail === 'uploaded' ? 'Subida a la venta de Mercado Libre, que le avisa al comprador.' : 'Mercado Libre acepta un solo PDF por venta: esta no se sube.'}</p>}
            {invoice.status === 'draft' && <p>Se emite como Factura {letter} a consumidor final cuando la emitís.</p>}
            {invoice.status === 'issuing' && <p>Enviada a ARCA. En unos segundos aparece como emitida.</p>}
            <div className="arcActs">
              {invoice.status === 'draft' && <button type="button" className="main" onClick={() => approve([invoice.id])}><Check aria-hidden="true"/>Emitir esta</button>}
              {invoice.creditDue && <><button type="button" className="main" onClick={() => creditNote(invoice)}><Undo2 aria-hidden="true"/>Hacer nota de crédito</button><button type="button" onClick={() => patch(invoice, { creditDue: false })}>Dejarla así</button></>}
              {(invoice.status === 'draft' || invoice.status === 'needs_review') && <><button type="button" onClick={() => patch(invoice, { status: 'external', detail: 'La tienda la facturó por otro medio.' })}><FileText aria-hidden="true"/>Ya la facturé</button><button type="button" onClick={() => patch(invoice, { status: 'skipped', detail: 'Elegiste no facturarla.' })}><Ban aria-hidden="true"/>No facturar</button></>}
              {invoice.status === 'skipped' && <button type="button" onClick={() => patch(invoice, { status: START.find(item => item.id === invoice.id)!.status, detail: START.find(item => item.id === invoice.id)!.detail })}><RotateCcw aria-hidden="true"/>Volver a facturarla</button>}
              {invoice.status === 'authorized' && invoice.channel === 'tiendanube' && !invoice.resent && <button type="button" onClick={() => patch(invoice, { resent: true })}><Mail aria-hidden="true"/>Reenviar mail</button>}
              {invoice.status === 'authorized' && invoice.kind === 'factura' && !invoice.credited && !invoice.creditDue && <button type="button" onClick={() => creditNote(invoice)}><Undo2 aria-hidden="true"/>Nota de crédito</button>}
            </div>
          </div>}
        </div>;
      })}
    </div>}

    <div className="arcMode">
      <span>Cómo salen las facturas</span>
      <div className="pnSeg" role="group" aria-label="Modo">
        <button type="button" className={!auto ? 'on' : ''} aria-pressed={!auto} onClick={() => setAuto(false)}>Las apruebo yo</button>
        <button type="button" className={auto ? 'on' : ''} aria-pressed={auto} disabled={approved < AUTO_AFTER} onClick={() => setAuto(true)}>Automático al cobrar</button>
      </div>
      <small>{approved < AUTO_AFTER ? `El automático se habilita después de ${AUTO_AFTER} facturas emitidas (${approved} de ${AUTO_AFTER}).` : auto ? 'Cada venta cobrada nueva se emite sola. Lo que no cierra sigue quedando para revisar.' : 'Ya podés pasar al automático cuando quieras.'}</small>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: no se emite nada. Tocá una fila para ver el detalle, emitilas o cambiá cómo estás inscripto.</small>
  </div>;
}
