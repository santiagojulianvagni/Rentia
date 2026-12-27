'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { LIMITS, type LaunchProduct } from '../../lib/ad-launch';
import { COMFORT } from '../../lib/ad-launch-checks';
import { MAX_VERSIONS, NOTE_CHARS, type AdVersion, type SavedTemplate } from '../../lib/ad-texts';
import { call, failureOf, LAUNCH_API, type Failure } from './ad-launcher-api';
import { Refusal } from './ad-launcher-preview';
import { confirmDialog } from './rp-confirm';
import RpSelect from './rp-select';

// Un texto del anuncio. renti: lo escribió Renti y nadie lo tocó, así que se puede reemplazar.
export type Version=AdVersion&{key:string;renti:boolean};
export type Texts={versions:Version[];title:string;link:string};
export const newVersion=(label:string,message='',renti=false):Version=>({key:crypto.randomUUID(),label,message,renti});
type Wrong=(key:'message'|'title'|'link')=>React.ReactNode;

// Paso 2: qué se vende y qué dice. Los textos los puede escribir Renti.
export default function AdLauncherTexts({texts,onTexts,onTitle,products,productKey,onProduct,winners,templates,onTemplates,onUse,onSave,onSee,wrong,children}:{
  texts:Texts;onTexts:(change:(current:Texts)=>Texts)=>void;onTitle:()=>void;products:LaunchProduct[];productKey:string;onProduct:(key:string)=>void;winners:string[];
  templates:SavedTemplate[];onTemplates:(templates:SavedTemplate[])=>void;onUse:(template:SavedTemplate)=>void;onSave:(name:string)=>Promise<void>;onSee:(key:string)=>void;wrong:Wrong;children?:React.ReactNode;
}) {
  const [note,setNote]=useState(''),[writing,setWriting]=useState(false),[failure,setFailure]=useState<Failure|null>(null),[remaining,setRemaining]=useState<number|null>(null);
  const [templateId,setTemplateId]=useState(''),[naming,setNaming]=useState<string|null>(null),[saving,setSaving]=useState(false),[savedAs,setSavedAs]=useState(''),[templateFailure,setTemplateFailure]=useState<Failure|null>(null);
  const product=products.find(item=>item.key===productKey)||null,wrote=texts.versions.some(item=>item.renti);
  const edit=(key:string,values:Partial<Version>)=>onTexts(current=>({...current,versions:current.versions.map(item=>item.key===key?{...item,...values}:item)}));

  async function write() {
    if(!product||writing)return;
    setWriting(true);setFailure(null);
    try {
      const copy=await call<{versions:AdVersion[];title:string;remaining:number}>(`${LAUNCH_API}/copy`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({product:{provider:product.provider,id:product.id,name:product.name.slice(0,200)},note:note.trim(),winners:winners.slice(0,3)})});
      // Se quedan los que escribió la persona; se reemplazan los vacíos y los anteriores de Renti.
      onTexts(current=>{
        const mine=current.versions.filter(item=>item.message.trim()&&!item.renti);
        return {...current,title:current.title.trim()&&current.title.trim()!==product.name.slice(0,LIMITS.title).trim()?current.title:copy.title||current.title,versions:[...mine,...copy.versions.map(item=>newVersion(item.label,item.message,true))].slice(0,MAX_VERSIONS)};
      });
      setRemaining(copy.remaining);
    } catch(error) { setFailure(failureOf(error)); }
    setWriting(false);
  }
  async function save() {
    const name=(naming||'').trim();
    if(!name||saving)return;
    setSaving(true);setTemplateFailure(null);
    try { await onSave(name);setNaming(null);setSavedAs(name); } catch(error) { setTemplateFailure(failureOf(error)); }
    setSaving(false);
  }
  async function removeTemplate() {
    const template=templates.find(item=>String(item.id)===templateId);
    if(!template||!await confirmDialog({title:`¿Borrar ${template.name}?`,message:'Se borra la plantilla para todo tu equipo. Los anuncios que creaste con ella no cambian.',confirmLabel:'Borrar plantilla',cancelLabel:'Cancelar',danger:true}))return;
    try { await call(`${LAUNCH_API}/saved?template=${template.id}`,{method:'DELETE'});onTemplates(templates.filter(item=>item.id!==template.id));setTemplateId(''); } catch(error) { setTemplateFailure(failureOf(error)); }
  }

  return <div className="p-lz-col">
    <section className="p-card p-reveal"><h3>Lo mismo para todos los anuncios</h3>
      {templates.length>0&&<div className="p-field"><span className="p-fieldLabel">Empezar con una plantilla</span><span className="p-lz-template"><span className="p-input"><RpSelect value={templateId} aria-label="Empezar con una plantilla" onChange={event=>{setTemplateId(event.target.value);const template=templates.find(item=>String(item.id)===event.target.value);if(template)onUse(template);}}><option value="">Elegir…</option>{templates.map(item=><option key={item.id} value={String(item.id)}>{item.name}</option>)}</RpSelect></span>{templateId&&<button type="button" className="p-linkBtn" onClick={()=>void removeTemplate()}><Trash2 aria-hidden="true"/>Borrar plantilla</button>}</span></div>}
      {products.length>0&&<div className="p-field"><span className="p-fieldLabel">Producto de tu tienda</span><span className="p-input"><RpSelect value={productKey} aria-label="Producto de tu tienda" onChange={event=>onProduct(event.target.value)}><option value="">Otro (pego el link)</option>{products.map(item=><option key={item.key} value={item.key}>{item.name}</option>)}</RpSelect></span></div>}
      <label className="p-field"><span className="p-fieldLabel">Título</span><span className="p-input"><input value={texts.title} maxLength={LIMITS.title} onChange={event=>{onTitle();const title=event.target.value;onTexts(current=>({...current,title}));}}/></span>{wrong('title')}</label>
      <label className="p-field"><span className="p-fieldLabel">Link al que lleva</span><span className="p-input"><input type="url" inputMode="url" value={texts.link} maxLength={LIMITS.link} placeholder="https://" onChange={event=>{const link=event.target.value;onTexts(current=>({...current,link}));}}/></span>{wrong('link')||<small className="p-sub">Le sumamos el seguimiento para que sepas qué ventas trae.</small>}</label>
    </section>
    <section className="p-card p-reveal">
      <div className="p-lz-renti"><img src="/mascota/canguro-saluda-oscuro.svg" alt="" width={52} height={65}/><div><h3>Que lo escriba Renti</h3><p className="p-sub">Con tu producto, su precio y los textos que más te vendieron. No inventa promociones.</p></div>
        <button type="button" className="p-btn p-primary p-small" disabled={!product||writing} onClick={()=>void write()}>{writing?'Escribiendo…':wrote?'Escribir otras':'Escribir 3 versiones'}</button></div>
      {product?<label className="p-field p-lz-note"><span className="p-fieldLabel">¿Tenés alguna promo o dato para contar? (opcional)</span><span className="p-input"><input value={note} maxLength={NOTE_CHARS} placeholder="Envío gratis desde $ 60.000, 3 cuotas sin interés" onChange={event=>setNote(event.target.value)}/></span></label>:<p className="p-sub p-lz-notice">Elegí arriba un producto de tu tienda y te lo escribe.</p>}
      <Refusal failure={failure}/>
      {remaining!==null&&!failure&&<p className="p-sub p-lz-notice" role="status">{`Revisalos antes de seguir. Preguntas a Renti que te quedan hoy: ${remaining}.`}</p>}
      <ul className="p-lz-versions">{texts.versions.map((item,index)=><li key={item.key}>
        <div><b translate={/^Texto \d+$/.test(item.label)?undefined:'no'}>{item.label}</b>{item.renti&&<em>Renti</em>}<small className={item.message.trim().length>COMFORT.message?'p-warnText':'p-sub'}>{item.message.trim().length}/{COMFORT.message}</small>{texts.versions.length>1&&<button type="button" className="p-linkBtn" aria-label={`Quitar ${item.label}`} onClick={()=>onTexts(current=>({...current,versions:current.versions.filter(row=>row.key!==item.key)}))}><Trash2 aria-hidden="true"/>Quitar</button>}</div>
        <textarea className="p-lz-text" rows={3} aria-label={texts.versions.length>1?`Texto principal ${index+1}`:'Texto principal'} maxLength={LIMITS.message} value={item.message} onFocus={()=>onSee(item.key)} onChange={event=>edit(item.key,{message:event.target.value,renti:false})}/></li>)}</ul>
      {wrong('message')}
      <div className="p-lz-actions">{texts.versions.length<MAX_VERSIONS&&<button type="button" className="p-btn p-small" onClick={()=>onTexts(current=>{let number=current.versions.length+1;while(current.versions.some(item=>item.label===`Texto ${number}`))number++;return {...current,versions:[...current.versions,newVersion(`Texto ${number}`)]};})}><Plus aria-hidden="true"/>Agregar otro texto</button>}
        {naming===null&&<button type="button" className="p-btn p-small" onClick={()=>{setNaming(product?.name.slice(0,60)||'');setSavedAs('');}}>Guardar como plantilla</button>}</div>
      {naming!==null&&<form className="p-lz-saveAs" onSubmit={event=>{event.preventDefault();void save();}}><span className="p-input"><input autoFocus aria-label="Nombre de la plantilla" placeholder="Nombre de la plantilla" value={naming} maxLength={60} onChange={event=>setNaming(event.target.value)}/></span><button type="submit" className="p-btn p-primary p-small" disabled={!naming.trim()||saving}>Guardar</button><button type="button" className="p-btn p-small" onClick={()=>setNaming(null)}>Cancelar</button><small className="p-sub">Guarda el producto, los textos, el link y las campañas. La ve todo tu equipo.</small></form>}
      {savedAs&&<p className="p-pos p-lz-notice" role="status">Plantilla guardada.</p>}
      <Refusal failure={templateFailure}/>
      {texts.versions.length>1&&<p className="p-sub p-lz-notice">Se crea un anuncio por cada texto: así ves cuánta ganancia deja cada uno.</p>}
    </section>
    {children}
  </div>;
}
