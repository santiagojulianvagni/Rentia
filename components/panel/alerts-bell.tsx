'use client';

import { Bell, CheckCheck, X } from 'lucide-react';
import type { BusinessAlert } from '../../lib/alerts';
import { isHidden, type AlertMark, type AlertState } from '../../lib/alert-marks';

export const alertTone:Record<BusinessAlert['kind'],string>={danger:'r',warning:'a',info:'b',success:'g'};
export type WatchedAlert={alert:BusinessAlert;state:AlertState};

// Campana de la barra superior. Muestra lo mismo que "cosas para mirar" en el Dashboard. El número cuenta
// solo las nuevas; cada persona puede marcarlas como vistas u ocultarlas, y vuelven si algo empeora.
export default function AlertsBell({items,ready,open,onToggle,onClose,onMark,onOpen,onNavigate}:{onOpen:(alert:BusinessAlert)=>void;items:WatchedAlert[];ready:boolean;open:boolean;onToggle:()=>void;onClose:()=>void;onMark:(alerts:BusinessAlert[],state:AlertMark)=>void;onNavigate:(section:string)=>void}) {
  const visible=items.filter(item=>!isHidden(item.state));
  const unseen=ready?visible.filter(item=>item.state==='new'):[];
  const hidden=items.length-visible.length;
  return <div className="p-ctrl">
    <button type="button" className="p-ctrlBtn p-bellBtn" onClick={onToggle} aria-expanded={open} aria-label={unseen.length?`${unseen.length} ${unseen.length===1?'alerta nueva':'alertas nuevas'}`:'Alertas'}>
      <Bell className="p-i" aria-hidden="true"/>{unseen.length>0&&<span className="p-bellCount">{unseen.length>9?'9+':unseen.length}</span>}
    </button>
    <div className={`p-menu p-wide p-alertsMenu ${open?'p-open':''}`} role="dialog" aria-label="Alertas">
      <div className="p-alertsHead">
        <b>Alertas<small className="p-alertsSpan">Miran siempre tus últimos 30 días</small></b>
        {unseen.length>0&&<button type="button" className="p-alertsAll" onClick={()=>onMark(unseen.map(item=>item.alert),'seen')}><CheckCheck className="p-i" aria-hidden="true"/>Marcar todas como vistas</button>}
        <button type="button" className="p-alertsClose" onClick={onClose} aria-label="Cerrar alertas"><X className="p-i" aria-hidden="true"/></button>
      </div>
      {visible.length?visible.slice(0,8).map(({alert,state})=><div key={alert.id} className={`p-alertItem ${ready&&state==='new'?'p-new':''}`}>
        <button type="button" className="p-alertOpen" onClick={()=>{onMark([alert],'seen');onOpen(alert);}}>
          <span className={`p-aic p-tone-${alertTone[alert.kind]}`}>{alert.icon}</span><span><b>{alert.title}</b><small>{alert.detail}</small></span>
        </button>
        <button type="button" className="p-alertHide" onClick={()=>onMark([alert],'dismissed')} aria-label={`Ocultar: ${alert.title}`} title="Ocultar"><X className="p-i" aria-hidden="true"/></button>
      </div>):<p className="p-sub" style={{padding:'8px 10px',margin:0}}>{hidden?'No te queda ninguna alerta para mirar. Si algo empeora, te volvemos a avisar.':'No hay alertas con los datos actuales.'}</p>}
      <hr/><button type="button" onClick={()=>onNavigate('acciones')}><span>Ver todas y configurar alertas</span></button>
    </div>
  </div>;
}
