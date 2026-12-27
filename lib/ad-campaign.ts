// Campaña nueva del lanzador y cuándo empiezan los anuncios. Cálculo puro. La campaña nace pausada: no gasta hasta
// que la active una persona o llegue el día que eligió.
export type AdPixel={id:string;name:string;lastFired:string|null};
export type Gender='all'|'women'|'men';
export type NewCampaign={name:string;dailyBudget:number;country:string;pixelId:string;gender:Gender;ageMin:number;ageMax:number};
export type CampaignOptions={pixels:AdPixel[];minimum:number|null};
// paused: pausados; campaign: prendidos adentro de la campaña nueva, que está pausada; date: empiezan solos ese día.
export type LaunchStart={mode:'paused'}|{mode:'campaign'}|{mode:'date';at:string};

export const COUNTRIES:[string,string][]=[['AR','Argentina'],['UY','Uruguay'],['CL','Chile'],['PY','Paraguay'],['BO','Bolivia'],['PE','Perú'],['CO','Colombia'],['MX','México'],['BR','Brasil'],['US','Estados Unidos']];
export const AGES=[18,21,25,30,35,40,45,50,55,60,65];
export const NO_CAMPAIGN:NewCampaign={name:'',dailyBudget:0,country:'AR',pixelId:'',gender:'all',ageMin:18,ageMax:65};

// Meta trabaja en la unidad más chica de cada moneda (centavos), salvo en las que no usan centavos.
const WHOLE=new Set(['CLP','COP','CRC','HUF','ISK','IDR','JPY','KRW','PYG','TWD','VND']);
export const minorUnits=(currency:string)=>WHOLE.has(currency)?1:100;

// Con qué presupuesto se empieza, si la persona no toca nada.
const START:Record<string,number>={ARS:20_000,BRL:80,MXN:300,USD:15,UYU:600,CLP:14_000,COP:60_000,PEN:55};
export const firstBudget=(currency:string,minimum:number|null)=>Math.max(START[currency]||(minimum||1)*5,Math.ceil(minimum||0));

// Sin elegir edad ni sexo, Meta busca solo a quién mostrarle los anuncios: es lo que mejor le funciona.
export const openAudience=({gender,ageMin,ageMax}:NewCampaign)=>gender==='all'&&ageMin===18&&ageMax===65;

export type CampaignProblem='name'|'budget'|'pixel'|'age';
export function campaignProblems(campaign:NewCampaign,minimum:number|null=null):CampaignProblem[] {
  const problems:CampaignProblem[]=[];
  if(!campaign.name.trim()||campaign.name.length>100)problems.push('name');
  if(!(campaign.dailyBudget>=1)||campaign.dailyBudget>100_000_000||minimum!==null&&campaign.dailyBudget<minimum)problems.push('budget');
  if(!/^\d{1,30}$/.test(campaign.pixelId))problems.push('pixel');
  if(campaign.ageMin>campaign.ageMax)problems.push('age');
  return problems;
}
export const CAMPAIGN_PROBLEM:Record<CampaignProblem,string>={
  name:'Ponele un nombre a la campaña.',budget:'Revisá el presupuesto por día.',
  pixel:'Elegí con qué píxel de Meta se miden las ventas.',age:'La edad máxima tiene que ser mayor que la mínima.',
};
// Cuántas ventas por día hacen falta para que ese presupuesto no pierda plata.
export const salesToCover=(dailyBudget:number,perSale:number|null)=>perSale&&perSale>0&&dailyBudget>0?Math.ceil(dailyBudget/perSale):null;

// Empezar «un día y hora»: con tiempo para que Meta los revise antes.
const MINUTE=60_000,DAY=1440*MINUTE;
export function startProblem(at:string,now=Date.now(),margin=30*MINUTE):string|null {
  const time=Date.parse(at);
  if(Number.isNaN(time))return 'Elegí el día y la hora.';
  if(time<now+margin)return 'Elegí un horario que empiece dentro de media hora o más tarde.';
  if(time>now+180*DAY)return 'Elegí una fecha dentro de los próximos seis meses.';
  return null;
}
// La hora que guardó Meta tiene que ser la pedida: si no coincide, no se prende nada.
export const sameMoment=(a:string,b:string)=>Math.abs(Date.parse(a)-Date.parse(b))<=MINUTE;
