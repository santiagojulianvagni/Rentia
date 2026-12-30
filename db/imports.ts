import {database} from './client';
import {argentinaDay,argentinaDayStart} from '../lib/local-date';
import type {AppliedCost,ImportInput,ImportLine,ImportPayment,ImportRecord} from '../lib/imports';
import type {CostPeriod} from '../lib/import-cost';

// Importaciones: los productos y los pagos van en listas (JSONB) dentro de cada una.
// El cliente de la base pasa los true/false como 1/0: por eso se escriben con ?::int<>0.
const COLUMNS='id,name,variant_id,units,lines,split,planned,arrival_date,received,received_on,recovers_iva,payments,applied,applied_cost,applied_at';
const json=<T>(value:unknown,empty:T):T=>(typeof value==='string'?JSON.parse(value):value??empty) as T;
const text=(value:unknown)=>value==null?null:String(value);
function importRow(row:Record<string,unknown>):ImportRecord {
  const variantId=row.variant_id==null?null:Number(row.variant_id),saved=json<ImportLine[]>(row.lines,[]);
  // Las cargadas antes de poder poner varios productos: un solo producto con todas las unidades.
  const lines=saved.length?saved:[{variantId,name:'',units:Number(row.units),price:null,lost:0}];
  const applied=json<Record<string,AppliedCost>>(row.applied,{});
  if(!Object.keys(applied).length&&row.applied_cost!=null&&variantId!==null)applied[String(variantId)]={cost:Number(row.applied_cost),unit:Number(row.applied_cost),mode:'todas',from:null,at:text(row.applied_at)};
  return {id:Number(row.id),name:String(row.name),lines,split:row.split==='units'?'units':'value',planned:Boolean(row.planned),arrivalDate:text(row.arrival_date),received:Boolean(row.received),receivedOn:text(row.received_on),recoversIva:row.recovers_iva==null?null:Boolean(row.recovers_iva),payments:json<ImportPayment[]>(row.payments,[]),applied};
}
const units=(input:ImportInput)=>Math.max(1,input.lines.reduce((sum,line)=>sum+line.units,0));
const values=(input:ImportInput)=>[input.name,input.lines.find(line=>line.variantId!==null)?.variantId??null,units(input),JSON.stringify(input.lines),input.split,input.planned,input.arrivalDate,input.received,input.receivedOn,input.recoversIva,JSON.stringify(input.payments)];

export async function listImports(userId:string) {
  const rows=await database().prepare(`SELECT ${COLUMNS} FROM imports WHERE user_id=? ORDER BY received,planned DESC,COALESCE(received_on,arrival_date,'9999-12-31'),id DESC`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(importRow);
}

export async function countImports(userId:string) {
  const row=await database().prepare('SELECT COUNT(*) AS total FROM imports WHERE user_id=?').bind(userId).first<{total:number|string}>();
  return Number(row?.total||0);
}

export async function createImport(userId:string,input:ImportInput) {
  const now=new Date().toISOString();
  const row=await database().prepare(`INSERT INTO imports (user_id,name,variant_id,units,lines,split,planned,arrival_date,received,received_on,recovers_iva,payments,created_at,updated_at) VALUES (?,?,?,?,?::jsonb,?,(?::int<>0),?,(?::int<>0),?,(?::int<>0),?::jsonb,?,?) RETURNING ${COLUMNS}`)
    .bind(userId,...values(input),now,now).first<Record<string,unknown>>();
  return row?importRow(row):null;
}

export async function updateImport(userId:string,id:number,input:ImportInput) {
  const row=await database().prepare(`UPDATE imports SET name=?,variant_id=?,units=?,lines=?::jsonb,split=?,planned=(?::int<>0),arrival_date=?,received=(?::int<>0),received_on=?,recovers_iva=(?::int<>0),payments=?::jsonb,updated_at=? WHERE id=? AND user_id=? RETURNING ${COLUMNS}`)
    .bind(...values(input),new Date().toISOString(),id,userId).first<Record<string,unknown>>();
  return row?importRow(row):null;
}

export async function deleteImport(userId:string,id:number) {
  return Boolean(await database().prepare('DELETE FROM imports WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>());
}

export async function listCostPeriods(userId:string,variantIds:number[]):Promise<CostPeriod[]> {
  const rows=await database().prepare('SELECT variant_id,until_at,cost,import_id FROM product_cost_periods WHERE user_id=? AND variant_id=ANY(?::bigint[]) ORDER BY until_at').bind(userId,variantIds).all<Record<string,unknown>>();
  return rows.results.map(row=>({variantId:Number(row.variant_id),until:argentinaDay(String(row.until_at)),cost:Number(row.cost),importId:row.import_id==null?null:Number(row.import_id)}));
}

// Todo junto o nada: los costos de antes, el costo de hoy de cada publicación y la anotación en la importación.
export async function applyImportCosts(userId:string,importId:number,input:{variantId:number;applied:Omit<AppliedCost,'at'>;costs:Array<{variantId:number;cost:number}>;remove:CostPeriod[];add:CostPeriod[]}) {
  const now=new Date().toISOString(),db=database();
  await db.batch([
    ...input.remove.map(row=>db.prepare('DELETE FROM product_cost_periods WHERE user_id=? AND variant_id=? AND until_at=?').bind(userId,row.variantId,argentinaDayStart(row.until))),
    ...input.add.map(row=>db.prepare('INSERT INTO product_cost_periods (user_id,variant_id,until_at,cost,import_id,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,variant_id,until_at) DO NOTHING').bind(userId,row.variantId,argentinaDayStart(row.until),row.cost,row.importId,now)),
    ...input.costs.map(row=>db.prepare('UPDATE product_variants SET manual_cost=?,cost_usd=NULL,manual_cost_updated_at=? WHERE id=? AND user_id=?').bind(row.cost,now,row.variantId,userId)),
    db.prepare('UPDATE imports SET applied=applied||?::jsonb,updated_at=? WHERE id=? AND user_id=?').bind(JSON.stringify({[String(input.variantId)]:{...input.applied,at:now}}),now,importId,userId),
  ]);
}
