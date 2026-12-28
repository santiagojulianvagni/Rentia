'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Download, Gauge } from 'lucide-react';
import { categoryRow, monotributoStatus, MONOTRIBUTO_CATEGORIES, monotributoModel, monthLong, monthShort, paceRange, type MonotributoActivity, type MonotributoCategory, type MonotributoModel, type MonotributoSettings, type MONOTRIBUTO_TABLE, type RecatView } from '../../lib/monotributo';
import { channelLabel } from '../../lib/payment-costs';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { xlsxBook, type XlsxCell } from '../../lib/xlsx-file';
import type { InvoicedSales, OverpricedProducts } from '../../db/monotributo';
import { AdviceCard, adviceText, dayLabel, InvoicedCard, OtherLimits, pesos, UnitPriceCard } from './monotributo-advice';
import '../../app/panel/area-monotributo.css';

// Termómetro del monotributo: lo vendido en 12 meses contra el tope de la categoría, el ritmo (editable),
// cuándo se pasaría, qué toca en las dos próximas recategorizaciones y cuánto cambia la cuota.
// Los topes y las cuotas están en lib/monotributo.ts. Todo en pesos: los topes de ARCA son en pesos.
export type MonotributoData={today:string;months:Record<string,number>;orders:Record<string,number>;foreignOrders:number;firstMonth:string|null;detail:Array<{month:string;channel:string;orders:number;sales:number}>;invoiced:InvoicedSales|null;overpriced:OverpricedProducts|null;settings:MonotributoSettings;savedAt:string|null;table:typeof MONOTRIBUTO_TABLE};

const pf=new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
export { pesos };
export const millions=(value:number)=>`$ ${pf.format(value/1_000_000)} M`;
export const pctOf=(value:number)=>`${pf.format(value*100)} %`;
const ACTIVITY:Record<MonotributoActivity,string>={bienes:'VENTA DE COSAS',servicios:'SERVICIOS'};
const SOURCE:Record<string,string>={arca:'Lo tomamos de tu inscripción en ARCA (facturador).',impuestos:'Lo tomamos de tu carga de impuestos.',registro:'Lo tomamos de lo que elegiste al registrarte.'};
const ERRORS:Record<string,string>={forbidden:'No tenés permiso para cambiar esto. Pedíselo a quien administra la tienda.',area_forbidden:'No tenés permiso para cambiar esto. Pedíselo a quien administra la tienda.',invalid_monotributo:'Elegí tu categoría antes de guardar.'};

export async function loadMonotributo(alert=false):Promise<MonotributoData> {
  const response=await fetch(alert?'/api/finance/monotributo?alert=1':'/api/finance/monotributo',{cache:'no-store'});
  if(!response.ok)throw new Error('monotributo');
  return response.json();
}

// Resultado de una recategorización en palabras: título, color y detalle de la cuota.
export function recatText(recat:RecatView,model:MonotributoModel) {
  const fee=recat.fee===null?'':pesos(recat.fee);
  // Sin todos los meses, una suma baja no quiere decir que pueda bajar (ni quedarse).
  if(recat.partial&&(recat.change==='down'||recat.change==='same'))return {title:'Falta el dato de algunos meses',tone:'dim',detail:'Con lo que tenemos no alcanza para decirte tu categoría.'};
  if(recat.change==='out')return {title:'Te pasás del monotributo',tone:'red',detail:'Superás el tope de la K: pasarías a responsable inscripto. Hablalo con tu contador.'};
  if(recat.change==='same')return {title:`Seguís en la ${model.category}`,tone:'green',detail:`Cuota de ${fee} por mes`};
  if(recat.change==='up')return {title:`Pasás a la ${recat.category}`,tone:'amber',detail:`Cuota de ${fee}: ${pesos(recat.feeDiff||0)} más por mes`};
  return {title:`Podés bajar a la ${recat.category}`,tone:'green',detail:`Cuota de ${fee}: ${pesos(-(recat.feeDiff||0))} menos por mes`};
}

