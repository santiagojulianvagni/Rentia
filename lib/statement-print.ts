import { lineShare, type StatementLine } from './income-statement';

// Hoja del Estado de resultados para imprimir o guardar en PDF. Es una ventana aparte, así que el traductor de la
// pantalla no la ve: los textos van acá en los tres idiomas y los renglones se traducen con `translate`.
export type PrintLanguage='es'|'en'|'pt';
const TEXT={
  es:{locale:'es-AR',title:'Estado de resultados',until:'hasta el',concept:'Concepto',share:'% de facturación',noTax:'Sin cargar',footer:'Generado con Rentia (rentiaapp.com). Montos calculados con las ventas, costos y gastos cargados en Rentia.'},
  en:{locale:'en-US',title:'Income statement',until:'through',concept:'Item',share:'% of revenue',noTax:'Not entered',footer:'Generated with Rentia (rentiaapp.com). Amounts calculated from the sales, costs and expenses entered in Rentia.'},
  pt:{locale:'pt-BR',title:'Demonstrativo de resultados',until:'até',concept:'Item',share:'% do faturamento',noTax:'Não cadastrado',footer:'Gerado com a Rentia (rentiaapp.com). Valores calculados com as vendas, custos e despesas cadastrados na Rentia.'},
} as const;

export const printLanguage=(value:string):PrintLanguage=>value==='en'||value==='pt'?value:'es';
export const escapeHtml=(text:string)=>text.replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[char]!);
export function monthName(month:string,language:PrintLanguage='es') {
  const text=new Intl.DateTimeFormat(TEXT[language].locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
  return text.charAt(0).toUpperCase()+text.slice(1);
}
export function percent(value:number|null,language:PrintLanguage='es') {
  if(value===null)return '—';
  const digits=Math.abs(value*100).toFixed(1),sign=value<-0.0005?'−':'';
  return language==='en'?`${sign}${digits}%`:`${sign}${digits.replace('.',',')} %`;
}

export type StatementPrint={language:PrintLanguage;storeName:string;month:string;previous:string;until:string|null;lines:StatementLine[];previousLines:Map<string,number>;revenue:number;taxPending:boolean;money:(value:number)=>string;translate:(text:string)=>string};
export function statementHtml({language,storeName,month,previous,until,lines,previousLines,revenue,taxPending,money,translate}:StatementPrint) {
  const text=TEXT[language],title=`${text.title} · ${monthName(month,language)}`;
  // Los impuestos sin confirmar dicen «Sin cargar» en vez de $ 0.
  const amount=(key:string,value:number)=>escapeHtml(taxPending&&key==='taxes'?text.noTax:money(value));
  const row=(line:StatementLine)=>`<tr class="${line.kind}"><td>${escapeHtml(translate(line.label))}</td><td>${taxPending&&line.key==='taxes'?'—':percent(lineShare(line,revenue),language)}</td><td>${amount(line.key,line.amount)}</td><td>${previousLines.has(line.key)?amount(line.key,previousLines.get(line.key)!):'—'}</td></tr>`;
  const day=until?new Intl.DateTimeFormat(text.locale,{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${until}T12:00:00Z`)):'';
  const head=(value:string)=>`<th>${escapeHtml(value.toUpperCase())}</th>`;
  return `<!doctype html><html lang="${text.locale}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
      body{font-family:system-ui,Segoe UI,sans-serif;color:#0b1826;margin:40px}h1{font-size:22px;margin:0 0 4px}p{color:#4a5d6e;margin:0 0 24px;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:right;font-size:11px;letter-spacing:.08em;color:#4a5d6e;border-bottom:2px solid #0b1826;padding:8px}th:first-child,td:first-child{text-align:left}
      td{text-align:right;padding:8px;border-bottom:1px solid #e3e9ee}tr.subtotal td,tr.income td{font-weight:700}tr.total td{font-weight:800;border-top:2px solid #0b1826;font-size:15px}
      footer{margin-top:28px;color:#6b8398;font-size:11px}@media print{body{margin:16mm}}</style></head><body>
      <h1>${escapeHtml(title)}</h1><p>${escapeHtml(storeName)}${day?` · ${text.until} ${escapeHtml(day)}`:''}</p>
      <table><thead><tr>${[text.concept,text.share,monthName(month,language),monthName(previous,language)].map(head).join('')}</tr></thead><tbody>${lines.map(row).join('')}</tbody></table>
      <footer>${text.footer}</footer>
      <script>window.onload=()=>{window.print();}</script></body></html>`;
}
