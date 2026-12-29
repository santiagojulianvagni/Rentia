'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Loader2, Receipt, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import RpDate from './rp-date';
import RpSelect from './rp-select';
import InvoicingIva from './invoicing-iva';
import { ARCA_DOWN, CHANNELS, CONDITION, cents, cuitLabel, IVA_OPTIONS, NO_CONNECTION, postJson, problemText, type Channel, type InvoicingSettings, type InvoicingView } from './invoicing-shared';

// Configuración en 4 pasos, de a uno: los hechos quedan resumidos en un renglón y los que faltan, solo con su título.
type Preview={count:number;totalCents:number};
type Point={number:number;free:boolean};
type Note={step:number;text:string;ok?:boolean};
const today=()=>new Date(Date.now()-3*3_600_000).toISOString().slice(0,10);

// CUIT de Rentia para dar el permiso en ARCA, grande y con botón para copiarlo (sin guiones, como lo pide ARCA).
function RentiaCuit({cuit,name}:{cuit:string;name:string}) {
  const [copied,setCopied]=useState(false);
  const copy=()=>{void navigator.clipboard?.writeText(cuit).then(()=>{setCopied(true);window.setTimeout(()=>setCopied(false),1800);}).catch(()=>undefined);};
  return <div className="p-cd-cuitBox">
    <div><span className="p-mono">{cuitLabel(cuit)}</span><small translate="no">{name}</small></div>
    <button type="button" className="p-btn p-small" onClick={copy}>{copied?'Copiado ✓':'Copiar CUIT'}</button>
  </div>;
}

export function setupStep(settings:InvoicingSettings|null) {
  if(!settings||settings.status==='taxpayer_problem')return 1;
  if(settings.status==='delegation_missing'||settings.status==='pending')return 2;
  return settings.status==='verified'?4:3;
}

