'use client';

// Aviso de algo que no cargó, con el botón para volver a pedirlo.
export default function RetryNotice({title,text,onRetry}:{title:string;text?:string;onRetry:()=>void}) {
  return <div className="p-notice p-warning" role="alert"><div><b>{title}</b>{text&&<p>{text}</p>}</div><button type="button" className="p-btn p-small" onClick={onRetry}>Reintentar</button></div>;
}
