import test from 'node:test';
import assert from 'node:assert/strict';
import {dateTimeLabel} from '../lib/local-date.ts';

test('date and time labels use a 24-hour clock',()=>{
  const zone='America/Argentina/Buenos_Aires';
  assert.match(dateTimeLabel('2026-12-26T02:51:40Z',zone),/^25\/12\/2026,? 23:51$/);
  assert.match(dateTimeLabel('2026-12-25T14:51:40Z',zone),/^25\/12\/2026,? 11:51$/);
  assert.match(dateTimeLabel('2026-12-26T03:05:00Z',zone),/^26\/12\/2026,? 00:05$/);
});
