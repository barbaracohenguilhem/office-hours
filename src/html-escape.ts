const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HTML_ESCAPE_RE = /[&<>"']/g;

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(HTML_ESCAPE_RE, (char) => HTML_ESCAPE_MAP[char]);
}
