'use client';

import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { incomeStatement, roundStatement, monthRange, previousMonth, recentMonths, lineShare, type StatementLine, type StatementMetrics } from '../../lib/income-statement';
import { argentinaDay } from '../../lib/local-date';
import RpSelect from './rp-select';
import { useMoneyUnit } from '../../app/panel/shared';
import { AdGapAlert, useAdGaps } from './ad-gap-warning';
import { useAdSpendChange } from './manual-ad-spend';
import { metricsWithTaxRate, type TaxSetupView } from '../../lib/tax-setup';
import { pctShort, TaxConfirmedLine, TaxTip, TaxToggle, TaxWarn, useTaxChange, useTaxExample } from './tax-notice';

type ChannelRow={provider:string;label:string;orders:number;revenue:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;profitBeforeAds?:number|null};
export type MonthData={metrics:StatementMetrics&{orders:number;externalRevenue:number};channels:ChannelRow[];taxSetup?:TaxSetupView};
// Renglones que cambian al estimar impuestos (se marcan con «≈»).
const TAX_EST_KEYS=['taxes','beforeAds','contribution','net'];

const monthLabel=(month:string)=>{const text=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));return text.charAt(0).toUpperCase()+text.slice(1);};
const pct=(value:number|null)=>value===null?'—':`${value<-0.0005?'−':''}${Math.abs(value*100).toFixed(1).replace('.',',')} %`;
const escapeHtml=(text:string)=>text.replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[char]!);
// Celda para Excel: números sin formato y textos entre comillas, separados por punto y coma.
const cell=(value:string|number)=>typeof value==='number'?String(Math.round(value)):`"${value.replace(/"/g,'""')}"`;

async function getMonth(month:string,today:string):Promise<MonthData|null> {
  const {start,end}=monthRange(month,today);
  if(start>today)return null;
  const response=await fetch(`/api/dashboard?start=${start}&end=${end}`,{cache:'no-store'});
  return response.ok?await response.json() as MonthData:null;
}

