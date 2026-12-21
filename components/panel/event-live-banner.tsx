'use client';

// Entrada del Dashboard al modo evento en vivo: aparece solo mientras hay un evento en curso o cuando uno
// empieza dentro de los próximos 7 días. Sin eventos cerca, no muestra nada.
import { useEffect, useState } from 'react';
import '../../app/panel/area-evento-en-vivo.css';
import { eventForBanner, type LiveEvent } from '../../lib/sales-event-live';

export default function EventLiveBanner({onOpen}:{onOpen:()=>void}) {
  const [events,setEvents]=useState<LiveEvent[]|null>(null);
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    let cancelled=false;
    fetch('/api/events',{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{events?:LiveEvent[]}|null)=>{if(!cancelled)setEvents(data?.events||[]);}).catch(()=>{if(!cancelled)setEvents([]);});
    const timer=window.setInterval(()=>setNow(Date.now()),60_000);
    return ()=>{cancelled=true;window.clearInterval(timer);};
  },[]);
  const found=events?eventForBanner(events,now):null;
  if(!found)return null;
  const {event,clock}=found;
  if(clock.status==='live')return <div className="p-ev-banner" role="status">
    <span className="p-ev-dot"><i/>EN VIVO</span>
    <div><b>{event.name} · <span>día {clock.dayIndex} de {clock.days}</span></b><p>Mirá las ventas por hora, cuánto te falta para la meta, el stock que se agota y el ritmo de la publicidad.</p></div>
    <button type="button" className="p-btn p-primary p-small" onClick={onOpen}>Ver el evento en vivo</button>
  </div>;
  const when=clock.startsInDays===0?'empieza hoy':clock.startsInDays===1?'empieza mañana':`empieza en ${clock.startsInDays} días`;
  return <div className="p-ev-banner p-ev-bannerSoon" role="status">
    <span className="p-ev-dot p-ev-soon"><i/>PRÓXIMO</span>
    <div><b>{event.name} {when}</b><p>{event.goal?'Cuando arranque, vas a verlo en vivo desde Eventos.':'Cargá una meta de ventas y un presupuesto de publicidad para seguirlo en vivo.'}</p></div>
    <button type="button" className="p-btn p-small" onClick={onOpen}>Preparar el evento</button>
  </div>;
}
