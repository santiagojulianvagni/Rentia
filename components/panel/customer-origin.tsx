'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import RpSelect from './rp-select';
import { fullDate } from './customer-people';
import { ARRIVAL_INFO } from '../../lib/sale-origin';
import { MAPPABLE_ORIGINS, type MappableOrigin, type SourceMap } from '../../lib/customer-origin';
import type { OriginWorth } from '../../lib/origin-worth';
import type { OriginWorthView } from '../../server/sale-origin';

// "Mejores clientes": cuánto deja cada cliente según por dónde llegó a su primera compra (lib/origin-worth.ts), con la misma
// cuenta que "Cuánto vale un cliente". Abajo, de dónde es cada link que no reconocemos bien.
type Money=(value:number)=>string;
const count=(value:number)=>value.toLocaleString('es-AR');

function Side({row,max,unknown,money}:{row:OriginWorth;max:number;unknown:number;money:Money}) {
  return <li className={row.small?'is-small':undefined}>
    <div className="p-barLabel"><span><b className="p-lle-side"><i className="p-lle-dot" style={{background:row.color}}/><span>{row.label}</span></b> <small>{row.customers===1?'1 cliente nuevo':`${count(row.customers)} clientes nuevos`}</small></span><b className="p-mono">{row.worth===null?'—':money(row.worth)}</b></div>
    <div className="p-barTrack p-lle-split"><i style={{width:`${Math.max(0,row.first||0)/max*100}%`}}/><i className="is-later" style={{width:`${Math.max(0,row.later||0)/max*100}%`}}/></div>
    {row.customers>0&&(row.worth===null?<p>Falta el costo de los productos que compraron.</p>:<p><span>{`${money(row.first||0)} la primera compra`}</span><span>{row.later?`${money(row.later)} después`:'nada después, por ahora'}</span><span>{`vuelven ${row.back>0?Math.max(1,Math.round(row.back*100)):0} de cada 100`}</span></p>)}
    {row.cost!==null&&<p className="p-lle-cost"><span>{`Conseguir cada uno te costó ${money(row.cost)}.`}</span>{row.left!==null&&<b className={row.left<0?'p-neg':'p-pos'}>{row.left<0?`Perdés ${money(-row.left)} por cliente`:`Te quedan ${money(row.left)} por cliente`}</b>}{row.costIfUnknown!==null&&<small>{`Si los ${count(unknown)} que no sabemos también llegaron por tus anuncios, te costó ${money(row.costIfUnknown)}.`}</small>}</p>}
    {row.ad&&!row.customers&&<p>{`Gastaste ${money(row.spend)} y no vimos llegar a ningún cliente nuevo por acá.`}</p>}
    {row.small&&row.customers>0&&<p className="p-lle-few">Son pocos clientes: tomalo como una idea.</p>}
  </li>;
}

function Links({data,canManage,onSaved}:{data:OriginWorthView;canManage:boolean;onSaved:()=>void}) {
  const [draft,setDraft]=useState<SourceMap|null>(null),[state,setState]=useState<'idle'|'busy'|'ok'|'error'>('idle');
  const map=draft??data.sourceMap,dirty=draft!==null&&JSON.stringify(draft)!==JSON.stringify(data.sourceMap);
  const save=async()=>{
    setState('busy');
    const response=await fetch('/api/insights/origin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sourceMap:map})}).catch(()=>null);
    setState(response?.ok?'ok':'error');if(response?.ok)onSaved();
  };
  if(!data.sources.length)return null;
  return <details className="p-card p-lle-links"><summary>¿De dónde es cada link?<ChevronDown className="p-i" aria-hidden="true"/></summary>
    <p className="p-sub">Los links de tu tienda pueden traer un nombre corto que dice de dónde vienen. Si alguno quedó en el lugar equivocado (por ejemplo, el de un influencer), elegí el correcto.</p>
    <ul>{data.sources.map(item=><li key={item.source}><b translate="no">{item.source}</b><span className="p-sub">{item.customers===1?'1 cliente':`${count(item.customers)} clientes`}</span>
      <div className="p-input"><RpSelect aria-label={`De dónde es ${item.source}`} value={map[item.source]||''} disabled={!canManage||state==='busy'} onChange={event=>{const next={...map};if(event.target.value)next[item.source]=event.target.value as MappableOrigin;else delete next[item.source];setDraft(next);setState('idle');}}>
        <option value="">{data.sourceMap[item.source]?'Que lo decida Rentia':ARRIVAL_INFO[item.key].label}</option>
        {MAPPABLE_ORIGINS.filter(key=>data.sourceMap[item.source]||key!==item.key).map(key=><option key={key} value={key}>{ARRIVAL_INFO[key].label}</option>)}
      </RpSelect></div></li>)}</ul>
    {canManage?<div className="p-lle-save"><button type="button" className="p-btn p-primary p-small" disabled={!dirty||state==='busy'} onClick={()=>void save()}>{state==='busy'?'Guardando…':'Guardar cambios'}</button>{state==='ok'&&<span role="status">Guardado: ya está en todas las cuentas.</span>}{state==='error'&&<span role="alert" className="p-neg">No pudimos guardar. Probá de nuevo en un momento.</span>}</div>
      :<p className="p-sub">Los cambios los hace quien tenga permiso para editar Ventas y clientes.</p>}
  </details>;
}

export default function CustomerOrigin({money,canManage,onNavigate,onSaved}:{money:Money;canManage:boolean;onNavigate:(section:string)=>void;onSaved:()=>void}) {
  const [data,setData]=useState<OriginWorthView|null>(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    fetch('/api/insights/origin',{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as OriginWorthView;
      if(!cancelled){setData(result);setError(false);}
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[reload]);
  const rows=data?.rows||[],max=Math.max(1,...rows.map(row=>Math.max(0,row.first||0)+Math.max(0,row.later||0)));
  return <>
    {error&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos comparar a tus clientes</b><p>Probá de nuevo en un momento.</p></div><button type="button" className="p-btn p-small" onClick={()=>{setError(false);setReload(value=>value+1);}}>Reintentar</button></div>}
    {!data&&!error&&<div className="p-empty">Calculando lo que te deja cada cliente…</div>}
    {data&&!rows.length&&<div className="p-empty">Todavía no hay clientes nuevos en los últimos 12 meses.</div>}
    {data&&rows.length>0&&<div className="p-card p-reveal p-lle-gap">
      <div className="p-cardHead"><div><h3>¿Qué lado te trae mejores clientes?</h3><span className="p-sub">{`Cuánto te dejó cada cliente nuevo con todas sus compras, según por dónde llegó la primera vez. Desde el ${fullDate(`${data.start}T12:00:00Z`)}.`}</span></div></div>
      {data.best&&<p className="p-cl-verdict"><b>{data.best.label}</b>: <span>{`cada cliente te deja ${money(data.best.extra)} más que los de ${data.best.other}.`}</span></p>}
      <ul className="p-lle-sides">{rows.map(row=><Side key={row.key} row={row} max={max} unknown={data.unknown} money={money}/>)}</ul>
      <p className="p-lle-legend"><span><i/>Primera compra</span><span><i className="is-later"/>Compras siguientes</span></p>
      <p className="p-lle-foot"><span>Lo que dejan es antes de publicidad y gastos fijos. El costo reparte lo que gastaste en esos anuncios solo entre los clientes que vimos llegar por ahí.</span> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('lifetime')}>Ver cuánto vale un cliente en total</button></p>
    </div>}
    {data&&<Links data={data} canManage={canManage} onSaved={()=>{setReload(value=>value+1);onSaved();}}/>}
  </>;
}
