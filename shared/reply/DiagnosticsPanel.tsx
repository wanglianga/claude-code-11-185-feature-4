/**
 * shared/reply/DiagnosticsPanel.tsx
 *
 * 调试信息面板（共用开放组件）。
 * 展示回执的结构性元数据：生效版本、是否冻结、内容字节、
 * 表格/链接能力、批准时被剥离的未许可内容等。
 * 只含公开可核对的结构信息，不含内部依据与私密字段原文。
 */

import React, { useState } from 'react';
import type { ReceiptDiagnostics } from './types';

export interface DiagnosticsPanelProps {
  readonly diagnostics: ReceiptDiagnostics;
}

export function DiagnosticsPanel(props: DiagnosticsPanelProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const d = props.diagnostics;
  return (
    <section className="diag-panel" data-testid="diag-panel">
      <button
        type="button"
        className="diag-panel__toggle"
        data-testid="diag-toggle"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? '收起调试信息' : '查看调试信息'}
      </button>
      {open ? (
        <pre className="diag-panel__body" data-testid="diag-body">
          {JSON.stringify(d, null, 2)}
        </pre>
      ) : null}
    </section>
  );
}