export default function Monotributo({canManage,onNavigate,onRegime}:{canManage:boolean;onNavigate:(section:string)=>void;onRegime?:(enabled:boolean|null)=>void}) {
  const [data,setData]=useState<MonotributoData|null>(null);
  const [failed,setFailed]=useState(false);
  const [editing,setEditing]=useState(false);
  const load=useCallback(()=>{loadMonotributo().then(value=>{setData(value);setFailed(false);}).catch(()=>setFailed(true));},[]);
  useEffect(()=>{queueMicrotask(load);},[load]);

  const head=<div className="p-head"><div><div className="p-eyebrow">IMPUESTOS · MONOTRIBUTO</div><h1>Termómetro del <em>monotributo</em></h1><p>Cuánto vendiste en los últimos 12 meses contra el tope de tu categoría, a qué ritmo venís y qué te toca en las próximas recategorizaciones.</p></div></div>;
  if(failed)return <>{head}<div className="p-note p-warn">No pudimos cargar tus ventas. Probá de nuevo en unos minutos.</div></>;
  if(!data)return <>{head}<div className="p-empty" role="status">Cargando…</div></>;
  const {settings}=data,ready=settings.enabled===true&&settings.category!==null;
  return <>
    {head}
    {ready&&!editing?<Thermometer data={data} category={settings.category!} activity={settings.activity} onNavigate={onNavigate}/>:null}
    {!ready||editing?<Setup data={data} canManage={canManage} onSaved={value=>{setData(value);setEditing(false);onRegime?.(value.settings.enabled);}} onCancel={ready?()=>setEditing(false):undefined}/>:
      <div className="p-card p-mono-mine">
        <span><b>Tu monotributo:</b> categoría {settings.category} · {settings.activity==='bienes'?'venta de cosas':'servicios'}{settings.source&&settings.source!=='saved'?<em> · {SOURCE[settings.source]}</em>:null}</span>
        {canManage&&<button type="button" className="p-btn p-small" onClick={()=>setEditing(true)}>Cambiar</button>}
      </div>}
    <CategoryTable data={data} highlight={ready?settings.category:null} activity={settings.activity}/>
  </>;
}

