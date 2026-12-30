'use client';

import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import CostChannels, { type PagoNube } from './cost-channels';
import CostTaxes, { type TaxState } from './cost-taxes';
import { MonthlyExpenses, PerSaleCosts } from './cost-expenses';
import { sendCosts, todayInArgentina, type Money } from './cost-change';
import { count } from './product-parts';
import RetryNotice from './retry-notice';
import { pctShort, useTaxChange } from './tax-notice';
import type { ChannelCostEntry } from '../../lib/channel-costs';
import type { ChannelOverview, CostCount } from '../../lib/cost-overview';
import { activeOn, type StoredRule } from '../../lib/cost-rules';
import '../../app/panel/area-envios.css';

// «Envíos, impuestos y gastos»: de dónde sale cada costo, canal por canal, y solo lo que hace falta cargar.
type Data={configured:boolean;channels:ChannelOverview[];rules:StoredRule[];own:Record<string,ChannelCostEntry>;averageShipping:Record<string,number>;pagoNube:PagoNube};
const sum=(channels:ChannelOverview[],key:'shipping'|'commissions')=>channels.reduce<CostCount>((all,{[key]:row})=>({real:all.real+row.real,estimated:all.estimated+row.estimated,missing:all.missing+row.missing,total:all.total+row.total}),{real:0,estimated:0,missing:0,total:0});

type Row={id:string;name:string;tone:'g'|'n'|'a';state:string;detail:ReactNode;value:string|null;bar?:CostCount};
function countRow(id:string,name:string,cost:CostCount,orders:number,money:Money):Row {
  const {real,estimated,missing}=cost,parts=[real?`${count(real)} con el dato real`:'',estimated?`${count(estimated)} con un estimado`:'',missing?`${count(missing)} sin el dato`:''].filter(Boolean);
  return {id,name,tone:!orders?'n':missing?'a':estimated?'n':'g',state:!orders?'Sin ventas':missing?'Falta algo':estimated?real?'Casi todo llega solo':'Estimado':'Llega solo',detail:orders?<><span>{orders===1?'De 1 venta':`De ${count(orders)} ventas`}</span>: {parts.map((part,index)=><Fragment key={part}>{index>0&&', '}<span>{part}</span></Fragment>)}.</>:'No hay ventas en este período.',value:orders&&missing<orders?`${money(cost.total/orders)} por venta`:null,bar:orders?cost:undefined};
}

