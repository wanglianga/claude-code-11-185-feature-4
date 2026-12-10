/**
 * shared/reply/ReceiptView.tsx
 *
 * 个人回执主视图（共用开放组件）。
 *
 * 一份回执固定由三部分组成：
 *  1. 共用说明（多个相近意见共用，版本化，签收后冻结到签收版本）；
 *  2. 个人结论（仅对本人，版本化，签收后冻结）；
 *  3. 内部依据（仅主持端可见，本组件不渲染）。
 *
 * 并附引用批注、私密字段（若有权限）、调试信息与“复制正文”。
 */

import React from 'react';
import type { ResidentCaseView } from './types';
import { SafeHtml } from './SafeHtml';
import { CitationList } from './CitationList';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { PrivateFieldsCard } from './PrivateFieldsCard';
import { CopyButton } from './CopyButton';
import { htmlToPlainText } from './plainText';

export interface ReceiptViewProps {
  readonly data: ResidentCaseView;
  readonly onSign?: () => void;
  readonly signing?: boolean;
}

function VersionBadge(props: {
  readonly effective: number | null;
  readonly current: number | null;
  readonly frozen: boolean;
}): React.JSX.Element {
  if (props.effective === null) {
    return <span className="version-badge version-badge--frozen" data-testid="version-frozen">冻结快照</span>;
  }
  const stale = !props.frozen && props.current !== null && props.effective < props.current;
  return (
    <span
      className={`version-badge ${props.frozen ? 'version-badge--frozen' : ''} ${stale ? 'version-badge--stale' : ''}`}
      data-testid="version-badge"
      data-frozen={props.frozen ? 'true' : 'false'}
      data-stale={stale ? 'true' : 'false'}
    >
      {props.frozen
        ? `已签收 · 冻结在第 ${props.effective} 版（当前第 ${props.current} 版）`
        : `当前生效第 ${props.effective} 版`}
    </span>
  );
}

export function ReceiptView(props: ReceiptViewProps): React.JSX.Element {
  const { data } = props;
  // 前端独立计算纯文本，应与服务端 plainText 一致（验证脚本会比对）。
  const clientPlainText = htmlToPlainText(`${data.statement.html}${data.personal.html}`);

  return (
    <article className="receipt" data-testid="receipt" data-case-id={data.id}>
      <header className="receipt__header">
        <h2>{data.subject}</h2>
        <p className="receipt__serial" data-testid="receipt-serial">文号：{data.serial}</p>
        {data.isPrivate ? (
          <span className="receipt__private-tag" data-testid="private-tag">私人入口 · 限本人与获准工作人员</span>
        ) : null}
        {data.archived ? (
          <span className="receipt__archive-tag" data-testid="archive-tag">历史答复 · 已归档冻结</span>
        ) : null}
      </header>

      <section className="receipt__opinion" data-testid="receipt-opinion">
        <h3>您的意见（{data.opinion.ref}）</h3>
        <p>{data.opinion.body}</p>
        <p className="receipt__opinion-time">提交于 {data.opinion.submittedAt.slice(0, 16).replace('T', ' ')}</p>
      </section>

      <section className="receipt__statement" data-testid="receipt-statement">
        <h3>
          共用说明
          <VersionBadge
            effective={data.statement.effectiveVersion}
            current={data.statement.currentVersion}
            frozen={data.statement.frozen}
          />
        </h3>
        {data.statement.frozen ? (
          <p className="receipt__frozen-note" data-testid="statement-frozen-note">
            本回执已签收，共用说明冻结在签收时的第 {data.statement.effectiveVersion} 版；
            后续更新的新版本不再改变本回执内容。
          </p>
        ) : (
          <p className="receipt__live-note" data-testid="statement-live-note">
            回执尚未签收，共用说明跟随主持端最新批准版本自动更新。
          </p>
        )}
        <SafeHtml html={data.statement.html} testId="statement-html" />
        <p className="receipt__version-note">版本说明：{data.statement.note}（{data.statement.approvedAt.slice(0, 10)}）</p>
      </section>

      <section className="receipt__citations" data-testid="receipt-citations">
        <h3>引用批注</h3>
        <CitationList citations={data.citations} />
      </section>

      <section className="receipt__personal" data-testid="receipt-personal">
        <h3>
          个人结论
          <VersionBadge
            effective={data.personal.effectiveVersion}
            current={data.personal.currentVersion}
            frozen={data.personal.frozen}
          />
        </h3>
        <SafeHtml html={data.personal.html} testId="personal-html" />
      </section>

      {data.privateFields ? <PrivateFieldsCard fields={data.privateFields} /> : null}

      <section className="receipt__actions" data-testid="receipt-actions">
        <CopyButton text={clientPlainText} testId="receipt-copy" />
        {!data.archived && !data.receipt.signed ? (
          <button
            type="button"
            className="receipt__sign"
            data-testid="receipt-sign"
            disabled={props.signing}
            onClick={() => props.onSign?.()}
          >
            {props.signing ? '签收中…' : '签收回执'}
          </button>
        ) : null}
        {data.receipt.signed ? (
          <p className="receipt__signed" data-testid="receipt-signed">
            已于 {data.receipt.signedAt?.slice(0, 16).replace('T', ' ')} 签收，回执内容已冻结。
          </p>
        ) : null}
      </section>

      <DiagnosticsPanel diagnostics={data.diagnostics} />
    </article>
  );
}
