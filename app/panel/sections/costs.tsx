'use client';

import { useContext } from 'react';
import { PhysicalStores, ExchangeRateSettings, AccessContext, usePreferences, useMoney } from '../shared';

export function ExternalRevenueSection({onChanged}:{onChanged:()=>Promise<unknown>}) {
  return <PhysicalStores onChanged={onChanged} money={useMoney()} canManage={useContext(AccessContext)}/>;
}

export function ExchangeRateSection({onChanged}:{onChanged:()=>Promise<unknown>}) {
  const {refreshRates}=usePreferences();
  return <ExchangeRateSettings onChanged={onChanged} onRatesChanged={refreshRates}/>;
}
