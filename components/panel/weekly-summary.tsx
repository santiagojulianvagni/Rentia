'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react';
import RpChart from './rp-chart';
import ShareDialog, { type ShareContent } from './share-card';
import { achievements } from '../../lib/achievements';
import { buildAlerts, type AlertSettings } from '../../lib/alerts';
import type { StockLink } from '../../lib/inventory-plan';
import { sharedStockRows } from '../../lib/stock-packs';
import { campaignMargins, campaignProfits, type MeliCampaignInput, type MetaCampaignInput, type TiktokCampaignInput, type GoogleAdsCampaignInput } from '../../lib/campaign-profit';
import { recordAchievements, type SalesDay } from '../../lib/records';
import { comparisonBase, relativeChange, shareGrowth, type ComparisonBase, type PeriodChange } from '../../lib/period-compare';
import { previousWeekNote, profitChangeSentence, signedMoney, weekCards, weekStoryLead } from '../../lib/week-compare';
import { NoBasePill, TipChip } from './compare-pill';
import { fillDays, profitNote } from '../../lib/chart-series';
import { TaxCompactNotice } from './tax-notice';
import type { TaxSetupView } from '../../lib/tax-setup';

type WeekMetrics={revenue:number;totalRevenue:number;profit:number;profitBeforeAds:number;margin:number;marginBeforeFixed?:number;orders:number;totalOrders:number;totalAdSpend?:number;adSpend:number;reportedRoas:number;totalAov:number;adSpendComparable:boolean;meliAdsComparable?:boolean;tiktokAdsComparable?:boolean;googleAdsComparable?:boolean};
type WeekDashboard={metrics:WeekMetrics;timeline:Array<{date:string;storeRevenue:number;externalRevenue:number;profit:number;adsDeducted?:number;fixedCosts?:number}>;channels:Array<{provider:string;revenue:number;orders:number;completeOrders:number;profit:number|null;profitBeforeAds?:number|null}>;quality:{completeOrders:number;totalOrders:number};ads:{connected:boolean};meliAds?:{connected:boolean;campaigns:MeliCampaignInput[]};tiktokAds?:{connected:boolean;campaigns:TiktokCampaignInput[]};googleAds?:{connected:boolean;campaigns:GoogleAdsCampaignInput[]};sync:{status:string}|null};
type WeekProduct={variant_id:number;sales_per_day:number;product_name:string;units_sold:number;profit:number;stock:number|null;days_stock:number|null;rentia_archived:number;image_url:string|null;provider:string;external_product_id:string};
type Week={start:string;end:string};

const DAY=24*60*60*1000;
const iso=(date:Date)=>date.toISOString().slice(0,10);
// Semanas de lunes a domingo en la hora de Argentina; offset 0 es la última semana completa.
export function completedWeek(offset:number,now=Date.now()):Week {
  const local=new Date(now-3*60*60*1000);
  const today=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());
  const monday=today-((new Date(today).getUTCDay()+6)%7)*DAY;
  const start=monday-7*DAY*(offset+1);
  return {start:iso(new Date(start)),end:iso(new Date(start+6*DAY))};
}
const dayMonth=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDay=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',timeZone:'UTC'});
const longDay=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const weekLabel=(week:Week)=>`${week.start.slice(0,7)===week.end.slice(0,7)?dayMonth.format(new Date(`${week.start}T00:00:00Z`)).replace(/ de \w+$/,''):dayMonth.format(new Date(`${week.start}T00:00:00Z`))} al ${dayMonth.format(new Date(`${week.end}T00:00:00Z`))}`;
// Igual que el tablero (lib/period-compare): con menos de 5 ventas en la semana anterior no se compara
// en porcentaje, y si alguna de las dos semanas dio pérdida la ganancia se compara en pesos.
type PreviousTotals={totalOrders:number;totalRevenue:number}|null;
function Delta({change,inverse=false,previous,who,money}:{change:PeriodChange;inverse?:boolean;previous:PreviousTotals;who:string;money:(value:number)=>string}) {
  if(change.kind==='sin-anterior')return <span className="p-sub">Sin semana anterior</span>;
  if(change.kind==='sin-base')return <NoBasePill previous={previous} who={who}/>;
  if(change.kind==='muy-grande')return <span className="p-sub">Sin base de comparación</span>;
  if(change.kind==='pesos') {
    const diff=Math.round(change.diff);
    return <><TipChip className={`p-chip ${diff===0?'p-n':diff>0?'p-g':'p-r'}`} tip={profitChangeSentence(change.current,change.previous,money)}>{diff===0?'Igual que la semana anterior':`${signedMoney(diff,money)} vs semana anterior`}</TipChip><span className="p-cmp-kpiNote">{previousWeekNote(change.previous,money)}</span></>;
  }
  const good=inverse?change.value<0:change.value>0;
  return <span className={`p-chip ${Math.abs(change.value)<1?'p-n':good?'p-g':'p-r'}`}>{change.value>0?'+':''}{Math.round(change.value)}% vs semana anterior</span>;
}
// Margen: diferencia en puntos, solo con base para comparar.
function MarginDelta({base,current,previous,previousTotals,who}:{base:ComparisonBase;current:number;previous:number|undefined;previousTotals:PreviousTotals;who:string}) {
  if(base==='cargando'||previous===undefined)return <span className="p-sub">Sin semana anterior</span>;
  if(base==='no')return <NoBasePill previous={previousTotals} who={who}/>;
  const delta=current-previous;
  return <span className={`p-chip ${Math.abs(delta)<0.5?'p-n':delta>0?'p-g':'p-r'}`}>{delta>0?'+':''}{delta.toFixed(1).replace('.',',')} pts</span>;
}

