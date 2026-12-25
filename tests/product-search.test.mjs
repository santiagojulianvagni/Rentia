import assert from 'node:assert/strict';
import test from 'node:test';
import { searchProduct } from '../lib/product-search.ts';

const items = [
  { label: 'Ganancia real', text: 'Lo que te queda de cada venta.', keywords: 'margen comision gano', about: '' },
  { label: 'Inventario', text: 'Días de stock y qué reponer.', keywords: 'faltante', about: 'Con aviso de campañas' },
  { label: 'UTMs y campañas', text: 'Links ordenados.', keywords: 'origen', about: '' },
];
const labels = query => searchProduct(items, query).map(item => item.label);

test('busca sin acentos, mayúsculas ni plurales', () => {
  assert.deepEqual(labels('COMISIÓN'), ['Ganancia real']);
  assert.deepEqual(labels('dias'), ['Inventario']);
  assert.deepEqual(labels('comisiones'), ['Ganancia real']);
});
test('ignora las palabras que no dicen nada', () => {
  assert.deepEqual(labels('¿cuánto gano con mi tienda?'), ['Ganancia real']);
});
test('primero lo que coincide en el nombre', () => {
  assert.deepEqual(labels('campaña'), ['UTMs y campañas', 'Inventario']);
});
test('si ninguna tiene todas las palabras, muestra las que tienen alguna', () => {
  assert.deepEqual(labels('stock comision'), ['Ganancia real', 'Inventario']);
});
test('sin resultados o vacío no devuelve nada', () => {
  assert.deepEqual(labels('xyz'), []);
  assert.deepEqual(labels(' ¿? '), []);
});
