/** Short Finnish relative time for the history list: "juuri nyt", "5 min sitten", "eilen", "12.3.2026". */
export function formatRelativeFi(iso: string, now = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return '';
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60000);
  if (minutes < 1) return 'juuri nyt';
  if (minutes < 60) return `${minutes} min sitten`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const hm = then.toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' });
  if (then.getTime() >= startOfToday) return `tänään ${hm}`;
  if (then.getTime() >= startOfToday - 86400000) return `eilen ${hm}`;
  return `${then.getDate()}.${then.getMonth() + 1}.${then.getFullYear()}`;
}
