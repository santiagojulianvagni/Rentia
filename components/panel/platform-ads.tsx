'use client';

import CardTable from './card-table';
import type { CampaignProfitRow } from '../../lib/campaign-profit';
import { dateTimeLabel } from '../../lib/local-date';
import type { GlossaryTerm } from '../../lib/glossary';
import { TermHelp, useSeesProfit } from '../../app/panel/shared';

// TikTok Ads y Google Ads: lo que informa la plataforma en el período y lo que deja cada campaña con el
// margen de la tienda (las mismas cuentas que «Ganancia por campaña»). Solo lectura.
export type PlatformAdsData={account:string|null;currency:string;updatedAt:string|null;error:string|null;
  summary:{spend:number;value:number;purchases:number;impressions:number;clicks:number};
  campaigns:Array<{id:string;name:string;status:string|null;spend:number;value:number;purchases:number}>};
const INFO={tiktok:{name:'TikTok Ads',short:'TikTok',logo:'/brands/tiktok.png'},google_ads:{name:'Google Ads',short:'Google',logo:'/brands/google-ads.png'}};
const VERDICT:Record<CampaignProfitRow['verdict'],[string,string]>={gana:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r'],'sin-margen':['Falta margen','p-n']};
const ratio=(value:number,spend:number)=>spend>0?`${(value/spend).toFixed(2).replace('.',',')}x`:'—';
const count=(value:number)=>value.toLocaleString('es-AR',{maximumFractionDigits:1});

export default function PlatformAds({platform,data,rows,money,period,syncing,canManage,onSync}:{platform:'tiktok'|'google_ads';data:PlatformAdsData;rows:CampaignProfitRow[];money:(value:number,currency?:string)=>string;period:string;syncing:boolean;canManage:boolean;onSync:()=>void}) {
  const seesProfit=useSeesProfit(),info=INFO[platform],{summary,currency}=data;
  const profits=new Map(rows.filter(row=>row.channel===platform).map(row=>[row.key.slice(platform.length+1),row]));
  const campaigns=data.campaigns.filter(row=>row.spend>0||row.value>0).sort((a,b)=>b.spend-a.spend);
  const known=campaigns.map(row=>profits.get(row.id)?.profit??null).filter((value):value is number=>value!==null);
  const profit=known.length?known.reduce((sum,value)=>sum+value,0):null;
  const kpis:Array<[string,string,string,GlossaryTerm,string?]>=[
    ['Inversión',money(summary.spend,currency),`${count(summary.clicks)} clics`,'Inversión'],
    ['Ventas que se anota',money(summary.value,currency),`${count(summary.purchases)} compras según ${info.short}`,'Ventas atribuidas'],
    ['ROAS',ratio(summary.value,summary.spend),'Ventas que se anota dividido la inversión','ROAS'],
    ...(seesProfit?[['Ganancia estimada',profit===null?'—':money(profit),'Con tu margen, después de pagar los anuncios','Ganancia por campaña',profit===null?'':profit<0?'p-tone-r':'p-hero'] as [string,string,string,GlossaryTerm,string]]:[]),
  ];
  return <>
    <div className="p-head"><div><div className="p-eyebrow"><img className="p-mini" src={info.logo} alt=""/> <span>{info.name}</span> · {period}</div><h1>{`Campañas de ${info.short}`}</h1><p>{data.account?<><span translate="no">{data.account}</span>{data.updatedAt?<> · <span>{`actualizado ${dateTimeLabel(data.updatedAt)}`}</span></>:null}</>:seesProfit?'Cuánto gastaste, cuánto vendió y qué te dejó cada campaña.':'Cuánto gastaste y cuánto vendió cada campaña.'}</p></div>
      {canManage&&<div className="p-actions"><button type="button" className="p-btn" disabled={syncing} onClick={onSync}>{syncing?'Actualizando…':'Actualizar'}</button></div>}</div>
    {data.error&&<div className="p-note p-warn">{data.error}</div>}
    <div className={`p-grid ${seesProfit?'p-g4':'p-g3'}`} style={{marginBottom:16}}>{kpis.map(([label,value,help,term,tone])=><div key={label} className={`p-card p-kpi p-reveal ${tone||''}`}><small><span className="p-kpiLabel">{label}</span><TermHelp term={term}/></small><b className="p-mono" style={{fontSize:'clamp(16px,4.6vw,20px)',whiteSpace:'nowrap'}}>{value}</b><span className="p-sub">{help}</span></div>)}</div>
    {!campaigns.length?<div className="p-empty">No hay campañas con inversión en este período.</div>
    :<CardTable className="p-reveal"><table>
      <thead><tr><th>Campaña</th><th className="p-r">Inversión</th><th className="p-r">Compras</th><th className="p-r">Ventas que se anota</th><th className="p-r">ROAS</th>{seesProfit&&<><th className="p-r">Ganancia estimada</th><th>Estado</th></>}</tr></thead>
      <tbody>{campaigns.map(row=>{const account=profits.get(row.id),[label,tone]=VERDICT[account?.verdict||'sin-margen'];return <tr key={row.id}>
        <td><b translate="no">{row.name}</b>{row.status&&row.status!=='ENABLED'&&<small className="p-sub" style={{display:'block'}}>{row.status==='REMOVED'?'Eliminada':'Pausada'}</small>}</td>
        <td className="p-r p-mono">{money(row.spend,currency)}</td><td className="p-r p-mono">{count(row.purchases)}</td><td className="p-r p-mono">{money(row.value,currency)}</td><td className="p-r p-mono">{ratio(row.value,row.spend)}</td>
        {seesProfit&&<><td className={`p-r p-mono ${!account||account.profit===null?'':account.profit<0?'p-neg':'p-pos'}`}>{!account||account.profit===null?'—':money(account.profit)}</td>
        <td><span className={`p-chip ${tone}`}>{label}</span></td></>}
      </tr>;})}</tbody>
    </table></CardTable>}
    <div className="p-note p-reveal" style={{marginTop:16}}>{`Los anuncios de ${info.short} todavía no se ven uno por uno: por ahora Rentia los suma por campaña.`}</div>
  </>;
}
