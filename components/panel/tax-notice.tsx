'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import { cleanQuickTaxText, parseQuickTaxPercent, profitWithTaxRate, QUICK_TAX_PRESETS, quickTaxCompare, quickTaxText, taxNoticeVisible, type TaxSetupView } from '../../lib/tax-setup';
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

// Dashboard: el aviso completo. Se escribe el % (o se mueve la barrita, o se toca uno rápido), la
// comparación cambia mientras se escribe y «Guardar 3,5 % como mi impuesto» lo deja cargado.
const SLIDER_MAX=8;
const periodLead=(periodText:string)=>periodText==='de hoy'?'Hoy':periodText.replace(/^de /,'En ');
export function TaxDashboardNotice({setup,profit,periodText,money}:{setup:TaxSetupView|null|undefined;profit:number;periodText:string;money:Money}) {
  const [rate,setRate]=useTaxExample();
  const [text,setText]=useState<string|null>(null);
  const [busy,setBusy]=useState<'percent'|'confirm_zero'|'snooze'|null>(null);
  const [error,setError]=useState('');
  const [done,setDone]=useState<{kind:'zero'|'snooze'}|{kind:'saved';percent:number}|null>(null);
  // Recién confirmado o guardado: la línea verde se ve hasta que se vuelva a pedir el aviso; cerrado: no se ve más.
  if(done?.kind==='zero')return <TaxConfirmedLine setup={{status:'zero',percent:0}} money={money} onReset={()=>setDone(null)}/>;
  if(done?.kind==='saved')return <TaxConfirmedLine setup={{status:'loaded',percent:done.percent}} money={money}/>;
  if(done?.kind==='snooze'||!setup||!taxNoticeVisible(setup))return null;
  const shown=text??quickTaxText(rate),percent=parseQuickTaxPercent(shown);
  const {tax,after,losing,afterWidth}=quickTaxCompare(profit,setup.base,setup.current,percent);
  const slider=Math.min(SLIDER_MAX,percent);
  const write=(next:string)=>{setText(next);setError('');const value=parseQuickTaxPercent(next);if(value>0)setRate(value);};
  const pick=(value:number)=>write(quickTaxText(Math.round(value*100)/100));
  async function run(action:'percent'|'confirm_zero'|'snooze') {
    if(busy||(action==='percent'&&percent<=0))return;
    setBusy(action);setError('');
    const result=await postTaxAction(action==='percent'?{action,percent}:{action});
    setBusy(null);
    if(!result.ok){setError(result.message);return;}
    if(action==='percent'){const saved=Number(result.data?.percent)||percent;setDone({kind:'saved',percent:saved});announceTaxChange(saved);return;}
    setDone({kind:action==='snooze'?'snooze':'zero'});
    announceTaxChange(action==='confirm_zero'?0:undefined);
  }
  return <div className="p-tax-nBox p-reveal" role="status">
    <div className="p-tax-nHead">
      <span className="p-tax-nIcon" aria-hidden="true">%</span>
      <div><b>Tus impuestos están en 0 %</b><span>Por eso tu ganancia puede verse más alta de lo que es. Probá con lo que pagás y mirá la diferencia.</span></div>
      <button type="button" className="p-tax-nClose" disabled={Boolean(busy)} onClick={()=>void run('snooze')} title="Cerrar este aviso por 30 días" aria-label="Cerrar este aviso por 30 días"><span className="p-tax-nCloseTxt">Cerrar por 30 días</span><span aria-hidden="true" className="p-tax-nX">×</span></button>
    </div>
    <div className="p-tax-nBody">
      <div className="p-tax-nIn">
        <label htmlFor="p-tax-nPct">¿Cuánto pagás de Ingresos Brutos?</label>
        <div className="p-tax-nFieldRow">
          <div className="p-input p-tax-nField">
            <input id="p-tax-nPct" inputMode="decimal" autoComplete="off" value={shown} aria-label="Porcentaje de Ingresos Brutos" onChange={event=>write(cleanQuickTaxText(event.target.value))} onBlur={()=>setText(quickTaxText(percent))}/>
            <span aria-hidden="true">%</span>
          </div>
          <input className="p-tax-nRange" type="range" min={0} max={SLIDER_MAX} step={0.1} value={slider} aria-label="Mover el porcentaje" style={{'--fill':`${slider/SLIDER_MAX*100}%`} as CSSProperties} onChange={event=>pick(Number(event.target.value))}/>
        </div>
        <div className="p-tax-nPresets">
          {QUICK_TAX_PRESETS.map(value=><button key={value} type="button" className={Math.abs(value-percent)<0.001?'p-tax-nOn':undefined} aria-pressed={Math.abs(value-percent)<0.001} onClick={()=>pick(value)}>{pctShort(value)}</button>)}
        </div>
        <small>Lo encontrás en tu constancia de Ingresos Brutos, o preguntale a tu contador.</small>
      </div>
      <div className="p-tax-nCmp">
        <div>
          <div className="p-tax-nRow"><span>Lo que muestra hoy (sin impuestos)</span><b>{money(profit)}</b></div>
          <div className="p-tax-nBar"><i style={{width:profit>0?'100%':'0%',background:'rgba(255,255,255,.28)'}}/></div>
        </div>
        <div>
          <div className="p-tax-nRow"><span>Con {pctShort(percent)} de Ingresos Brutos</span><b className={losing?'p-tax-nRed':'p-tax-nCyan'}>{money(after)}</b></div>
          <div className="p-tax-nBar"><i style={{width:`${afterWidth}%`,background:'var(--cyan)'}}/></div>
        </div>
        <div className="p-tax-nLoss" aria-live="polite">
          {percent>0?<>{periodLead(periodText)} se van <b>{money(tax)}</b> en Ingresos Brutos{losing?': con ese % estarías perdiendo plata.':'.'}</>:<>Con 0 % no cambia nada: escribí el % que pagás.</>}
        </div>
      </div>
    </div>
    <div className="p-tax-nActions">
      <button type="button" className="p-btn p-primary" disabled={percent<=0||Boolean(busy)} onClick={()=>void run('percent')}>{busy==='percent'?'Guardando…':`Guardar ${pctShort(percent)} como mi impuesto`}</button>
      <button type="button" className="p-btn" onClick={()=>openTaxGuide(money)}>Cargar todos mis impuestos</button>
      <TaxTip text="Elegilo si sos monotributista (pagás una cuota fija por mes) o si ya cargaste Ingresos Brutos como gasto fijo. Se guarda y el aviso deja de aparecer."><button type="button" className="p-btn p-ghost" disabled={Boolean(busy)} onClick={()=>void run('confirm_zero')}>No pago impuestos por venta</button></TaxTip>
      {error&&<span className="p-tax-error" role="alert">{error}</span>}
    </div>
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
