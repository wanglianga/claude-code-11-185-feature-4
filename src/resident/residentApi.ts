/**
 * src/resident/residentApi.ts
 *
 * 居民私人入口 API 客户端。令牌只保存在当前会话内存中，
 * 三个独立浏览器会话各自登录、互不可见。
 */

import type { ResidentCaseSummary, ResidentCaseView } from '../../shared/reply/types';

export interface ResidentProfile {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
  readonly cases: readonly ResidentCaseSummary[];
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

/** 居民登录。 */
export async function residentLogin(username: string, password: string): Promise<ResidentProfile> {
  const data = await req<{ token: string; resident: Omit<ResidentProfile, 'cases'> }>(
    '/api/resident/login',
    { method: 'POST', body: JSON.stringify({ username, password }) },
  );
  token = data.token;
  const me = await fetchMe();
  return me;
}

export function residentLogout(): void {
  token = null;
}

/** 当前登录居民及其案件摘要。 */
export function fetchMe(): Promise<ResidentProfile> {
  return req<ResidentProfile>('/api/resident/me');
}

/** 单个案件的本人回执视图（按身份裁剪）。 */
export function fetchCase(id: string): Promise<ResidentCaseView> {
  return req<ResidentCaseView>(`/api/resident/cases/${encodeURIComponent(id)}`);
}

/** 签收回执。 */
export function signCase(id: string): Promise<{ ok: boolean }> {
  return req<{ ok: boolean }>(`/api/resident/cases/${encodeURIComponent(id)}/sign`, { method: 'POST' });
}

/** 取私密字段（仅本人案件，否则 404）。 */
export function fetchPrivateFields(
  id: string,
): Promise<{ caseId: string; privateFields: ResidentCaseView['privateFields'] }> {
  return req(`/api/resident/cases/${encodeURIComponent(id)}/private-fields`);
}
