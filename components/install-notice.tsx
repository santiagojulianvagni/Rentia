'use client';

import { useEffect, useState } from 'react';

// Aviso en el registro y el ingreso cuando la persona viene de instalar Rentia desde la
// tienda de apps de Tiendanube o Shopify: su tienda queda en espera y, al ingresar, la persona
// confirma que la conecta a su cuenta. El nombre de la tienda sale solo del servidor (de la
// instalación en espera): nunca de la dirección, donde cualquiera podría escribir otro texto.
export default function InstallNotice({signIn=false}:{signIn?:boolean}) {
  const [store,setStore]=useState<string|null>(null);
  const [alreadyConnected,setAlreadyConnected]=useState(false);
  const [logo,setLogo]=useState('/brands/tiendanube-icon.png');
  useEffect(()=>{
    // Reinstalación de una tienda que ya tiene cuenta en Rentia: la conexión ya está renovada.
    const params=new URLSearchParams(window.location.search);
    if (params.get('shopify')==='conectada') { void Promise.resolve().then(()=>{ setLogo('/brands/shopify.svg'); setAlreadyConnected(true); setStore(''); }); return; }
    if (params.get('tiendanube')==='conectada') { void Promise.resolve().then(()=>{ setAlreadyConnected(true); setStore(''); }); return; }
    fetch('/api/integrations/tiendanube/claim',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{pending?:boolean;storeName?:string|null;provider?:string}>:null)
      .then(data=>{ if(data?.pending){ if(data.provider==='shopify') setLogo('/brands/shopify.svg'); setStore(data.storeName||''); } }).catch(()=>undefined);
  },[]);
  if(store===null)return null;
  const name=store?<b>{store}</b>:'tu tienda';
  if(alreadyConnected)return <div className="authInstall" role="status"><img src={logo} alt=""/><p>Rentia ya está conectada a {name}. Ingresá con tu cuenta de Rentia para verla.</p></div>;
  return <div className="authInstall" role="status"><img src={logo} alt=""/><p>{signIn?<>Ingresá a tu cuenta de Rentia para conectar {name}.</>:<>Instalaste Rentia en {name}. Creá tu cuenta (o ingresá si ya tenés una) para conectarla.</>}</p></div>;
}
