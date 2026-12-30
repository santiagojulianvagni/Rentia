'use client';

// Pantalla que se puede tocar de la página "Creativos que venden". Datos ilustrativos.
// Copia Publicidad → Meta Ads → Creativos (components/panel/meta-creatives.tsx) y usa sus mismas cuentas:
// lib/creative-analysis (veredicto, ganancia, hook rate) y lib/video-retention (la curva de cada video).
import './creativos.css';
import { useMemo, useState } from 'react';
import { Image as ImageIcon, Lightbulb, Play } from 'lucide-react';
import { analyzeCreatives, type AnalyzedCreative, type CreativeRow, type CreativeVerdict } from '../../../lib/creative-analysis';
import { averageRetention, CURVE_SECONDS, readRetention, type VideoRetention } from '../../../lib/video-retention';

// Margen de la tienda antes de publicidad y ticket promedio: con eso se calcula el equilibrio y cuándo un anuncio ya gastó lo suficiente para decidir.
const MARGIN = 0.4, AVERAGE_TICKET = 26000;
type Ad = CreativeRow & { format: string; hue: string };
const base = { status: 'ACTIVE', thumbnail: null, videoViews3s: 0, thruplays: 0 };
const ADS: Ad[] = [
  { ...base, adId: 'a1', name: 'Reel · Rutina de noche en 30 s', campaign: 'Prospección · Rutinas', adset: 'Mujeres 25-44 · skincare', kind: 'video', format: 'Reel', hue: '#7c3aed,#db2777', spend: 248000, impressions: 412000, linkClicks: 5150, purchases: 54, purchaseValue: 1404000, purchasesClick: 48, purchaseValueClick: 1248000, videoViews3s: 160700, thruplays: 38570 },
  { ...base, adId: 'a2', name: 'Video · Unboxing kit hidratación', campaign: 'Prospección · Rutinas', adset: 'Advantage+ audiencia', kind: 'video', format: 'Video', hue: '#0891b2,#22c55e', spend: 186000, impressions: 298000, linkClicks: 3280, purchases: 22, purchaseValue: 638000, purchasesClick: 19, purchaseValueClick: 551000, videoViews3s: 98340, thruplays: 17700 },
  { ...base, adId: 'a3', name: 'Carrusel · Sérum vitamina C', campaign: 'Prospección · Sérum vitamina C', adset: 'Intereses cosmética', kind: 'imagen', format: 'Carrusel', hue: '#f59e0b,#ea580c', spend: 152000, impressions: 260000, linkClicks: 2860, purchases: 16, purchaseValue: 396800, purchasesClick: 15, purchaseValueClick: 372000 },
  { ...base, adId: 'a4', name: 'Imagen · Promo 2x1 protector', campaign: 'Promo verano', adset: 'Amplio · Argentina', kind: 'imagen', format: 'Imagen', hue: '#0ea5e9,#facc15', spend: 214000, impressions: 520000, linkClicks: 7800, purchases: 14, purchaseValue: 290000, purchasesClick: 12, purchaseValueClick: 248000 },
  { ...base, adId: 'a5', name: 'Video · Cómo aplicar el protector', campaign: 'Promo verano', adset: 'Amplio · Argentina', kind: 'video', format: 'Video', hue: '#475569,#0ea5e9', spend: 98000, impressions: 240000, linkClicks: 1440, purchases: 3, purchaseValue: 44700, purchasesClick: 2, purchaseValueClick: 29800, videoViews3s: 26400, thruplays: 2900 },
  { ...base, adId: 'a6', name: 'Imagen · Crema niacinamida', campaign: 'Remarketing · Carrito 7 días', adset: 'Visitaron la tienda', kind: 'imagen', format: 'Imagen', hue: '#e2e8f0,#a78bfa', spend: 11200, impressions: 21000, linkClicks: 230, purchases: 1, purchaseValue: 21500, purchasesClick: 1, purchaseValueClick: 21500 },
  { ...base, adId: 'a7', name: 'Reel · Textura del sérum', campaign: 'Prospección · Sérum vitamina C', adset: 'Intereses cosmética', kind: 'video', format: 'Reel', hue: '#fb923c,#f43f5e', spend: 8900, impressions: 30000, linkClicks: 390, purchases: 0, purchaseValue: 0, purchasesClick: 0, purchaseValueClick: 0, videoViews3s: 10500, thruplays: 2200 },
];
// De cada 100 que empezaron cada video, cuántos seguían mirando en cada segundo.
const RETENTION: Record<string, VideoRetention & { curve: number[] }> = {
  a1: { plays: 335000, averageSeconds: 11.6, curve: [100, 88, 76, 68, 63, 59, 56, 53, 51, 49, 47, 45, 43, 42, 40, 38, 33, 28] },
  a2: { plays: 241000, averageSeconds: 8, curve: [100, 84, 70, 61, 56, 52, 48, 45, 30, 28, 27, 26, 25, 24, 23, 22, 18] },
  a5: { plays: 196000, averageSeconds: 4.3, curve: [100, 62, 44, 31, 26, 22, 19, 17, 15, 14, 13, 12, 11, 10, 9, 8] },
  a7: { plays: 24100, averageSeconds: 8.4, curve: [100, 87, 74, 65, 60, 56, 53, 50, 47, 45, 43, 41, 39, 38, 36, 35] },
};
const LOOK = Object.fromEntries(ADS.map(ad => [ad.adId, ad]));
const VERDICTS: Record<CreativeVerdict, [string, string]> = { escalar: ['Escalar', 'g'], mantener: ['Mantener', 'a'], apagar: ['Apagar', 'r'], aprendiendo: ['Aprendiendo', 'p'] };
const SORTS = { profit: 'Ganancia estimada', spend: 'Gasto', roas: 'ROAS', hook: 'Hook rate' } as const;
type Sort = keyof typeof SORTS;
const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const percent = (value: number | null, digits = 0) => value === null ? '—' : `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: digits })} %`;
const times = (value: number | null) => value === null ? '—' : `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })}x`;

