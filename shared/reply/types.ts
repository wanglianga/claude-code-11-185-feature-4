/**
 * shared/reply/types.ts
 *
 * 个人回执与答复案件的视图类型（共用开放组件，源码获准公开）。
 * 与服务端 server/views.mjs 的输出保持一致。
 */

/** 一条引用批注（答复对获准公开文件的引用）。 */
export interface CitationAnnotation {
  readonly id: string;
  readonly quoteHtml: string;
  readonly sourceType: 'public' | 'internal';
  readonly sourceLabel: string;
  readonly locator: string;
}

/** 共用说明块（版本化；签收后冻结）。 */
export interface StatementBlock {
  readonly id: string | null;
  readonly title: string;
  readonly effectiveVersion: number | null;
  readonly currentVersion: number | null;
  readonly frozen: boolean;
  readonly html: string;
  readonly note: string;
  readonly approvedAt: string;
  readonly citations: readonly CitationAnnotation[];
  readonly dropped: readonly string[];
}

/** 个人结论块（版本化；签收后冻结）。 */
export interface PersonalBlock {
  readonly effectiveVersion: number | null;
  readonly currentVersion: number | null;
  readonly frozen: boolean;
  readonly html: string;
  readonly history: readonly {
    readonly version: number;
    readonly updatedAt: string;
    readonly updatedBy: string;
  }[];
}

/** 签收状态。 */
export interface ReceiptStatus {
  readonly signed: boolean;
  readonly signedAt: string | null;
  readonly frozenStatementVersion: number | null;
  readonly frozenPersonalVersion: number | null;
}

/** 调试信息块（结构性元数据，不含内部依据与私密字段原文）。 */
export interface ReceiptDiagnostics {
  readonly caseId: string;
  readonly serial: string;
  readonly archived: boolean;
  readonly isPrivate: boolean;
  readonly receiptSigned: boolean;
  readonly signedAt: string | null;
  readonly statement: {
    readonly effectiveVersion: number | null;
    readonly currentVersion: number | null;
    readonly frozen: boolean;
    readonly approvedAt: string;
    readonly bytes: number;
    readonly hasTable: boolean;
    readonly hasInternalLink: boolean;
    readonly hasExternalLink: boolean;
    readonly blockedAtApproval: readonly string[];
  };
  readonly personal: {
    readonly effectiveVersion: number | null;
    readonly currentVersion: number | null;
    readonly frozen: boolean;
  };
}

/** 丙案件的私密字段（仅本人与获准工作人员视图含此字段）。 */
export interface PrivateFields {
  readonly realName: string;
  readonly contactPhone: string;
  readonly homeAddress: string;
  readonly idLastFour: string;
  readonly healthNote: string;
  readonly visitPlan: string;
}

/** 居民端个人回执视图。 */
export interface ResidentCaseView {
  readonly id: string;
  readonly serial: string;
  readonly subject: string;
  readonly agendaId: string;
  readonly isPrivate: boolean;
  readonly archived: boolean;
  readonly opinion: { readonly ref: string; readonly submittedAt: string; readonly body: string };
  readonly receipt: ReceiptStatus;
  readonly statement: StatementBlock;
  readonly personal: PersonalBlock;
  readonly citations: readonly CitationAnnotation[];
  readonly plainText: string;
  readonly diagnostics: ReceiptDiagnostics;
  readonly privateFields?: PrivateFields;
}

/** 案件列表摘要。 */
export interface ResidentCaseSummary {
  readonly id: string;
  readonly serial: string;
  readonly subject: string;
  readonly isPrivate: boolean;
  readonly archived: boolean;
  readonly signed: boolean;
}
