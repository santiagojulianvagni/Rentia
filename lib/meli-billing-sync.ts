import {claimImportJob,checkpointImportJob,releaseImportJob} from '../db/database';
import {billingState,finishBillingGeneration,saveBillingPage,saveInvoiceDetail,saveInvoicePeriods,savedInvoices} from '../db/meli-billing';
import {getMeliCredentials} from '../db/mercadolibre';
import {invoicesToRead,readInvoicePeriods,readInvoiceSummary,readPerceptions,type InvoicePeriod} from './meli-invoices';
import {MeliClient,MeliError} from './mercadolibre-sync';
import {meliId,meliRecord} from './mercadolibre-data';
import {billingJob,billingPaused,billingPeriod,billingRetrySeconds,newBillingProgress,normalizeBillingEntry,readBillingProgress,type BillingGroup} from './meli-billing-data';

const PAGE=500;
const codeOf=(error:unknown)=>error instanceof MeliError?error.code:error instanceof Error&&/^mercadolibre_[a-z_]+$/.test(error.message)?error.message:'mercadolibre_billing_unavailable';
const retryAt=(code:string,error:unknown)=>Date.now()+billingRetrySeconds(code,error instanceof MeliError?error.retrySeconds:60)*1000;

// Los cargos uno por uno de un período: facturas y, después, notas de crédito.
export async function reconcileMeliBilling(userId:string,group:BillingGroup,period:string,force=false,budgetMs=18_000) {
  const credentials=await getMeliCredentials(userId);
  if(!credentials)return {connected:false};
  const seller=credentials.external_store_id,job=billingJob(group,period);
  const existing=(await billingState(userId,seller,group,period)).progress;
  if(billingPaused(existing,credentials.connected_at,force))return {pending:true,error:existing!.error,retryAt:existing!.retryAt};
  // Reports are fiscal data, not a realtime order feed. Even a manual refresh
  // cannot hammer the same completed period; normal reads reuse a 12h cache.
  if(existing?.completedAt&&Date.now()-Date.parse(existing.completedAt)<(force?5*60_000:12*3600_000))return {pending:false,cached:true};
  const lease=await claimImportJob(userId,job,JSON.stringify(newBillingProgress(seller)),60_000);
  if(!lease)return {pending:true,busy:true};
  let state=readBillingProgress(lease.stateJson,seller)||newBillingProgress(seller);
  if(state.document===2)state=newBillingProgress(seller,state.completedAt);
  const client=new MeliClient(userId,seller,Date.now()+budgetMs);
  try {
    await checkpointImportJob(userId,job,lease.token,JSON.stringify(state),false,60_000);
    for(let batch=0;batch<6&&state.document<2&&Date.now()<client.deadline-1500;batch++) {
      const documentType=state.document===0?'BILL':'CREDIT_NOTE';
      const params=new URLSearchParams({group,document_type:documentType,limit:String(PAGE),from_id:state.cursor,sort_by:'ID',order_by:'ASC'});
      const response=meliRecord(await client.get(`/billing/integration/periods/key/${period}/group/${group}/details?${params}`));
      if(!Array.isArray(response.results)||(response.errors!==undefined&&response.errors!==null&&(!Array.isArray(response.errors)||response.errors.length>0))||response.results.length>PAGE)throw new MeliError('mercadolibre_invalid_billing_response',300);
      const entries=response.results.map(value=>normalizeBillingEntry(value,documentType));
      if(entries.length) {
        const cursor=meliId(response.last_id);
        if(BigInt(cursor)<=BigInt(state.cursor)||entries.some(entry=>BigInt(entry.id)>BigInt(cursor)))throw new MeliError('mercadolibre_invalid_billing_response',300);
        await saveBillingPage(userId,seller,group,period,lease.token,state.generation,entries);
        // Si ya vinieron todos, se ahorra el pedido que solo confirma que no hay más: Mercado Libre acepta 5 por minuto.
        const all=state.cursor==='0'&&Number(response.total)===entries.length;
        state.cursor=cursor;
        if(all){state.document++;state.cursor='0';}
      }else{state.document++;state.cursor='0';}
      state.error=null;state.retryAt=0;
      if(state.document===2) {
        await finishBillingGeneration(userId,seller,group,period,lease.token,state.generation);
        state.completedAt=new Date().toISOString();
      }
      await checkpointImportJob(userId,job,lease.token,JSON.stringify(state),false,60_000);
    }
  }catch(error) {
    // Se acabó el tiempo de esta tanda: sigue en la próxima, sin pausa.
    const code=codeOf(error),yielded=code==='mercadolibre_batch_yield';
    state.error=yielded?null:code;state.retryAt=yielded?0:retryAt(code,error);
    await checkpointImportJob(userId,job,lease.token,JSON.stringify(state),false,60_000);
  }finally{await releaseImportJob(userId,job,lease.token);}
  return {pending:state.document<2,error:state.error,retryAt:state.retryAt};
}

