// Lee el archivo que elige la persona (.xlsx, .csv o .txt) y lo devuelve como filas de celdas.
// Lo usan la importación de ventas del local y la de costos de productos.
import { parseCsv, type Cell } from './sales-import';

export const MAX_SPREADSHEET_BYTES=15*1024*1024;

export async function readSpreadsheet(file:File):Promise<Cell[][]> {
  const name=file.name.toLowerCase();
  if(name.endsWith('.xlsx')) {
    const {default:readXlsxFile}=await import('read-excel-file');
    return await readXlsxFile(file) as Cell[][];
  }
  if(name.endsWith('.xls')) throw new Error('xls');
  const buffer=await file.arrayBuffer();
  // Los sistemas de caja viejos exportan en Windows-1252: si UTF-8 trae caracteres rotos, se relee.
  let text=new TextDecoder('utf-8').decode(buffer);
  if(text.includes('�')) text=new TextDecoder('windows-1252').decode(buffer);
  return parseCsv(text);
}
