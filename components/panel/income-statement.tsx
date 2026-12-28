'use client';

import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, Download, Printer } from 'lucide-react';
import { incomeStatement, roundStatement, monthRange, previousMonth, lineShare, type StatementLine, type StatementMetrics } from '../../lib/income-statement';
import { comparison, explainChange, fitDetail, monthChoices, noComparison, onlyFixedCosts, spanMonths, spanYears, statementDetail, sumStatements, type CommissionPart, type DetailRow } from '../../lib/statement-view';
import { argentinaDay } from '../../lib/local-date';
import { monthName, percent, printLanguage, statementHtml, yearHtml, type PrintLanguage } from '../../lib/statement-print';
import { fileNameIn, sayIn, type Say } from '../../lib/download-language';
import { xlsxBook, type XlsxCell, type XlsxSheet } from '../../lib/xlsx-file';
import RpSelect from './rp-select';
import { useMoneyUnit, usePreferences } from '../../app/panel/shared';
import { AdGapAlert, useAdGaps } from './ad-gap-warning';
import { useAdSpendChange } from './manual-ad-spend';
import { metricsWithTaxRate, type TaxSetupView } from '../../lib/tax-setup';
import { pctShort, TaxConfirmedLine, TaxTip, TaxToggle, TaxWarn, useTaxChange, useTaxExample } from './tax-notice';
import StatementStory from './statement-story';
import StatementYear, { type YearMonth } from './statement-year';
import '../../app/panel/area-resultados.css';

type ChannelRow={provider:string;label:string;orders:number;revenue:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;profitBeforeAds?:number|null;profit?:number|null};
type AdSpends={metaAdSpend?:number;googleAdSpendStore?:number;tiktokAdSpendStore?:number;meliAdSpend?:number;meliAdsComparable?:boolean;manualAdSpend?:number};
export type MonthData={metrics:StatementMetrics&AdSpends&{orders:number;externalRevenue:number};channels:ChannelRow[];taxSetup?:TaxSetupView};
export type DetailData={firstMonth:string|null;visibleFrom:string|null;commissions:CommissionPart[];fixed:Array<{name:string;amount:number}>;withheld:number};
type Loaded={month:string;current:MonthData|null;previous:MonthData|null;detail:DetailData|null};
type LoadMonth=(month:string,until:string)=>Promise<MonthData|null>;
// Renglones que cambian al estimar impuestos (se marcan con «≈»).
const TAX_EST_KEYS=['taxes','beforeAds','contribution','net'];
// Qué quiere decir cada resultado, en palabras simples.
const HELP:Record<string,string>={
  gross:'Lo que queda después de pagar los productos.',
  beforeAds:'Lo que dejan las ventas antes de invertir en publicidad.',
  contribution:'Lo que queda después de la publicidad para pagar los costos fijos.',
  net:'Tu ganancia, después de restar todo.',
};

const monthLabel=(month:string)=>monthName(month);
const pct=(value:number|null)=>percent(value);

async function getMonth(month:string,until:string):Promise<MonthData|null> {
  const {start,end}=monthRange(month,until);
  if(start>until)return null;
  const response=await fetch(`/api/dashboard?start=${start}&end=${end}`,{cache:'no-store'});
  return response.ok?await response.json() as MonthData:null;
}
async function getDetail(month:string,until:string):Promise<DetailData|null> {
  const {start,end}=monthRange(month,until);
  const response=await fetch(`/api/finance/statement?start=${start}&end=${end}`,{cache:'no-store'});
  return response.ok?await response.json() as DetailData:null;
}
// Varios meses de a cuatro por vez. Si uno falla, falla todo: un total con un mes de menos engaña.
async function loadMany(months:string[],today:string,loadMonth:LoadMonth) {
  const out:MonthData[]=[],queue=months.map((month,index)=>({month,index}));
  await Promise.all(Array.from({length:4},async()=>{
    for(let next=queue.shift();next;next=queue.shift()) {
      const data=await loadMonth(next.month,today);
      if(!data)throw new Error('month_failed');
      out[next.index]=data;
    }
  }));
  return out;
}

