import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderToISO, isoToReminderTime, isoToLocalInput } from '../src/features/reminders/time.mjs';

test('reminder uses the task due date and selected time', () => {
  const value = reminderToISO('2026-12-21', '09:45');
  assert.equal(isoToLocalInput(value), '2026-12-21T09:45');
  assert.equal(isoToReminderTime(value), '09:45');
});
test('empty time disables a reminder', () => {
  assert.equal(reminderToISO('2026-12-21', ''), null);
});
test('time requires a valid due date', () => {
  assert.throws(() => reminderToISO('', '09:45'), /Due Date/);
});
