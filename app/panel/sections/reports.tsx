'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Download, Printer, TriangleAlert } from 'lucide-react';
import RpSelect from '../../../components/panel/rp-select';
import RpDate from '../../../components/panel/rp-date';
import RpChart from '../../../components/panel/rp-chart';
import RpClamp from '../../../components/panel/rp-clamp';
import CardTable from '../../../components/panel/card-table';
import ReportPrintSheet, { type ReportPrintData } from '../../../components/panel/report-print-sheet';
import { adMonthNames, useAdGaps } from '../../../components/panel/ad-gap-warning';
import { useAdSpendChange } from '../../../components/panel/manual-ad-spend';
import { costSentence } from '../../../components/panel/statement-story';
import { useTaxChange } from '../../../components/panel/tax-notice';
import { campaignMargins, campaignProfits, type CampaignProfitRow } from '../../../lib/campaign-profit';
import { compactMoney, emptyTimelinePoint, fillDays, profitNote } from '../../../lib/chart-series';
import { fileNameIn, sayIn } from '../../../lib/download-language';
import type { StatementLine } from '../../../lib/income-statement';
import { argentinaDay } from '../../../lib/local-date';
import { reportBook } from '../../../lib/report-book';
import { canCompare, changeOf, channelResults, currentKey, fullRange, lineAmount, monthsIn, periodChoices, periodLabel, rangeDays, reportLines, reportMetrics, reportNotes, reportPeriod, reportTitle, type DayRange, type ReportKind } from '../../../lib/report-view';
import { salesChannelLabel } from '../../../lib/sales-channels';
import { percent } from '../../../lib/statement-print';
import { explainChange } from '../../../lib/statement-view';
import { xlsxBook } from '../../../lib/xlsx-file';
import { aggregateTimeline, Dashboard, ProductAnalyticsRow, locales, timelineGranularity, type TimelinePoint, useMoney, useMoneyUnit, usePreferences } from '../shared';
import '../area-informes.css';

