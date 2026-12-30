'use client';

// Pantalla que se puede tocar de la página "Meta, Google y TikTok Ads". Datos ilustrativos.
// Copia las pestañas de Publicidad del panel (lib/ad-tabs.ts) y usa sus mismas cuentas: lib/campaign-profit
// (ventas atribuidas × margen − inversión) y lib/ad-allocation (mínimo para no perder y cuenta por pedido).
import './publicidad.css';
import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { perOrder, roasForTarget } from '../../../lib/ad-allocation';
import { campaignProfits, campaignTotals, LIMIT_ABOVE, LIMIT_BELOW, type CampaignChannel, type CampaignProfitRow } from '../../../lib/campaign-profit';

// Margen antes de publicidad: el de toda la tienda para Meta, Google y TikTok; el de Mercado Libre para Product Ads.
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
}).sort((a, b) => (a.profit ?? 0) - (b.profit ?? 0));
// El mes completo de la tienda: lo cobrado en 314 ventas y toda la publicidad.
const REVENUE = 7850000, SALES = 314, ADS = campaignTotals(ROWS).spend;
const ORDER = perOrder({ revenue: REVENUE, orders: SALES, profitBeforeAds: REVENUE * STORE_MARGIN, adSpend: ADS })!;

type Tab = 'ganancia' | CampaignChannel;
const CHANNELS: Record<CampaignChannel, [string, string, string]> = {
  meta: ['Meta Ads', '/brands/meta.png', 'Meta'], google_ads: ['Google Ads', '/brands/google-ads.png', 'Google'],
  tiktok: ['TikTok Ads', '/brands/tiktok.png', 'TikTok'], mercadolibre: ['Mercado Libre', '/brands/mercado-libre-icon.png', 'Mercado Libre'],
};
const TABS: [Tab, string][] = [['ganancia', 'Ganancia por campaña'], ['meta', 'Meta Ads'], ['mercadolibre', 'Mercado Libre'], ['tiktok', 'TikTok Ads'], ['google_ads', 'Google Ads']];
const VERDICT: Record<CampaignProfitRow['verdict'], [string, string]> = { gana: ['Rentable', 'g'], limite: ['Al límite', 'a'], pierde: ['Pierde plata', 'r'], 'sin-margen': ['Falta margen', 'p'] };
const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const times = (value: number) => `${value.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}x`;
const pesos = (value: number) => `$\u00a0${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (value: number) => `${(value * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;

const Kpis = ({ items }: { items: [string, string, string, string?][] }) => <div className="pbKpis">{items.map(([label, value, detail, tone]) => <div key={label}><small>{label}</small><b className={tone}>{value}</b><span>{detail}</span></div>)}</div>;

// "Para no perder plata" y "Por cada pedido": las dos tarjetas de arriba de Ganancia por campaña.
function TopCards() {
  const [target, setTarget] = useState(2000);
  const min = 1 / STORE_MARGIN, roas = REVENUE / ADS, goal = roasForTarget(ORDER.ticket, ORDER.beforeAds, target);
  const max = Math.max(min * 2, roas * 1.15), at = (value: number) => `${Math.min(100, value / max * 100)}%`;
  const red = min * LIMIT_BELOW / max * 100, amber = min * LIMIT_ABOVE / max * 100;
  return <div className="pbTop">
    <div>
      <small>Para no perder plata</small><b className="pbTopBig">{times(min)}</b>
      <p>Cada $&nbsp;1 que ponés en publicidad tiene que traer <b>{pesos(min)}</b> en ventas. Hoy traés <b>{pesos(roas)}</b>: estás <i className="pnState g">rentable</i></p>
      <div className="pbGauge" style={{ background: `linear-gradient(90deg,#ff6678 0 ${red}%,#f5c451 ${red}% ${amber}%,#32d583 ${amber}% 100%)` }} role="img" aria-label={`Mínimo ${times(min)}, vos ${times(roas)}`}>
        <i style={{ left: at(min) }}/><span style={{ left: at(min), transform: 'translateX(-50%)' }}>Mínimo {times(min)}</span>
        <i className="you" style={{ left: at(roas) }}/><span className="you" style={{ left: at(roas), transform: 'translateX(-50%)' }}>Vos {times(roas)}</span>
      </div>
      <div className="pbLegend"><span>Pierde plata</span><span>Al límite</span><span>Rentable</span></div>
    </div>
    <div>
      <small>Por cada pedido</small>
      <ul>
        <li><span>Venta promedio</span><b>{money(ORDER.ticket)}</b></li>
        <li><span>Te deja antes de publicidad</span><b>{money(ORDER.beforeAds)}</b></li>
        <li><span>Publicidad por pedido</span><b className="pbNeg">{money(-ORDER.ads)}</b></li>
        <li><span>Ganancia por pedido</span><b className="pbPos">{money(ORDER.profit)}</b></li>
      </ul>
      <label htmlFor="pb-goal">¿Cuánto querés ganar por pedido?</label>
      <input id="pb-goal" type="range" min={0} max={9500} step={500} value={target} onChange={event => setTarget(Number(event.target.value))} style={{ '--fill': `${target / 9500 * 100}%` } as React.CSSProperties}/>
      <p>Para ganar <b>{money(target)}</b> por pedido, podés gastar hasta <b>{money(goal.allowed)}</b> de publicidad por venta, o sea un ROAS de <b>{times(goal.roas ?? 0)}</b> o más.</p>
    </div>
  </div>;
}

function Campaigns({ rows }: { rows: CampaignProfitRow[] }) {
  const [open, setOpen] = useState('meta:m2');
  return <div className="pnTable" role="table" aria-label="Campañas de ejemplo">
    <div className="pnRow pbRow pnHead" role="row"><span>Campaña</span><span>Inversión</span><span>ROAS</span><span>Ventas atribuidas</span><span>Ganancia estimada</span><span>Estado</span></div>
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
          <li><span>Ventas que se anota {CHANNELS[row.channel][2]}</span><b>{money(row.revenue)}</b></li>
          <li><span>× tu margen {meli ? 'en Mercado Libre' : 'de toda la tienda'} antes de publicidad</span><b>× {pct(row.margin ?? 0)}</b></li>
          <li><span>Te queda antes de publicidad</span><b>{money(row.revenue * (row.margin ?? 0))}</b></li>
          <li><span>Inversión en la campaña</span><b>− {money(row.spend)}</b></li>
          <li className="pnTotal"><span>Ganancia estimada</span><b className={(row.profit ?? 0) < 0 ? 'pbNeg' : ''}>{money(row.profit ?? 0)}</b></li>
        </ol>
        <small>ROAS {times(row.roas)} contra un equilibrio de {times(row.breakEvenRoas ?? 0)} (1 ÷ {pct(row.margin ?? 0)}). Es rentable desde {times((row.breakEvenRoas ?? 0) * LIMIT_ABOVE)}, un 15 % arriba del equilibrio.{meli ? ' En Mercado Libre el margen es más bajo porque ya descuenta su comisión y su envío.' : ''}</small>
      </div>}
    </div>; })}
  </div>;
}

