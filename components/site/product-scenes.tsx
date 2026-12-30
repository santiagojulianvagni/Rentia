import type { CSSProperties } from 'react';
import { ArrowUpRight, Bell, Truck } from 'lucide-react';
import type { ProductKind } from './product-icons';
import ProductArt, { type ProductArtKind } from './product-art';
import { landingCopy, type Lang, type LandingCopy } from '../../lib/landing-i18n';
import './product-scenes.css';

// Los cuatro dibujos de "De tus números a tu próxima decisión". Los números son ilustrativos y cierran entre sí.
// Se animan cuando `.scene` recibe la clase `on` (la pone SiteEffects).
type Copy = LandingCopy['scenes'];
const vars = (values: Record<string, string | number>) => values as CSSProperties;
const dot = (text: string, lang: Lang) => lang === 'en' ? text.replace(',', '.') : text;
const millions = (value: number, lang: Lang) => lang === 'en' ? `$${value.toFixed(1)}M` : `$ ${value.toFixed(1).replace('.', ',')} M`;
const pesos = (value: number, lang: Lang) => {
  const digits = Math.abs(value).toString().replace(/\B(?=(\d{3})+$)/g, lang === 'en' ? ',' : '.');
  return `${value < 0 ? '−' : '+'} ${lang === 'en' ? '$' : '$ '}${digits}`;
};

// 01 · La facturación se abre en lo que se va y lo que queda. En millones; suman 16.
const flows = [
  { value: 4.8, color: '#21d4c2' },
  { value: 5.6, color: '#3b8cff' },
  { value: 2.3, color: '#8b7bff' },
  { value: 1.5, color: '#e07fd0' },
  { value: 1.1, color: '#f5c451' },
  { value: 0.7, color: '#ff8c6b' },
];
const FLOW_HEIGHT = 300, FLOW_GAP = 16, REVENUE = flows.reduce((sum, flow) => sum + flow.value, 0);
const flowScale = (FLOW_HEIGHT - FLOW_GAP * (flows.length - 1)) / REVENUE;
const flowBands = flows.map((flow, index) => {
  const before = flows.slice(0, index).reduce((sum, item) => sum + item.value, 0) * flowScale, height = flow.value * flowScale;
  return { ...flow, height, from: FLOW_GAP * (flows.length - 1) / 2 + before, to: before + index * FLOW_GAP };
});
const n = (value: number) => Number(value.toFixed(2));