// La curva de cada video con una frase de dónde se va la gente; al abrirla, contra el promedio de los otros.
function Retention({ id, sellsWell, open, onToggle }: { id: string; sellsWell: boolean; open: boolean; onToggle: () => void }) {
  const { curve, averageSeconds } = RETENTION[id], average = averageRetention(Object.entries(RETENTION).filter(([key]) => key !== id).map(([, value]) => value));
  const reading = readRetention(curve, average?.curve ?? null, { sellsWell }), last = CURVE_SECONDS[curve.length - 1], height = open ? 96 : 38;
  const line = (points: number[]) => points.map((point, index) => `${index ? 'L' : 'M'}${(CURVE_SECONDS[index] / last * 200).toFixed(1)} ${(1 + (1 - point / 100) * (height - 2)).toFixed(1)}`).join('');
  return <div className="cvRet">
    <button type="button" aria-expanded={open} onClick={onToggle}><small>Retención</small><b>{open ? 'Ocultar detalle' : 'Ver detalle'}</b></button>
    <svg viewBox={`0 0 200 ${height}`} style={{ height }} preserveAspectRatio="none" aria-hidden="true">{open && reading.drops.map(drop => <rect key={drop.kind} x={drop.from / last * 200} width={(drop.to - drop.from) / last * 200} y={0} height={height}/>)}{open && average && <path className="avg" d={line(average.curve.slice(0, curve.length))} vectorEffect="non-scaling-stroke"/>}<path d={line(curve)} vectorEffect="non-scaling-stroke"/></svg>
    {open ? <>
      <div className="cvLegend"><span><i style={{ background: 'var(--cyan)' }}/>Este video</span><span><i style={{ background: '#8fa3b8' }}/>Tus otros videos</span></div>
      <dl><dt>Siguen a los 3 segundos</dt><dd>{Math.round(curve[3])} %</dd>{curve.length > 15 && <><dt>Siguen a los 15 segundos</dt><dd>{Math.round(curve[15])} %</dd></>}<dt>Tiempo promedio</dt><dd>{averageSeconds?.toLocaleString('es-AR')} s</dd></dl>
      {reading.drops.length ? reading.drops.map(drop => <p key={drop.kind}><b>{drop.title}</b> {drop.detail}</p>) : <p>No vemos caídas fuera de lo común en este video.</p>}
    </> : <p>{reading.summary}</p>}
  </div>;
}

