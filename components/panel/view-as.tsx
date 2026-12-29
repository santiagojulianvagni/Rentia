'use client';

import { useState } from 'react';
import { Eye, LogOut } from 'lucide-react';
import type { Permissions } from '../../lib/team-permissions';
import '../../app/panel/area-equipo.css';

// «Ver como»: se recarga el panel con los permisos de esa persona. Los aplica el servidor, así que se ve exactamente lo
// mismo; mientras tanto no se puede cambiar nada.
export async function startViewAs(permissions:Permissions,name:string) {
  const response=await fetch('/api/account/view-as',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({permissions,name}),signal:AbortSignal.timeout(20000)}).catch(()=>null);
  if(!response?.ok)return false;
  window.location.href='/panel?section=resumen';
  return true;
}

export function ViewAsBar({name}:{name:string}) {
  const [state,setState]=useState<'idle'|'busy'|'error'>('idle');
  async function leave() {
    setState('busy');
    const response=await fetch('/api/account/view-as',{method:'DELETE',signal:AbortSignal.timeout(20000)}).catch(()=>null);
    if(response?.ok)window.location.href='/panel?section=equipo';else setState('error');
  }
  return <div className="p-eq-viewBar" role="status"><Eye className="p-i" aria-hidden="true"/><span><b>{`Estás viendo Rentia como ${name}`}</b> <span className={state==='error'?'':'p-eq-long'}>{state==='error'?'No pudimos salir. Probá de nuevo.':'Podés recorrer todo. Mientras tanto no se guarda ningún cambio.'}</span></span><button type="button" className="p-btn p-small p-primary" disabled={state==='busy'} onClick={()=>void leave()}><LogOut className="p-i" aria-hidden="true"/>{state==='busy'?'Saliendo…':'Volver a mi vista'}</button></div>;
}
