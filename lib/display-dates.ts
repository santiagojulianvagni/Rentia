export type DisplayDateRange={start:string;end:string};

// Los períodos rápidos son días calendario de Argentina: hoy y los `days - 1` anteriores
// ("Últimos 7 días" = hoy y los 6 días previos). La misma cuenta que analyticsWindow.
export function rollingDisplayRange(days:number,now=new Date()):DisplayDateRange {
  const end=new Date(now.getTime()-3*60*60*1000).toISOString().slice(0,10);
  const start=new Date(Date.parse(`${end}T00:00:00Z`)-(Math.max(1,days)-1)*24*60*60*1000).toISOString().slice(0,10);
  return {start,end};
}

export function formatDisplayDate(value:string,locale='es-AR') {
  return new Intl.DateTimeFormat(locale,{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
}

export function formatDisplayRange(range:DisplayDateRange,locale='es-AR') {
  return `${formatDisplayDate(range.start,locale)} – ${formatDisplayDate(range.end,locale)}`;
}
