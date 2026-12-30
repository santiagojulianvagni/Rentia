'use client';

import { BadgeDollarSign, ChevronDown, Eye, EyeOff, Lock, Megaphone, PackageSearch, Pencil, PlugZap, Receipt, ShoppingCart, UsersRound, type LucideIcon } from 'lucide-react';
import { locales, usePreferences } from '../../app/panel/shared';
import { historyText, type HistoryEntry } from '../../lib/team-history';
import { NOTICE_GROUPS, receivable, type NoticeGroup } from '../../lib/team-notices';
import { AREA_IDS, AREA_LABELS, AREA_WORDS, PROFILES, accessGroups, allAreas, profileOf, reaches, seesProfit, withinReach, type Access, type AreaId, type Permissions } from '../../lib/team-permissions';

// Piezas de Equipo: qué puede hacer cada persona, en palabras; el acceso área por área; sus mails; y el historial.
const ICONS:Record<AreaId,LucideIcon>={ventas:ShoppingCart,publicidad:Megaphone,productos:PackageSearch,finanzas:BadgeDollarSign,facturacion:Receipt,configuracion:PlugZap,equipo:UsersRound};
const ACCESS_LABEL:Record<Access,string>={none:'No ve',view:'Mira',edit:'Cambia'};
const list=(areas:AreaId[])=>areas.map((area,index)=><span key={area}>{index>0&&(index===areas.length-1?<> <span>y</span> </>:', ')}<span>{AREA_WORDS[area]}</span></span>);

// Una frase por persona: «Cambia stock. Mira ventas.» y, siempre a la vista, si ve o no la ganancia.
export function AccessLine({permissions}:{permissions:Permissions}) {
  const {edit,view,none}=accessGroups(permissions);
  if(edit.length===AREA_IDS.length)return <span className="p-eq-line"><span>Ve y cambia todo.</span></span>;
  if(!none.length&&!edit.length)return <span className="p-eq-line"><span>Ve todo, sin cambiar nada.</span></span>;
  return <span className="p-eq-line">{edit.length>0&&<span><span>Cambia</span> {list(edit)}. </span>}{view.length>0&&<span><span>Mira</span> {list(view)}. </span>}{!seesProfit(permissions)&&<b><Lock aria-hidden="true"/><span>No ve tu ganancia</span></b>}</span>;
}

// Lo mismo, desplegado: qué cambia, qué mira y qué no ve.
export function AccessGroups({permissions}:{permissions:Permissions}) {
  const groups=accessGroups(permissions),rows:Array<[Access,string,LucideIcon]>=[['edit','Puede cambiar',Pencil],['view','Solo mira',Eye],['none','No ve',EyeOff]];
  return <dl className="p-eq-groups">{rows.filter(([access])=>groups[access].length).map(([access,label,Icon])=><div key={access} className={`p-eq-g-${access}`}><dt><Icon aria-hidden="true"/><span>{label}</span></dt><dd>{groups[access].map(area=><span key={area}>{AREA_LABELS[area].label}</span>)}</dd></div>)}</dl>;
}

export function ProfilePicker({draft,mine,custom,onPick,onCustom}:{draft:Permissions;mine:Permissions;custom:boolean;onPick:(permissions:Permissions)=>void;onCustom:()=>void}) {
  const current=custom?null:profileOf(draft);
  return <div className="p-tpProfiles">{PROFILES.map(profile=>{const allowed=withinReach(mine,profile.permissions);return <button type="button" key={profile.id} disabled={!allowed} title={allowed?undefined:'No podés dar más acceso que el tuyo'} aria-pressed={current===profile.id} className={current===profile.id?'p-on':undefined} onClick={()=>onPick(profile.permissions)}><b>{profile.label}</b><small>{profile.hint}</small></button>;})}
    <button type="button" aria-pressed={!current} className={`p-tpCustom ${current?'':'p-on'}`} onClick={onCustom}><b>Personalizado</b><small>Elegís vos qué ve y qué cambia</small></button></div>;
}

