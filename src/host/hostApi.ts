/**
 * src/host/hostApi.ts
 *
 * 主持端 API 客户端（内部站使用）。
 */

export interface HostOpinion {
  readonly id: string;
  readonly agendaId: string;
  readonly nickname: string;
  readonly contact: string;
  readonly body: string;
  readonly status: 'received' | 'accepted' | 'replied';
  readonly submittedAt: string;
  readonly reply?: { body: string; publishedAt: string };
}

let token: string | null = null;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `请求失败: ${res.status}`);
  }
  return data as T;
}

/** 主持人登录。 */
export async function hostLogin(username: string, password: string): Promise<void> {
  const data = await req<{ token: string }>('/api/host/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  token = data.token;
}

/** 获取全部意见。 */
export function hostListOpinions(): Promise<HostOpinion[]> {
  return req<HostOpinion[]>('/api/host/opinions');
}

/** 受理一条意见。 */
export function hostAccept(id: string): Promise<void> {
  return req<void>(`/api/host/opinions/${encodeURIComponent(id)}/accept`, { method: 'POST' });
}

/** 答复一条意见（服务端会再次进行内部审核）。 */
export function hostReply(id: string, body: string): Promise<void> {
  return req<void>(`/api/host/opinions/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

/** 发起改发（重新发布）。返回发行批次。 */
export function hostPublish(makeupDate: string, note: string): Promise<{ issue: string }> {
  return req<{ issue: string }>('/api/host/publish', {
    method: 'POST',
    body: JSON.stringify({ makeupDate, note }),
  });
}

/** 查询改发进度。 */
export function hostPublishStatus(): Promise<{ running: boolean; lastIssue: string | null; log: string }> {
  return req('/api/host/publish-status');
}

// —— 相近意见答复办理 ——

export interface HostStatementVersionMeta {
  readonly version: number;
  readonly note: string;
  readonly approvedAt: string;
  readonly approvedBy: string;
  readonly dropped: readonly string[];
  readonly bytes: number;
}

export interface HostReplyCase {
  readonly id: string;
  readonly serial: string;
  readonly subject: string;
  readonly residentId: string;
  readonly agendaId: string;
  readonly isPrivate: boolean;
  readonly archived: boolean;
  readonly opinion: { readonly ref: string; readonly submittedAt: string; readonly body: string };
  readonly receipt: {
    readonly signed: boolean;
    readonly signedAt: string | null;
    readonly frozenStatementVersion: number | null;
    readonly frozenPersonalVersion: number | null;
  };
  readonly statement: {
    readonly id: string | null;
    readonly title: string;
    readonly effectiveVersion: number | null;
    readonly currentVersion: number | null;
    readonly frozen: boolean;
    readonly html: string;
    readonly note: string;
    readonly approvedAt: string;
    readonly dropped: readonly string[];
  };
  readonly citations: readonly {
    readonly id: string;
    readonly quoteHtml: string;
    readonly sourceType: 'public' | 'internal';
    readonly sourceLabel: string;
    readonly locator: string;
  }[];
  readonly personal: {
    readonly effectiveVersion: number | null;
    readonly currentVersion: number | null;
    readonly frozen: boolean;
    readonly html: string;
  };
  readonly internalBasis: readonly {
    readonly ref: string;
    readonly note: string;
    readonly at: string;
    readonly restricted?: boolean;
  }[];
  readonly privateFields: Record<string, string> | null;
  readonly frozenSnapshot: { readonly html: string; readonly personalHtml: string; readonly at: string } | null;
  readonly statementVersions: readonly HostStatementVersionMeta[];
}

/** 全部答复案件（工作人员视角，含内部依据与私密字段）。 */
export function hostListReplyCases(): Promise<HostReplyCase[]> {
  return req<HostReplyCase[]>('/api/host/reply-cases');
}

/** 批准共用说明新版本，返回新版本号与被剥离的未许可内容。 */
export function hostApproveStatement(
  statementId: string,
  html: string,
  note: string,
): Promise<{ ok: boolean; version: number; html: string; dropped: readonly string[] }> {
  return req(`/api/host/statements/${encodeURIComponent(statementId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ html, note }),
  });
}

/** 更改某案件个人结论。 */
export function hostUpdatePersonal(
  caseId: string,
  html: string,
): Promise<{ ok: boolean; version: number; dropped: readonly string[] }> {
  return req(`/api/host/reply-cases/${encodeURIComponent(caseId)}/personal`, {
    method: 'POST',
    body: JSON.stringify({ html }),
  });
}

/** 工作人员代查私密字段。 */
export function hostGetPrivateFields(
  caseId: string,
): Promise<{ caseId: string; privateFields: Record<string, string> }> {
  return req(`/api/host/reply-cases/${encodeURIComponent(caseId)}/private-fields`);
}
