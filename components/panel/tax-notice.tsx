'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import { profitWithTaxRate, taxNoticeVisible, type TaxSetupView } from '../../lib/tax-setup';
import '../../app/panel/area-impuestos.css';

// Avisos de impuestos en 0 % (Dashboard, Calidad de datos, simuladores, Estado de resultados y resumen
// semanal), la confirmación «No pago impuestos por venta» y la carga guiada en una ventana.
const TaxSetup=dynamic(()=>import('./tax-setup'));

type Money=(value:number)=>string;
export type { TaxSetupView };

export const pctShort=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:2})} %`;
export const parsePercent=(text:string)=>{const value=Number(text.replace(/[^\d,.]/g,'').replace(',','.'));return Number.isFinite(value)?value:NaN;};

// Cuando cambian los impuestos (en cualquier pantalla), las demás vuelven a pedir sus números.
const TAX_EVENT='rentia:taxes-changed';
export function announceTaxChange(percent?:number) { window.dispatchEvent(new CustomEvent(TAX_EVENT,{detail:{percent}})); }
export function useTaxChange(callback:(percent?:number)=>void) {
  const latest=useRef(callback);
  useEffect(()=>{latest.current=callback;});
  useEffect(()=>{
    const listener=(event:Event)=>latest.current((event as CustomEvent<{percent?:number}>).detail?.percent);
    window.addEventListener(TAX_EVENT,listener);
    return ()=>window.removeEventListener(TAX_EVENT,listener);
  },[]);
}

// % de ejemplo para los avisos (3,5 % de Ingresos Brutos si no se cambia). Se recuerda en este navegador.
const EXAMPLE_KEY='rentia-tax-example',EXAMPLE_EVENT='rentia:tax-example',EXAMPLE_DEFAULT=3.5;
const readExample=()=>{try{const value=Number(window.localStorage.getItem(EXAMPLE_KEY));return Number.isFinite(value)&&value>0&&value<=30?value:EXAMPLE_DEFAULT;}catch{return EXAMPLE_DEFAULT;}};
export function useTaxExample():[number,(value:number)=>void] {
  const [rate,setRate]=useState(EXAMPLE_DEFAULT);
  useEffect(()=>{
    const read=()=>setRate(readExample());
    queueMicrotask(read);
    window.addEventListener(EXAMPLE_EVENT,read);
    return ()=>window.removeEventListener(EXAMPLE_EVENT,read);
  },[]);
  return [rate,value=>{setRate(value);try{window.localStorage.setItem(EXAMPLE_KEY,String(value));}catch{/* sin almacenamiento */}window.dispatchEvent(new Event(EXAMPLE_EVENT));}];
}

export async function postTaxAction(body:Record<string,unknown>):Promise<{ok:true;data:Record<string,unknown>|null}|{ok:false;message:string}> {
  try {
    const response=await fetch('/api/settings/taxes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>null) as Record<string,unknown>|null;
    if(response.ok)return {ok:true,data};
    // Ya hay un % cargado (en otra pestaña o en Configuración): se avisa y las pantallas vuelven a pedir los números.
    if(data?.error==='taxes_not_zero'){announceTaxChange();return {ok:false,message:'Ya tenés impuestos cargados por venta, así que no hace falta confirmarlo. Actualizamos los números con ese %.'};}
    return {ok:false,message:response.status===403?'No tenés permiso para cambiar los impuestos. Pedíselo a quien administra la tienda.':response.status===409?'Primero terminá de configurar tu tienda en Configuración.':'No pudimos guardarlo. Probá de nuevo en unos minutos.'};
  } catch {
    return {ok:false,message:'No pudimos guardarlo. Revisá tu conexión y probá de nuevo.'};
  }
}

export function TaxTip({text,children}:{text:string;children:ReactNode}) {
  return <span className="p-tax-tipWrap" tabIndex={0}>{children}<span className="p-tax-tip" role="tooltip">{text}</span></span>;
}

// La carga guiada, en una ventana sobre la pantalla en la que se está. Se abre en su propia raíz (con las
// clases del panel) para que no se cierre sola si el aviso que la abrió desaparece al guardar.
let guideOpen=false;
export function openTaxGuide(money:Money) {
  if(guideOpen)return;
  guideOpen=true;
  const host=document.createElement('div');host.className='p-root p-glass';host.style.background='none';document.body.append(host);
  const root=createRoot(host);
  const close=()=>{root.unmount();host.remove();guideOpen=false;};
  root.render(<TaxGuideDialog money={money} onClose={close}/>);
}
function TaxGuideDialog({money,onClose}:{money:Money;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current;if(node&&!node.open)node.showModal();return ()=>{if(node?.open)node.close();};},[]);
  return <dialog ref={dialog} className="p-dialog p-tax-dialog" aria-labelledby="p-tax-dialog-title" onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===dialog.current)onClose();}}>
    {/* El margen va en este div y no en el dialog: un clic en el margen del dialog contaría como clic afuera y lo cerraría. */}
    <div className="p-tax-dialogIn">
      <div className="p-tax-dialogHead"><div><span className="p-tax-eyebrow">IMPUESTOS</span><h3 id="p-tax-dialog-title">Cargá tus impuestos</h3></div><button type="button" className="p-iconBtn" onClick={onClose} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div>
      <TaxSetup money={money} onSaved={()=>undefined}/>
    </div>
  </dialog>;
}

// Botones de todos los avisos: cargar impuestos, confirmar que no se pagan por venta y (en los avisos
// generales) cerrar por 30 días.
export function TaxActions({money,onDone,snooze=false}:{money:Money;onDone?:(action:'zero'|'snooze')=>void;snooze?:boolean}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function run(action:'confirm_zero'|'snooze') {
    if(busy)return;
    setBusy(true);setError('');
    const result=await postTaxAction({action});
    setBusy(false);
    if(!result.ok){setError(result.message);return;}
    onDone?.(action==='snooze'?'snooze':'zero');
    announceTaxChange(action==='confirm_zero'?0:undefined);
  }
  return <div className="p-tax-actions">
    <button type="button" className="p-btn p-primary p-small" onClick={()=>openTaxGuide(money)}>Cargar mis impuestos</button>
    <TaxTip text="Elegilo si sos monotributista (pagás una cuota fija por mes) o si ya cargaste Ingresos Brutos como gasto fijo. Se guarda y el aviso deja de aparecer."><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void run('confirm_zero')}>No pago impuestos por venta</button></TaxTip>
    {snooze&&<button type="button" className="p-btn p-small p-ghost" disabled={busy} onClick={()=>void run('snooze')}>Cerrar por 30 días</button>}
    {error&&<span className="p-tax-error" role="alert">{error}</span>}
  </div>;
}

// Línea verde cuando ya está confirmado (o cargado), con la opción de cambiarlo.
export function TaxConfirmedLine({setup,money,onReset}:{setup:Pick<TaxSetupView,'status'|'percent'>;money:Money;onReset?:()=>void}) {
  const [error,setError]=useState('');
  if(setup.status==='pending')return null;
  async function reset() {
    setError('');
    const result=await postTaxAction({action:'reset'});
    if(!result.ok){setError(result.message);return;}
    onReset?.();
    announceTaxChange(0);
  }
  return <div className="p-tax-ok" role="status">
    <span aria-hidden="true">✓</span>
    <span>{setup.status==='zero'?'Confirmaste que no pagás impuestos por venta. Por eso este aviso ya no aparece.':`Impuestos cargados: ${pctShort(setup.percent)} por venta. Estos números ya los descuentan.`}{error&&<><br/><span className="p-tax-error" role="alert">{error}</span></>}</span>
    {setup.status==='zero'?<button type="button" onClick={()=>void reset()}>Volver a ver el aviso</button>:<button type="button" onClick={()=>openTaxGuide(money)}>Cambiar</button>}
  </div>;
}

function Bars({before,after,rate,money}:{before:number;after:number;rate:number;money:Money}) {
  if(before<=0)return null;
  return <div className="p-tax-cmp">
    <div className="p-tax-cmpRow"><span>Lo que muestra hoy</span><div className="p-tax-cmpTrack"><i style={{width:'100%',background:'var(--cyan)'}}/></div><b>{money(before)}</b></div>
    <div className="p-tax-cmpRow"><span>Con {pctShort(rate)} de Ingresos Brutos</span><div className="p-tax-cmpTrack"><i style={{width:`${Math.max(0,Math.min(100,after/before*100))}%`,background:after<0?'#ff8c99':'var(--amber)'}}/></div><b className={after<0?'p-neg':undefined}>{money(after)}</b></div>
  </div>;
}

// Dashboard: el aviso completo, con el % de ejemplo editable y lo que cambia la ganancia del período.
export function TaxDashboardNotice({setup,profit,periodText,money}:{setup:TaxSetupView|null|undefined;profit:number;periodText:string;money:Money}) {
  const [rate,setRate]=useTaxExample();
  const [text,setText]=useState('');
  const [done,setDone]=useState<'zero'|'snooze'|null>(null);
  // Recién confirmado: la línea verde se ve hasta que se vuelva a pedir el aviso; cerrado: no se ve más.
  if(done==='zero')return <TaxConfirmedLine setup={{status:'zero',percent:0}} money={money} onReset={()=>setDone(null)}/>;
  if(done==='snooze'||!setup||!taxNoticeVisible(setup))return null;
  const after=profitWithTaxRate(profit,setup.base,setup.current,rate),tax=setup.base*rate/100;
  const shown=text&&parsePercent(text)===rate?text:String(rate).replace('.',',');
  return <div className="p-tax-warn p-reveal" role="status">
    <div className="p-tax-warnIcon" aria-hidden="true">%</div>
    <div className="p-tax-warnBody">
      <b>Tus impuestos están en 0 %</b>
      <p>Si pagás <span className="p-tax-pctIn"><input value={shown} inputMode="decimal" aria-label="Porcentaje de impuestos de ejemplo" onChange={event=>{setText(event.target.value);const value=parsePercent(event.target.value);if(value>0&&value<=30)setRate(value);}}/>%</span> de Ingresos Brutos, tu ganancia {periodText} pasa de <strong>{money(profit)}</strong> a <strong>~{money(after)}</strong> (se van {money(tax)} en impuestos).</p>
      <Bars before={profit} after={after} rate={rate} money={money}/>
    </div>
    <TaxActions money={money} snooze onDone={setDone}/>
  </div>;
}

// Resumen semanal (y el mismo texto que el mail del lunes): una línea, con «Cerrar por 30 días».
export function TaxCompactNotice({setup,profit,periodText,money}:{setup:TaxSetupView|null|undefined;profit:number;periodText:string;money:Money}) {
  const [rate]=useTaxExample();
  const [done,setDone]=useState(false);
  if(done||!taxNoticeVisible(setup))return null;
  const after=profitWithTaxRate(profit,setup!.base,setup!.current,rate);
  return <div className="p-tax-compact" role="status">
    <span><b>Tus impuestos están en 0 %.</b> Con {pctShort(rate)} de Ingresos Brutos, tu ganancia {periodText} sería <b>{money(after)}</b> en vez de {money(profit)}.</span>
    <TaxActions money={money} snooze onDone={()=>setDone(true)}/>
  </div>;
}

// Chip al lado de la ganancia grande del Dashboard.
export function TaxHeroChip({setup,profit,money}:{setup:TaxSetupView|null|undefined;profit:number;money:Money}) {
  const [rate]=useTaxExample();
  if(!setup||setup.status==='zero')return null;
  if(setup.status==='loaded')return <span className="p-chip p-g p-tax-chip">Con impuestos</span>;
  const after=profitWithTaxRate(profit,setup.base,setup.current,rate);
  return <TaxTip text={`Todavía no cargaste impuestos. Si pagás ${pctShort(rate)} de Ingresos Brutos sobre tus ventas, esta ganancia sería ${money(after)}.`}><span className="p-chip p-a p-tax-chip">Sin impuestos<span className="p-tax-q" aria-hidden="true">?</span></span></TaxTip>;
}

// Calidad de datos: la tarjeta de Impuestos (en ámbar mientras no se confirme).
export function TaxQualityCard({setup,profit,periodText,complete,total,money,index}:{setup:TaxSetupView;profit:number;periodText:string;complete:number;total:number;money:Money;index:number}) {
  const [rate]=useTaxExample();
  const [error,setError]=useState('');
  const pending=setup.status==='pending';
  const after=profitWithTaxRate(profit,setup.base,setup.current,rate);
  async function reset() {
    setError('');
    const result=await postTaxAction({action:'reset'});
    if(!result.ok){setError(result.message);return;}
    announceTaxChange(0);
  }
  return <div className="p-card p-reveal p-dimCard p-tax-cov" style={{'--i':index} as React.CSSProperties}>
    <div className="p-cardHead" style={{marginBottom:8}}><span className="p-mk">IMP</span>{pending?<span className="p-chip p-a">Sin confirmar</span>:<span className="p-chip p-g">✓ {setup.status==='zero'?'Confirmado':`${pctShort(setup.percent)} cargado`}</span>}</div>
    <h4>Impuestos</h4>
    <p className="p-sub">{pending?'Tus impuestos están en 0 %. ¿Es así, o pagás algo por cada venta (como Ingresos Brutos)?':setup.status==='zero'?'Confirmaste que no pagás impuestos por venta (por ejemplo, porque sos monotributista).':'Ya descontamos tus impuestos de cada venta.'}</p>
    <div className="p-meter"><i style={{width:'100%',background:pending?'var(--amber)':'var(--green)'}}/></div>
    <span className="p-sub">{complete.toLocaleString('es-AR')} de {total.toLocaleString('es-AR')} órdenes</span>
    {pending?<>
      {setup.base>0&&<span className="p-sub" style={{color:'#e7d7a6'}}>Con {pctShort(rate)} de Ingresos Brutos, tu ganancia {periodText} bajaría a <b style={{color:'#fff'}}>{money(after)}</b>.</span>}
      <TaxActions money={money}/>
    </>:<button type="button" className="p-btn p-ghost p-small" style={{alignSelf:'flex-start',paddingLeft:0}} onClick={()=>setup.status==='zero'?void reset():openTaxGuide(money)}>Cambiar</button>}
    {error&&<span className="p-tax-error" role="alert">{error}</span>}
  </div>;
}

export const TaxPenaltyPill=({points}:{points:number})=>points>0?<span className="p-tax-minus">−{points} {points===1?'punto':'puntos'}: impuestos sin confirmar</span>:null;

// Aviso ámbar genérico (simuladores y Estado de resultados).
export function TaxWarn({title,children,money,snooze=false}:{title:string;children:ReactNode;money:Money;snooze?:boolean}) {
  return <div className="p-tax-warn p-reveal" role="status">
    <div className="p-tax-warnIcon" aria-hidden="true">%</div>
    <div className="p-tax-warnBody"><b>{title}</b>{children}</div>
    <TaxActions money={money} snooze={snooze}/>
  </div>;
}

export function TaxToggle({on,onChange,label}:{on:boolean;onChange:(value:boolean)=>void;label:ReactNode}) {
  return <div className="p-tax-toggleLine"><button type="button" className={`p-switch${on?' p-on':''}`} role="switch" aria-checked={on} aria-label={typeof label==='string'?label:'Sumar impuestos de ejemplo'} onClick={()=>onChange(!on)}/>{label}</div>;
}
