'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react';
import RpChart from './rp-chart';
import ShareDialog, { type ShareContent } from './share-card';
import { achievements } from '../../lib/achievements';
import { buildAlerts, type AlertSettings } from '../../lib/alerts';
import type { StockLink } from '../../lib/inventory-plan';
import { sharedStockRows } from '../../lib/stock-packs';
import { campaignMargins, campaignProfits, type CampaignProfitRow, type MeliCampaignInput, type MetaCampaignInput, type TiktokCampaignInput, type GoogleAdsCampaignInput } from '../../lib/campaign-profit';
import { recordAchievements, type SalesDay } from '../../lib/records';
import { comparisonBase, relativeChange, shareGrowth, type ComparisonBase, type PeriodChange } from '../../lib/period-compare';
import { pointsText, previousWeekNote, profitChangeSentence, signedMoney, weekCards, weekStoryLead } from '../../lib/week-compare';
import { ONGOING, panelWeek, weekAccount, weekAlerts, weekBefore, weekCampaigns, type AccountStep, type Week } from '../../lib/week-view';
import { splitCampaignNames } from '../../lib/plain-labels';
import '../../app/panel/area-semana.css';
import { NoBasePill, TipChip } from './compare-pill';
import { argentinaToday, fillDays, profitNote } from '../../lib/chart-series';
import { TaxCompactNotice } from './tax-notice';
import type { TaxSetupView } from '../../lib/tax-setup';

type WeekMetrics={revenue:number;totalRevenue:number;profit:number;profitBeforeAds:number;margin:number;marginBeforeFixed?:number;fixedCosts?:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;refundLoss?:number;externalRevenue?:number;orders:number;totalOrders:number;totalAdSpend?:number;adSpend:number;reportedRoas:number;totalAov:number;adSpendComparable:boolean;meliAdsComparable?:boolean;tiktokAdsComparable?:boolean;googleAdsComparable?:boolean};
type WeekDashboard={metrics:WeekMetrics;timeline:Array<{date:string;storeRevenue:number;externalRevenue:number;profit:number;adsDeducted?:number;fixedCosts?:number}>;channels:Array<{provider:string;revenue:number;orders:number;completeOrders:number;profit:number|null;profitBeforeAds?:number|null}>;quality:{completeOrders:number;totalOrders:number};ads:{connected:boolean};meliAds?:{connected:boolean;campaigns:MeliCampaignInput[]};tiktokAds?:{connected:boolean;campaigns:TiktokCampaignInput[]};googleAds?:{connected:boolean;campaigns:GoogleAdsCampaignInput[]};sync:{status:string}|null};
type WeekProduct={variant_id:number;sales_per_day:number;product_name:string;units_sold:number;profit:number;stock:number|null;days_stock:number|null;rentia_archived:number;image_url:string|null;provider:string;external_product_id:string};