export default function PublicidadDemo() {
  const [tab, setTab] = useState<Tab>('ganancia');
  const rows = tab === 'ganancia' ? ROWS : ROWS.filter(row => row.channel === tab);
  const totals = campaignTotals(rows), sold = rows.reduce((sum, row) => sum + row.revenue, 0);
  const surprising = rows.filter(row => row.verdict === 'pierde' && row.channel !== 'mercadolibre').sort((a, b) => b.roas - a.roas)[0];
  const spend: [string, string, string] = ['Inversión', money(totals.spend), `En ${rows.length} ${rows.length === 1 ? 'campaña' : 'campañas'}`];
  const profit: [string, string, string, string] = ['Ganancia estimada', money(totals.profit), 'Después de pagar los anuncios', totals.profit < 0 ? 'pbNeg' : 'pbPos'];
  return <div className="pnDemo pbDemo">
    <div className="pnDemoBar"><b>Publicidad</b><span>Noviembre 2026</span></div>
    <div className="pnSeg pbTabs" role="group" aria-label="Secciones de Publicidad">{TABS.map(([id, label]) => <button type="button" key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>

    {tab === 'ganancia' && <>
      <TopCards/>
      <Kpis items={[
        ['Ganancia estimada total', money(totals.profit), 'Sumando todas las campañas', 'pbPos'],
        ['Rentables', String(totals.winners), `${totals.atLimit} más al límite`],
        ['Pierden plata', String(totals.losers), `${money(Math.abs(totals.lost))} estimados`, 'pbNeg'],
        ['Margen aplicado', pct(STORE_MARGIN), `Mercado Libre: ${pct(MELI_MARGIN)}`],
      ]}/>
      {surprising && <p className="pnHurt"><b>«{surprising.name}» vende {times(surprising.roas)} y pierde igual:</b> con tu margen necesita {times(surprising.breakEvenRoas ?? 0)} para no perder.</p>}
    </>}
    {tab === 'meta' && <>
      <div className="pbSub"><b>Campañas</b><Link href="/producto/creativos">Creativos</Link><Link href="/producto/utm-y-campanas">Revisar links</Link></div>
      <Kpis items={[spend, ['ROAS atribuido', times(sold / totals.spend), `${money(sold)} que se anota Meta`], ['ROAS total tienda', times(REVENUE / totals.spend), 'Todo lo que cobró tu tienda ÷ inversión'], ['CPA atribuido', money(totals.spend / 153), 'Lo que costó cada una de las 153 compras']]}/>
    </>}
    {tab === 'mercadolibre' && <Kpis items={[spend, ['Valor atribuido', money(sold), 'Lo informa Mercado Libre'], ['ROAS reportado', times(sold / totals.spend), 'Valor atribuido ÷ inversión'], ['Clics', '1.400', `Cada uno costó ${money(totals.spend / 1400)}`]]}/>}
    {(tab === 'tiktok' || tab === 'google_ads') && <Kpis items={[spend, ['Ventas que se anota', money(sold), `Según ${CHANNELS[tab][2]}`], ['ROAS', times(sold / totals.spend), `Para no perder: ${times(1 / STORE_MARGIN)}`], profit]}/>}

    <Campaigns rows={rows}/>
    <small className="pnNote">Ganancia estimada = ventas que la plataforma le atribuye a la campaña × tu margen antes de publicidad − inversión. Vista ilustrativa con datos de ejemplo: tocá una campaña para ver su cuenta.</small>
  </div>;
}
