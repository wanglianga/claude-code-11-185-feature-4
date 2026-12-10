/**
 * server/sanitize.mjs
 *
 * 答复内容白名单消毒器（服务端）。
 *
 * 主持端批准“共用说明”、更改“个人结论”时，原始 HTML 先经过本模块：
 *  - 保留白名单内的结构性标签（普通表格、段落、引用批注、站内链接等）；
 *  - 站外 http(s) 链接保留地址但强制标记 data-external，交由前端
 *    渲染为“受控外部行为”确认面板，页面不会自动跳转；
 *  - script/iframe/object/embed/form 等未许可标签整体剔除（含其文本）；
 *  - on* 事件属性、style、javascript:/data:/vbscript: 协议一律剔除。
 *
 * 前端 shared/reply/sanitize.ts 实现同一份白名单做二次防御；
 * 本模块保证落库内容本身已经是安全的。
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'em', 'u', 'b', 'i', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li', 'blockquote', 'cite', 'code', 'span', 'div',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a',
]);

/** 连文本一起丢弃的标签（不允许透传脚本/样式/嵌入内容）。 */
const DROP_WITH_TEXT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'form',
]);

const ALLOWED_ATTRS = new Set(['href', 'colspan', 'rowspan', 'data-external', 'cite']);

const SAFE_PROTOCOL = /^https?:\/\//i;

function escapeText(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 解析开标签的属性字符串。 */
function parseAttrs(raw) {
  const attrs = [];
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    if (!m[1]) continue;
    attrs.push({ name: m[1].toLowerCase(), value: m[3] ?? m[4] ?? m[5] ?? '' });
  }
  return attrs;
}

/** 决定单个属性的去留与改写；返回 null 表示剔除。 */
function filterAttr(tag, attr, dropped) {
  if (attr.name.startsWith('on')) {
    dropped.push(`${tag}@${attr.name}`);
    return null;
  }
  if (!ALLOWED_ATTRS.has(attr.name)) {
    dropped.push(`${tag}@${attr.name}`);
    return null;
  }
  if (attr.name === 'href' && tag === 'a') {
    const value = attr.value.trim();
    if (/^(javascript|data|vbscript):/i.test(value) || value.startsWith('//')) {
      dropped.push('a@unsafe-href');
      return null;
    }
    if (value.startsWith('/') || value.startsWith('#')) {
      return { name: 'href', value };
    }
    if (SAFE_PROTOCOL.test(value)) {
      // 站外链接：保留地址但强制受控，点击只弹出站内确认面板。
      return { name: 'data-external', value };
    }
    dropped.push('a@href');
    return null;
  }
  if (attr.name === 'cite' && tag === 'blockquote') {
    const value = attr.value.trim();
    if (SAFE_PROTOCOL.test(value) || value.startsWith('/')) {
      return { name: 'cite', value };
    }
    dropped.push('blockquote@cite');
    return null;
  }
  return { name: attr.name, value: escapeText(attr.value) };
}

/**
 * 消毒 HTML，返回 { html, dropped }。
 * dropped 记录被剔除的标签/属性，便于接口把处置结果回传给主持人。
 */
export function sanitizeHtml(input) {
  const dropped = [];
  // 需要整体丢弃（含子文本）的标签栈：tag -> 嵌套深度。
  const dropping = [];
  const tokens = String(input ?? '').split(/(<[^>]+>)/g);
  const out = [];
  for (const token of tokens) {
    if (!token.startsWith('<')) {
      if (dropping.length === 0) out.push(escapeText(token));
      continue;
    }
    const tagMatch = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)([\s\S]*?)\s*\/?>$/.exec(token);
    if (!tagMatch) {
      if (dropping.length === 0) out.push(escapeText(token));
      continue;
    }
    const closing = tagMatch[1] === '/';
    const tag = tagMatch[2].toLowerCase();

    if (dropping.length > 0) {
      const top = dropping[dropping.length - 1];
      if (closing && tag === top.tag) top.depth -= 1;
      else if (!closing && tag === top.tag) top.depth += 1;
      if (closing && tag === top.tag && top.depth <= 0) dropping.pop();
      continue;
    }
    if (DROP_WITH_TEXT.has(tag)) {
      dropped.push(`<${tag}>`);
      if (!closing) dropping.push({ tag, depth: 1 });
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      dropped.push(`<${tag}>`);
      continue; // 剔除标签但保留其子文本
    }
    if (closing) {
      out.push(`</${tag}>`);
      continue;
    }
    const kept = [];
    for (const attr of parseAttrs(tagMatch[3] ?? '')) {
      const ok = filterAttr(tag, attr, dropped);
      if (ok) kept.push(`${ok.name}="${ok.value}"`);
    }
    const voidTags = new Set(['br']);
    out.push(`<${tag}${kept.length ? ` ${kept.join(' ')}` : ''}>`);
    if (voidTags.has(tag)) out.push(`</${tag}>`);
  }
  return { html: out.join(''), dropped };
}

function decodeEntities(text) {
  return text
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/**
 * 把消毒后的 HTML 转为纯文本（用于“复制正文”与调试信息）。
 * 表格单元格以制表符分隔、行以换行分隔；链接在文字后附上地址。
 * shared/reply/plainText.ts 保持同一份算法，前端复制结果与服务端一致。
 */
export function htmlToPlainText(html) {
  const blocks = new Set(['p', 'div', 'li', 'h2', 'h3', 'h4', 'blockquote', 'tr']);
  let out = '';
  let pendingLink = null;
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^>]*?)?)>/g;
  let last = 0;
  let m;
  while ((m = re.exec(String(html ?? ''))) !== null) {
    out += decodeEntities(html.slice(last, m.index));
    last = re.lastIndex;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrRaw = m[3] ?? '';
    if (tag === 'br') { out += '\n'; continue; }
    if (tag === 'a' && !closing) {
      const external = /data-external="([^"]*)"/.exec(attrRaw);
      const internal = /href="([^"]*)"/.exec(attrRaw);
      pendingLink = external ? `[外部链接：${external[1]}]` : internal ? `[站内：${internal[1]}]` : null;
      continue;
    }
    if (tag === 'a' && closing) {
      if (pendingLink) out += pendingLink;
      pendingLink = null;
      continue;
    }
    if (!closing && (tag === 'td' || tag === 'th')) continue;
    if (closing && (tag === 'td' || tag === 'th')) { out += '\t'; continue; }
    if (closing && blocks.has(tag)) out += '\n';
  }
  out += decodeEntities(html.slice(last));
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
