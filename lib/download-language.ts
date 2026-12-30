import { loadDictionary, translateText, type UiLanguage } from './ui-translate';

// Archivos que se descargan (Excel, plantillas): el traductor de la pantalla no los ve, así que sus textos fijos se
// traducen al armarlos. Los nombres que puso la tienda (productos, campañas, depósitos) nunca pasan por acá.
export type Say=(text:string)=>string;
const asIs:Say=text=>text;

export const panelLanguage=():UiLanguage=>{ const lang=document.documentElement.lang.slice(0,2);return lang==='en'||lang==='pt'?lang:'es'; };
export async function sayIn(lang:UiLanguage):Promise<Say> {
  if(lang==='es')return asIs;
  const dictionary=await loadDictionary(lang).catch(()=>null);
  return dictionary?text=>translateText(dictionary,text)||text:asIs;
}

const FILE_NAMES:Record<string,[en:string,pt:string]>={
  'rentia-inventario':['rentia-inventory','rentia-estoque'],
  'rentia-importaciones':['rentia-imports','rentia-importacoes'],
  'rentia-depositos':['rentia-warehouses','rentia-depositos'],
  'rentia-meta':['rentia-meta','rentia-meta'],
  'rentia-pedido':['rentia-purchase-order','rentia-pedido-de-compra'],
  'rentia-productos':['rentia-products','rentia-produtos'],
  'rentia-informe':['rentia-report','rentia-relatorio'],
  'rentia-facturas':['rentia-invoices','rentia-faturas'],
  'rentia-ordenes':['rentia-orders','rentia-pedidos'],
  'rentia-estado-de-resultados':['rentia-income-statement','rentia-demonstrativo-de-resultados'],
  'rentia-medios-de-pago':['rentia-payment-methods','rentia-meios-de-pagamento'],
  'rentia-clientes':['rentia-customers','rentia-clientes'],
  'rentia-cuanto-vale-un-cliente':['rentia-customer-value','rentia-quanto-vale-um-cliente'],
  'rentia-por-donde-llegaron':['rentia-where-they-came-from','rentia-por-onde-chegaram'],
  'rentia-cargos-mercado-libre':['rentia-mercado-libre-charges','rentia-tarifas-mercado-livre'],
  'rentia-planilla-de-ventas':['rentia-sales-sheet','rentia-planilha-de-vendas'],
  'rentia-monotributo':['rentia-monotributo','rentia-monotributo'],
  'costos-de-mis-productos':['my-product-costs','custos-dos-meus-produtos'],
};
// "rentia-inventario.csv" o "rentia-productos-30 días.csv": se traduce el comienzo y el resto se deja sin acentos ni espacios.
export function fileNameIn(name:string,lang:UiLanguage,say:Say=asIs) {
  if(lang==='es')return name;
  const base=Object.keys(FILE_NAMES).sort((a,b)=>b.length-a.length).find(key=>name.startsWith(key)),names=base?FILE_NAMES[base]:null;
  const dot=name.lastIndexOf('.'),rest=name.slice(base?.length||0,dot);
  const words=rest.replace(/^-/,'');
  const tail=words?`-${say(words.replace(/-/g,' ')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-|-$/g,'').replace(/-dias$/,lang==='en'?'-days':'-dias')}`:'';
  return `${names?names[lang==='en'?0:1]:''}${names?tail:tail.slice(1)}${name.slice(dot)}`;
}
