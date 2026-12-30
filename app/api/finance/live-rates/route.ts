import { NextResponse } from 'next/server';
import { route } from '../../../../server/http/route';
import { rateWeekAgo, storeRates } from '../../../../server/store-rate';

export const GET=route({},async({user})=>{
  try {
    const live=await storeRates(user.id);
    return NextResponse.json({...live,weekAgo:await rateWeekAgo(live).catch(()=>null)},{headers:{'cache-control':'private, no-store'}});
  }catch(error){
    console.error('Live rates failed',error);
    return NextResponse.json({error:'rates_unavailable'},{status:503});
  }
});
