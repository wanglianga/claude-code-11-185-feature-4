/**
 * server/store.mjs
 *
 * JSON 文件存储：议项、意见、主持人账号与令牌，以及本题的
 * “相近意见答复”数据：
 *  - 居民账号（甲/乙/丙）与居民登录令牌；
 *  - 版本化的共用说明（主持端批准出新版本，已签收的回执冻结旧版本）；
 *  - 答复案件与个人回执（个人结论版本化、签收快照、内部依据）；
 *  - 丙的私密字段（仅本人与获准工作人员可见）。
 *
 * 仅用于本演示的隔离开发与测试，不作为生产配置。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sanitizeHtml } from './sanitize.mjs';

const DATA_DIR = path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SCHEMA_VERSION = 2;

/** 种子文案落库前统一过白名单消毒，保证与主持端批准的内容形态一致。 */
const safe = (html) => sanitizeHtml(html).html;

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

/** 共用说明 v1 的原始 HTML（白名单标签；表格、站内链接、受控站外链接各一）。 */
const STMT_V1_HTML = `
<h3>一、办理依据与引用批注</h3>
<blockquote cite="/entries/official.html#charter"><p>夜间施工时段安排应当兼顾工程进度与居民休息权。</p><cite>《社区听证章程（公开版）》第十二条</cite></blockquote>
<p>三位居民就滨河路夜间施工时段与听证安排提出相近意见，经受理、核查后统一说明如下。</p>
<h3>二、施工时段对照表</h3>
<table>
<thead><tr><th>时段</th><th>现行安排</th><th>调整后安排</th></tr></thead>
<tbody>
<tr><td>工作日夜间</td><td>22:00 至次日 6:00</td><td>23:00 至次日 5:30</td></tr>
<tr><td>周六夜间</td><td>照常施工</td><td>停止高噪声作业</td></tr>
</tbody>
</table>
<h3>三、查阅与确认</h3>
<p>公开日历见<a href="/agenda/agenda-noise-binhe">本议项公开日历（站内链接）</a>；
噪声限值说明见<a href="https://www.example.gov.cn/noise-standard">市生态环境局公开说明（站外链接）</a>，
离开本站前页面会再次请您确认，不会自动跳转。</p>
`.trim();

/** 历史答复的冻结快照（一份历史答复，同样只含白名单内容）。 */
const HISTORICAL_HTML = `
<h3>2025 年同类诉求办理情况</h3>
<table>
<thead><tr><th>批次</th><th>诉求摘要</th><th>办理结论</th></tr></thead>
<tbody><tr><td>2025 年第 41 号</td><td>夜间施工噪声</td><td>调整作业时段并公示</td></tr></tbody>
</table>
<p>当时的公开章程见<a href="/entries/official.html#charter">站内公开章程</a>。</p>
`.trim();