const dayMonth=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDay=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',timeZone:'UTC'});
const longDay=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const weekdayDay=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',timeZone:'UTC'});
const dayName=(date:string)=>weekdayDay.format(new Date(`${date}T00:00:00Z`)).replace(',','');
const weekLabel=(week:Week)=>week.start===week.end?dayMonth.format(new Date(`${week.end}T00:00:00Z`)):`${week.start.slice(0,7)===week.end.slice(0,7)?dayMonth.format(new Date(`${week.start}T00:00:00Z`)).replace(/ de \w+$/,''):dayMonth.format(new Date(`${week.start}T00:00:00Z`))} al ${dayMonth.format(new Date(`${week.end}T00:00:00Z`))}`;
// Igual que el tablero (lib/period-compare): con menos de 5 ventas en la semana anterior no se compara
// en porcentaje, y si alguna de las dos semanas dio pérdida la ganancia se compara en pesos.
type PreviousTotals={totalOrders:number;totalRevenue:number}|null;
function Delta({change,neutral=false,previous,who,money,ongoing}:{change:PeriodChange;neutral?:boolean;previous:PreviousTotals;who:string;money:(value:number)=>string;ongoing:boolean}) {
  if(change.kind==='sin-anterior')return <span className="p-sub">Sin semana anterior</span>;
  if(change.kind==='sin-base')return <NoBasePill previous={previous} who={who}/>;
  if(change.kind==='muy-grande')return <span className="p-sub">Sin base de comparación</span>;
  if(change.kind==='pesos') {
    const diff=Math.round(change.diff),amount=signedMoney(diff,money);
    return <><TipChip className={`p-chip ${diff===0?'p-n':diff>0?'p-g':'p-r'}`} tip={profitChangeSentence(change.current,change.previous,money,ongoing)}>{diff===0?(ongoing?'Igual que en los mismos días':'Igual que la semana anterior'):ongoing?`${amount} vs mismos días`:`${amount} vs semana anterior`}</TipChip><span className="p-cmp-kpiNote">{previousWeekNote(change.previous,money,ongoing)}</span></>;
  }
  const value=`${change.value>0?'+':''}${Math.round(change.value)}%`;
  // Gastar más o menos en publicidad no es bueno ni malo por sí solo: va en gris.
  return <span className={`p-chip ${neutral||Math.abs(change.value)<1?'p-n':change.value>0?'p-g':'p-r'}`}>{ongoing?`${value} vs mismos días`:`${value} vs semana anterior`}</span>;
}
// Margen: diferencia en puntos, solo con base para comparar.
function MarginDelta({base,current,previous,previousTotals,who,ongoing}:{base:ComparisonBase;current:number;previous:number|undefined;previousTotals:PreviousTotals;who:string;ongoing:boolean}) {
  if(base==='cargando'||previous===undefined)return <span className="p-sub">Sin semana anterior</span>;
  if(base==='no')return <NoBasePill previous={previousTotals} who={who}/>;
  const delta=current-previous,points=pointsText(delta);
  return <span className={`p-chip ${Math.abs(delta)<0.5?'p-n':delta>0?'p-g':'p-r'}`}>{ongoing?`${points} que en los mismos días`:`${points} que la semana anterior`}</span>;
}

const STEP_LABEL:Record<AccountStep['key'],string>={productos:'Costo de los productos',envios:'Envíos',comisiones:'Comisiones',impuestos:'Impuestos',devoluciones:'Devoluciones',otros:'Otros costos',anuncios:'Anuncios',fijos:'Gastos fijos'};
// A dónde se fue la plata: lo vendido, cada costo y lo que quedó. La barra es la parte de cada $ 100 vendidos.
function WeekAccount({metrics,money}:{metrics:WeekMetrics;money:(value:number)=>string}) {
  const {sold,steps,left,external}=weekAccount(metrics),loss=Math.round(left)<0;
  if(!steps.length)return null;
  const top=Math.max(1,sold,...steps.map(step=>Math.abs(step.amount)));
  return <div className="p-card p-reveal p-sem-account">
    <div className="p-cardHead"><div><span className="p-eyebrowS">A DÓNDE SE FUE LA PLATA</span><h3>{loss?'De lo que vendiste a lo que perdiste':'De lo que vendiste a lo que te quedó'}</h3></div></div>
    <ul>
      <li className="p-sem-total"><span>Vendiste</span><i/><b className="p-mono">{money(sold)}</b><small/></li>
      {steps.map(step=><li key={step.key}><span>{STEP_LABEL[step.key]}</span><i><em style={{width:`${Math.abs(step.amount)/top*100}%`}}/></i><b className="p-mono">{step.amount<0?money(Math.abs(step.amount)):`−${money(step.amount)}`}</b><small className="p-sub">{step.per100===null?'':`${Math.round(step.per100)} de cada $ 100`}</small></li>)}
      <li className={`p-sem-total ${loss?'p-sem-loss':'p-sem-gain'}`}><span>{loss?'Perdiste':'Te quedó'}</span><i/><b className="p-mono">{money(Math.abs(left))}</b><small/></li>
    </ul>
    {external>0&&<p className="p-sub p-sem-foot">{`Aparte facturaste ${money(external)} que cargaste a mano: no entran en la cuenta porque no sabemos sus costos.`}</p>}
  </div>;
}

