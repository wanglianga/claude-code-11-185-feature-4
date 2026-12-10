/**
 * src/host/ReplyCaseSection.tsx
 *
 * 主持端“相近意见答复”办理区（内部站）。
 *
 * 工作人员在这里：
 *  - 查看三份在办回执与一份历史答复（含内部依据、丙的私密字段）；
 *  - 编辑并批准“共用说明”新版本（服务端白名单消毒，回传剥离记录）；
 *  - 更改单个案件的“个人结论”（版本化，不影响已签收回执）。
 */

import React, { useEffect, useState } from 'react';
import {
  hostApproveStatement,
  hostListReplyCases,
  hostUpdatePersonal,
  type HostReplyCase,
} from './hostApi';
import { SafeHtml } from '../../shared/reply/SafeHtml';
import { CitationList } from '../../shared/reply/CitationList';

export function ReplyCaseSection(): React.JSX.Element {
  const [cases, setCases] = useState<HostReplyCase[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setCases(await hostListReplyCases());
  }

  useEffect(() => {
    reload().catch(() => undefined);
  }, []);

  const open = cases.find((c) => c.id === openId) ?? null;

  return (
    <section className="host-reply" data-testid="host-reply-section">
      <h2>相近意见答复办理</h2>
      {notice ? <p className="host__notice" data-testid="reply-notice">{notice}</p> : null}
      <ul className="host-reply__list" data-testid="reply-case-list">
        {cases.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className="host-reply__case"
              data-testid={`reply-case-${c.id}`}
              onClick={() => setOpenId(c.id)}
            >
              {c.serial} · {c.subject} · {c.isPrivate ? '私人案件' : '普通案件'} ·{' '}
              {c.archived ? '已归档' : c.receipt.signed ? '已签收' : '待签收'}
            </button>
          </li>
        ))}
      </ul>

      {open ? (
        <ReplyCaseDetail
          key={open.id}
          item={open}
          onChanged={async (message) => {
            await reload();
            setNotice(message);
          }}
        />
      ) : null}
    </section>
  );
}

function ReplyCaseDetail(props: {
  readonly item: HostReplyCase;
  readonly onChanged: (message: string) => Promise<void>;
}): React.JSX.Element {
  const { item } = props;
  const [stmtDraft, setStmtDraft] = useState(item.statement.html ?? item.frozenSnapshot?.html ?? '');
  const [stmtNote, setStmtNote] = useState('');
  const [personalDraft, setPersonalDraft] = useState(item.personal.html ?? item.frozenSnapshot?.personalHtml ?? '');
  const [busy, setBusy] = useState(false);

  async function approveStatement(): Promise<void> {
    if (!item.statement.id) return;
    setBusy(true);
    try {
      const result = await hostApproveStatement(item.statement.id, stmtDraft, stmtNote);
      await props.onChanged(
        `共用说明已批准第 ${result.version} 版；剥离未许可内容 ${result.dropped.length} 项：` +
          `${result.dropped.join(', ') || '无'}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function updatePersonal(): Promise<void> {
    setBusy(true);
    try {
      const result = await hostUpdatePersonal(item.id, personalDraft);
      await props.onChanged(`个人结论已更新到第 ${result.version} 版；剥离 ${result.dropped.length} 项。`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="host-reply__detail" data-testid={`reply-detail-${item.id}`}>
      <h3>{item.subject}（{item.serial}）</h3>
      <p>
        签收状态：{item.receipt.signed
          ? `已于 ${item.receipt.signedAt?.slice(0, 16).replace('T', ' ')} 签收，` +
            `冻结共用说明第 ${item.receipt.frozenStatementVersion ?? '—'} 版、` +
            `个人结论第 ${item.receipt.frozenPersonalVersion ?? '—'} 版`
          : '待签收（跟随最新版本）'}
      </p>

      <h4>当前共用说明（生效第 {item.statement.effectiveVersion ?? '—'} 版 / 最新第 {item.statement.currentVersion ?? '—'} 版）</h4>
      <SafeHtml html={item.statement.html ?? item.frozenSnapshot?.html ?? ''} testId={`host-statement-${item.id}`} />
      <CitationList citations={item.statement.id ? item.citations : []} />

      {!item.archived && item.statement.id ? (
        <div className="host-reply__editor" data-testid={`stmt-editor-${item.statement.id}`}>
          <label>
            编辑共用说明（批准后生成新版本）
            <textarea
              rows={8}
              value={stmtDraft}
              data-testid="stmt-draft"
              onChange={(e) => setStmtDraft(e.target.value)}
            />
          </label>
          <label>
            版本说明
            <input value={stmtNote} data-testid="stmt-note" onChange={(e) => setStmtNote(e.target.value)} />
          </label>
          <button
            type="button"
            disabled={busy}
            data-testid="stmt-approve"
            onClick={() => void approveStatement()}
          >
            批准共用说明新版本
          </button>
        </div>
      ) : (
        <p className="host-reply__archived" data-testid="archived-note">
          历史答复已归档，共用说明为不可变快照，不能再批准新版本。
        </p>
      )}

      <h4>个人结论（生效第 {item.personal.effectiveVersion ?? '—'} 版 / 最新第 {item.personal.currentVersion ?? '—'} 版）</h4>
      <SafeHtml html={item.personal.html ?? item.frozenSnapshot?.personalHtml ?? ''} testId={`host-personal-${item.id}`} />
      {!item.archived ? (
        <div className="host-reply__editor">
          <textarea
            rows={4}
            value={personalDraft}
            data-testid={`personal-draft-${item.id}`}
            onChange={(e) => setPersonalDraft(e.target.value)}
          />
          <button
            type="button"
            disabled={busy}
            data-testid={`personal-update-${item.id}`}
            onClick={() => void updatePersonal()}
          >
            更改个人结论（追加版本）
          </button>
        </div>
      ) : null}

      <h4>内部依据（仅工作人员可见）</h4>
      <ul data-testid={`internal-basis-${item.id}`}>
        {item.internalBasis.length === 0 ? <li>无内部依据记录。</li> : null}
        {item.internalBasis.map((b, i) => (
          <li key={`${b.ref}-${i}`} data-testid={`basis-${i}`}>
            {b.ref}（{b.at.slice(0, 10)}）：{b.note}
            {b.restricted ? <strong>【受限知悉】</strong> : null}
          </li>
        ))}
      </ul>

      {item.privateFields ? (
        <div className="host-reply__private" data-testid={`host-private-${item.id}`}>
          <h4>私密字段（获准工作人员代查）</h4>
          <dl>
            {Object.entries(item.privateFields).map(([k, v]) => (
              <React.Fragment key={k}>
                <dt>{k}</dt>
                <dd data-testid={`host-private-${k}`}>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ) : null}

      <h4>版本历史</h4>
      <ul data-testid={`version-history-${item.id}`}>
        {item.statementVersions.map((v) => (
          <li key={v.version}>
            第 {v.version} 版 · {v.approvedAt.slice(0, 16).replace('T', ' ')} · {v.note} · 剥离 {v.dropped.length} 项
          </li>
        ))}
      </ul>
    </article>
  );
}
