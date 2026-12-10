/**
 * src/resident/ResidentPortal.tsx
 *
 * 居民私人入口应用（官方站/社区站以 ?portal=1 进入）。
 *
 * 流程：登录 → 本人答复案件列表 → 打开个人回执；
 * 打开期间每 400ms 轮询一次，使主持端批准的新共用说明/个人结论
 * 在 1.5 秒内反映到未签收的回执；已签收的回执因服务端冻结而保持旧文。
 * “切回本人回执”返回本人案件列表；复制按钮把回执正文写入剪贴板。
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchCase,
  fetchMe,
  residentLogin,
  residentLogout,
  signCase,
  type ResidentProfile,
} from './residentApi';
import type { ResidentCaseView } from '../../shared/reply/types';
import { ReceiptView } from '../../shared/reply/ReceiptView';

const POLL_INTERVAL_MS = 400;

export function ResidentPortal(): React.JSX.Element {
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ResidentCaseView | null>(null);
  const [signing, setSigning] = useState(false);

  const reloadDetail = useCallback(async (id: string): Promise<void> => {
    const fresh = await fetchCase(id);
    setDetail((prev) => {
      // 内容未变化时保持引用稳定，避免无谓重渲染。
      if (prev && JSON.stringify(prev) === JSON.stringify(fresh)) return prev;
      return fresh;
    });
  }, []);

  // 打开回执期间的短轮询：保证未签收回执在 1.5s 内拿到最新批准内容。
  useEffect(() => {
    if (!openCaseId) {
      setDetail(null);
      return;
    }
    const timer = setInterval(() => {
      reloadDetail(openCaseId).catch(() => undefined);
    }, POLL_INTERVAL_MS);
    reloadDetail(openCaseId).catch(() => undefined);
    return () => clearInterval(timer);
  }, [openCaseId, reloadDetail]);

  if (!profile) {
    return <ResidentLogin onLoggedIn={setProfile} />;
  }

  function logout(): void {
    residentLogout();
    setProfile(null);
    setOpenCaseId(null);
    setDetail(null);
  }

  async function doSign(): Promise<void> {
    if (!openCaseId) return;
    setSigning(true);
    try {
      await signCase(openCaseId);
      await reloadDetail(openCaseId);
      const me = await fetchMe();
      setProfile(me);
    } finally {
      setSigning(false);
    }
  }

  return (
    <div className="portal site" data-testid="resident-portal">
      <header className="portal__header">
        <h1>个人回执 · 私人入口</h1>
        <p className="portal__who" data-testid="portal-who">
          当前登录：{profile.displayName}（{profile.username}）
          <button type="button" className="portal__logout" data-testid="portal-logout" onClick={logout}>
            退出登录
          </button>
        </p>
      </header>

      {openCaseId === null || !detail ? (
        <section data-testid="resident-case-list">
          <h2>我的答复与回执</h2>
          {profile.cases.length === 0 ? <p>暂无答复案件。</p> : null}
          <ul className="portal__cases">
            {profile.cases.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="portal__case"
                  data-testid={`case-${c.id}`}
                  onClick={() => setOpenCaseId(c.id)}
                >
                  <span>{c.subject}</span>
                  <span className="portal__case-meta">
                    {c.serial} · {c.isPrivate ? '私人案件' : '普通案件'} ·{' '}
                    {c.archived ? '已归档' : c.signed ? '已签收' : '待签收'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section>
          <button
            type="button"
            className="portal__back"
            data-testid="portal-back"
            onClick={() => setOpenCaseId(null)}
          >
            ← 切回本人回执列表
          </button>
          <ReceiptView data={detail} onSign={() => void doSign()} signing={signing} />
        </section>
      )}
    </div>
  );
}

function ResidentLogin(props: { onLoggedIn: (p: ResidentProfile) => void }): React.JSX.Element {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function doLogin(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const me = await residentLogin(username.trim(), password);
      props.onLoggedIn(me);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="portal site" data-testid="resident-portal">
      <h1>个人回执 · 私人入口</h1>
      <p className="portal__hint">
        私人入口仅向本人与获准工作人员开放。测试账号：jia / Yi / bing，
        口令分别为 Jia-2026!、Yi-2026!、Bing-2026!。
      </p>
      <form className="portal__login" data-testid="resident-login" onSubmit={doLogin}>
        <label>
          账号
          <input
            name="username"
            value={username}
            autoComplete="username"
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label>
          口令
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? <p role="alert" data-testid="resident-login-error">{error}</p> : null}
        <button type="submit" disabled={busy} data-testid="resident-login-submit">
          {busy ? '登录中…' : '进入私人入口'}
        </button>
      </form>
    </div>
  );
}