const VERDICT:Record<CampaignProfitRow['verdict'],[string,string]>={gana:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r'],'sin-margen':['Falta margen','p-n']};
const MAX_CAMPAIGNS=5;

async function getJson<T>(url:string):Promise<T|null> {
  const response=await fetch(url,{cache:'no-store'});
  return response.ok?await response.json() as T:null;
}

export default function WeeklySummary({money,storeName,settings,offset,onOffset,onNavigate}:{money:(value:number)=>string;storeName:string;settings:AlertSettings;offset:number;onOffset:(offset:number)=>void;onNavigate:(section:string,week?:Week)=>void}) {
  const ongoing=offset===ONGOING;
  const week=useMemo(()=>panelWeek(offset),[offset]);
  const previousWeek=useMemo(()=>weekBefore(week),[week]);
  const [attempt,setAttempt]=useState(0);
  // Los botones abren la sección con las fechas de esta semana, no con las que estaban elegidas en el panel.
  const openWeek=(section:string)=>onNavigate(section,week);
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
  },[week,previousWeek,attempt]);

  const label=weekLabel(week);
  const view=useMemo(()=>{
    if(!data?.current)return null;
    const {current,previous}=data,m=current.metrics,p=previous?.metrics;
    const margins=campaignMargins(current);
    const campaigns=campaignProfits({meta:m.adSpendComparable?data.meta:[],mercadolibre:m.meliAdsComparable?current.meliAds?.campaigns||[]:[],tiktok:m.tiktokAdsComparable?current.tiktokAds?.campaigns||[]:[],google:m.googleAdsComparable?current.googleAds?.campaigns||[]:[],metaMargin:margins.meta,meliMargin:margins.mercadolibre});
    const metrics={revenue:m.totalRevenue,profit:m.profit,margin:m.margin,orders:m.totalOrders};
    const previousMetrics=p?{revenue:p.totalRevenue,profit:p.profit,margin:p.margin,orders:p.totalOrders}:null;
    const alerts=weekAlerts(buildAlerts({metrics:{...metrics,margin:m.margin},previous:previousMetrics&&p?{...previousMetrics,margin:p.margin}:null,quality:current.quality,adsConnected:current.ads.connected,syncError:current.sync?.status==='error',products:sharedStockRows(data.products,data.stockLinks),missingCosts:0,campaigns,settings,money}),current.quality,offset);
    // Una semana a medias todavía no tiene logros.
    const wins=ongoing?[]:[...recordAchievements(history,week,money),...achievements({...metrics,reportedRoas:m.reportedRoas,adSpend:m.adSpend},previousMetrics,current.timeline,money)];
    // Los siete días en el gráfico (los que no tuvieron movimiento, en cero), con la ganancia del día
    // después de publicidad y gastos fijos: los días con pérdida bajan de $ 0.
    const days=fillDays<WeekDashboard['timeline'][number]>(current.timeline,week,date=>({date,storeRevenue:0,externalRevenue:0,profit:0})).map(day=>({date:day.date,label:shortDay.format(new Date(`${day.date}T00:00:00Z`)),detail:longDay.format(new Date(`${day.date}T00:00:00Z`)),revenue:day.storeRevenue+day.externalRevenue,profit:day.profit,adsDeducted:day.adsDeducted||0,fixedCosts:day.fixedCosts||0}));
    const series=days.map(day=>day.revenue);
    const best=current.timeline.reduce<typeof current.timeline[number]|null>((top,day)=>!top||day.storeRevenue+day.externalRevenue>top.storeRevenue+top.externalRevenue?day:top,null);
    const topProducts=[...data.products].filter(row=>row.units_sold>0).sort((a,b)=>b.profit-a.profit).slice(0,3);
    const previousTotals=p?{totalOrders:p.totalOrders,totalRevenue:p.totalRevenue}:null,base=comparisonBase(previousTotals);
    const revenueChange=relativeChange(m.totalRevenue,p?.totalRevenue,base);
    const spent=weekCampaigns(campaigns),biggest=spent[0],lead=biggest&&biggest.profit!==null?Math.round(biggest.profit):null;
    const story=[
      // Si la semana dio pérdida se dice con palabras ("perdiste $ X"), en rojo, y cuánto fue la anterior.
      weekStoryLead({revenue:m.totalRevenue,orders:m.totalOrders,profit:m.profit,margin:m.margin,revenueChange:revenueChange.kind==='porcentaje'?revenueChange.value:null,previousProfit:p?p.profit:null,money,ongoing}),
      best&&best.storeRevenue+best.externalRevenue>0?`Tu mejor día fue el ${dayName(best.date)}, con ${money(best.storeRevenue+best.externalRevenue)}.`:'',
      lead===null?'':lead<0?`En la campaña ${biggest.name} gastaste ${money(biggest.spend)} y perdiste ${money(-lead)} estimados.`:`En la campaña ${biggest.name} gastaste ${money(biggest.spend)} y te dejó ${money(lead)} estimados.`,
    ].filter(Boolean).map(line=>typeof line==='string'?[{text:line}]:line);
    const names=splitCampaignNames(spent.map(row=>row.name));
    return {m,p,base,previousTotals,spent,names,alerts,wins,days,topProducts,story,series};
  },[data,settings,money,history,week,offset,ongoing]);

  // Sin montos: crecimiento solo con base y sin pérdidas de por medio (lib/period-compare shareGrowth).
  // Semana sin ventas: el margen no existe ("—", no se muestra) y no hay crecimientos de "-100%".
  const shareWeek=()=>{if(!view)return;const {m,p,base}=view;const profitGrowth=shareGrowth(m.profit,p?.profit,base),noSales=!m.totalOrders,margin=noSales?'—':`${m.margin.toFixed(1).replace('.',',')}%`;setShare({eyebrow:'Resumen semanal',title:'Mi semana en números',period:`Semana del ${label}`,series:view.series,
    notice:noSales?'No hubo ventas esta semana.':base==='no'?(p&&!p.totalOrders?'No mostramos crecimiento porque la semana anterior no tuvo ventas.':'No mostramos crecimiento porque la semana anterior tuvo muy pocas ventas.'):base==='si'&&!profitGrowth&&(m.profit<0||Number(p?.profit||0)<0)?'No mostramos el crecimiento de la ganancia porque una de las dos semanas dio pérdida.':undefined,stats:[
    {label:'Facturación',value:money(m.totalRevenue),privateValue:shareGrowth(m.totalRevenue,p?.totalRevenue,base)},
    {label:'Ganancia',value:money(m.profit),privateValue:profitGrowth},
    {label:'Margen real',value:margin,privateValue:margin},
    {label:'Órdenes',value:m.totalOrders.toLocaleString('es-AR'),privateValue:shareGrowth(m.totalOrders,p?.totalOrders,base)||m.totalOrders.toLocaleString('es-AR')},
  ]});};

  // Hoy no cuenta como día con pérdida: ya carga los gastos de todo el día y las ventas siguen entrando.
  const star=view?.topProducts[0]||null;
  const today=ongoing?argentinaToday():'',lossDays=(view?.days||[]).filter(day=>Math.round(day.profit)<0&&day.date!==today);

  return <>
    <div className="p-head"><div><div className="p-eyebrow">RESUMEN SEMANAL</div>{ongoing?<h1><span>Esta semana, hasta hoy</span></h1>:<h1>Semana del <em>{label}</em></h1>}<p>{ongoing?'Lo que va de la semana, comparado con los mismos días de la anterior. Hoy todavía no terminó.':'Lo más importante de la semana en un minuto: cuánto vendiste, cuánto ganaste y qué conviene revisar.'}</p></div>
      <div className="p-actions">
        <div className="p-tabs p-sem-tabs" role="group" aria-label="Qué semana ver"><button type="button" className={ongoing?'p-on':undefined} aria-pressed={ongoing} onClick={()=>onOffset(ONGOING)}>Esta semana</button><button type="button" className={offset===0?'p-on':undefined} aria-pressed={offset===0} onClick={()=>onOffset(0)}>Semana pasada</button></div>
        <div className="p-weekNav"><button type="button" className="p-iconBtn" onClick={()=>onOffset(offset+1)} aria-label="Semana anterior"><ChevronLeft className="p-i" aria-hidden="true"/></button><button type="button" className="p-iconBtn" onClick={()=>onOffset(Math.max(ONGOING,offset-1))} disabled={ongoing} aria-label="Semana siguiente"><ChevronRight className="p-i" aria-hidden="true"/></button></div>
        <button type="button" className="p-btn p-primary" onClick={shareWeek} disabled={!view}><Share2 className="p-i" aria-hidden="true"/>Compartir</button>
      </div>
    </div>
    {error?<div className="p-empty" role="alert">No pudimos cargar la semana. <button type="button" className="p-btn p-small" onClick={()=>setAttempt(value=>value+1)}>Reintentar</button></div>
    :!view?<div className="p-empty" role="status">Preparando el resumen…</div>
    :<>
      <TaxCompactNotice setup={(data?.current as {taxSetup?:TaxSetupView}|null|undefined)?.taxSetup} profit={view.m.profit} periodText="de la semana" money={money}/>
      <div className="p-card p-reveal p-weekStory"><span className="p-eyebrowS">EN POCAS PALABRAS</span>{view.story.map((parts,index)=><p key={index}>{parts.map((part,at)=>part.tone==='perdida'?<span key={at} className="p-cmp-loss">{part.text}</span>:part.text)}</p>)}</div>
      <div className="p-grid p-g4 p-cmp-weekKpis" style={{marginBottom:16}}>
        {(()=>{const {m,p,base,previousTotals}=view,who=ongoing?`El mismo tramo de la semana anterior (${weekLabel(previousWeek)})`:`La semana anterior (${weekLabel(previousWeek)})`;
          const cards=weekCards(m,p,base,money);
          return cards.map((card,index)=>{const tip=!card.quiet&&(card.change?card.change.kind==='sin-base'||card.change.kind==='pesos':base==='no');
            return <div key={card.hero?'ganancia':card.title} className={`p-card p-kpi p-reveal ${card.hero?'p-hero':''} ${card.hero&&card.negative?'p-heroNeg':''} ${tip?'p-cmp-host':''}`} style={{'--i':index} as React.CSSProperties}><small><span className="p-kpiLabel">{card.title}</span></small><b className={`p-mono ${card.negative?'p-neg':''}`}>{card.value}</b>{card.quiet?card.note?<span className="p-cmp-noSales">{card.note}</span>:null:card.change?<Delta change={card.change} neutral={card.neutral} previous={previousTotals} who={who} money={money} ongoing={ongoing}/>:<MarginDelta base={base} current={m.margin} previous={p?.margin} previousTotals={previousTotals} who={who} ongoing={ongoing}/>}</div>;});})()}
      </div>
      <WeekAccount metrics={view.m} money={money}/>
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">DÍA POR DÍA</span><h3>Facturación y ganancia</h3><span className="p-sub">Ganancia después de publicidad y gastos fijos</span></div></div>{view.days.some(day=>day.revenue>0||Math.round(day.profit)!==0)?<>
          <RpChart data={view.days} valueKey="revenue" secondKey="profit" type="bar" color="#3b8cff" secondColor="#21d4c2" height={220} format={value=>money(value)} name="Facturación" secondName="Ganancia" legend lossLabel="Día con pérdida" tipNote={point=>profitNote({revenue:Number(point.revenue),profit:Number(point.profit),adsDeducted:Number(point.adsDeducted),fixedCosts:Number(point.fixedCosts)})}/>
          {lossDays.length>0&&<div className="p-gc-lossRow">Días con pérdida:{lossDays.map(day=><span key={dayName(day.date)} className="p-chip p-r">{dayName(day.date)} · {money(day.profit)}</span>)}</div>}
        </>:<div className="p-empty">Sin ventas esta semana.</div>}</div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PRODUCTOS</span><h3>{view.topProducts.length===1?'El que más ganancia dejó':'Los que más ganancia dejaron'}</h3><span className="p-sub">Antes de publicidad</span></div><button type="button" className="p-btn p-small" onClick={()=>openWeek('productos')}>Ver productos</button></div>
          {star?<>
            <div className="p-starProduct">{star.image_url?<img src={star.image_url} alt=""/>:<span/>}<div><b translate="no">{star.product_name}</b><p className="p-sub">{star.units_sold===1?'1 vendido':`${star.units_sold.toLocaleString('es-AR')} vendidos`}</p><b className={`p-mono p-sem-star ${star.profit<0?'p-neg':'p-pos'}`}>{money(star.profit)}</b></div>
              {star.profit>0&&<button type="button" className="p-btn p-small" onClick={()=>setShare({eyebrow:'Producto estrella de la semana',title:star.product_name,value:money(star.profit),privateValue:`${star.units_sold.toLocaleString('es-AR')} vendidos`,period:`Semana del ${label}`,image:star.image_url?`/api/products/image?provider=${encodeURIComponent(star.provider)}&product=${encodeURIComponent(star.external_product_id)}`:null})}><Share2 className="p-i" aria-hidden="true"/>Compartir</button>}</div>
            {view.topProducts.length>1&&<ol className="p-weekList p-cmp-weekRows p-sem-rest">{view.topProducts.slice(1).map(row=><li key={row.variant_id}><span title={row.product_name} translate="no">{row.product_name}</span><small className="p-sub">{row.units_sold} u.</small><b className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit)}</b></li>)}</ol>}
          </>:<div className="p-empty">Sin productos vendidos esta semana.</div>}
        </div>
      </div>
      <div className={view.alerts.length?'p-grid p-g2':undefined} style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PUBLICIDAD</span><h3>Campañas de la semana</h3>{view.spent.length>0&&<span className="p-sub">Estimado con las ventas que se anota cada plataforma</span>}</div><button type="button" className="p-btn p-small" onClick={()=>openWeek('publicidad:ganancia')}>Ver campañas</button></div>
          {view.spent.length?<><ul className="p-weekList p-sem-ads">{view.spent.slice(0,MAX_CAMPAIGNS).map((row,index)=>{const [chip,tone]=VERDICT[row.verdict];return <li key={row.key}>
            <div title={row.name}><b translate="no">{view.names.rows[index].name}</b><small className="p-sub">{`Gastaste ${money(row.spend)}`}</small></div>
            <span className={`p-chip ${tone}`}>{chip}</span><b className={`p-mono ${row.profit===null?'p-sub':row.profit<0?'p-neg':'p-pos'}`}>{row.profit===null?'—':money(row.profit)}</b></li>;})}</ul>
            {view.spent.length>MAX_CAMPAIGNS&&<p className="p-sub p-sem-foot">{`Y ${view.spent.length-MAX_CAMPAIGNS} más, con ${money(view.spent.slice(MAX_CAMPAIGNS).reduce((sum,row)=>sum+row.spend,0))} de gasto.`}</p>}</>
          :<div className="p-empty">Sin inversión publicitaria esta semana.</div>}
        </div>
        {view.alerts.length>0&&<div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PARA REVISAR</span><h3>Lo que conviene mirar</h3></div></div>
          <ul className="p-weekList p-cmp-weekAlerts">{view.alerts.slice(0,4).map(alert=><li key={alert.id}><span>{alert.title}</span><button type="button" className="p-btn p-small" onClick={()=>openWeek(alert.section)}>{alert.action}</button></li>)}</ul>
        </div>}
      </div>
      {view.wins.length>0&&<div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">LOGROS</span><h3>Para compartir</h3><span className="p-sub">Elegí uno y generá una imagen. Por defecto no muestra montos.</span></div></div>
        <div className="p-grid p-g3">{view.wins.map(win=><div key={win.id} className="p-win p-achievement"><small>{win.title}</small><b className="p-mono">{win.value}</b><span className="p-sub">{win.detail}</span><button type="button" className="p-btn p-small" onClick={()=>setShare({eyebrow:'Logro de la semana',title:win.title,value:win.value,privateValue:win.privateValue,period:`Semana del ${label}`,series:view.series})}><Share2 className="p-i" aria-hidden="true"/>Compartir</button></div>)}</div>
      </div>}
      {!settings.weeklyEmail&&<div className="p-note">¿Querés recibir este resumen por email cada lunes? Activalo en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('acciones')}>Acciones → Cuándo avisarte</button>.</div>}
    </>}
    {share&&<ShareDialog content={share} storeName={storeName} onClose={()=>setShare(null)}/>}
  </>;
}
