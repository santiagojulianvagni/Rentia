import { z } from 'zod';

// Escenarios guardados del simulador de lanzamiento: son de la tienda (los ve todo el equipo). Se guarda lo que la
// persona cargó y el resultado de ese día: el de Mercado Libre depende de una tarifa que hay que ir a buscar.
const money=z.number().finite().min(0).max(1e12);
const result=z.number().finite().min(-1e12).max(1e12);
export const ScenarioBody=z.object({
  name:z.string().trim().min(1).max(60),
  channel:z.string().min(1).max(80),
  input:z.object({price:money,unitCost:money,discount:z.number().finite().min(0).max(95),freeShipping:z.boolean(),installmentSurcharge:z.number().finite().min(0).max(100)}),
  // Cómo pagan: 'average', 'custom' o la forma de pago (transfer, 1, 3, 6…).
  pay:z.string().max(20).default('average'),
  // null = la publicidad promedio de la tienda.
  ads:z.object({on:z.boolean(),cost:money.nullable()}).default({on:false,cost:null}),
  items:z.array(z.object({id:z.string().max(120),name:z.string().max(200),quantity:z.number().int().min(1).max(999),cost:money,price:money})).max(20).default([]),
  meli:z.object({item:z.string().regex(/^[A-Z]{3}\d{1,20}$/),type:z.string().max(40).nullable()}).nullable().default(null),
  plan:z.object({units:z.number().int().min(0).max(1e7),extra:money}).default({units:0,extra:0}),
  result:z.object({price:money,profit:result,profitAfterAds:result}).nullable().default(null),
});
export type ScenarioData=z.infer<typeof ScenarioBody>;
export type SavedScenario=ScenarioData&{id:number;savedAt:string};
export const MAX_SCENARIOS=30;

// Los que quedaron guardados en el navegador antes de que se guardaran en la cuenta.
export function oldScenarios(text:string|null):ScenarioData[] {
  let rows:unknown;
  try{rows=JSON.parse(text||'[]');}catch{return [];}
  if(!Array.isArray(rows))return [];
  return rows.flatMap(row=>{const parsed=ScenarioBody.safeParse({name:row?.name,channel:row?.channel,input:row?.input,pay:Number(row?.input?.installmentSurcharge)>0?'custom':'average'});return parsed.success?[parsed.data]:[];}).slice(0,12);
}
