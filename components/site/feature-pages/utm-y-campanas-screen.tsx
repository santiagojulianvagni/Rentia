'use client';

// Pantalla que se puede tocar de la página "UTMs y campañas". Datos ilustrativos. Copia «Por dónde llegaron»
// (components/panel/sale-origin.tsx) y «Revisar links» (components/panel/utm-tools.tsx); la revisión, la marca
// de Meta y los links usan las mismas reglas que el panel (lib/utm).
import './utm-y-campanas.css';
import { Fragment, useMemo, useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { DEFAULT_META_TAGS, DEFAULT_NAMING_RULE, REQUIRED_UTMS, auditAd, auditSummary, buildTrackedUrl, metaUrlTags, type AdIssue, type AuditAd, type MetaTagOptions } from '../../../lib/utm';

type DemoAd = AuditAd & { campaignId: string };
const TAGS = metaUrlTags(DEFAULT_META_TAGS);
const SHOP = 'https://tutienda.com.ar';
const ADS: DemoAd[] = [
  { id: '1', name: 'Video unboxing sérum', campaignName: 'Ventas_Sérum vitamina C_Mujeres 25-45_Video', campaignId: '120214587630410', adsetName: 'Mujeres 25-45 skincare', urlTags: TAGS, link: `${SHOP}/productos/serum-vitamina-c` },
  { id: '2', name: 'Reel antes y después', campaignName: 'Ventas_Sérum vitamina C_Mujeres 25-45_Video', campaignId: '120214587630410', adsetName: 'Mujeres 25-45 skincare', urlTags: TAGS, link: `${SHOP}/productos/serum-vitamina-c` },
  { id: '3', name: 'Carrusel kit noche', campaignName: 'Ventas_Kit hidratación_Retargeting_Carrusel', campaignId: '120214587630588', adsetName: 'Visitas últimos 30 días', urlTags: TAGS, link: `${SHOP}/kits/kit-hidratacion` },
  { id: '4', name: 'Carrusel kit día', campaignName: 'Ventas_Kit hidratación_Retargeting_Carrusel', campaignId: '120214587630588', adsetName: 'Visitas últimos 30 días', urlTags: '', link: `${SHOP}/kits/kit-hidratacion` },
  { id: '5', name: 'Imagen promo 2x1', campaignName: 'Hot Sale protector solar', campaignId: '120214587631102', adsetName: 'Abierto 18-55', urlTags: 'utm_source=facebook&utm_medium=paid_social&utm_campaign=cybermonday_protector', link: `${SHOP}/productos/protector-solar-fps-50` },
  { id: '6', name: 'Video protector en la playa', campaignName: 'Hot Sale protector solar', campaignId: '120214587631102', adsetName: 'Abierto 18-55', urlTags: TAGS, link: `${SHOP}/productos/protector-solar-fps-50` },
  { id: '7', name: 'Imagen textura crema', campaignName: 'Ventas_Crema niacinamida_Frío_Imagen', campaignId: '120214587631377', adsetName: 'Parecidas a compradoras 2 %', urlTags: 'utm_source=facebook&utm_campaign={{campaign.name}}', link: `${SHOP}/productos/crema-niacinamida` },
  { id: '8', name: 'Video rutina 3 pasos', campaignName: 'Ventas_Crema niacinamida_Frío_Imagen', campaignId: '120214587631377', adsetName: 'Parecidas a compradoras 2 %', urlTags: TAGS, link: `${SHOP}/productos/crema-niacinamida` },
  { id: '9', name: 'Video detrás de escena', campaignName: 'Alcance_Marca_Seguidores_Video', campaignId: '120214587631590', adsetName: 'Seguidores y similares', urlTags: TAGS, link: SHOP },
  { id: '10', name: 'Imagen kit a WhatsApp', campaignName: 'Mensajes_Kit hidratación_Frío_Imagen', campaignId: '120214587631804', adsetName: 'Mujeres 25-45 CABA y GBA', urlTags: '', link: '' },
];
const ISSUE_TEXT: Record<AdIssue, string> = { sin_utm: 'Sin marca', utm_incompleta: 'Marca incompleta', utm_fija: 'Marca vieja', sin_link: 'Sin link a la tienda', nombre_campana: 'Nombre fuera de la regla' };
const TONE: Record<AdIssue, string> = { sin_utm: 'r', utm_incompleta: 'a', utm_fija: 'a', nombre_campana: 'a', sin_link: 'p' };
const CHANNELS = [
  { label: 'Bio de Instagram', source: 'instagram', medium: 'bio' }, { label: 'Historia de Instagram', source: 'instagram', medium: 'story' },
  { label: 'WhatsApp', source: 'whatsapp', medium: 'mensaje' }, { label: 'Email', source: 'newsletter', medium: 'email' },
  { label: 'TikTok', source: 'tiktok', medium: 'bio' }, { label: 'Influencer', source: 'influencer', medium: 'colaboracion' },
];
// Por dónde llegó cada una de las 244 ventas del mes. Cada fila: ventas, lo que vendieron y lo que se gastó en anuncios.
// Lo que dejaron es el 40 % de lo vendido, el margen de esta tienda de ejemplo antes de publicidad.
const MARGIN = 0.4;
type Line = { name: string; sales: number; sold: number; spend: number | null; est?: string };
type Side = Line & { color: string; groups?: (Line & { ads?: Line[] })[] };
const SIDES: Side[] = [
  { name: 'Anuncios de Meta', color: '#3b8cff', sales: 128, sold: 3200000, spend: 1210000, groups: [
    { name: 'Ventas_Sérum vitamina C_Mujeres 25-45_Video', sales: 46, sold: 1150000, spend: 620000, ads: [
      { name: 'Video unboxing sérum', sales: 27, sold: 675000, spend: 340000 }, { name: 'Reel antes y después', sales: 19, sold: 475000, spend: 280000 },
    ] },
    { name: 'Ventas_Kit hidratación_Retargeting_Carrusel', sales: 44, sold: 1100000, spend: 180000, est: '36 con su marca y 8 estimadas' },
    { name: 'Ventas_Crema niacinamida_Frío_Imagen', sales: 38, sold: 950000, spend: 410000, est: '30 con su marca y 8 estimadas' },
  ] },
  { name: 'Anuncios de Google', color: '#ff9f43', sales: 52, sold: 1300000, spend: 435000, groups: [
    { name: 'Performance Max · Tienda', sales: 30, sold: 750000, spend: 340000 }, { name: 'Búsqueda · Marca', sales: 22, sold: 550000, spend: 95000 },
  ] },
  { name: 'Anuncios de TikTok', color: '#ff5c8a', sales: 14, sold: 350000, spend: 210000, groups: [{ name: 'Spark Ads · Rutina de noche', sales: 14, sold: 350000, spend: 210000 }] },
  { name: 'Redes y Google sin pagar', color: '#c77dff', sales: 18, sold: 450000, spend: null },
  { name: 'Email y WhatsApp', color: '#32d583', sales: 12, sold: 300000, spend: null },
  { name: 'Ya te habían comprado', color: '#e3ebf3', sales: 11, sold: 275000, spend: null },
  { name: 'No sabemos', color: '#5b6b7d', sales: 9, sold: 225000, spend: null },
];
// Las últimas ventas, una por una: por dónde llegó, el anuncio y la campaña, y lo que dejó.
const SALES: { id: string; side: string; from?: string; who: string; what: string; total: number; left: number }[] = [
  { id: '1842', side: 'Anuncios de Meta', from: 'Video unboxing sérum · Ventas_Sérum vitamina C_Mujeres 25-45_Video', who: 'Primera compra', what: 'Sérum vitamina C', total: 24800, left: 12120 },
  { id: '1841', side: 'Email y WhatsApp', from: 'navidad', who: 'Ya te había comprado', what: 'Crema niacinamida', total: 21500, left: 11470 },
  { id: '1840', side: 'Anuncios de Google', from: 'Búsqueda · Marca', who: 'Primera compra', what: 'Protector solar FPS 50', total: 14900, left: 2310 },
  { id: '1839', side: 'Ya te habían comprado', who: 'La primera vez llegó por: Anuncios de Meta', what: 'Agua micelar 400 ml', total: 9900, left: 310 },
  { id: '1838', side: 'No sabemos', who: 'Primera compra', what: 'Crema niacinamida', total: 21500, left: 11470 },
];
const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ruleText = DEFAULT_NAMING_RULE.segments.join(DEFAULT_NAMING_RULE.separator);

// Lo que Meta escribe en lugar de cada {{...}} cuando alguien toca el anuncio en Instagram.
const resolve = (value: string, ad: DemoAd) => value.replace('{{site_source_name}}', 'ig').replace('{{campaign.name}}', ad.campaignName).replace('{{adset.name}}', ad.adsetName).replace('{{ad.name}}', ad.name).replace('{{campaign.id}}', ad.campaignId);

function fixText(issue: AdIssue, ad: DemoAd, missing: string[], params: Record<string, string>) {
  if (issue === 'sin_utm') return 'No tiene la marca: no vamos a saber qué ventas trae. Pegala en Seguimiento → Parámetros de URL.';
  if (issue === 'utm_incompleta') return `Le falta ${missing.join(' y ')}. Reemplazá lo que tiene por la marca de Rentia.`;
  if (issue === 'utm_fija') return `Tiene escrito a mano el nombre de otra campaña ("${params.utm_campaign}"). Pasa al duplicar: con la marca de Rentia se completa sola.`;
  if (issue === 'sin_link') return 'El anuncio no lleva a tu tienda (abre WhatsApp), así que no hay link donde poner la marca. No sabemos qué ventas trae.';
  return `El nombre "${ad.campaignName}" no sigue tu regla: ${ruleText}.`;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* sin portapapeles */ } };
  return <button type="button" className="utCopy" onClick={() => void copy()} disabled={!text}>{copied ? <><Check aria-hidden="true"/>Copiado</> : <><Copy aria-hidden="true"/>{label}</>}</button>;
}

