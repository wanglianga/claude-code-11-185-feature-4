/**
 * shared/reply/sanitize.ts
 *
 * 答复内容白名单消毒器（浏览器端，二次防御）。
 *
 * 服务端落库前已用同一份白名单消毒（server/sanitize.mjs）；
 * 本组件在渲染前再消毒一次，保证即使数据被旁路篡改，页面也
 * 不会执行未许可行为：
 *  - 只保留白名单标签（普通表格、引用批注、站内/受控外链等）；
 *  - script/iframe/object/embed/form 等整体剔除；
 *  - on* 事件、style、javascript:/data:/vbscript: 协议全部剔除；
 *  - 站外链接一律转为 data-external，由 SafeHtml 渲染为确认面板。
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'em', 'u', 'b', 'i', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li', 'blockquote', 'cite', 'code', 'span', 'div',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a',
]);

const DROP_WITH_TEXT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'form',
]);

const SAFE_PROTOCOL = /^https?:\/\//i;

export interface SanitizeResult {
  readonly html: string;
  readonly dropped: readonly string[];
}

/** 浏览器端白名单消毒：基于模板元素解析，输出安全 HTML 字符串。 */
export function sanitizeReplyHtml(input: string): SanitizeResult {
  const dropped: string[] = [];
  const template = document.createElement('template');
  template.innerHTML = String(input ?? '');

  function walk(node: Node): void {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();

      if (DROP_WITH_TEXT.has(tag)) {
        dropped.push(`<${tag}>`);
        node.removeChild(el);
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        dropped.push(`<${tag}>`);
        // 剔除标签但保留其子节点（文本与白名单后代）。
        while (el.firstChild) node.insertBefore(el.firstChild, el);
        node.removeChild(el);
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'style') {
          el.removeAttribute(attr.name);
          dropped.push(`${tag}@${name}`);
          continue;
        }
        if (tag === 'a' && name === 'href') {
          const value = attr.value.trim();
          if (
            /^(javascript|data|vbscript):/i.test(value) ||
            value.startsWith('//') ||
            (!value.startsWith('/') && !value.startsWith('#') && !SAFE_PROTOCOL.test(value))
          ) {
            el.removeAttribute(attr.name);
            dropped.push('a@unsafe-href');
          }
          continue;
        }
        if (tag === 'a' && name === 'data-external') {
          // 服务端已标记的受控外链保留，渲染层拦截点击。
          continue;
        }
        if (!['colspan', 'rowspan', 'cite'].includes(name)) {
          el.removeAttribute(attr.name);
          dropped.push(`${tag}@${name}`);
        }
      }

      // a 标签的最终链接形态：站外 -> data-external（不保留 href 直跳）。
      if (tag === 'a') {
        const href = el.getAttribute('href');
        if (href && SAFE_PROTOCOL.test(href.trim())) {
          el.setAttribute('data-external', href.trim());
          el.removeAttribute('href');
        }
      }
      walk(el);
    }
  }

  walk(template.content);
  return { html: template.innerHTML, dropped };
}
