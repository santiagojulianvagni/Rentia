import {ARG_CITIES, matchCity, matchProvince, normalize} from './argentina-map';
import {ARG_PLACES} from './argentina-places';

// Ubica en el mapa la ciudad que escribió el comprador: primero las más pobladas y después todas las localidades del
// país. Acepta abreviaturas ("Gral. Roca", "Sta. Rosa"), la provincia pegada al nombre y una letra de más o de menos.
export type Place={name:string;province:string;lat:number;lon:number};

let index:Map<string,Map<string,Place>>|null=null;
function places() {
  if(index)return index;
  index=new Map();
  for(const [province,list] of Object.entries(ARG_PLACES)) {
    const names=new Map<string,Place>();
    for(const row of list.split(';')){const [name,lat,lon]=row.split('|');names.set(normalize(name),{name,province,lat:Number(lat),lon:Number(lon)});}
    index.set(province,names);
  }
  for(const city of ARG_CITIES)for(const label of [city.name,...(city.aliases||[])])index.get(city.province)?.set(normalize(label),{name:city.name,province:city.province,lat:city.lat,lon:city.lon});
  return index;
}

const SHORT:Record<string,string>={gral:'general',gdor:'gobernador',gob:'gobernador',cnel:'coronel',cte:'comandante',pte:'presidente',pdte:'presidente',ing:'ingeniero',alte:'almirante',sta:'santa',sto:'santo',s:'san',va:'villa',vla:'villa',pto:'puerto',tte:'teniente',cap:'capitan',dr:'doctor',est:'estacion',col:'colonia',bs:'buenos',as:'aires'};
const DROP=/^(barrio|bo|b|loc|localidad|localidad de|ciudad|ciudad de|partido de|pdo|departamento|dpto) /;

// ¿Se pasa de una palabra a la otra con un solo cambio (una letra de más, de menos, distinta o dos dadas vuelta)?
export function oneTypo(a:string,b:string) {
  if(Math.abs(a.length-b.length)>1||a===b)return a===b;
  let start=0;while(start<a.length&&a[start]===b[start])start++;
  let endA=a.length,endB=b.length;while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const left=endA-start,right=endB-start;
  return left<=1&&right<=1||left===2&&right===2&&a[start]===b[start+1]&&a[start+1]===b[start];
}

function spellings(text:string,province:string|null) {
  const list=new Set<string>();
  for(const part of [text,text.replace(/\([^)]*\)/g,' '),text.split(/[,;(/–]| - /)[0]]) {
    let key=normalize(part);
    for(let turn=0;turn<2;turn++) {
      if(key)list.add(key);
      const full=key.split(' ').map(word=>SHORT[word]||word).join(' ');
      list.add(full);list.add(full.replace(DROP,''));
      key=full.replace(DROP,'').replace(/ \d{4}$/,'').replace(/ argentina$/,'');
      // "Cosquín Córdoba": la provincia escrita al final.
      if(province){const words=key.split(' ');for(let cut=1;cut<words.length;cut++)if(matchProvince(words.slice(cut).join(' '))===province){key=words.slice(0,cut).join(' ');break;}}
    }
  }
  list.delete('');
  return [...list];
}

export function findPlace(city:string,provinceId?:string):Place|null {
  const direct=matchCity(city,provinceId);
  if(direct)return direct;
  const province=provinceId??matchProvince(city),keys=spellings(city,province);
  for(const key of keys){const hit=matchCity(key,province??undefined);if(hit)return hit;}
  const all=places();
  if(!province) {
    // Sin provincia, solo si hay una sola localidad con ese nombre en todo el país.
    for(const key of keys){const hits=[...all.values()].flatMap(names=>names.get(key)||[]);if(hits.length===1)return hits[0];}
    return null;
  }
  const names=all.get(province);
  if(!names)return null;
  for(const key of keys){const hit=names.get(key);if(hit)return hit;}
  for(const key of keys) {
    if(key.length<6)continue;
    const near=new Map([...names].filter(([name])=>oneTypo(name,key)).map(([,place])=>[place.name,place]));
    if(near.size===1)return [...near.values()][0];
  }
  return null;
}
