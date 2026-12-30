'use client';

import { useState } from 'react';
import { EMAIL_NAMES, emailName, type SentEmail } from '../../lib/email/names';
import { shortDay } from './plan-shared';

const FEW=5;
const hour=(value:string)=>new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));

// Los mails que le llegaron al dueño: los del plan aparte de los de todos los días.
export function PlanMails({emails}:{emails:SentEmail[]}) {
  const account=emails.filter(item=>EMAIL_NAMES[item.kind]?.account);
  const [everything,setEverything]=useState(false),[all,setAll]=useState(false);
  const list=everything?emails:account,shown=all?list:list.slice(0,FEW);
  return <section className="p-card p-pl-mails">
    <header><div><h2>Mails que te mandamos</h2><p>Llegan al mail del dueño. Quién más los recibe se elige en Equipo.</p></div>
      <div className="p-seg" role="group" aria-label="Qué mails ver"><button type="button" className={everything?'':'p-on'} aria-pressed={!everything} onClick={()=>{setEverything(false);setAll(false);}}>Plan y cuenta</button><button type="button" className={everything?'p-on':''} aria-pressed={everything} onClick={()=>{setEverything(true);setAll(false);}}>Todos</button></div></header>
    {shown.length?<ul className="p-pl-list is-mails">{shown.map(item=><li key={item.kind+item.sentAt}><b>{emailName(item.kind)}</b><small><span>{shortDay(item.sentAt)}</span><span>{hour(item.sentAt)}</span></small></li>)}</ul>:<p className="p-pl-say">{everything?'Todavía no te mandamos ninguno.':'Todavía no te mandamos ninguno de tu plan.'}</p>}
    {list.length>FEW&&<button type="button" className="p-linkBtn" onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver los ${list.length} mails`}</button>}
  </section>;
}
