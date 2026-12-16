'use client';

import { createContext } from 'react';

// true dentro de la demo del panel de la página principal: los componentes que piden datos propios
// de la cuenta (historial de ventas, saludo de Renti) no consultan nada ni guardan nada en el navegador.
export const PanelDemoContext=createContext(false);
