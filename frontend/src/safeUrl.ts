// Ссылки из данных (заявки, проекты, исполнители) в href — только http(s):// или файлы /uploads/.
// Значение без схемы (instagram.com/x) превращается в https://…; любая другая схема (javascript:, data:, file:) — null.
export function safeHref(raw?: string | null): string | null {
  const v = (raw || '').trim();
  if (!v) return null;
  const compact = v.replace(/[\u0000- \u007f]+/g, '');
  if (/^https?:\/\//i.test(compact)) return v;
  if (compact.startsWith('/uploads/') && !compact.includes('..')) return v;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(compact)) return null;
  if (compact.startsWith('/') || compact.startsWith('\\')) return null;
  return `https://${v}`;
}