export default function StoreCosts({query,period,money,canManage,connected,usdRate,onChanged}:{query:string;period:string;money:Money;canManage:boolean;connected:string[];usdRate:number|null;onChanged:()=>Promise<unknown>}) {
  const [data,setData]=useState<Data|null>(null),[taxes,setTaxes]=useState<TaxState|null>(null),[error,setError]=useState(false),[taxMode,setTaxMode]=useState<'guia'|'porcentaje'|null>(null),[notice,setNotice]=useState('');
  const load=useCallback(async()=>{
    try {
      const [costs,tax]=await Promise.all([fetch(`/api/settings/costs?${query}`,{cache:'no-store'}),fetch('/api/settings/taxes',{cache:'no-store'})]);
      if(!costs.ok||!tax.ok)throw new Error();
      setData(await costs.json() as Data);setTaxes((await tax.json() as {taxes:TaxState}).taxes);setError(false);
    }catch{setError(true);}
  },[query]);
  useEffect(()=>{queueMicrotask(()=>void load());},[load]);
  useTaxChange(()=>{void load();});
  const saved=async()=>{await load();setNotice('Guardado. Ya recalculamos tu ganancia.');void onChanged();};
  const goTo=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  const head=<div className="p-head"><div><div className="p-eyebrow">TUS COSTOS</div><h1>Envíos, impuestos <em>y gastos</em></h1><p>Lo que se resta de tus ventas, además del costo de los productos, para llegar a tu ganancia real.</p></div></div>;
  if(!data||!taxes)return <section className="p-ec">{head}{error?<RetryNotice title="No pudimos cargar tus costos" text="Probá de nuevo en unos segundos." onRetry={()=>void load()}/>:<div className="p-card p-empty">Cargando tus costos…</div>}</section>;
  const {channels,rules}=data,orders=channels.reduce((total,channel)=>total+channel.orders,0),extras=channels.reduce((total,channel)=>total+channel.extras,0),today=todayInArgentina();
  const additional=rules.filter(rule=>rule.category==='additional'),monthly=additional.filter(rule=>rule.calculation==='fixed_monthly'),perSale=additional.filter(rule=>rule.calculation!=='fixed_monthly'),fixed=monthly.filter(rule=>activeOn(rule,today)).reduce((total,rule)=>total+rule.amount,0);
  const rows:Row[]=[
    countRow('ec-canales','Envíos',sum(channels,'shipping'),orders,money),
    countRow('ec-canales','Comisiones',sum(channels,'commissions'),orders,money),
    {id:'impuestos',name:'Impuestos',tone:taxes.status==='pending'?'a':'g',state:taxes.status==='pending'?'Falta cargar':'Cargado',detail:taxes.status==='pending'?'Tu ganancia todavía no los descuenta.':taxes.percent>0?'Se restan de cada venta.':'No pagás por cada venta.',value:taxes.percent>0?`${pctShort(taxes.percent)} de cada venta`:null},
    {id:'ec-venta',name:'Costos por venta',tone:perSale.length?'g':'n',state:perSale.length?'Cargado':'Opcional',detail:perSale.length?perSale.length===1?'1 costo cargado.':`${perSale.length} costos cargados.`:'Caja, bolsa, etiqueta o regalo.',value:perSale.length&&orders?`${money(extras/orders)} por venta`:null},
    {id:'ec-mes',name:'Gastos del mes',tone:fixed?'g':'n',state:fixed?'Cargado':'Opcional',detail:fixed?'Se restan una sola vez de tu ganancia.':'Alquiler, sueldos, contador.',value:fixed?`${money(fixed)} por mes`:null},
  ];
  const providers=[...new Set([...connected.filter(provider=>['tiendanube','shopify','mercadolibre'].includes(provider)),...channels.map(channel=>channel.provider)])];
  const shared={money,canManage,onSaved:saved};
  return <section className="p-ec">{head}
    <div className="p-card p-ec-sum">
      <div className="p-cardHead"><div><h3>De dónde sale cada costo</h3><span className="p-sub">{period}</span></div></div>
      <ul>{rows.map(row=><li key={row.name}><button type="button" onClick={()=>goTo(row.id)}><span><b>{row.name}</b><small>{row.detail}</small></span><span className={`p-chip p-${row.tone}`}>{row.state}</span><span className={`p-ec-sumValue p-mono${row.value?'':' is-empty'}`}>{row.value||'—'}</span>
        {row.bar&&<span className="p-ec-bar" aria-hidden="true">{(['real','estimated','missing'] as const).map(key=>row.bar![key]>0&&<i key={key} className={`is-${key}`} style={{flexGrow:row.bar![key]}}/>)}</span>}</button></li>)}</ul>
      {!data.configured&&canManage&&<div className="p-ec-confirm"><span>Miralo y, si está todo bien, avisanos: dejamos de marcar tus ventas como incompletas.</span><button type="button" className="p-btn p-primary p-small" onClick={()=>void sendCosts({kind:'confirm'}).then(result=>result.error?setNotice(result.error):saved())}>Está todo bien</button></div>}
      <p className="p-ec-saved" role="status">{notice}</p>
    </div>
    <div className="p-ec-block" id="ec-canales"><h2>Envío y comisión de cada venta</h2><p>Cuando el canal informa lo que te cobró, usamos ese dato. Solo te pedimos lo que no llega.</p><CostChannels channels={channels} connected={connected} own={data.own} averages={data.averageShipping} rules={rules} nube={data.pagoNube} {...shared}/></div>
    <div className="p-ec-block" id="impuestos" data-focus="impuestos"><h2>Impuestos</h2><p>Lo que pagás por vender, en todos tus canales.</p><CostTaxes taxes={taxes} mode={taxMode} onMode={setTaxMode} {...shared}/></div>
    <div className="p-ec-block" id="ec-venta"><h2>Costos por venta</h2><p>Lo que gastás en cada pedido, además del producto, el envío y la comisión.</p><PerSaleCosts rules={perSale} channels={providers} {...shared}/></div>
    <div className="p-ec-block" id="ec-mes"><h2>Gastos del mes</h2><p>Lo que pagás todos los meses, vendas o no.</p><MonthlyExpenses rules={monthly} usdRate={usdRate} onTaxes={()=>{setTaxMode('guia');goTo('impuestos');}} {...shared}/></div>
  </section>;
}
