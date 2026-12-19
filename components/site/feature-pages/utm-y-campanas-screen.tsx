'use client';

// Pantalla que se puede tocar de la página "UTMs y campañas". Datos ilustrativos; la revisión,
// los parámetros de Meta y los links usan las mismas reglas que el panel (lib/utm).
import './utm-y-campanas.css';
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { DEFAULT_META_TAGS, DEFAULT_NAMING_RULE, ISSUE_LABELS, REQUIRED_UTMS, auditAd, auditSummary, buildTrackedUrl, metaUrlTags, type AdIssue, type AuditAd, type MetaTagOptions } from '../../../lib/utm';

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
const TONE: Record<AdIssue, string> = { sin_utm: 'r', utm_incompleta: 'a', utm_fija: 'a', nombre_campana: 'a', sin_link: 'p' };
const CHANNELS = [
  { label: 'Bio de Instagram', source: 'instagram', medium: 'bio' }, { label: 'Historia de Instagram', source: 'instagram', medium: 'story' },
  { label: 'WhatsApp', source: 'whatsapp', medium: 'mensaje' }, { label: 'Email', source: 'newsletter', medium: 'email' },
  { label: 'TikTok', source: 'tiktok', medium: 'bio' }, { label: 'Influencer', source: 'influencer', medium: 'colaboracion' },
];
const ruleText = DEFAULT_NAMING_RULE.segments.join(DEFAULT_NAMING_RULE.separator);

// Lo que Meta escribe en lugar de cada {{...}} cuando alguien toca el anuncio en Instagram.
const resolve = (value: string, ad: DemoAd) => value.replace('{{site_source_name}}', 'ig').replace('{{campaign.name}}', ad.campaignName).replace('{{adset.name}}', ad.adsetName).replace('{{ad.name}}', ad.name).replace('{{campaign.id}}', ad.campaignId);

function fixText(issue: AdIssue, ad: DemoAd, missing: string[], params: Record<string, string>) {
  if (issue === 'sin_utm') return 'No tiene parámetros de URL. Pegá los de Rentia en Seguimiento → Parámetros de URL.';
  if (issue === 'utm_incompleta') return `Le falta ${missing.join(' y ')}. Reemplazá lo que tiene por los parámetros de Rentia.`;
  if (issue === 'utm_fija') return `utm_campaign está escrita a mano ("${params.utm_campaign}") y no coincide con la campaña. Pasa al duplicar: con los parámetros de Rentia se completa sola.`;
  if (issue === 'sin_link') return 'El anuncio no lleva a tu tienda (abre WhatsApp), así que no hay link donde poner UTMs. Sus ventas no se pueden atribuir.';
  return `El nombre "${ad.campaignName}" no sigue tu regla: ${ruleText}.`;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* sin portapapeles */ } };
  return <button type="button" className="utCopy" onClick={() => void copy()} disabled={!text}>{copied ? <><Check aria-hidden="true"/>Copiado</> : <><Copy aria-hidden="true"/>{label}</>}</button>;
}

export default function UtmDemo() {
  const [tab, setTab] = useState<'revision' | 'meta' | 'links'>('revision');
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
      <b>UTMs y nombres</b><span>Meta Ads · anuncios activos</span>
      <div className="pnSeg utSeg" role="tablist" aria-label="Partes de la pantalla">{([['revision', 'Revisión'], ['meta', 'Para Meta'], ['links', 'Otros links']] as const).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}</div>
    </div>

    {tab === 'revision' && <>
      <p className="pnHurt"><b>{broken} de tus {summary.total} anuncios activos no tienen UTMs completas:</b> las ventas que traigan no se pueden confirmar desde tu tienda.{summary.fixed > 0 && <> Y {summary.fixed} lleva una UTM de campaña vieja, escrita a mano.</>}</p>
      <div className="utKpis">
        <div><small>Anuncios activos</small><b>{summary.total}</b></div>
        <div className="g"><small>Con UTMs completas</small><b>{summary.withUtm}</b><em>{Math.round(summary.withUtm / summary.total * 100)} % de los activos</em></div>
        <div className="r"><small>Sin UTMs o incompletas</small><b>{broken}</b><em>Sus ventas no se pueden atribuir</em></div>
        <div><small>Fuera de la regla</small><b>{useRule ? summary.badNames : '—'}</b><em>{useRule ? 'Anuncios en campañas con otro formato' : 'Sin regla de nombres'}</em></div>
      </div>
      <div className="utTools">
        <div className="pnSeg" role="group" aria-label="Qué anuncios mostrar">{([['issues', 'Con avisos'], ['all', 'Todos']] as const).map(([key, label]) => <button type="button" key={key} className={filter === key ? 'on' : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
        <label className="utCheck"><input type="checkbox" checked={useRule} onChange={event => setUseRule(event.target.checked)}/>Revisar nombres con mi regla</label>
      </div>
      <div className="pnTable" role="table" aria-label="Anuncios activos de ejemplo">
        <div className="pnRow pnHead utRow" role="row"><span>Anuncio</span><span>Campaña</span><span>UTMs</span><span>Avisos</span></div>
        {rows.map(({ ad, issues, params, missing }) => <div key={ad.id}>
          <button type="button" className={`pnRow utRow${open === ad.id ? ' open' : ''}`} onClick={() => setOpen(open === ad.id ? '' : ad.id)} aria-expanded={open === ad.id}>
            <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>{ad.name}</b><small>{ad.adsetName}</small></span></span>
            <span className="utCut" title={ad.campaignName}>{ad.campaignName}</span>
            <span>{issues.includes('sin_link') ? '—' : `${REQUIRED_UTMS.length - missing.length} de ${REQUIRED_UTMS.length}`}</span>
            <span className="utChips">{issues.length ? issues.map(issue => <i key={issue} className={`pnState ${TONE[issue]}`}>{ISSUE_LABELS[issue]}</i>) : <i className="pnState g">En orden</i>}</span>
          </button>
          {open === ad.id && <div className="pnBreak">
            {issues.includes('sin_link') ? null : <>
              <span>Así llega a tu tienda una visita desde Instagram:</span>
              <ul className="utKv">{['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].map(key => <li key={key} className={params[key] ? '' : 'miss'}><span>{key}</span><b>{params[key] ? resolve(params[key], ad) : 'falta'}</b></li>)}</ul>
            </>}
            {issues.length ? <ul className="utFix">{issues.map(issue => <li key={issue}><i className={`pnState ${TONE[issue]}`}>{ISSUE_LABELS[issue]}</i><span>{fixText(issue, ad, missing, params)}</span></li>)}</ul>
              : <p>Todo en orden: tiene las UTMs y Meta completa sola la campaña, el conjunto y el anuncio.</p>}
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
        <CopyButton text={tags} label="Copiar parámetros"/>
      </div>
      <div>
        <span className="utLabel">Así lo completa Meta</span>
        <p className="utHelp" style={{ marginTop: 0 }}>Alguien toca <b>{sample.name}</b> en Instagram:</p>
        <ul className="utKv">{tags.split('&').map(pair => { const [key, value] = pair.split('='); return <li key={key}><span>{key}</span><b>{resolve(value, sample)}</b></li>; })}</ul>
        <p className="utHelp"><b>utm_content</b> es el nombre del anuncio: con eso Rentia confirma, en Creativos, qué ventas de tu tienda de Tiendanube trajo cada anuncio.</p>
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
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. Rentia solo lee tus anuncios: los parámetros y los nombres los pegás vos en Meta.</small>
  </div>;
}
