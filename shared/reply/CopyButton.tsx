/**
 * shared/reply/CopyButton.tsx
 *
 * “复制正文”按钮（共用开放组件）。
 * 优先使用剪贴板 API，失败时回退到隐藏 textarea + execCommand；
 * 复制内容为回执的纯文本正文（共用说明 + 个人结论）。
 */

import React, { useState } from 'react';

export interface CopyButtonProps {
  readonly text: string;
  readonly testId?: string;
}

export function CopyButton(props: CopyButtonProps): React.JSX.Element {
  const [state, setState] = useState<'idle' | 'done' | 'fail'>('idle');

  async function copy(): Promise<void> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(props.text);
      } else {
        const area = document.createElement('textarea');
        area.value = props.text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setState('done');
    } catch {
      setState('fail');
    }
  }

  return (
    <button
      type="button"
      className="reply-copy"
      data-testid={props.testId ?? 'reply-copy'}
      onClick={() => void copy()}
    >
      {state === 'done' ? '已复制到剪贴板' : state === 'fail' ? '复制失败，请手动选择' : '复制正文'}
    </button>
  );
}
