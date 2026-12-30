'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import ChangeForm, { Field, SincePicker, sinceDay, todayInArgentina, type Money, type Since } from './cost-change';
import { announceTaxChange, pctShort } from './tax-notice';
import { costInputEdit, parsePercent } from '../../lib/amount-input';
import { guidedTaxPlan, QUICK_TAX_MAX, taxProvince, type SavedTaxSetup, type TaxStatus } from '../../lib/tax-setup';

const TaxSetup=dynamic(()=>import('./tax-setup'));
export type TaxState={percent:number;status:TaxStatus;setup:SavedTaxSetup|null;fixedNow:{cuota:number;iibbMonthly:number}};

function PercentForm({current,money,onSaved,onCancel}:{current:number;money:Money;onSaved:()=>Promise<unknown>;onCancel:()=>void}) {
  const [text,setText]=useState(current?costInputEdit(current):''),[since,setSince]=useState<Since>(current?'hoy':'siempre'),[date,setDate]=useState(todayInArgentina);
  const percent=parsePercent(text),body=text.trim()&&percent>=0&&percent<=QUICK_TAX_MAX?{kind:'tax',percent,from:sinceDay(since,date)}:null;
  return <ChangeForm body={body} money={money} onCancel={onCancel} onSaved={async()=>{announceTaxChange(percent);await onSaved();}}>
    <div className="p-ec-fields"><Field label="Pagás de cada venta" value={text} onChange={setText} suffix="%" placeholder="Ej.: 3,5"/></div>
    <small className="p-sub">Podés escribirlo con coma. Si no pagás impuestos por cada venta, poné 0.</small>
    <SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>
  </ChangeForm>;
}

export default function CostTaxes({taxes,money,canManage,mode,onMode,onSaved}:{taxes:TaxState;money:Money;canManage:boolean;mode:'guia'|'porcentaje'|null;onMode:(mode:'guia'|'porcentaje'|null)=>void;onSaved:()=>Promise<unknown>}) {
  // Si después se escribió otro %, el resumen no lo atribuye a la carga guiada.
  const setup=taxes.setup,guided=setup&&Math.abs(guidedTaxPlan(setup).perSalePercent-taxes.percent)<.01?setup:null;
  const title=taxes.percent>0?`${pctShort(taxes.percent)} de cada venta`:taxes.status==='zero'?'No pagás impuestos por cada venta':'Todavía no nos dijiste cuánto pagás';
  const detail=guided?`${guided.regime==='mono'?'Monotributo':'Responsable Inscripto'}, ${taxProvince(guided.province).name}`:taxes.percent>0?'Es el porcentaje que escribiste.':taxes.status==='pending'?'Mientras tanto, tu ganancia no descuenta impuestos.':'';
  return <div className="p-card p-ec-list">
    <div className="p-ec-tax"><div><b>{title}</b>{detail&&<small>{detail}</small>}{taxes.fixedNow.cuota>0&&<small>{`La cuota del monotributo (${money(taxes.fixedNow.cuota)}) está en tus gastos del mes.`}</small>}</div>
      {canManage&&<div className="p-actions"><button type="button" className={`p-btn p-small${taxes.status==='pending'?' p-primary':''}`} aria-expanded={mode==='guia'} onClick={()=>onMode(mode==='guia'?null:'guia')}>{taxes.status==='pending'?'Ayudame a calcularlo':'Calcularlo de nuevo'}</button><button type="button" className="p-btn p-small" aria-expanded={mode==='porcentaje'} onClick={()=>onMode(mode==='porcentaje'?null:'porcentaje')}>Ya sé mi porcentaje</button></div>}</div>
    {mode==='porcentaje'&&<div className="p-ec-edit"><PercentForm current={taxes.percent} money={money} onSaved={async()=>{await onSaved();onMode(null);}} onCancel={()=>onMode(null)}/></div>}
    {mode==='guia'&&<div className="p-ec-guide"><TaxSetup money={money}/></div>}
  </div>;
}