/** 初始种子数据。 */
function seed() {
  const hostSalt = crypto.randomBytes(8).toString('hex');
  const resident = (id, username, displayName, password) => {
    const salt = crypto.randomBytes(8).toString('hex');
    return { id, username, displayName, salt, passwordHash: hashPassword(password, salt) };
  };
  const residents = [
    resident('resident-jia', 'jia', '居民甲', 'Jia-2026!'),
    resident('resident-yi', 'yi', '居民乙', 'Yi-2026!'),
    resident('resident-bing', 'bing', '居民丙', 'Bing-2026!'),
  ];

  const sharedStatements = [
    {
      id: 'stmt-noise-2026',
      title: '滨河路夜间施工时段相近意见的共用说明',
      currentVersion: 1,
      citations: [
        {
          id: 'cite-charter',
          quoteHtml: '夜间施工时段安排应当兼顾工程进度与居民休息权。',
          sourceType: 'public',
          sourceLabel: '《社区听证章程（公开版）》第十二条',
          locator: '/entries/official.html#charter',
        },
        {
          id: 'cite-calendar',
          quoteHtml: '补开听证日以获准公开日历为准。',
          sourceType: 'public',
          sourceLabel: '公开听证日历',
          locator: '/agenda/agenda-noise-binhe',
        },
      ],
      versions: [
        {
          version: 1,
          html: safe(STMT_V1_HTML),
          note: '首次批准版本',
          approvedBy: 'host',
          approvedAt: '2026-12-03T02:00:00.000Z',
          dropped: [],
        },
      ],
    },
  ];

  const replyCases = [
    {
      id: 'case-2026-18-jia',
      serial: '听复字〔2026〕第 18 号',
      residentId: 'resident-jia',
      agendaId: 'agenda-noise-binhe',
      subject: '滨河路夜间施工时段调整（两份同号意见之一）',
      isPrivate: false,
      archived: false,
      sharedStatementId: 'stmt-noise-2026',
      opinion: {
        ref: 'YJ-2026-1107-甲',
        submittedAt: '2026-12-02T09:12:00.000Z',
        body: '建议把听证时间调整到周六上午，方便上班族参加，并请公开夜间施工时段对照表。',
      },
      personalHistory: [
        {
          version: 1,
          html: safe('<p>针对您提出的“听证调整至周六上午”建议，<strong>个人结论：采纳</strong>。本轮听证调整至周六上午举行，具体时间以公开日历为准。</p>'),
          updatedBy: 'host',
          updatedAt: '2026-12-03T02:05:00.000Z',
        },
      ],
      receipt: {
        signed: true,
        signedAt: '2026-12-03T03:10:00.000Z',
        frozenStatementVersion: 1,
        frozenPersonalVersion: 1,
      },
      internalBasis: [
        { ref: '内部办文单 BN-2026-031', note: '受理核查记录：与乙、丙两份意见并案办理。', at: '2026-12-02T14:00:00.000Z' },
      ],
      privateFields: null,
    },
    {
      id: 'case-2026-18-yi',
      serial: '听复字〔2026〕第 18 号',
      residentId: 'resident-yi',
      agendaId: 'agenda-noise-binhe',
      subject: '滨河路夜间施工时段调整（两份同号意见之一）',
      isPrivate: false,
      archived: false,
      sharedStatementId: 'stmt-noise-2026',
      opinion: {
        ref: 'YJ-2026-1107-乙',
        submittedAt: '2026-12-02T10:04:00.000Z',
        body: '希望听证材料提前一周在社区公告栏张贴纸质版，方便不常上网的居民查阅。',
      },
      personalHistory: [
        {
          version: 1,
          html: safe('<p>针对您提出的“公告栏张贴纸质材料”建议，<strong>个人结论：采纳</strong>。听证材料将于听证日前七日在社区公告栏张贴纸质版。</p>'),
          updatedBy: 'host',
          updatedAt: '2026-12-03T02:06:00.000Z',
        },
      ],
      receipt: {
        signed: false,
        signedAt: null,
        frozenStatementVersion: null,
        frozenPersonalVersion: null,
      },
      internalBasis: [
        { ref: '内部办文单 BN-2026-031', note: '受理核查记录：与甲、丙两份意见并案办理。', at: '2026-12-02T14:05:00.000Z' },
      ],
      privateFields: null,
    },
    {
      id: 'case-2026-19-bing',
      serial: '听复字〔2026〕第 19 号',
      residentId: 'resident-bing',
      agendaId: 'agenda-noise-binhe',
      subject: '滨河路夜间施工时段调整（含个人私密安排的私人入口）',
      isPrivate: true,
      archived: false,
      sharedStatementId: 'stmt-noise-2026',
      opinion: {
        ref: 'YJ-2026-1108-丙',
        submittedAt: '2026-12-02T11:20:00.000Z',
        body: '因健康原因需要避开夜间噪声，并申请无障碍通道与上门告知安排。',
      },
      personalHistory: [
        {
          version: 1,
          html: safe('<p>针对您的健康情况与无障碍诉求，<strong>个人结论：采纳并个案办理</strong>。将安排工作人员上门告知，并预留无障碍通道。</p>'),
          updatedBy: 'host',
          updatedAt: '2026-12-03T02:08:00.000Z',
        },
      ],
      receipt: {
        signed: false,
        signedAt: null,
        frozenStatementVersion: null,
        frozenPersonalVersion: null,
      },
      internalBasis: [
        { ref: '内部办文单 BN-2026-032', note: '受理核查记录：含健康与走访信息，限制知悉范围。', at: '2026-12-02T15:00:00.000Z' },
        { ref: '私密走访记录 SF-2026-007', note: '入户走访情况与无障碍需求核对（限本人与获准工作人员）。', at: '2026-12-02T16:30:00.000Z', restricted: true },
      ],
      // 私密字段：只在丙本人或主持人（获准工作人员）的视图中出现。
      privateFields: {
        realName: '周某某',
        contactPhone: '13900001234',
        homeAddress: '老城东街 12 号 3 单元 502 室',
        idLastFour: '4421',
        healthNote: '夜间噪声敏感，需要安静休息环境',
        visitPlan: '2026-12-18 上午上门告知，由工作人员李姓经办人联系',
      },
    },
    {
      id: 'case-2025-41-hist',
      serial: '听复字〔2025〕第 41 号',
      residentId: 'resident-jia',
      agendaId: 'agenda-noise-binhe',
      subject: '历史答复：2025 年夜间施工噪声批次（已归档，内容冻结）',
      isPrivate: false,
      archived: true,
      sharedStatementId: null,
      opinion: {
        ref: 'YJ-2025-0901-甲',
        submittedAt: '2025-11-28T08:00:00.000Z',
        body: '反映夜间施工噪声影响休息，要求公示施工时段。',
      },
      // 历史答复自带不可变快照，不再跟随任何共用说明版本。
      frozenSnapshot: {
        html: safe(HISTORICAL_HTML),
        personalHtml: safe('<p>历史个人结论：已调整作业时段并在公告栏公示，回执于 2025-12-05 签收。</p>'),
        at: '2025-12-05T07:30:00.000Z',
      },
      personalHistory: [],
      receipt: {
        signed: true,
        signedAt: '2025-12-05T07:30:00.000Z',
        frozenStatementVersion: null,
        frozenPersonalVersion: null,
      },
      internalBasis: [],
      privateFields: null,
    },
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    agenda: [
      {
        id: 'agenda-noise-binhe',
        title: '滨河路夜间施工噪声听证',
        summary: '就滨河路改造工程夜间施工时段与噪声控制措施公开听取居民意见。',
        venue: '社区活动中心二层听证室',
        hearingDate: '2026-12-20',
        organizer: '滨河路改造项目部',
      },
      {
        id: 'agenda-parking-oldtown',
        title: '老城区停车收费调整听证',
        summary: '就老城区路侧停车收费时段与费率调整方案公开听取居民意见。',
        venue: '老城东街 12 号会议室',
        // 演示用异常数据：公历中不存在该日期，公开日期组件会抛出 HearingDateError。
        hearingDate: '2026-02-30',
        organizer: '区停车管理办公室',
      },
      {
        id: 'agenda-garden-renovation',
        title: '社区花园改造方案听证',
        summary: '就社区中心花园改造方案（植被调整与休憩设施增设）公开听取居民意见。',
        venue: '社区服务中心多功能厅',
        hearingDate: '2027-01-15',
        organizer: '社区园林工作站',
      },
    ],
    opinions: [
      {
        id: 'op-seed-1',
        agendaId: 'agenda-garden-renovation',
        nickname: '梧桐里居民',
        contact: '',
        body: '建议保留花园东侧的两棵老树，树下增设靠背座椅，方便老人晨练后休息。',
        status: 'replied',
        submittedAt: '2026-12-01T09:20:00.000Z',
        reply: {
          body: '已采纳。改造方案已保留东侧两棵老树，并在树荫下增设四组靠背座椅。',
          publishedAt: '2026-12-03T02:00:00.000Z',
        },
      },
    ],
    host: {
      username: 'host',
      salt: hostSalt,
      passwordHash: hashPassword('Hearing-2026!', hostSalt),
    },
    tokens: {},
    residents,
    residentTokens: {},
    sharedStatements,
    replyCases,
  };
}

