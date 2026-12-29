// Días hábiles de Argentina: de lunes a viernes, sin los feriados nacionales (ley 27.399). Los puentes
// turísticos los fija el gobierno cada año y no se cuentan acá.
const DAY=86_400_000;
const at=(day:string)=>Date.parse(`${day}T00:00:00Z`);
const iso=(time:number)=>new Date(time).toISOString().slice(0,10);
export const shiftDay=(day:string,days:number)=>iso(at(day)+days*DAY);

// Domingo de Pascua (algoritmo de Meeus).
function easter(year:number) {
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,g=Math.floor((8*b+13)/25),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  const month=Math.floor((h+l-7*m+114)/31),date=(h+l-7*m+114)%31+1;
  return `${year}-${String(month).padStart(2,'0')}-${String(date).padStart(2,'0')}`;
}
// Los trasladables que caen martes o miércoles pasan al lunes anterior; jueves o viernes, al lunes siguiente.
function moved(day:string) {
  const weekday=new Date(at(day)).getUTCDay();
  return weekday===2||weekday===3?shiftDay(day,1-weekday):weekday===4||weekday===5?shiftDay(day,8-weekday):day;
}
const cache=new Map<number,Set<string>>();
export function holidays(year:number) {
  let found=cache.get(year);
  if(!found) {
    const pascua=easter(year);
    found=new Set([...['01-01','03-24','04-02','05-01','05-25','06-20','07-09','12-08','12-25'].map(day=>`${year}-${day}`),shiftDay(pascua,-48),shiftDay(pascua,-47),shiftDay(pascua,-2),...['06-17','08-17','10-12','11-20'].map(day=>moved(`${year}-${day}`))]);
    cache.set(year,found);
  }
  return found;
}
export function isBusinessDay(day:string) {
  const weekday=new Date(at(day)).getUTCDay();
  return weekday!==0&&weekday!==6&&!holidays(Number(day.slice(0,4))).has(day);
}
// El día límite: tantos días hábiles después. Con 0, el mismo día o el próximo hábil.
export function addBusinessDays(day:string,count:number) {
  let result=day,left=count;
  while(left>0||!isBusinessDay(result)){result=shiftDay(result,1);if(isBusinessDay(result))left--;}
  return result;
}
