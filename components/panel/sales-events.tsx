'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, CalendarHeart, CalendarPlus, CalendarRange, CircleAlert, Lightbulb, Pencil, Scale, Trash2, TrendingUp } from 'lucide-react';
import RpDate from './rp-date';
import { confirmDialog } from './rp-confirm';
import EventLive, { EventUpcoming, EventWrapUp } from './event-live';
import RetryNotice from './retry-notice';
import { parseCost } from '../../lib/amount-input';
import { EVENT_MAX_DAYS, EVENT_NAME_SUGGESTIONS, compareEvent, eventRange, eventWindows, missingCosts, missingCostsText, rangeDays, validEventDates, type EventMetrics, type EventQuality, type EventRow } from '../../lib/sales-events';
import { EVENT_PRESETS, argentinaClock, editionKey, eventClock, eventForBanner, eventsInBaseline, presetEditions, type LiveEvent, type PresetEdition, type PresetKey } from '../../lib/sales-event-live';
import { pointsText } from '../../lib/week-compare';
import CardTable from './card-table';

type SalesEvent=LiveEvent;
// Nombres sugeridos que no son del calendario (los del calendario traen fechas).
const OTHER_NAMES=EVENT_NAME_SUGGESTIONS.filter(item=>!EVENT_PRESETS.some(preset=>editionKey(preset.name)===editionKey(item)));
const amountText=(value:number|null)=>value?new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value):'';
// Vacío = sin meta. Lo que no se puede leer o no es positivo da NaN (se pide revisar).
const readAmount=(text:string)=>{if(!text.trim())return null;const value=parseCost(text);return Number.isFinite(value)&&value>0?value:NaN;};
type Loaded={key:string;event:EventMetrics;baseline:EventMetrics;after:EventMetrics|null;missing:number};
type PeriodData={metrics:EventMetrics;missing:number};

async function metricsFor(start:string,end:string):Promise<PeriodData|null> {
  const response=await fetch(`/api/dashboard?start=${start}&end=${end}`,{cache:'no-store'});
  if(!response.ok)return null;
  const {metrics,quality}=await response.json() as {metrics:EventMetrics;quality?:EventQuality};
  return {metrics,missing:missingCosts(quality)};
}

function value(row:EventRow,money:(value:number)=>string) {
  if(row.kind==='money')return money(row.event);
  if(row.kind==='count')return Math.round(row.event).toLocaleString('es-AR');
  if(row.kind==='percent')return `${row.event.toFixed(1).replace('.',',')}%`;
  return row.event?`${row.event.toFixed(2).replace('.',',')}x`:'—';
}
function normalValue(row:EventRow,money:(value:number)=>string) {
  return value({...row,event:row.normal},money);
}
function Change({row}:{row:EventRow}) {
  if(row.change===null)return <span className="p-sub">—</span>;
  const label=row.kind==='percent'?pointsText(row.change):`${row.change>0?'+':''}${Math.round(row.change)}%`;
  const tone=Math.abs(row.change)<1?'p-n':row.neutral?'p-n':row.change>0?'p-g':'p-r';
  return <span className={`p-chip ${tone}`}>{label}</span>;
}

