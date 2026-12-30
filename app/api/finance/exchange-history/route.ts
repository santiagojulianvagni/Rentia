import { NextResponse } from 'next/server';
import { rateHouses, type MarketType } from '../../../../lib/exchange-rates';
import { argentinaDay } from '../../../../lib/local-date';
import { housePoints } from '../../../../server/exchange-history';
import { route } from '../../../../server/http/route';

// Un año de precios de un dólar. Si la fuente está caída, salen los que ya están guardados.
const day=(ago:number)=>argentinaDay(new Date(Date.now()-ago*86_400_000).toISOString());
export const GET=route({},async({request})=>{
  const type=new URL(request.url).searchParams.get('type')||'official';
  if(!Object.hasOwn(rateHouses,type))return NextResponse.json({error:'invalid_reference'},{status:400});
  const from=day(372),history=(await housePoints(rateHouses[type as MarketType]).catch(()=>[])).filter(point=>point.date>=from);
  if(!history.length)return NextResponse.json({error:'history_unavailable',history:[]},{status:503});
  return NextResponse.json({history,late:history[history.length-1].date<day(5)},{headers:{'cache-control':'private, max-age=300'}});
});
