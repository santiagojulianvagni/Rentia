'use client';

import { useContext } from 'react';
import { OwnChannels, ExchangeRateSettings, AccessContext, usePreferences, useMoney, type Dashboard } from '../shared';

export function OwnChannelsSection({dashboard,query,onChanged}:{dashboard:Dashboard|null;query:string;onChanged:()=>Promise<unknown>}) {
  return <OwnChannels query={query} totals={dashboard?.channels||null} allRevenue={dashboard?.metrics.totalRevenue||0} onChanged={onChanged} money={useMoney()} canManage={useContext(AccessContext)}/>;
}

export function ExchangeRateSection({onChanged}:{onChanged:()=>Promise<unknown>}) {
  const {refreshRates}=usePreferences();
  return <ExchangeRateSettings onChanged={onChanged} onRatesChanged={refreshRates}/>;
}
