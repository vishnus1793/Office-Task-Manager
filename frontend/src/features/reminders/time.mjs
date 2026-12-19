// Browser-local date/time input to timezone-aware UTC timestamp for the API.
export function localInputToISO(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error('Invalid reminder date and time');
  return parsed.toISOString();
}
export function isoToLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
export function remainingText(value, now = Date.now()) {
  const delta = new Date(value).getTime() - now;
  if (!Number.isFinite(delta)) return '';
  if (delta <= 0) return 'Reminder due';
  const seconds = Math.ceil(delta / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (days) return `${days}d ${hours}h left`;
  if (hours) return `${hours}h ${mins}m left`;
  return `${mins}m ${secs}s left`;
}
