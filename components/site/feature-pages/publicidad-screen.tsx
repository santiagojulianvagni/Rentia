'use client';

// Pantalla que se puede tocar de la página "Meta, Google y TikTok Ads". Datos ilustrativos.
// Usa la misma cuenta que el panel (lib/campaign-profit): ventas atribuidas × margen del canal − inversión.
import './publicidad.css';
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { campaignProfits, campaignTotals, LIMIT_ABOVE, LIMIT_BELOW, type CampaignChannel, type CampaignProfitRow } from '../../../lib/campaign-profit';

// Margen antes de publicidad de cada canal: Meta, Google y TikTok llevan a la tienda online; Product Ads, a Mercado Libre.
const STORE_MARGIN = 0.4, MELI_MARGIN = 0.25;
const ROWS = campaignProfits({
  meta: [
    { external_campaign_id: 'm1', name: 'Remarketing · Carrito 7 días', status: 'ACTIVE', effective_status: 'ACTIVE', spend: 180000, purchases: 52, purchase_value: 1260000 },
    { external_campaign_id: 'm2', name: 'Prospección · Sérum vitamina C', status: 'ACTIVE', effective_status: 'ACTIVE', spend: 620000, purchases: 55, purchase_value: 1302000 },
    { external_campaign_id: 'm3', name: 'Advantage+ · Catálogo', status: 'ACTIVE', effective_status: 'ACTIVE', spend: 410000, purchases: 46, purchase_value: 1107000 },
  ],
  google: [
    { external_campaign_id: 'g1', name: 'Búsqueda · Marca', status: 'ENABLED', spend: 95000, conversions: 34, conversions_value: 836000 },
    { external_campaign_id: 'g2', name: 'Performance Max · Tienda', status: 'ENABLED', spend: 340000, conversions: 41, conversions_value: 1020000 },
  ],
  tiktok: [
    { external_campaign_id: 't1', name: 'Spark Ads · Rutina de noche', spend: 210000, purchases: 15, purchase_value: 357000 },
  ],
  mercadolibre: [
    { id: 'l1', name: 'Product Ads · Protector solar FPS 50', status: 'active', spend: 150000, attributedRevenue: 525000, units: 35 },
    { id: 'l2', name: 'Product Ads · Crema niacinamida', status: 'active', spend: 60000, attributedRevenue: 330000, units: 15 },
  ],
  metaMargin: STORE_MARGIN, meliMargin: MELI_MARGIN,
});
// Facturación cobrada del mes (tienda online $ 6.100.000 + Mercado Libre $ 1.750.000) y lo que queda antes de publicidad.
const STORE_REVENUE = 7850000, STORE_PROFIT_BEFORE_ADS = 6100000 * STORE_MARGIN + 1750000 * MELI_MARGIN;
// ROAS mínimo por producto: 1 ÷ su margen antes de publicidad (los mismos productos de la página "Productos y márgenes").
const PRODUCTS: [string, number][] = [['Crema niacinamida', 11470 / 21500], ['Sérum vitamina C', 12120 / 24800], ['Protector solar FPS 50', 2310 / 14900], ['Agua micelar 400 ml', 310 / 9900]];

const CHANNELS: Record<CampaignChannel, [string, string, string]> = {
  meta: ['Meta Ads', '/brands/meta.png', 'Meta'], google_ads: ['Google Ads', '/brands/google-ads.png', 'Google'],
  tiktok: ['TikTok Ads', '/brands/tiktok.png', 'TikTok'], mercadolibre: ['Mercado Libre Ads', '/brands/mercado-libre-icon.png', 'Mercado Libre'],
};
const ORDER: CampaignChannel[] = ['meta', 'google_ads', 'tiktok', 'mercadolibre'];
const VERDICT: Record<CampaignProfitRow['verdict'], [string, string]> = { gana: ['Rentable', 'g'], limite: ['Al límite', 'a'], pierde: ['Pierde plata', 'r'], 'sin-margen': ['Falta margen', 'p'] };
const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const times = (value: number) => `${value.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}x`;
const pct = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;