// Estado de resultados del mes elegido, comparado con el mes anterior, para el dueño o el contador.
// loadMonth e initialMonth los usa la demo de la página principal (datos de ejemplo, sin pedir nada al servidor).
export default function IncomeStatement({money,storeName,loadMonth=getMonth,initialMonth}:{money:(value:number)=>string;storeName:string;loadMonth?:(month:string,today:string)=>Promise<MonthData|null>;initialMonth?:string}) {
  const unit=useMoneyUnit()();
  const [today]=useState(()=>argentinaDay(new Date().toISOString()));
  const months=recentMonths(today.slice(0,7));
  const [month,setMonth]=useState(initialMonth&&months.includes(initialMonth)?initialMonth:months[0]);
  const [state,setState]=useState<{month:string;current:MonthData|null;previous:MonthData|null;error:boolean}|null>(null);
  // Impuestos sin confirmar: aviso, estimación opcional (solo en pantalla) y «sin cargar» en el PDF y el Excel.
  const [showEst,setShowEst]=useState(false);
  const [example]=useTaxExample();
  const [taxVersion,setTaxVersion]=useState(0);
  useTaxChange(()=>setTaxVersion(value=>value+1));
  // Publicidad cargada o borrada a mano: se vuelve a pedir el mes.
  useAdSpendChange(()=>setTaxVersion(value=>value+1));
  useEffect(()=>{
    let cancelled=false;
    Promise.all([loadMonth(month,today),loadMonth(previousMonth(month),today)])
      .then(([current,previous])=>{if(!cancelled)setState({month,current,previous,error:!current});})
      .catch(()=>{if(!cancelled)setState({month,current:null,previous:null,error:true});});
    return ()=>{cancelled=true;};
  },[month,today,loadMonth,taxVersion]);
  const loading=!state||state.month!==month;
  const rounded=(items:StatementLine[],size=unit)=>roundStatement(items,size);
  const lines=state?.current?rounded(incomeStatement(state.current.metrics)):[];
  const amounts=(items:StatementLine[])=>new Map(items.map(line=>[line.key,line.amount]));
  const previousLines=amounts(state?.previous?rounded(incomeStatement(state.previous.metrics)):[]);
  const revenue=state?.current?.metrics.revenue||0;
  const partial=monthRange(month,today).end===today&&month===today.slice(0,7);
  const title=`Estado de resultados · ${monthLabel(month)}`;
  // Meses a la vista con ventas y publicidad en $ 0 que, comparados con el resto del año, seguramente no están completos.
  const {gaps,reload:reloadGaps}=useAdGaps(loadMonth===getMonth);
  const shownMonths:Array<[string,MonthData|null|undefined]>=[[previousMonth(month),state?.previous],[month,state?.current]];
  const withoutAds=(data:MonthData|null|undefined)=>Boolean(data&&data.metrics.revenue>0&&!((data.metrics.totalAdSpend||0)>0));
  const missingAds=gaps&&!loading?shownMonths.filter(([key,data])=>withoutAds(data)&&gaps.flagged.includes(key)).map(([key])=>key):[];
  const reviewedAds=gaps&&!loading?shownMonths.filter(([key,data])=>withoutAds(data)&&gaps.reviewed.includes(key)).map(([key])=>key):[];
  const currentMissing=missingAds.includes(month);
  // Impuestos en 0 % sin confirmar: la estimación usa el % de ejemplo sobre la facturación de las órdenes de cada mes.
  const taxSetup=state?.current?.taxSetup||null,taxPending=taxSetup?.status==='pending',est=taxPending&&showEst;
  const estimated=(data:MonthData|null|undefined)=>data?.taxSetup?rounded(incomeStatement(metricsWithTaxRate(data.metrics,data.taxSetup.base,data.taxSetup.current,example))):null;
  const currentEstimate=taxPending?estimated(state?.current):null;
  const shownLines=est&&currentEstimate?currentEstimate:lines;
  const shownPrevious=est?new Map((estimated(state?.previous)||[]).map(line=>[line.key,line.amount])):previousLines;
  const netNow=lines.find(line=>line.key==='net')?.amount??0,netEstimate=currentEstimate?.find(line=>line.key==='net')?.amount??netNow;
  const estCell=(key:string)=>est&&TAX_EST_KEYS.includes(key);
  // En el PDF y el Excel, los impuestos sin confirmar dicen «Sin cargar» en vez de $ 0.
  const exportAmount=(key:string,value:number)=>taxPending&&key==='taxes'?'Sin cargar':value;

  function downloadExcel() {
    if(!state?.current)return;
    const rows:Array<Array<string|number>>=[['Concepto','% de facturación',monthLabel(month),monthLabel(previousMonth(month))]];
    // El Excel va siempre en pesos enteros.
    const sheet=rounded(incomeStatement(state.current.metrics),1),before=amounts(state.previous?rounded(incomeStatement(state.previous.metrics),1):[]);
    for(const line of sheet)rows.push([line.label,taxPending&&line.key==='taxes'?'—':pct(lineShare(line,revenue)),exportAmount(line.key,line.amount),before.has(line.key)?exportAmount(line.key,before.get(line.key)!):'']);
    rows.push([],['Detalle por canal'],['Canal','Órdenes','Facturación','Costo de productos','Envíos','Comisiones','Impuestos','Margen antes de publicidad']);
    for(const channel of state.current.channels.filter(row=>row.orders>0))rows.push([channel.label,channel.orders,channel.revenue,channel.productCost??'',channel.shipping??'',channel.commissions??'',channel.taxes??'',channel.profitBeforeAds??'']);
    if(state.current.metrics.externalRevenue)rows.push([],['Ventas de otros canales sin costos cargados (no incluidas)','',state.current.metrics.externalRevenue]);
    const csv='﻿'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
    link.href=url;link.download=`rentia-estado-de-resultados-${month}.csv`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  // PDF: una página limpia para imprimir o guardar como PDF desde el navegador.
  function printPdf() {
    if(!state?.current)return;
    const view=window.open('','_blank','width=900,height=1000');
    if(!view)return;
    const amount=(key:string,value:number)=>{const shown=exportAmount(key,value);return escapeHtml(typeof shown==='string'?shown:money(shown));};
    const row=(line:StatementLine)=>`<tr class="${line.kind}"><td>${escapeHtml(line.label)}</td><td>${taxPending&&line.key==='taxes'?'—':pct(lineShare(line,revenue))}</td><td>${amount(line.key,line.amount)}</td><td>${previousLines.has(line.key)?amount(line.key,previousLines.get(line.key)!):'—'}</td></tr>`;
    view.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
      body{font-family:system-ui,Segoe UI,sans-serif;color:#0b1826;margin:40px}h1{font-size:22px;margin:0 0 4px}p{color:#4a5d6e;margin:0 0 24px;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:right;font-size:11px;letter-spacing:.08em;color:#4a5d6e;border-bottom:2px solid #0b1826;padding:8px}th:first-child,td:first-child{text-align:left}
      td{text-align:right;padding:8px;border-bottom:1px solid #e3e9ee}tr.subtotal td,tr.income td{font-weight:700}tr.total td{font-weight:800;border-top:2px solid #0b1826;font-size:15px}
      footer{margin-top:28px;color:#6b8398;font-size:11px}@media print{body{margin:16mm}}</style></head><body>
      <h1>${escapeHtml(title)}</h1><p>${escapeHtml(storeName)}${partial?` · hasta el ${escapeHtml(new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${today}T12:00:00Z`)))}`:''}</p>
      <table><thead><tr><th>CONCEPTO</th><th>% DE FACTURACIÓN</th><th>${escapeHtml(monthLabel(month).toUpperCase())}</th><th>${escapeHtml(monthLabel(previousMonth(month)).toUpperCase())}</th></tr></thead><tbody>${lines.map(row).join('')}</tbody></table>
      <footer>Generado con Rentia (rentiaapp.com). Montos calculados con las ventas, costos y gastos cargados en Rentia.</footer>
      <script>window.onload=()=>{window.print();}</script></body></html>`);
    view.document.close();
  }

  return <>
    <div className="p-head"><div><div className="p-eyebrow">FINANZAS</div><h1 data-i18n-group="">Estado de <em>resultados</em></h1><p>Lo que facturaste, lo que costó y lo que te quedó, mes por mes. Listo para descargar y mandarle a tu contador.</p></div>
      <div className="p-actions">
        <span className="p-input p-stMonth"><RpSelect value={month} onChange={event=>setMonth(event.target.value)} aria-label="Mes elegido">{months.map(value=><option key={value} value={value}>{monthLabel(value)}</option>)}</RpSelect></span>
        <button type="button" className="p-btn" onClick={downloadExcel} disabled={loading||!state?.current}><Download className="p-i" aria-hidden="true"/>Descargar Excel</button>
        <button type="button" className="p-btn p-primary" onClick={printPdf} disabled={loading||!state?.current}><Printer className="p-i" aria-hidden="true"/>Descargar PDF</button>
      </div>
    </div>
    {loading?<div className="p-card p-empty">Armando el estado de resultados…</div>
    :state?.error||!state?.current?<div className="p-card p-empty">No pudimos cargar ese mes. Probá de nuevo en unos minutos.</div>
    :<>{gaps&&<AdGapAlert missing={missingAds} reviewed={reviewedAds} revenue={(currentMissing?state.current:state.previous)?.metrics.revenue||0} gaps={gaps} money={money} onChanged={reloadGaps}/>}
      {taxSetup&&(taxPending?<TaxWarn title="Este informe todavía no tiene impuestos" money={money}>
        <p>Con {pctShort(example)} de Ingresos Brutos, {monthLabel(month).toLowerCase()} pasaría de {netNow>=0?'ganar':'perder'} <strong>{money(Math.abs(netNow))}</strong> a {netEstimate>=0?'ganar':'perder'} <strong>{money(Math.abs(netEstimate))}</strong>.</p>
        <TaxToggle on={showEst} onChange={setShowEst} label={`Ver la tabla con ${pctShort(example)} estimado`}/>
      </TaxWarn>:<TaxConfirmedLine setup={taxSetup} money={money}/>)}
      <div className="p-card p-reveal">
      <div className="p-cardHead"><div><span className="p-eyebrowS">ESTADO DE RESULTADOS</span><h3>{monthLabel(month)}{partial?' · en curso':''}</h3></div><span className="p-sub">{state.current.metrics.orders.toLocaleString('es-AR')} {state.current.metrics.orders===1?'orden':'órdenes'}</span></div>
      <div className="p-tableWrap p-stWrap"><table className="p-statement">
        <thead><tr><th>Concepto</th><th className="p-r p-stPct">% de facturación</th><th className="p-r">{monthLabel(month)}</th><th className="p-r">{monthLabel(previousMonth(month))}</th></tr></thead>
        <tbody>{shownLines.map(line=><tr key={line.key} className={`p-st-${line.kind}${currentMissing&&line.key==='ads'?' p-pg-flag':''}`}>
          <td>{line.label}{line.key==='taxes'&&taxSetup&&(taxPending?<> <TaxTip text="Tus impuestos están en 0 % porque todavía no los cargaste. Si pagás Ingresos Brutos u otro impuesto por venta, el resultado real es menor."><span className="p-chip p-a" style={{marginLeft:6}}>{est?'Estimado':'Sin cargar'}<span className="p-tax-q" aria-hidden="true">?</span></span></TaxTip></>:taxSetup.status==='zero'?<span className="p-chip p-g" style={{marginLeft:6}}>No pagás por venta</span>:null)}{currentMissing&&line.key==='ads'&&<span className="p-chip p-a p-pg-chipGap">Falta el dato</span>}{currentMissing&&line.key==='net'&&<span className="p-chip p-n p-pg-chipGap">No es real: falta la publicidad</span>}<small className="p-stShare">{pct(lineShare(line,revenue))}</small></td>
          <td className={`p-r p-mono p-stPct${estCell(line.key)?' p-tax-est':''}`}>{pct(lineShare(line,revenue))}</td>
          <td className={`p-r p-mono ${line.kind==='cost'&&line.amount<0?'p-neg':line.kind==='total'?(line.amount<0?'p-neg':'p-pos'):''}${estCell(line.key)?' p-tax-est':''}`}>{estCell(line.key)?'≈ ':''}{money(line.amount)}</td>
          <td className={`p-r p-mono p-sub${estCell(line.key)?' p-tax-est':''}`}>{shownPrevious.has(line.key)?`${estCell(line.key)?'≈ ':''}${money(shownPrevious.get(line.key)!)}`:'—'}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="p-sub" style={{fontSize:12.5,margin:'12px 0 0'}}>{est?'Los números con «≈» son una estimación para que veas el impacto: no se guardan ni salen en el PDF. ':taxPending?'Mientras no los confirmes, el PDF y el Excel para tu contador dicen «Impuestos: sin cargar» en vez de $ 0. ':''}{partial?'El mes todavía está en curso: los números cambian a medida que entran ventas. ':''}{state.current.metrics.externalRevenue?`No incluye ${money(state.current.metrics.externalRevenue)} de ventas de otros canales sin costos cargados. `:''}El Excel trae además el detalle por canal.</p>
    </div></>}
  </>;
}