// Eventos comerciales: cada uno se compara contra días normales y contra la semana siguiente.
export default function SalesEvents({money,canManage,onNavigate}:{money:(value:number)=>string;canManage:boolean;onNavigate:(section:string)=>void}) {
  // Hora actual, renovada cada minuto: un evento pasa solo de próximo a en vivo y de en vivo a terminado.
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60_000);return ()=>window.clearInterval(timer);},[]);
  // El día argentino sale de esa hora: a las 0 h el evento que empieza carga su comparación sin recargar la página.
  const today=argentinaClock(now).day;
  const [events,setEvents]=useState<SalesEvent[]|null>(null);
  const [listError,setListError]=useState(false);
  const [selected,setSelected]=useState<number|null>(null);
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  const [loadError,setLoadError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [listAttempt,setListAttempt]=useState(0);
  const [creating,setCreating]=useState(false);
  const [editingId,setEditingId]=useState<number|null>(null);
  const [name,setName]=useState('');
  const [start,setStart]=useState('');
  const [end,setEnd]=useState('');
  const [goalText,setGoalText]=useState('');
  const [budgetText,setBudgetText]=useState('');
  const [preset,setPreset]=useState<PresetKey|null>(null);
  const formRef=useRef<HTMLFormElement>(null);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');

  useEffect(()=>{
    fetch('/api/events',{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const data=await response.json() as {events:SalesEvent[]};
      // Arranca en el evento en curso o en el próximo de esta semana; si no hay, en el último.
      setEvents(data.events);setSelected(current=>current??eventForBanner(data.events,Date.now())?.event.id??data.events[0]?.id??null);
      if(!data.events.length)setCreating(true);
    }).catch(()=>setListError(true));
  },[listAttempt]);

  const event=events?.find(item=>item.id===selected)||null;
  const windows=useMemo(()=>event?eventWindows(event.start,event.end,today):null,[event,today]);

  const windowKey=windows?.compared?`${selected}:${windows.compared.start}:${windows.compared.end}`:'';
  useEffect(()=>{
    // Antes de empezar, o en el primer día, no hay días completos para comparar.
    if(!windows?.compared)return;
    const compared=windows.compared;
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled){setLoaded(null);setLoadError(false);}});
    Promise.all([metricsFor(compared.start,compared.end),metricsFor(windows.baseline.start,windows.baseline.end),windows.after?metricsFor(windows.after.start,windows.after.end):Promise.resolve(null)])
      .then(([current,baseline,after])=>{
        if(cancelled)return;
        if(!current||!baseline){setLoadError(true);return;}
        setLoaded({key:windowKey,event:current.metrics,baseline:baseline.metrics,after:after?.metrics||null,missing:current.missing});
      }).catch(()=>{if(!cancelled)setLoadError(true);});
    return ()=>{cancelled=true;};
  },[windows,windowKey,attempt]);

  // Los números cargados valen solo para el evento y los días que se están mirando.
  const result=useMemo(()=>loaded&&windows?.compared&&loaded.key===windowKey?compareEvent({event:loaded.event,baseline:loaded.baseline,after:loaded.after,eventDays:windows.compared.days,money}):null,[loaded,windows,windowKey,money]);
  const inBaseline=useMemo(()=>event&&windows?eventsInBaseline(windows.baseline,event,events||[]):[],[event,windows,events]);

  function openForm(item:SalesEvent|null) {
    setEditingId(item?.id??null);setName(item?.name||'');setStart(item?.start||'');setEnd(item?.end||'');
    setGoalText(amountText(item?.goal??null));setBudgetText(amountText(item?.budget??null));setPreset(null);setMessage('');setCreating(true);
    window.setTimeout(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),0);
  }
  function closeForm() {setCreating(false);setEditingId(null);setName('');setStart('');setEnd('');setGoalText('');setBudgetText('');setPreset(null);setMessage('');}
  const editions=preset?presetEditions(preset,today):null;
  function applyEdition(edition:PresetEdition) {setName(edition.name);setStart(edition.start);setEnd(edition.end);}
  // Arranca en la edición más cerca de hoy: la que terminó hace poco o la que viene.
  function pickPreset(key:PresetKey) {setPreset(key);applyEdition(presetEditions(key,today).closest);}
  // Un nombre sin fechas conocidas no se queda con las de otro evento.
  function pickName(item:string) {setName(item);if(preset){setStart('');setEnd('');}setPreset(null);}

  async function create(submit:FormEvent) {
    submit.preventDefault();
    if(!canManage||saving)return;
    if(!name.trim()){setMessage('Poné un nombre para el evento.');return;}
    if(!validEventDates(start,end)){setMessage(`Elegí las fechas de inicio y fin (hasta ${EVENT_MAX_DAYS} días).`);return;}
    const goal=readAmount(goalText),budget=readAmount(budgetText);
    if(Number.isNaN(goal)){setMessage('Revisá la meta de ventas: escribila como 4.500.000, o dejala vacía.');return;}
    if(Number.isNaN(budget)){setMessage('Revisá el presupuesto de publicidad: escribilo como 650.000, o dejalo vacío.');return;}
    setSaving(true);setMessage('');
    try {
      const response=await fetch('/api/events',{method:editingId?'PATCH':'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...(editingId?{id:editingId}:{}),name:name.trim(),start,end,goal,budget})});
      const data=await response.json() as {event?:SalesEvent;error?:string};
      if(!response.ok||!data.event)throw new Error(data.error);
      const saved=data.event;
      setEvents(current=>[saved,...(current||[]).filter(item=>item.id!==saved.id)].sort((a,b)=>b.start.localeCompare(a.start)));
      setSelected(saved.id);closeForm();
    } catch(error) {
      setMessage(error instanceof Error&&error.message==='too_many_events'?'Llegaste a 100 eventos: borrá alguno viejo para sumar otro.':'No pudimos guardar el evento. Intentá de nuevo.');
    } finally {setSaving(false);}
  }

  async function remove(item:SalesEvent) {
    if(!canManage)return;
    if(!await confirmDialog({title:`¿Borrar "${item.name}"?`,message:'Se borra solo el evento de esta lista. Tus ventas y costos no cambian.',confirmLabel:'Borrar evento',cancelLabel:'Cancelar',danger:true}))return;
    const response=await fetch('/api/events',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:item.id})}).catch(()=>null);
    if(!response?.ok){setMessage('No pudimos borrar el evento. Intentá de nuevo.');return;}
    const rest=(events||[]).filter(entry=>entry.id!==item.id);
    setEvents(rest);setSelected(rest[0]?.id??null);if(!rest.length)openForm(null);else if(editingId===item.id)closeForm();
  }

  const status=event?eventClock(event.start,event.end,now).status:null;
  const verdictTone=result?{good:'p-tone-g',warn:'p-warning',bad:'p-tone-r',neutral:''}[result.verdict.tone]:'';
  // La respuesta («te dejó más o menos ganancia») y la comparación: van juntas, y en un evento terminado la
  // respuesta queda primera, arriba de la meta.
  const compared=windows?.compared||null;
  const daysCompared=compared&&windows&&!windows.finished?(compared.days===1?'Primer día':`Primeros ${compared.days} días`):null;
  const verdictCard=!compared||!event?null:loadError?<RetryNotice title="No pudimos calcular este evento" onRetry={()=>setAttempt(value=>value+1)}/>
    :!result?<div className="p-card p-loading" aria-busy="true" style={{marginBottom:16}}><span className="p-sub">Calculando el evento…</span></div>
    :<div style={{marginBottom:16}}>
      <div className={`p-card p-kpi p-reveal p-eventVerdict ${verdictTone}`}><small>{event.name} · {daysCompared||eventRange(event.start,event.end)}</small><b>{result.verdict.title}</b><span className="p-sub">{result.verdict.text}</span></div>
      {loaded!.missing>0&&<div className="p-ev-missing"><CircleAlert aria-hidden="true"/><span>{missingCostsText(loaded!.missing)}</span><button type="button" className="p-btn p-small" onClick={()=>onNavigate('costos')}>Completar costos</button></div>}
    </div>;
  const comparisonCard=!compared||!windows||!result||loadError?null:<div style={{marginBottom:16}}>
    <CardTable className="p-reveal"><table>
      <thead><tr><th>Métrica</th><th className="p-r">Evento</th>{!result.few&&<><th className="p-r">{compared.days===1?'Un día normal':`${compared.days} días normales`}</th><th className="p-r">Diferencia</th></>}</tr></thead>
      <tbody>{result.rows.map(row=><tr key={row.key}><td>{row.label}</td><td className="p-r p-mono">{value(row,money)}</td>{!result.few&&<><td className="p-r p-mono">{normalValue(row,money)}</td><td className="p-r"><Change row={row}/></td></>}</tr>)}</tbody>
    </table></CardTable>
    {(result.after||result.notes.length>0)&&<div className="p-card p-reveal" style={{marginTop:16}}>
      <div className="p-cardHead"><div><span className="p-eyebrowS">PARA EL PRÓXIMO</span><h3>Qué mirar</h3></div></div>
      <ul className="p-weekList">
        {result.after&&<li><span style={{whiteSpace:'normal'}}><b>Semana siguiente:</b> {result.after.text}</span></li>}
        {result.notes.map(note=><li key={note}><span style={{whiteSpace:'normal'}}>{note}</span></li>)}
      </ul>
    </div>}
    {!windows.after&&windows.finished&&<p className="p-sub" style={{marginTop:12}}>La comparación con la semana siguiente aparece cuando pasen 7 días desde el final del evento.</p>}
  </div>;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">VENTAS · FECHAS ESPECIALES</div><h1>Eventos</h1><p>¿El Hot Sale, el Cyber Monday o tu promo te dejaron más plata, o solo vendiste más con descuentos? Acá lo ves.</p></div>
      {canManage&&!creating&&<div className="p-actions"><button type="button" className="p-btn p-primary" onClick={()=>openForm(null)}>Nuevo evento</button></div>}</div>

    {event&&status==='live'&&<EventLive key={`${event.id}-${event.goal}-${event.budget}-${event.start}-${event.end}`} event={event} money={money} canManage={canManage} onEdit={()=>openForm(event)} onCosts={()=>onNavigate('costos')}/>}

    <details className="p-card p-reveal p-eventHow" open={!events||!events.length}>
      <summary><span className="p-eventHowIcon"><Lightbulb aria-hidden="true"/></span><span><b>Cómo funciona</b><small className="p-sub">Un ejemplo con números, en 4 pasos</small></span></summary>
      <div className="p-eventHowBody">
        <ol className="p-eventSteps">
          {([
            [CalendarPlus,'Cargás el evento','Nombre y días. Ej.: "Cyber Monday", de lunes a miércoles (3 días).'],
            [CalendarRange,'Rentia mira tus días normales','Tu promedio de las 4 semanas anteriores, sin la semana previa (ahí la gente espera las ofertas).'],
            [Scale,'Compara la ganancia','Después de productos, envíos, comisiones y publicidad. No solo las ventas.'],
            [CalendarClock,'Revisa la semana siguiente','Si vendiste mucho menos que lo normal, esas ventas solo se adelantaron.'],
          ] as const).map(([Icon,title,text],index)=><li key={title} style={{'--i':index} as React.CSSProperties}>
            <span className="p-eventStepNum">{index+1}</span>
            <Icon className="p-eventStepIcon" aria-hidden="true"/>
            <b>{title}</b>
            <p>{text}</p>
          </li>)}
        </ol>
        <div className="p-eventExample" aria-label="Ejemplo: el Cyber Monday dejó 150.000 pesos más que tres días normales">
          <span className="p-eyebrowS">EJEMPLO</span>
          <div className="p-eventBars">
            <div><small>3 días normales</small><div className="p-eventBar"><i className="p-eventSales" style={{width:'33%'}}/></div><div className="p-eventBar"><i className="p-eventProfit" style={{width:'37.5%'}}/></div><span>Ventas $300.000 · Ganancia <b>$90.000</b></span></div>
            <div><small>Cyber Monday</small><div className="p-eventBar"><i className="p-eventSales" style={{width:'100%'}}/></div><div className="p-eventBar"><i className="p-eventProfit" style={{width:'100%'}}/></div><span>Ventas $900.000 · Ganancia <b>$240.000</b></span></div>
          </div>
          <div className="p-eventResult"><TrendingUp aria-hidden="true"/><span>El evento te dejó <b>$150.000 más</b> que 3 días normales.</span></div>
          <p className="p-sub">Si vendés más pero ganás menos, te avisa que los descuentos o la publicidad se comieron la diferencia.</p>
        </div>
      </div>
    </details>
    {listError&&<RetryNotice title="No pudimos cargar tus eventos" onRetry={()=>{setListError(false);setListAttempt(value=>value+1);}}/>}

    {creating&&canManage&&<form ref={formRef} className="p-card p-reveal p-eventForm" onSubmit={create}>
      <div className="p-cardHead"><div><span className="p-eyebrowS">{editingId?'EDITAR EVENTO':'NUEVO EVENTO'}</span><h3>{editingId?'Fechas, meta y presupuesto':'¿Qué fecha querés analizar?'}</h3><span className="p-sub">Elegí un nombre y los días (de 0 a 24 h, hora de Argentina). Puede ser un evento que ya pasó o uno que viene.</span></div></div>
      <div className="p-simChips" style={{marginBottom:8}}>{EVENT_PRESETS.map(item=><button type="button" key={item.key} className={`p-ev-preset${preset===item.key?' p-on':''}`} onClick={()=>pickPreset(item.key)} title={item.hint}>{item.name}<small>{item.hint}</small></button>)}</div>
      <div className="p-simChips" style={{marginBottom:12}}>{OTHER_NAMES.map(item=><button type="button" key={item} className={name===item?'p-on':undefined} onClick={()=>pickName(item)}>{item}</button>)}</div>
      {editions&&<div className="p-ev-editions">
        <div className="p-tabs" role="group" aria-label="Qué edición">{[editions.last,editions.next].map(edition=><button type="button" key={edition.name} className={start===edition.start&&end===edition.end?'p-on':undefined} aria-pressed={start===edition.start&&end===edition.end} onClick={()=>applyEdition(edition)}><b>{edition.name}</b><small>{edition===editions.last?'Ya pasó':edition.start<=today?'En curso':'El próximo'}</small></button>)}</div>
        <p className="p-sub">{preset==='hotsale'||preset==='cybermonday'?'Fechas estimadas: la CACE las confirma unos meses antes. Revisalas antes de guardar.':'Fechas sugeridas: cambialas si tu promo duró otros días.'}</p>
      </div>}
      <div className="p-eventFields">
        <div className="p-field"><label htmlFor="event-name">Nombre</label><div className="p-input"><input id="event-name" value={name} maxLength={80} onChange={change=>setName(change.target.value)} placeholder="Hot Sale 2026"/></div></div>
        <div className="p-field"><label>Desde</label><span className="p-input"><RpDate value={start} max={end||undefined} onChange={change=>setStart(change.target.value)} aria-label="Fecha de inicio del evento"/></span></div>
        <div className="p-field"><label>Hasta</label><span className="p-input"><RpDate value={end} min={start||undefined} onChange={change=>setEnd(change.target.value)} aria-label="Fecha de fin del evento"/></span></div>
      </div>
      <div className="p-ev-fields">
        <div className="p-field"><label htmlFor="event-goal">Meta de ventas (opcional)</label><div className="p-input"><span aria-hidden="true">$</span><input id="event-goal" inputMode="decimal" value={goalText} onChange={change=>setGoalText(change.target.value)} placeholder="4.500.000"/></div><small className="p-sub">Lo que querés vender en todo el evento. Sirve para ver en vivo si vas bien.</small></div>
        <div className="p-field"><label htmlFor="event-budget">Presupuesto de publicidad (opcional)</label><div className="p-input"><span aria-hidden="true">$</span><input id="event-budget" inputMode="decimal" value={budgetText} onChange={change=>setBudgetText(change.target.value)} placeholder="650.000"/></div><small className="p-sub">Lo que pensás gastar en anuncios en todo el evento, sumando todas las plataformas.</small></div>
      </div>
      <div style={{display:'flex',alignItems:'center',gap:12,marginTop:14,flexWrap:'wrap'}}>
        <button type="submit" className="p-btn p-primary" disabled={saving}>{saving?'Guardando…':editingId?'Guardar cambios':'Guardar evento'}</button>
        {events&&events.length>0&&<button type="button" className="p-btn" onClick={closeForm}>Cancelar</button>}
        {start&&end&&validEventDates(start,end)&&<span className="p-sub">{rangeDays(start,end)} {rangeDays(start,end)===1?'día':'días'}</span>}
        {message&&<span className="p-sub" role="status">{message}</span>}
      </div>
    </form>}
    {!canManage&&events&&!events.length&&<div className="p-empty">Todavía no hay eventos cargados. Los crea el propietario o un administrador de la tienda.</div>}

    {events&&events.length>0&&<div className="p-eventLayout">
      <ul className="p-eventList" aria-label="Eventos guardados">{events.map(item=><li key={item.id}>
        <button type="button" className={item.id===selected?'p-on':undefined} aria-pressed={item.id===selected} onClick={()=>setSelected(item.id)}>
          <CalendarHeart aria-hidden="true"/><span><b>{item.name}</b><small>{eventRange(item.start,item.end)}</small></span>
        </button>
        {canManage&&<button type="button" className="p-iconBtn" aria-label={`Borrar ${item.name}`} onClick={()=>remove(item)}><Trash2 aria-hidden="true"/></button>}
      </li>)}</ul>

      <div className="p-eventDetail">
        {event&&windows&&<>
          {canManage&&status==='finished'&&<div className="p-ev-detailHead"><span className="p-ev-dot p-ev-soon"><i/>TERMINADO</span><span className="p-ev-spacer"/><button type="button" className="p-btn p-small" onClick={()=>openForm(event)}><Pencil className="p-i" aria-hidden="true"/>Editar fechas, meta y presupuesto</button></div>}
          {status==='live'&&<div className="p-note" style={{marginBottom:12}}>El evento está en curso: arriba lo ves en vivo. {windows.compared?'Acá, los días completos que ya pasaron contra la misma cantidad de días normales.':windows.event.days===1?'Cuando termine, acá ves si te dejó más ganancia que un día normal.':'Mañana, con el primer día completo, acá empezás a ver si te deja más ganancia que tus días normales.'}</div>}
          {status==='upcoming'&&<EventUpcoming event={event} money={money} canManage={canManage} onEdit={()=>openForm(event)}/>}
          {status==='finished'&&<EventWrapUp key={event.id} event={event} events={events} money={money} verdict={verdictCard} comparison={comparisonCard}/>}
          {status==='live'&&<>{verdictCard}{comparisonCard}</>}
          <div className="p-note p-reveal" style={{marginTop:16}}><b>Cómo se calcula:</b> “días normales” es el promedio por día de las 4 semanas anteriores ({eventRange(windows.baseline.start,windows.baseline.end)}), salteando la semana previa al evento, cuando mucha gente espera las ofertas. La ganancia es antes de gastos fijos, porque esos se pagan igual haya evento o no. Incluye las ventas de los canales conectados.{inBaseline.length>0&&<>{' '}{`Ojo: en esas 4 semanas también cayó ${inBaseline.join(', ')}, así que lo normal puede salir más alto de lo habitual.`}</>}</div>
        </>}
      </div>
    </div>}
  </>;
}