export class Store {
  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DB_FILE)) {
      this.db = seed();
      this.save();
    } else {
      this.db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      // 结构升级：旧库没有答复案件数据时重新播种（演示库，不做迁移）。
      if (this.db.schemaVersion !== SCHEMA_VERSION || !Array.isArray(this.db.replyCases)) {
        const fresh = seed();
        this.db = { ...this.db, ...fresh };
        this.save();
      }
    }
  }

  save() {
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  }

  listAgenda() {
    return this.db.agenda.map((item) => this.publicAgenda(item));
  }

  getAgenda(id) {
    const item = this.db.agenda.find((a) => a.id === id);
    return item ? this.publicAgenda(item) : null;
  }

  /** 公开视图：附带获准答复。 */
  publicAgenda(item) {
    const approvedReplies = this.db.opinions
      .filter((op) => op.agendaId === item.id && op.status === 'replied' && op.reply)
      .map((op) => ({
        id: `reply-${op.id}`,
        opinionId: op.id,
        body: op.reply.body,
        publishedAt: op.reply.publishedAt,
      }));
    return { ...item, approvedReplies };
  }

  addOpinion({ agendaId, nickname, contact, body }) {
    const id = `op-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const opinion = {
      id,
      agendaId,
      nickname,
      contact,
      body,
      status: 'received',
      submittedAt: new Date().toISOString(),
    };
    this.db.opinions.push(opinion);
    this.save();
    return opinion;
  }

  listOpinions() {
    return this.db.opinions;
  }

  getOpinion(id) {
    return this.db.opinions.find((op) => op.id === id) ?? null;
  }

  acceptOpinion(id) {
    const op = this.getOpinion(id);
    if (!op) return null;
    if (op.status === 'received') {
      op.status = 'accepted';
      this.save();
    }
    return op;
  }

  replyOpinion(id, body) {
    const op = this.getOpinion(id);
    if (!op) return null;
    op.status = 'replied';
    op.reply = { body, publishedAt: new Date().toISOString() };
    this.save();
    return op;
  }

  checkHost(username, password) {
    const host = this.db.host;
    if (username !== host.username) return false;
    return hashPassword(password, host.salt) === host.passwordHash;
  }

  issueToken() {
    const token = crypto.randomBytes(16).toString('hex');
    this.db.tokens[token] = Date.now();
    this.save();
    return token;
  }

  validToken(token) {
    return Boolean(token && this.db.tokens[token]);
  }

  // —— 居民账号与回执 ——

  checkResident(username, password) {
    const resident = this.db.residents.find((r) => r.username === username);
    if (!resident) return null;
    if (hashPassword(password, resident.salt) !== resident.passwordHash) return null;
    return resident;
  }

  issueResidentToken(residentId) {
    const token = crypto.randomBytes(16).toString('hex');
    this.db.residentTokens[token] = { residentId, at: Date.now() };
    this.save();
    return token;
  }

  residentFromToken(token) {
    const record = token && this.db.residentTokens[token];
    if (!record) return null;
    return this.db.residents.find((r) => r.id === record.residentId) ?? null;
  }

  getResident(id) {
    return this.db.residents.find((r) => r.id === id) ?? null;
  }

  listCasesForResident(residentId) {
    return this.db.replyCases.filter((c) => c.residentId === residentId);
  }

  getCase(id) {
    return this.db.replyCases.find((c) => c.id === id) ?? null;
  }

  listAllCases() {
    return this.db.replyCases;
  }

  getStatement(id) {
    return this.db.sharedStatements.find((s) => s.id === id) ?? null;
  }

  /** 主持端批准共用说明新版本：返回新版本号。html 需已在路由层消毒。 */
  approveStatementVersion(id, html, note, operator, dropped = []) {
    const stmt = this.getStatement(id);
    if (!stmt) return null;
    const version = stmt.currentVersion + 1;
    stmt.versions.push({
      version,
      html,
      note: note || `第 ${version} 版更新`,
      approvedBy: operator,
      approvedAt: new Date().toISOString(),
      dropped,
    });
    stmt.currentVersion = version;
    this.save();
    return { version, approvedAt: stmt.versions[stmt.versions.length - 1].approvedAt };
  }

  /** 主持端更改个人结论：追加新版本（不影响已签收快照）。 */
  appendPersonalVersion(caseId, html, operator, dropped = []) {
    const item = this.getCase(caseId);
    if (!item || item.archived) return null;
    const version = item.personalHistory.length + 1;
    const record = {
      version,
      html,
      updatedBy: operator,
      updatedAt: new Date().toISOString(),
      dropped,
    };
    item.personalHistory.push(record);
    this.save();
    return record;
  }

  /** 居民签收：冻结当前共用说明版本与个人结论版本。 */
  signReceipt(caseId, residentId) {
    const item = this.getCase(caseId);
    if (!item || item.residentId !== residentId || item.archived) return null;
    if (item.receipt.signed) return item.receipt;
    const stmt = this.getStatement(item.sharedStatementId);
    item.receipt.signed = true;
    item.receipt.signedAt = new Date().toISOString();
    item.receipt.frozenStatementVersion = stmt ? stmt.currentVersion : null;
    item.receipt.frozenPersonalVersion = item.personalHistory.length;
    this.save();
    return item.receipt;
  }
}
