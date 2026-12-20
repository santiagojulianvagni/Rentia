'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Check, ChevronDown, CircleAlert, Download, FileText, Loader2, Mail, MailX, Receipt, RotateCcw, Search, ShieldCheck, Undo2, X } from 'lucide-react';
import { confirmDialog } from './rp-confirm';
import RpDate from './rp-date';
import RpSelect from './rp-select';
import './invoicing.css';
import '../../app/panel/area-cuenta.css';

// Facturación electrónica: la tienda le da permiso a Rentia en ARCA y Rentia factura sus ventas
// cobradas (Factura B o C). Arriba, la configuración en 4 pasos; abajo, las facturas.

type Channel = 'tiendanube' | 'shopify' | 'mercadolibre';
type SettingsStatus = 'pending' | 'verified' | 'delegation_missing' | 'point_of_sale_missing' | 'point_of_sale_shared' | 'taxpayer_problem';
type Settings = {
  cuit: string; businessName: string; ivaCondition: 'monotributo' | 'responsable_inscripto' | 'exento'; address: string | null; pointOfSale: number;
  grossIncomeId: string | null; activityStart: string | null; status: SettingsStatus; statusDetail: string | null; verifiedAt: string | null;
  mode: 'manual' | 'auto'; channels: Channel[]; defaultIvaRate: number; startDate: string;
};
type InvoiceStatus = 'draft' | 'pending' | 'issuing' | 'authorized' | 'rejected' | 'needs_review' | 'external';
type Line = { description: string; quantity: number; total: number; listTotal?: number };
type Invoice = {
  id: number; provider: Channel; orderNumber: string | null; kind: 'factura' | 'nota_credito'; letter: 'B' | 'C'; pointOfSale: number; number: number | null;
  saleDate: string; invoiceDate: string | null; totalCents: number; ivaCents: number; lines: Line[]; status: InvoiceStatus; statusDetail: string | null;
  cae: string | null; emailStatus: 'sent' | 'uploaded' | 'no_email' | 'not_applicable' | 'failed' | null; hasCreditNote: boolean;
};
export type InvoicingView = {
  ready: boolean;                         // Rentia ya tiene su certificado de ARCA
  environment: 'homologacion' | 'produccion';
  rentiaCuit: string; rentiaName: string;
  connected: Channel[];
  suggestedCuit?: string | null;          // el CUIT que la tienda cargó al registrarse
  settings: Settings | null;
  active: boolean;                        // la tienda ya activó la facturación
  autoAfter: number; authorizedCount: number;
  summary: { monthCents: number; monthCount: number; drafts: number; review: number };
  invoices: Invoice[];
};
type Preview = { count: number; totalCents: number; byChannel: Record<string, number> };

const CHANNELS: Record<Channel, { label: string; logo: string }> = {
  tiendanube: { label: 'Tiendanube', logo: '/brands/tiendanube-icon.png' },
  shopify: { label: 'Shopify', logo: '/brands/shopify.svg' },
  mercadolibre: { label: 'Mercado Libre', logo: '/brands/mercado-libre-icon.png' },
};
const CONDITION: Record<Settings['ivaCondition'], string> = { monotributo: 'Monotributista', responsable_inscripto: 'Responsable inscripto', exento: 'Exento en IVA' };
const money = (cents: number) => `$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(cents / 100))}`;
const cuitLabel = (value: string) => value.length === 11 ? `${value.slice(0, 2)}-${value.slice(2, 10)}-${value.slice(10)}` : value;

