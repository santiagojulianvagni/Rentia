// Lo que comparten la pantalla de facturación y el servidor: qué se ve en cada pestaña, los avisos y el fin de mes.
export type InvoiceTab='approve'|'issued'|'review'|'all';
export const INVOICE_TABS:InvoiceTab[]=['approve','review','issued','all'];
export const INVOICE_TAB_LABELS:Record<InvoiceTab,string>={approve:'Para aprobar',review:'Para revisar',issued:'Emitidas',all:'Todas'};
export const INVOICE_PAGE=50;

// Por qué está frenada la facturación, para la pantalla, la campanita y el mail.
export type InvoicingProblem='delegation_missing'|'point_of_sale_missing'|'point_of_sale_shared'|'taxpayer_problem';
export const PROBLEM_TEXT:Record<InvoicingProblem,{title:string;detail:string}>={
  delegation_missing:{title:'ARCA ya no muestra el permiso para Rentia',detail:'Puede ser que lo hayas dado de baja. Volvé a darlo en ARCA para seguir facturando.'},
  point_of_sale_missing:{title:'Tu punto de venta no está activo en ARCA',detail:'Revisalo en ARCA o elegí otro que esté activo.'},
  point_of_sale_shared:{title:'Otro sistema está usando tu punto de venta',detail:'Para no mezclar la numeración, creá en ARCA uno solo para Rentia.'},
  taxpayer_problem:{title:'ARCA muestra un problema con tu CUIT',detail:'Revisá tu inscripción en ARCA o hablalo con tu contador.'},
};
export const invoicingProblem=(status:string):InvoicingProblem|null=>status in PROBLEM_TEXT?status as InvoicingProblem:null;

// Fin de mes: lo que se vendió este mes y se emite el mes que viene sale con fecha del mes que viene. Se avisa desde
// 5 días antes. today es el día en Argentina (AAAA-MM-DD).
export const MONTH_END_DAYS=5;
export type MonthEnd={month:string;daysLeft:number;count:number;totalCents:number};
export function daysToMonthEnd(today:string) {
  const [year,month,day]=today.split('-').map(Number);
  return new Date(Date.UTC(year,month,0)).getUTCDate()-day;
}
export const nearMonthEnd=(today:string)=>daysToMonthEnd(today)<MONTH_END_DAYS;
const NAMES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const monthName=(month:string)=>NAMES[Number(month.slice(5,7))-1];
export const monthLabel=(month:string)=>`${monthName(month)} de ${month.slice(0,4)}`;
export const nextMonth=(month:string)=>{const [year,number]=month.split('-').map(Number);return new Date(Date.UTC(year,number,1)).toISOString().slice(0,7);};
export const lastDayText=(daysLeft:number,month:string)=>daysLeft<=0?`Hoy es el último día de ${month}.`:daysLeft===1?`Queda 1 día de ${month}.`:`Quedan ${daysLeft} días de ${month}.`;

// Lo que mira la campanita.
export type InvoicingNotice={problem:{title:string;detail:string}|null;review:number;credits:number;monthEnd:MonthEnd|null};
