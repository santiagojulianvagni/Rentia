'use client';

import RpClamp from './panel/rp-clamp';
import {useEffect,useRef,useState} from 'react';
import {Archive,ArchiveRestore,FileSpreadsheet,RotateCcw,Search,X} from 'lucide-react';
import {costInputDisplay,costInputEdit,parseCost} from '../lib/amount-input';
import {isStaleCost} from '../lib/data-quality';
import {argentinaDay} from '../lib/local-date';
import CardTable from './panel/card-table';
import CostImport from './panel/cost-import';

export type ProductCostRow={product_id:number;rentia_archived:number;variant_id:number;provider:string;external_variant_id:string;sku:string|null;price:number;store_cost:number;manual_cost:number|null;manual_cost_updated_at?:string|null;cost_since?:string|null;cost_before?:number|null;effective_cost:number;stock:number|null;product_name:string;image_url:string|null;cost_source:'manual'|'tiendanube'|'mismo_sku'|'sin_costo'};
type Props={rows:ProductCostRow[];draft:Record<number,string>;onDraft:(updates:Record<number,string>)=>void;onSave:()=>void;saving:boolean;message:string;onMessage:(message:string)=>void;onChanged:()=>Promise<unknown>;canManage:boolean;money:(value:number)=>string};
// Se escribe como en Argentina ("7.000" o "7000,50"); fuera del campo se ve "$ 7.000".
const parse=parseCost;
const stored=(row:ProductCostRow)=>row.manual_cost===null?'':String(row.manual_cost);
// El borrador que vino del servidor ("700.125") se toma tal cual; solo lo que escribe la persona pasa por parseCost.
const manualOf=(row:ProductCostRow,value:string)=>value.trim()===''?null:value===stored(row)?Number(row.manual_cost):parse(value);

