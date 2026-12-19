import test from 'node:test';
import assert from 'node:assert/strict';
import { localInputToISO, isoToLocalInput, remainingText } from '../src/features/reminders/time.mjs';
test('date and time round trip in local timezone', () => {
  const input = '2026-12-20T10:30';
  assert.equal(isoToLocalInput(localInputToISO(input)), input);
});
test('countdown displays remaining time and due state', () => {
  assert.equal(remainingText('2026-12-20T10:01:05.000Z', Date.parse('2026-12-20T10:00:00Z')), '1m 5s left');
  assert.equal(remainingText('2026-12-20T10:00:00.000Z', Date.parse('2026-12-20T10:01:00Z')), 'Reminder due');
});
