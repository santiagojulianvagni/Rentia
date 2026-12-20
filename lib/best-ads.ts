import { analyzeCreatives, type CreativeRow } from './creative-analysis';

// Anuncios que más ganancia estimada dejaron en el período (ventas que informa Meta × margen − gasto),
// con la misma cuenta que "Acciones" y "Creativos" (todas las compras que informa Meta). Solo los que
// dejaron plata. Sirve para "Ganadores del período" cuando ninguna campaña entera fue rentable.
export function bestAds(ads:CreativeRow[],input:{margin:number|null;averageTicket:number|null},limit=2) {
  const analysis=analyzeCreatives(ads.filter(ad=>ad.spend>0),{margin:input.margin,averageTicket:input.averageTicket,clickOnly:false});
  return analysis.ads.filter(ad=>ad.profit!==null&&ad.profit>0).sort((a,b)=>(b.profit||0)-(a.profit||0)).slice(0,limit);
}