const Cells = ({ line }: { line: Line }) => { const left = line.sold * MARGIN, result = line.spend === null ? null : left - line.spend; return <><span>{line.sales}</span><span>{money(left)}</span><span>{line.spend === null ? '—' : money(line.spend)}</span><span className={result === null ? '' : result < 0 ? 'utNeg' : 'utPos'}>{result === null ? '—' : money(result)}</span></>; };

// «Por dónde llegaron»: si los anuncios dejaron plata, qué dejó cada lado y cada venta con su anuncio.
function Arrivals() {
  const [view, setView] = useState<'vende' | 'ventas'>('vende');
  const [open, setOpen] = useState('Anuncios de Meta');
  const [group, setGroup] = useState('Ventas_Sérum vitamina C_Mujeres 25-45_Video');
  const [search, setSearch] = useState('');
  const paid = SIDES.filter(side => side.spend !== null), total = SIDES.reduce((sum, side) => sum + side.sales, 0);
  const left = paid.reduce((sum, side) => sum + side.sold * MARGIN, 0), spend = paid.reduce((sum, side) => sum + (side.spend ?? 0), 0);
  const found = SALES.filter(sale => plain([`#${sale.id}`, sale.side, sale.from, sale.what].join(' ')).includes(plain(search.trim())));
  return <>
    <div className="utTools utTop"><div className="pnSeg" role="group" aria-label="Qué mirar">{([['vende', 'Qué te vende'], ['ventas', 'Cada venta']] as const).map(([key, label]) => <button type="button" key={key} className={view === key ? 'on' : ''} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div></div>
    {view === 'vende' ? <>
      <div className="utAnswer"><small>¿Los anuncios te dejaron plata?</small><b>Sí: pagados los anuncios, te quedaron {money(left - spend)}</b>
        <p>Te dejaron {money(left)} en {paid.reduce((sum, side) => sum + side.sales, 0)} ventas y gastaste {money(spend)}. Por cada $&nbsp;1 que pusiste volvieron $&nbsp;{(left / spend).toLocaleString('es-AR', { maximumFractionDigits: 2 })} de ganancia.</p></div>
      <p className="utHelp"><b>{total} ventas de tu tienda online.</b> De {SIDES[SIDES.length - 1].sales} no sabemos por dónde llegaron.</p>
      <div className="utBar" aria-hidden="true">{SIDES.map(side => <i key={side.name} style={{ flexGrow: side.sales, background: side.color }}/>)}</div>
      <div className="utSides">
        <div className="utSide head"><span>Por dónde llegaron</span><span>Ventas</span><span>Te dejaron</span><span>Gastaste en anuncios</span><span>Resultado</span></div>
        {SIDES.map(side => { const isOpen = open === side.name, name = <><i style={{ background: side.color }}/><b>{side.name}</b></>; return <Fragment key={side.name}>
          <div className="utSide">{side.groups ? <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : side.name)}><ChevronDown aria-hidden="true"/>{name}</button> : <span className="utSideName">{name}</span>}<Cells line={side}/></div>
          {isOpen && side.groups?.map(item => { const more = group === item.name; return <Fragment key={item.name}>
            <div className="utSide l1">{item.ads ? <button type="button" aria-expanded={more} onClick={() => setGroup(more ? '' : item.name)}><ChevronDown aria-hidden="true"/><span>{item.name}</span></button> : <span className="utSideName"><span>{item.name}{item.est && <small>Estimado: {item.est}</small>}</span></span>}<Cells line={item}/></div>
            {more && item.ads?.map(ad => <div className="utSide l2" key={ad.name}><span className="utSideName">{ad.name}</span><Cells line={ad}/></div>)}
          </Fragment>; })}
        </Fragment>; })}
      </div>
      <p className="utHelp">«Te dejaron» es la ganancia de esas ventas antes de pagar los anuncios. «Estimado»: esas ventas llegaron por un anuncio sin la marca, y las repartimos según lo que se anota la plataforma.</p>
    </> : <>
      <input className="utSearch" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por número, producto o campaña" aria-label="Buscar una venta de ejemplo"/>
      {found.length ? <ul className="utSales">{found.map(sale => <li key={sale.id}><small>#{sale.id}</small><div><b><i style={{ background: SIDES.find(side => side.name === sale.side)?.color }}/>{sale.side}</b>{sale.from && <span>{sale.from}</span>}<span>{sale.who} · {sale.what}</span></div><div><b>{money(sale.total)}</b><span className="utPos">Te dejó {money(sale.left)}</span></div></li>)}</ul> : <p className="utHelp">Ninguna venta coincide con lo que buscás.</p>}
    </>}
  </>;
}

export default function UtmDemo() {
  const [tab, setTab] = useState<'llegaron' | 'revision' | 'meta' | 'links'>('llegaron');
  const [filter, setFilter] = useState<'issues' | 'all'>('issues');
  const [useRule, setUseRule] = useState(true);
  const [open, setOpen] = useState('5');
  const [options, setOptions] = useState<MetaTagOptions>(DEFAULT_META_TAGS);
  const [link, setLink] = useState({ base: 'tutienda.com.ar/kits/kit-hidratacion', campaign: 'navidad', channel: 0 });

  const results = useMemo(() => ADS.map(ad => ({ ad, ...auditAd(ad, useRule ? DEFAULT_NAMING_RULE : null) })), [useRule]);
  const summary = auditSummary(results);
  const rows = results.filter(row => filter === 'all' || row.issues.length);
  const broken = summary.withoutUtm + summary.incomplete;
  const tags = metaUrlTags(options);
  const sample = ADS[0];
  const channel = CHANNELS[link.channel];
  const tracked = link.base.trim() ? buildTrackedUrl(link.base, { utm_source: channel.source, utm_medium: channel.medium, utm_campaign: link.campaign || 'general' }) : null;

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>{tab === 'llegaron' ? 'Por dónde llegaron' : 'Revisar links'}</b><span>{tab === 'llegaron' ? 'Noviembre 2026' : 'Meta Ads · anuncios activos'}</span>
      <div className="pnSeg utSeg" role="tablist" aria-label="Partes de la pantalla">{([['llegaron', 'Por dónde llegaron'], ['revision', 'Revisar links'], ['meta', 'Poner la marca'], ['links', 'Otros links']] as const).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}</div>
    </div>

    {tab === 'llegaron' && <Arrivals/>}

    {tab === 'revision' && <>
      <p className="pnHurt"><b>{broken} de tus {summary.total} anuncios activos no tienen la marca completa:</b> no sabemos qué ventas traen.{summary.fixed > 0 && <> Y {summary.fixed} tiene una marca vieja, con el nombre de otra campaña.</>}</p>
      <div className="utKpis">
        <div><small>Anuncios activos</small><b>{summary.total}</b></div>
        <div className="g"><small>Con la marca completa</small><b>{summary.withUtm}</b><em>{Math.round(summary.withUtm / summary.total * 100)} % de los activos</em></div>
        <div className="r"><small>Sin marca o incompleta</small><b>{broken}</b><em>No sabemos qué ventas traen</em></div>
        <div><small>Fuera de la regla</small><b>{useRule ? summary.badNames : '—'}</b><em>{useRule ? 'Anuncios en campañas con otro formato' : 'Sin regla de nombres'}</em></div>
      </div>
      <div className="utTools">
        <div className="pnSeg" role="group" aria-label="Qué anuncios mostrar">{([['issues', 'Con avisos'], ['all', 'Todos']] as const).map(([key, label]) => <button type="button" key={key} className={filter === key ? 'on' : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
        <label className="utCheck"><input type="checkbox" checked={useRule} onChange={event => setUseRule(event.target.checked)}/>Revisar nombres con mi regla</label>
      </div>
      <div className="pnTable" role="table" aria-label="Anuncios activos de ejemplo">
        <div className="pnRow pnHead utRow" role="row"><span>Anuncio</span><span>Campaña</span><span>Marca</span><span>Avisos</span></div>
        {rows.map(({ ad, issues, params, missing }) => <div key={ad.id}>
          <button type="button" className={`pnRow utRow${open === ad.id ? ' open' : ''}`} onClick={() => setOpen(open === ad.id ? '' : ad.id)} aria-expanded={open === ad.id}>
            <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>{ad.name}</b><small>{ad.adsetName}</small></span></span>
            <span className="utCut" title={ad.campaignName}>{ad.campaignName}</span>
            <span>{issues.includes('sin_link') ? '—' : `${REQUIRED_UTMS.length - missing.length} de ${REQUIRED_UTMS.length}`}</span>
            <span className="utChips">{issues.length ? issues.map(issue => <i key={issue} className={`pnState ${TONE[issue]}`}>{ISSUE_TEXT[issue]}</i>) : <i className="pnState g">En orden</i>}</span>
          </button>
          {open === ad.id && <div className="pnBreak">
            {issues.includes('sin_link') ? null : <>
              <span>Así llega a tu tienda una visita desde Instagram:</span>
              <ul className="utKv">{['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].map(key => <li key={key} className={params[key] ? '' : 'miss'}><span>{key}</span><b>{params[key] ? resolve(params[key], ad) : 'falta'}</b></li>)}</ul>
            </>}
            {issues.length ? <ul className="utFix">{issues.map(issue => <li key={issue}><i className={`pnState ${TONE[issue]}`}>{ISSUE_TEXT[issue]}</i><span>{fixText(issue, ad, missing, params)}</span></li>)}</ul>
              : <p>Todo en orden: tiene la marca y Meta completa sola la campaña, el conjunto y el anuncio.</p>}
          </div>}
        </div>)}
      </div>
    </>}

    {tab === 'meta' && <div className="utTwo">
      <div>
        <p className="utHelp">Copiá esto y pegalo en cada anuncio, en <b>Seguimiento → Parámetros de URL</b>. Meta completa solo lo que va entre llaves, así que sirve también cuando duplicás.</p>
        <span className="utLabel">Fuente</span>
        <div className="utPick">{([['site', 'Automática (fb / ig)'], ['facebook', 'Siempre "facebook"'], ['meta', 'Siempre "meta"']] as const).map(([value, label]) => <button type="button" key={value} className={options.source === value ? 'on' : ''} aria-pressed={options.source === value} onClick={() => setOptions({ ...options, source: value })}>{label}</button>)}</div>
        <label className="utCheck" style={{ marginBottom: 12 }}><input type="checkbox" checked={options.includeIds} onChange={event => setOptions({ ...options, includeIds: event.target.checked })}/>Incluir el ID de la campaña (no cambia si la renombrás)</label>
        <pre className="utCode">{tags}</pre>
        <CopyButton text={tags} label="Copiar la marca"/>
      </div>
      <div>
        <span className="utLabel">Así lo completa Meta</span>
        <p className="utHelp" style={{ marginTop: 0 }}>Alguien toca <b>{sample.name}</b> en Instagram:</p>
        <ul className="utKv">{tags.split('&').map(pair => { const [key, value] = pair.split('='); return <li key={key}><span>{key}</span><b>{resolve(value, sample)}</b></li>; })}</ul>
        <p className="utHelp">Con eso, cuando alguien compra, Rentia sabe qué campaña y qué anuncio trajo la venta.</p>
      </div>
    </div>}

    {tab === 'links' && <>
      <p className="utHelp">Para lo que no es un anuncio de Meta: la bio de Instagram, WhatsApp, emails o influencers. Así sabés qué ventas trajo cada uno.</p>
      <div className="utFields">
        <label className="utField">Link de tu tienda o producto<input value={link.base} onChange={event => setLink({ ...link, base: event.target.value })} placeholder="tutienda.com.ar/productos/serum"/></label>
        <label className="utField">Nombre de la acción<input value={link.campaign} maxLength={60} onChange={event => setLink({ ...link, campaign: event.target.value })} placeholder="hot sale"/></label>
      </div>
      <div className="utPick">{CHANNELS.map((item, index) => <button type="button" key={item.label} className={link.channel === index ? 'on' : ''} aria-pressed={link.channel === index} onClick={() => setLink({ ...link, channel: index })}>{item.label}</button>)}</div>
      {link.base.trim() && !tracked ? <p className="utWarn">Revisá el link: tiene que ser una dirección web, como tutienda.com.ar.</p>
        : tracked ? <><pre className="utCode">{tracked}</pre><CopyButton text={tracked} label="Copiar link"/></> : null}
    </>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. {tab === 'llegaron' ? 'Tocá un lado para ver sus campañas, y una campaña para ver sus anuncios.' : 'Rentia no cambia tus anuncios: la marca y los nombres los ponés vos en Meta.'}</small>
  </div>;
}