export default function InvoicingSetup({view,canManage,onSaved,onActivated}:{view:InvoicingView;canManage:boolean;onSaved:()=>Promise<void>;onActivated:()=>void}) {
  const settings=view.settings,step=setupStep(settings),letter=settings?.ivaCondition==='responsable_inscripto'?'B':'C';
  const [busy,setBusy]=useState('');
  const [note,setNote]=useState<Note|null>(null);
  const [edit,setEdit]=useState<number|null>(null);
  const [guide,setGuide]=useState(false);
  const [cuit,setCuit]=useState(cuitLabel(settings?.cuit??view.suggestedCuit??''));
  const [point,setPoint]=useState(settings?.pointOfSale?String(settings.pointOfSale):'');
  const [channels,setChannels]=useState<Channel[]>(settings?.channels.length?settings.channels:view.connected);
  const [startDate,setStartDate]=useState(settings?.startDate.slice(0,10)??today());
  const [ivaRate,setIvaRate]=useState(String(settings?.defaultIvaRate??21));
  const [grossIncome,setGrossIncome]=useState(settings?.grossIncomeId??'');
  const [activityStart,setActivityStart]=useState(settings?.activityStart??'');
  const [preview,setPreview]=useState<Preview|null>(null);
  const [points,setPoints]=useState<Point[]|null>(null);
  const open=edit??step;
  const go=(target:number|null)=>{setEdit(target);setNote(null);};

  async function run(key:string,at:number,work:()=>Promise<Omit<Note,'step'>|null>) {
    setBusy(key);setNote(null);
    try{const result=await work();await onSaved();setNote(result&&{...result,step:at});}
    catch{setNote({step:at,text:NO_CONNECTION});}
    finally{setBusy('');}
  }
  const save=(extra:Record<string,unknown>={})=>postJson('/api/invoicing/settings',{cuit,pointOfSale:settings?.pointOfSale||0,channels,startDate,defaultIvaRate:Number(ivaRate),mode:settings?.mode??'manual',grossIncomeId:grossIncome.trim()||null,activityStart:activityStart||null,...extra});
  const check=async()=>{const {ok,data}=await postJson('/api/invoicing/verify',{});return {ok,status:(data.settings as InvoicingSettings|undefined)?.status??null};};

  const lookup=()=>run('cuit',1,async()=>{
    const {ok,data}=await save();
    if(!ok)return {text:problemText(data,'No pudimos guardar el CUIT. Probá de nuevo.')};
    setEdit(null);return null;
  });
  const verify=()=>run('verify',2,async()=>{
    const {ok,status}=await check();
    if(!ok)return {text:ARCA_DOWN};
    if(status==='delegation_missing'||status==='taxpayer_problem')return null;
    setEdit(null);return status==='pending'?{text:ARCA_DOWN}:null;
  });
  const pickPoint=(value:number)=>run(`point-${value}`,3,async()=>{
    const saved=await save({pointOfSale:value});
    if(!saved.ok)return {text:problemText(saved.data,'No pudimos guardar el punto de venta. Probá de nuevo.')};
    setPoint(String(value));
    const {ok,status}=await check();
    if(!ok||status==='pending')return {text:ARCA_DOWN};
    if(status==='verified')setEdit(null);
    return null;
  });
  const finish=()=>run('activate',4,async()=>{
    const {ok,data}=await save({activate:true});
    if(!ok)return {text:problemText(data,'No pudimos guardar los cambios. Probá de nuevo.')};
    if(!view.active){onActivated();return null;}
    return {text:'Listo, quedó guardado.',ok:true};
  });
  const changeMode=(mode:'manual'|'auto')=>run('mode',4,async()=>{const {ok,data}=await save({mode});return ok?null:{text:problemText(data,'No pudimos guardar los cambios. Probá de nuevo.')};});

  // Los puntos de venta que la tienda ya tiene en ARCA: así elige en lugar de escribir el número.
  useEffect(()=>{
    if(open!==3)return;
    const controller=new AbortController();
    fetch('/api/invoicing/points',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():null).then((data:{points:Point[]}|null)=>{if(data)setPoints(data.points);}).catch(()=>undefined);
    return ()=>controller.abort();
  },[open,settings?.status]);
  // Cuántas ventas entran con lo elegido.
  useEffect(()=>{
    if(open!==4||!channels.length||!startDate)return;
    let stale=false;
    const timer=window.setTimeout(()=>{postJson('/api/invoicing/preview',{channels,startDate}).then(({ok,data})=>{if(ok&&!stale)setPreview(data as unknown as Preview);}).catch(()=>undefined);},200);
    return ()=>{stale=true;window.clearTimeout(timer);};
  },[open,channels,startDate]);

  const spin=(key:string,icon:ReactNode)=>busy===key?<Loader2 className="p-i p-fxSpin" aria-hidden="true"/>:icon;
  const free=points?.filter(item=>item.free||item.number===settings?.pointOfSale&&step===4)??[],taken=points?.filter(item=>!free.includes(item))??[];
  const changed=!settings||channels.join()!==settings.channels.join()||startDate!==settings.startDate.slice(0,10)||Number(ivaRate)!==settings.defaultIvaRate||(grossIncome.trim()||null)!==settings.grossIncomeId||(activityStart||null)!==(settings.activityStart||null);

  const titles=['Tu CUIT','Permiso para Rentia en ARCA','Punto de venta solo para Rentia','Qué facturar'];
  const summaries=[settings&&<span key="1" translate="no">{settings.businessName}</span>,settings&&<span key="2">ARCA ya lo muestra</span>,settings&&<span key="3">{`Punto de venta ${settings.pointOfSale}`}</span>,settings&&<span key="4">{settings.channels.map(channel=>CHANNELS[channel].label).join(', ')}</span>];
  const bodies:Array<()=>ReactNode>=[
    ()=><>
      <p className="p-sub">Con tu CUIT traemos de ARCA tu razón social, tu domicilio y cómo estás inscripto.</p>
      <div className="p-fxRow">
        <input className="p-fxInput" value={cuit} onChange={event=>setCuit(event.target.value)} placeholder="30-12345678-9" inputMode="numeric" aria-label="CUIT" disabled={!canManage}/>
        <button type="button" className="p-btn p-primary p-small" disabled={!canManage||Boolean(busy)||cuit.replace(/\D/g,'').length!==11} onClick={lookup}>{spin('cuit',<Search className="p-i" aria-hidden="true"/>)}Buscar en ARCA</button>
      </div>
      {settings?.status==='taxpayer_problem'&&!note&&<p className="p-fxError">{settings.statusDetail}</p>}
    </>,
    ()=><>
      <p className="p-sub">Le das permiso a Rentia para facturar en tu nombre. Se hace en la página de ARCA con tu clave fiscal, y lo podés sacar cuando quieras.</p>
      <ol className="p-fxGuide">
        <li>Entrá a <b>arca.gob.ar</b> con tu clave fiscal.</li>
        <li>Abrí <b>Administrador de relaciones de clave fiscal</b> y tocá <b>Nueva relación</b> (no «Adherir servicio»).</li>
        <li>En Servicio tocá <b>Buscar</b> y elegí <b>ARCA → WebServices → Facturación electrónica</b>.</li>
        <li>En Representante tocá <b>Buscar</b> y pegá este CUIT:
          <RentiaCuit cuit={view.rentiaCuit} name={view.rentiaName}/>
          <span className="p-cd-why">{view.rentiaName} es la empresa detrás de Rentia: por eso en ARCA vas a ver ese nombre.</span>
        </li>
        <li>Tocá <b>Confirmar</b>. Si aparece «no cuenta con computadores fiscales», es normal.</li>
      </ol>
      {settings?.status==='delegation_missing'&&!note&&<div className="p-fxWait"><b>ARCA todavía no muestra el permiso</b><span>Si ya lo diste, puede faltar que lo aceptemos nosotros: ya nos llegó el aviso y lo revisamos. Volvé a tocar el botón más tarde.</span></div>}
      <button type="button" className="p-btn p-primary p-small" disabled={!canManage||Boolean(busy)} onClick={verify}>{spin('verify',<RotateCcw className="p-i" aria-hidden="true"/>)}Ya lo hice, verificar</button>
    </>,
    ()=><>
      <p className="p-sub">Tiene que ser uno nuevo, que no use nadie más, para que tus facturas no se mezclen con las de otro sistema.</p>
      {!note&&settings&&settings.pointOfSale>0&&(settings.status==='point_of_sale_missing'||settings.status==='point_of_sale_shared')&&<p className="p-fxError">{settings.statusDetail}</p>}
      {free.length>0&&<><span className="p-fxLabel">Los que tenés sin usar en ARCA</span><div className="p-fxChannels">{free.map(item=><button type="button" key={item.number} className={`p-fxChannel ${item.number===settings?.pointOfSale&&step===4?'p-on':''}`} disabled={!canManage||Boolean(busy)} onClick={()=>void pickPoint(item.number)}>{spin(`point-${item.number}`,null)}{`Usar el ${item.number}`}</button>)}</div></>}
      {taken.length>0&&!free.length&&<p className="p-fxHint">{taken.length===1?`El ${taken[0].number} ya tiene facturas de otro sistema: creá uno nuevo.`:`El ${taken.slice(0,-1).map(item=>item.number).join(', ')} y el ${taken.at(-1)!.number} ya tienen facturas de otro sistema: creá uno nuevo.`}</p>}
      <button type="button" className="p-fxGuideBtn" aria-expanded={guide} onClick={()=>setGuide(!guide)}>Cómo crear uno nuevo <ChevronDown aria-hidden="true"/></button>
      {guide&&<ol className="p-fxGuide">
        <li>En ARCA abrí <b>Administración de puntos de venta y domicilios</b>.</li>
        <li>Tocá <b>Agregar</b> y elegí un número que no uses, por ejemplo el siguiente al último.</li>
        <li>En Sistema elegí <b>{letter==='B'?'RECE para aplicativo y web services':'Factura electrónica - Monotributo - Web services'}</b>.</li>
        <li>Confirmá. ARCA puede tardar algunos días hábiles en habilitarlo.</li>
      </ol>}
      <span className="p-fxLabel">Si ya sabés el número, escribilo</span>
      <div className="p-fxRow">
        <input className="p-fxInput p-fxShort" value={point} onChange={event=>setPoint(event.target.value.replace(/\D/g,'').slice(0,5))} inputMode="numeric" aria-label="Punto de venta" disabled={!canManage}/>
        <button type="button" className="p-btn p-small" disabled={!canManage||!Number(point)||Boolean(busy)} onClick={()=>void pickPoint(Number(point))}>{spin(`point-${Number(point)}`,<RotateCcw className="p-i" aria-hidden="true"/>)}Guardar y verificar</button>
      </div>
    </>,
    ()=><>
      <p className="p-sub">Si ya facturás un canal con otro sistema (por ejemplo, el facturador de Mercado Libre), dejalo afuera.</p>
      <div className="p-fxChannels">{view.connected.map(channel=>{const on=channels.includes(channel);return <button type="button" key={channel} className={`p-fxChannel ${on?'p-on':''}`} aria-pressed={on} disabled={!canManage} onClick={()=>{setPreview(null);setChannels(on?channels.filter(item=>item!==channel):[...channels,channel]);}}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CHANNELS[channel].logo} alt=""/>{CHANNELS[channel].label}{on&&<Check aria-hidden="true"/>}</button>;})}</div>
      <div className="p-fxGrid">
        <label>Facturar ventas cobradas desde<span className="p-input"><RpDate value={startDate} max={today()} onChange={event=>{setPreview(null);setStartDate(event.target.value);}} aria-label="Facturar ventas cobradas desde" disabled={!canManage}/></span></label>
        {letter==='B'&&<label>IVA de tus productos<span className="p-input"><RpSelect value={ivaRate} onChange={event=>setIvaRate(event.target.value)} aria-label="IVA de tus productos" disabled={!canManage}>{IVA_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</RpSelect></span></label>}
        <label>Ingresos Brutos<input className="p-fxInput" value={grossIncome} maxLength={40} onChange={event=>setGrossIncome(event.target.value)} placeholder="Tu número o CM" disabled={!canManage}/></label>
        <label>Inicio de actividades<span className="p-input"><RpDate value={activityStart} max={today()} onChange={event=>setActivityStart(event.target.value)} aria-label="Inicio de actividades" disabled={!canManage}/></span></label>
      </div>
      <p className="p-fxHint">Ingresos Brutos e inicio de actividades salen impresos en la factura.</p>
      {startDate<`${today().slice(0,7)}-01`&&<p className="p-fxHint">Las ventas de meses anteriores salen con fecha de este mes: ARCA no deja ponerles una más vieja.</p>}
      {letter==='B'&&settings&&<InvoicingIva general={Number(ivaRate)} canManage={canManage} onChange={()=>void onSaved()}/>}
      {(!view.active||changed)&&<div className="p-fxPreview">
        {!channels.length?<p>Elegí al menos un canal.</p>:!preview?<p>Contando tus ventas…</p>:!preview.count?<p>Con esto no hay ventas esperando factura. Se van a ir armando a medida que vendas.</p>:<p><b>{preview.count===1?'Se arma 1 factura':`Se arman ${preview.count.toLocaleString('es-AR')} facturas`}</b> por {cents(preview.totalCents)}. {settings?.mode==='auto'&&view.active?'Salen solas.':'Ninguna sale sin tu OK.'}</p>}
        <button type="button" className="p-btn p-primary" disabled={!canManage||Boolean(busy)||!channels.length||!startDate||step<4} onClick={finish}>{spin('activate',<Receipt className="p-i" aria-hidden="true"/>)}{view.active?'Guardar cambios':'Activar facturación'}</button>
      </div>}
      {view.active&&settings&&<div className="p-fxMode">
        <span className="p-fxLabel">Cómo salen las facturas</span>
        <div className="p-tabs" role="group" aria-label="Cómo salen las facturas">
          <button type="button" className={settings.mode==='manual'?'p-on':undefined} disabled={!canManage||Boolean(busy)} onClick={()=>void changeMode('manual')}>Las apruebo yo</button>
          <button type="button" className={settings.mode==='auto'?'p-on':undefined} disabled={!canManage||Boolean(busy)||view.authorizedCount<view.autoAfter} onClick={()=>void changeMode('auto')}>Automático al cobrar</button>
        </div>
        {view.authorizedCount<view.autoAfter&&<small className="p-sub">{`El automático se habilita después de ${view.autoAfter} facturas emitidas. Llevás ${view.authorizedCount}.`}</small>}
      </div>}
    </>,
  ];

  return <div className="p-card p-fxSetup">
    <div className="p-fxSetupHead"><h3>{view.active?'Configuración':'Configurar en 4 pasos'}</h3><span className="p-sub">{view.active?'Tocá Cambiar en lo que quieras corregir.':'Lo hacés una sola vez. Nunca te pedimos tu clave fiscal.'}</span></div>
    {bodies.map((body,index)=>{
      const number=index+1,isOpen=open===number,done=step>number||number===4&&view.active,reachable=done||number<=step;
      return <section key={number} className={`p-fxStep p-${isOpen?'now':done?'done':'next'}`} aria-current={isOpen?'step':undefined}>
        <span className="p-fxNum">{done&&!isOpen?<Check aria-hidden="true"/>:number}</span>
        <div className="p-fxBody">
          <div className="p-fxStepHead"><h4>{titles[index]}</h4>{!isOpen&&done&&summaries[index]}{!isOpen&&reachable&&canManage&&<button type="button" className="p-fxChange" onClick={()=>go(number===step?null:number)}>{done?'Cambiar':'Seguir acá'}</button>}{isOpen&&edit!==null&&edit!==step&&<button type="button" className="p-fxChange" onClick={()=>go(null)}>Cerrar</button>}</div>
          {number===2&&isOpen&&settings&&<p className="p-fxFrom"><ShieldCheck aria-hidden="true"/><span>{`${CONDITION[settings.ivaCondition]}: vas a hacer Factura ${letter}.`}</span></p>}
          {isOpen&&body()}
          {isOpen&&note?.step===number&&<p className={note.ok?'p-fxOk':'p-fxError'} role="status">{note.text}</p>}
        </div>
      </section>;
    })}
  </div>;
}