async function getJson<T>(url:string):Promise<T|null> {
  const response=await fetch(url,{cache:'no-store'});
  return response.ok?await response.json() as T:null;
}

export default function WeeklySummary({money,storeName,settings,onNavigate}:{money:(value:number)=>string;storeName:string;settings:AlertSettings;onNavigate:(section:string)=>void}) {
  const [offset,setOffset]=useState(0);
  const week=useMemo(()=>completedWeek(offset),[offset]);
  const previousWeek=useMemo(()=>completedWeek(offset+1),[offset]);
  const [data,setData]=useState<{current:WeekDashboard|null;previous:WeekDashboard|null;products:WeekProduct[];stockLinks:StockLink[];meta:MetaCampaignInput[]}|null>(null);
  const [error,setError]=useState(false);
  const [share,setShare]=useState<ShareContent|null>(null);
  // Historial completo para récords y rachas: se pide una sola vez.
  const [history,setHistory]=useState<SalesDay[]>([]);
  useEffect(()=>{getJson<{days:SalesDay[]}>('/api/insights/records').then(data=>{if(data?.days)setHistory(data.days);}).catch(()=>undefined);},[]);

  useEffect(()=>{
    let cancelled=false;
    const query=(range:Week)=>`start=${range.start}&end=${range.end}`;
    void Promise.resolve().then(()=>{if(!cancelled){setData(null);setError(false);}});
    Promise.all([getJson<WeekDashboard>(`/api/dashboard?${query(week)}`),getJson<WeekDashboard>(`/api/dashboard?${query(previousWeek)}`),getJson<WeekProduct[]|{products?:WeekProduct[];rows?:WeekProduct[];stockLinks?:StockLink[]}>(`/api/products/analytics?${query(week)}`),getJson<{campaigns?:MetaCampaignInput[]}>(`/api/ads?${query(week)}`)])
      .then(([current,previous,products,ads])=>{
        if(cancelled)return;
        if(!current){setError(true);return;}
        const productRows=Array.isArray(products)?products:products?.rows||products?.products||[];
        setData({current,previous,products:productRows.filter(row=>!row.rentia_archived),stockLinks:Array.isArray(products)?[]:products?.stockLinks||[],meta:ads?.campaigns||[]});
      }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[week,previousWeek]);

  const label=weekLabel(week);
  const view=useMemo(()=>{
    if(!data?.current)return null;
    const {current,previous}=data,m=current.metrics,p=previous?.metrics;
    const margins=campaignMargins(current);
    const campaigns=campaignProfits({meta:m.adSpendComparable?data.meta:[],mercadolibre:m.meliAdsComparable?current.meliAds?.campaigns||[]:[],tiktok:m.tiktokAdsComparable?current.tiktokAds?.campaigns||[]:[],google:m.googleAdsComparable?current.googleAds?.campaigns||[]:[],metaMargin:margins.meta,meliMargin:margins.mercadolibre});
    const metrics={revenue:m.totalRevenue,profit:m.profit,margin:m.margin,orders:m.totalOrders};
    const previousMetrics=p?{revenue:p.totalRevenue,profit:p.profit,margin:p.margin,orders:p.totalOrders}:null;
    const alerts=buildAlerts({metrics:{...metrics,margin:m.margin},previous:previousMetrics&&p?{...previousMetrics,margin:p.margin}:null,quality:current.quality,adsConnected:current.ads.connected,syncError:current.sync?.status==='error',products:sharedStockRows(data.products,data.stockLinks),missingCosts:0,campaigns,settings,money});
    const wins=[...recordAchievements(history,week,money),...achievements({...metrics,reportedRoas:m.reportedRoas,adSpend:m.adSpend},previousMetrics,current.timeline,money)];
    // Los siete días de la semana, con cero en los días sin ventas, para dibujar la curva completa.
    const byDate=new Map(current.timeline.map(day=>[day.date,day.storeRevenue+day.externalRevenue]));
    const series=Array.from({length:7},(_,index)=>byDate.get(new Date(Date.parse(`${week.start}T00:00:00Z`)+index*DAY).toISOString().slice(0,10))||0);
    // Los siete días en el gráfico (los que no tuvieron movimiento, en cero), con la ganancia del día
    // después de publicidad y gastos fijos: los días con pérdida bajan de $ 0.
    const days=fillDays<WeekDashboard['timeline'][number]>(current.timeline,week,date=>({date,storeRevenue:0,externalRevenue:0,profit:0})).map(day=>({date:day.date,label:shortDay.format(new Date(`${day.date}T00:00:00Z`)),detail:longDay.format(new Date(`${day.date}T00:00:00Z`)),revenue:day.storeRevenue+day.externalRevenue,profit:day.profit,adsDeducted:day.adsDeducted||0,fixedCosts:day.fixedCosts||0}));
    const best=current.timeline.reduce<typeof current.timeline[number]|null>((top,day)=>!top||day.storeRevenue+day.externalRevenue>top.storeRevenue+top.externalRevenue?day:top,null);
    const topProducts=[...data.products].filter(row=>row.units_sold>0).sort((a,b)=>b.profit-a.profit).slice(0,3);
    const previousTotals=p?{totalOrders:p.totalOrders,totalRevenue:p.totalRevenue}:null,base=comparisonBase(previousTotals);
    const revenueChange=relativeChange(m.totalRevenue,p?.totalRevenue,base);
    const losing=campaigns.filter(row=>row.verdict==='pierde');
    const winning=[...campaigns].filter(row=>row.verdict==='gana').sort((a,b)=>(b.profit||0)-(a.profit||0));
    const story=[
      // Si la semana dio pérdida se dice con palabras ("perdiste $ X"), en rojo, y cuánto fue la anterior.
      weekStoryLead({revenue:m.totalRevenue,orders:m.totalOrders,profit:m.profit,margin:m.margin,revenueChange:revenueChange.kind==='porcentaje'?revenueChange.value:null,previousProfit:p?p.profit:null,money}),
      best&&best.storeRevenue+best.externalRevenue>0?`Tu mejor día fue el ${shortDay.format(new Date(`${best.date}T00:00:00Z`))}, con ${money(best.storeRevenue+best.externalRevenue)}.`:'',
      topProducts[0]?`El producto que más ganancia dejó fue ${topProducts[0].product_name}: ${money(topProducts[0].profit)} antes de publicidad.`:'',
      losing[0]?`Ojo: la campaña ${losing[0].name} perdió ${money(Math.abs(losing[0].profit||0))} estimados.`:winning[0]?`La campaña ${winning[0].name} dejó ${money(winning[0].profit||0)} de ganancia estimada.`:'',
    ].filter(Boolean).map(line=>typeof line==='string'?[{text:line}]:line);
    return {m,p,base,previousTotals,campaigns,alerts,wins,days,topProducts,losing,winning,story,series};
  },[data,settings,money,history,week]);

  // Sin montos: crecimiento solo con base y sin pérdidas de por medio (lib/period-compare shareGrowth).
  // Semana sin ventas: el margen no existe ("—", no se muestra) y no hay crecimientos de "-100%".
  const shareWeek=()=>{if(!view)return;const {m,p,base}=view;const profitGrowth=shareGrowth(m.profit,p?.profit,base),noSales=!m.totalOrders,margin=noSales?'—':`${m.margin.toFixed(1).replace('.',',')}%`;setShare({eyebrow:'Resumen semanal',title:'Mi semana en números',period:`Semana del ${label}`,series:view.series,
    notice:noSales?'No hubo ventas esta semana.':base==='no'?(p&&!p.totalOrders?'No mostramos crecimiento porque la semana anterior no tuvo ventas.':'No mostramos crecimiento porque la semana anterior tuvo muy pocas ventas.'):base==='si'&&!profitGrowth&&(m.profit<0||Number(p?.profit||0)<0)?'No mostramos el crecimiento de la ganancia porque una de las dos semanas dio pérdida.':undefined,stats:[
    {label:'Facturación',value:money(m.totalRevenue),privateValue:shareGrowth(m.totalRevenue,p?.totalRevenue,base)},
    {label:'Ganancia',value:money(m.profit),privateValue:profitGrowth},
    {label:'Margen real',value:margin,privateValue:margin},
    {label:'Órdenes',value:m.totalOrders.toLocaleString('es-AR'),privateValue:shareGrowth(m.totalOrders,p?.totalOrders,base)||m.totalOrders.toLocaleString('es-AR')},
  ]});};

  return <>
    <div className="p-head"><div><div className="p-eyebrow">RESUMEN SEMANAL</div><h1>Semana del <em>{label}</em></h1><p>Lo más importante de la semana en un minuto: cuánto vendiste, cuánto ganaste y qué conviene revisar.</p></div>
      <div className="p-actions">
        <div className="p-weekNav"><button type="button" className="p-iconBtn" onClick={()=>setOffset(value=>value+1)} aria-label="Semana anterior"><ChevronLeft className="p-i" aria-hidden="true"/></button><button type="button" className="p-iconBtn" onClick={()=>setOffset(value=>Math.max(0,value-1))} disabled={offset===0} aria-label="Semana siguiente"><ChevronRight className="p-i" aria-hidden="true"/></button></div>
        <button type="button" className="p-btn p-primary" onClick={shareWeek} disabled={!view}><Share2 className="p-i" aria-hidden="true"/>Compartir</button>
      </div>
    </div>
    {error?<div className="p-empty" role="alert">No pudimos cargar la semana. <button type="button" className="p-btn p-small" onClick={()=>setOffset(value=>value)}>Reintentar</button></div>
    :!view?<div className="p-empty" role="status">Preparando el resumen…</div>
    :<>
      <TaxCompactNotice setup={(data?.current as {taxSetup?:TaxSetupView}|null|undefined)?.taxSetup} profit={view.m.profit} periodText="de la semana" money={money}/>
      <div className="p-card p-reveal p-weekStory"><span className="p-eyebrowS">EN POCAS PALABRAS</span>{view.story.map((parts,index)=><p key={index}>{parts.map((part,at)=>part.tone==='perdida'?<span key={at} className="p-cmp-loss">{part.text}</span>:part.text)}</p>)}</div>
      <div className="p-grid p-g4 p-cmp-weekKpis" style={{marginBottom:16}}>
        {(()=>{const {m,p,base,previousTotals}=view,who=`La semana anterior (${weekLabel(previousWeek)})`;
          const cards=weekCards(m,p,base,money);
          return cards.map((card,index)=>{const tip=!card.quiet&&(card.change?card.change.kind==='sin-base'||card.change.kind==='pesos':base==='no');
            return <div key={card.hero?'ganancia':card.title} className={`p-card p-kpi p-reveal ${card.hero?'p-hero':''} ${card.hero&&card.negative?'p-heroNeg':''} ${tip?'p-cmp-host':''}`} style={{'--i':index} as React.CSSProperties}><small><span className="p-kpiLabel">{card.title}</span></small><b className={`p-mono ${card.negative?'p-neg':''}`}>{card.value}</b>{card.quiet?card.note?<span className="p-cmp-noSales">{card.note}</span>:null:card.change?<Delta change={card.change} inverse={card.inverse} previous={previousTotals} who={who} money={money}/>:<MarginDelta base={base} current={m.margin} previous={p?.margin} previousTotals={previousTotals} who={who}/>}</div>;});})()}
      </div>
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">DÍA POR DÍA</span><h3>Facturación y ganancia</h3><span className="p-sub">Ganancia después de publicidad y gastos fijos</span></div></div>{view.days.some(day=>day.revenue>0||Math.round(day.profit)!==0)?<>
          <RpChart data={view.days} valueKey="revenue" secondKey="profit" type="bar" color="#3b8cff" secondColor="#21d4c2" height={220} format={value=>money(value)} name="Facturación" secondName="Ganancia" legend lossLabel="Día con pérdida" tipNote={point=>profitNote({revenue:Number(point.revenue),profit:Number(point.profit),adsDeducted:Number(point.adsDeducted),fixedCosts:Number(point.fixedCosts)})}/>
          {view.days.some(day=>Math.round(day.profit)<0)&&<div className="p-gc-lossRow">Días con pérdida:{view.days.filter(day=>Math.round(day.profit)<0).map(day=><span key={day.label} className="p-chip p-r">{day.label} · {money(day.profit)}</span>)}</div>}
        </>:<div className="p-empty">Sin ventas esta semana.</div>}</div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PRODUCTOS</span><h3>Los que más ganancia dejaron</h3><span className="p-sub">Antes de publicidad</span></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('productos')}>Ver productos</button></div>
          {view.topProducts.length?<ol className="p-weekList p-cmp-weekRows">{view.topProducts.map(row=><li key={row.product_name}><span title={row.product_name}>{row.product_name}</span><small className="p-sub">{row.units_sold} u.</small><b className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit)}</b></li>)}</ol>:<div className="p-empty">Sin productos vendidos esta semana.</div>}
        </div>
      </div>
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PUBLICIDAD</span><h3>Campañas de la semana</h3></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('publicidad')}>Ver campañas</button></div>
          {view.campaigns.length?<ul className="p-weekList p-cmp-weekRows">{[...view.losing.slice(0,2),...view.winning.slice(0,2)].map(row=><li key={row.key}><span title={row.name}>{row.name}</span><span className={`p-chip ${row.verdict==='gana'?'p-g':'p-r'}`}>{row.verdict==='gana'?'Gana':'Pierde'}</span><b className={`p-mono ${(row.profit||0)<0?'p-neg':'p-pos'}`}>{money(row.profit||0)}</b></li>)}{!view.losing.length&&!view.winning.length&&<li><span className="p-sub">Las campañas estuvieron en equilibrio o falta el margen para estimarlas.</span></li>}</ul>:<div className="p-empty">Sin inversión publicitaria esta semana.</div>}
        </div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PARA REVISAR</span><h3>Alertas de la semana</h3></div></div>
          {view.alerts.filter(alert=>alert.kind!=='info').length?<ul className="p-weekList p-cmp-weekAlerts">{view.alerts.filter(alert=>alert.kind!=='info').slice(0,4).map(alert=><li key={alert.id}><span>{alert.title}</span><button type="button" className="p-btn p-small" onClick={()=>onNavigate(alert.section)}>{alert.action}</button></li>)}</ul>:<div className="p-empty">Nada urgente esta semana.</div>}
        </div>
      </div>
      {view.topProducts[0]&&view.topProducts[0].profit>0&&(()=>{const star=view.topProducts[0];return <div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">PRODUCTO ESTRELLA</span><h3>El que más ganancia dejó</h3></div><button type="button" className="p-btn p-small" onClick={()=>setShare({eyebrow:'Producto estrella de la semana',title:star.product_name,value:money(star.profit),privateValue:`${star.units_sold.toLocaleString('es-AR')} vendidos`,period:`Semana del ${label}`,image:star.image_url?`/api/products/image?provider=${encodeURIComponent(star.provider)}&product=${encodeURIComponent(star.external_product_id)}`:null})}><Share2 className="p-i" aria-hidden="true"/>Compartir</button></div>
        <div className="p-starProduct">{star.image_url?<img src={star.image_url} alt=""/>:<span/>}<div><b>{star.product_name}</b><p className="p-sub" style={{margin:'4px 0 0'}}>{star.units_sold.toLocaleString('es-AR')} vendidos · {money(star.profit)} de ganancia antes de publicidad</p></div></div></div>;})()}
      <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">LOGROS</span><h3>Para compartir</h3><span className="p-sub">Elegí uno y generá una imagen. Por defecto no muestra montos.</span></div></div>
        {view.wins.length?<div className="p-grid p-g3">{view.wins.map(win=><div key={win.id} className="p-win p-achievement"><small>{win.title}</small><b className="p-mono">{win.value}</b><span className="p-sub">{win.detail}</span><button type="button" className="p-btn p-small" onClick={()=>setShare({eyebrow:'Logro de la semana',title:win.title,value:win.value,privateValue:win.privateValue,period:`Semana del ${label}`,series:view.series})}><Share2 className="p-i" aria-hidden="true"/>Compartir</button></div>)}</div>:<div className="p-empty">Esta semana no hubo logros destacados. ¡La próxima seguro!</div>}
      </div>
      <div className="p-note" style={{marginTop:16}}>¿Querés recibir este resumen por email cada lunes? Activalo en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('acciones')}>Acciones → Cuándo avisarte</button>.</div>
    </>}
    {share&&<ShareDialog content={share} storeName={storeName} onClose={()=>setShare(null)}/>}
  </>;
}
