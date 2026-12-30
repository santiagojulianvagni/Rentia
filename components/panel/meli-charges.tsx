'use client';

import { CalendarClock, ChevronDown, CircleCheck, Download, RefreshCw, Search, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import type { ChargeGroup, Control, Keeps, LooseCharge, MonthCharges } from '../../lib/meli-charges';
import { chargesBook } from '../../lib/meli-charges-book';
import { invoiceState, type Perception } from '../../lib/meli-invoices';
import { xlsxBook } from '../../lib/xlsx-file';
import type { ChargesExport, ChargesView } from '../../server/meli-charges-view';
import RetryNotice from './retry-notice';
import RpSelect from './rp-select';
import '../../app/panel/area-cargos-meli.css';

// Cargos de Mercado Libre: cuánto se queda de cada venta, qué trae tu factura y si coincide con lo que Rentia restó.
// Las cuentas están en lib/meli-charges.ts; la factura la lee lib/meli-billing-sync.ts una vez por día.
type Money=(value:number)=>string;
const API='/api/mercadolibre/charges',RECONNECT='/api/integrations/mercadolibre/start',HELP='mailto:hola@rentiaapp.com?subject=Factura%20de%20Mercado%20Libre';
const count=(value:number)=>value.toLocaleString('es-AR');
// La factura es en pesos y se muestra con centavos, como la manda Mercado Libre.
const pesos=(cents:number,digits=2)=>`${cents<0?'-':''}$\u00a0${Math.abs(cents/100).toLocaleString('es-AR',{minimumFractionDigits:digits,maximumFractionDigits:digits})}`;
const perHundred=(value:number)=>pesos(value*100);
const dayMonth=(date:string)=>new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDay=(date:string)=>new Date(`${date}T12:00:00Z`).toLocaleDateString('es-AR',{day:'numeric',month:'short',timeZone:'UTC'});
const monthName=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T12:00:00Z`));
const PARTS=[['commissions','Comisiones'],['shipping','Envíos'],['ads','Publicidad']] as const;
// Cada frase va entera, para que se traduzca bien.
function trendText({diff,cause}:NonNullable<Keeps['trend']>) {
  const amount=perHundred(Math.abs(diff));
  if(Math.abs(diff)<.5)return 'En los 3 meses anteriores era casi lo mismo.';
  if(diff>0)return cause==='commissions'?`Subió ${amount} contra los 3 meses anteriores, sobre todo por las comisiones.`:cause==='shipping'?`Subió ${amount} contra los 3 meses anteriores, sobre todo por los envíos.`:`Subió ${amount} contra los 3 meses anteriores, sobre todo por la publicidad.`;
  return cause==='commissions'?`Bajó ${amount} contra los 3 meses anteriores, sobre todo por las comisiones.`:cause==='shipping'?`Bajó ${amount} contra los 3 meses anteriores, sobre todo por los envíos.`:`Bajó ${amount} contra los 3 meses anteriores, sobre todo por la publicidad.`;
}

function Bar({values,revenue}:{values:{commissions:number;shipping:number;ads:number|null};revenue:number}) {
  return <div className="p-mc-bar" aria-hidden="true">{PARTS.map(([key])=><i key={key} className={`is-${key}`} style={{width:`${revenue>0?Math.max(0,values[key]||0)/revenue*100:0}%`} as CSSProperties}/>)}</div>;
}

// Lo que se queda de cada $ 100 y qué cambió contra los tres meses anteriores.
function Verdict({keeps,money}:{keeps:Keeps;money:Money}) {
  const {now,trend,scope,few}=keeps,rate=now.rate||0,left=100-rate,sales=now.orders===1?'1 venta':`${count(now.orders)} ventas`;
  return <div className="p-card p-mc-say">
    <h2><span>{'De cada $\u00a0100 que vendés, Mercado Libre se queda con'}</span> <b className="p-mono">{perHundred(rate)}</b></h2>
    <p className="p-sub">{scope==='recent'?`En los últimos 3 meses: ${money(now.total)} por ${sales}.`:`En los últimos 12 meses: ${money(now.total)} por ${sales}. En los últimos 3 no hubo ventas.`}</p>
    <Bar values={now} revenue={now.revenue}/>
    <ul className="p-mc-legend">
      {PARTS.map(([key,label])=><li key={key}><i className={`is-${key}`}/><span>{label}</span><b className="p-mono">{now[key]===null?'Sin dato':perHundred(now[key]!/now.revenue*100)}</b></li>)}
      <li><i/><span>Te queda</span><b className="p-mono">{perHundred(left)}</b></li>
    </ul>
    <p className="p-mc-foot"><span>Con lo que te queda pagás el producto, los impuestos y tus gastos.</span>
      {trend&&<> <span className={Math.abs(trend.diff)<.5?undefined:trend.diff>0?'is-up':'is-down'}>{trendText(trend)}</span></>}
      {few&&<> <span>Son pocas ventas: el número puede cambiar bastante con cada una.</span></>}
      {now.missing>0&&<> <span>{now.missing===1?'A 1 venta todavía le falta un cargo: va a subir un poco.':`A ${count(now.missing)} ventas todavía les falta un cargo: va a subir un poco.`}</span></>}</p>
  </div>;
}

function Months({rows,money,adsOff}:{rows:MonthCharges[];money:Money;adsOff:boolean}) {
  const [all,setAll]=useState(false),shown=all?rows:rows.slice(0,6),max=Math.max(...rows.map(row=>row.rate||0),1),unknown=!adsOff&&rows.some(row=>row.ads===null);
  return <div className="p-card">
    <div className="p-cardHead"><div><h3>Mes por mes</h3><span className="p-sub">Lo que se quedó Mercado Libre de tus ventas cobradas. No hace falta esperar la factura.</span></div></div>
    <div className={`p-tableWrap p-mc-wrap ${all?'is-all':''}`}><table className="p-mc-months">
      <thead><tr><th>Mes</th><th className="p-r">Vendiste</th><th className="p-r">Comisiones</th><th className="p-r">Envíos</th><th className="p-r">Publicidad</th><th className="p-r">Total</th><th>{'De cada $\u00a0100'}</th></tr></thead>
      <tbody>{shown.map((row,index)=>{
        const before=rows[index+1],diff=row.rate!==null&&before?.rate!=null&&row.orders>=5&&before.orders>=5&&(row.ads===null)===(before.ads===null)?row.rate-before.rate:null;
        return <tr key={row.month}>
          <td><b className="p-mc-month">{monthName(row.month)}</b><small className="p-sub">{row.orders===1?'1 venta':`${count(row.orders)} ventas`}</small></td>
          <td className="p-r"><small>Vendiste</small><span className="p-mono">{money(row.revenue)}</span></td>
          <td className="p-r"><small>Comisiones</small><span className="p-mono">{money(row.commissions)}</span></td>
          <td className="p-r"><small>Envíos</small><span className="p-mono">{money(row.shipping)}</span></td>
          <td className="p-r"><small>Publicidad</small><span className="p-mono">{row.ads===null?'—':money(row.ads)}</span></td>
          <td className="p-r"><small>Total</small><b className="p-mono">{money(row.total)}</b></td>
          <td className="p-mc-rate"><small>{'De cada $\u00a0100'}</small><div><b className="p-mono">{row.rate===null?'—':perHundred(row.rate)}</b>{diff!==null&&Math.abs(diff)>=.5&&<span className={diff>0?'is-up':'is-down'}>{diff>0?'▲':'▼'} {perHundred(Math.abs(diff))}</span>}</div>{row.rate!==null&&<div className="p-mc-track"><div style={{width:`${row.rate/max*100}%`}}><Bar values={row} revenue={row.total}/></div></div>}</td>
        </tr>;})}</tbody>
    </table></div>
    {rows.length>3&&<button type="button" className={`p-linkBtn p-mc-all ${rows.length<=6?'is-phone':''}`} onClick={()=>setAll(!all)}>{all?'Ver menos meses':'Ver todos los meses'}</button>}
    {unknown&&<p className="p-mc-foot">La raya en Publicidad es un mes del que Mercado Libre ya no nos da el gasto: ese total no la incluye.</p>}
  </div>;
}

// Los cargos por tipo. Cada tipo se abre para ver qué incluye, con el nombre que le pone Mercado Libre.
function Groups({groups,perceptions}:{groups:ChargeGroup[];perceptions:number}) {
  return <div className="p-mc-groups">{groups.map(group=>{
    const net=group.charged-group.returned;
    return <details key={group.category}><summary><ChevronDown className="p-i" aria-hidden="true"/><span className="p-mc-gname">{group.label}</span>{group.returned>0&&<span className="p-mc-back">{`Te devolvieron ${pesos(group.returned)}`}</span>}<b className="p-mono">{pesos(net)}</b></summary>
      <ul>{group.concepts.map(row=><li key={row.name}><span translate="no">{row.name}</span>{row.returned>0&&row.charged>0&&<small>{`${pesos(row.charged)} menos ${pesos(row.returned)}`}</small>}<b className="p-mono">{pesos(row.charged-row.returned)}</b></li>)}</ul></details>;
  })}{perceptions>0&&<p className="p-mc-extra"><span className="p-mc-gname">Percepciones de impuestos</span><b className="p-mono">{pesos(perceptions)}</b></p>}</div>;
}

const KINDS:Array<[Perception['kind'],string]>=[['iva','IVA'],['iibb','Ingresos Brutos'],['other','Otras']];
function Perceptions({rows,total}:{rows:Perception[];total:number}) {
  const sums=KINDS.map(([kind,label])=>({label,amount:rows.filter(row=>row.kind===kind).reduce((sum,row)=>sum+row.amount,0)})).filter(row=>row.amount>0);
  return <div className="p-card"><div className="p-cardHead"><div><h3>Percepciones, para tu contador</h3><span className="p-sub">Impuestos que Mercado Libre te cobra por adelantado. Rentia no los resta de tu ganancia.</span></div></div>
    {sums.map(row=><p className="p-mc-line" key={row.label}><span>{row.label}</span><b className="p-mono">{pesos(row.amount)}</b></p>)}
    <p className="p-mc-line is-total"><span>Total</span><b className="p-mono">{pesos(rows.length?rows.reduce((sum,row)=>sum+row.amount,0):total)}</b></p>
    <p className="p-mc-foot">Pasale el Excel: tiene cada una con su base y su comprobante. Con eso te puede decir cuáles recuperás.</p></div>;
}

function Loose({rows,onNavigate}:{rows:LooseCharge[];onNavigate:(section:string)=>void}) {
  const pending=rows.some(row=>!row.deducted);
  return <div className="p-card"><div className="p-cardHead"><div><h3>Cargos que no son de una venta</h3><span className="p-sub">Fijate cuáles ya se restan de tu ganancia.</span></div></div>
    {rows.map(row=><p className="p-mc-line" key={row.category}><span>{row.label}<small className={row.deducted?'is-ok':'is-off'}>{row.category==='payments'?'Rentia ya la resta en cada venta de tu tienda. No la cargues como gasto.':row.deducted?'Rentia ya lo resta de tu ganancia':'Rentia no lo resta de tu ganancia'}</small></span><b className="p-mono">{pesos(row.amount)}</b></p>)}
    {pending&&<><p className="p-mc-foot">Si querés que se reste, cargalo como un gasto del mes.</p><button type="button" className="p-btn p-small" onClick={()=>onNavigate('configuracion')}>Cargar un gasto</button></>}</div>;
}

function Check({control}:{control:Control}) {
  const [all,setAll]=useState(false),rows=all?control.rows:control.rows.slice(0,5),same=control.orders-control.different,more=control.extra>0;
  return <div className="p-card"><div className="p-cardHead"><div><h3>¿Te cobraron lo que corresponde?</h3><span className="p-sub">Comparamos lo que te facturaron por cada venta con lo que Rentia ya había restado.</span></div></div>
    {!control.different?<p className="p-mc-ok"><CircleCheck className="p-i" aria-hidden="true"/><span>{control.orders===1?'Coincide la única venta que ya está en una factura.':`Coinciden las ${count(control.orders)} ventas que ya están en una factura.`}</span></p>:<>
      <p className="p-mc-warn"><TriangleAlert className="p-i" aria-hidden="true"/><span><b>{control.different===1?'En 1 venta te facturaron otro importe.':`En ${count(control.different)} ventas te facturaron otro importe.`}</b> <span>{same===1?'La otra coincide.':same>1?`Las otras ${count(same)} coinciden.`:''}</span> {Math.abs(control.extra)>=1&&<span>{more?`En total, tu ganancia es ${pesos(control.extra*100,0)} menor que la que ves en Rentia.`:`En total, tu ganancia es ${pesos(-control.extra*100,0)} mayor que la que ves en Rentia.`}</span>}</span></p>
      <div className="p-tableWrap"><table className="p-mc-check"><thead><tr><th>Venta</th><th className="p-r">Restó Rentia</th><th className="p-r">Te facturaron</th><th className="p-r">Diferencia</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.orderId}><td><b translate="no">{`#${row.orderNumber||row.orderId}`}</b><small className="p-sub">{shortDay(row.date.slice(0,10))}</small></td><td className="p-r"><small>Restó Rentia</small><span className="p-mono">{pesos(row.ours*100)}</span></td><td className="p-r"><small>Te facturaron</small><span className="p-mono">{pesos(row.billed*100)}</span></td><td className="p-r"><small>Diferencia</small><b className={`p-mono ${row.diff>0?'is-up':'is-down'}`}>{row.diff>0?`${pesos(row.diff*100)} de más`:`${pesos(-row.diff*100)} de menos`}</b></td></tr>)}</tbody></table></div>
      {control.rows.length>5&&<button type="button" className="p-linkBtn" onClick={()=>setAll(!all)}>{all?'Ver menos':`Ver ${control.rows.length-5} más`}</button>}
      <p className="p-mc-foot">Si no reconocés un cobro, podés reclamarlo en Mercado Libre, desde Facturación.</p></>}
  </div>;
}