const INVOICES_JOB='mercadolibre_invoices';
const FRESH_MS=12*3600_000;
// Mercado Libre puede no dar el resumen de un período y sí los cargos, o los de otro período: lo que falla queda para el
// final y no frena al resto. Tras unas vueltas se da por leído, y lo que falte se vuelve a pedir en la próxima lectura.
// El límite por minuto se espera siempre; si está saturado, se espera hasta tres veces por período y después se saltea.
const LIMIT='mercadolibre_rate_limit',BUSY='mercadolibre_billing_busy',BUSY_TRIES=3;
const SKIPPABLE=new Set([BUSY,'mercadolibre_api_unavailable','mercadolibre_invalid_api_request','mercadolibre_invalid_api_response','mercadolibre_invalid_billing_response','mercadolibre_partial_report','mercadolibre_resource_unavailable']);
const PASS_RETRY_SECONDS=15*60,MAX_PASSES=4,STOP_AFTER=2;
type QueuedInvoice={group:BillingGroup;period:string;charges?:boolean;summary?:boolean;tried?:boolean;busy?:number};
type InvoicesState={version:1;sellerId:string;queue:QueuedInvoice[]|null;passes?:number;advanced?:boolean;failed?:{charges:number;summary:number};completedAt:string|null;previousAt:string|null;error:string|null;retryAt:number};
const freshState=(sellerId:string,previousAt:string|null=null):InvoicesState=>({version:1,sellerId,queue:null,completedAt:null,previousAt,error:null,retryAt:0});
export function readInvoicesState(value:string|null|undefined,sellerId:string):InvoicesState|null {
  try{const state=JSON.parse(value||'null');return state?.version===1&&state.sellerId===sellerId&&Number.isFinite(state.retryAt)?state:null;}catch{return null;}
}
export type ChargesSync={connected:boolean;pending:boolean;error:string|null;retryAt:number};

// Sin paginar llegan los últimos 6 períodos, como en la guía. Se pagina solo para los 6 anteriores: si esa parte falla,
// alcanza con los recientes. Una vez guardados no se vuelven a pedir.
async function listInvoicePeriods(client:MeliClient,group:BillingGroup,older:boolean):Promise<InvoicePeriod[]> {
  const read=async(paging:Record<string,string>={})=>readInvoicePeriods(await client.get(`/billing/integration/monthly/periods?${new URLSearchParams({group,document_type:'BILL',...paging})}`),group);
  const recent=await read();
  if(!older||recent.length<6)return recent;
  try{
    const known=new Set(recent.map(row=>row.period));
    return [...recent,...(await read({offset:'6',limit:'6'})).filter(row=>!known.has(row.period))];
  }catch(error){if(error instanceof MeliError&&['mercadolibre_resource_unavailable','mercadolibre_invalid_api_request'].includes(error.code))return recent;throw error;}
}

