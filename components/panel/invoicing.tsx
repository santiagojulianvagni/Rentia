'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Ban, Check, ChevronDown, CircleAlert, Download, FileText, Loader2, Mail, MailX, RotateCcw, Search, Undo2, X } from 'lucide-react';
import { confirmDialog } from './rp-confirm';
import RpSelect from './rp-select';
import InvoicingSetup from './invoicing-setup';
import { ARCA_DOWN, CHANNELS, CONDITION, cents, cuitLabel, NO_CONNECTION, postJson, type InvoiceRow, type InvoicingView } from './invoicing-shared';
import { INVOICE_TABS, INVOICE_TAB_LABELS, invoicingProblem, monthLabel, PROBLEM_TEXT, type InvoiceTab } from '../../lib/invoice-list';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { invoiceBook, type InvoiceLineOut } from '../../lib/invoice-book';
import { xlsxBook } from '../../lib/xlsx-file';
import './invoicing.css';
import '../../app/panel/area-aj-ordenes.css';
import '../../app/panel/area-cuenta.css';

// Facturación electrónica: la tienda le da permiso a Rentia en ARCA y Rentia factura sus ventas cobradas (Factura B o C).
// Arriba, los avisos y la configuración en 4 pasos; abajo, las facturas.

const shortDay=(value:string)=>{const iso=value.length===8?`${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}`:value.slice(0,10);return `${iso.slice(8,10)}/${iso.slice(5,7)}`;};
const voucher=(invoice:InvoiceRow)=>`${invoice.kind==='factura'?'Factura':'Nota de crédito'} ${invoice.letter}${invoice.number?` ${String(invoice.pointOfSale).padStart(5,'0')}-${String(invoice.number).padStart(8,'0')}`:''}`;
const productsLabel=(invoice:InvoiceRow)=>{const units=invoice.lines.filter(line=>line.description!=='Envío').reduce((sum,line)=>sum+line.quantity,0);if(!units)return '';return `${units} ${units===1?'producto':'productos'}${invoice.lines.some(line=>line.description==='Envío')?' + envío':''}`;};
const doubtful=(invoice:InvoiceRow)=>invoice.status==='draft'&&Boolean(invoice.statusDetail);
const sendable=(invoice:InvoiceRow)=>invoice.status==='draft'&&!invoice.statusDetail;

const STATUS:Record<InvoiceRow['status'],[label:string,tone:string]>={draft:['Para aprobar','info'],pending:['Emitiendo','wait'],issuing:['Emitiendo','wait'],authorized:['Emitida','ok'],rejected:['Rechazada','bad'],needs_review:['Revisar','bad'],external:['Facturada aparte','off'],skipped:['No se factura','off']};
const statusOf=(invoice:InvoiceRow)=>invoice.creditDue?['Venta anulada','bad'] as const:doubtful(invoice)?['Con duda','wait'] as const:STATUS[invoice.status];
const CREDIT_DUE='Esta venta se anuló o se devolvió y ya tenía factura. Para dejarla en cero, hacele la nota de crédito.';
// Qué decir de cada una que necesita una decisión.
const reasonOf=(invoice:InvoiceRow)=>invoice.creditDue?CREDIT_DUE:invoice.status==='authorized'?null:invoice.statusDetail;
const MAIL_TEXT:Partial<Record<NonNullable<InvoiceRow['emailStatus']>,string>>={sent:'Mail enviado al comprador.',no_email:'El comprador no dejó mail.',unavailable:'El canal no nos pasa el mail del comprador. Si lo tenés, se la mandamos.',uploaded:'Subida a la venta de Mercado Libre, que le avisa al comprador.',not_applicable:'Mercado Libre acepta un solo PDF por venta: esta no se sube.',failed:'El mail al comprador no salió.'};
const MAIL_RESULT:Record<string,string>={sent:'Listo, el mail salió.',later:'El mail no pudo salir ahora. Probá de nuevo en un rato.',no_email:'El comprador no dejó mail en la compra. Escribilo vos y lo mandamos.',unavailable:'No tenemos el mail del comprador. Escribilo vos y lo mandamos.',failed:'El mail no salió. Fijate que la dirección esté bien escrita.'};
const EMPTY:Record<InvoiceTab,string>={approve:'No hay facturas esperando tu aprobación.',review:'Nada para revisar. Todo en orden.',issued:'Todavía no hay facturas emitidas.',all:'Todavía no hay facturas.'};
// Mientras se emiten, la pantalla mira el avance cada 3 segundos; si nada avanza en 2 minutos, deja de mirar.
const POLL_MS=3000,POLL_LIMIT=40;

