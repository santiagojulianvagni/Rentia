// Textos y formatos que comparten las secciones de la administración.
export const money=(value:number,currency:string)=>currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value)}`:`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(value)}`;
export const date=(iso:string|null)=>iso?new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric'}).format(new Date(iso)):'—';
export function monthName(month:string,style:'long'|'short'='long') {
  const text=new Intl.DateTimeFormat('es-AR',{month:style,...(style==='short'?{year:'numeric'}:{}),timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
  return style==='short'?text.charAt(0).toUpperCase()+text.slice(1):text;
}
export function since(iso:string|null) {
  if (!iso) return 'todavía no';
  const minutes=Math.floor((Date.now()-new Date(iso).getTime())/60000);
  if (minutes<2) return 'recién';
  if (minutes<60) return `hace ${minutes} min`;
  const hours=Math.round(minutes/60);
  if (hours<36) return `hace ${hours} ${hours===1?'hora':'horas'}`;
  return `hace ${Math.round(hours/24)} días`;
}

export type Payment={id:string;amount:number;currency:string;status:string;paid_at:string;refunded:number};
// En qué quedó un cobro.
export function paymentState(item:Payment):{label:string;tone:'green'|'amber'|'red'|'gray'} {
  if (item.status==='refunded'||(item.refunded>0&&item.refunded>=item.amount)) return {label:'Devuelto',tone:'gray'};
  if (item.refunded>0) return {label:`Devuelto en parte (${money(item.refunded,item.currency)})`,tone:'gray'};
  if (item.status==='approved') return {label:'Cobrado',tone:'green'};
  if (['rejected','cancelled','canceled'].includes(item.status)) return {label:'Rechazado',tone:'red'};
  if (item.status==='charged_back') return {label:'Desconocido por el cliente',tone:'red'};
  return {label:'Pendiente',tone:'amber'};
}