/** La factura de cada período con sus cargos y percepciones. Mercado Libre la recalcula una vez por día: se relee cada 12 horas. */
export async function syncMeliCharges(userId:string,force=false,budgetMs=30_000):Promise<ChargesSync> {
  const credentials=await getMeliCredentials(userId);
  if(!credentials)return {connected:false,pending:false,error:null,retryAt:0};
  const seller=credentials.external_store_id,lease=await claimImportJob(userId,INVOICES_JOB,JSON.stringify(freshState(seller)),90_000);
  if(!lease)return {connected:true,pending:true,error:null,retryAt:Date.now()+10_000};
  let state=readInvoicesState(lease.stateJson,seller)||freshState(seller);
  const save=()=>checkpointImportJob(userId,INVOICES_JOB,lease.token,JSON.stringify(state),false,90_000);
  try {
    if(billingPaused(state,credentials.connected_at,force))return {connected:true,pending:true,error:state.error,retryAt:state.retryAt};
    if(state.completedAt) {
      if(Date.now()-Date.parse(state.completedAt)<(force?5*60_000:FRESH_MS))return {connected:true,pending:false,error:null,retryAt:0};
      state=freshState(seller,state.completedAt);
    }
    const deadline=Date.now()+budgetMs,client=new MeliClient(userId,seller,deadline);
    try {
      if(!state.queue) {
        const listed:InvoicePeriod[]=[],saved=await savedInvoices(userId,seller);
        for(const group of ['ML','MP'] as const) {
          try{listed.push(...await listInvoicePeriods(client,group,saved.filter(row=>row.group===group).length<=6));}
          // La de Mercado Pago solo existe si cobra por fuera de Mercado Libre.
          catch(error){if(group==='ML'||!(error instanceof MeliError)||!['mercadolibre_resource_unavailable','mercadolibre_permission_missing','mercadolibre_invalid_api_request'].includes(error.code))throw error;}
        }
        const valid=listed.filter(row=>{try{billingPeriod(row.period);return true;}catch{return false;}});
        state.queue=invoicesToRead(valid,saved,Date.now()).map(({group,period})=>({group,period}));
        await saveInvoicePeriods(userId,seller,lease.token,valid);await save();
      }
      while(state.queue.length&&Date.now()<deadline-4000) {
        const failed=state.failed||={charges:0,summary:0},item:QueuedInvoice|undefined=state.queue.find(row=>!row.tried);
        if(!item)break;
        const {group,period}=item;
        // Si dos períodos seguidos no lo dan, no se insiste con los demás en esta vuelta.
        const attempt=async(part:'charges'|'summary',run:()=>Promise<void>)=>{
          if(item[part]||failed[part]>=STOP_AFTER)return;
          try{await run();item[part]=true;item.busy=0;failed[part]=0;state.advanced=true;}
          catch(error) {
            const code=codeOf(error);
            if(!SKIPPABLE.has(code))throw error;
            if(code===BUSY&&(item.busy=(item.busy||0)+1)<BUSY_TRIES)throw error;
            item.busy=0;failed[part]++;state.error=code;
          }
        };
        await attempt('charges',async()=>{
          let charges=await reconcileMeliBilling(userId,group,period,force,Math.max(3000,deadline-Date.now()));
          while(charges.pending&&!charges.error&&!('busy' in charges)&&Date.now()<deadline-4000)charges=await reconcileMeliBilling(userId,group,period,force,Math.max(3000,deadline-Date.now()));
          if('error' in charges&&charges.error)throw new MeliError(charges.error,Math.max(30,Math.ceil(((charges.retryAt||0)-Date.now())/1000)));
          if(charges.pending)throw new MeliError('mercadolibre_batch_yield',0);
        });
        await attempt('summary',async()=>{
          let summary:unknown,perceptions:ReturnType<typeof readPerceptions>=[];
          try{summary=await client.get(`/billing/integration/periods/key/${period}/summary/details?${new URLSearchParams({group,document_type:'BILL'})}`);}
          // Un período sin factura no tiene resumen que esperar.
          catch(error){if(error instanceof MeliError&&error.code==='mercadolibre_resource_unavailable')return;throw error;}
          const detail=readInvoiceSummary(summary,perceptions);
          await saveInvoiceDetail(userId,seller,lease.token,group,period,detail);
          // El detalle de las percepciones solo se pide si hubo: el total ya quedó guardado.
          if(!detail.perceptionsTotal)return;
          try{perceptions=readPerceptions(await client.get(`/billing/integration/periods/key/${period}/perceptions/summary?${new URLSearchParams({group})}`));}
          // En otro país la consulta no existe.
          catch(error){if(error instanceof MeliError&&['mercadolibre_resource_unavailable','mercadolibre_invalid_api_request'].includes(error.code))return;throw error;}
          await saveInvoiceDetail(userId,seller,lease.token,group,period,readInvoiceSummary(summary,perceptions));
        });
        if(item.charges&&item.summary)state.queue=state.queue.filter((row:QueuedInvoice)=>row!==item);else item.tried=true;
        await save();
      }
      if(!state.queue.length||state.queue.every(row=>row.tried)&&!state.advanced&&(state.passes||0)+1>=MAX_PASSES){state.completedAt=new Date().toISOString();state.error=null;state.retryAt=0;}
      else if(state.queue.every(row=>row.tried)) {
        // Una vuelta que trajo algo no cuenta como intento perdido.
        state.passes=state.advanced?0:(state.passes||0)+1;state.advanced=false;state.failed={charges:0,summary:0};state.retryAt=Date.now()+PASS_RETRY_SECONDS*1000;
        for(const row of state.queue)row.tried=false;
      }else{state.error=null;state.retryAt=0;}
    }catch(error) {
      // El límite por minuto no es una falla: se sigue donde quedó cuando pasa.
      const code=codeOf(error),yielded=code==='mercadolibre_batch_yield';
      state.error=yielded||code===LIMIT||code===BUSY?null:code;state.retryAt=yielded?0:code===LIMIT||code===BUSY?Math.max(Date.now()+61_000,retryAt(code,error)):retryAt(code,error);
    }
    await save();
    return {connected:true,pending:!state.completedAt,error:state.error,retryAt:state.retryAt};
  }finally{await releaseImportJob(userId,INVOICES_JOB,lease.token);}
}
