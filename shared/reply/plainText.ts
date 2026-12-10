/**
 * shared/reply/plainText.ts
 *
 * 把消毒后的答复 HTML 转成纯文本（用于“复制正文”）。
 * 与服务端 server/sanitize.mjs 的 htmlToPlainText 保持同一算法：
 * 表格单元格以制表符分隔、行以换行分隔；链接在文字后附地址。
 */

function decodeEntities(text: string): string {
  return text
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

const BLOCK_TAGS = new Set(['p', 'div', 'li', 'h2', 'h3', 'h4', 'blockquote', 'tr']);

export function htmlToPlainText(html: string): string {
  let out = '';
  let pendingLink: string | null = null;
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^>]*?)?)>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(html ?? ''))) !== null) {
    out += decodeEntities(html.slice(last, m.index));
    last = re.lastIndex;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrRaw = m[3] ?? '';
    if (tag === 'br') {
      out += '\n';
      continue;
    }
    if (tag === 'a' && !closing) {
      const external = /data-external="([^"]*)"/.exec(attrRaw);
      const internal = /href="([^"]*)"/.exec(attrRaw);
      pendingLink = external
        ? `[外部链接：${external[1]}]`
        : internal
          ? `[站内：${internal[1]}]`
          : null;
      continue;
    }
    if (tag === 'a' && closing) {
      if (pendingLink) out += pendingLink;
      pendingLink = null;
      continue;
    }
    if (!closing && (tag === 'td' || tag === 'th')) continue;
    if (closing && (tag === 'td' || tag === 'th')) {
      out += '\t';
      continue;
    }
    if (closing && BLOCK_TAGS.has(tag)) out += '\n';
  }
  out += decodeEntities(html.slice(last));
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