export default function CreativosDemo() {
  const [kind, setKind] = useState<'todos' | 'video' | 'imagen'>('todos');
  const [clickOnly, setClickOnly] = useState(true);
  const [sort, setSort] = useState<Sort>('spend');
  const [open, setOpen] = useState('');
  const [watch, setWatch] = useState('');
  const analysis = useMemo(() => analyzeCreatives(ADS, { margin: MARGIN, averageTicket: AVERAGE_TICKET, clickOnly, currency: 'ARS' }), [clickOnly]);
  const shown = useMemo(() => {
    const value = (ad: AnalyzedCreative) => sort === 'spend' ? ad.spend : sort === 'roas' ? ad.roas ?? -1 : sort === 'hook' ? ad.hookRate ?? -1 : ad.profit ?? -Infinity;
    return analysis.ads.filter(ad => kind === 'todos' || ad.kind === kind).sort((a, b) => value(b) - value(a));
  }, [analysis, kind, sort]);
  const { summary, breakEven } = analysis;
  const off = analysis.ads.filter(ad => ad.verdict === 'apagar');
  const offSpend = off.reduce((sum, ad) => sum + ad.spend, 0), offProfit = off.reduce((sum, ad) => sum + (ad.profit || 0), 0);
  return <div className="pnDemo cvDemo">
    <div className="pnDemoBar">
      <b>Creativos de Meta</b><span>Últimos 30 días · solo activos</span>
      <div className="pnSeg">{(['todos', 'video', 'imagen'] as const).map(value => <button type="button" key={value} className={kind === value ? 'on' : ''} aria-pressed={kind === value} onClick={() => setKind(value)}>{value === 'todos' ? 'Todos' : value === 'video' ? 'Videos' : 'Imágenes'}</button>)}</div>
    </div>
    <div className="cvTotals">
      <div><small>Gasto del período</small><b>{money(summary.spend)}</b></div>
      <div><small>Ganancia estimada</small><b className={(summary.profit ?? 0) >= 0 ? 'cvPos' : 'cvNeg'}>{money(summary.profit ?? 0)}</b></div>
      <div><small>Para escalar</small><b className="cvPos">{summary.escalar}</b></div>
      <div><small>Para apagar</small><b className="cvNeg">{summary.apagar}</b></div>
    </div>
    {off.length > 0 && <p className="pnHurt"><b>{off.length} {off.length === 1 ? 'anuncio para apagar se llevó' : 'anuncios para apagar se llevaron'} {money(offSpend)}</b>, el {Math.round(offSpend / summary.spend * 100)} % de lo que invertiste, y {off.length === 1 ? 'dejó' : 'dejaron'} una pérdida estimada de {money(-offProfit)}. Ese presupuesto puede ir a los anuncios que sí lo devuelven.</p>}
    {analysis.insights.map(text => <p className="cvInsight" key={text}><Lightbulb aria-hidden="true"/><span>{text}</span></p>)}
    <div className="cvTools">
      <label className="cvCheck" title="Meta también cuenta compras de gente que solo vio el anuncio, sin hacer clic. Con esto prendido, no se cuentan."><input type="checkbox" checked={clickOnly} onChange={event => setClickOnly(event.target.checked)}/><span>Contar solo compras con clic</span></label>
      <div className="cvSort" role="group" aria-label="Ordenar por"><span>Ordenar por</span>{(Object.keys(SORTS) as Sort[]).map(key => <button type="button" key={key} className={sort === key ? 'on' : ''} aria-pressed={sort === key} onClick={() => setSort(key)}>{SORTS[key]}</button>)}</div>
    </div>
    <div className="cvGrid">{shown.map(ad => { const [label, tone] = VERDICTS[ad.verdict]; const look = LOOK[ad.adId]; const isOpen = open === ad.adId; return <article className="cvCard" key={ad.adId}>
      <div className="cvThumb" style={{ background: `linear-gradient(140deg,${look.hue})` }}>{ad.kind === 'video' ? <Play aria-hidden="true"/> : <ImageIcon aria-hidden="true"/>}<i className={`pnState ${tone}`}>{label}</i><em>Activo</em><small>{look.format}</small></div>
      <div className="cvBody">
        <b>{ad.name}</b>
        <small title={`${ad.campaign} · ${ad.adset}`}>{ad.campaign} · {ad.adset}</small>
        <dl>
          <dt>Gasto</dt><dd>{money(ad.spend)}</dd>
          <dt>Ganancia estimada</dt><dd className={(ad.profit ?? 0) >= 0 ? 'cvPos' : 'cvNeg'}>{money(ad.profit ?? 0)}</dd>
          <dt>ROAS</dt><dd>{times(ad.roas)}<small> / {times(breakEven)}</small></dd>
          {ad.kind === 'video'
            ? <><dt>Hook rate</dt><dd>{percent(ad.hookRate)}</dd></>
            : <><dt>CTR</dt><dd>{percent(ad.ctr, 1)}</dd><dt>Costo por compra</dt><dd>{ad.cpa === null ? '—' : money(ad.cpa)}</dd></>}
          <dt>Compras</dt><dd>{ad.purchases}</dd>
        </dl>
        {ad.viewPurchases > 0 && <p className="cvViews">{clickOnly ? `+ ${ad.viewPurchases} que Meta cuenta solo por ver el anuncio (sin clic), no sumadas.` : `${ad.viewPurchases} de estas compras fueron solo por ver el anuncio, sin clic.`}</p>}
        <p className={`cvReason${ad.verdict === 'apagar' ? ' cvNeg' : ''}`}>{ad.reason}</p>
        {ad.kind === 'video' && <Retention id={ad.adId} sellsWell={ad.verdict === 'escalar'} open={watch === ad.adId} onToggle={() => setWatch(watch === ad.adId ? '' : ad.adId)}/>}
        {isOpen && <div className="cvBreak">
          <span>Ventas atribuidas{clickOnly ? ' con clic' : ''}<b>{money(ad.purchaseValue)}</b></span>
          <span>× tu margen antes de publicidad<b>× {percent(MARGIN)}</b></span>
          <span>− Gasto del anuncio<b>− {money(ad.spend)}</b></span>
          <span className="tot">Ganancia estimada<b className={(ad.profit ?? 0) >= 0 ? '' : 'cvNeg'}>{money(ad.profit ?? 0)}</b></span>
        </div>}
        <button type="button" className="cvMore" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : ad.adId)}>{isOpen ? 'Ocultar la cuenta' : 'Ver la cuenta'}</button>
      </div>
    </article>; })}</div>
    <small className="pnNote">Equilibrio {times(breakEven)} = 1 ÷ tu margen ({percent(MARGIN)}). Escalar: ROAS 30 % o más arriba del equilibrio. Mantener: entre 5 % abajo y 30 % arriba. Apagar: más abajo. Aprendiendo: todavía gastó poco para decidir. Hook rate: de cada 100 que vieron el video, cuántos se quedaron al menos 3 segundos. Vista ilustrativa con datos de ejemplo: probá destildar «Contar solo compras con clic».</small>
  </div>;
}
