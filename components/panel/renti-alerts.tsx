'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Megaphone, Package, Receipt, Sparkles, TrendingUp, Wallet, Warehouse, type LucideIcon } from 'lucide-react';

// "Renti te avisa": arriba del Dashboard, las 3 cosas más importantes para hoy que arma la IA.
type Alert={area:string;tone:'bad'|'good'|'info';title:string;detail:string;action:string;section:string};
type Result={visible:boolean;pending?:boolean;alerts?:Alert[]};

const AREAS:Record<string,[string,LucideIcon]>={publicidad:['Publicidad',Megaphone],productos:['Productos',Package],ventas:['Ventas',TrendingUp],finanzas:['Finanzas',Wallet],costos:['Costos',Receipt],stock:['Stock',Warehouse]};

export default function RentiAlerts({onNavigate}:{onNavigate:(section:string)=>void}) {
  const [result,setResult]=useState<Result|null>(null);
  useEffect(()=>{
    let cancelled=false,tries=0;
    const lang=(document.documentElement.lang||'es').slice(0,2);
    const load=()=>fetch(`/api/assistant/alerts?lang=${lang}`,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<Result>:null).then(data=>{
      if(cancelled)return;
      setResult(data);
      // Si otra pestaña lo está armando, se vuelve a mirar en unos segundos.
      if(data?.pending&&tries++<6) window.setTimeout(load,7000);
    }).catch(()=>{});
    void load();
    return ()=>{cancelled=true;};
  },[]);
  if(!result?.visible)return null;
  const alerts=result.alerts||[];
  if(!result.pending&&!alerts.length)return null;
  return <section className="p-card p-renti p-reveal" aria-label="Renti te avisa">
    <div className="p-rentiHead"><Sparkles className="p-i" aria-hidden="true"/><b>Renti te avisa</b>{!result.pending&&<span className="p-chip">{alerts.length===1?'1 para hoy':`${alerts.length} para hoy`}</span>}</div>
    {result.pending
      ?<div className="p-rentiLoading"><i/><i/><i/><span>Renti está mirando tus números de hoy…</span></div>
      :<div className="p-rentiList">{alerts.map((alert,index)=>{const [label,Icon]=AREAS[alert.area]||AREAS.ventas;return <div key={index} className={`p-rentiItem p-${alert.tone}`}>
        <span className="p-rentiArea"><Icon aria-hidden="true"/>{label}</span>
        <b translate="no">{alert.title}</b>
        <small translate="no">{alert.detail}</small>
        <button type="button" onClick={()=>onNavigate(alert.section)}><span translate="no">{alert.action}</span><ArrowRight aria-hidden="true"/></button>
      </div>;})}</div>}
  </section>;
}