export default function PublicidadDemo() {
  const [view, setView] = useState<'campanas' | 'equilibrio'>('campanas');
  const [channel, setChannel] = useState<'todas' | CampaignChannel>('todas');
  const [sort, setSort] = useState<'profit' | 'spend' | 'roas'>('profit');
  const [open, setOpen] = useState('meta:m2');
  const rows = useMemo(() => ROWS.filter(row => channel === 'todas' || row.channel === channel)
    .sort((a, b) => sort === 'spend' ? b.spend - a.spend : sort === 'roas' ? b.roas - a.roas : (a.profit ?? 0) - (b.profit ?? 0)), [channel, sort]);
  const totals = campaignTotals(rows);
  const losers = rows.filter(row => row.verdict === 'pierde');
  const surprising = [...losers].sort((a, b) => b.roas - a.roas)[0];
  const all = campaignTotals(ROWS);
  const brandMargin = STORE_PROFIT_BEFORE_ADS / STORE_REVENUE, brandBreakEven = 1 / brandMargin, brandRoas = STORE_REVENUE / all.spend;
  const max = Math.max(brandBreakEven * 2, brandRoas * 1.15), at = (value: number) => `${Math.min(100, value / max * 100)}%`;
  const red = brandBreakEven * LIMIT_BELOW / max * 100, amber = brandBreakEven * LIMIT_ABOVE / max * 100;
  const brandState = brandRoas >= brandBreakEven * LIMIT_ABOVE ? 'en zona rentable' : brandRoas >= brandBreakEven * LIMIT_BELOW ? 'al límite' : 'abajo del equilibrio';
  return <div className="pnDemo pbDemo">
    <div className="pnDemoBar">
      <b>Publicidad</b><span>Noviembre 2026</span>
      <div className="pnSeg" role="group" aria-label="Vista"><button type="button" className={view === 'campanas' ? 'on' : ''} aria-pressed={view === 'campanas'} onClick={() => setView('campanas')}>Ganancia por campaña</button><button type="button" className={view === 'equilibrio' ? 'on' : ''} aria-pressed={view === 'equilibrio'} onClick={() => setView('equilibrio')}>Equilibrio</button></div>
    </div>

    {view === 'campanas' ? <>
      <div className="pbChips" role="group" aria-label="Plataforma">
        <button type="button" className={channel === 'todas' ? 'on' : ''} aria-pressed={channel === 'todas'} onClick={() => setChannel('todas')}>Todas</button>
        {ORDER.map(key => <button type="button" key={key} className={channel === key ? 'on' : ''} aria-pressed={channel === key} onClick={() => setChannel(key)}><img src={CHANNELS[key][1]} alt=""/>{CHANNELS[key][2]}</button>)}
      </div>
      <p className="pnHurt">{losers.length
        ? <><b>{losers.length} de {rows.length} {rows.length === 1 ? 'campaña' : 'campañas'} {losers.length === 1 ? 'pierde' : 'pierden'} plata:</b> {losers.length === 1 ? 'te hizo' : 'entre todas te hicieron'} perder {money(-totals.lost)} este mes.{surprising && surprising.roas >= 2 ? <> «{surprising.name}» tiene ROAS {times(surprising.roas)} y pierde igual: con tu margen, necesita {times(surprising.breakEvenRoas ?? 0)} para no perder.</> : null}</>
        : <><b>Ninguna campaña de {channel === 'todas' ? 'tus plataformas' : CHANNELS[channel][2]} pierde plata este mes.</b> {totals.atLimit ? `${totals.atLimit === 1 ? 'Una está' : `${totals.atLimit} están`} al límite: mirala antes de subirle presupuesto.` : 'Todas dejan plata con tu margen actual.'}</>}
      </p>
      <div className="pnTable" role="table" aria-label="Campañas de ejemplo">
        <div className="pnRow pbRow pnHead" role="row">
          <span>Campaña</span>
          <button type="button" className={sort === 'spend' ? 'on' : ''} aria-pressed={sort === 'spend'} onClick={() => setSort('spend')}>Inversión</button>
          <button type="button" className={sort === 'roas' ? 'on' : ''} aria-pressed={sort === 'roas'} onClick={() => setSort('roas')}>ROAS</button>
          <span>Ventas atribuidas</span>
          <button type="button" className={sort === 'profit' ? 'on' : ''} aria-pressed={sort === 'profit'} onClick={() => setSort('profit')} title="Primero la que más plata pierde">Ganancia estimada</button>
          <span>Estado</span>
        </div>
        {rows.map(row => { const [label, tone] = VERDICT[row.verdict]; const isOpen = open === row.key; const meli = row.channel === 'mercadolibre'; return <div key={row.key}>
          <button type="button" className={`pnRow pbRow${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? '' : row.key)} aria-expanded={isOpen}>
            <span className="pnName"><ChevronDown aria-hidden="true"/><img className="pbLogo" src={CHANNELS[row.channel][1]} alt=""/><span><b>{row.name}</b><small>{CHANNELS[row.channel][0]}</small><i className={`pnState pbMobState ${tone}`}>{label}</i></span></span>
            <span>{money(row.spend)}</span>
            <span className="pbRoas"><b>{times(row.roas)}</b><small>equilibrio {times(row.breakEvenRoas ?? 0)}</small></span>
            <span>{money(row.revenue)}</span>
            <span className={`pnStrong ${(row.profit ?? 0) < 0 ? 'pbNeg' : 'pbPos'}`}>{money(row.profit ?? 0)}</span>
            <span><i className={`pnState ${tone}`}>{label}</i></span>
          </button>
          {isOpen && <div className="pnBreak">
            <span>La cuenta de <b>{row.name}</b> en noviembre:</span>
            <ol>
              <li><span>Ventas que le atribuye {CHANNELS[row.channel][2]}</span><b>{money(row.revenue)}</b></li>
              <li><span>× tu margen {meli ? 'en Mercado Libre' : 'de la tienda online'} antes de publicidad</span><b>× {pct(row.margin ?? 0)}</b></li>
              <li><span>Te queda antes de publicidad</span><b>{money(row.revenue * (row.margin ?? 0))}</b></li>
              <li><span>Inversión en la campaña</span><b>− {money(row.spend)}</b></li>
              <li className="pnTotal"><span>Ganancia estimada</span><b className={(row.profit ?? 0) < 0 ? 'pbNeg' : ''}>{money(row.profit ?? 0)}</b></li>
            </ol>
            <small>ROAS {times(row.roas)} contra un equilibrio de {times(row.breakEvenRoas ?? 0)} (1 ÷ {pct(row.margin ?? 0)}). Es rentable desde {times((row.breakEvenRoas ?? 0) * LIMIT_ABOVE)}, un 15 % arriba del equilibrio.{meli ? ' En Mercado Libre el margen es más bajo porque ya descuenta su comisión y su envío.' : ''}</small>
          </div>}
        </div>; })}
      </div>
    </> : <>
      <p className="pnHurt"><b>En conjunto, tu publicidad deja plata:</b> tu ROAS general es {times(brandRoas)} y tu equilibrio, {times(brandBreakEven)}. Pero no todos los productos aguantan lo mismo: el Protector solar necesita {times(1 / PRODUCTS[2][1])} y es el que más empujás en Mercado Libre.</p>
      <div className="pbBrand">
        <div><small>ROAS de equilibrio de tu marca</small><b>{times(brandBreakEven)}</b><p>Cada $&nbsp;1 en publicidad tiene que traer $&nbsp;{brandBreakEven.toLocaleString('es-AR', { maximumFractionDigits: 2 })} en ventas para no perder plata. Sale de tu margen real antes de publicidad ({pct(brandMargin)}). Tu ROAS general (lo que cobró la tienda ÷ todo lo invertido) es <b>{times(brandRoas)}</b>: está <b>{brandState}</b> y, después de pagar la publicidad, te quedan <b>{money(STORE_PROFIT_BEFORE_ADS - all.spend)}</b> antes de tus gastos fijos.</p></div>
        <div>
          <div className="pbGauge" style={{ background: `linear-gradient(90deg,#ff6678 0 ${red}%,#f5c451 ${red}% ${amber}%,#32d583 ${amber}% 100%)` }} role="img" aria-label={`Equilibrio ${times(brandBreakEven)}, tu ROAS general ${times(brandRoas)}: ${brandState}`}>
            <i style={{ left: at(brandBreakEven) }}/><span style={{ left: at(brandBreakEven), transform: 'translateX(-50%)' }}>Equilibrio {times(brandBreakEven)}</span>
            <i className="you" style={{ left: at(brandRoas) }}/><span className="you" style={{ left: at(brandRoas), transform: 'translateX(-50%)' }}>Vos {times(brandRoas)}</span>
          </div>
          <div className="pbLegend"><span>Pierde plata</span><span>Al límite</span><span>Rentable</span></div>
        </div>
      </div>
      <div className="pbProducts">
        <small>ROAS mínimo por producto</small>
        {PRODUCTS.map(([name, margin]) => { const breakEven = 1 / margin; const [label, tone] = breakEven <= 3 ? ['Aguanta publicidad', 'g'] : breakEven <= 8 ? ['Exige mucho', 'a'] : ['Casi no deja margen', 'r']; return <div key={name}>
          <span><b>{name}</b><small>margen {pct(margin)}</small></span>
          <b>{times(breakEven)}</b>
          <i className={`pnState ${tone}`}>{label}</i>
        </div>; })}
        <p>Cuanto más bajo, más fácil es que una campaña de ese producto deje plata.</p>
      </div>
    </>}
    <small className="pnNote">{view === 'campanas' ? 'Ganancia estimada = ventas que la plataforma le atribuye a la campaña × tu margen real del canal antes de publicidad − inversión. ' : 'Equilibrio = 1 ÷ tu margen antes de publicidad. Se recalcula solo cuando cambian tus costos. '}Vista ilustrativa con datos de ejemplo{view === 'campanas' ? ': tocá una campaña para ver su cuenta.' : '.'}</small>
  </div>;
}
