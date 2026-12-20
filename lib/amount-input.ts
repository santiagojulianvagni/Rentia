// Montos y porcentajes escritos a mano en los campos del panel.

// Montos como se escriben en Argentina: el punto separa miles y la coma, decimales.
// "7.000"→7000 · "7.000,50"→7000.5 · "7,5"→7.5 · "1.234.567"→1234567 · "$ 7.000"→7000.
// Un punto solo con 1 o 2 cifras atrás es decimal ("7.5"→7.5, "7.25"→7.25).
// Lo que no se puede leer sin adivinar ("1234.567", "0.125", "1.23.4", "1,234.5") da NaN, y quien llama
// pide revisar el número: nunca se guarda un costo 1000 veces más chico o más grande.
// Vacío es 0, como antes.
export function parseCost(value:string) {
  const raw=String(value??'').trim();
  if(!raw)return 0;
  const text=raw.replace(/[\s\u00a0$]/g,'');
  const match=/^([+-]?)([\d.]*)(?:,(\d*))?$/.exec(text);
  if(!match)return NaN;
  const [,sign,whole,decimals]=match;
  let digits:string;
  if(decimals!==undefined) {
    // Con coma decimal, los puntos solo pueden ser de miles y bien agrupados.
    if(whole.includes('.')&&!/^\d{1,3}(\.\d{3})+$/.test(whole))return NaN;
    if(!whole&&!decimals)return NaN;
    digits=`${whole.replace(/\./g,'')||'0'}.${decimals||'0'}`;
  }
  else if(!whole.includes('.')) digits=whole;
  else if(/^[1-9]\d{0,2}(\.\d{3})+$/.test(whole)) digits=whole.replace(/\./g,'');
  else if(/^\d+\.\d{1,2}$/.test(whole)) digits=whole;
  else return NaN;
  if(!digits)return NaN;
  const number=Number(`${sign}${digits}`);
  return Number.isFinite(number)?number:NaN;
}

// Porcentajes: no tienen miles, así que el punto y la coma son decimales ("3.125"→3.125, "3,5"→3.5).
export function parsePercent(value:string) {
  const raw=String(value??'').trim();
  if(!raw)return 0;
  const text=raw.replace(/[\s\u00a0%]/g,'');
  if(!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(text))return NaN;
  return Number(text.replace(',','.'));
}

// Monto para mostrar en un campo que no se está editando: 7000 → "$ 7.000", 7000.5 → "$ 7.000,5".
export function costInputDisplay(value:number) {
  if(!Number.isFinite(value))return '';
  const rounded=Math.round(value*100)/100;
  return `$ ${rounded.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
}

// Monto para editar: sin miles y con coma decimal, así se vuelve a leer igual (7000.5 → "7000,5").
// Si se escribiera "700.125" con punto, se leería como 700125: por eso la coma.
export function costInputEdit(value:number) {
  if(!Number.isFinite(value))return '';
  return String(Math.round(value*100)/100).replace('.',',');
}
