'use client';

import { openAdTab, type AdTab } from '../../lib/ad-tabs';

// Navegación de Publicidad (lib/ad-tabs.ts): las plataformas arriba y, adentro de Meta, sus partes.
export default function AdNav({tabs,active,onChange}:{tabs:AdTab[];active:string;onChange:(key:string)=>void}) {
  const {group,key}=openAdTab(tabs,active);
  return <nav className="p-adNav" aria-label="Publicidad">
    <div className="p-tabs" role="tablist" aria-label="Plataforma publicitaria" style={{display:'inline-flex'}}>{tabs.map(tab=><button key={tab.key} type="button" role="tab" aria-selected={tab===group} className={tab===group?'p-on':''} onClick={()=>onChange(tab.key)}>{tab.label}</button>)}</div>
    {group.tabs&&<div className="p-subTabs" role="tablist" aria-label={group.label}>{group.tabs.map(tab=><button key={tab.key} type="button" role="tab" aria-selected={tab.key===key} onClick={()=>onChange(tab.key)}>{tab.label}</button>)}</div>}
  </nav>;
}