export function AreaDetail({draft,mine,editable,custom=false,open,onOpen,onChange}:{draft:Permissions;mine:Permissions;editable:boolean;custom?:boolean;open:boolean;onOpen:()=>void;onChange:(permissions:Permissions)=>void}) {
  const limited=editable&&AREA_IDS.some(area=>mine[area]!=='edit');
  return <div className="p-eq-detail">
    {custom?<div className="p-eq-pick"><h4>¿Qué puede hacer esta persona?</h4>{AREA_IDS.some(area=>draft[area]!=='none')&&<button type="button" className="p-linkBtn" onClick={()=>onChange(allAreas('none'))}>Empezar de cero</button>}</div>
      :<button type="button" className="p-eq-fold" aria-expanded={open} onClick={onOpen}><span>{editable?'Ajustar área por área':'Ver área por área'}</span><ChevronDown aria-hidden="true"/></button>}
    {(open||custom)&&<>{limited&&<p className="p-sub p-eq-limit">Lo que está apagado es más acceso que el tuyo: lo da el dueño.</p>}
      <div className="p-tpAreas">{AREA_IDS.map(area=>{const Icon=ICONS[area],value=draft[area];return <div className={`p-tpArea p-tpA-${value}`} key={area}>
        <i><Icon aria-hidden="true"/></i>
        <span><b>{AREA_LABELS[area].label}</b><small>{AREA_LABELS[area].sections}</small></span>
        {editable?<div className="p-tpSeg" role="radiogroup" aria-label={AREA_LABELS[area].label}>{(['none','view','edit'] as Access[]).map(access=><button type="button" role="radio" aria-checked={value===access} key={access} disabled={!reaches(mine[area],access)} className={value===access?'p-on':undefined} onClick={()=>onChange({...draft,[area]:access})}>{ACCESS_LABEL[access]}</button>)}</div>
          :<span className="p-tpValue">{ACCESS_LABEL[value]}</span>}
      </div>;})}</div></>}
  </div>;
}

// Los cuatro avisos que la tienda puede tener apagados para todos, y dónde se prenden.
const OFF_TEXT:Partial<Record<NoticeGroup,string>>={despachos:'Hoy está apagado para toda la tienda. Se prende en Despachos.',carritos:'Hoy está apagado para toda la tienda. Se prende en Carritos abandonados.',semanal:'Hoy está apagado para toda la tienda. Se prende en Resumen semanal.',urgente:'Hoy está apagado para toda la tienda. Se prende en Acciones.'};
export function NoticePicker({permissions,chosen,off,editable,onChange}:{permissions:Permissions;chosen:NoticeGroup[];off:NoticeGroup[];editable:boolean;onChange:(groups:NoticeGroup[])=>void}) {
  const options=receivable(permissions);
  if(!editable) {
    const names=NOTICE_GROUPS.filter(group=>chosen.includes(group.id));
    return names.length?<div className="p-eq-mails"><h4>Mails que le llegan</h4><p className="p-sub">{names.map((group,index)=><span key={group.id}>{index>0&&' · '}<span>{group.label}</span></span>)}</p></div>:null;
  }
  return <div className="p-eq-mails"><h4>Qué mails le llegan</h4>
    <p className="p-sub">{options.length?'Al dueño le siguen llegando todos. Marcá los que además querés mandarle a esta persona.':'Con este acceso no hay mails para mandarle.'}</p>
    {options.length>0&&<div className="p-eq-mailList">{options.map(group=>{const on=chosen.includes(group.id);return <label key={group.id} className={on?'is-on':undefined}><input type="checkbox" checked={on} onChange={()=>onChange(on?chosen.filter(id=>id!==group.id):[...chosen,group.id])}/><span><b>{group.label}</b><small>{on&&off.includes(group.id)?OFF_TEXT[group.id]:group.hint}</small></span></label>;})}</div>}
  </div>;
}

const when=(at:string,locale:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(at));
const FEW=6;
export function TeamHistory({history,all,onAll}:{history:HistoryEntry[];all:boolean;onAll:()=>void}) {
  const {language}=usePreferences();
  const rows=history.map(entry=>({entry,text:historyText(entry)})).filter((row):row is {entry:HistoryEntry;text:string}=>row.text!==null);
  return <div className="p-card p-eq-history"><h3>Historial</h3>
    {!rows.length?<p className="p-sub">Todavía no hay cambios. Acá va a quedar quién invitó, cambió o quitó un acceso, y cuándo.</p>
    :<ul>{(all?rows:rows.slice(0,FEW)).map(({entry,text})=>{const changed=entry.action==='access'&&entry.before&&entry.after?AREA_IDS.filter(area=>entry.before![area]!==entry.after![area]):[];return <li key={entry.id}><time dateTime={entry.at}>{when(entry.at,locales[language])}</time><div><b>{text}</b>{changed.length>0&&<small>{changed.map(area=><span key={area}><span>{AREA_LABELS[area].label}</span>: <span>{ACCESS_LABEL[entry.before![area]]}</span> → <span>{ACCESS_LABEL[entry.after![area]]}</span></span>)}</small>}</div></li>;})}</ul>}
    {rows.length>FEW&&!all&&<button type="button" className="p-linkBtn" onClick={onAll}>Ver todo el historial</button>}
  </div>;
}
