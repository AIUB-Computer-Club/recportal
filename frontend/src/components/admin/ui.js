// Shared styling and helpers for the admin tabs.
export const card = 'bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4';
export const input = 'bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-500';
export const smallButton =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:pointer-events-none';
export const primaryButton =
  'inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl text-sm';

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(String(value).replace(' ', 'T'));
  return isNaN(date) ? value : date.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