type Span={firstMonth:string|null;visibleFrom:string|null};
type Loaded={key:string;current:Dashboard|null;previous:Dashboard|null;products:ProductAnalyticsRow[]};
const KINDS:Array<[ReportKind,string]>=[['week','Semana'],['month','Mes'],['quarter','Trimestre'],['year','Año'],['custom','Otras fechas']];
const VERDICT:Record<CampaignProfitRow['verdict'],[string,string]>={gana:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r'],'sin-margen':['Falta margen','p-n']};
const PLATFORM:Record<CampaignProfitRow['channel'],string>={meta:'Meta Ads',mercadolibre:'Mercado Libre Ads',tiktok:'TikTok Ads',google_ads:'Google Ads'};
const ratio=(value:number)=>`${value.toFixed(2).replace('.',',')}x`;
const query=(range:DayRange)=>`start=${range.start}&end=${range.end}`;
const read=async<T,>(url:string)=>{const response=await fetch(url,{cache:'no-store'});return response.ok?await response.json() as T:null;};
const TOP=5;

// Las campañas del período con la misma cuenta que Publicidad: lo que dejó cada una después de pagarse a sí misma.
function reportCampaigns(data:Dashboard,channel:string) {
  const margins=campaignMargins(data),counted=data.countedCampaigns,store=channel==='combined',meli=channel==='combined'||channel==='mercadolibre';
  return campaignProfits({meta:store?counted?.meta||[]:[],tiktok:store?counted?.tiktok||[]:[],google:store?counted?.google||[]:[],mercadolibre:meli&&data.metrics.meliAdsComparable?data.meliAds?.campaigns||[]:[],metaMargin:margins.meta,meliMargin:margins.mercadolibre})
    .filter(row=>row.spend>0).sort((a,b)=>(b.profit??-Infinity)-(a.profit??-Infinity)||b.spend-a.spend);
}

// Un informe para mandar: período de calendario, comparado con el anterior, en PDF o Excel. Pide sus propios números
// (los mismos del Dashboard), así el período de arriba no se mezcla con el del informe.
export function ReportsSection({storeName,sees,onNavigate}:{storeName?:string;sees:(section:string)=>boolean;onNavigate:(section:string)=>void}) {
  const money=useMoney(),unit=useMoneyUnit()(),{language,currency}=usePreferences();
  const [today]=useState(()=>argentinaDay(new Date().toISOString()));
  const [kind,setKind]=useState<ReportKind>('month');
  const [keys,setKeys]=useState<Partial<Record<ReportKind,string>>>({});
  const [custom,setCustom]=useState<DayRange>(()=>({start:`${today.slice(0,7)}-01`,end:today}));
  const [channel,setChannel]=useState('combined');
  const [span,setSpan]=useState<Span>({firstMonth:null,visibleFrom:null});
  const [state,setState]=useState<Loaded|null>(null);
  const [version,setVersion]=useState(0);
  const [exporting,setExporting]=useState(false),[error,setError]=useState('');
  const refresh=()=>setVersion(value=>value+1);
  useTaxChange(refresh);useAdSpendChange(refresh);
  const {gaps}=useAdGaps(sees('publicidad'));

  const choices=kind==='custom'?[]:periodChoices(kind,today,span.firstMonth,span.visibleFrom);
  const selected=kind==='custom'?'':keys[kind]||currentKey(kind,today);
  const validCustom=Boolean(custom.start&&custom.end&&custom.start<=custom.end&&rangeDays(custom)<=731);
  const view=useMemo(()=>reportPeriod(kind,selected,today,validCustom?custom:{start:today,end:today}),[kind,selected,today,custom,validCustom]);
  const loadKey=`${query(view.range)}|${query(view.previous)}|${version}`;
  useEffect(()=>{void read<Span>(`/api/finance/statement?start=${today}&end=${today}`).then(data=>{if(data)setSpan({firstMonth:data.firstMonth,visibleFrom:data.visibleFrom});}).catch(()=>undefined);},[today]);
  useEffect(()=>{
    let cancelled=false;
    const [now,past]=loadKey.split('|');
    Promise.all([read<Dashboard>(`/api/dashboard?${now}`),read<Dashboard>(`/api/dashboard?${past}`).catch(()=>null),read<{products:ProductAnalyticsRow[]}>(`/api/products/analytics?${now}`).catch(()=>null)])
      .then(([current,previous,products])=>{if(!cancelled)setState({key:loadKey,current,previous,products:products?.products||[]});})
      .catch(()=>{if(!cancelled)setState({key:loadKey,current:null,previous:null,products:[]});});
    return ()=>{cancelled=true;};
  },[loadKey]);

  const loading=state?.key!==loadKey,data=loading?null:state!.current;
  const label=periodLabel(kind,view.range,language),previousLabel=periodLabel('custom',view.previous,language);
  const wholePrevious=kind!=='custom'&&!view.partial?periodLabel(kind,view.previous,language):previousLabel;
  const visibleFrom=span.visibleFrom||data?.historyFrom||null;
  const previous=!loading&&canCompare(view.previous,span.firstMonth,visibleFrom)&&(state!.previous?.metrics.orders||0)>0?state!.previous:null;
  // Los canales con ventas en el período, para elegir. Si el elegido no vendió, se sigue viendo todo el negocio.
  const channelOptions=(data?.channels||[]).filter(row=>row.provider!=='external'&&row.orders>0);
  const scope=channelOptions.some(row=>row.provider===channel)?channel:'combined',whole=scope==='combined';
  const scopeLabel=whole?'Todos los canales':channelOptions.find(row=>row.provider===scope)!.label;

  const lines=data?reportLines(reportMetrics(data.metrics,data.channels,scope),unit):[];
  const before=data&&previous?reportLines(reportMetrics(previous.metrics,previous.channels,scope),unit):null;
  const at=(list:StatementLine[]|null,key:string)=>list?lineAmount(list,key):0;
  const revenue=at(lines,'revenue'),net=at(lines,'net'),orders=whole?data?.metrics.orders||0:data?.channels.find(row=>row.provider===scope)?.orders||0;
  const previousOrders=previous?whole?previous.metrics.orders:previous.channels.find(row=>row.provider===scope)?.orders||0:null;
  const ticket=orders?revenue/orders:0,previousTicket=previousOrders?at(before,'revenue')/previousOrders:0;
  const comparable=Boolean(before&&at(before,'revenue')>0);
  const taxPending=data?.taxSetup?.status==='pending'&&orders>0;
  const costs=lines.filter(line=>line.kind==='cost'&&(line.amount!==0||(line.key==='taxes'&&taxPending)));
  const story=comparable&&before?explainChange(lines,before):null;
  const results=data?channelResults(data.channels,data.metrics.profitBeforeAds,unit):[];
  const showChannels=whole&&results.length>1;

  const products=(state&&!loading?state.products:[]).filter(row=>row.units_sold>0&&(whole||row.provider===scope)).sort((a,b)=>b.profit-a.profit);
  const productsBelow=products.filter(row=>row.profit<0).length;
  const campaigns=data?reportCampaigns(data,scope):[];
  const missingAdMonths=whole&&gaps?monthsIn(view.range,gaps.flagged):[];
  const missingAdsBefore=whole&&comparable&&gaps?monthsIn(view.previous,gaps.flagged):[];
  const dayText=(day:string)=>periodLabel('custom',{start:day,end:day},language);
  const channelRow=data?.channels.find(row=>row.provider===scope);
  const notes=data?reportNotes({partial:view.partial?dayText(view.range.end):null,taxPending,adMonths:missingAdMonths.length?adMonthNames(missingAdMonths,locales[language]):null,adMonthsBefore:missingAdsBefore.length?adMonthNames(missingAdsBefore,locales[language]):null,
    incomplete:whole?data.quality.totalOrders-data.quality.completeOrders:channelRow?.pendingOrders||0,refundsPending:whole?data.quality.postSale?.refundPending||0:channelRow?.refundPending||0,
    externalRevenue:whole&&data.metrics.externalRevenue>0?money(data.metrics.externalRevenue):null,planFrom:visibleFrom&&visibleFrom>view.range.start?dayText(visibleFrom):null}):[];

  // Gráfico: todos los días del período (en cero los que no tuvieron movimiento), por día, semana o mes. En un canal
  // solo, la ganancia es antes de publicidad: se le devuelve la que Rentia ya le había restado.
  const days=rangeDays(view.range),chartUnit=timelineGranularity(days);
  const points:TimelinePoint[]=!data?[]:fillDays<TimelinePoint>(whole?data.timeline:(data.channelTimelines?.[scope]||[]).map(point=>({...point,profit:point.profit+(point.pendingProfit||0)+point.adSpend,adSpend:0})),view.range,emptyTimelinePoint);
  const buckets=aggregateTimeline(points,days).map(point=>({...point,revenue:point.storeRevenue}));
  const lossParts=new Map(aggregateTimeline(points.map(point=>({...point,adSpend:point.adsDeducted||0,operatingCosts:point.fixedCosts||0})),days).map(point=>[point.key,{adsDeducted:point.adSpend,fixedCosts:point.operatingCosts}]));

  const netLabel=whole?'Ganancia real':'Lo que dejó este canal',netHelp=whole?'Después de todos los costos, la publicidad y los gastos fijos':'Antes de publicidad y gastos fijos, que son de todo el negocio';
  const change=(now:number,past:number)=>comparable?changeOf(now,past):null;
  const chip=(value:ReturnType<typeof change>)=>value&&(value.difference===0||(value.percent!==null&&Math.abs(value.percent)<.0005)?<span className="p-delta p-flat">Igual</span>:value.percent===null?null:<span className={`p-delta ${value.difference>0?'p-up':'p-down'}`}>{value.difference>0?'+':''}{percent(value.percent,language)}</span>);
  const kpis=[
    {label:'Facturación',value:money(revenue),change:change(revenue,at(before,'revenue')),past:money(at(before,'revenue'))},
    {label:'Órdenes',value:orders.toLocaleString('es-AR'),change:change(orders,previousOrders||0),past:(previousOrders||0).toLocaleString('es-AR')},
    {label:'Ticket promedio',value:money(ticket),change:change(ticket,previousTicket),past:money(previousTicket)},
  ];
  const kept=revenue>0?net/revenue:null;

  async function downloadExcel() {
    if(!data||exporting)return;
    setExporting(true);setError('');
    try {
      const say=await sayIn(language),exact=reportLines(reportMetrics(data.metrics,data.channels,scope)),old=previous?reportLines(reportMetrics(previous.metrics,previous.channels,scope)):null;
      const book=reportBook({title:reportTitle(kind),store:storeName||'',period:label,previousPeriod:old?wholePrevious:null,channel:scopeLabel,notes,taxPending,lines:exact,previousLines:old,orders,previousOrders,
        days:points.map(point=>({date:point.date,orders:point.orders,revenue:point.storeRevenue,profit:point.profit,ads:point.adsDeducted||0})),withAds:whole,
        channels:whole?channelResults(data.channels,data.metrics.profitBeforeAds):[],ads:-lineAmount(exact,'ads'),fixed:-lineAmount(exact,'fixed'),net:lineAmount(exact,'net'),
        products:products.map(row=>({name:row.product_name,sku:row.sku,channel:salesChannelLabel(row.provider),units:row.units_sold,orders:row.orders,revenue:row.revenue,costs:row.total_costs,profit:row.profit,margin:row.margin,complete:row.cost_source!=='sin_costo'&&!row.commission_pending&&!row.commission_estimated,stock:row.stock})),
        campaigns:campaigns.map(row=>({name:row.name,platform:PLATFORM[row.channel],spend:row.spend,revenue:row.revenue,roas:row.roas,profit:row.profit})),
        refunds:(data.quality.postSale?.orders||[]).filter(row=>whole||row.provider===scope).map(row=>({date:argentinaDay(row.date),order:row.externalOrderId,channel:salesChannelLabel(row.provider),state:row.state,amount:row.refundAmount}))},say);
      const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn(`rentia-informe-${kind==='custom'||kind==='week'?`${view.range.start}-a-${view.range.end}`:kind==='quarter'?`${selected.slice(0,4)}-t${Math.ceil(Number(selected.slice(5))/3)}`:selected}.xlsx`,language,say);
      document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch { setError('No pudimos armar el Excel. Probá de nuevo en unos minutos.'); }
    finally { setExporting(false); }
  }
  // El navegador propone el título de la página como nombre del PDF.
  async function printPdf() {
    const title=document.title,say=await sayIn(language).catch(()=>(text:string)=>text);
    document.title=`${say(reportTitle(kind))} · ${label}${storeName?` · ${storeName}`:''}`;
    window.addEventListener('afterprint',()=>{document.title=title;},{once:true});
    window.print();
  }

  const taxText=taxPending?'Sin confirmar':null;
  const printData:ReportPrintData|null=data&&{title:reportTitle(kind),period:label,channel:scopeLabel,compared:comparable?wholePrevious:null,
    hero:{label:netLabel,value:money(net),detail:netHelp,past:comparable?money(at(before,'net')):undefined},
    kpis:kpis.map(item=>({label:item.label,value:item.value,past:comparable?item.past:undefined})),
    kept:kept===null?null:percent(kept,language),notes:notes.map(note=>note.text),
    lines:lines.filter(line=>line.kind!=='subtotal'&&(line.kind!=='cost'||costs.includes(line))).map(line=>({label:line.key==='net'?netLabel:line.label,value:line.key==='taxes'&&taxText?taxText:money(line.amount),share:revenue>0&&!(line.key==='taxes'&&taxText)?percent(Math.abs(line.amount)/revenue*(line.kind==='total'&&line.amount<0?-1:1),language):'—',past:comparable?money(at(before,line.key)):undefined,total:line.kind!=='cost',negative:line.kind==='total'&&line.amount<0})),
    channels:showChannels?results.map(row=>({label:row.label,orders:row.orders,revenue:money(row.revenue),costs:money(row.costs),left:money(row.left),negative:row.left<0})):[],
    after:showChannels?[{label:'Publicidad',value:money(at(lines,'ads')),negative:false},{label:'Costos fijos',value:money(at(lines,'fixed')),negative:false},{label:netLabel,value:money(net),negative:net<0}]:[],
    products:products.slice(0,10).map(row=>({name:row.product_name,units:row.units_sold,margin:percent(row.margin/100,language),left:money(row.profit,row.currency),negative:row.profit<0})),
    campaigns:campaigns.slice(0,10).map(row=>({name:row.name,platform:PLATFORM[row.channel],spend:money(row.spend),left:row.profit===null?'—':money(row.profit),negative:(row.profit||0)<0}))};

  return <section className="p-reports">
    <div className="p-head"><div><div className="p-eyebrow">INFORMES</div><h1 data-i18n-group="">Tu <em>informe</em></h1><p>Cómo te fue en el período que elijas, listo para mandarle a tu contador o a tu socio.</p></div>
      <div className="p-actions p-infActions"><button type="button" className="p-btn" onClick={()=>void downloadExcel()} disabled={!data||exporting}><Download className="p-i" aria-hidden="true"/>{exporting?'Armando el Excel…':'Descargar Excel'}</button><button type="button" className="p-btn p-primary" onClick={()=>void printPdf()} disabled={!data}><Printer className="p-i" aria-hidden="true"/>Descargar PDF</button></div></div>
    <div className="p-infBar">
      <div className="p-seg" role="group" aria-label="Período del informe">{KINDS.map(([value,name])=><button type="button" key={value} className={kind===value?'p-on':''} aria-pressed={kind===value} onClick={()=>setKind(value)}>{name}</button>)}</div>
      {kind!=='custom'?<span className="p-input p-infPick"><RpSelect value={selected} onChange={event=>{const value=event.target.value;setKeys(current=>({...current,[kind]:value}));}} aria-label="Qué período">{(choices.includes(selected)?choices:[selected,...choices]).map(value=><option key={value} value={value}>{periodLabel(kind,fullRange(kind,value),language)}</option>)}</RpSelect></span>
        :<div className="p-infDates"><span className="p-input"><RpDate value={custom.start} max={today} onChange={event=>{const start=event.target.value;setCustom(current=>({...current,start}));}} aria-label="Desde"/></span><span className="p-sub">a</span><span className="p-input"><RpDate value={custom.end} max={today} onChange={event=>{const end=event.target.value;setCustom(current=>({...current,end}));}} aria-label="Hasta"/></span></div>}
      {channelOptions.length>1&&<span className="p-input p-infPick"><RpSelect value={scope} onChange={event=>setChannel(event.target.value)} aria-label="Canal del informe"><option value="combined">Todos los canales</option>{channelOptions.map(row=><option key={row.provider} value={row.provider}>{row.label}</option>)}</RpSelect></span>}
    </div>
    {error&&<div className="p-notice p-warning" role="alert"><div><b>{error}</b></div></div>}
    {kind==='custom'&&!validCustom?<div className="p-card p-empty">Elegí desde y hasta qué día. La primera fecha tiene que ser anterior a la segunda, y podés pedir hasta 2 años.</div>
    :loading?<div className="p-card p-empty" role="status">Armando tu informe…</div>
    :!data?<div className="p-card p-empty">No pudimos armar el informe. Probá de nuevo en unos minutos.</div>
    :<>
      {notes.length>0&&<div className="p-infNotes" role="note"><TriangleAlert aria-hidden="true"/><div><b>Antes de mandarlo, tené en cuenta</b><ul>{notes.map(note=><li key={note.id}>{note.text}</li>)}</ul></div>{notes.some(note=>note.fix)&&sees('calidad')&&<button type="button" className="p-btn p-small" onClick={()=>onNavigate('calidad')}>Completar lo que falta <ArrowRight className="p-i" aria-hidden="true"/></button>}</div>}
      <div className="p-card p-reveal p-infHero">
        <div className="p-infMain"><small className="p-sub">{netLabel} · {label}</small><b className={`p-mono ${net<0?'p-neg':'p-pos'}`}>{money(net)}</b><span className="p-sub">{netHelp}</span>
          {comparable?<p className="p-infStory"><b>{net>=at(before,'net')?`${money(net-at(before,'net'))} más que en el período anterior.`:`${money(at(before,'net')-net)} menos que en el período anterior.`}</b> {story&&story.revenue!==0&&(story.revenue>0?`Vendiste ${money(story.revenue)} más.`:`Vendiste ${money(-story.revenue)} menos.`)} {story?.cost&&costSentence(story.cost,money)}</p>:<p className="p-infStory p-sub">No hay un período anterior completo para comparar.</p>}
        </div>
        <div className="p-infKpis">{kpis.map(item=><div key={item.label}><small className="p-sub">{item.label}</small><b className="p-mono">{item.value}</b>{item.change&&<span className="p-sub">{chip(item.change)} {`Antes: ${item.past}`}</span>}</div>)}
          <div><small className="p-sub">Te quedó de lo que vendiste</small><b className={`p-mono ${kept!==null&&kept<0?'p-neg':''}`}>{kept===null?'—':percent(kept,language)}</b>{comparable&&<span className="p-sub">{`Antes: ${percent(at(before,'net')/at(before,'revenue'),language)}`}</span>}</div></div>
        {comparable&&<p className="p-sub p-infAgainst">{view.partial?`Comparado con los mismos días del período anterior: ${wholePrevious}.`:`Comparado con ${wholePrevious}.`}</p>}
      </div>
      <div className="p-grid p-g3 p-infGap">
        <div className="p-card p-span2 p-reveal"><div className="p-cardHead"><h3>{whole?'Facturación y ganancia':'Facturación y lo que dejó'}</h3></div>{buckets.some(point=>point.revenue||point.profit||point.orders)?<RpChart data={buckets} valueKey="revenue" secondKey="profit" color="#3b8cff" secondColor="#21d4c2" format={value=>money(value)} axisFormat={value=>compactMoney(value,money,language)} name="Facturación" secondName={netLabel} legend lossLabel={chartUnit==='mes'?'Mes con pérdida':chartUnit==='semana'?'Semana con pérdida':'Día con pérdida'} tipNote={whole?point=>profitNote({revenue:Number(point.revenue),profit:Number(point.profit),...lossParts.get(String(point.key))},chartUnit):undefined}/>:<div className="p-empty">No hubo ventas en este período.</div>}</div>
        <div className="p-card p-reveal"><h3 className="p-infTitle">A dónde fue la plata</h3><div className="p-infFall">
          <div className="p-infEnd"><span>Facturación</span><b className="p-mono">{money(revenue)}</b></div>
          {costs.map(line=><div key={line.key}><span>{line.label}</span><span className="p-mono">{line.key==='taxes'&&taxText?<em className="p-infWait">{taxText}</em>:money(line.amount)}</span><i aria-hidden="true"><i className={line.key==='ads'?'p-infAds':''} style={{width:`${revenue>0?Math.min(100,Math.abs(line.amount)/revenue*100):0}%`}}/></i></div>)}
          <div className="p-infEnd"><span>{netLabel}</span><b className={`p-mono ${net<0?'p-neg':'p-pos'}`}>{money(net)}</b></div>
        </div></div>
      </div>
      {showChannels&&<div className="p-card p-reveal p-infGap"><div className="p-cardHead"><div><h3>Qué dejó cada canal</h3><span className="p-sub">Antes de publicidad y gastos fijos, que se restan al final.</span></div></div>
        <CardTable><table><thead><tr><th>Canal</th><th className="p-r">Órdenes</th><th className="p-r">Facturación</th><th className="p-r">Costos</th><th className="p-r">Lo que dejó</th></tr></thead>
          <tbody>{results.map(row=><tr key={row.provider}><td><b>{row.label}</b></td><td className="p-r p-mono">{row.orders.toLocaleString('es-AR')}</td><td className="p-r p-mono">{money(row.revenue)}</td><td className="p-r p-mono">{money(row.costs)}</td><td className={`p-r p-mono ${row.left<0?'p-neg':''}`}>{money(row.left)}</td></tr>)}</tbody></table></CardTable>
        <div className="p-infSum"><div><span>Publicidad</span><b className="p-mono">{money(at(lines,'ads'))}</b></div><div><span>Costos fijos</span><b className="p-mono">{money(at(lines,'fixed'))}</b></div><div className="p-infEnd"><span>Ganancia real</span><b className={`p-mono ${net<0?'p-neg':'p-pos'}`}>{money(net)}</b></div></div>
      </div>}
      <div className={`p-grid ${campaigns.length||whole?'p-g2':''} p-infGap`}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>Productos que más dejaron</h3><span className="p-sub">Antes de publicidad.</span></div>{sees('productos')&&<button type="button" className="p-btn p-small p-ghost" onClick={()=>onNavigate('productos')}>Ver todos</button>}</div>
          {products.length?products.slice(0,TOP).map((row,index)=><div className="p-rank" key={`${row.provider}:${row.variant_id}`}><span>{index+1}</span><div><b translate="no"><RpClamp text={row.product_name}/></b><small>{`${row.units_sold.toLocaleString('es-AR')} ${row.units_sold===1?'unidad':'unidades'}`} · {`${percent(row.margin/100,language)} de margen`}{whole&&showChannels?` · ${salesChannelLabel(row.provider)}`:''}</small></div><b className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit,row.currency)}</b></div>):<div className="p-empty">No hubo ventas de productos en este período.</div>}
          {products.length>TOP&&<p className="p-sub p-infMore">{productsBelow?productsBelow===1?'1 producto dio pérdida.':`${productsBelow} productos dieron pérdida.`:''} {`En el Excel están los ${products.length.toLocaleString('es-AR')}.`}</p>}</div>
        {(campaigns.length>0||whole)&&<div className="p-card p-reveal"><div className="p-cardHead"><div><h3>Campañas que más dejaron</h3><span className="p-sub">Lo que quedó después de pagar los costos y la campaña.</span></div>{sees('publicidad')&&campaigns.length>0&&<button type="button" className="p-btn p-small p-ghost" onClick={()=>onNavigate('publicidad')}>Ver todas</button>}</div>
          {campaigns.length?campaigns.slice(0,TOP).map((row,index)=>{const [text,tone]=VERDICT[row.verdict];return <div className="p-rank p-infCamp" key={row.key}><span>{index+1}</span><div><b translate="no" title={row.name}>{row.name}</b><small>{PLATFORM[row.channel]} · {`${money(row.spend)} invertidos`} · {`ROAS ${ratio(row.roas)}`}</small></div><span className="p-infLeft"><b className={`p-mono ${(row.profit||0)<0?'p-neg':'p-pos'}`}>{row.profit===null?'—':money(row.profit)}</b><span className={`p-chip ${tone}`}>{text}</span></span></div>;}):<div className="p-empty">{at(lines,'ads')<0?'La publicidad de este período no está separada por campaña.':'No hubo publicidad en este período.'}</div>}
          {campaigns.length>TOP&&<p className="p-sub p-infMore">{`En el Excel están las ${campaigns.length.toLocaleString('es-AR')}.`}</p>}</div>}
      </div>
      {printData&&<ReportPrintSheet data={printData} storeName={storeName} currency={currency}/>}
    </>}
  </section>;
}
