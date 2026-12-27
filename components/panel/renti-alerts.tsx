'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Megaphone, Package, Receipt, Sparkles, TrendingUp, Wallet, Warehouse, type LucideIcon } from 'lucide-react';

// "Renti te avisa": arriba del Dashboard, las cosas más importantes para hoy que arma la IA.
// Ocupa una sola línea: un aviso por vez con flechas, y "por qué" despliega la explicación.
type Alert={area:string;tone:'bad'|'good'|'info';title:string;detail:string;action:string;section:string};
type Result={visible:boolean;pending?:boolean;alerts?:Alert[]};

const AREAS:Record<string,[string,LucideIcon]>={publicidad:['Publicidad',Megaphone],productos:['Productos',Package],ventas:['Ventas',TrendingUp],finanzas:['Finanzas',Wallet],costos:['Costos',Receipt],stock:['Stock',Warehouse]};

// Los avisos los escribe la IA en el idioma del panel: al cambiarlo se piden de nuevo en ese idioma.
export default function RentiAlerts({language,onNavigate}:{language:string;onNavigate:(section:string)=>void}) {
  const [loaded,setLoaded]=useState<{language:string;data:Result|null}|null>(null);
  const [index,setIndex]=useState(0);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    let cancelled=false,tries=0,timer=0;
    const load=()=>fetch(`/api/assistant/alerts?lang=${language}`,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<Result>:null).then(data=>{
      if(cancelled)return;
      setLoaded({language,data});setIndex(0);setOpen(false);
      // Si otra pestaña lo está armando, se vuelve a mirar en unos segundos.
      if(data?.pending&&tries++<6) timer=window.setTimeout(load,7000);
    }).catch(()=>{if(!cancelled)setLoaded({language,data:null});});
    // Al abrir, el panel arranca en español y enseguida pasa al idioma guardado: se espera un momento
    // para no armar los avisos también en español.
    timer=window.setTimeout(load,400);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[language]);
  // Mientras llegan en el idioma nuevo no se muestran los del anterior.
  const result:Result|null=loaded&&loaded.language!==language&&loaded.data?.visible?{visible:true,pending:true}:loaded?.data??null;
  if(!result?.visible)return null;
  const alerts=result.alerts||[];
  if(!result.pending&&!alerts.length)return null;
  const alert=alerts[Math.min(index,alerts.length-1)];
  const go=(step:number)=>{setIndex(current=>(current+step+alerts.length)%alerts.length);setOpen(false);};
  const [label,Icon]=alert?AREAS[alert.area]||AREAS.ventas:AREAS.ventas;
  return <section className={`p-renti p-reveal${alert?` p-${alert.tone}`:''}`} aria-label="Renti te avisa">
    <span className="p-rentiTag"><Sparkles aria-hidden="true"/>Renti te avisa</span>
    {result.pending||!alert
      ?<span className="p-rentiLoading"><i/><i/><i/>Mirando tus números de hoy…</span>
      :<>
        <span className="p-rentiArea"><Icon aria-hidden="true"/>{label}</span>
        <b className="p-rentiTitle" translate="no">{alert.title}</b>
        <button type="button" className="p-rentiWhy" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'menos':'por qué'}</button>
        <button type="button" className="p-rentiGo" onClick={()=>onNavigate(alert.section)}><span translate="no">{alert.action}</span><ArrowRight aria-hidden="true"/></button>
        {alerts.length>1&&<span className="p-rentiNav"><button type="button" onClick={()=>go(-1)} aria-label="Aviso anterior"><ChevronLeft aria-hidden="true"/></button>{`${index+1}/${alerts.length}`}<button type="button" onClick={()=>go(1)} aria-label="Aviso siguiente"><ChevronRight aria-hidden="true"/></button></span>}
        {open&&<small className="p-rentiDetail" translate="no">{alert.detail}</small>}
      </>}
  </section>;
}