function Thermometer({data,category,activity,onNavigate}:{data:MonotributoData;category:MonotributoCategory;activity:MonotributoActivity;onNavigate:(section:string)=>void}) {
  const [pace,setPace]=useState<number|null>(null);
  const [flat,setFlat]=useState(false);
  const [exportError,setExportError]=useState(false);
  const model=useMemo(()=>monotributoModel({today:data.today,months:data.months,category,activity,pace,flat,firstMonth:data.firstMonth},data.table),[data,category,activity,pace,flat]);
  const rows=data.table.categories,index=rows.findIndex(row=>row.key===category);
  const marks=rows.slice(Math.max(0,index-1),index+2);
  const end=model.path[model.path.length-1];
  const scaleMax=Math.max(marks[marks.length-1].cap*(index+1>=rows.length?1.12:1),model.actual12,end?.value||0)*1.02;
  const at=(value:number)=>`${Math.min(100,Math.max(0,value/scaleMax*100))}%`;
  const range=paceRange(model.defaultPace,model.cap);
  const slider=Math.min(range.max,Math.round(model.pace/range.step)*range.step);
  // El monto de un tope se esconde si choca con el «Vos» de abajo.
  const crowded=(cap:number)=>Math.abs(cap-model.actual12)/scaleMax<0.07;
  const over=model.actual12>model.cap;
  const status=monotributoStatus(model),growth=model.season?model.season.growth-1:0;
  const chip=status==='over'?{tone:'p-r',text:'Pasaste el tope'}:status==='recat'?{tone:'p-a',text:`Cambiás de categoría en ${monthLong(model.recats[0].month)}`}:status==='cross'&&model.cross?{tone:'p-a',text:`Lo pasás en ${monthShort(model.cross.month)}`}:status==='near'?{tone:'p-a',text:'Estás cerca del tope'}:model.recats[0].partial?{tone:'',text:'Faltan meses para saberlo'}:{tone:'p-g',text:'Vas tranquilo'};
  const missing=data.firstMonth&&data.firstMonth>model.dataStart?data.firstMonth:null;

  // El Excel para el contador: resumen, ventas por mes y canal, y la tabla de categorías.
  async function downloadExcel() {
    setExportError(false);
    try {
      const lang=panelLanguage(),say=await sayIn(lang),money=(value:number):XlsxCell=>({value:Math.round(value*100)/100,format:'money'});
      const recat=model.recats[0],advice=adviceText(model,data.table),from=recat.firstCounted<model.windowStart?recat.firstCounted:model.windowStart;
      const resume:Array<[string,XlsxCell]>=[['Categoría actual',category],['Actividad',say(activity==='bienes'?'Venta de cosas':'Servicios')],['Vendido en 12 meses',money(model.actual12)],['Tope de la categoría',money(model.cap)],['% del tope usado',{value:model.usedShare,format:'percent'}],
        ['Meses que mira la próxima recategorización',`${say(monthShort(recat.firstCounted))} – ${say(monthShort(recat.lastCounted))}`],['Vendido en esos meses, hasta hoy',money(recat.sold)],['Fecha límite del trámite',new Date(`${recat.deadline}T12:00:00Z`)],['Qué hacer ahora',say(advice.title)],
        ...(data.invoiced?[['Ventas sin factura en Rentia',money(data.invoiced.missingSales)] as [string,XlsxCell]]:[])];
      const book=[{name:say('Resumen'),headers:[say('Dato'),say('Valor')],rows:[...resume.map(([label,value])=>[say(label),value]),[say('Es una estimación con las ventas de Rentia: revisala con tu contador.'),null]]},
        {name:say('Ventas por mes'),headers:['Mes','Canal','Órdenes','Vendiste'].map(say),rows:data.detail.filter(row=>row.month>=from).map(row=>[row.month,row.channel==='otros'?say('Otros canales'):say(channelLabel(row.channel)),row.orders,money(row.sales)])},
        {name:say('Categorías'),headers:['Categoría','Tope de ventas en 12 meses','Cuota por mes'].map(say),rows:data.table.categories.map(row=>[row.key,money(row.cap),money(row.fee[activity])])}];
      const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn(`rentia-monotributo-${data.today}.xlsx`,lang,say);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch { setExportError(true); }
  }

  return <>
  <AdviceCard model={model} table={data.table}><button type="button" className="p-btn p-small" onClick={()=>void downloadExcel()}><Download className="p-i" aria-hidden="true"/>Excel para el contador</button></AdviceCard>
  {exportError&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos armar el Excel. Probá de nuevo en unos minutos.</b></div></div>}
  <div className="p-card p-mono-card">
    <div className="p-mono-cardHead">
      <div>
        <span className="p-eyebrowS">MONOTRIBUTO · {ACTIVITY[activity]}</span>
        <h3>{over?`Pasaste el tope de la ${category} por ${pesos(-model.left)}`:`Estás en la categoría ${category} · te quedan ${pesos(model.left)} para el tope`}</h3>
        <div className="p-sub">Lo que vendiste de {monthLong(model.windowStart)} {model.windowStart.slice(0,4)} a hoy en todos tus canales, contra el tope de tu categoría.</div>
      </div>
      <span className={`p-chip ${chip.tone}`}>{chip.text}</span>
    </div>

    <div className="p-mono-thermo" role="img" aria-label={`Vendiste ${pesos(model.actual12)} de un tope de ${pesos(model.cap)}`}>
      <div className="p-mono-fill" style={{width:at(model.actual12),backgroundSize:`${model.actual12>0?model.cap/model.actual12*100:100}% 100%`}}/>
      {end&&end.value>model.actual12&&<div className="p-mono-proj" style={{left:at(model.actual12),width:`calc(${at(end.value)} - ${at(model.actual12)})`}} title={`Lo que sumarías hasta ${monthLong(end.month)} si seguís a este ritmo`}/>}
      {marks.map(row=><div key={row.key} className={`p-mono-mark ${row.key===category?'p-mono-markMine':''}`} style={{left:at(row.cap)}}><span>Tope {row.key}</span>{crowded(row.cap)?null:<em>{millions(row.cap)}</em>}</div>)}
      <div className="p-mono-you" style={{left:`${Math.min(88,Math.max(10,model.actual12/scaleMax*100))}%`}}>Vos: {millions(model.actual12)}</div>
    </div>

    <div className="p-mono-split3">
      <div className="p-mono-mini">
        <small>Vendido en 12 meses</small>
        <b>{pesos(model.actual12)}</b>
        <span>{pctOf(model.usedShare)} del tope de la {category} ({pesos(model.cap)})</span>
      </div>
      {model.recats.map(recat=>{const text=recatText(recat,model);return <div key={recat.month} className="p-mono-mini">
        <small>Recategorización de {monthLong(recat.month)} {recat.closed?'':'(estimada)'}</small>
        <b className={`p-mono-${text.tone}`}>{text.title}</b>
        <span>{text.detail}</span>
        <span className="p-mono-when">Se miran tus ventas de {monthShort(recat.firstCounted)} a {monthShort(recat.lastCounted)} ({pesos(recat.value)}) · trámite hasta el {dayLabel(recat.deadline)}</span>
      </div>;})}
    </div>

    <div className="p-mono-pace">
      <div className="p-mono-row">
        <b>¿Cuánto pensás vender?</b>
        {model.season&&<span className="p-seg" role="group" aria-label="Cómo calcular tus próximas ventas"><button type="button" className={model.seasonal?'p-on':''} aria-pressed={model.seasonal} onClick={()=>{setFlat(false);setPace(null);}}>Como el año pasado</button><button type="button" className={model.seasonal?'':'p-on'} aria-pressed={!model.seasonal} onClick={()=>setFlat(true)}>Todos los meses igual</button></span>}
        <span className="p-mono-spacer"/>
        {!model.seasonal&&<><b className="p-mono-cyan">{`${pesos(model.pace)} por mes`}</b>
        {pace!==null?<button type="button" className="p-btn p-small" onClick={()=>setPace(null)}>Volver al promedio</button>:<span className="p-mono-dim">Es tu promedio de los últimos 3 meses.</span>}</>}
      </div>
      {model.seasonal?<p className="p-sub p-mono-season">{Math.abs(growth)<0.03?'Tomamos lo que vendiste en cada mes del año pasado: venís vendiendo casi lo mismo.':growth>0?`Tomamos lo que vendiste en cada mes del año pasado y le sumamos ${pctOf(growth)}, que es lo que creciste en los últimos meses.`:`Tomamos lo que vendiste en cada mes del año pasado y le restamos ${pctOf(-growth)}, que es lo que bajaste en los últimos meses.`}</p>:<input className="p-mono-range" type="range" min={range.min} max={range.max} step={range.step} value={slider} style={{'--fill':`${slider/range.max*100}%`} as CSSProperties} onChange={event=>setPace(Number(event.target.value))} aria-label="Ventas por mes"/>}
      <div className="p-mono-months">
        {model.path.map(point=><div key={point.month} className={`p-mono-month ${point.over?'p-mono-monthOver':point.near?'p-mono-monthNear':''}`}>
          <span className="p-mono-dim">{monthShort(point.month)}</span>
          <b>{millions(point.value)}</b>
        </div>)}
      </div>
      <div className="p-mono-dim p-mono-rule">Cada mes suma lo que pensás vender y deja afuera el mismo mes del año anterior. Amarillo: más del 90 % del tope de la {category}. Rojo: lo pasaste. El mes en curso suma lo que ya vendiste más lo que falta al mismo ritmo.</div>
    </div>

    {missing&&<div className="p-note p-warn p-mono-note"><b>Falta el dato de algunos meses.</b> Rentia tiene tus ventas desde {monthLong(missing)} {missing.slice(0,4)}: los meses anteriores cuentan como $ 0. Si vendiste antes (por otra tienda o en persona), sumalo en Otros canales para que el total sea el real.</div>}
    {data.foreignOrders>0&&<div className="p-note p-warn p-mono-note"><b>{data.foreignOrders} {data.foreignOrders===1?'venta en otra moneda no se suma':'ventas en otra moneda no se suman'}.</b> El tope es en pesos y no sabemos a qué cotización las facturaste.</div>}
    <div className="p-note p-mono-note">
      <b>Es una estimación: revisala con tu contador.</b> Sumamos las ventas cobradas de todos tus canales (Tiendanube, Shopify, Mercado Libre, ventas directas y Otros canales), sin las canceladas ni las devueltas completas; las devoluciones parciales no se descuentan. ARCA mira lo que facturaste, que puede ser distinto.
      <span className="p-mono-dim"> Topes y cuotas de ARCA vigentes desde el {dayLabel(data.table.validFrom)} de {data.table.validFrom.slice(0,4)}. En febrero y agosto ARCA los sube con la inflación, así que con los topes nuevos te puede quedar un poco más de margen.</span>
    </div>
  </div>
  <div className={data.overpriced?'p-mono-half':''}>
    <InvoicedCard invoiced={data.invoiced} onNavigate={onNavigate}/>
    {data.overpriced&&<UnitPriceCard overpriced={data.overpriced} limit={data.table.maxUnitPrice}/>}
  </div>
  <OtherLimits model={model} table={data.table}/>
  </>;
}

function Setup({data,canManage,onSaved,onCancel}:{data:MonotributoData;canManage:boolean;onSaved:(data:MonotributoData)=>void;onCancel?:()=>void}) {
  const {settings}=data;
  const [asking,setAsking]=useState(settings.enabled===true);
  const [category,setCategory]=useState<MonotributoCategory|null>(settings.category);
  const [activity,setActivity]=useState<MonotributoActivity>(settings.activity);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function save(enabled:boolean) {
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/finance/monotributo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enabled,category,activity})});
      const body=await response.json().catch(()=>null);
      if(!response.ok)throw new Error(ERRORS[body?.error as string]||'No pudimos guardar. Probá de nuevo.');
      onSaved(body as MonotributoData);
      if(!enabled)setAsking(false);
    } catch(problem) {setError(problem instanceof Error?problem.message:'No pudimos guardar. Probá de nuevo.');}
    finally {setBusy(false);}
  }
  if(!asking)return <div className="p-card p-mono-ask">
    <div className="p-mono-askIcon"><Gauge aria-hidden="true"/></div>
    <div className="p-mono-askBody">
      <b>{settings.enabled===false?(settings.source==='arca'?'Para ARCA no sos monotributista: esta sección no es para vos':'Tenés marcado que no sos monotributista'):'¿Sos monotributista?'}</b>
      <p>{settings.enabled===false?`${settings.source&&settings.source!=='saved'?SOURCE[settings.source]+' ':''}Por eso no aparece en tu menú. Si te pasaste al monotributo, prendelo y te mostramos cuánto te falta para el tope de tu categoría.`:'Si estás en el monotributo, elegí tu categoría y te mostramos cuánto vendiste en los últimos 12 meses contra su tope, cuándo lo pasarías y qué te toca en la próxima recategorización.'}</p>
    </div>
    {canManage?<button type="button" className="p-btn p-small p-primary" onClick={()=>setAsking(true)}>Sí, soy monotributista</button>:<span className="p-mono-dim">Lo activa quien administra la tienda.</span>}
  </div>;
  return <div className="p-card p-mono-setup">
    <span className="p-eyebrowS">TU MONOTRIBUTO</span>
    <h3>¿En qué categoría estás?</h3>
    <div className="p-sub">La ves en tu credencial de monotributo en ARCA. {settings.category&&settings.source&&settings.source!=='saved'?SOURCE[settings.source]:''}</div>
    <div className="p-mono-cats" role="group" aria-label="Categoría">
      {MONOTRIBUTO_CATEGORIES.map(key=>{const row=categoryRow(key,data.table);return <button type="button" key={key} disabled={!canManage||busy} className={category===key?'p-on':''} aria-pressed={category===key} onClick={()=>setCategory(key)}>
        <b>{key}</b><small>hasta {millions(row.cap)}</small>
      </button>;})}
    </div>
    <div className="p-mono-row p-mono-actRow">
      <span className="p-mono-dim">¿Qué hacés?</span>
      <span className="p-seg" role="group" aria-label="Actividad">{(['bienes','servicios'] as MonotributoActivity[]).map(value=><button type="button" key={value} disabled={!canManage||busy} className={activity===value?'p-on':''} aria-pressed={activity===value} onClick={()=>setActivity(value)}>{value==='bienes'?'Vendo productos':'Presto servicios'}</button>)}</span>
      <span className="p-mono-dim">Cambia la cuota, no el tope.</span>
    </div>
    {error&&<div className="p-mono-error" role="alert">{error}</div>}
    <div className="p-mono-row p-mono-actions">
      <button type="button" className="p-btn p-small p-primary" disabled={!canManage||busy||!category} onClick={()=>void save(true)}>{busy?'Guardando…':'Guardar'}</button>
      {onCancel&&<button type="button" className="p-btn p-small" disabled={busy} onClick={onCancel}>Cancelar</button>}
      <span className="p-mono-spacer"/>
      {canManage&&<button type="button" className="p-mono-link" disabled={busy} onClick={()=>void save(false)}>No soy monotributista</button>}
    </div>
  </div>;
}

function CategoryTable({data,highlight,activity}:{data:MonotributoData;highlight:MonotributoCategory|null;activity:MonotributoActivity}) {
  return <details className="p-card p-mono-table">
    <summary>Ver la tabla de categorías (vigente desde el {dayLabel(data.table.validFrom)} de {data.table.validFrom.slice(0,4)})</summary>
    <table>
      <thead><tr><th>Categoría</th><th>Tope de ventas en 12 meses</th><th>Cuota por mes · {activity==='bienes'?'venta de cosas':'servicios'}</th></tr></thead>
      <tbody>{data.table.categories.map(row=><tr key={row.key} className={row.key===highlight?'p-mono-rowMine':''}><td>{row.key}</td><td>{pesos(row.cap)}</td><td>{pesos(row.fee[activity])}</td></tr>)}</tbody>
    </table>
    <div className="p-mono-dim">Cuota total: impuesto, jubilación y obra social. Fuente: {data.table.source}.</div>
  </details>;
}
