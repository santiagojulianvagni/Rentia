'use client';

import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';

// Tabla ancha que en el celular se ve como tarjetas (una por fila, con el nombre de cada dato al lado),
// en vez de obligar a deslizar de costado. El nombre sale del encabezado de su columna, así las columnas
// que aparecen o no según la cuenta quedan siempre bien. Un <th data-label="…"> manda sobre su texto.
// Con muchas filas, en el celular se ven las primeras 10 y un botón para ver el resto.
// El estilo está en app/panel/area-celular.css: en la compu la tabla no cambia.
const FIRST_ROWS=10;
const headLabel=(cell:HTMLTableCellElement)=>cell.dataset.label??(cell.textContent||'').trim();

export default function CardTable({className='',children,...props}:ComponentPropsWithoutRef<'div'>) {
  const ref=useRef<HTMLDivElement>(null);
  const [rows,setRows]=useState(0);
  const [all,setAll]=useState(false);
  // Las filas y columnas pueden cambiar cada vez que cambia el contenido. Solo escribe lo que cambió.
  useEffect(()=>{
    const table=ref.current?.querySelector('table');
    if(!table)return;
    const labels=[...(table.tHead?.rows[0]?.cells||[])].map(headLabel);
    let count=0;
    for(const body of table.tBodies)for(const row of body.rows){
      count++;
      [...row.cells].forEach((cell,index)=>{
        const label=cell.colSpan>1?'':labels[index]||'';
        if((cell.getAttribute('data-label')||'')!==label){if(label)cell.setAttribute('data-label',label);else cell.removeAttribute('data-label');}
      });
    }
    setRows(count);
  },[children]);
  return <div ref={ref} className={`p-tableWrap p-cards ${all?'p-cardsAll':''} ${className}`} {...props}>
    {children}
    {rows>FIRST_ROWS&&<button type="button" className="p-btn p-small p-cardsMore" aria-expanded={all} onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver todo (${rows})`}</button>}
  </div>;
}