// Estado de resultados de un mes, comparado con el anterior, o de varios meses uno al lado del otro.
// loadMonth, loadDetail e initialMonth los usa la demo de la página principal (datos de ejemplo, sin servidor).
export default function IncomeStatement({money,storeName,loadMonth=getMonth,loadDetail=getDetail,initialMonth}:{money:(value:number)=>string;storeName:string;loadMonth?:LoadMonth;loadDetail?:(month:string,until:string)=>Promise<DetailData|null>;initialMonth?:string}) {
  const unit=useMoneyUnit()();
  const {language}=usePreferences();
  const [today]=useState(()=>argentinaDay(new Date().toISOString()));
  const [mode,setMode]=useState<'month'|'year'>('month');
  const [month,setMonth]=useState(initialMonth||today.slice(0,7));
  const [span,setSpan]=useState('12');
  const [state,setState]=useState<Loaded|null>(null);
  const [year,setYear]=useState<{key:string;data:MonthData[]|null}|null>(null);
  const [open,setOpen]=useState<string[]>([]);
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  // Impuestos sin confirmar: aviso, estimación opcional (solo en pantalla) y «sin cargar» en el PDF y el Excel.
  const [showEst,setShowEst]=useState(false);
  const [example]=useTaxExample();
  const [version,setVersion]=useState(0);
  useTaxChange(()=>setVersion(value=>value+1));
  // Publicidad cargada o borrada a mano: se vuelven a pedir los números.
  useAdSpendChange(()=>setVersion(value=>value+1));

  const compared=comparison(month,today);
  useEffect(()=>{
    let cancelled=false;
    const against=comparison(month,today);
    Promise.all([loadMonth(month,today),loadMonth(against.month,against.until||today),loadDetail(month,today).catch(()=>null)])
      .then(([current,previous,detail])=>{if(!cancelled)setState({month,current,previous,detail});})
      .catch(()=>{if(!cancelled)setState({month,current:null,previous:null,detail:null});});
    return ()=>{cancelled=true;};
  },[month,today,loadMonth,loadDetail,version]);
  const loading=!state||state.month!==month;
  const firstMonth=state?.detail?.firstMonth||null,visibleFrom=state?.detail?.visibleFrom||null;
  const choices=monthChoices(today,firstMonth,visibleFrom),months=choices.includes(month)?choices:[month,...choices].sort().reverse();
  const yearList=spanMonths(span,today,firstMonth,visibleFrom),yearKey=`${yearList.join()}|${version}`;
  useEffect(()=>{
    if(mode!=='year'||!state)return;
    let cancelled=false;
    loadMany(yearKey.split('|')[0].split(',').filter(Boolean),today,loadMonth).then(data=>{if(!cancelled)setYear({key:yearKey,data});}).catch(()=>{if(!cancelled)setYear({key:yearKey,data:null});});
    return ()=>{cancelled=true;};
  // state solo importa la primera vez: trae desde qué mes hay datos.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mode,yearKey,today,loadMonth,Boolean(state)]);

  const rounded=(items:StatementLine[],size=unit)=>roundStatement(items,size);
  const amounts=(items:StatementLine[])=>new Map(items.map(line=>[line.key,line.amount]));
  // Un mes anterior a la primera venta o cortado por el plan no se compara.
  const without=noComparison(month,firstMonth,visibleFrom),previous=without?null:state?.previous||null;
  const lines=state?.current?rounded(incomeStatement(state.current.metrics)):[];
  const previousList=previous?rounded(incomeStatement(previous.metrics)):[];
  const revenue=state?.current?.metrics.revenue||0;
  const partial=month===today.slice(0,7)&&today<monthRange(month,'9999-12-31').end;
  // Meses a la vista con ventas y publicidad en $ 0 que, comparados con el resto del año, seguramente no están completos.
  const {gaps,reload:reloadGaps}=useAdGaps(loadMonth===getMonth);
  const shownMonths:Array<[string,MonthData|null|undefined]>=[[compared.month,previous],[month,state?.current]];
  const withoutAds=(data:MonthData|null|undefined)=>Boolean(data&&data.metrics.revenue>0&&!((data.metrics.totalAdSpend||0)>0));
  const missingAds=gaps&&!loading?shownMonths.filter(([key,data])=>withoutAds(data)&&gaps.flagged.includes(key)).map(([key])=>key):[];
  const reviewedAds=gaps&&!loading?shownMonths.filter(([key,data])=>withoutAds(data)&&gaps.reviewed.includes(key)).map(([key])=>key):[];
  const currentMissing=missingAds.includes(month);
  // Impuestos en 0 % sin confirmar: la estimación usa el % de ejemplo sobre la facturación de las órdenes de cada mes.
  const taxSetup=state?.current?.taxSetup||null,taxPending=taxSetup?.status==='pending',est=taxPending&&showEst;
  const estimated=(data:MonthData|null|undefined)=>data?.taxSetup?rounded(incomeStatement(metricsWithTaxRate(data.metrics,data.taxSetup.base,data.taxSetup.current,example))):null;
  const currentEstimate=taxPending?estimated(state?.current):null;
  const shownLines=est&&currentEstimate?currentEstimate:lines;
  const shownPreviousList=est?estimated(previous)||[]:previousList,shownPrevious=amounts(shownPreviousList);
  const netNow=lines.find(line=>line.key==='net')?.amount??0,netEstimate=currentEstimate?.find(line=>line.key==='net')?.amount??netNow;
  const estCell=(key:string)=>est&&TAX_EST_KEYS.includes(key);
  // En el PDF y el Excel, los impuestos sin confirmar dicen «Sin cargar» en vez de $ 0.
  const story=missingAds.length?null:explainChange(shownLines,shownPreviousList);
  const withheld=state?.detail?.withheld||0;
  const detailOf=(size:number)=>{
    const found=state?.current&&state.detail?statementDetail(state.current.metrics,state.current.channels,state.detail.commissions,state.detail.fixed):{};
    return new Map((size===unit?lines:rounded(incomeStatement(state!.current!.metrics),size)).map(line=>[line.key,fitDetail(found[line.key]||[],line.amount,size)]));
  };
  const detail=state?.current?detailOf(unit):new Map<string,DetailRow[]>();
  const daysInMonth=Number(monthRange(month,'9999-12-31').end.slice(8)),daysSoFar=partial?Number(today.slice(8)):daysInMonth;

  const yearData=year?.key===yearKey?year.data:null,yearLoading=mode==='year'&&year?.key!==yearKey;
  const yearMonths:YearMonth[]=(yearData||[]).map((data,index)=>({month:yearList[index],partial:yearList[index]===today.slice(0,7)&&today<monthRange(yearList[index],'9999-12-31').end,lines:rounded(incomeStatement(data.metrics)),orders:data.metrics.orders,missingAds:Boolean(gaps?.flagged.includes(yearList[index]))&&withoutAds(data)}));
  const spanName=span==='12'?'Últimos 12 meses':span;
  const ready=mode==='month'?!loading&&Boolean(state?.current):!yearLoading&&Boolean(yearData);

  // Hoja con los meses uno al lado del otro (siempre en pesos enteros, como todo el Excel).
  function yearSheet(list:string[],data:MonthData[],lang:PrintLanguage,say:Say):XlsxSheet {
    const sheets=data.map(item=>rounded(incomeStatement(item.metrics),1)),total=sumStatements(sheets);
    const rows=total.map(line=>[say(line.label),...sheets.map(sheet=>exportCell(line.key,sheet.find(row=>row.key===line.key)?.amount||0,say)),exportCell(line.key,line.amount,say)]);
    const sold=(sheet:StatementLine[])=>sheet.find(line=>line.key==='revenue')!.amount,kept=(sheet:StatementLine[]):XlsxCell=>{const value=lineShare(sheet.find(line=>line.key==='net')!,sold(sheet));return ratio(value);};
    rows.push([say('Resultado neto, % de facturación'),...sheets.map(kept),kept(total)],[say('Órdenes'),...data.map(item=>item.metrics.orders),data.reduce((sum,item)=>sum+item.metrics.orders,0)]);
    return {name:say('Mes a mes'),headers:[say('Concepto'),...list.map(value=>`${monthName(value,lang)}${value===today.slice(0,7)&&partialNow?` (${say('en curso')})`:''}`),say('Total')],rows,bold:boldRows(total)};
  }
  const partialNow=today<monthRange(today.slice(0,7),'9999-12-31').end;
  const exportCell=(key:string,value:number,say:Say):XlsxCell=>taxPending&&key==='taxes'?say('Sin cargar'):{value,format:'money'};
  const boldRows=(items:StatementLine[])=>items.flatMap((line,index)=>line.kind==='cost'?[]:[index]);
  const ratio=(value:number|null):XlsxCell=>value===null?null:{value:Math.round(value*10000)/10000,format:'percent'};
  const pesos=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value),format:'money'};

  async function downloadExcel() {
    if(!state?.current||exporting)return;
    setExporting(true);setExportError('');
    try {
      const lang=printLanguage(language),say=await sayIn(lang),book:XlsxSheet[]=[];
      if(mode==='month') {
        const sheet=rounded(incomeStatement(state.current.metrics),1),before=amounts(previous?rounded(incomeStatement(previous.metrics),1):[]);
        const beforeName=`${monthName(compared.month,lang)}${compared.until?` (1–${Number(compared.until.slice(8))})`:''}`;
        book.push({name:say('Estado de resultados'),headers:[say('Concepto'),say('% de facturación'),monthName(month,lang),beforeName],bold:boldRows(sheet),rows:sheet.map(line=>{
          return [say(line.label),taxPending&&line.key==='taxes'?'—':ratio(lineShare(line,revenue))||'—',exportCell(line.key,line.amount,say),before.has(line.key)?exportCell(line.key,before.get(line.key)!,say):null];
        })});
        if(state.current.metrics.externalRevenue)book[0].rows.push([],[say('Ventas de otros canales sin costos cargados (no incluidas)'),null,pesos(state.current.metrics.externalRevenue)]);
        if(withheld)book[0].rows.push([],[say('Ingresos Brutos que ya retuvo Mercado Pago (no están restados)'),null,pesos(withheld)]);
        const parts=[...detailOf(1)].flatMap(([key,rows])=>rows.map(row=>[say(sheet.find(line=>line.key===key)!.label),row.own?row.label:say(row.label),pesos(row.amount),pesos(row.estimated||0)]));
        if(parts.length)book.push({name:say('Detalle'),headers:['Concepto','Parte','Monto','De eso, estimado'].map(say),rows:parts});
        book.push({name:say('Por canal'),headers:['Canal','Órdenes','Facturación','Costo de productos','Envíos','Comisiones','Impuestos','Margen antes de publicidad'].map(say),
          rows:state.current.channels.filter(row=>row.orders>0).map(row=>[say(row.label),row.orders,pesos(row.revenue),pesos(row.productCost),pesos(row.shipping),pesos(row.commissions),taxPending?say('Sin cargar'):pesos(row.taxes),pesos(row.profitBeforeAds??row.profit)])});
      }
      const list=mode==='year'?yearList:spanMonths('12',today,firstMonth,visibleFrom);
      book.push(yearSheet(list,mode==='year'&&yearData?yearData:await loadMany(list,today,loadMonth),lang,say));
      const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn(`rentia-estado-de-resultados-${mode==='month'?month:span==='12'?'12-meses':span}.xlsx`,lang,say);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch { setExportError('No pudimos armar el Excel. Probá de nuevo en unos minutos.'); }
    finally { setExporting(false); }
  }

  // PDF: una página limpia para imprimir o guardar como PDF desde el navegador, en el idioma del panel.
  async function printPdf() {
    if(!state?.current)return;
    // La ventana se abre antes de esperar nada: si no, el navegador la bloquea.
    const view=window.open('','_blank','width=1100,height=900');
    if(!view)return;
    const lang=printLanguage(language),say=await sayIn(lang);
    view.document.write(mode==='year'
      ?yearHtml({language:lang,storeName,name:say(spanName),months:yearMonths,total:sumStatements(yearMonths.map(item=>item.lines)),taxPending,money,translate:say})
      :statementHtml({language:lang,storeName,month,previous:compared.month,previousUntil:compared.until,until:partial?today:null,lines,previousLines:amounts(previousList),revenue,taxPending,money,translate:say}));
    view.document.close();
  }

  const toggle=(key:string)=>setOpen(list=>list.includes(key)?list.filter(item=>item!==key):[...list,key]);
  const canOpen=(key:string)=>Boolean(detail.get(key)?.length)||(key==='taxes'&&withheld>0);
  return <>
    <div className="p-head"><div><div className="p-eyebrow">FINANZAS</div><h1 data-i18n-group="">Estado de <em>resultados</em></h1><p>Lo que facturaste, lo que costó y lo que te quedó, mes por mes. Listo para descargar y mandarle a tu contador.</p></div>
      <div className="p-actions p-stActions">
        <div className="p-seg" role="group" aria-label="Qué querés ver"><button type="button" className={mode==='month'?'p-on':''} aria-pressed={mode==='month'} onClick={()=>setMode('month')}>Un mes</button><button type="button" className={mode==='year'?'p-on':''} aria-pressed={mode==='year'} onClick={()=>setMode('year')}>Mes a mes</button></div>
        {mode==='month'?<span className="p-input p-stMonth"><RpSelect value={month} onChange={event=>setMonth(event.target.value)} aria-label="Mes elegido">{months.map(value=><option key={value} value={value}>{monthLabel(value)}</option>)}</RpSelect></span>
          :<span className="p-input p-stMonth"><RpSelect value={span} onChange={event=>setSpan(event.target.value)} aria-label="Meses a la vista"><option value="12">Últimos 12 meses</option>{spanYears(today,firstMonth,visibleFrom).map(value=><option key={value} value={value}>{value}</option>)}</RpSelect></span>}
        <button type="button" className="p-btn" onClick={()=>void downloadExcel()} disabled={!ready||exporting}><Download className="p-i" aria-hidden="true"/>{exporting?'Armando el Excel…':'Descargar Excel'}</button>
        <button type="button" className="p-btn p-primary" onClick={()=>void printPdf()} disabled={!ready}><Printer className="p-i" aria-hidden="true"/>Descargar PDF</button>
      </div>
    </div>
    {exportError&&<div className="p-notice p-warning" role="alert"><div><b>{exportError}</b></div></div>}
    {mode==='year'?(!state||yearLoading?<div className="p-card p-empty">Sumando los meses…</div>
      :!yearData?<div className="p-card p-empty">No pudimos cargar todos los meses. Probá de nuevo en unos minutos.</div>
      :<StatementYear key={span} months={yearMonths} language={printLanguage(language)} money={money} taxPending={taxPending} firstMonth={firstMonth&&firstMonth===yearList[0]?firstMonth:null} onOpen={value=>{setMonth(value);setMode('month');window.scrollTo({top:0});}}/>)
    :loading?<div className="p-card p-empty">Armando el estado de resultados…</div>
    :!state?.current?<div className="p-card p-empty">No pudimos cargar ese mes. Probá de nuevo en unos minutos.</div>
    :<>{gaps&&<AdGapAlert missing={missingAds} reviewed={reviewedAds} revenue={(currentMissing?state.current:previous)?.metrics.revenue||0} gaps={gaps} money={money} onChanged={reloadGaps}/>}
      {story&&<StatementStory story={story} month={compared.month} sameDays={compared.sameDays} net={shownLines.find(line=>line.key==='net')?.amount||0} netBefore={shownPrevious.get('net')||0} estimated={est} money={money}/>}
      {taxSetup&&(revenue>0||!taxPending)&&(taxPending?<TaxWarn title="Este informe todavía no tiene impuestos" money={money}>
        <p>Con {pctShort(example)} de Ingresos Brutos, {monthLabel(month).toLowerCase()} pasaría de {netNow>=0?'ganar':'perder'} <strong>{money(Math.abs(netNow))}</strong> a {netEstimate>=0?'ganar':'perder'} <strong>{money(Math.abs(netEstimate))}</strong>.</p>
        {withheld>0&&<><p>Mercado Pago ya te retuvo <strong>{money(withheld)}</strong> de Ingresos Brutos en {monthLabel(month).toLowerCase()}.</p><p>Eso suele descontarse de lo que tenés que pagar: miralo con tu contador antes de cargar el %.</p></>}
        <TaxToggle on={showEst} onChange={setShowEst} label={`Ver la tabla con ${pctShort(example)} estimado`}/>
      </TaxWarn>:<TaxConfirmedLine setup={taxSetup} money={money}/>)}
      <div className="p-card p-reveal">
      <div className="p-cardHead"><div><span className="p-eyebrowS">ESTADO DE RESULTADOS</span><h3>{monthLabel(month)}{partial?' · en curso':''}</h3></div><span className="p-sub">{state.current.metrics.orders.toLocaleString('es-AR')} {state.current.metrics.orders===1?'orden':'órdenes'}</span></div>
      <div className="p-tableWrap p-stWrap"><table className="p-statement">
        <thead><tr><th>Concepto</th><th className="p-r p-stPct">% de facturación</th><th className="p-r">{monthLabel(month)}</th>{previous&&<><th className="p-r"><span className="p-stHead">{monthLabel(compared.month)}</span>{compared.until&&<small className="p-stDays">{compared.until.endsWith('-01')?'Solo el día 1':`Del 1 al ${Number(compared.until.slice(8))}`}</small>}</th><th className="p-r p-stDiff">Cambio</th></>}</tr></thead>
        <tbody>{shownLines.map(line=>{const rows=detail.get(line.key)||[],opened=open.includes(line.key)&&canOpen(line.key),diff=shownPrevious.has(line.key)?line.amount-shownPrevious.get(line.key)!:null;return <Fragment key={line.key}><tr className={`p-st-${line.kind}${currentMissing&&line.key==='ads'?' p-pg-flag':''}`}>
          <td>{canOpen(line.key)?<button type="button" className="p-stToggle" aria-expanded={opened} onClick={()=>toggle(line.key)}><span>{line.label}</span><ChevronDown className="p-i" aria-hidden="true"/></button>:<span>{line.label}</span>}{line.key==='taxes'&&taxSetup&&(taxPending?<> <TaxTip text="Tus impuestos están en 0 % porque todavía no los cargaste. Si pagás Ingresos Brutos u otro impuesto por venta, el resultado real es menor."><span className="p-chip p-a" style={{marginLeft:6}}>{est?'Estimado':'Sin cargar'}<span className="p-tax-q" aria-hidden="true">?</span></span></TaxTip></>:taxSetup.status==='zero'?<span className="p-chip p-g" style={{marginLeft:6}}>No pagás por venta</span>:null)}{currentMissing&&line.key==='ads'&&<span className="p-chip p-a p-pg-chipGap">Falta el dato</span>}{currentMissing&&line.key==='net'&&<span className="p-chip p-n p-pg-chipGap">No es real: falta la publicidad</span>}{HELP[line.key]&&<small className="p-stHelp">{HELP[line.key]}</small>}<small className="p-stShare">{pct(lineShare(line,revenue))}</small></td>
          <td className={`p-r p-mono p-stPct${estCell(line.key)?' p-tax-est':''}`}>{pct(lineShare(line,revenue))}</td>
          <td className={`p-r p-mono ${line.kind==='cost'&&line.amount<0?'p-neg':line.kind==='total'?(line.amount<0?'p-neg':'p-pos'):''}${estCell(line.key)?' p-tax-est':''}`}>{estCell(line.key)?'≈ ':''}{money(line.amount)}</td>
          {previous&&<><td className={`p-r p-mono p-sub${estCell(line.key)?' p-tax-est':''}`}>{shownPrevious.has(line.key)?`${estCell(line.key)?'≈ ':''}${money(shownPrevious.get(line.key)!)}`:'—'}</td>
          <td className={`p-r p-mono p-stDiff ${diff?(diff>0?'p-pos':'p-neg'):'p-sub'}`}>{diff===null?'—':diff>0?`+${money(diff)}`:money(diff)}</td></>}
        </tr>
        {opened&&rows.map((row,index)=><tr key={`${index}-${row.label}`} className="p-st-part"><td>{row.own?<span translate="no">{row.label}</span>:<span>{row.label}</span>}{Boolean(row.estimated)&&<small className="p-stHelp">{row.estimated!>=row.amount-unit?'Es una estimación: el cargo real todavía no llegó.':`${money(row.estimated!)} de esto es una estimación.`}</small>}</td>
          <td className="p-r p-mono p-stPct">{pct(revenue>0?row.amount/revenue:null)}</td><td className="p-r p-mono">{money(line.amount<0?-row.amount:row.amount)}</td>{previous&&<><td/><td className="p-stDiff"/></>}</tr>)}
        {opened&&line.key==='fixed'&&partial&&<tr className="p-st-note"><td colSpan={5}>{`Van ${daysSoFar} de los ${daysInMonth} días del mes: cada gasto mensual se va sumando por día.`}</td></tr>}
        {opened&&line.key==='taxes'&&<tr className="p-st-note"><td colSpan={5}><p>Mercado Pago ya te retuvo <strong>{money(withheld)}</strong> de Ingresos Brutos.</p><p>No está restado en esta tabla: suele descontarse de lo que tenés que pagar. Miralo con tu contador.</p></td></tr>}
        </Fragment>;})}</tbody>
      </table></div>
      <div className="p-stNotes">
        {est&&<p>Los números con «≈» son una estimación para que veas el impacto: no se guardan ni salen en el PDF.</p>}
        {taxPending&&!est&&<p>Mientras no los confirmes, el PDF y el Excel para tu contador dicen «Impuestos: sin cargar» en vez de $ 0.</p>}
        {partial&&<p>El mes todavía está en curso: los números cambian a medida que entran ventas.</p>}
        {previous&&compared.until&&<p>Para que la comparación sea justa, del mes anterior tomamos los mismos días.</p>}
        {onlyFixedCosts(lines)&&<p>Este mes no tiene ventas ni publicidad: la pérdida son solo tus costos fijos. Si todavía no los pagabas, borralos en Costos y volvé a cargarlos con su fecha de inicio.</p>}
        {without==='first'&&<p>Es el primer mes con ventas en Rentia: todavía no hay con qué compararlo.</p>}
        {without==='plan'&&<p>Tu plan no llega a mostrar completo el mes anterior, así que no lo comparamos.</p>}
        {Boolean(state.current.metrics.externalRevenue)&&<p>{`No incluye ${money(state.current.metrics.externalRevenue)} de ventas de otros canales sin costos cargados.`}</p>}
        <p>El Excel trae además el detalle de cada renglón, los canales por separado y los últimos 12 meses.</p>
      </div>
    </div></>}
  </>;
}