function ProfitScene({ uid, t, lang }: { uid: string; t: Copy; lang: Lang }) {
  return <>
    <div className="psHead">
      <div><small>{t.kept}</small><strong className="psHuge">{millions(4.8, lang)}</strong></div>
      <div className="psAside"><span className="psUp"><ArrowUpRight aria-hidden="true"/>{dot('12,4%', lang)}</span><small>{t.versus}</small></div>
    </div>
    <div className="psFlow">
      <div className="psIn"><small>{t.revenue}</small><b className="mono">{millions(REVENUE, lang)}</b></div>
      <svg viewBox={`0 0 100 ${FLOW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>{flowBands.map((band, index) => <linearGradient id={`fl-${uid}-${index}`} key={index} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#3f6f94" stopOpacity=".5"/><stop offset=".55" stopColor={band.color} stopOpacity={index ? .3 : .55}/><stop offset="1" stopColor={band.color} stopOpacity={index ? .6 : 1}/></linearGradient>)}</defs>
        {flowBands.map((band, index) => <path key={index} fill={`url(#fl-${uid}-${index})`} d={`M0 ${n(band.from)}C52 ${n(band.from)} 48 ${n(band.to)} 100 ${n(band.to)}V${n(band.to + band.height)}C48 ${n(band.to + band.height)} 52 ${n(band.from + band.height)} 0 ${n(band.from + band.height)}Z`}/>)}
      </svg>
      <div className="psOut">{flowBands.map((band, index) => <div className={index ? undefined : 'main'} key={index} style={vars({ top: `${n((band.to + band.height / 2) / FLOW_HEIGHT * 100)}%`, '--h': `${n(band.height / FLOW_HEIGHT * 100)}%`, '--c': band.color, '--i': index })}><span>{t.flows[index]}</span><b className="mono">{index ? millions(band.value, lang) : `${Math.round(band.value / REVENUE * 100)}%`}</b></div>)}</div>
    </div>
    <div className="psNote psWarn"><Bell aria-hidden="true"/><span>{t.pending}</span></div>
  </>;
}

const ART: ProductArtKind[] = ['eye', 'cream', 'gift', 'sun', 'micellar', 'toner'];
// [índice del nombre, unidades, margen]. A la izquierda van por unidades y a la derecha por margen.
const products: Array<[number, number, number]> = [[3, 640, 9], [0, 412, 48], [1, 356, 39], [4, 281, 22], [2, 198, 27]];
const byMargin = [...products].sort((a, b) => b[2] - a[2]);
const rowCenter = (index: number) => (index + .5) * 100 / products.length;
const tone = (margin: number) => margin < 15 ? 'bad' : margin > 35 ? 'good' : 'mid';

function ProductsScene({ t }: { t: Copy }) {
  return <>
    <div className="psCols"><span>{t.soldHead}</span><span>{t.keptHead}</span></div>
    <div className="psSlope">
      <div className="psSide">{products.map(([name, units, margin], index) => <div className={`psItem ${tone(margin)}`} key={name}><i className="psRank mono">{index + 1}</i><ProductArt kind={ART[name]}/><span><b>{t.products[name]}</b><small>{t.sold(units)}</small></span></div>)}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{products.map((product, index) => {
        const from = rowCenter(index), to = rowCenter(byMargin.indexOf(product));
        return <path className={tone(product[2])} key={product[0]} vectorEffect="non-scaling-stroke" d={`M0 ${from}C46 ${from} 54 ${to} 100 ${to}`}/>;
      })}</svg>
      <div className="psSide right">{byMargin.map(([name, , margin]) => <div className={`psItem ${tone(margin)}`} key={name}><ProductArt kind={ART[name]}/><span><b className="psMargin mono">{margin}%</b><small>{t.products[name]}</small></span></div>)}</div>
    </div>
    <div className="psNote psBad"><span><b>{t.productsCallout[0]}</b> {t.productsCallout[1]}</span></div>
  </>;
}

// 03 · [índice del nombre, días que alcanza (null = no se vende)]. Es stock ÷ ventas por día, para abajo.
const HORIZON = 60, LEAD_DAYS = 10;
const stock: Array<[number, number | null]> = [[3, 6], [0, 14], [2, 29], [1, 46], [5, null]];
const stockTone = (days: number | null) => days === null ? 'idle' : days <= LEAD_DAYS ? 'bad' : days <= 15 ? 'mid' : 'good';

function InventoryScene({ t }: { t: Copy }) {
  return <>
    <div className="psAlert"><ProductArt kind="sun"/><span><small>{t.products[3]}</small><strong>{t.runsOut}</strong></span><em>{t.order}</em></div>
    <div className="psTime" style={vars({ '--lead': `${n(LEAD_DAYS / HORIZON * 100)}%` })}>
      <div className="psAxis"><span/><div>{[0, 15, 30, 45].map(day => <small key={day} style={{ left: `${day / HORIZON * 100}%` }}>{day ? t.days(day) : t.today}</small>)}</div></div>
      {stock.map(([name, days], index) => <div className={`psLine ${stockTone(days)}`} key={name}>
        <div className="psItem"><ProductArt kind={ART[name]}/><span><b>{t.products[name]}</b><small>{t.stockDetails[index]}</small></span></div>
        <div className="psTrack"><i style={vars({ '--w': `${n((days ?? HORIZON) / HORIZON * 100)}%`, '--i': index })}><b>{days === null ? t.idle : t.days(days)}</b></i></div>
      </div>)}
    </div>
    <div className="psNote psLead"><Truck aria-hidden="true"/><span>{t.supplier}</span></div>
  </>;
}

// 04 · Ventas por día. Abajo, lo que se atribuye Meta en la misma escala: los dos totales guardan la proporción 16 / 4,1.
const storeDays = [42, 38, 47, 55, 61, 44, 40, 49, 52, 58, 66, 71, 53, 47, 55, 60, 64, 73, 79, 58, 52, 61, 68, 72, 84, 90, 66, 60, 74, 82];
const metaShape = [9, 12, 10, 14, 13, 16, 12, 11, 15, 13, 17, 19, 16, 12, 14, 17, 15, 18, 22, 19, 14, 15, 18, 17, 21, 25, 20, 16, 18, 21];
const total = (list: number[]) => list.reduce((sum, value) => sum + value, 0);
const metaScale = total(storeDays) * 4.1 / 16 / total(metaShape), DAY_MAX = 90;
// [logo, ROAS, ROAS para no perder, ganancia]. Ganancia = inversión × ROAS × margen (40% tienda, 25% Mercado Libre) − inversión.
const campaigns: Array<[string, string, number, number, number]> = [
  ['/brands/meta.png', 'Meta Ads', 6.8, 2.5, 309600],
  ['/brands/meta.png', 'Meta Ads', 4.2, 2.5, 285600],
  ['/brands/mercado-libre-icon.png', 'Mercado Libre', 3.1, 4, -69750],
];
const ROAS_MAX = 8;

function AdsScene({ t, lang }: { t: Copy; lang: Lang }) {
  const roas = (value: number) => `${dot(value.toFixed(1).replace('.', ','), lang)}x`;
  return <>
    <div className="psReads">
      <div className="store"><small>{t.storeRevenue}</small><b>{millions(16, lang)}</b></div>
      <div className="meta"><small><img src="/brands/meta.png" alt=""/>{t.metaAttributed}</small><b>{millions(4.1, lang)}</b></div>
    </div>
    <div className="psDays" aria-hidden="true">{storeDays.map((value, index) => <span key={index} style={vars({ '--i': index })}><i style={{ height: `${n(value / DAY_MAX * 72)}%` }}/><u style={{ height: `${n(metaShape[index] * metaScale / DAY_MAX * 72)}%` }}/></span>)}</div>
    <div className="psCamps">
      <div className="psCampHead"><span>{t.campaign}</span><span>ROAS</span><span>{t.estimated}</span></div>
      {campaigns.map(([logo, network, value, needed, result], index) => <div className={`psCamp ${result < 0 ? 'bad' : 'good'}`} key={index}>
        <img src={logo} alt={network}/><b className="psCampName">{t.campaigns[index]}</b>
        <div className="psRoas"><span><b className="mono">{roas(value)}</b><small>{t.needs(roas(needed))}</small></span><div className="psMeter"><i style={vars({ '--w': `${n(value / ROAS_MAX * 100)}%`, '--i': index })}/><u style={{ left: `${n(needed / ROAS_MAX * 100)}%` }}/></div></div>
        <strong className="mono">{pesos(result, lang)}</strong>
      </div>)}
    </div>
  </>;
}

export const sceneOrder: ProductKind[] = ['profit', 'products', 'inventory', 'ads'];

export default function ProductScene({ kind, uid, on = false, index, lang = 'es' }: { kind: ProductKind; uid: string; on?: boolean; index?: number; lang?: Lang }) {
  const t = landingCopy[lang].scenes;
  return <div className={`scene ps-${kind}${on ? ' on' : ''}`} data-id={index}>
    {kind === 'profit' ? <ProfitScene uid={uid} t={t} lang={lang}/> : kind === 'products' ? <ProductsScene t={t}/> : kind === 'inventory' ? <InventoryScene t={t}/> : <AdsScene t={t} lang={lang}/>}
  </div>;
}