// CUIT de Rentia para dar el permiso en ARCA, grande y con botón para copiarlo (sin guiones, como lo pide ARCA).
function RentiaCuit({ cuit, name }: { cuit: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard?.writeText(cuit).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); }).catch(() => undefined); };
  return <div className="p-cd-cuitBox">
    <div><span className="p-mono">{cuitLabel(cuit)}</span><small>{name}</small></div>
    <button type="button" className="p-btn p-small" onClick={copy}>{copied ? 'Copiado ✓' : 'Copiar CUIT'}</button>
  </div>;
}
const shortDay = (value: string) => { const iso = value.length === 8 ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : value.slice(0, 10); return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`; };
const voucher = (invoice: Invoice) => `${invoice.kind === 'factura' ? 'Factura' : 'Nota de crédito'} ${invoice.letter}${invoice.number ? ` ${String(invoice.pointOfSale).padStart(5, '0')}-${String(invoice.number).padStart(8, '0')}` : ''}`;
const productsLabel = (invoice: Invoice) => { const units = invoice.lines.filter(line => line.description !== 'Envío').reduce((acc, line) => acc + line.quantity, 0); return `${units} ${units === 1 ? 'producto' : 'productos'}${invoice.lines.some(line => line.description === 'Envío') ? ' + envío' : ''}`; };
const todayIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

const STATUS: Record<InvoiceStatus, { label: string; tone: string }> = {
  draft: { label: 'Para aprobar', tone: 'info' }, pending: { label: 'Emitiendo', tone: 'wait' }, issuing: { label: 'Emitiendo', tone: 'wait' },
  authorized: { label: 'Emitida', tone: 'ok' }, rejected: { label: 'Rechazada', tone: 'bad' }, needs_review: { label: 'Revisar', tone: 'bad' }, external: { label: 'Afuera', tone: 'off' },
};
type Filter = 'approve' | 'issued' | 'review' | 'all';
const FILTERS: Record<Filter, { label: string; match: (invoice: Invoice) => boolean }> = {
  approve: { label: 'Para aprobar', match: invoice => invoice.status === 'draft' },
  issued: { label: 'Emitidas', match: invoice => ['authorized', 'pending', 'issuing'].includes(invoice.status) },
  review: { label: 'Para revisar', match: invoice => invoice.status === 'needs_review' || invoice.status === 'rejected' },
  all: { label: 'Todas', match: () => true },
};

async function post(path: string, body: unknown) {
  const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  return { ok: response.ok, data };
}

export default function Invoicing({ canManage }: { canManage: boolean }) {
  const [view, setView] = useState<InvoicingView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('approve');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<number | null>(null);
  const [guide, setGuide] = useState<'delegation' | 'point' | null>(null);
  // Borrador de la configuración.
  const [cuit, setCuit] = useState('');
  const [point, setPoint] = useState('');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [startDate, setStartDate] = useState(todayIso());
  const [ivaRate, setIvaRate] = useState('21');
  const [grossIncome, setGrossIncome] = useState('');
  const [activityStart, setActivityStart] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);

  const load = useCallback(async () => {
    const response = await fetch('/api/invoicing', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json() as InvoicingView;
    setView(data);
    const settings = data.settings;
    if (settings) {
      setCuit(cuitLabel(settings.cuit)); setPoint(String(settings.pointOfSale)); setChannels(settings.channels.length ? settings.channels : data.connected);
      setStartDate(settings.startDate.slice(0, 10)); setIvaRate(String(settings.defaultIvaRate)); setGrossIncome(settings.grossIncomeId ?? ''); setActivityStart(settings.activityStart ?? '');
    } else { setChannels(data.connected); if (data.suggestedCuit) setCuit(current => current || cuitLabel(data.suggestedCuit!)); }
    setSetupOpen(!data.active);
    if (data.active && !data.invoices.some(FILTERS.approve.match)) setFilter(data.invoices.some(FILTERS.review.match) ? 'review' : 'issued');
  }, []);
  useEffect(() => { queueMicrotask(() => { load().catch(() => setFailed(true)); }); }, [load]);

  const settings = view?.settings ?? null;
  const verified = settings?.status === 'verified';
  const visible = useMemo(() => (view?.invoices ?? []).filter(FILTERS[filter].match), [view, filter]);
  const counts = useMemo(() => Object.fromEntries((Object.keys(FILTERS) as Filter[]).map(key => [key, (view?.invoices ?? []).filter(FILTERS[key].match).length])) as Record<Filter, number>, [view]);

  async function run(key: string, work: () => Promise<string | void>) {
    setBusy(key); setMessage('');
    try { const text = await work(); if (text) setMessage(text); await load(); }
    catch { setMessage('No pudimos conectarnos. Probá de nuevo en un rato.'); }
    finally { setBusy(null); }
  }
  const saveSettings = (extra: Record<string, unknown> = {}) => post('/api/invoicing/settings', {
    cuit, pointOfSale: Number(point) || 0, channels, startDate, defaultIvaRate: Number(ivaRate), mode: settings?.mode ?? 'manual',
    grossIncomeId: grossIncome.trim() || null, activityStart: activityStart || null, ...extra,
  });
  const lookup = () => run('cuit', async () => {
    const { ok, data } = await saveSettings();
    if (!ok) return (data.problems as string[] | undefined)?.join(' ') || 'No pudimos guardar el CUIT.';
  });
  const verify = () => run('verify', async () => {
    const { data } = await post('/api/invoicing/verify', {});
    return (data.settings as Settings | undefined)?.status === 'verified' ? 'Listo: ARCA confirmó el permiso y el punto de venta.' : undefined;
  });
  async function loadPreview() {
    const { ok, data } = await post('/api/invoicing/preview', { channels, startDate });
    if (ok) setPreview(data as unknown as Preview);
  }
  const activate = () => run('activate', async () => {
    const { ok, data } = await saveSettings({ activate: true });
    if (!ok) return (data.problems as string[] | undefined)?.join(' ') || 'No pudimos activar la facturación.';
    setSetupOpen(false); setFilter('approve');
    return 'Facturación activada. Revisá las primeras facturas y aprobalas para emitirlas.';
  });
  const approve = (ids: number[]) => run('approve', async () => {
    const { data } = await post('/api/invoicing/approve', { ids });
    setSelected(new Set());
    return `Enviamos ${Number(data.approved ?? ids.length)} a ARCA. En unos segundos aparecen como emitidas.`;
  });
  async function action(invoice: Invoice, kind: 'credit-note' | 'discard' | 'external' | 'resend') {
    const texts = {
      'credit-note': { title: `¿Anular la ${voucher(invoice)}?`, body: 'Se emite una nota de crédito por el total y se le manda al comprador. No se puede deshacer.', confirm: 'Hacer nota de crédito' },
      discard: { title: '¿Descartar este comprobante?', body: 'Nunca llegó a ARCA. Se vuelve a armar con los datos actuales en la próxima pasada.', confirm: 'Descartar' },
      external: { title: '¿La facturaste por otro medio?', body: 'Rentia no la va a facturar. Usalo, por ejemplo, si le hiciste una Factura A por tu cuenta.', confirm: 'Sí, ya está facturada' },
      resend: { title: '¿Reenviar el mail al comprador?', body: 'Le volvemos a mandar el PDF de este comprobante.', confirm: 'Reenviar' },
    }[kind];
    if (!await confirmDialog({ title: texts.title, message: texts.body, confirmLabel: texts.confirm, danger: kind === 'credit-note' })) return;
    await run(`${kind}-${invoice.id}`, async () => { await post(`/api/invoicing/${kind}`, { id: invoice.id }); });
  }

  if (failed) return <div className="p-card p-fxEmpty">No pudimos cargar la facturación. Recargá la página.</div>;
  if (!view) return <div className="p-card p-fxEmpty"><Loader2 className="p-i p-fxSpin" aria-hidden="true" /> Cargando…</div>;

  const step = !settings ? 1 : settings.status === 'taxpayer_problem' ? 1 : settings.status === 'delegation_missing' || settings.status === 'pending' ? 2 : settings.status === 'point_of_sale_missing' || settings.status === 'point_of_sale_shared' ? 3 : 4;
  const stepState = (number: number) => step > number || (number === 4 && view.active) ? 'done' : step === number ? 'now' : 'next';
  const letter = settings?.ivaCondition === 'responsable_inscripto' ? 'B' : 'C';
  const allSelectable = visible.filter(invoice => invoice.status === 'draft').map(invoice => invoice.id);

  return <div className="p-fx">
    <div className="p-head">
      <div><div className="p-eyebrow">VENTAS · ARCA</div><h1>Facturación electrónica</h1><p>Rentia factura tus ventas cobradas en ARCA, a tu nombre, y le manda el PDF a cada comprador.</p></div>
      {view.active && settings && <button type="button" className="p-btn" onClick={() => setSetupOpen(open => !open)}>{setupOpen ? 'Cerrar configuración' : 'Configuración'}</button>}
    </div>

    {view.environment === 'homologacion' && <div className="p-fxTest"><CircleAlert className="p-i" aria-hidden="true" /> Modo prueba: las facturas salen del servidor de pruebas de ARCA y no tienen validez fiscal.</div>}
    {!view.ready && <div className="p-fxTest"><CircleAlert className="p-i" aria-hidden="true" /> La facturación se está terminando de habilitar. Podés dejar todo configurado.</div>}
    {message && <div className="p-note p-fxMessage" role="status">{message}</div>}

    {view.active && settings && !setupOpen && <div className="p-card p-fxSummary">
      <span className="p-fxBadge"><BadgeCheck aria-hidden="true" /></span>
      <div><b>{settings.businessName}</b><small>{CONDITION[settings.ivaCondition]} · Factura {letter} · punto de venta {settings.pointOfSale} · {settings.channels.map(channel => CHANNELS[channel].label).join(', ')}</small></div>
      <span className={`p-fxPill p-${settings.mode === 'auto' ? 'ok' : 'info'}`}>{settings.mode === 'auto' ? 'Automático' : 'Apruebo yo'}</span>
    </div>}

    {(setupOpen || !view.active) && <div className="p-card p-fxSetup">
      <div className="p-fxSetupHead"><h3>Configurar en 4 pasos</h3><span className="p-sub">Lo hacés una sola vez. Nunca te pedimos tu clave fiscal.</span></div>

      <section className={`p-fxStep p-${stepState(1)}`}>
        <span className="p-fxNum">{stepState(1) === 'done' ? <Check aria-hidden="true" /> : 1}</span>
        <div className="p-fxBody">
          <h4>Tu CUIT</h4>
          <p className="p-sub">Con tu CUIT traemos de ARCA tu razón social, tu domicilio y cómo estás inscripto. No hace falta escribir nada más.</p>
          <div className="p-fxRow">
            <input className="p-fxInput" value={cuit} onChange={event => setCuit(event.target.value)} placeholder="30-12345678-9" inputMode="numeric" aria-label="CUIT" disabled={!canManage} />
            <button type="button" className="p-btn p-small" disabled={!canManage || busy === 'cuit' || cuit.replace(/\D/g, '').length !== 11} onClick={lookup}>{busy === 'cuit' ? <Loader2 className="p-i p-fxSpin" aria-hidden="true" /> : <Search className="p-i" aria-hidden="true" />}Buscar en ARCA</button>
          </div>
          {settings && settings.status !== 'taxpayer_problem' && <div className="p-fxTaxpayer">
            <div><b>{settings.businessName}</b><span className="p-mono">{cuitLabel(settings.cuit)}</span></div>
            <small>{CONDITION[settings.ivaCondition]} · vas a emitir <b>Factura {letter}</b>{settings.address ? ` · ${settings.address}` : ''}</small>
            <small className="p-fxFrom"><ShieldCheck aria-hidden="true" /> Datos leídos de ARCA. Se vuelven a revisar cada mes.</small>
          </div>}
          {settings?.status === 'taxpayer_problem' && <p className="p-fxError">{settings.statusDetail}</p>}
        </div>
      </section>

      <section className={`p-fxStep p-${stepState(2)}`}>
        <span className="p-fxNum">{stepState(2) === 'done' ? <Check aria-hidden="true" /> : 2}</span>
        <div className="p-fxBody">
          <h4>Permiso a Rentia en ARCA</h4>
          <p className="p-sub">Le das permiso a Rentia para facturar en tu nombre. Es un trámite de 2 minutos con tu clave fiscal y lo podés sacar cuando quieras.</p>
          {settings?.status === 'delegation_missing' && <p className="p-fxError">{settings.statusDetail}</p>}
          <button type="button" className="p-fxGuideBtn" aria-expanded={guide === 'delegation'} onClick={() => setGuide(guide === 'delegation' ? null : 'delegation')}>Cómo hacerlo <ChevronDown aria-hidden="true" /></button>
          {guide === 'delegation' && <ol className="p-fxGuide">
            <li>Entrá a <b>arca.gob.ar</b> con tu clave fiscal.</li>
            <li>Abrí <b>Administrador de relaciones de clave fiscal</b> y tocá <b>Nueva relación</b> (no "Adherir servicio").</li>
            <li>En Servicio tocá <b>Buscar</b> y elegí <b>ARCA → WebServices → Facturación electrónica</b>.</li>
            <li>En Representante tocá <b>Buscar</b> y pegá este CUIT:
              <RentiaCuit cuit={view.rentiaCuit} name={view.rentiaName} />
              <span className="p-cd-why">{view.rentiaName} es la empresa detrás de Rentia: por eso en ARCA vas a ver ese nombre.</span>
            </li>
            <li>Tocá <b>Confirmar</b>. Si aparece "no cuenta con computadores fiscales", es normal.</li>
          </ol>}
          {step >= 2 && <button type="button" className="p-btn p-small" disabled={!canManage || busy === 'verify'} onClick={verify}>{busy === 'verify' ? <Loader2 className="p-i p-fxSpin" aria-hidden="true" /> : <RotateCcw className="p-i" aria-hidden="true" />}Ya lo hice, verificar</button>}
        </div>
      </section>

      <section className={`p-fxStep p-${stepState(3)}`}>
        <span className="p-fxNum">{stepState(3) === 'done' ? <Check aria-hidden="true" /> : 3}</span>
        <div className="p-fxBody">
          <h4>Punto de venta solo para Rentia</h4>
          <p className="p-sub">Un número de punto de venta nuevo, para que tus facturas de Rentia no se mezclen con las de otro sistema.</p>
          {(settings?.status === 'point_of_sale_missing' || settings?.status === 'point_of_sale_shared') && <p className="p-fxError">{settings.statusDetail}</p>}
          <button type="button" className="p-fxGuideBtn" aria-expanded={guide === 'point'} onClick={() => setGuide(guide === 'point' ? null : 'point')}>Cómo crearlo <ChevronDown aria-hidden="true" /></button>
          {guide === 'point' && <ol className="p-fxGuide">
            <li>En ARCA abrí <b>Administración de puntos de venta y domicilios</b>.</li>
            <li>Tocá <b>Agregar</b> y elegí un número que no uses, por ejemplo el siguiente al último.</li>
            <li>En Sistema elegí <b>{settings?.ivaCondition === 'responsable_inscripto' ? 'RECE para aplicativo y web services' : 'Factura electrónica - Monotributo - Web services'}</b>.</li>
            <li>Confirmá. ARCA puede tardar algunos días hábiles en habilitarlo.</li>
          </ol>}
          <div className="p-fxRow">
            <input className="p-fxInput p-fxShort" value={point} onChange={event => setPoint(event.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="5" inputMode="numeric" aria-label="Punto de venta" disabled={!canManage} />
            <button type="button" className="p-btn p-small" disabled={!canManage || !point || busy === 'point'} onClick={() => run('point', async () => { await saveSettings(); const { data } = await post('/api/invoicing/verify', {}); return (data.settings as Settings | undefined)?.status === 'verified' ? 'Listo: el punto de venta está activo.' : undefined; })}>{busy === 'point' ? <Loader2 className="p-i p-fxSpin" aria-hidden="true" /> : <RotateCcw className="p-i" aria-hidden="true" />}Guardar y verificar</button>
          </div>
        </div>
      </section>

      <section className={`p-fxStep p-${stepState(4)}`}>
        <span className="p-fxNum">{stepState(4) === 'done' ? <Check aria-hidden="true" /> : 4}</span>
        <div className="p-fxBody">
          <h4>Qué facturar</h4>
          <p className="p-sub">Elegí los canales. Si ya facturás un canal con otro sistema (por ejemplo, el facturador de Mercado Libre), dejalo afuera.</p>
          <div className="p-fxChannels">{view.connected.map(channel => {
            const on = channels.includes(channel);
            return <button type="button" key={channel} className={`p-fxChannel ${on ? 'p-on' : ''}`} aria-pressed={on} disabled={!canManage} onClick={() => { setPreview(null); setChannels(on ? channels.filter(item => item !== channel) : [...channels, channel]); }}>
              <img src={CHANNELS[channel].logo} alt="" />{CHANNELS[channel].label}{on && <Check aria-hidden="true" />}
            </button>;
          })}</div>
          <div className="p-fxGrid">
            <label>Facturar ventas cobradas desde<RpDate value={startDate} onChange={event => { setPreview(null); setStartDate(event.target.value); }} aria-label="Desde" disabled={!canManage} /></label>
            {letter === 'B' && <label>IVA de tus productos<RpSelect value={ivaRate} onChange={event => setIvaRate(event.target.value)} aria-label="IVA" disabled={!canManage}><option value="21">21 %</option><option value="10.5">10,5 %</option><option value="27">27 %</option><option value="0">Exento (0 %)</option></RpSelect></label>}
            <label>Ingresos Brutos<input className="p-fxInput" value={grossIncome} onChange={event => setGrossIncome(event.target.value)} placeholder="Tu número o CM" disabled={!canManage} /></label>
            <label>Inicio de actividades<RpDate value={activityStart} onChange={event => setActivityStart(event.target.value)} aria-label="Inicio de actividades" disabled={!canManage} /></label>
          </div>
          {step >= 4 && <div className="p-fxPreview">
            {preview ? <p><b>Se van a armar {preview.count} {preview.count === 1 ? 'factura' : 'facturas'}</b> por {money(preview.totalCents)}. Las primeras {view.autoAfter} las aprobás vos antes de que salgan.</p>
              : <button type="button" className="p-btn p-small" disabled={!channels.length} onClick={() => { loadPreview().catch(() => undefined); }}>Ver qué se va a facturar</button>}
            {preview && <button type="button" className="p-btn p-primary" disabled={!canManage || busy === 'activate' || !channels.length} onClick={activate}>{busy === 'activate' ? <Loader2 className="p-i p-fxSpin" aria-hidden="true" /> : <Receipt className="p-i" aria-hidden="true" />}{view.active ? 'Guardar cambios' : 'Activar facturación'}</button>}
          </div>}
          {view.active && settings && <div className="p-fxMode">
            <span className="p-sub">Cómo salen las facturas</span>
            <div className="p-tabs" role="group" aria-label="Modo">
              <button type="button" className={settings.mode === 'manual' ? 'p-on' : undefined} onClick={() => run('mode', async () => { await saveSettings({ mode: 'manual' }); })}>Las apruebo yo</button>
              <button type="button" className={settings.mode === 'auto' ? 'p-on' : undefined} disabled={view.authorizedCount < view.autoAfter} onClick={() => run('mode', async () => { await saveSettings({ mode: 'auto' }); })}>Automático al cobrar</button>
            </div>
            {view.authorizedCount < view.autoAfter && <small className="p-sub">El automático se habilita después de {view.autoAfter} facturas aprobadas ({view.authorizedCount} de {view.autoAfter}).</small>}
          </div>}
        </div>
      </section>
    </div>}

    {view.active && <>
      <div className="p-fxKpis">
        <div className="p-card p-kpi"><span className="p-sub">Facturado este mes</span><b className="p-mono">{money(view.summary.monthCents)}</b><small className="p-sub">{view.summary.monthCount} comprobantes</small></div>
        <div className="p-card p-kpi"><span className="p-sub">Para aprobar</span><b className="p-mono">{view.summary.drafts}</b><small className="p-sub">esperan tu OK</small></div>
        <div className="p-card p-kpi"><span className="p-sub">Para revisar</span><b className={`p-mono ${view.summary.review ? 'p-fxRed' : ''}`}>{view.summary.review}</b><small className="p-sub">no salen solas</small></div>
      </div>

      <div className="p-card p-fxList">
        <div className="p-fxListHead">
          <div className="p-tabs" role="tablist" aria-label="Facturas">{(Object.keys(FILTERS) as Filter[]).map(key => <button type="button" role="tab" key={key} aria-selected={filter === key} className={filter === key ? 'p-on' : undefined} onClick={() => { setFilter(key); setSelected(new Set()); }}>{FILTERS[key].label}{key !== 'all' && counts[key] ? ` · ${counts[key]}` : ''}</button>)}</div>
          {filter === 'approve' && allSelectable.length > 0 && canManage && <button type="button" className="p-btn p-primary p-small" disabled={busy === 'approve'} onClick={() => approve(selected.size ? [...selected] : allSelectable)}>{busy === 'approve' ? <Loader2 className="p-i p-fxSpin" aria-hidden="true" /> : <Check className="p-i" aria-hidden="true" />}Aprobar {selected.size || allSelectable.length} y emitir</button>}
        </div>
        {!visible.length ? <p className="p-fxEmptyList">{filter === 'approve' ? 'No hay facturas esperando tu aprobación.' : filter === 'review' ? 'Nada para revisar. Todo en orden.' : 'Todavía no hay facturas acá.'}</p> : <div className="p-fxTable" role="table">
          <div className="p-fxTr p-fxTh" role="row"><span />
            <span>Venta</span><span>Comprobante</span><span className="p-fxNumCol">Total</span><span>Estado</span><span />
          </div>
          {visible.map(invoice => {
            const open = expanded === invoice.id, status = STATUS[invoice.status];
            return <div key={invoice.id} className={`p-fxItem ${open ? 'p-open' : ''}`}>
              <div className="p-fxTr" role="row">
                <span>{invoice.status === 'draft' && canManage ? <input type="checkbox" aria-label="Elegir" checked={selected.has(invoice.id)} onChange={event => { const next = new Set(selected); if (event.target.checked) next.add(invoice.id); else next.delete(invoice.id); setSelected(next); }} /> : null}</span>
                <span className="p-fxSale"><img src={CHANNELS[invoice.provider].logo} alt={CHANNELS[invoice.provider].label} /><span><b>#{invoice.orderNumber ?? '—'}</b><small>{shortDay(invoice.saleDate)}</small></span></span>
                <span className="p-fxVoucher"><b>{voucher(invoice)}</b><small>{invoice.statusDetail && invoice.status !== 'authorized' ? invoice.statusDetail : productsLabel(invoice)}</small></span>
                <span className={`p-fxNumCol p-mono ${invoice.kind === 'nota_credito' ? 'p-fxRed' : ''}`}>{invoice.kind === 'nota_credito' ? '− ' : ''}{money(invoice.totalCents)}</span>
                <span className="p-fxState"><span className={`p-fxPill p-${status.tone}`}>{status.label}</span>
                  {invoice.status === 'authorized' && (invoice.emailStatus === 'sent' || invoice.emailStatus === 'uploaded' ? <Mail className="p-fxMail p-ok" aria-label={invoice.emailStatus === 'uploaded' ? 'Subida a Mercado Libre' : 'Mail enviado'} /> : invoice.emailStatus === 'failed' ? <MailX className="p-fxMail p-bad" aria-label="El mail no salió" /> : null)}</span>
                <button type="button" className="p-iconBtn p-fxMore" aria-label={open ? 'Cerrar detalle' : 'Ver detalle'} aria-expanded={open} onClick={() => setExpanded(open ? null : invoice.id)}><ChevronDown aria-hidden="true" /></button>
              </div>
              {open && <div className="p-fxDetail">
                <div className="p-fxLines">{invoice.lines.map((line, index) => <div key={index}><span>{line.quantity} × {line.description}</span><span className="p-mono">{money(Math.round((line.listTotal ?? line.total) * 100))}</span></div>)}
                  {invoice.lines.some(line => (line.listTotal ?? line.total) > line.total) && <div><span>Descuento</span><span className="p-mono">− {money(invoice.lines.reduce((acc, line) => acc + Math.round(((line.listTotal ?? line.total) - line.total) * 100), 0))}</span></div>}
                  {invoice.letter === 'B' && <div className="p-sub"><span>IVA contenido</span><span className="p-mono">{money(invoice.ivaCents)}</span></div>}
                </div>
                {invoice.cae && <p className="p-sub">CAE {invoice.cae} · emitida el {invoice.invoiceDate ? shortDay(invoice.invoiceDate) : '—'}{invoice.emailStatus === 'sent' ? ' · mail enviado al comprador' : invoice.emailStatus === 'no_email' ? ' · el comprador no dejó mail' : invoice.emailStatus === 'uploaded' ? ' · subida a la venta de Mercado Libre (le avisa al comprador)' : invoice.emailStatus === 'not_applicable' ? ' · Mercado Libre acepta un solo PDF por venta' : ''}</p>}
                <div className="p-fxActions">
                  {invoice.status === 'authorized' && <a className="p-btn p-small" href={`/api/invoicing/pdf?id=${invoice.id}`} target="_blank" rel="noreferrer"><Download className="p-i" aria-hidden="true" />Descargar PDF</a>}
                  {invoice.status === 'authorized' && invoice.provider !== 'mercadolibre' && canManage && <button type="button" className="p-btn p-small" onClick={() => action(invoice, 'resend')}><Mail className="p-i" aria-hidden="true" />Reenviar mail</button>}
                  {invoice.status === 'authorized' && invoice.kind === 'factura' && !invoice.hasCreditNote && canManage && <button type="button" className="p-btn p-small" onClick={() => action(invoice, 'credit-note')}><Undo2 className="p-i" aria-hidden="true" />Nota de crédito</button>}
                  {['draft', 'needs_review', 'rejected'].includes(invoice.status) && canManage && <>
                    {invoice.status !== 'draft' && <button type="button" className="p-btn p-small" onClick={() => action(invoice, 'external')}><FileText className="p-i" aria-hidden="true" />Ya la facturé aparte</button>}
                    <button type="button" className="p-btn p-small p-ghost" onClick={() => action(invoice, 'discard')}><X className="p-i" aria-hidden="true" />Descartar y rearmar</button>
                  </>}
                  {invoice.status === 'rejected' && canManage && <button type="button" className="p-btn p-small" onClick={() => approve([invoice.id])}><RotateCcw className="p-i" aria-hidden="true" />Reintentar</button>}
                </div>
              </div>}
            </div>;
          })}
        </div>}
      </div>
    </>}
  </div>;
}
