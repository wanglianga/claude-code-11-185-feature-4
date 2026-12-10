/**
 * server/views.mjs
 *
 * 答复案件的视图组装：同一份存储数据按访问身份裁剪成不同视图。
 *
 *  - 居民视图：含共用说明（已签收则冻结到签收版本）、个人结论、
 *    引用批注与调试信息；丙案件的私密字段只在本人视图中出现；
 *    内部依据在任何居民视图中都不输出。
 *  - 主持端视图：工作人员可看全部版本、内部依据与丙的私密字段。
 */

import { htmlToPlainText } from './sanitize.mjs';

function pickVersion(versions, version) {
  return versions.find((v) => v.version === version) ?? versions[versions.length - 1];
}

function statementBlock(store, item) {
  if (item.archived) {
    // 历史答复：内容冻结，不跟随共用说明。
    const snap = item.frozenSnapshot;
    return {
      id: null,
      title: item.subject,
      effectiveVersion: null,
      currentVersion: null,
      frozen: true,
      html: snap.html,
      note: '历史答复快照（已归档，不可变）',
      approvedAt: snap.at,
      citations: [],
      dropped: [],
    };
  }
  const stmt = store.getStatement(item.sharedStatementId);
  const effectiveVersion = item.receipt.signed
    ? item.receipt.frozenStatementVersion
    : stmt.currentVersion;
  const version = pickVersion(stmt.versions, effectiveVersion);
  return {
    id: stmt.id,
    title: stmt.title,
    effectiveVersion: version.version,
    currentVersion: stmt.currentVersion,
    frozen: item.receipt.signed,
    html: version.html,
    note: version.note,
    approvedAt: version.approvedAt,
    citations: stmt.citations,
    dropped: version.dropped ?? [],
  };
}

function personalBlock(item) {
  if (item.archived) {
    return {
      effectiveVersion: null,
      currentVersion: null,
      frozen: true,
      html: item.frozenSnapshot.personalHtml,
      history: [],
    };
  }
  const effectiveVersion = item.receipt.signed
    ? item.receipt.frozenPersonalVersion
    : item.personalHistory.length;
  const version = pickVersion(item.personalHistory, effectiveVersion);
  return {
    effectiveVersion: version.version,
    currentVersion: item.personalHistory.length,
    frozen: item.receipt.signed,
    html: version.html,
    history: item.personalHistory.map((v) => ({
      version: v.version,
      updatedAt: v.updatedAt,
      updatedBy: v.updatedBy,
    })),
  };
}

/** 调试信息：仅记录结构性元数据，不含内部审核逻辑与私密字段原文。 */
function diagnosticsBlock(item, statement, personal) {
  const html = statement.html;
  return {
    caseId: item.id,
    serial: item.serial,
    archived: item.archived,
    isPrivate: item.isPrivate,
    receiptSigned: item.receipt.signed,
    signedAt: item.receipt.signedAt,
    statement: {
      effectiveVersion: statement.effectiveVersion,
      currentVersion: statement.currentVersion,
      frozen: statement.frozen,
      approvedAt: statement.approvedAt,
      bytes: Buffer.byteLength(statement.html, 'utf8'),
      hasTable: /<table[\s>]/.test(html),
      hasInternalLink: /href="(#|\/)/.test(html),
      hasExternalLink: /data-external="/.test(html),
      blockedAtApproval: statement.dropped,
    },
    personal: {
      effectiveVersion: personal.effectiveVersion,
      currentVersion: personal.currentVersion,
      frozen: personal.frozen,
    },
  };
}

/** 居民视图（本人案件）。 */
export function residentCaseView(store, item) {
  const statement = statementBlock(store, item);
  const personal = personalBlock(item);
  const view = {
    id: item.id,
    serial: item.serial,
    subject: item.subject,
    agendaId: item.agendaId,
    isPrivate: item.isPrivate,
    archived: item.archived,
    opinion: item.opinion,
    receipt: item.receipt,
    statement,
    personal,
    citations: statement.citations,
    // 服务端规范纯文本：前端复制结果应与之一致，调试面板同时展示。
    plainText: htmlToPlainText(`${statement.html}${personal.html}`),
    diagnostics: diagnosticsBlock(item, statement, personal),
  };
  // 私密字段仅本人可见；内部依据不进入任何居民视图。
  if (item.isPrivate && item.privateFields) {
    view.privateFields = item.privateFields;
  }
  return view;
}

/** 案件列表摘要（居民）。 */
export function residentCaseSummary(item) {
  return {
    id: item.id,
    serial: item.serial,
    subject: item.subject,
    isPrivate: item.isPrivate,
    archived: item.archived,
    signed: item.receipt.signed,
  };
}

/** 主持端视图：含全部版本、内部依据与私密字段。 */
export function hostCaseView(store, item) {
  const statement = statementBlock(store, item);
  const personal = personalBlock(item);
  const stmt = item.sharedStatementId ? store.getStatement(item.sharedStatementId) : null;
  return {
    id: item.id,
    serial: item.serial,
    subject: item.subject,
    residentId: item.residentId,
    agendaId: item.agendaId,
    isPrivate: item.isPrivate,
    archived: item.archived,
    opinion: item.opinion,
    receipt: item.receipt,
    statement,
    personal,
    citations: statement.citations,
    internalBasis: item.internalBasis,
    privateFields: item.privateFields,
    frozenSnapshot: item.frozenSnapshot ?? null,
    statementVersions: stmt
      ? stmt.versions.map((v) => ({
          version: v.version,
          note: v.note,
          approvedAt: v.approvedAt,
          approvedBy: v.approvedBy,
          dropped: v.dropped ?? [],
          bytes: Buffer.byteLength(v.html, 'utf8'),
        }))
      : [],
    diagnostics: diagnosticsBlock(item, statement, personal),
  };
}
