/**
 * shared/reply/SafeHtml.tsx
 *
 * 安全 HTML 渲染组件（共用开放组件）。
 *
 * 输入先经浏览器端白名单消毒，再写入容器；随后对容器内交互做收口：
 *  - 普通表格直接渲染，可正常查阅；
 *  - 站内链接（href 以 / 或 # 开头）为合法链接，点击在本页内跳转；
 *  - 站外链接只有 data-external 标记，没有 href，点击只弹出站内
 *    “外部行为确认面板”，用户确认后才在新标签打开，默认不触发任何
 *    外部行为；未许可标签（script/iframe/on* 等）已在消毒阶段剔除。
 */

import React, { useEffect, useRef, useState } from 'react';
import { sanitizeReplyHtml } from './sanitize';

export interface SafeHtmlProps {
  readonly html: string;
  readonly testId?: string;
}

export function SafeHtml(props: SafeHtmlProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pendingExternal, setPendingExternal] = useState<string | null>(null);
  const { html } = sanitizeReplyHtml(props.html);

  useEffect(() => {
    const rootEl = ref.current;
    if (!rootEl) return;

    function onClick(event: MouseEvent): void {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a');
      if (!anchor || !(rootEl && rootEl.contains(anchor))) return;
      const external = anchor.getAttribute('data-external');
      if (external) {
        // 受控外部行为：阻止默认动作，先在站内确认面板确认。
        event.preventDefault();
        event.stopPropagation();
        setPendingExternal(external);
        return;
      }
      // 站内链接：允许默认行为（单页演示中为同源路径/锚点）。
    }

    rootEl.addEventListener('click', onClick, true);
    return () => rootEl.removeEventListener('click', onClick, true);
  }, [html]);

  return (
    <div className="safe-html" data-testid={props.testId ?? 'safe-html'} ref={ref}>
      <span dangerouslySetInnerHTML={{ __html: html }} />
      {pendingExternal ? (
        <div
          className="external-confirm"
          role="dialog"
          aria-modal="true"
          data-testid="external-confirm"
        >
          <p>您即将离开本站，访问外部地址：</p>
          <code data-testid="external-url">{pendingExternal}</code>
          <p className="external-confirm__hint">
            这是受控外部行为：未经您确认，页面不会自动跳转或加载外部内容。
          </p>
          <div className="external-confirm__actions">
            <a
              className="external-confirm__go"
              href={pendingExternal}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="external-confirm-go"
            >
              确认前往（新标签）
            </a>
            <button
              type="button"
              data-testid="external-confirm-cancel"
              onClick={() => setPendingExternal(null)}
            >
              留在本站
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
