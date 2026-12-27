'use client';

import { useCallback, useEffect, useState } from 'react';
import { prorateMonthly } from '../../lib/cost-engine';
import { BANK_TAX_PERCENT, guidedTaxPlan, guidedTaxPreview, taxProvince, TAX_PROVINCES, type SavedTaxSetup, type TaxRegime, type TaxSetupView } from '../../lib/tax-setup';
import { announceTaxChange, parsePercent, pctShort, useTaxChange } from './tax-notice';
import '../../app/panel/area-impuestos.css';

// Carga guiada de impuestos: cómo estás inscripto, en qué provincia y qué otros impuestos pagás.
// Muestra al instante cómo cambia la ganancia de los últimos 30 días y guarda el % por venta en la
// configuración de la tienda (el mismo que usa todo el panel). Las tasas son sugerencias editables.
type TaxSettings={ready:boolean;percent:number;status:string;setup:SavedTaxSetup|null;arcaCondition:string|null;profileCondition:string|null;cuit:string|null;fixedNow:{cuota:number;iibbMonthly:number}};
type Period={profit:number;revenue:number;base:number;currentTaxes:number;orders:number;end:number};
type Regime=TaxRegime|'nose';

const DAY=24*60*60*1000;
const money0=(text:string)=>{const value=Number(text.replace(/[^\d]/g,''));return Number.isFinite(value)?value:0;};
const pct1=(value:number)=>`${value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} %`;
const conditionRegime=(value:string|null|undefined):TaxRegime|null=>value==='monotributo'?'mono':value==='responsable_inscripto'?'ri':null;
const LINE_TEXT={iibb:['Ingresos Brutos','Sobre tus ventas sin IVA, en cada venta'],cuota:['Cuota del monotributo','Fija por mes: va a gastos fijos, no a cada venta'],iibbMonthly:['Ingresos Brutos fijo por mes','Fijo por mes en tu provincia: va a gastos fijos'],bank:[`Impuesto a los créditos bancarios (${pctShort(BANK_TAX_PERCENT)})`,'Sobre lo que entra a tu cuenta de banco']} as const;

