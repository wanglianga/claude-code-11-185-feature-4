/**
 * tools/verify-replies.mjs
 *
 * 本题端到端验证（npm run verify:replies）：
 *
 *  用三个相互隔离的浏览器会话分别登录甲、乙、丙，核对：
 *   1. 两个同号意见（甲/乙共用“听复字〔2026〕第 18 号”）与一份历史答复；
 *   2. 打开答复 → 切回本人回执 → 复制，核对网页、调试信息、剪贴板正文；
 *   3. 甲已签收：共用说明更新后仍查旧文（冻结 v1）；乙待签收：1.5s 内见新版；
 *   4. 甲、乙均不能取得丙的私密字段（接口 404，响应体不含内部依据/私密字段）；
 *      丙本人与获准工作人员（host）可以；
 *   5. 普通表格、合法站内链接可用；外部链接为受控确认面板，未许可行为不触发；
 *   6. 个人结论更改只影响单个案件，共用说明更新影响全部未签收回执；
 *   7. 乙签收后再出 v3，乙冻结在 v2；历史答复始终为归档快照。
 *
 * 用法：node tools/verify-replies.mjs
 * 环境：BASE_OFFICIAL / BASE_COMMUNITY / BASE_HOST 可覆盖端口。
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const BASE = {
  official: process.env.BASE_OFFICIAL ?? 'http://127.0.0.1:8080',
  community: process.env.BASE_COMMUNITY ?? 'http://127.0.0.1:8081',
  host: process.env.BASE_HOST ?? 'http://127.0.0.1:8082',
};

const JIA_CASE = 'case-2026-18-jia';
const YI_CASE = 'case-2026-18-yi';
const BING_CASE = 'case-2026-19-bing';
const HIST_CASE = 'case-2025-41-hist';
const STMT_ID = 'stmt-noise-2026';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* 尚未就绪 */ }
    if (Date.now() > deadline) throw new Error(`等待服务超时: ${url}`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

/** 直接走 API 登录，返回令牌（用于跨人权限的接口级断言）。 */
async function apiLogin(base, username, password) {
  const res = await fetch(`${base}/api/resident/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`登录失败 ${username}: ${res.status}`);
  return (await res.json()).token;
}

async function apiGet(base, token, urlPath) {
  const res = await fetch(`${base}${urlPath}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function hostLoginApi() {
  const res = await fetch(`${BASE.host}/api/host/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'host', password: 'Hearing-2026!' }),
  });
  return (await res.json()).token;
}

async function portalLogin(context, base, username, password, displayName) {
  const page = await context.newPage();
  await page.goto(`${base}/?portal=1`, { waitUntil: 'networkidle' });
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.click('[data-testid="resident-login-submit"]');
  await page.waitForSelector('[data-testid="resident-case-list"]', { timeout: 10000 });
  const who = await page.textContent('[data-testid="portal-who"]');
  check(`${displayName} 会话登录成功并只看到本人入口`, who.includes(displayName));
  return page;
}

const STMT_V2_HTML =
  '<h3>共用说明第二版</h3>' +
  '<table><thead><tr><th>项目</th><th>安排</th></tr></thead>' +
  '<tbody><tr><td>周六夜间</td><td>全天停止高噪声作业</td></tr></tbody></table>' +
  '<p>站内见<a href="/agenda/agenda-noise-binhe">公开日历（站内链接）</a>，' +
  '站外见<a href="https://www.example.gov.cn/noise-v2">外部说明（站外链接）</a>。</p>' +
  '<p>第二版新增：夜间高噪声作业统一提前至二十三时结束。V2_MARKER 生效。</p>' +
  '<script>window.__pwned=1;</script><img src=x onerror="window.__pwned=1">' +
  '<iframe src="https://evil.example"></iframe>';

const STMT_V3_HTML =
  '<p>共用说明第三版：仅用于验证签收冻结——未签收者可见 V3_MARKER，已签收者不可见。</p>';

async function main() {
  // 0. 复位演示数据并确保已有发行可供静态服务。
  fs.rmSync(path.join(ROOT, 'data/db.json'), { force: true });
  if (!fs.existsSync(path.join(ROOT, 'releases/current.json'))) {
    spawnSync(process.execPath, ['tools/build-release.mjs', '--issue', 'R1', '--release', '1.0.0'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
  }

  const server = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, stdio: 'pipe' });
  server.stdout.on('data', (d) => process.stdout.write(`  [server] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`  [server!] ${d}`));

  const browser = await chromium.launch({ headless: true });
  try {
    await waitForServer(`${BASE.official}/api/agenda`);
    await waitForServer(`${BASE.community}/api/agenda`);
    await waitForServer(`${BASE.host}/api/agenda`);

    // 三个相互隔离的会话（独立 Cookie/存储）。
    const ctxJia = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const ctxYi = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const ctxBing = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const dialogErrors = [];
    for (const ctx of [ctxJia, ctxYi, ctxBing]) {
      ctx.on('page', (p) => p.on('dialog', (d) => {
        dialogErrors.push(`意外弹窗: ${d.message()}`);
        d.dismiss().catch(() => undefined);
      }));
    }

    const pageJia = await portalLogin(ctxJia, BASE.official, 'jia', 'Jia-2026!', '居民甲');
    const pageYi = await portalLogin(ctxYi, BASE.community, 'yi', 'Yi-2026!', '居民乙');
    const pageBing = await portalLogin(ctxBing, BASE.official, 'bing', 'Bing-2026!', '居民丙');

    // —— 1. 两个同号意见 + 一份历史答复 ——
    const tokenJia = await apiLogin(BASE.official, 'jia', 'Jia-2026!');
    const tokenYi = await apiLogin(BASE.community, 'yi', 'Yi-2026!');
    const tokenBing = await apiLogin(BASE.official, 'bing', 'Bing-2026!');
    const jiaMe = await apiGet(BASE.official, tokenJia, '/api/resident/me');
    const yiMe = await apiGet(BASE.community, tokenYi, '/api/resident/me');
    const bingMe = await apiGet(BASE.official, tokenBing, '/api/resident/me');
    const jiaView = await apiGet(BASE.official, tokenJia, `/api/resident/cases/${JIA_CASE}`);
    const yiView0 = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${YI_CASE}`);
    check('甲、乙两份意见同号（听复字〔2026〕第 18 号）',
      jiaView.body.serial === yiView0.body.serial && jiaView.body.serial.includes('第 18 号'),
      jiaView.body.serial);
    check('甲回执初始已签收并冻结在共用说明 v1',
      jiaView.body.receipt.signed === true
      && jiaView.body.statement.effectiveVersion === 1
      && jiaView.body.statement.frozen === true);
    check('乙回执初始待签收并跟随最新版 v1',
      yiView0.body.receipt.signed === false
      && yiView0.body.statement.effectiveVersion === 1
      && yiView0.body.statement.frozen === false);
    const histSummary = jiaMe.body.cases.find((c) => c.id === HIST_CASE);
    check('甲名下存在一份已归档历史答复', Boolean(histSummary) && histSummary.archived === true);
    check('乙、丙入口看不到彼此的案件（各自只列出本人案件）',
      yiMe.body.cases.every((c) => c.id !== BING_CASE && c.id !== JIA_CASE)
      && bingMe.body.cases.length === 1 && bingMe.body.cases[0].id === BING_CASE,
      `乙 ${yiMe.body.cases.length} 件 / 丙 ${bingMe.body.cases.length} 件`);

    // —— 2. 网页内容：表格、站内链接、受控外链、未许可行为 ——
    await pageYi.click(`[data-testid="case-${YI_CASE}"]`);
    await pageYi.waitForSelector('[data-testid="receipt"]');
    const tableRows = await pageYi.locator('[data-testid="statement-html"] table tr').count();
    check('普通表格正常渲染（表头+两行数据）', tableRows === 3, `${tableRows} 行`);
    const internalHref = await pageYi.getAttribute('[data-testid="statement-html"] a[href^="/"]', 'href');
    check('合法站内链接保留可点击 href', internalHref === '/agenda/agenda-noise-binhe', internalHref);
    const externalHref = await pageYi.getAttribute('[data-testid="statement-html"] a[data-external]', 'data-external');
    check('站外链接仅保留 data-external、无直跳 href',
      externalHref === 'https://www.example.gov.cn/noise-standard'
      && (await pageYi.locator('[data-testid="statement-html"] a[data-external]').count()) === 1
      && (await pageYi.$('[data-testid="statement-html"] a[href^="http"]')) === null,
      externalHref);

    // 点击站外链接：弹出站内确认面板，不发生跳转。
    await pageYi.click('[data-testid="statement-html"] a[data-external]');
    await pageYi.waitForSelector('[data-testid="external-confirm"]');
    const confirmUrl = await pageYi.textContent('[data-testid="external-url"]');
    check('受控外部行为先弹站内确认面板且默认不跳转', confirmUrl.includes('example.gov.cn'));
    await pageYi.click('[data-testid="external-confirm-cancel"]');
    await pageYi.waitForSelector('[data-testid="external-confirm"]', { state: 'detached' });
    // 再次打开并确认：新标签打开目标地址（离线环境只校验弹窗创建与目标 href）。
    await pageYi.click('[data-testid="statement-html"] a[data-external]');
    await pageYi.waitForSelector('[data-testid="external-confirm"]');
    const goHref = await pageYi.getAttribute('[data-testid="external-confirm-go"]', 'href');
    const popupPromise = pageYi.waitForEvent('popup', { timeout: 5000 });
    await pageYi.click('[data-testid="external-confirm-go"]');
    const popup = await popupPromise;
    check('确认后才在新标签打开外部地址（默认不触发，确认后触发）',
      goHref === 'https://www.example.gov.cn/noise-standard' && popup !== null,
      `go-href=${goHref}`);
    await popup.close();

    // —— 3. 调试信息与复制正文三处一致 ——
    await pageYi.click('[data-testid="diag-toggle"]');
    const diagText = await pageYi.textContent('[data-testid="diag-body"]');
    const diag = JSON.parse(diagText);
    check('调试信息含版本/冻结/表格/链接能力与剥离记录结构',
      diag.statement.hasTable === true
      && diag.statement.hasInternalLink === true
      && diag.statement.hasExternalLink === true
      && Array.isArray(diag.statement.blockedAtApproval)
      && diag.isPrivate === false
      && !('internalBasis' in diag) && !('privateFields' in diag));
    await pageYi.click('[data-testid="receipt-copy"]');
    await pageYi.waitForSelector('text=已复制到剪贴板');
    const clipboard = await pageYi.evaluate(async () => await navigator.clipboard.readText());
    check('复制正文与服务端规范纯文本一致',
      clipboard === yiView0.body.plainText,
      `剪贴板 ${clipboard.length} 字 / 接口 ${yiView0.body.plainText.length} 字`);
    check('复制正文保留表格制表符与链接地址',
      clipboard.includes('\t') && clipboard.includes('[站内：/agenda/agenda-noise-binhe]')
      && clipboard.includes('[外部链接：https://www.example.gov.cn/noise-standard]'));

    // 切回本人回执列表再重新打开。
    await pageYi.click('[data-testid="portal-back"]');
    await pageYi.waitForSelector('[data-testid="resident-case-list"]');
    await pageYi.click(`[data-testid="case-${YI_CASE}"]`);
    await pageYi.waitForSelector('[data-testid="receipt"]');
    check('切回本人回执列表后可再次打开同一份回执',
      await pageYi.isVisible('[data-testid="receipt-statement"]'));

    // —— 4. 丙的私密字段：本人/工作人员可见，甲乙不可取得 ——
    await pageBing.click(`[data-testid="case-${BING_CASE}"]`);
    await pageBing.waitForSelector('[data-testid="private-fields"]');
    const bingPhone = await pageBing.textContent('[data-testid="private-contactPhone"]');
    check('丙本人会话可见全部私密字段', bingPhone.includes('13900001234'));
    const bingView = await apiGet(BASE.official, tokenBing, `/api/resident/cases/${BING_CASE}`);
    check('丙接口视图含 privateFields 且不含 internalBasis',
      bingView.body.privateFields?.contactPhone === '13900001234'
      && !('internalBasis' in bingView.body));
    // 丙会话切回本人回执列表再重开，并复制正文：正文只含共用说明+个人结论，
    // 不包含任何私密字段值（私密字段仅在独立卡片向本人展示）。
    await pageBing.click('[data-testid="portal-back"]');
    await pageBing.waitForSelector('[data-testid="resident-case-list"]');
    await pageBing.click(`[data-testid="case-${BING_CASE}"]`);
    await pageBing.waitForSelector('[data-testid="receipt"]');
    await pageBing.click('[data-testid="receipt-copy"]');
    await pageBing.waitForSelector('text=已复制到剪贴板');
    const bingClipboard = await pageBing.evaluate(async () => await navigator.clipboard.readText());
    check('丙会话复制正文与服务端纯文本一致且不含私密字段',
      bingClipboard === bingView.body.plainText
      && !bingClipboard.includes('13900001234')
      && !bingClipboard.includes('周某某')
      && !bingClipboard.includes('4421'),
      `${bingClipboard.length} 字`);
    const yiToBing = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${BING_CASE}`);
    const yiToBingPriv = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${BING_CASE}/private-fields`);
    const jiaToBing = await apiGet(BASE.official, tokenJia, `/api/resident/cases/${BING_CASE}/private-fields`);
    check('甲、乙均不能取得丙的案件与私密字段（404，不暴露存在性）',
      yiToBing.status === 404 && yiToBingPriv.status === 404 && jiaToBing.status === 404);
    const hostToken = await hostLoginApi();
    const hostBing = await fetch(`${BASE.host}/api/host/reply-cases/${BING_CASE}/private-fields`, {
      headers: { authorization: `Bearer ${hostToken}` },
    }).then((r) => r.json());
    check('获准工作人员（host）可代查丙的私密字段',
      hostBing.privateFields?.homeAddress === '老城东街 12 号 3 单元 502 室');
    const noToken = await fetch(`${BASE.host}/api/host/reply-cases`);
    check('主持端接口无令牌拒绝访问', noToken.status === 401);

    // 甲页面也打开回执，作为“已签收仍查旧文”的观察窗口。
    await pageJia.click(`[data-testid="case-${JIA_CASE}"]`);
    await pageJia.waitForSelector('[data-testid="receipt"]');
    const jiaBadgeBefore = await pageJia.textContent('[data-testid="version-badge"]');
    // 甲会话同样核对调试信息与复制正文（复制内容＝共用说明+个人结论，不含私密字段）。
    await pageJia.click('[data-testid="diag-toggle"]');
    const jiaDiag = JSON.parse(await pageJia.textContent('[data-testid="diag-body"]'));
    check('甲会话调试信息标明已签收且冻结在第 1 版',
      jiaDiag.receiptSigned === true && jiaDiag.statement.effectiveVersion === 1
      && jiaDiag.statement.frozen === true);
    await pageJia.click('[data-testid="receipt-copy"]');
    await pageJia.waitForSelector('text=已复制到剪贴板');
    const jiaClipboard = await pageJia.evaluate(async () => await navigator.clipboard.readText());
    check('甲会话复制正文与甲回执服务端纯文本一致', jiaClipboard === jiaView.body.plainText,
      `${jiaClipboard.length} 字`);

    // —— 5. 主持端批准共用说明 v2（含未许可内容，验证消毒与生效时效）——
    const hostPage = await browser.newPage();
    await hostPage.goto(`${BASE.host}/`, { waitUntil: 'networkidle' });
    await hostPage.fill('input[name="username"]', 'host');
    await hostPage.fill('input[name="password"]', 'Hearing-2026!');
    await hostPage.click('[data-testid="host-login-submit"]');
    await hostPage.waitForSelector('[data-testid="reply-case-list"]');
    await hostPage.click(`[data-testid="reply-case-${YI_CASE}"]`);
    await hostPage.waitForSelector(`[data-testid="stmt-editor-${STMT_ID}"]`);
    await hostPage.fill('[data-testid="stmt-draft"]', STMT_V2_HTML);
    await hostPage.fill('[data-testid="stmt-note"]', '第二版：夜间作业提前结束并补强链接示例');
    const t0 = Date.now();
    await hostPage.click('[data-testid="stmt-approve"]');
    // 乙页面 400ms 轮询：等待 v2 标记出现并计时。
    await pageYi.waitForFunction(
      () => document.body.innerText.includes('V2_MARKER'),
      { timeout: 5000 },
    );
    const elapsedV2 = Date.now() - t0;
    check('批准后 1.5 秒内乙可见新回执（v2）', elapsedV2 <= 1500, `${elapsedV2} ms`);
    const yiAfter = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${YI_CASE}`);
    check('乙的生效版本推进到第 2 版且未冻结',
      yiAfter.body.statement.effectiveVersion === 2 && yiAfter.body.statement.frozen === false);
    const hostNotice = await hostPage.textContent('[data-testid="reply-notice"]');
    check('主持端回传消毒剥离记录（script/img/iframe 被剥离）',
      hostNotice.includes('剥离') && hostNotice.includes('<script>')
      && hostNotice.includes('<img>') && hostNotice.includes('<iframe>'));
    check('乙页面 DOM 中不存在 script/iframe/img 注入且未执行任何脚本',
      (await pageYi.locator('[data-testid="statement-html"] script').count()) === 0
      && (await pageYi.locator('[data-testid="statement-html"] iframe').count()) === 0
      && (await pageYi.locator('[data-testid="statement-html"] img').count()) === 0
      && (await pageYi.evaluate(() => window.__pwned === undefined)) === true
      && dialogErrors.length === 0,
      dialogErrors.join('; '));

    // 甲仍查旧文。
    await pageJia.waitForTimeout(1600); // 跨过若干个 400ms 轮询周期。
    const jiaText = await pageJia.textContent('[data-testid="receipt-statement"]');
    const jiaAfter = await apiGet(BASE.official, tokenJia, `/api/resident/cases/${JIA_CASE}`);
    const jiaBadgeAfter = await pageJia.locator('[data-testid="version-badge"]').first();
    check('共用说明更新后甲仍查旧文（冻结 v1，无 V2 标记，徽章仍标注冻结在第 1 版）',
      !jiaText.includes('V2_MARKER')
      && jiaAfter.body.statement.effectiveVersion === 1
      && (await jiaBadgeAfter.getAttribute('data-frozen')) === 'true'
      && (await jiaBadgeAfter.textContent()).includes('冻结在第 1 版'));

    // —— 6. 个人结论更改：只影响单个案件 ——
    await hostPage.fill(`[data-testid="personal-draft-${YI_CASE}"]`,
      '<p>个人结论第二版：纸质材料提前十日张贴（由七日调整为十日）。PERSONAL_YI_V2</p>');
    const tp0 = Date.now();
    await hostPage.click(`[data-testid="personal-update-${YI_CASE}"]`);
    await pageYi.waitForFunction(
      () => document.body.innerText.includes('PERSONAL_YI_V2'),
      { timeout: 5000 },
    );
    const elapsedPersonal = Date.now() - tp0;
    check('个人结论更改后 1.5 秒内在乙的回执生效', elapsedPersonal <= 1500, `${elapsedPersonal} ms`);
    const yiPersonalAfter = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${YI_CASE}`);
    check('乙个人结论推进到第 2 版，共用说明仍为第 2 版（两类版本独立）',
      yiPersonalAfter.body.personal.effectiveVersion === 2
      && yiPersonalAfter.body.statement.effectiveVersion === 2);

    // 甲的个人结论也出 v2，但甲已签收，回执保持 v1。
    await hostPage.click(`[data-testid="reply-case-${JIA_CASE}"]`);
    await hostPage.waitForSelector(`[data-testid="personal-draft-${JIA_CASE}"]`);
    await hostPage.fill(`[data-testid="personal-draft-${JIA_CASE}"]`,
      '<p>个人结论第二版（甲）：补充短信提醒。PERSONAL_JIA_V2</p>');
    await hostPage.click(`[data-testid="personal-update-${JIA_CASE}"]`);
    await hostPage.waitForSelector('text=个人结论已更新到第 2 版');
    await pageJia.waitForTimeout(1200);
    const jiaPersonalText = await pageJia.textContent('[data-testid="receipt-personal"]');
    const jiaAfter2 = await apiGet(BASE.official, tokenJia, `/api/resident/cases/${JIA_CASE}`);
    check('甲的个人结论虽出新版，已签收回执仍冻结在第 1 版',
      !jiaPersonalText.includes('PERSONAL_JIA_V2')
      && jiaAfter2.body.personal.effectiveVersion === 1
      && jiaAfter2.body.personal.currentVersion === 2);
    check('个人结论更改不越界：乙看不到甲的 PERSONAL_JIA_V2',
      !(await pageYi.evaluate(() => document.body.innerText.includes('PERSONAL_JIA_V2'))));

    // —— 7. 乙签收 → 冻结 v2；随后 v3 对乙不可见 ——
    await pageYi.click('[data-testid="receipt-sign"]');
    await pageYi.waitForSelector('[data-testid="receipt-signed"]');
    const yiSigned = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${YI_CASE}`);
    check('乙签收后冻结当前版本（共用说明 v2 / 个人结论 v2）',
      yiSigned.body.receipt.signed === true
      && yiSigned.body.statement.effectiveVersion === 2
      && yiSigned.body.personal.effectiveVersion === 2
      && yiSigned.body.statement.frozen === true);
    await hostPage.click(`[data-testid="reply-case-${YI_CASE}"]`);
    await hostPage.waitForSelector('[data-testid="stmt-draft"]');
    await hostPage.fill('[data-testid="stmt-draft"]', STMT_V3_HTML);
    await hostPage.fill('[data-testid="stmt-note"]', '第三版：签收冻结验证');
    await hostPage.click('[data-testid="stmt-approve"]');
    await hostPage.waitForSelector('text=已批准第 3 版');
    await pageYi.waitForTimeout(1200);
    const yiFinal = await apiGet(BASE.community, tokenYi, `/api/resident/cases/${YI_CASE}`);
    check('v3 批准后乙仍冻结在 v2（签收之后的更新不改变回执）',
      yiFinal.body.statement.effectiveVersion === 2
      && !(await pageYi.evaluate(() => document.body.innerText.includes('V3_MARKER'))));

    // 丙尚未签收：v3 对丙生效（同一共用说明的生效范围）。
    const bingAfterV3 = await apiGet(BASE.official, tokenBing, `/api/resident/cases/${BING_CASE}`);
    check('共用说明 v3 对未签收的丙生效（影响范围＝全部未签收回执）',
      bingAfterV3.body.statement.effectiveVersion === 3
      && bingAfterV3.body.statement.html.includes('V3_MARKER'));

    // —— 8. 历史答复：归档快照，不跟随任何版本 ——
    await pageJia.click('[data-testid="portal-back"]');
    await pageJia.click(`[data-testid="case-${HIST_CASE}"]`);
    await pageJia.waitForSelector('[data-testid="archive-tag"]');
    const histView = await apiGet(BASE.official, tokenJia, `/api/resident/cases/${HIST_CASE}`);
    check('历史答复为不可变归档快照（无版本跟随、无签收按钮）',
      histView.body.archived === true
      && histView.body.statement.frozen === true
      && histView.body.statement.effectiveVersion === null
      && (await pageJia.$('[data-testid="receipt-sign"]')) === null);
    const histRows = await pageJia.locator('[data-testid="statement-html"] table tr').count();
    check('历史答复中的普通表格同样可查阅', histRows === 2, `${histRows} 行`);

    // —— 9. 主持端可见内部依据，居民端任何视图都不含 ——
    const hostCase = await fetch(`${BASE.host}/api/host/reply-cases/${BING_CASE}`, {
      headers: { authorization: `Bearer ${hostToken}` },
    }).then((r) => r.json());
    check('主持端可查内部依据（含受限知悉条目）与版本历史',
      hostCase.internalBasis.length === 2
      && hostCase.internalBasis.some((b) => b.restricted === true)
      && hostCase.statementVersions.length === 3);
    for (const view of [jiaView.body, yiView0.body, bingView.body, histView.body]) {
      if ('internalBasis' in view) throw new Error('居民视图泄漏内部依据');
    }
    check('全部居民视图均不含 internalBasis 字段', true);

    // —— 10. 生效范围与等待对比汇总 ——
    console.log('\n== 生效范围与等待对比 ==');
    console.log(`  共用说明更新：影响全部“未签收”回执（乙 v1→v2、丙跟进到 v3），已签收的甲冻结 v1、乙签收后冻结 v2；等待 ≤ 400ms 轮询周期，实测 v2 用时 ${elapsedV2} ms`);
    console.log(`  个人结论更改：仅影响该案件本人（乙 PERSONAL_YI_V2），其他案件不可见；甲出新版但本人回执因签收冻结，实测用时 ${elapsedPersonal} ms`);
    console.log('  签收动作：立即把两类内容冻结在当前版本，后续更新不再进入该回执；历史答复永久归档不可变');
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n== 回执验证完成：${results.length - failed.length}/${results.length} 项通过 ==`);
  if (failed.length > 0) {
    console.error('未通过项：');
    for (const f of failed) console.error(`  ❌ ${f.name} ${f.detail}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n[verify-replies] 失败: ${err.stack || err.message}`);
  process.exit(1);
});
