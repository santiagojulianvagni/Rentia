import { NextResponse } from 'next/server';
import { assistantMonth, listAdminLog, listConnections, listErrorsSince } from '../../../../db/admin';
import { connectionIssue } from '../../../../lib/admin-health';
import { monthlyBudgetMicros } from '../../../../lib/assistant-limits';
import { argentinaMonth } from '../../../../lib/local-date';
import { isTestAccount } from '../../../../lib/test-accounts';
import { rentiaOwner } from '../../../../server/rentia-owner';

const ERROR_DAYS=7;

// Estado de Rentia (conexiones con problemas, errores y gasto de Renti) y registro de cambios: solo los dueños.
export async function GET() {
  const viewer=await rentiaOwner();
  if (!viewer) return NextResponse.json({error:'forbidden'},{status:403});
  const month=argentinaMonth(new Date().toISOString());
  const [rows,errors,assistant,log]=await Promise.all([listConnections(),listErrorsSince(new Date(Date.now()-ERROR_DAYS*86400000).toISOString()),assistantMonth(month),listAdminLog()]);
  const connections=rows.flatMap(row=>{
    const issue=connectionIssue(row);
    return issue?[{user_id:row.user_id,provider:row.provider,store_name:row.store_name,email:row.email,is_test:isTestAccount(row),...issue}]:[];
  }).sort((a,b)=>Number(b.level==='red')-Number(a.level==='red'));
  return NextResponse.json({
    connections,connected:rows.length,errors,
    assistant:{month,...assistant,budget:monthlyBudgetMicros(process.env.RENTIA_AI_MONTHLY_BUDGET_USD)/1_000_000},
    log:log.map(({actor,...item})=>({...item,by:actor===viewer?'vos':actor})),
  },{headers:{'cache-control':'no-store'}});
}