export default function TaxSetup({money,onSaved}:{money:(value:number)=>string;onSaved?:()=>void}) {
  const [settings,setSettings]=useState<TaxSettings|null>(null);
  const [loadError,setLoadError]=useState(false);
  const [period,setPeriod]=useState<Period|null>(null);
  const [regime,setRegime]=useState<Regime>('nose');
  const [fromArca,setFromArca]=useState(false);
  const [province,setProvince]=useState('pba');
  const [riText,setRiText]=useState('3,5');
  const [convenio,setConvenio]=useState(false);
  const [bank,setBank]=useState(false);
  const [included,setIncluded]=useState(true);
  const [cuota,setCuota]=useState('');
  const [iibbMonthly,setIibbMonthly]=useState('');
  const [since,setSince]=useState<'todo'|'hoy'>('todo');
  const [cuit,setCuit]=useState('');
  const [lookup,setLookup]=useState<{busy:boolean;message:string}>({busy:false,message:''});
  const [saving,setSaving]=useState(false);
  const [result,setResult]=useState<{ok:boolean;message:string}|null>(null);

  const load=useCallback(()=>{
    fetch('/api/settings/taxes',{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error('taxes'))).then((data:{taxes:TaxSettings})=>{
      const value=data.taxes;setSettings(value);setLoadError(false);
      const saved=value.setup,prov=taxProvince(saved?.province);
      setRegime(saved?.regime||'nose');setProvince(prov.key);
      setRiText(String(saved?.regime==='ri'&&saved.iibbRate?saved.iibbRate:prov.iibb).replace('.',','));
      setConvenio(Boolean(saved?.convenio));setBank(Boolean(saved?.bank));setIncluded(saved?saved.iibbIncluded:prov.monoIncluded);
      const cuotaNow=value.fixedNow.cuota||saved?.cuota||0,iibbNow=value.fixedNow.iibbMonthly||saved?.iibbMonthly||0;
      setCuota(cuotaNow?String(Math.round(cuotaNow)):'');setIibbMonthly(iibbNow?String(Math.round(iibbNow)):'');
      setSince(saved?.since||'todo');setCuit(value.cuit||'');
    }).catch(()=>setLoadError(true));
    // Ganancia de los últimos 30 días, para mostrar el impacto (si no se puede ver Ventas, se guarda igual).
    fetch('/api/dashboard?days=30',{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{metrics?:{profit:number;revenue:number;orders:number};taxSetup?:TaxSetupView}|null)=>{
      if(!data?.metrics||!data.taxSetup){setPeriod(null);return;}
      setPeriod({profit:Number(data.metrics.profit||0),revenue:Number(data.metrics.revenue||0),base:data.taxSetup.base,currentTaxes:data.taxSetup.current,orders:Number(data.metrics.orders||0),end:Date.now()});
    }).catch(()=>setPeriod(null));
  },[]);
  useEffect(()=>{queueMicrotask(load);},[load]);
  useTaxChange(()=>load());

  const prov=taxProvince(province);
  const riRate=parsePercent(riText);
  const riValid=Number.isFinite(riRate)&&riRate>=0&&riRate<=20;
  const touch=()=>setResult(null);
  const chooseProvince=(key:string)=>{const next=taxProvince(key);setProvince(next.key);setRiText(String(next.iibb).replace('.',','));setIncluded(next.monoIncluded);touch();};
  const chooseRegime=(value:Regime,arca=false)=>{setRegime(value);setFromArca(arca);touch();};

  const input=regime==='nose'?null:{regime,province:prov.key,iibbRate:riValid?riRate:0,convenio,bank,iibbIncluded:included,cuota:money0(cuota),iibbMonthly:money0(iibbMonthly)};
  const plan=input?guidedTaxPlan(input):null;
  // Los gastos fijos del mes, llevados a los mismos 30 días que la ganancia.
  const monthShare=(amount:number)=>period?prorateMonthly(amount,period.end-30*DAY,period.end):amount;
  const preview=plan&&period?guidedTaxPreview(plan,period,settings?.fixedNow||{cuota:0,iibbMonthly:0},monthShare):null;
  const canSave=Boolean(input&&settings?.ready&&!saving&&(regime!=='ri'||riValid));

  async function searchArca() {
    if(settings?.arcaCondition&&conditionRegime(settings.arcaCondition)){chooseRegime(conditionRegime(settings.arcaCondition)!,true);return;}
    setLookup({busy:true,message:''});
    try {
      const response=await fetch('/api/account/cuit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cuit})});
      const data=await response.json().catch(()=>null) as {status?:string;condition?:string|null}|null;
      const found=data?.status==='ok'?conditionRegime(data.condition):null;
      if(found){chooseRegime(found,true);setLookup({busy:false,message:''});return;}
      setLookup({busy:false,message:data?.status==='invalid'?'Revisá el CUIT: tiene que tener 11 números.':data?.status==='not_found'?'ARCA no encontró ese CUIT.':data?.status==='ok'&&data.condition==='exento'?'ARCA te muestra como exento en IVA. Elegí la opción que te indique tu contador.':data?.status==='ok'?'ARCA no muestra ese CUIT en el monotributo ni como responsable inscripto.':'No pudimos consultar ARCA ahora. Elegí a mano o preguntale a tu contador.'});
    } catch {setLookup({busy:false,message:'No pudimos consultar ARCA ahora. Elegí a mano o preguntale a tu contador.'});}
  }

  async function save() {
    if(!input||!canSave)return;
    setSaving(true);setResult(null);
    try {
      const response=await fetch('/api/settings/taxes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'setup',...input,since})});
      const data=await response.json().catch(()=>null) as {percent?:number}|null;
      if(!response.ok){setResult({ok:false,message:response.status===403?'No tenés permiso para cambiar los impuestos. Pedíselo a quien administra la tienda.':response.status===409?'Primero terminá de configurar tu tienda en Configuración.':'No pudimos guardarlo. Revisá los valores y probá de nuevo.'});return;}
      setResult({ok:true,message:`Listo. Ya recalculamos ${since==='todo'?'todo tu historial':'tus números desde hoy'}${data?.percent?` con ${pctShort(data.percent)} por venta`:''}.`});
      announceTaxChange(data?.percent??0);
      onSaved?.();
    } catch {setResult({ok:false,message:'No pudimos confirmar el guardado. Revisá tu conexión y probá de nuevo.'});}
    finally {setSaving(false);}
  }

  if(loadError)return <div className="p-card p-empty">No pudimos cargar tus impuestos. Probá de nuevo en unos minutos.</div>;
  if(!settings)return <div className="p-card p-empty">Cargando tus impuestos…</div>;
  const profileRegime=conditionRegime(settings.profileCondition),arcaRegime=conditionRegime(settings.arcaCondition);
  return <div className="p-tax-wiz">
    <div className="p-card">
      <div className="p-tax-step">
        <div className="p-tax-stepHead"><span>1</span><b>¿Cómo estás inscripto en ARCA?</b>{fromArca&&<span className="p-chip p-c" style={{marginLeft:'auto'}}>Lo leímos de ARCA</span>}</div>
        <div className="p-tax-opts">{([['mono','Monotributo','Pagás una cuota fija por mes.'],['ri','Responsable Inscripto','Cobrás IVA y pagás Ingresos Brutos por cada venta.'],['nose','No sé','Lo buscamos con tu CUIT.']] as Array<[Regime,string,string]>).map(([value,title,detail])=><button type="button" key={value} className={`p-opt${regime===value?' p-on':''}`} aria-pressed={regime===value} onClick={()=>chooseRegime(value)}><span className="p-radio" aria-hidden="true"/><span><b>{title}</b><small>{detail}</small></span></button>)}</div>
        {regime==='nose'&&<div className="p-tax-arca">
          {arcaRegime?<><span>Tu facturador de ARCA dice que sos {arcaRegime==='mono'?'monotributista':'responsable inscripto'}.</span><button type="button" className="p-btn p-small" style={{marginLeft:'auto'}} onClick={()=>chooseRegime(arcaRegime,true)}>Usar lo que dice ARCA</button></>
          :<><span>Si ya conectaste el facturador de ARCA, lo leemos de ahí. Si no, escribí tu CUIT y lo buscamos en el padrón de ARCA.</span>
            <span className="p-input"><input value={cuit} inputMode="numeric" maxLength={13} placeholder="CUIT" aria-label="CUIT" onChange={event=>setCuit(event.target.value)}/></span>
            <button type="button" className="p-btn p-small" disabled={lookup.busy||cuit.replace(/\D/g,'').length!==11} onClick={()=>void searchArca()}>{lookup.busy?'Buscando…':'Buscar en ARCA'}</button></>}
          {lookup.message&&<span className="p-tax-error" style={{color:'var(--amber)'}}>{lookup.message}</span>}
          {!arcaRegime&&profileRegime&&<span className="p-tax-mini" style={{flexBasis:'100%'}}>Cuando te registraste elegiste «{profileRegime==='mono'?'Monotributo':'Responsable Inscripto'}». <button type="button" className="p-linkBtn" style={{display:'inline'}} onClick={()=>chooseRegime(profileRegime)}>Usar eso</button></span>}
        </div>}
      </div>

      <div className="p-tax-step">
        <div className="p-tax-stepHead"><span>2</span><b>¿En qué provincia está tu negocio?</b></div>
        <div className="p-tax-fields">
          <label className="p-field"><span className="p-fieldLabel">Provincia</span><span className="p-input"><select value={prov.key} onChange={event=>chooseProvince(event.target.value)} aria-label="Provincia">{TAX_PROVINCES.map(item=><option key={item.key} value={item.key}>{item.name}</option>)}</select></span></label>
          {regime==='ri'?<label className="p-field"><span className="p-fieldLabel">Ingresos Brutos (te sugerimos {pctShort(prov.iibb)})</span><span className="p-input"><input value={riText} inputMode="decimal" aria-label="Porcentaje de Ingresos Brutos" onChange={event=>{setRiText(event.target.value);touch();}}/><b className="p-simAffix">%</b></span>{!riValid&&<small className="p-tax-error">Poné un porcentaje entre 0 y 20.</small>}</label>
          :regime==='mono'?<div className="p-field"><span className="p-fieldLabel">¿Ingresos Brutos viene en tu cuota?</span><span className="p-simToggle"><button type="button" className={included?'p-on':''} onClick={()=>{setIncluded(true);touch();}}>Sí, viene incluido</button><button type="button" className={included?'':'p-on'} onClick={()=>{setIncluded(false);touch();}}>No, lo pago aparte</button></span><small className="p-sub">En {prov.key==='otra'?'tu provincia':prov.name} {prov.monoIncluded?'suele venir incluido':'suele pagarse aparte, por mes'}. Fijate en tu boleta.</small></div>:null}
        </div>
        {regime==='ri'&&<div className="p-tax-check"><button type="button" className={`p-switch${convenio?' p-on':''}`} role="switch" aria-checked={convenio} aria-label="Vendo a varias provincias" onClick={()=>{setConvenio(!convenio);touch();}}/><div><b>Vendo a varias provincias (Convenio Multilateral)</b><small>{convenio?'Poné la tasa promedio que te pasa tu contador. Más adelante la calculamos por provincia de destino.':'Si estás en Convenio Multilateral, la tasa cambia según adónde vendés.'}</small></div></div>}
      </div>

      {regime!=='nose'&&<div className="p-tax-step">
        <div className="p-tax-stepHead"><span>3</span><b>{regime==='mono'?'Tu cuota y otros impuestos':'Otros impuestos'}</b></div>
        {regime==='mono'&&<div className="p-tax-fields" style={{marginBottom:4}}>
          <label className="p-field"><span className="p-fieldLabel">Cuota mensual del monotributo</span><span className="p-input"><b className="p-simAffix">$</b><input value={cuota?Number(money0(cuota)).toLocaleString('es-AR'):''} inputMode="numeric" placeholder="Ej.: 45.000" aria-label="Cuota mensual del monotributo" onChange={event=>{setCuota(event.target.value);touch();}}/></span><small className="p-sub">Si ya la cargaste como gasto fijo, dejala vacía.</small></label>
          {!included&&<label className="p-field"><span className="p-fieldLabel">Ingresos Brutos por mes</span><span className="p-input"><b className="p-simAffix">$</b><input value={iibbMonthly?Number(money0(iibbMonthly)).toLocaleString('es-AR'):''} inputMode="numeric" placeholder="Ej.: 8.000" aria-label="Ingresos Brutos por mes" onChange={event=>{setIibbMonthly(event.target.value);touch();}}/></span></label>}
        </div>}
        <div className="p-tax-check"><button type="button" className={`p-switch${bank?' p-on':''}`} role="switch" aria-checked={bank} aria-label="Cobro en una cuenta de banco" onClick={()=>{setBank(!bank);touch();}}/><div><b>Cobro en una cuenta de banco</b><small>Suma el {pctShort(BANK_TAX_PERCENT)} que el banco descuenta de lo que entra (el llamado «impuesto al cheque»).</small></div></div>
        <div className="p-tax-check"><span className="p-tax-info" aria-hidden="true">i</span><div><b>Las retenciones de Mercado Pago o Pago Nube no se suman</b><small>Se descuentan de lo que después pagás de Ingresos Brutos, así que no son un gasto extra. Si te quedan saldos a favor sin usar, avisale a tu contador.</small></div></div>
        {regime==='ri'&&<div className="p-tax-check p-tax-disabled"><button type="button" className="p-switch" aria-label="IVA" disabled/><div><b>IVA <span className="p-chip p-n" style={{marginLeft:6}}>Próximamente</span></b><small>Cuando conectes el facturador de ARCA, lo calculamos solo: lo que cobraste de IVA menos lo que te facturaron.</small></div></div>}
      </div>}

      {regime!=='nose'&&<div className="p-tax-step">
        <div className="p-tax-stepHead"><span>4</span><b>¿Desde cuándo lo aplicamos?</b></div>
        <div className="p-tax-opts p-tax-two">
          <button type="button" className={`p-opt${since==='todo'?' p-on':''}`} aria-pressed={since==='todo'} onClick={()=>{setSince('todo');touch();}}><span className="p-radio" aria-hidden="true"/><span><b>A todo mi historial</b><small>Si siempre pagaste lo mismo. Recalcula los meses anteriores.</small></span></button>
          <button type="button" className={`p-opt${since==='hoy'?' p-on':''}`} aria-pressed={since==='hoy'} onClick={()=>{setSince('hoy');touch();}}><span className="p-radio" aria-hidden="true"/><span><b>Solo desde hoy</b><small>Los meses anteriores quedan como están.</small></span></button>
        </div>
      </div>}
    </div>

    <div className="p-card p-tax-impact">
      <div className="p-tax-eyebrow">CÓMO TE CAMBIA LA GANANCIA</div>
      {period&&<div className="p-sub" style={{marginTop:4}}>Últimos 30 días · {period.orders.toLocaleString('es-AR')} {period.orders===1?'orden':'órdenes'} · facturaste {money(period.revenue)}</div>}
      {regime==='nose'||!plan?<p className="p-sub" style={{marginTop:18}}>Elegí cómo estás inscripto (o buscalo en ARCA) y acá ves al instante cuánto te queda de verdad.</p>:<>
        {preview&&period?<>
          <div className="p-tax-impBig"><s>{money(period.profit)}</s><span style={{color:'var(--dim)'}}>→</span><b className={preview.after<0?'p-neg':'p-pos'}>{money(preview.after)}</b></div>
          <div className="p-sub">Ganancia real con tus impuestos</div>
          <ul className="p-tax-lines">
            {preview.lines.map(line=><li key={line.key}><span>{line.key==='iibb'?`${LINE_TEXT.iibb[0]} (${pctShort(riValid?riRate:0)})`:LINE_TEXT[line.key][0]}<br/><small className="p-tax-mini">{LINE_TEXT[line.key][1]}</small></span><b>−{money(line.amount)}</b></li>)}
            <li className="p-tax-total">Total de impuestos en 30 días <b>−{money(preview.total)}</b></li>
          </ul>
          <div className="p-tax-kv">
            <div><small>Ganancia por venta</small><b>{preview.perSaleBefore===null?'—':money(preview.perSaleBefore)}</b> <span className="p-tax-mini">→</span> <b className={preview.perSaleAfter!==null&&preview.perSaleAfter<0?'p-neg':undefined}>{preview.perSaleAfter===null?'—':money(preview.perSaleAfter)}</b></div>
            <div><small>Margen real</small><b>{preview.marginBefore===null?'—':pct1(preview.marginBefore)}</b> <span className="p-tax-mini">→</span> <b className={preview.marginAfter!==null&&preview.marginAfter<0?'p-neg':undefined}>{preview.marginAfter===null?'—':pct1(preview.marginAfter)}</b></div>
          </div>
        </>:<p className="p-sub" style={{marginTop:18}}>Cuando tengas ventas en los últimos 30 días, acá ves cuánto te cambia la ganancia.</p>}
        <div className="p-tax-mini" style={{marginBottom:12}}>
          {plan.perSalePercent>0?`Por cada venta se descuenta ${pctShort(Math.round(plan.perSalePercent*100)/100)}.`:'No se descuenta nada por venta y Calidad de datos deja de pedirte que confirmes tus impuestos.'}
          {regime==='mono'&&plan.cuota+plan.iibbMonthly>0?' La cuota se suma a tus gastos fijos del mes.':''}
        </div>
        <button type="button" className="p-btn p-primary" style={{width:'100%'}} disabled={!canSave} onClick={()=>void save()}>{saving?'Guardando…':`Guardar y recalcular ${since==='todo'?'todo el historial':'desde hoy'}`}</button>
        {!settings.ready&&<p className="p-tax-error">Primero terminá de configurar tu tienda en Configuración.</p>}
        {result&&<div className={result.ok?'p-tax-ok':'p-tax-error'} role="status" style={{marginTop:12}}>{result.ok&&<span aria-hidden="true">✓</span>}<span>{result.message}</span></div>}
      </>}
      <p className="p-tax-foot">Las tasas de cada provincia son valores de referencia para comercio: pueden ser otras según tu actividad y lo que facturás. Revisalas con tu contador: Rentia no reemplaza a tu contador.</p>
    </div>
  </div>;
}
