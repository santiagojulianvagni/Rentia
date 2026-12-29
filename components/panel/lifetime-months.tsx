'use client';

import { useState, type CSSProperties } from 'react';
import { offsetText, recoveredText } from '../../lib/lifetime-book';
import type { Cohort, MonthWorth } from '../../lib/lifetime';

// Mes por mes: cuánto costó y cuánto dejó cada grupo de clientes, y cuántos volvieron después.
type Money=(value:number)=>string;
const count=(value:number)=>value.toLocaleString('es-AR');
const monthName=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T12:00:00Z`));
const shortMonth=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'short',timeZone:'UTC'}).format(new Date(`${month}-15T12:00:00Z`));

export function MonthTable({rows,money}:{rows:MonthWorth[];money:Money}) {
  const [all,setAll]=useState(false);
  const paid=rows.filter(row=>row.cost!==null&&row.first!==null),ads=rows.some(row=>row.cost!==null);
  if(!rows.some(row=>row.worth!==null))return null;
  const max=Math.max(...rows.flatMap(row=>[row.cost||0,Math.max(0,row.first||0)+Math.max(0,row.later||0)]),1),done=paid.filter(row=>row.recovered!==null).length,fresh=rows.slice(-3).some(row=>paid.includes(row)&&row.recovered===null);
  const tone=(row:MonthWorth)=>row.recovered===null?'p-r':row.recovered===0?'p-g':'p-a';
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><h3>{ads?'Mes por mes: ¿recuperaste la publicidad?':'Mes por mes: ¿cuánto te dejó cada cliente?'}</h3><span className="p-sub">{ads?'Los clientes que llegaron en cada mes: cuánto te costó cada uno y cuánto te dejó hasta hoy.':'Los clientes que llegaron en cada mes y lo que te dejó cada uno hasta hoy.'}</span></div></div>
    {ads&&paid.length>0&&<p className="p-cl-verdict"><span>{done===paid.length?paid.length===1?'Ya recuperaste la publicidad del único mes en el que invertiste.':`Ya recuperaste la publicidad de los ${paid.length} meses en los que invertiste.`:`Ya recuperaste la publicidad de ${done} de los ${paid.length} meses en los que invertiste.`}</span>{fresh&&<> <span>Los últimos todavía pueden recuperarla, si esos clientes vuelven a comprar.</span></>}</p>}
    <div className="p-lv-chart" aria-hidden="true">{rows.map(row=><div key={row.month} title={row.worth===null?undefined:`${monthName(row.month)}: ${row.cost===null?'':`${money(row.cost)} / `}${money(row.worth)}`}>
      <span>{ads&&<i className="is-cost" style={{height:`${(row.cost||0)/max*100}%`}}/>}<i className="is-worth" style={{height:`${(Math.max(0,row.first||0)+Math.max(0,row.later||0))/max*100}%`}}><i style={{height:row.worth&&row.worth>0?`${Math.max(0,row.later||0)/row.worth*100}%`:0}}/></i></span><small>{shortMonth(row.month)}</small></div>)}</div>
    <p className="p-lv-legend">{ads&&<span><i className="is-cost"/>Te costó cada cliente</span>}<span><i/>Te dejó la primera compra</span><span><i className="is-later"/>Te dejó después</span></p>
    <div className={`p-tableWrap p-lv-wrap ${all?'is-all':''}`}><table className="p-lv-months">
      <thead><tr><th>Llegaron en</th><th className="p-r">Clientes nuevos</th>{ads&&<th className="p-r">Te costó cada uno</th>}<th className="p-r">Te dejó la primera compra</th><th className="p-r">Te dejó después</th><th className="p-r">{ads?'Te queda por cliente':'Te dejó en total'}</th>{ads&&<th>¿La recuperaste?</th>}</tr></thead>
      <tbody>{[...rows].reverse().map(row=>{const when=recoveredText(row);return <tr key={row.month} className={row.customers?'':'is-empty'}>
        <td><b>{monthName(row.month)}</b>{row.current&&<small className="p-sub">en curso</small>}</td>
        <td className="p-r"><small>Clientes nuevos</small><span className="p-mono">{count(row.customers)}</span></td>
        {ads&&<td className="p-r"><small>Te costó cada uno</small><span className="p-mono">{row.cost===null?'—':money(row.cost)}</span></td>}
        <td className="p-r"><small>Te dejó la primera compra</small><span className="p-mono">{row.first===null?'—':money(row.first)}</span></td>
        <td className="p-r"><small>Te dejó después</small><span className="p-mono">{row.later===null?'—':row.later?money(row.later):'—'}</span></td>
        <td className="p-r"><small>{ads?'Te queda por cliente':'Te dejó en total'}</small><b className={`p-mono ${row.left===null?'':row.left<0?'p-lv-bad':'p-lv-good'}`}>{row.left===null?row.worth===null?'—':money(row.worth):row.left<0?`-${money(-row.left)}`:money(row.left)}</b></td>
        {ads&&<td><small>¿La recuperaste?</small>{when?<span className={`p-chip ${tone(row)}`}>{when}</span>:<span className="p-sub">{!row.customers?'No llegó nadie nuevo':row.first===null?'Falta el costo':'Sin publicidad'}</span>}</td>}
      </tr>;})}</tbody>
    </table></div>
    {/* Solo en el celular, donde cada mes es una tarjeta: se ven los 3 últimos. */}
    {rows.length>3&&<button type="button" className="p-linkBtn p-lv-allMonths" onClick={()=>setAll(!all)}>{all?'Ver menos meses':'Ver todos los meses'}</button>}
  </div>;
}

const COLUMNS=6;
export function ReturnTable({cohorts,money}:{cohorts:Cohort[];money:Money}) {
  const [view,setView]=useState<'back'|'value'>('back'),[wide,setWide]=useState(false);
  if(!cohorts.length)return null;
  const longest=Math.max(...cohorts.map(cohort=>cohort.months.length)),columns=Array.from({length:wide?longest:Math.min(COLUMNS,longest)},(_,offset)=>offset);
  // Los grupos chicos no marcan el color: 1 de 2 no es "la mitad de tus clientes".
  const big=cohorts.filter(cohort=>!cohort.small),values=big.flatMap(cohort=>cohort.months.map(month=>view==='back'?month.back/cohort.customers:month.value||0)),anySmall=big.length<cohorts.length;
  const min=view==='back'?0:Math.min(...values),span=Math.max(...values)-min||1;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead p-cl-head"><div><h3>¿Qué pasó después con los clientes de cada mes?</h3><span className="p-sub">{view==='back'?'De los que compraron por primera vez en cada mes, cuántos volvieron a comprar después.':'Cuánto te había dejado cada cliente, en promedio, sumando sus compras hasta ese momento.'}</span></div>
      <div className="p-tabs"><button type="button" className={view==='back'?'p-on':undefined} onClick={()=>setView('back')}>Cuántos volvieron</button><button type="button" className={view==='value'?'p-on':undefined} onClick={()=>setView('value')}>Cuánto dejaron</button></div></div>
    <p className="p-sub p-swipeHint" aria-hidden="true">Deslizá la tabla para ver todos los meses →</p>
    <div className="p-tableWrap p-fijaPrimera"><table className="p-cohort">
      <thead><tr><th>Primera compra</th><th className="p-r">Clientes</th>{columns.map(offset=><th key={offset} className="p-r">{offsetText(offset)}</th>)}</tr></thead>
      <tbody>{[...cohorts].reverse().map(cohort=><tr key={cohort.month} className={cohort.small?'p-lv-small':''}>
        <td><b>{monthName(cohort.month)}</b></td><td className="p-r p-mono">{count(cohort.customers)}</td>
        {columns.map(offset=>{const month=cohort.months[offset];if(!month)return <td key={offset}/>;
          const value=view==='back'?month.back/cohort.customers:month.value||0,empty=view==='back'?!month.back:month.value===null;
          return <td key={offset} className="p-r p-cohortCell" title={view==='back'&&month.back?`${month.back} de ${cohort.customers}`:undefined} style={{'--a':empty||cohort.small?0:.1+(value-min)/span*.5} as CSSProperties}>{empty?<span className="p-lv-none">—</span>:view==='value'?<span className="p-mono">{money(month.value!)}</span>:cohort.small?<span>{`${month.back} de ${cohort.customers}`}</span>:<span className="p-mono">{`${Math.max(1,Math.round(value*100))} %`}</span>}</td>;})}
      </tr>)}</tbody>
    </table></div>
    {longest>COLUMNS&&<button type="button" className="p-linkBtn p-lv-wide" onClick={()=>setWide(!wide)}>{wide?'Ver menos meses':'Ver todos los meses'}</button>}
    {anySmall&&<p className="p-cl-foot">Los meses en gris tienen menos de 10 clientes: son muy pocos para sacar conclusiones.</p>}
  </div>;
}
