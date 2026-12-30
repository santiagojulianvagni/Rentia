// Costos de productos desde Excel o CSV: reconoce las columnas, busca cada fila en el catálogo de la
// tienda (por código de Rentia, SKU o nombre) y arma los costos para revisar antes de guardar.
import { findHeaderRow, parseAmount, type Cell } from './sales-import';
import type { XlsxCell } from './xlsx-file';

export type CostCatalogRow={variant_id:number;sku:string|null;product_name:string;option?:string|null;manual_cost:number|null;effective_cost:number};
export type CostMapping={headerRow:number;code:number|null;sku:number|null;name:number|null;cost:number|null};
export type CostImport={
  updates:Array<{variantId:number;cost:number}>;
  matchedRows:number;
  // Filas con costo que no están en el catálogo.
  unmatched:Array<{row:number;label:string}>;
  // Mismo producto con dos costos distintos en el archivo: no se toma ninguno.
  conflicts:string[];
  // Filas de un producto sin costo o con un número que no se entiende.
  empty:number;
  invalid:Array<{row:number;label:string}>;
};

const fold=(value:unknown)=>String(value??'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();
const HINTS={
  code:[/^codigo rentia/,/^id rentia/,/^rentia code/],
  sku:[/^sku$/,/sku/,/^codigo( de producto| interno)?$/,/^cod\.?$/,/^referencia$/,/codigo/],
  name:[/^producto$/,/^nombre( del producto)?$/,/^descripcion$/,/^articulo$/,/producto/,/nombre/,/descripcion/,/articulo/,/^product/,/^produto/],
  cost:[/^costo( unitario| de compra| por unidad| ars| nuevo)?$/,/^precio de (costo|compra)$/,/^costo/,/costo/,/compra/,/^cost\b/,/^custo/],
} as const;

export function guessCostMapping(rows:Cell[][]):CostMapping {
  const headerRow=findHeaderRow(rows);
  const headers=headerRow>=0?rows[headerRow].map(fold):[];
  const used=new Set<number>();
  const find=(hints:readonly RegExp[])=>{
    for(const hint of hints) {
      const index=headers.findIndex((header,column)=>!used.has(column)&&hint.test(header));
      if(index>=0){used.add(index);return index;}
    }
    return null;
  };
  const code=find(HINTS.code),cost=find(HINTS.cost),sku=find(HINTS.sku),name=find(HINTS.name);
  return {headerRow,code,sku,name,cost};
}

export function buildCostImport(rows:Cell[][],mapping:CostMapping,catalog:CostCatalogRow[]):CostImport {
  const result:CostImport={updates:[],matchedRows:0,unmatched:[],conflicts:[],empty:0,invalid:[]};
  if(mapping.cost===null)return result;
  const byCode=new Map<string,CostCatalogRow[]>(),bySku=new Map<string,CostCatalogRow[]>(),byName=new Map<string,CostCatalogRow[]>();
  const add=(map:Map<string,CostCatalogRow[]>,key:string,row:CostCatalogRow)=>{if(!key)return;const list=map.get(key);if(list)list.push(row);else map.set(key,[row]);};
  for(const row of catalog){add(byCode,String(row.variant_id),row);add(bySku,fold(row.sku),row);add(byName,fold(row.product_name),row);}
  const cell=(row:Cell[],column:number|null)=>column===null?'':fold(row[column]);
  // El código y el SKU mandan sobre el nombre: dos variantes con el mismo nombre pueden costar distinto.
  const costs=new Map<number,{cost:number;rank:number;conflict:boolean;name:string}>();
  rows.slice(mapping.headerRow+1).forEach((row,index)=>{
    const number=mapping.headerRow+index+2;
    const code=cell(row,mapping.code),sku=cell(row,mapping.sku),name=cell(row,mapping.name);
    if(!code&&!sku&&!name)return;
    const label=String((mapping.name!==null&&row[mapping.name])||(mapping.sku!==null&&row[mapping.sku])||code).trim().slice(0,80);
    const raw=row[mapping.cost!];
    if(raw===null||raw===undefined||String(raw).trim()===''){result.empty++;return;}
    const cost=parseAmount(raw);
    if(cost===null||cost<0){result.invalid.push({row:number,label});return;}
    if(cost===0){result.empty++;return;}
    const [found,rank]=byCode.has(code)?[byCode.get(code)!,3]:bySku.has(sku)?[bySku.get(sku)!,2]:byName.has(name)?[byName.get(name)!,1]:[null,0] as const;
    if(!found){result.unmatched.push({row:number,label});return;}
    result.matchedRows++;
    const value=Math.round(cost*100)/100;
    for(const item of found) {
      const current=costs.get(item.variant_id);
      if(!current||rank>current.rank)costs.set(item.variant_id,{cost:value,rank,conflict:false,name:item.product_name});
      else if(rank===current.rank&&current.cost!==value)current.conflict=true;
    }
  });
  for(const [variantId,item] of costs) {
    if(item.conflict){if(!result.conflicts.includes(item.name))result.conflicts.push(item.name);}
    else result.updates.push({variantId,cost:item.cost});
  }
  return result;
}

// Planilla de Excel para completar: los productos de la tienda con el costo que ya tienen cargado.
export function costSheet(catalog:CostCatalogRow[],say:(text:string)=>string=text=>text) {
  const options=catalog.some(row=>row.option),headers=['Código Rentia','Producto','Opción','SKU','Costo'].map(say);
  const rows:XlsxCell[][]=catalog.map(row=>[String(row.variant_id),row.product_name,row.option||null,row.sku,row.effective_cost>0?Math.round(row.effective_cost*100)/100:null]);
  // Sin opciones (talle, color) la columna sobra.
  const cut=<T,>(row:T[])=>options?row:row.filter((_,index)=>index!==2);
  return {headers:cut(headers),rows:rows.map(cut)};
}
