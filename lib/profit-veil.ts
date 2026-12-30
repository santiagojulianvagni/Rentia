// Quien no tiene permiso de Finanzas no recibe la ganancia, los márgenes ni los costos: el servidor los saca de cada
// respuesta (server/http/route.ts), así no llegan al navegador aunque la pantalla no los muestre. Solo se tapan los
// números: los textos, los sí/no y las fechas quedan.

// Lo que revela la ganancia, en cualquier lugar de una respuesta. Lo que cuelga de estos nombres también se tapa.
const SECRET=/profit|margin|cost|worth|commission|fee|tax(es)?$|_tax|loss|withheld|net_?revenue|break_?even|additional|fixed/i;
// Números sueltos con un nombre común: se tapan solo si son un número (como lista, "shipping" es cómo reciben las compras).
const SECRET_NUMBER=/^(shipping|before|beforeEach)$/i;
// La publicidad habla de costos que no son de la tienda (costo por venta, por clic): ahí solo se tapa el margen.
const ADS_SECRET=/profit|margin|worth|break_?even|maxPerSale|product_?cost|unit_?cost/i;

type Rule={path:string;secret?:RegExp;number?:RegExp;keep?:RegExp};
const RULES:Rule[]=[
  {path:'/api/ads',secret:ADS_SECRET,number:/^$/},
  // El tope que se dedujo de la ganancia y los consejos con plata.
  {path:'/api/insights/arrivals',number:/^(shipping|before|result|perPeso|best|amount)$/i},
  {path:'/api/orders',number:/^(shipping|before|ads|value)$/i},
  // El historial guarda cuánta plata hay en stock.
  {path:'/api/inventory',number:/value$/i},
  {path:'/api/products/orders',number:/^(total|amount)$/i},
  // De una importación solo queda qué viene, cuántas unidades y cuándo.
  {path:'/api/imports',keep:/(^|_)id$|Id$|units|lost|days/i},
  {path:'/api/settings',secret:/shipping|percent|cost|commission|fee|tax|payout|learned/i},
];
const ruleFor=(pathname:string)=>RULES.filter(rule=>pathname===rule.path||pathname.startsWith(`${rule.path}/`)).sort((a,b)=>b.path.length-a.path.length)[0]??{path:''};
const numeric=(value:unknown)=>typeof value==='number'||typeof value==='string'&&/^-?\d+(\.\d+)?$/.test(value);

function cover(value:unknown,rule:Rule,secret:boolean,key:string):unknown {
  if(numeric(value))return secret||(rule.number??SECRET_NUMBER).test(key)?null:value;
  if(Array.isArray(value))return value.map(item=>cover(item,rule,secret,key));
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,cover(item,rule,rule.keep?!rule.keep.test(name):secret||(rule.secret??SECRET).test(name),name)]));
}
// Una copia de la respuesta sin la ganancia ni los costos. hideAds: tampoco lo que se gasta en publicidad (para quien no
// tiene ese permiso).
export function veilProfit<T>(pathname:string,payload:T,hideAds=false):T {
  const rule=ruleFor(pathname),secret=rule.secret??SECRET;
  return cover(JSON.parse(JSON.stringify(payload??null)),hideAds&&!rule.keep?{...rule,secret:new RegExp(`${secret.source}|spen[dt]|roas|cpa$`,'i')}:rule,false,'') as T;
}
