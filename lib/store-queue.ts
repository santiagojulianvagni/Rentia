// Fila de tiendas para actualizar con un tope de tiempo. Avanza de a varias a la vez y nunca arranca una
// tienda nueva con el tiempo vencido: las que quedan las toma la tanda siguiente.
// Cómo quedó la tienda: al día, con más para traer ahora mismo, o para otra tanda (otra lectura en curso o una pausa).
// Un número es la hora en que se puede seguir: el canal acepta pocos pedidos por minuto y la tienda vuelve a la fila.
export type StoreOutcome='done'|'more'|'later'|number;
export type StoreJob={channel:string;userId:string;run:()=>Promise<StoreOutcome>};
export type QueueResult={updated:number;failed:number;unfinished:number;left:number;channels:Record<string,{updated:number;failed:number}>;errors:Array<{channel:string;userId:string;error:string}>};

export async function runStoreQueue(channels:StoreJob[][],{budgetMs,parallel,rounds=5}:{budgetMs:number;parallel:number;rounds?:number}):Promise<QueueResult> {
  const deadline=Date.now()+budgetMs;
  // Un turno por canal, así ninguno espera a que termine otro.
  const queue:Array<{job:StoreJob;round:number;from?:number}>=[];
  for(let index=0;index<Math.max(0,...channels.map(list=>list.length));index++)for(const list of channels)if(list[index])queue.push({job:list[index],round:1});
  const result:QueueResult={updated:0,failed:0,unfinished:0,left:0,channels:{},errors:[]};
  const worker=async()=>{
    while(queue.length&&Date.now()<deadline) {
      const ready=queue.findIndex(row=>(row.from||0)<=Date.now());
      if(ready<0) {
        const next=Math.min(...queue.map(row=>row.from||0));
        if(next>=deadline)break;
        await new Promise(resolve=>setTimeout(resolve,Math.max(1,next-Date.now())));
        continue;
      }
      const [{job,round}]=queue.splice(ready,1),count=result.channels[job.channel]??={updated:0,failed:0};
      try {
        const outcome=await job.run();
        // A una tienda con mucho para traer se le da otra vuelta, pero después de las demás.
        if(typeof outcome==='number')queue.push({job,round,from:outcome});
        else if(outcome==='more'&&round<rounds)queue.push({job,round:round+1});
        else if(outcome==='done'){result.updated++;count.updated++;}
        else result.unfinished++;
      } catch(error) {
        result.failed++;count.failed++;
        if(result.errors.length<20)result.errors.push({channel:job.channel,userId:job.userId,error:(error instanceof Error?error.message:String(error)).slice(0,200)});
      }
    }
  };
  await Promise.all(Array.from({length:Math.max(1,parallel)},worker));
  result.left=queue.length;
  return result;
}
