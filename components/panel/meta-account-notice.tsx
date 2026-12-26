'use client';

import { ExternalLink, TriangleAlert } from 'lucide-react';
import { metaAccountProblem, type MetaAccountState } from '../../lib/meta-account-status';

// Aviso de que Meta frenó la cuenta (falta de pago, inhabilitada…). Se resuelve en Meta, no en Rentia.
export default function MetaAccountNotice({account}:{account:MetaAccountState|null|undefined}) {
  const problem=metaAccountProblem(account);
  if(!problem)return null;
  return <div className={`p-notice p-metaStop p-${problem.kind}`} role="alert"><TriangleAlert className="p-i" aria-hidden="true"/><div><b>{problem.title}</b><p>{problem.detail}</p></div><a className="p-btn p-small" href={problem.url} target="_blank" rel="noopener noreferrer">Resolver en Meta <ExternalLink className="p-i" aria-hidden="true"/></a></div>;
}