type Action='credit-note'|'discard'|'external'|'skip'|'keep';
const ACTIONS:Record<Action,{title:string;message:string;confirm:string;done:string;danger?:boolean}>={
  'credit-note':{title:'¿Hacer la nota de crédito?',message:'Anula la factura por el total y se le manda al comprador. No se puede deshacer.',confirm:'Hacer nota de crédito',done:'La nota de crédito ya va para ARCA.',danger:true},
  keep:{title:'¿Dejar la factura como está?',message:'La venta se anuló, pero la factura sigue contando en lo que facturaste. Si después cambiás de idea, la nota de crédito se puede hacer igual.',confirm:'Dejarla así',done:'Listo, la dejamos como está.'},
  discard:{title:'¿Volver a armarla?',message:'Nunca llegó a ARCA. La armamos de nuevo con los datos actuales de la venta.',confirm:'Volver a armarla',done:'Listo, la estamos armando de nuevo.'},
  external:{title:'¿Ya la facturaste por otro lado?',message:'Rentia no la va a facturar. Si te equivocaste, lo podés deshacer.',confirm:'Sí, ya está facturada',done:'Listo, Rentia no la factura.'},
  skip:{title:'¿No facturar esta venta?',message:'Queda afuera hasta que elijas volver a facturarla.',confirm:'No facturar',done:'Listo, queda sin facturar.'},
};