export default function MeliCharges({canManage,money,onNavigate}:{canManage:boolean;money:Money;onNavigate:(section:string)=>void}) {
  const [view,setView]=useState<ChargesView|null>(null),[failed,setFailed]=useState(false),[running,setRunning]=useState(false),[tried,setTried]=useState(''),[file,setFile]=useState<'idle'|'busy'|'error'>('idle');
  const [chosen,setChosen]=useState<{group:string;period:string}|null>(null),[order,setOrder]=useState(''),[draft,setDraft]=useState('');
  const asked=useRef(false),alive=useRef(true);
  const load=useCallback(async()=>{
    const params=new URLSearchParams();
    if(chosen){params.set('group',chosen.group);params.set('period',chosen.period);}
    if(order)params.set('order',order);
    try {
      const response=await fetch(`${API}?${params}`,{cache:'no-store'});if(!response.ok)throw new Error();
      const value=await response.json() as ChargesView;if(alive.current){setView(value);setFailed(false);}
      return value;
    } catch { if(alive.current)setFailed(true);return null; }
  },[chosen,order]);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  // Desde el detalle de una venta se llega con su número.
  useEffect(()=>{const id=new URLSearchParams(window.location.search).get('billing-order')||'';if(!/^\d{1,25}$/.test(id))return;const timer=window.setTimeout(()=>{setOrder(id);setDraft(id);},0);return ()=>window.clearTimeout(timer);},[]);
  const answer=useRef<HTMLDivElement>(null),answered=view?.order?.id;
  useEffect(()=>{if(answered)answer.current?.scrollIntoView({block:'center'});},[answered]);
  const update=useCallback(async(force:boolean)=>{
    setRunning(true);setTried('');let result:{pending?:boolean;error?:string|null;retryAt?:number}|null=null;
    try {
      // Una factura grande se lee por tandas.
      for(let round=0;round<40&&alive.current;round++) {
        const response=await fetch(`${API}${force&&!round?'?force=1':''}`,{method:'POST'});if(!response.ok)throw new Error();
        result=await response.json();
        if(!result?.pending)break;
        // Mercado Libre acepta pocos pedidos por minuto: se espera y se sigue donde quedó.
        const wait=(result.retryAt||0)-Date.now(),slow=!result.error&&wait>0&&wait<=90_000;
        if(result.error||wait>90_000)break;
        await load();
        if(slow)await new Promise(resolve=>window.setTimeout(resolve,Math.max(1000,wait+500)));
      }
    } catch { result={error:'failed'}; }
    if(!alive.current)return;
    setRunning(false);await load();
    if(force&&alive.current)setTried(result?.error==='mercadolibre_permission_missing'?'Probamos recién y Mercado Libre todavía no nos deja verla.':result?.error?'Mercado Libre no respondió bien. Probamos de nuevo solos más tarde.':'');
  },[load]);
  useEffect(()=>{const timer=window.setTimeout(()=>{void load().then(value=>{if(value?.sync.due&&canManage&&!asked.current){asked.current=true;void update(false);}});},0);return ()=>window.clearTimeout(timer);},[load,update,canManage]);

  async function download() {
    if(!view)return;
    setFile('busy');
    try {
      let detail:ChargesExport={charges:[],perceptions:[]};
      if(view.invoice){const response=await fetch(`${API}?${new URLSearchParams({detail:'1',group:view.invoice.group,period:view.invoice.period})}`,{cache:'no-store'});if(!response.ok)throw new Error();detail=await response.json() as ChargesExport;}
      const language=panelLanguage(),say=await sayIn(language),locale=language==='en'?'en-US':language==='pt'?'pt-BR':'es-AR';
      const name=(month:string)=>new Intl.DateTimeFormat(locale,{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T12:00:00Z`));
      const url=URL.createObjectURL(new Blob([xlsxBook(chargesBook(view,detail,say,name))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-cargos-mercado-libre.xlsx',language,say);document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setFile('idle');
    } catch { setFile('error'); }
  }

  const invoice=view?.invoice,sync=view?.sync;
  const head=<div className="p-head"><div><div className="p-eyebrow">MERCADO LIBRE</div><h1>Cargos de <em>Mercado Libre</em></h1><p>Cuánto se queda de tus ventas, qué te factura y si coincide con lo que Rentia ya restó.</p></div>
    {view?.connected&&(view.months.length>0||invoice)&&<div className="p-actions"><button type="button" className="p-btn" disabled={file==='busy'} onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/><span>{file==='busy'?'Preparando…':'Descargar Excel'}</span></button></div>}</div>;
  if(!view)return <section className="p-mc">{head}{failed?<RetryNotice title="No pudimos cargar los cargos" text="Tus datos están guardados. Probá de nuevo." onRetry={()=>void load()}/>:<p className="p-empty" aria-live="polite">Sumando lo que se quedó Mercado Libre…</p>}</section>;
  if(!view.connected)return <section className="p-mc">{head}<div className="p-notice"><div><b>Conectá Mercado Libre para ver sus cargos</b><p>Rentia los lee de cada venta y de tu factura.</p></div>{canManage&&<a className="p-btn p-primary" href={RECONNECT}>Conectar</a>}</div></section>;

  const state=invoice&&invoiceState(invoice,view.today),Icon=state?.kind==='paid'?CircleCheck:state?.kind==='late'?TriangleAlert:CalendarClock,both=new Set(view.invoices.map(row=>row.group)).size>1;
  const perceptions=invoice?.detail?.perceptions||[],perceptionsTotal=invoice?.detail?.perceptionsTotal||0,hasPerceptions=perceptions.length>0||perceptionsTotal>0,hasLoose=Boolean(invoice?.loose.length);
  return <section className="p-mc">{head}
    {file==='error'&&<p className="p-sub p-warnLine" role="alert">No pudimos armar el Excel. Intentá de nuevo.</p>}
    {failed&&<p className="p-sub p-warnLine" role="alert">No pudimos actualizar esta pantalla. Lo que ves es lo último que teníamos.</p>}
    {view.keeps?<Verdict keeps={view.keeps} money={money}/>:<div className="p-empty">Todavía no hay ventas cobradas de Mercado Libre en los últimos 12 meses.</div>}
    {sync?.permission&&<div className="p-card p-mc-ask"><TriangleAlert aria-hidden="true"/><div>
      <h3>{sync.permission==='reconnect'?'Para ver tu factura, volvé a conectar Mercado Libre':'Mercado Libre todavía no nos deja ver tu factura'}</h3>
      <p>{sync.permission==='reconnect'?'Hace falta un permiso que antes no se pedía. Es un minuto: entrás a Mercado Libre, aceptás y volvés. No se pierde nada de lo que ya tenés.':'La conexión está bien, pero Mercado Libre no nos muestra la factura. Probá de nuevo más tarde y, si sigue igual, escribinos.'}</p>
      <p>Mientras tanto, lo que ves acá sale de cada venta.</p>
      {tried&&<p className="p-mc-tried" role="status">{tried}</p>}
      <div className="p-mc-buttons">{canManage?<>{sync.permission==='reconnect'?<a className="p-btn p-primary" href={RECONNECT}>Volver a conectar</a>:<a className="p-btn p-primary" href={HELP}>Escribinos</a>}<button type="button" className={`p-btn ${running?'p-spin':''}`} disabled={running} onClick={()=>void update(true)}><RefreshCw className="p-i" aria-hidden="true"/><span>{running?'Probando…':'Probar ahora'}</span></button></>:<small>Solo quien administra la cuenta puede hacerlo.</small>}</div>
    </div></div>}
    {view.months.length>0&&<Months rows={view.months} money={money} adsOff={view.adsOff}/>}
    {invoice&&state?<div className="p-card p-mc-invoice">
      <div className="p-cardHead"><div><h3>Tu factura</h3><span className="p-sub">{`Del ${dayMonth(invoice.from)} al ${dayMonth(invoice.to)}.`}</span></div>
        {view.invoices.length>1&&<span className="p-input p-mc-pick"><RpSelect aria-label="Elegir factura" value={`${invoice.group}:${invoice.period}`} onChange={event=>{const [group,period]=event.target.value.split(':');setChosen({group,period});}}>{view.invoices.map(row=><option key={`${row.group}:${row.period}`} value={`${row.group}:${row.period}`}>{!both?`Del ${shortDay(row.from)} al ${shortDay(row.to)}`:row.group==='ML'?`Mercado Libre, del ${shortDay(row.from)} al ${shortDay(row.to)}`:`Mercado Pago, del ${shortDay(row.from)} al ${shortDay(row.to)}`}</option>)}</RpSelect></span>}</div>
      <div className="p-mc-total"><div><small>{state.kind==='open'?'Va sumando':'Total'}</small><b className="p-mono">{pesos(invoice.amount)}</b></div><span className={`p-chip p-${state.tone}`}><Icon className="p-i" aria-hidden="true"/>{state.chip}</span></div>
      <p className="p-mc-when">{state.kind==='open'?<><span>{`Cierra el ${dayMonth(invoice.to)}.`}</span> {invoice.expiresAt&&<span>{`Vence el ${dayMonth(invoice.expiresAt)}.`}</span>}</>:state.kind==='paid'?'No queda nada por pagar.':<><b>{`Te falta pagar ${pesos(invoice.unpaid)}.`}</b> <span>{invoice.expiresAt?state.kind==='late'?`Venció el ${dayMonth(invoice.expiresAt)}.`:`Vence el ${dayMonth(invoice.expiresAt)}.`:''}</span></>}</p>
      {invoice.detail&&(invoice.detail.fromSales>0||invoice.detail.paid>0||invoice.detail.creditNotes>0)&&<div className="p-mc-paid">
        {invoice.detail.fromSales>0&&<p className="p-mc-line"><span>Ya te lo descontaron de tus ventas</span><b className="p-mono">{pesos(invoice.detail.fromSales)}</b></p>}
        {invoice.detail.paid>0&&<p className="p-mc-line"><span>Lo pagaste aparte</span><b className="p-mono">{pesos(invoice.detail.paid)}</b></p>}
        {invoice.detail.creditNotes>0&&<p className="p-mc-line"><span>Te lo devolvieron</span><b className="p-mono">{pesos(invoice.detail.creditNotes)}</b></p>}</div>}
      {invoice.groups.length>0&&<><h4>Qué te cobraron</h4><Groups groups={invoice.groups} perceptions={invoice.groups.some(group=>group.category==='taxes')?0:perceptionsTotal}/></>}
      {!invoice.complete&&<p className="p-mc-foot">{running?'Todavía estamos trayendo los cargos uno por uno.':'Los cargos uno por uno se terminan de traer solos.'}</p>}
      {invoice.otherCurrency>0&&<p className="p-mc-foot">{invoice.otherCurrency===1?'Hay 1 cargo en otra moneda: está en el Excel y no se suma acá.':`Hay ${count(invoice.otherCurrency)} cargos en otra moneda: están en el Excel y no se suman acá.`}</p>}
      <form className="p-mc-find" onSubmit={event=>{event.preventDefault();setOrder(draft.replace(/\D/g,'').slice(0,25));}}><b id="p-mc-find">¿Qué te cobraron por una venta?</b><label className="p-search"><Search className="p-i" aria-hidden="true"/><input aria-labelledby="p-mc-find" inputMode="numeric" value={draft} onChange={event=>setDraft(event.target.value)} placeholder="Número de venta"/></label><button type="submit" className="p-btn">Buscar</button></form>
      {view.order&&<div className="p-mc-order" ref={answer} aria-live="polite"><p><b>{`Venta #${view.order.id}`}</b></p>{view.order.charges.length?view.order.charges.map((row,index)=><p className="p-mc-line" key={index}><span><span translate="no">{row.name}</span>{row.date&&<small>{shortDay(row.date)}</small>}</span><b className="p-mono">{pesos(row.credit?-row.amount:row.amount)}</b></p>):<p className="p-sub">Todavía no aparece en ninguna de tus facturas. Fijate que el número esté completo.</p>}</div>}
    </div>:!sync?.permission&&<div className="p-notice"><div><b>{running||!sync?.error?'Trayendo tu factura de Mercado Libre':'Mercado Libre no nos pasó tu factura'}</b><p>{running||!sync?.error?'La primera vez puede tardar unos minutos. Podés seguir usando Rentia.':'Lo intentamos de nuevo solos esta noche.'}</p></div></div>}
    {(hasPerceptions||hasLoose)&&<div className={`p-mc-pair ${hasPerceptions&&hasLoose?'':'is-one'}`}>{hasPerceptions&&<Perceptions rows={perceptions} total={perceptionsTotal}/>}{hasLoose&&<Loose rows={invoice!.loose} onNavigate={onNavigate}/>}</div>}
    {view.control&&view.control.orders>0&&<Check control={view.control}/>}
    {sync?.updatedAt&&<div className="p-mc-sync"><span>{`Factura leída el ${new Date(sync.updatedAt).toLocaleString('es-AR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}.`}</span><span>Se actualiza sola todas las noches.</span>{canManage&&<button type="button" className={`p-linkBtn ${running?'p-spin':''}`} disabled={running} onClick={()=>void update(true)}>{running?'Actualizando…':'Actualizar ahora'}</button>}{tried&&!sync.permission&&<span role="status">{tried}</span>}</div>}
  </section>;
}
