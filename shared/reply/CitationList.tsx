/**
 * shared/reply/CitationList.tsx
 *
 * 引用批注列表（共用开放组件）。
 * 答复对获准公开文件的引用以批注形式单独列出，居民可核对出处；
 * 内部依据不会出现在这里（主持端视图之外不输出）。
 */

import React from 'react';
import type { CitationAnnotation } from './types';

export interface CitationListProps {
  readonly citations: readonly CitationAnnotation[];
}

export function CitationList(props: CitationListProps): React.JSX.Element {
  if (props.citations.length === 0) {
    return <p className="citation-list__empty" data-testid="citation-empty">本答复暂无引用批注。</p>;
  }
  return (
    <ol className="citation-list" data-testid="citation-list">
      {props.citations.map((cite) => (
        <li key={cite.id} className="citation-list__item" data-testid={`citation-${cite.id}`}>
          <blockquote className="citation-list__quote">“{cite.quoteHtml}”</blockquote>
          <p className="citation-list__source">
            <span className="citation-list__label">
              {cite.sourceType === 'public' ? '公开出处' : '内部出处'}
            </span>
            {cite.sourceLabel}
          </p>
          <a className="citation-list__locator" href={cite.locator} data-testid={`citation-link-${cite.id}`}>
            {cite.locator}
          </a>
        </li>
      ))}
    </ol>
  );
}