export default function ProductCosts({rows,draft,onDraft,onSave,saving,message,onMessage,onChanged,canManage,money,initialFilter}:Props&{initialFilter?:string}) {
  const [query,setQuery]=useState(''),[visibility,setVisibility]=useState<'active'|'missing'|'stale'|'archived'>(initialFilter==='sincosto'?'missing':initialFilter==='viejos'?'stale':'active'),[bulk,setBulk]=useState('');
  const [editing,setEditing]=useState<{id:number;text:string}|null>(null);
  const [target,setTarget]=useState<ProductCostRow|null>(null),[step,setStep]=useState(1),[confirmation,setConfirmation]=useState(''),[working,setWorking]=useState(false),[archiveError,setArchiveError]=useState('');
  const [importing,setImporting]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const active=rows.filter(row=>!row.rentia_archived),archived=rows.filter(row=>row.rentia_archived),missing=active.filter(row=>row.effective_cost<=0),stale=active.filter(row=>isStaleCost(row));
  const filtered=(visibility==='active'?active:visibility==='missing'?missing:visibility==='stale'?stale:archived).filter(row=>`${row.product_name} ${row.sku||''}`.toLowerCase().includes(query.toLowerCase()));
  const unsaved=rows.some(row=>(draft[row.variant_id]?.trim()||'')!==(row.manual_cost===null?'':String(row.manual_cost)));
  useEffect(()=>{if(target)dialog.current?.showModal();else dialog.current?.close();},[target]);
  function openArchive(row:ProductCostRow){setTarget(row);setStep(1);setConfirmation('');setArchiveError('');}
  async function changeArchive(row:ProductCostRow,archive:boolean) {
    if(working||!canManage||unsaved)return;
    setWorking(true);setArchiveError('');
    try {
      const response=await fetch('/api/products/archive',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({productId:row.product_id,archived:archive,confirmation:archive?confirmation:'RESTAURAR'})});
      if(!response.ok)throw new Error();
      await onChanged();setTarget(null);
      onMessage(archive?'Producto archivado en Rentia. Sus ventas y costos históricos se conservan.':'Producto restaurado en el catálogo activo.');
    }catch{
      const text='No pudimos confirmar el cambio. Recargá la lista antes de reintentar.';
      setArchiveError(text);onMessage(text);
    }finally{setWorking(false);}
  }
  function applyBulk() {
    if(!canManage||!filtered.length||bulk.trim()===''||!Number.isFinite(parse(bulk))||parse(bulk)<0)return;
    onDraft(Object.fromEntries(filtered.map(row=>[row.variant_id,costInputEdit(parse(bulk))])));
    onMessage(`Costo aplicado a ${filtered.length} productos. Guardá los cambios para confirmar.`);
  }
  function applyFile(updates:Array<{variantId:number;cost:number}>) {
    const byId=new Map(rows.map(row=>[row.variant_id,row]));
    onDraft(Object.fromEntries(updates.map(({variantId,cost})=>{const row=byId.get(variantId);return [variantId,row&&row.manual_cost!==null&&Math.abs(cost-Number(row.manual_cost))<0.005?stored(row):costInputEdit(cost)];})));
    onMessage(updates.length===1?'Cargamos 1 costo del archivo. Tocá «Guardar y recalcular» para confirmarlo.':`Cargamos ${updates.length} costos del archivo. Tocá «Guardar y recalcular» para confirmarlos.`);
  }
  function finishEdit(row:ProductCostRow,text:string) {
    setEditing(null);
    if(text.trim()===''){onDraft({[row.variant_id]:''});return;}
    const value=parse(text);
    if(!Number.isFinite(value))return;
    onDraft({[row.variant_id]:row.manual_cost!==null&&Math.abs(value-Number(row.manual_cost))<0.005?stored(row):costInputEdit(value)});
  }
  return <section className="p-costs">
    <div className="p-head"><div><div className="p-eyebrow">COSTO DE PRODUCTOS</div><h1>Costos <em>de tus productos</em></h1><p>Usá el costo informado por tu tienda o reemplazalo manualmente. Los cambios recalculan las ventas históricas.</p></div><div className="p-actions">{canManage&&<button type="button" className="p-btn" onClick={()=>setImporting(open=>!open)} disabled={!active.length} aria-expanded={importing}><FileSpreadsheet className="p-i" aria-hidden="true"/>Subir desde Excel</button>}<button type="button" className="p-btn p-primary" onClick={onSave} disabled={saving||!rows.length||!canManage}>{saving?'Guardando…':'Guardar y recalcular'}</button></div></div>
    <div className="p-grid p-g3" style={{marginBottom:16}}>{([['Productos activos',active.length,''],['Costos manuales',active.filter(row=>row.manual_cost!==null).length,''],['Sin costo cargado',active.filter(row=>row.effective_cost<=0).length,active.some(row=>row.effective_cost<=0)?'p-tone-a':'']] as const).map(([label,value,tone],index)=><div className={`p-card p-kpi p-reveal ${tone}`} style={{'--i':index} as React.CSSProperties} key={label}><small>{label}</small><b className="p-mono">{value.toLocaleString('es-AR')}</b></div>)}</div>
    {unsaved&&canManage?<div className="p-note p-warn" role="status">Tenés costos sin guardar. Tocá <b>Guardar y recalcular</b> para aplicarlos; hasta entonces no se pueden archivar productos.</div>:<div className="p-note">Archivar oculta los avisos del catálogo. No borra ventas ni modifica tu tienda.</div>}
    {importing&&canManage&&<CostImport catalog={active} money={money} onClose={()=>setImporting(false)} onApply={updates=>{applyFile(updates);setImporting(false);}}/>}
    <div className="p-toolbar"><div className="p-tabs" aria-label="Visibilidad del catálogo">{(['active','missing','stale','archived'] as const).filter(value=>value!=='stale'||stale.length>0||visibility==='stale').map(value=><button type="button" key={value} className={visibility===value?'p-on':''} aria-pressed={visibility===value} onClick={()=>setVisibility(value)}>{value==='active'?'Activos':value==='missing'?'Sin costo':value==='stale'?'Más de 3 meses':'Archivados'} ({value==='active'?active.length:value==='missing'?missing.length:value==='stale'?stale.length:archived.length})</button>)}</div><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Producto o SKU" aria-label="Buscar producto o SKU"/></label>{canManage&&<><span className="p-input" style={{height:40,width:290}}><span>Mismo costo para todos</span><input value={bulk} onChange={event=>setBulk(event.target.value)} onBlur={()=>{const value=parse(bulk);if(bulk.trim()&&Number.isFinite(value)&&value>=0)setBulk(costInputDisplay(value));}} inputMode="decimal" placeholder="Costo ARS" style={{textAlign:'right'}} aria-label="Costo para asignar a los productos filtrados"/></span><button type="button" className="p-btn p-small" onClick={applyBulk} disabled={!filtered.length||bulk.trim()===''||!Number.isFinite(parse(bulk))||parse(bulk)<0}>Aplicar a {filtered.length} {filtered.length===1?'producto':'productos'}</button></>}</div>
    {message&&<div className="p-note" role="status">{message}</div>}
    <CardTable className="p-fit p-reveal"><table><thead><tr><th>Producto / SKU</th><th className="p-r">Precio</th><th className="p-r">Costo tienda</th><th className="p-r">Costo manual</th><th className="p-r">Costo usado</th><th/></tr></thead><tbody>{filtered.map(row=>{
      const value=draft[row.variant_id]??'',manual=manualOf(row,value),shared=row.cost_source==='mismo_sku',effective=manual??(row.store_cost>0?Number(row.store_cost):shared?Number(row.effective_cost||0):0),source=manual!==null?'manual':row.store_cost>0?'tiendanube':shared?'mismo_sku':'sin_costo';
      const changed=stored(row)!==value.trim(),focused=editing?.id===row.variant_id;
      return <tr key={row.variant_id} className={row.rentia_archived?'p-archived':''}><td><RpClamp text={row.product_name}/><br/><small className="p-sub">{row.sku||`Variante ${row.external_variant_id}`}</small>{row.cost_since&&Number(row.cost_before)>0&&<small className="p-sub" style={{display:'block'}}>{`Las ventas anteriores al ${argentinaDay(row.cost_since).split('-').reverse().join('/')} usan ${money(Number(row.cost_before))}`}</small>}{Number.isFinite(effective)&&effective>0&&<span className="p-keySm">Costo usado <b className="p-mono">{money(effective)}</b></span>}</td><td className="p-r p-mono">{money(row.price)}</td><td className="p-r p-mono">{row.store_cost?money(row.store_cost):'No informado'}</td><td className="p-r"><span className="p-costCell"><input className={`p-cellInput ${changed?'p-dirty':''}`} value={focused&&editing?editing.text:manual!==null&&Number.isFinite(manual)?costInputDisplay(manual):value} onFocus={()=>setEditing({id:row.variant_id,text:value===stored(row)&&manual!==null?costInputEdit(manual):value})} onChange={event=>{setEditing({id:row.variant_id,text:event.target.value});onDraft({[row.variant_id]:event.target.value});}} onBlur={event=>finishEdit(row,event.target.value)} inputMode="decimal" placeholder={row.store_cost>0?'Usa el de la tienda':'Escribí el costo'} disabled={!canManage||working} aria-label={`Costo manual de ${row.product_name}`}/>{canManage&&(value!==''?<button type="button" className="p-iconBtn p-sm" onClick={()=>onDraft({[row.variant_id]:''})} disabled={working} title="Usar costo de la tienda" aria-label={`Restaurar costo de ${row.product_name}`}><RotateCcw className="p-i" aria-hidden="true"/></button>:<span className="p-iconBtn p-sm p-slotGhost" aria-hidden="true"/>)}</span></td><td className="p-r">{manual!==null&&!Number.isFinite(manual)?<span className="p-chip p-r" title="Escribilo como 7.000 o 7000,50">Revisá el número</span>:Number.isFinite(effective)&&effective>0?<><b className="p-mono">{money(effective)}</b><br/><small className="p-sub">{changed?'Sin guardar':source==='manual'?'Manual':source==='mismo_sku'?'Mismo SKU en otra tienda':row.provider==='shopify'?'Shopify':'Tiendanube'}</small></>:<span className="p-chip p-r">Sin costo</span>}</td><td className="p-r">{canManage&&<button type="button" className="p-btn p-small p-ghost" disabled={working||saving||unsaved} title={unsaved?'Guardá o deshacé los cambios de costos antes de archivar o restaurar un producto.':undefined} onClick={()=>row.rentia_archived?void changeArchive(row,false):openArchive(row)}>{row.rentia_archived?<ArchiveRestore className="p-i" aria-hidden="true"/>:<Archive className="p-i" aria-hidden="true"/>}{row.rentia_archived?'Restaurar':'Archivar'}</button>}</td></tr>;
    })}{!filtered.length&&<tr><td colSpan={6} className="p-empty">{query?'No encontramos productos con esa búsqueda.':visibility==='archived'?'Todavía no hay productos archivados.':visibility==='missing'?'Todos tus productos tienen costo cargado.':visibility==='stale'?'Ningún costo tiene más de 3 meses.':'No hay productos activos. Sincronizá tu tienda o revisá los archivados.'}</td></tr>}</tbody></table></CardTable>
    {unsaved&&canManage&&<div className="p-saveBar" style={{marginTop:16}}><div><b>Costos sin guardar</b><small>Al guardar se recalculan las ventas que usan esos costos.</small></div><div className="p-actions"><button type="button" className="p-btn p-primary" onClick={onSave} disabled={saving}>{saving?'Guardando…':'Guardar y recalcular'}</button></div></div>}
    <dialog ref={dialog} className="p-dialog" aria-labelledby="archive-title" onCancel={event=>{if(working)event.preventDefault();else setTarget(null);}}>
      <div className="p-drawerHead"><div><span className="p-eyebrowS" style={{color:'var(--amber)'}}>PASO {step} DE 2 · SOLO EN RENTIA</span><h3 id="archive-title">{step===1?'¿Archivar este producto?':'Confirmá el archivo'}</h3><span className="p-sub">{target?.product_name}</span></div><button type="button" className="p-iconBtn" aria-label="Cerrar" disabled={working} onClick={()=>setTarget(null)}><X className="p-i" aria-hidden="true"/></button></div>
      <div className="p-drawerBody"><p className="p-sub" style={{margin:'0 0 8px'}}>Se ocultarán sus variantes del catálogo activo y de los avisos de productos. Podés restaurarlo cuando quieras.</p><p className="p-sub" style={{margin:'0 0 14px'}}>Sus ventas históricas se conservan. Los costos faltantes de esas ventas seguirán pendientes. La publicación en Mercado Libre o Tiendanube no cambia.</p>
        {step===2&&<label className="p-field"><span className="p-fieldLabel">Escribí ARCHIVAR para confirmar</span><span className="p-input"><input autoFocus value={confirmation} onChange={event=>setConfirmation(event.target.value)} autoComplete="off" disabled={working}/></span></label>}
        {archiveError&&<p className="p-warnLine" role="alert">{archiveError}</p>}</div>
      <div className="p-drawerFoot"><button type="button" className="p-btn p-ghost" disabled={working} onClick={()=>setTarget(null)}>Cancelar</button><button type="button" className="p-btn p-primary" disabled={working||step===2&&confirmation!=='ARCHIVAR'} onClick={()=>step===1?setStep(2):target&&void changeArchive(target,true)}>{working?'Guardando…':step===1?'Continuar':'Confirmar archivo'}</button></div>
    </dialog>
  </section>;
}