export default function Invoicing({canManage}:{canManage:boolean}) {
  const [view,setView]=useState<InvoicingView|null>(null);
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState('');
  const [message,setMessage]=useState<{text:string;bad?:boolean}|null>(null);
  const [setupOpen,setSetupOpen]=useState(false);
  const [tab,setTab]=useState<InvoiceTab|null>(null);
  const [month,setMonth]=useState('');
  const [channel,setChannel]=useState('');
  const [query,setQuery]=useState('');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<Set<number>>(new Set());
  const [expanded,setExpanded]=useState<number|null>(null);
  const [mailFor,setMailFor]=useState<{id:number;email:string}|null>(null);
  // Cuántas salieron juntas, para mostrar el avance.
  const [batch,setBatch]=useState(0);
  const [stalled,setStalled]=useState(0);
  const turn=useRef(0);
  const sendingBefore=useRef(0);

  const load=useCallback(async(poll=false)=>{
    const mine=++turn.current,params=new URLSearchParams();
    if(tab)params.set('tab',tab);
    if(month)params.set('month',month);
    if(channel)params.set('channel',channel);
    if(search)params.set('q',search);
    if(page>1)params.set('page',String(page));
    if(poll)params.set('poll','1');
    const response=await fetch(`/api/invoicing?${params}`,{cache:'no-store'});
    if(!response.ok)throw new Error();
    const data=await response.json() as InvoicingView;
    if(mine!==turn.current)return;
    const sending=data.summary.sending,moved=sending!==sendingBefore.current;
    sendingBefore.current=sending;
    setView(data);setFailed(false);setStalled(current=>moved?0:current+1);
    setBatch(current=>sending?Math.max(current,sending):0);
  },[tab,month,channel,search,page]);
  useEffect(()=>{const timer=window.setTimeout(()=>{load().catch(()=>setFailed(true));},0);return ()=>window.clearTimeout(timer);},[load]);
  useEffect(()=>{const timer=window.setTimeout(()=>{setSearch(query.trim());setPage(1);},300);return ()=>window.clearTimeout(timer);},[query]);

  const settings=view?.settings??null,problem=settings&&view?.active?invoicingProblem(settings.status):null,sending=view?.summary.sending??0;
  const unchecked=Boolean(view?.active&&settings?.status==='pending'),blocked=Boolean(problem||unchecked);
  const polling=sending>0&&!blocked&&stalled<POLL_LIMIT;
  useEffect(()=>{
    if(!polling)return;
    const timer=window.setTimeout(()=>{load(true).catch(()=>setStalled(current=>current+1));},POLL_MS);
    return ()=>window.clearTimeout(timer);
  },[polling,stalled,view,load]);

  const pick=(next:InvoiceTab)=>{setTab(next);setPage(1);setSelected(new Set());setExpanded(null);};
  async function run(key:string,work:()=>Promise<{text:string;bad?:boolean}|null>) {
    setBusy(key);setMessage(null);
    try{const result=await work();setStalled(0);await load();setMessage(result);}
    catch{setMessage({text:NO_CONNECTION,bad:true});}
    finally{setBusy('');}
  }
  async function approve(ids:number[]|null,count:number,total:number) {
    const one=count===1;
    if(!await confirmDialog({title:one?'¿Emitir esta factura?':`¿Emitir ${count.toLocaleString('es-AR')} facturas?`,message:`${one?`Es de ${cents(total)}.`:`Suman ${cents(total)}.`}\n\n${one?'Se manda a ARCA y al comprador.':'Se mandan a ARCA y a cada comprador.'}\n\nUna factura emitida no se borra: solo se anula con una nota de crédito.`,confirmLabel:one?'Emitir':'Emitir todas',cancelLabel:'Todavía no'}))return;
    await run('approve',async()=>{
      const {ok}=await postJson('/api/invoicing/approve',ids?{ids}:{all:{...(month?{month}:{}),...(channel?{channel}:{}),...(search?{query:search}:{})}});
      setSelected(new Set());
      return ok?null:{text:'No quedaba ninguna para emitir. Puede que ya hayan salido.',bad:true};
    });
  }
  async function act(invoice:InvoiceRow,kind:Action) {
    const texts=ACTIONS[kind];
    if(!await confirmDialog({title:texts.title,message:texts.message,confirmLabel:texts.confirm,danger:texts.danger}))return;
    await run(`${kind}-${invoice.id}`,async()=>{
      const {ok}=await postJson(`/api/invoicing/${kind}`,{id:invoice.id});
      return ok?{text:texts.done}:{text:'Esta factura cambió mientras la mirabas. Fijate cómo quedó.',bad:true};
    });
  }
  async function send(invoice:InvoiceRow,email?:string) {
    if(!email&&!await confirmDialog({title:'¿Reenviar el mail al comprador?',message:'Le volvemos a mandar el PDF de este comprobante.',confirmLabel:'Reenviar'}))return;
    await run(`mail-${invoice.id}`,async()=>{
      const {ok,data}=await postJson('/api/invoicing/resend',{id:invoice.id,...(email?{email}:{})}),result=String(data.result||'failed');
      if(ok&&result==='sent')setMailFor(null);
      else if(ok&&!email&&(result==='no_email'||result==='unavailable'))setMailFor({id:invoice.id,email:''});
      return {text:MAIL_RESULT[ok?result:'failed'],bad:!ok||result!=='sent'};
    });
  }
  const recheck=()=>run('recheck',async()=>{const {ok,data}=await postJson('/api/invoicing/verify',{});return !ok?{text:ARCA_DOWN,bad:true}:(data.settings as {status?:string}|null)?.status==='verified'?{text:'Listo: ARCA confirmó que está todo bien.'}:null;});
  async function download() {
    setBusy('excel');setMessage(null);
    try {
      const params=new URLSearchParams();
      if(month)params.set('month',month);
      if(channel)params.set('channel',channel);
      if(search)params.set('q',search);
      const response=await fetch(`/api/invoicing/export?${params}`);
      if(!response.ok)throw new Error();
      const items=(await response.text()).split('\n').filter(Boolean).map(line=>JSON.parse(line) as InvoiceLineOut),language=panelLanguage(),say=await sayIn(language);
      if(!items.length){setMessage({text:'No hay facturas emitidas con ese filtro.',bad:true});return;}
      const book=invoiceBook(items,{store:settings?.businessName??'',cuit:cuitLabel(settings?.cuit??''),period:month?say(monthLabel(month)):say('Todos los meses'),channel:channel?CHANNELS[channel as keyof typeof CHANNELS].label:''},say);
      const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn(`rentia-facturas${month?`-${month}`:''}.xlsx`,language,say);document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setMessage({text:'No pudimos armar el Excel. Probá de nuevo.',bad:true});}
    finally{setBusy('');}
  }

  if(!view)return failed?<div className="p-card p-fxEmpty">No pudimos cargar la facturación.<button type="button" className="p-btn p-small" onClick={()=>{setFailed(false);load().catch(()=>setFailed(true));}}>Probar de nuevo</button></div>:<div className="p-card p-fxEmpty"><Loader2 className="p-i p-fxSpin" aria-hidden="true"/> Cargando…</div>;

  const current=tab??view.tab,{list,summary,monthEnd}=view,letter=settings?.ivaCondition==='responsable_inscripto'?'B':'C',filtered=Boolean(month||channel||search);
  const showSetup=!view.active||setupOpen,done=Math.max(0,batch-sending),rows=list.invoices,chosen=rows.filter(invoice=>selected.has(invoice.id)),pages=Math.max(1,Math.ceil(list.counts[current]/list.pageSize));
  const spin=(key:string,icon:ReactNode)=>busy===key?<Loader2 className="p-i p-fxSpin" aria-hidden="true"/>:icon;

  return <div className="p-fx">
    <div className="p-head">
      <div><div className="p-eyebrow">VENTAS · ARCA</div><h1>Facturación electrónica</h1><p>Rentia factura tus ventas cobradas en ARCA, a tu nombre, y le manda el PDF a cada comprador.</p></div>
      {view.active&&<div className="p-actions">
        <button type="button" className="p-btn" disabled={busy==='excel'} onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/><span>{busy==='excel'?'Armando el Excel…':'Descargar Excel'}</span></button>
        <button type="button" className="p-btn" onClick={()=>setSetupOpen(open=>!open)}>{setupOpen?'Cerrar configuración':'Configuración'}</button>
      </div>}
    </div>

    {view.environment==='homologacion'&&<div className="p-fxTest"><CircleAlert className="p-i" aria-hidden="true"/><span>Modo prueba: las facturas salen del servidor de pruebas de ARCA y no tienen validez fiscal.</span></div>}
    {!view.ready&&<div className="p-fxTest"><CircleAlert className="p-i" aria-hidden="true"/><span>La facturación se está terminando de habilitar. Podés dejar todo configurado.</span></div>}

    {blocked&&settings&&<div className="p-fxAlert" role="alert">
      <CircleAlert aria-hidden="true"/>
      <div><b>{problem?PROBLEM_TEXT[problem].title:'Falta comprobar tu configuración con ARCA'}</b><span>{problem?PROBLEM_TEXT[problem].detail:'Hasta que ARCA la confirme no salen facturas nuevas.'}</span><span>Tus ventas no se pierden: cuando se arregle, se facturan las que quedaron esperando.</span></div>
      {canManage&&<div className="p-fxAlertActions">{problem&&!setupOpen&&<button type="button" className="p-btn p-small" onClick={()=>setSetupOpen(true)}>Ver cómo arreglarlo</button>}<button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void recheck()}>{spin('recheck',<RotateCcw className="p-i" aria-hidden="true"/>)}Comprobar ahora</button></div>}
    </div>}
    {monthEnd&&<div className="p-fxMonth">
      <CircleAlert aria-hidden="true"/>
      <div><b>{monthEnd.count===1?`Te falta facturar 1 venta de este mes, por ${cents(monthEnd.totalCents)}`:`Te falta facturar ${monthEnd.count.toLocaleString('es-AR')} ventas de este mes, por ${cents(monthEnd.totalCents)}`}</b><span>{monthEnd.daysLeft<=0?'Hoy es el último día. Las que emitas mañana salen con fecha del mes que viene.':monthEnd.daysLeft===1?'Queda 1 día. Las que emitas el mes que viene salen con fecha del mes que viene.':`Quedan ${monthEnd.daysLeft} días. Las que emitas el mes que viene salen con fecha del mes que viene.`}</span></div>
      {summary.drafts>0&&current!=='approve'&&<button type="button" className="p-btn p-small" onClick={()=>pick('approve')}>Ver las que esperan</button>}
    </div>}
    {message&&<div className={message.bad?'p-fxError p-fxMessage':'p-note p-fxMessage'} role="status">{message.text}</div>}

    {showSetup&&<InvoicingSetup key={view.active?'active':'setup'} view={view} canManage={canManage} onSaved={()=>load()} onActivated={()=>{pick('approve');setMessage({text:'Facturación activada. Mirá las primeras facturas y aprobalas para emitirlas.'});}}/>}
    {view.active&&settings&&!setupOpen&&<p className="p-fxWho"><b translate="no">{settings.businessName}</b><span>{CONDITION[settings.ivaCondition]}</span><span>{`Factura ${letter}`}</span><span>{`Punto de venta ${settings.pointOfSale}`}</span><span>{settings.mode==='auto'?'Salen solas al cobrar':'Las aprobás vos'}</span></p>}

    {view.active&&<>
      <div className="p-fxKpis">
        <div className="p-card p-kpi"><span className="p-sub">Facturado este mes</span><b className="p-mono">{cents(summary.monthCents)}</b><small className="p-sub">{summary.monthCount===1?(letter==='B'?`1 comprobante · IVA ${cents(summary.monthIvaCents)}`:'1 comprobante'):letter==='B'?`${summary.monthCount.toLocaleString('es-AR')} comprobantes · IVA ${cents(summary.monthIvaCents)}`:`${summary.monthCount.toLocaleString('es-AR')} comprobantes`}</small></div>
        <div className="p-card p-kpi"><span className="p-sub">Para aprobar</span><b className="p-mono">{summary.drafts.toLocaleString('es-AR')}</b><small className="p-sub">{summary.drafts?`por ${cents(summary.draftCents)}`:'nada esperando'}</small></div>
        <div className="p-card p-kpi"><span className="p-sub">Para revisar</span><b className={`p-mono ${summary.review?'p-fxRed':''}`}>{summary.review.toLocaleString('es-AR')}</b><small className="p-sub">{summary.review?'no salen solas':'todo en orden'}</small></div>
      </div>

      {sending>0&&!blocked&&<div className="p-card p-fxProgress" role="status">
        <div><b>{polling?`Emitiendo: ${Math.min(done+1,batch)} de ${batch}`:sending===1?'Queda 1 esperando a ARCA':`Quedan ${sending} esperando a ARCA`}</b><span>{polling?'Podés cerrar la página: siguen saliendo solas.':'ARCA está tardando. Rentia las vuelve a intentar sola.'}</span></div>
        <div className="p-fxBar" role="progressbar" aria-valuemin={0} aria-valuemax={batch} aria-valuenow={done} aria-label="Facturas emitidas"><i style={{width:`${batch?done/batch*100:0}%`}}/></div>
      </div>}

      <div className="p-card p-fxList">
        <div className="p-od-tools">
          <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Venta, factura o producto" aria-label="Buscar una factura por número de venta, de factura, CAE o producto"/>{query&&<button type="button" className="p-od-clear" onClick={()=>setQuery('')} aria-label="Borrar la búsqueda"><X aria-hidden="true"/></button>}</label>
          {(view.months.length>1||month)&&<span className="p-input p-od-pick"><RpSelect value={month} onChange={event=>{setMonth(event.target.value);setPage(1);setSelected(new Set());}} aria-label="Mes"><option value="">Mes: todos</option>{view.months.map(value=><option key={value} value={value}>{monthLabel(value)}</option>)}</RpSelect></span>}
          {(view.connected.length>1||channel)&&<span className="p-input p-od-pick"><RpSelect value={channel} onChange={event=>{setChannel(event.target.value);setPage(1);setSelected(new Set());}} aria-label="Canal"><option value="">Canal: todos</option>{view.connected.map(value=><option key={value} value={value}>{CHANNELS[value].label}</option>)}</RpSelect></span>}
        </div>
        <div className="p-od-views" role="group" aria-label="Qué facturas ver">{INVOICE_TABS.map(key=><button type="button" key={key} className={current===key?'p-on':''} aria-pressed={current===key} onClick={()=>pick(key)}><span>{INVOICE_TAB_LABELS[key]}</span><b>{list.counts[key].toLocaleString('es-AR')}</b></button>)}</div>

        {rows.length>0&&<div className="p-fxListHead">
          <span className="p-sub">{current==='review'?'Estas no salen solas. Abrí cada una y elegí qué hacer.':current==='issued'?`Suman ${cents(list.totalCents)}, con las notas de crédito restadas.`:`Suman ${cents(list.totalCents)}.`}</span>
          {current==='approve'&&canManage&&<button type="button" className="p-btn p-primary p-small" disabled={Boolean(busy)||blocked} onClick={()=>void(chosen.length?approve(chosen.map(invoice=>invoice.id),chosen.length,chosen.reduce((sum,invoice)=>sum+invoice.totalCents,0)):approve(null,list.counts.approve,list.totalCents))}>{spin('approve',<Check className="p-i" aria-hidden="true"/>)}{chosen.length===1?'Emitir la elegida':chosen.length?`Emitir las ${chosen.length} elegidas`:list.counts.approve===1?'Emitir':`Emitir las ${list.counts.approve.toLocaleString('es-AR')}`}</button>}
        </div>}
        {!rows.length?<p className="p-fxEmptyList">{filtered?'No hay ninguna con ese filtro.':EMPTY[current]}</p>:<div className={current==='approve'&&canManage?'p-fxTable':'p-fxTable p-fxNoPick'}>
          <div className="p-fxTr p-fxTh" aria-hidden="true"><span/><span>Venta</span><span>Comprobante</span><span className="p-fxNumCol">Total</span><span>Estado</span><span/></div>
          {rows.map(invoice=>{
            const open=expanded===invoice.id,[label,tone]=statusOf(invoice),reason=reasonOf(invoice),pending=['draft','needs_review','rejected'].includes(invoice.status),mailOpen=mailFor?.id===invoice.id;
            return <div key={invoice.id} className={`p-fxItem ${open?'p-open':''}`}>
              <div className="p-fxTr">
                <span>{current==='approve'&&sendable(invoice)&&canManage?<input type="checkbox" aria-label={`Elegir la venta ${invoice.orderNumber}`} checked={selected.has(invoice.id)} onChange={event=>{const next=new Set(selected);if(event.target.checked)next.add(invoice.id);else next.delete(invoice.id);setSelected(next);}}/>:null}</span>
                <span className="p-fxSale"><img src={CHANNELS[invoice.provider].logo} alt={CHANNELS[invoice.provider].label}/><span><b>#{invoice.orderNumber}</b><small>{shortDay(invoice.saleDate)}</small></span></span>
                <span className="p-fxVoucher"><b>{voucher(invoice)}</b><small>{open?productsLabel(invoice):reason??productsLabel(invoice)}</small></span>
                <span className={`p-fxNumCol p-mono ${invoice.kind==='nota_credito'?'p-fxRed':''}`}>{invoice.kind==='nota_credito'?'− ':''}{cents(invoice.totalCents)}</span>
                <span className="p-fxState"><span className={`p-fxPill p-${tone}`}>{label}</span>{invoice.status==='authorized'&&!invoice.creditDue&&(invoice.emailStatus==='sent'||invoice.emailStatus==='uploaded'?<Mail className="p-fxMail p-ok" aria-label={invoice.emailStatus==='uploaded'?'Subida a Mercado Libre':'Mail enviado'}/>:invoice.emailStatus==='failed'||invoice.emailStatus==='unavailable'||invoice.emailStatus==='no_email'?<MailX className="p-fxMail p-bad" aria-label="El comprador no la recibió por mail"/>:null)}</span>
                <button type="button" className="p-iconBtn p-fxMore" aria-label={open?'Cerrar detalle':'Ver detalle'} aria-expanded={open} onClick={()=>{setExpanded(open?null:invoice.id);setMailFor(null);}}><ChevronDown aria-hidden="true"/></button>
              </div>
              {open&&<div className="p-fxDetail">
                {reason&&<p className="p-fxReason">{reason}</p>}
                {invoice.lines.length>0&&<div className="p-fxLines">{invoice.lines.map((line,index)=><div key={index}><span>{line.description==='Envío'?<span>Envío</span>:<span translate="no">{`${line.quantity} × ${line.description}`}</span>}</span><span className="p-mono">{cents(Math.round((line.listTotal??line.total)*100))}</span></div>)}
                  {invoice.lines.some(line=>(line.listTotal??line.total)>line.total)&&<div><span>Descuento</span><span className="p-mono">− {cents(invoice.lines.reduce((sum,line)=>sum+Math.round(((line.listTotal??line.total)-line.total)*100),0))}</span></div>}
                  {invoice.letter==='B'&&<div className="p-sub"><span>IVA incluido</span><span className="p-mono">{cents(invoice.ivaCents)}</span></div>}
                </div>}
                {invoice.cae&&<p className="p-sub"><span>{`Emitida el ${invoice.invoiceDate?shortDay(invoice.invoiceDate):'—'} · CAE ${invoice.cae}`}</span>{invoice.emailStatus&&MAIL_TEXT[invoice.emailStatus]&&<><br/><span>{MAIL_TEXT[invoice.emailStatus]}</span></>}</p>}
                {mailOpen&&<form className="p-fxRow" onSubmit={event=>{event.preventDefault();void send(invoice,mailFor!.email.trim());}}><input className="p-fxInput" type="email" required value={mailFor!.email} onChange={event=>setMailFor({id:invoice.id,email:event.target.value})} placeholder="Mail del comprador" aria-label="Mail del comprador"/><button type="submit" className="p-btn p-primary p-small" disabled={Boolean(busy)}>{spin(`mail-${invoice.id}`,<Mail className="p-i" aria-hidden="true"/>)}Mandar la factura</button></form>}
                <div className="p-fxActions">
                  {invoice.creditDue&&canManage&&<><button type="button" className="p-btn p-primary p-small" disabled={Boolean(busy)||blocked} onClick={()=>void act(invoice,'credit-note')}><Undo2 className="p-i" aria-hidden="true"/>Hacer nota de crédito</button><button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void act(invoice,'keep')}>Dejarla así</button></>}
                  {pending&&canManage&&<>
                    {invoice.status==='rejected'&&<button type="button" className="p-btn p-primary p-small" disabled={Boolean(busy)||blocked} onClick={()=>void approve([invoice.id],1,invoice.totalCents)}><RotateCcw className="p-i" aria-hidden="true"/>Reintentar</button>}
                    {invoice.status==='draft'&&<button type="button" className="p-btn p-small" disabled={Boolean(busy)||blocked} onClick={()=>void approve([invoice.id],1,invoice.totalCents)}><Check className="p-i" aria-hidden="true"/>{doubtful(invoice)?'Facturarla igual':'Emitir esta'}</button>}
                    <button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void act(invoice,'external')}><FileText className="p-i" aria-hidden="true"/>Ya la facturé</button>
                    <button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void act(invoice,'skip')}><Ban className="p-i" aria-hidden="true"/>No facturar</button>
                    {invoice.status!=='draft'&&<button type="button" className="p-btn p-small p-ghost" disabled={Boolean(busy)} onClick={()=>void act(invoice,'discard')}><RotateCcw className="p-i" aria-hidden="true"/>Volver a armarla</button>}
                  </>}
                  {(invoice.status==='skipped'||invoice.status==='external')&&canManage&&<button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void act(invoice,'discard')}><RotateCcw className="p-i" aria-hidden="true"/>Volver a facturarla</button>}
                  {invoice.status==='authorized'&&<a className="p-btn p-small" href={`/api/invoicing/pdf?id=${invoice.id}`} target="_blank" rel="noreferrer"><Download className="p-i" aria-hidden="true"/>Descargar PDF</a>}
                  {invoice.status==='authorized'&&invoice.provider==='tiendanube'&&canManage&&!mailOpen&&<button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>void send(invoice)}>{spin(`mail-${invoice.id}`,<Mail className="p-i" aria-hidden="true"/>)}Reenviar mail</button>}
                  {invoice.status==='authorized'&&invoice.provider!=='mercadolibre'&&canManage&&!mailOpen&&<button type="button" className="p-btn p-small" disabled={Boolean(busy)} onClick={()=>setMailFor({id:invoice.id,email:''})}><Mail className="p-i" aria-hidden="true"/>{invoice.provider==='tiendanube'?'Mandar a otro mail':'Mandar por mail'}</button>}
                  {invoice.status==='authorized'&&invoice.kind==='factura'&&!invoice.hasCreditNote&&!invoice.creditDue&&canManage&&<button type="button" className="p-btn p-small" disabled={Boolean(busy)||blocked} onClick={()=>void act(invoice,'credit-note')}><Undo2 className="p-i" aria-hidden="true"/>Nota de crédito</button>}
                </div>
              </div>}
            </div>;
          })}
        </div>}
        {pages>1&&<nav className="p-pager" aria-label="Páginas de facturas"><span>{`Página ${list.page} de ${pages}`}</span><div className="p-pages"><button type="button" disabled={list.page<=1} onClick={()=>{setPage(list.page-1);setSelected(new Set());}} aria-label="Página anterior">‹</button><button type="button" disabled={list.page>=pages} onClick={()=>{setPage(list.page+1);setSelected(new Set());}} aria-label="Página siguiente">›</button></div></nav>}
      </div>
    </>}
  </div>;
}
