/* =========================================================================
   尊重授权 · Pro License Center — 管理控制台
   零依赖单页应用：路由、渲染、表单与接口调用都在这一个文件里。
   ========================================================================= */

const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

// ---------------------------------------------------------------------------
// 图标
// ---------------------------------------------------------------------------

const svgWrap = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  overview: svgWrap(
    '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  ),
  key: svgWrap(
    '<circle cx="8" cy="15" r="4.2"/><path d="m11 12 8.5-8.5M16 7l3 3M13.5 9.5l3 3"/>',
  ),
  layers: svgWrap(
    '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12.5 9 5 9-5M3 17l9 5 9-5"/>',
  ),
  box: svgWrap(
    '<path d="M20 7.5 12 3 4 7.5v9L12 21l8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  ),
  devices: svgWrap(
    '<rect x="2.5" y="4" width="13" height="10" rx="1.6"/><path d="M6.5 18h5M9 14v4"/><rect x="16.5" y="9" width="5" height="11" rx="1.4"/>',
  ),
  audit: svgWrap(
    '<path d="M5 3h11l3 3v15H5V3Z"/><path d="M15.5 3v3.5H19M8 11h8M8 15h8M8 7h3"/>',
  ),
  settings: svgWrap(
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  ),
  plus: svgWrap('<path d="M12 5v14M5 12h14"/>'),
  download: svgWrap('<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 19h16"/>'),
  copy: svgWrap(
    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15H7"/>',
  ),
  check: svgWrap('<path d="m4.5 12.5 5 5 10-11"/>'),
  alert: svgWrap(
    '<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5M12 17.2v.2"/>',
  ),
  close: svgWrap('<path d="m6 6 12 12M18 6 6 18"/>'),
  refresh: svgWrap(
    '<path d="M20 11a8 8 0 1 0 .6 3M20 4v7h-7"/>',
  ),
  edit: svgWrap(
    '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  ),
  lock: svgWrap(
    '<rect x="4.5" y="10" width="15" height="10.5" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  ),
  shield: svgWrap(
    '<path d="M12 3 4.5 6v5.5c0 4.8 3.1 8 7.5 9.5 4.4-1.5 7.5-4.7 7.5-9.5V6L12 3Z"/><path d="m8.5 12 2.3 2.3 4.7-5"/>',
  ),
  clock: svgWrap(
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  ),
  arrow: svgWrap('<path d="M5 12h14m0 0-5-5m5 5-5 5"/>'),
  logout: svgWrap(
    '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8 6 12l4 4M6 12h10"/>',
  ),
  search: svgWrap('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  eye: svgWrap(
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  ),
  spark: svgWrap(
    '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
  ),
  seal: svgWrap(
    '<path d="M12 3 5 6v5c0 4 2.6 7.4 7 9 4.4-1.6 7-5 7-9V6l-7-3Z"/><path d="M9 11.5h6M12 8.5v6"/>',
  ),
};

function icon(name, className = '') {
  const markup = ICONS[name] || '';
  if (!markup) return '';
  return className
    ? markup.replace('<svg ', `<svg class="${className}" `)
    : markup;
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
}

function fmtDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${fmtDate(value)} ${h}:${min}`;
}

function relativeTime(value) {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return '—';
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? '前' : '后';
  if (abs < 60 * 1000) return '刚刚';
  if (abs < 60 * 60 * 1000) return `${Math.round(abs / 60000)} 分钟${suffix}`;
  if (abs < 24 * 60 * 60 * 1000) return `${Math.round(abs / 3600000)} 小时${suffix}`;
  if (abs < 30 * 86400000) return `${Math.round(abs / 86400000)} 天${suffix}`;
  return fmtDate(value);
}

function validityText(license) {
  if (license.perpetual) return '永久';
  const days = license.daysLeft;
  if (license.status === 'expired') return `${fmtDate(license.validUntil)} 已到期`;
  if (days === null) return fmtDate(license.validUntil);
  if (days <= 0) return `${fmtDate(license.validUntil)} 到期`;
  return `${fmtDate(license.validUntil)} · 余 ${days} 天`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制到剪贴板');
    return;
  } catch {
    /* 部分环境不允许剪贴板 API，退回到 textarea 方案 */
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  try {
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('execCommand returned false');
    toast('已复制到剪贴板');
  } catch {
    area.remove();
    toast('复制失败，请手动选择文本', 'error');
  }
}

function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s ease, transform .25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function statusBadge(license) {
  if (license.status === 'active' && license.expiringSoon) {
    return '<span class="badge expiring">即将到期</span>';
  }
  const map = {
    active: ['active', '有效'],
    expired: ['expired', '已到期'],
    revoked: ['revoked', '已撤销'],
    not_yet: ['not_yet', '未生效'],
  };
  const [cls, label] = map[license.status] || ['expired', esc(license.status || '未知')];
  return `<span class="badge ${cls}">${label}</span>`;
}

function activationBadge(status) {
  if (status === 'active') return '<span class="badge active">使用中</span>';
  return '<span class="badge expired">已解绑</span>';
}

function editionChip(license) {
  const cls = license.editionKey === 'free' ? 'chip' : 'chip quota';
  return `<span class="${cls}">${esc(license.editionName || license.editionKey)}</span>`;
}

function featureChips(license, product) {
  if (!product) return '<span class="faint">—</span>';
  const list = product.features || [];
  if (!list.length) return '<span class="faint">尚未配置功能项</span>';
  return list
    .map((feature) => {
      const value = license.features?.[feature.key];
      if (feature.kind === 'quota') {
        return `<span class="chip ${value > 0 ? 'quota' : 'off'}">${esc(feature.name)} · ${Number(value || 0)}${esc(feature.unit || '')}</span>`;
      }
      return `<span class="chip ${value ? 'on' : 'off'}">${esc(feature.name)}</span>`;
    })
    .join('');
}

const ACTION_LABELS = {
  'admin.login': '登录',
  'admin.logout': '退出',
  'admin.password': '修改密码',
  'admin.profile': '更新资料',
  'product.create': '创建产品',
  'product.update': '更新产品',
  'feature.create': '新增功能',
  'feature.update': '更新功能',
  'edition.create': '新增版本',
  'edition.update': '更新版本',
  'edition.matrix': '保存权限矩阵',
  'license.issue': '签发授权',
  'license.renew': '续期',
  'license.revoke': '撤销授权',
  'license.reinstate': '恢复授权',
  'license.devices_reset': '重置设备',
  'license.note': '更新备注',
  'license.export_card': '导出授权',
  'license.export_csv': '导出授权 CSV',
  'activation.create': '设备激活',
  'activation.deactivate': '设备解绑',
};

function actionLabel(action) {
  return ACTION_LABELS[action] || action;
}

function actorLabel(actor) {
  if (actor === 'client') return '客户端';
  if (actor?.startsWith('admin:')) return actor.slice(6);
  return actor || '系统';
}

// ---------------------------------------------------------------------------
// 状态
// ---------------------------------------------------------------------------

const NAV_ITEMS = [
  { route: 'overview', label: '总览', icon: 'overview' },
  { route: 'licenses', label: '授权管理', icon: 'key' },
  { route: 'editions', label: '专业版与权限', icon: 'layers' },
  { route: 'products', label: '产品', icon: 'box' },
  { route: 'devices', label: '激活设备', icon: 'devices' },
  { route: 'audit', label: '审计日志', icon: 'audit' },
  { route: 'settings', label: '设置与密钥', icon: 'settings' },
];

const ROUTE_META = {
  overview: {
    title: '总览',
    sub: '授权不是围墙，是一份被认真对待的约定。',
  },
  licenses: {
    title: '授权管理',
    sub: '每一份授权都记录：给谁、为什么、到什么时候、允许几台设备。',
  },
  editions: {
    title: '专业版与权限',
    sub: '版本决定默认能力，设备上限决定边界；所有限制都在这里定义。',
  },
  products: {
    title: '产品',
    sub: '为每个应用建立独立的授权空间，功能与密钥互不混用。',
  },
  devices: {
    title: '激活设备',
    sub: '看见谁在使用授权；设备可解绑，席位可收回。',
  },
  audit: {
    title: '审计日志',
    sub: '哈希链记录每一次签发、续期、撤销与权限变更。',
  },
  settings: {
    title: '设置与密钥',
    sub: '签名公钥要被钉在你的应用里；私钥永远只留在服务端。',
  },
};

const state = {
  session: null,
  route: 'overview',
  loading: false,
  loginError: '',
  loginBusy: false,
  overview: null,
  products: [],
  licenses: [],
  licensesTotal: 0,
  activations: [],
  activationsTotal: 0,
  audit: { items: [], total: 0, chain: null },
  auditLimit: 100,
  auditOpen: new Set(),
  settings: null,
  detail: null,
  matrix: null,
  preferredProductId: null,
  modal: null,
  pending: null,
  filters: {
    licenses: { q: '', productId: '', status: '' },
    devices: { q: '', productId: '', status: 'active' },
    audit: { q: '', action: '' },
  },
};

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  return NAV_ITEMS.some((item) => item.route === raw) ? raw : 'overview';
}

// ---------------------------------------------------------------------------
// 接口
// ---------------------------------------------------------------------------

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(`/api/admin${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'ProLicense-Admin',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    /* 非 JSON 响应 */
  }
  if (response.status === 401) {
    state.session = null;
    state.modal = null;
    state.detail = null;
    renderLogin();
    throw new Error('登录状态已失效，请重新登录。');
  }
  if (!response.ok) {
    throw new Error(data.error?.message || `请求失败（${response.status}）`);
  }
  return data;
}

function queryString(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return params.toString();
}

// ---------------------------------------------------------------------------
// 登录页
// ---------------------------------------------------------------------------

function brandMarkup() {
  return `
    <div class="brand-lockup">
      <div class="brand-mark">${icon('key')}</div>
      <div>
        <div class="brand-name">尊重授权</div>
        <div class="brand-sub">PRO LICENSE CENTER</div>
      </div>
    </div>
  `;
}

function renderLogin() {
  app.innerHTML = `
    <div class="login">
      <section class="login-brand">
        ${brandMarkup()}
        <div class="login-hero">
          <h1>把好功能，<br />交给<em>值得的人</em>。</h1>
          <p>
            这不是一套冷冰冰的 DRM。它记录你为何给出授权、给出多久、允许什么，
            也允许你在必要时体面地收回。尊重开发者的劳动，也尊重用户的设备与隐私。
          </p>
          <div class="tenets">
            <div class="tenet"><b>授权可解释</b><span>每一次开通都留有理由、签发人与时间。</span></div>
            <div class="tenet"><b>权限可收回</b><span>短时令牌、设备绑定与撤销列表，不让限制轻易被绕过。</span></div>
            <div class="tenet"><b>隐私不越界</b><span>只做必要的哈希设备绑定，不做侵入式监控。</span></div>
          </div>
        </div>
        <div class="login-foot">
          <span>为独立开发者而做</span>
          <span>数据留在你自己的服务器</span>
        </div>
      </section>
      <section class="login-panel">
        <div class="login-card">
          <h2>进入控制台</h2>
          <p class="sub">仅限管理员。所有操作都会写入审计日志。</p>
          ${state.loginError ? `<div class="login-error">${esc(state.loginError)}</div>` : ''}
          <form data-form="login" autocomplete="off">
            <div class="field">
              <label for="admin-password">管理员密码</label>
              <input class="input" id="admin-password" name="password" type="password" placeholder="输入启动终端里显示的密码" required autofocus />
            </div>
            <button class="btn btn-primary" type="submit" style="width:100%;padding:10px 16px" ${state.loginBusy ? 'disabled' : ''}>
              ${state.loginBusy ? '正在验证…' : '进入控制台'}
            </button>
          </form>
          <div class="login-note">
            首次启动时，管理员密码会在启动终端中显示一次。<br />
            忘记密码？在服务器上运行 <span class="mono">npm run set-password</span>。
          </div>
        </div>
      </section>
    </div>
  `;
  document.getElementById('admin-password')?.focus();
}

// ---------------------------------------------------------------------------
// 外壳
// ---------------------------------------------------------------------------

function navCount(route) {
  if (route === 'licenses' && state.overview) return state.overview.stats.active;
  if (route === 'devices' && state.overview) return state.overview.stats.activationsActive;
  return null;
}

function sidebarHtml() {
  const name = state.session?.name || '维护者';
  const initial = name.slice(0, 1);
  return `
    <aside class="sidebar">
      ${brandMarkup()}
      <nav class="nav">
        <div class="nav-label">工作台</div>
        ${NAV_ITEMS.slice(0, 4)
          .map(
            (item) => `
            <a class="nav-item ${state.route === item.route ? 'active' : ''}" href="#/${item.route}">
              ${icon(item.icon, 'nav-icon')}
              <span>${item.label}</span>
              ${navCount(item.route) !== null ? `<span class="nav-count">${navCount(item.route)}</span>` : ''}
            </a>`,
          )
          .join('')}
        <div class="nav-label">治理</div>
        ${NAV_ITEMS.slice(4)
          .map(
            (item) => `
            <a class="nav-item ${state.route === item.route ? 'active' : ''}" href="#/${item.route}">
              ${icon(item.icon, 'nav-icon')}
              <span>${item.label}</span>
              ${navCount(item.route) !== null ? `<span class="nav-count">${navCount(item.route)}</span>` : ''}
            </a>`,
          )
          .join('')}
      </nav>
      <div class="sidebar-foot">
        <div class="pledge-mini">
          <b>尊重开发者</b>
          <span>每一次开通都留有为什么；每一项权限都能收回。</span>
        </div>
        <div class="admin-chip">
          <div class="avatar">${esc(initial)}</div>
          <div class="admin-meta">
            <b>${esc(name)}</b>
            <span>ADMINISTRATOR</span>
          </div>
          <button class="logout-btn" data-act="logout" title="退出登录" aria-label="退出登录">
            ${icon('logout')}
          </button>
        </div>
      </div>
    </aside>
  `;
}

function topActionsHtml() {
  if (state.route === 'overview') {
    return `
      <button class="btn" data-act="refresh" aria-label="刷新">${icon('refresh')}<span class="btn-label">刷新</span></button>
      <button class="btn btn-brass" data-act="open-create-license" aria-label="签发授权">${icon('plus')}<span class="btn-label">签发授权</span></button>
    `;
  }
  if (state.route === 'licenses') {
    return `
      <a class="btn" href="/api/admin/export/licenses.csv" aria-label="导出 CSV">${icon('download')}<span class="btn-label">导出 CSV</span></a>
      <button class="btn btn-brass" data-act="open-create-license" aria-label="签发授权">${icon('plus')}<span class="btn-label">签发授权</span></button>
    `;
  }
  if (state.route === 'editions') {
    return `
      <button class="btn" data-act="open-feature-create" aria-label="新增功能项">${icon('plus')}<span class="btn-label">新增功能项</span></button>
      <button class="btn" data-act="open-edition-create" aria-label="新增版本">${icon('layers')}<span class="btn-label">新增版本</span></button>
    `;
  }
  if (state.route === 'products') {
    return `
      <button class="btn btn-brass" data-act="open-product-create" aria-label="新建产品">${icon('plus')}<span class="btn-label">新建产品</span></button>
    `;
  }
  if (state.route === 'devices') {
    return `<button class="btn" data-act="refresh" aria-label="刷新">${icon('refresh')}<span class="btn-label">刷新</span></button>`;
  }
  if (state.route === 'audit') {
    return `<button class="btn" data-act="verify-chain" aria-label="校验审计链">${icon('shield')}<span class="btn-label">校验审计链</span></button>`;
  }
  return '';
}

function renderShell() {
  const meta = ROUTE_META[state.route] || ROUTE_META.overview;
  const view = {
    overview: viewOverview,
    licenses: viewLicenses,
    editions: viewEditions,
    products: viewProducts,
    devices: viewDevices,
    audit: viewAudit,
    settings: viewSettings,
  }[state.route]?.() ?? '';

  app.innerHTML = `
    ${state.loading ? '<div class="loading-bar"></div>' : ''}
    <div class="shell">
      ${sidebarHtml()}
      <main class="main">
        <header class="topbar">
          <div class="topbar-title">
            <h1>${meta.title}</h1>
            <p>${meta.sub}</p>
          </div>
          <div class="topbar-actions">${topActionsHtml()}</div>
        </header>
        <div class="content">${view}</div>
      </main>
    </div>
    ${drawerHtml()}
    ${modalHtml()}
  `;
}

function render() {
  if (!state.session) {
    renderLogin();
    return;
  }
  renderShell();
  focusActiveOverlay();
}

function focusActiveOverlay() {
  const container = document.querySelector('.modal') || document.querySelector('.drawer');
  if (!container) return;
  if (container.contains(document.activeElement)) return;
  const target =
    container.querySelector(
      '.modal-body input:not([type="hidden"]):not([disabled]), .modal-body select:not([disabled]), .modal-body textarea:not([disabled]), .drawer-body input:not([disabled]), .drawer-body select:not([disabled]), .drawer-body textarea:not([disabled])',
    ) || container.querySelector('button:not([disabled])');
  target?.focus();
}

function loadingView() {
  return `
    <div class="loading-view">
      <div class="skeleton"></div>
      <div class="skeleton"></div>
      <div class="skeleton" style="height:180px"></div>
    </div>
  `;
}

function emptyState({ mark = 'key', title, text, action = '' }) {
  return `
    <div class="empty">
      <div class="empty-mark">${icon(mark)}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${action}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 总览
// ---------------------------------------------------------------------------

function viewOverview() {
  if (!state.overview) return loadingView();
  const { stats, editionMix, recent, expiring, security } = state.overview;
  const name = state.session?.name || '维护者';
  const maxMix = Math.max(1, ...editionMix.map((item) => item.count));
  const proRatio = stats.licensesTotal
    ? Math.round((stats.pro / stats.licensesTotal) * 100)
    : 0;

  const statCards = [
    {
      label: '有效授权',
      value: stats.active,
      foot: `共签发 ${stats.licensesTotal} 份`,
      dot: 'green',
    },
    {
      label: '专业版授权',
      value: stats.pro,
      foot: `占有效授权 ${proRatio}%`,
      dot: 'brass',
    },
    {
      label: '30 天内到期',
      value: stats.expiring30,
      foot: stats.expiring30 ? '建议主动提醒续期' : '暂无临近到期',
      dot: stats.expiring30 ? 'red' : 'green',
    },
    {
      label: '激活设备',
      value: stats.activationsActive,
      foot: `${stats.products} 个产品 · ${stats.features} 项功能`,
      dot: 'green',
    },
  ];

  return `
    <div class="greeting">
      <div>
        <h2>${greeting()}，${esc(name)}</h2>
        <p>授权不是围墙，是一份被认真对待的约定。今天也把边界说清楚。</p>
      </div>
      <span class="faint" style="font-size:10.5px">${fmtDateTime(state.overview.generatedAt)} 更新</span>
    </div>

    ${stats.products === 0
      ? `
      <div class="card" style="margin-bottom:18px">
        <div class="card-body" style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
          <div class="empty-mark" style="width:42px;height:42px;border-radius:12px">${icon('spark')}</div>
          <div style="flex:1;min-width:220px">
            <div class="card-title">先创建你的第一个产品</div>
            <p class="card-sub" style="margin-top:4px">产品是授权的边界：功能项、版本、密钥都归属于某个产品。</p>
          </div>
          <button class="btn btn-brass" data-act="open-product-create">${icon('plus')}新建产品</button>
        </div>
      </div>`
      : ''}

    <div class="stats">
      ${statCards
        .map(
          (item) => `
        <div class="stat">
          <div class="stat-label"><span class="dot ${item.dot}"></span>${item.label}</div>
          <div class="stat-value">${item.value}</div>
          <div class="stat-foot">${item.foot}</div>
        </div>`,
        )
        .join('')}
    </div>

    <div class="grid-2">
      <div class="stack">
        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">授权构成</h3>
              <p class="card-sub">按产品与版本统计，含已到期与已撤销记录。</p>
            </div>
            <a class="btn btn-sm" href="#/licenses">查看全部 ${icon('arrow')}</a>
          </div>
          <div class="card-body">
            ${editionMix.length
              ? `<div class="mix-list">
                  ${editionMix
                    .map(
                      (item) => `
                    <div class="mix-row">
                      <span class="mix-name" title="${esc(item.productName)}">${esc(item.productName)} · ${esc(item.editionName)}</span>
                      <div class="mix-bar"><div class="mix-fill ${item.editionKey === 'free' ? '' : 'green'}" style="width:${Math.max(4, (item.count / maxMix) * 100)}%"></div></div>
                      <span class="mix-count">${item.count}</span>
                    </div>`,
                    )
                    .join('')}
                </div>`
              : '<div class="faint" style="font-size:11.5px">还没有签发记录。签发第一份授权后，这里会出现构成图。</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">最近发生</h3>
              <p class="card-sub">签发、撤销、激活与权限变更，都留在审计链里。</p>
            </div>
            <a class="btn btn-sm" href="#/audit">审计日志 ${icon('arrow')}</a>
          </div>
          <div class="card-body">
            ${recent.length
              ? `<div class="activity">
                  ${recent
                    .map(
                      (event) => `
                    <div class="activity-item">
                      <div class="activity-mark">${icon(event.actor === 'client' ? 'devices' : 'key')}</div>
                      <div class="activity-text">
                        <b>${esc(event.summary)}</b>
                        <span>${esc(actorLabel(event.actor))} · ${esc(actionLabel(event.action))}</span>
                      </div>
                      <div class="activity-time">${relativeTime(event.at)}</div>
                    </div>`,
                    )
                    .join('')}
                </div>`
              : emptyState({
                  mark: 'audit',
                  title: '还没有操作记录',
                  text: '创建产品、签发授权后，审计链会从这里开始生长。',
                })}
          </div>
        </section>
      </div>

      <div class="stack">
        <div class="pledge-card">
          <h3>尊重开发者</h3>
          <p>
            我们不把用户当贼，也不把破解当宿命。把理由写清楚、把边界定明白、
            把该收回的收回 —— 这是对劳动的尊重，也是对信任的珍惜。
          </p>
          <div class="pledge-sign">一份可解释的授权</div>
        </div>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">即将到期</h3>
              <p class="card-sub">30 天内到期，建议提前联系续期。</p>
            </div>
          </div>
          <div class="card-body">
            ${expiring.length
              ? `<div class="activity">
                  ${expiring
                    .map(
                      (license) => `
                    <div class="activity-item" style="cursor:pointer" data-act="open-license" data-id="${license.id}">
                      <div class="activity-mark">${icon('clock')}</div>
                      <div class="activity-text">
                        <b>${esc(license.licensee.name)}</b>
                        <span>${esc(license.productName)} · ${esc(license.editionName)} · ${license.daysLeft ?? 0} 天后到期</span>
                      </div>
                      <div class="activity-time">${fmtDate(license.validUntil)}</div>
                    </div>`,
                    )
                    .join('')}
                </div>`
              : '<div class="faint" style="font-size:11.5px">没有临近到期的授权，很好。</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">安全状态</h3>
              <p class="card-sub">关键机制的自检结果。</p>
            </div>
            <a class="link-btn" href="#/settings" style="font-size:11px">设置</a>
          </div>
          <div class="card-body">
            <div class="health-list">
              <div class="health-item">
                <div class="health-icon ${security?.auditChain?.ok ? '' : 'warn'}">${icon(security?.auditChain?.ok ? 'check' : 'alert')}</div>
                <div>
                  <b>审计链${security?.auditChain?.ok ? '完整' : '异常'}</b>
                  <span>${security?.auditChain?.total ?? 0} 条记录已通过哈希校验</span>
                </div>
              </div>
              <div class="health-item">
                <div class="health-icon">${icon('check')}</div>
                <div>
                  <b>ES256 签名密钥已就绪</b>
                  <span class="mono" style="font-size:9.5px">${esc(security?.keyKid || '')}</span>
                </div>
              </div>
              <div class="health-item">
                <div class="health-icon ${state.overview.stats.expiring30 ? 'warn' : ''}">${icon(state.overview.stats.expiring30 ? 'alert' : 'check')}</div>
                <div>
                  <b>${state.overview.stats.expiring30 ? '有授权需要续期' : '暂无紧急续期'}</b>
                  <span>到期后在线校验会拒绝，离线宽限期结束后锁定专业功能</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 授权列表
// ---------------------------------------------------------------------------

function productOptions(selected, placeholder = '全部产品') {
  return [
    `<option value="">${placeholder}</option>`,
    ...state.products.map(
      (product) =>
        `<option value="${esc(product.id)}" ${selected === product.id ? 'selected' : ''}>${esc(product.name)}</option>`,
    ),
  ].join('');
}

function viewLicenses() {
  if (state.loading && state.licenses.length === 0) return loadingView();
  const filters = state.filters.licenses;
  const hasFilter = Boolean(filters.q || filters.productId || filters.status);

  return `
    <div class="card">
      <form class="filters" data-form="license-filter">
        <input class="input search" name="q" value="${esc(filters.q)}" placeholder="搜索授权对象、邮箱、密钥或理由…" />
        <select class="select" name="productId" data-autosubmit>
          ${productOptions(filters.productId)}
        </select>
        <select class="select" name="status" data-autosubmit>
          <option value="">全部状态</option>
          <option value="active" ${filters.status === 'active' ? 'selected' : ''}>有效</option>
          <option value="expired" ${filters.status === 'expired' ? 'selected' : ''}>已到期</option>
          <option value="revoked" ${filters.status === 'revoked' ? 'selected' : ''}>已撤销</option>
          <option value="not_yet" ${filters.status === 'not_yet' ? 'selected' : ''}>未生效</option>
        </select>
        <button class="btn btn-sm" type="submit">筛选</button>
        ${hasFilter ? '<button class="btn btn-sm btn-ghost" type="button" data-act="reset-license-filter">重置</button>' : ''}
      </form>

      ${state.licenses.length
        ? `<div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>授权对象</th>
                  <th>产品 / 版本</th>
                  <th>状态</th>
                  <th>有效期</th>
                  <th>设备</th>
                  <th>授权密钥</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${state.licenses
                  .map(
                    (license) => `
                  <tr class="clickable" data-act="open-license" data-id="${license.id}">
                    <td>
                      <span class="cell-main">${esc(license.licensee.name)}</span>
                      <span class="cell-sub">${esc(license.licensee.email || license.licensee.org || license.grantedBy || '—')}</span>
                    </td>
                    <td>
                      <span class="cell-main">${esc(license.productName)}</span>
                      <span class="cell-sub">${esc(license.editionName)}</span>
                    </td>
                    <td>${statusBadge(license)}</td>
                    <td>
                      <span style="font-size:11.5px">${license.perpetual ? '永久有效' : fmtDate(license.validUntil)}</span>
                      <span class="cell-sub">${license.status === 'active' ? (license.daysLeft !== null ? `余 ${license.daysLeft} 天` : '不过期') : (license.perpetual ? '永久' : '—')}</span>
                    </td>
                    <td><span class="mono" style="font-size:11px">${license.activeDevices} / ${license.maxDevices}</span></td>
                    <td>
                      <span class="key-mini">${esc(license.key)}</span>
                      <button class="link-btn" data-act="copy" data-copy="${esc(license.key)}" title="复制密钥" style="margin-left:6px;vertical-align:-2px">${icon('copy')}</button>
                    </td>
                    <td><button class="btn btn-sm" data-act="open-license" data-id="${license.id}">详情</button></td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          <div class="list-meta">
            <span>显示 ${state.licenses.length} / ${state.licensesTotal} 份授权 · 最近签发优先</span>
            <span>密钥等同凭证，请通过私密渠道发送</span>
          </div>`
        : emptyState({
            mark: 'key',
            title: hasFilter ? '没有符合条件的授权' : '还没有签发过授权',
            text: hasFilter
              ? '换一个关键词或清除筛选条件试试。'
              : '签发的每一份授权都需要写清理由、时间与设备上限。',
            action: hasFilter
              ? '<button class="btn" data-act="reset-license-filter">清除筛选</button>'
              : `<button class="btn btn-brass" data-act="open-create-license">${icon('plus')}签发第一份授权</button>`,
          })}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 专业版与权限矩阵
// ---------------------------------------------------------------------------

function ensureMatrix() {
  if (!state.products.length) {
    state.matrix = null;
    return;
  }
  const preferred = state.preferredProductId;
  if (preferred && !state.products.some((product) => product.id === preferred)) {
    // 刚创建/切换产品时，products 可能还是上一轮的数据，等刷新完再构建
    if (state.loading) {
      state.matrix = null;
      return;
    }
    state.preferredProductId = null;
  }

  const preferredExists = state.products.some(
    (product) => product.id === state.preferredProductId,
  );
  const matrixExists = state.products.some(
    (product) => product.id === state.matrix?.productId,
  );
  const selected =
    (preferredExists ? state.preferredProductId : null) ||
    (matrixExists ? state.matrix.productId : null) ||
    state.products[0].id;

  if (
    !state.matrix ||
    state.matrix.productId !== selected ||
    !state.matrix.dirty
  ) {
    buildMatrix(selected);
  }
  state.preferredProductId = null;
}

function buildMatrix(productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) {
    state.matrix = null;
    return;
  }
  state.matrix = {
    productId: product.id,
    dirty: false,
    features: product.features.map((feature) => ({ ...feature })),
    editions: product.editions.map((edition) => ({
      ...edition,
      features: { ...edition.features },
      limits: { ...edition.limits },
    })),
  };
}

function viewEditions() {
  if (state.loading && !state.products.length) return loadingView();
  if (!state.products.length) {
    return `<div class="card">${emptyState({
      mark: 'layers',
      title: '还没有产品，无法配置专业版',
      text: '先创建一个产品，再为它定义功能项、免费版与专业版的权限边界。',
      action: `<button class="btn btn-brass" data-act="open-product-create">${icon('plus')}新建产品</button>`,
    })}</div>`;
  }
  ensureMatrix();
  const matrix = state.matrix;
  const product = state.products.find((item) => item.id === matrix?.productId);
  if (!matrix || !product) return loadingView();

  const tabs = state.products
    .map(
      (item) => `
      <button class="tab ${item.id === matrix.productId ? 'active' : ''}" data-act="matrix-product" data-id="${item.id}">
        ${esc(item.name)}
        <small>${item.features.length} 功能 · ${item.editions.length} 版本</small>
      </button>`,
    )
    .join('');

  const editionHeads = matrix.editions
    .map(
      (edition) => `
      <th>
        <span class="ed-name">${esc(edition.name)}</span>
        <span class="ed-key">${esc(edition.key)}</span>
        <span class="ed-meta">${edition.priceLabel ? esc(edition.priceLabel) : (edition.tier === 0 ? '默认版本' : `第 ${edition.tier} 层`)}</span>
        <button class="link-btn" data-act="open-edition-edit" data-id="${edition.id}" style="font-size:10px;margin-top:4px">编辑版本</button>
      </th>`,
    )
    .join('');

  const featureRows = matrix.features.length
    ? matrix.features
        .map((feature) => {
          const cells = matrix.editions
            .map((edition) => {
              const value = edition.features?.[feature.key];
              if (feature.kind === 'quota') {
                return `<td>
                  <input class="quota-input" type="number" min="0" max="100000" step="1"
                    value="${Number(value || 0)}"
                    data-matrix="quota" data-edition="${edition.key}" data-feature="${feature.key}"
                    aria-label="${esc(feature.name)} · ${esc(edition.name)}" />
                </td>`;
              }
              return `<td>
                <label class="switch">
                  <input type="checkbox" ${value ? 'checked' : ''}
                    data-matrix="boolean" data-edition="${edition.key}" data-feature="${feature.key}"
                    aria-label="${esc(feature.name)} · ${esc(edition.name)}" />
                  <span></span>
                </label>
              </td>`;
            })
            .join('');
          return `<tr>
            <td class="feature-col">
              <button class="link-btn" data-act="open-feature-edit" data-id="${feature.id}" style="text-align:left">
                <span class="feature-name">${esc(feature.name)}</span>
              </button>
              <span class="feature-key">${esc(feature.key)}</span>
              <span class="kind-tag">${feature.kind === 'quota' ? `配额 · ${esc(feature.unit || '次')}` : '开关'}</span>
            </td>
            ${cells}
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="${matrix.editions.length + 1}">
        <div class="empty" style="padding:30px 20px">
          <div class="empty-mark">${icon('spark')}</div>
          <h3>还没有功能项</h3>
          <p>权限系统从一个可命名的能力开始，例如「云同步」「批量导出」「AI 润色」。</p>
          <button class="btn" data-act="open-feature-create">${icon('plus')}新增功能项</button>
        </div>
      </td></tr>`;

  const limitCells = matrix.editions
    .map(
      (edition) => `
      <td>
        <div class="limit-stack">
          <div class="limit-row">设备 <input class="quota-input" type="number" min="1" max="100"
            value="${edition.limits?.maxDevices ?? 3}" data-limit="maxDevices" data-edition="${edition.key}"
            aria-label="设备上限" /></div>
          <div class="limit-row">令牌 <input class="quota-input" type="number" min="1" max="365"
            value="${edition.limits?.tokenTtlDays ?? 30}" data-limit="tokenTtlDays" data-edition="${edition.key}"
            aria-label="令牌有效天数" /> 天</div>
          <div class="limit-row">宽限 <input class="quota-input" type="number" min="0" max="60"
            value="${edition.limits?.graceDays ?? 7}" data-limit="graceDays" data-edition="${edition.key}"
            aria-label="离线宽限天数" /> 天</div>
        </div>
      </td>`,
    )
    .join('');

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px">
      <div class="tabs">${tabs}</div>
      <div class="card-actions">
        <span class="dirty-badge ${matrix.dirty ? 'show' : ''}" data-dirty>未保存的改动</span>
        <button class="btn btn-primary" data-act="save-matrix" data-dirty-save ${matrix.dirty ? '' : 'disabled'}>
          ${icon('check')}保存权限
        </button>
      </div>
    </div>

    <div class="card">
      <div class="matrix-toolbar">
        <div>
          <h3 class="card-title">${esc(product.name)} <span class="mono faint" style="font-size:10px">${esc(product.id)}</span></h3>
          <p class="card-sub">开关控制能力是否存在；配额控制数量边界。保存后对新的令牌生效。</p>
        </div>
        <div class="card-actions">
          <button class="btn btn-sm" data-act="open-feature-create">${icon('plus')}功能项</button>
          <button class="btn btn-sm" data-act="open-edition-create">${icon('layers')}版本</button>
        </div>
      </div>

      <div class="matrix-note">
        ${icon('alert')}
        <span>
          功能标识（key）会写进代码，例如 <span class="mono">lic.has('cloud_sync')</span>；
          修改显示名称不会改变 key。已是专业版的用户，在下一次心跳刷新令牌时会获得新权限。
        </span>
      </div>

      <div class="table-wrap">
        <table class="matrix">
          <thead><tr><th>功能 / 权限</th>${editionHeads}</tr></thead>
          <tbody>
            ${featureRows}
            <tr class="matrix-limits">
              <td class="feature-col">
                <span class="feature-name">设备与令牌限制</span>
                <span class="feature-key">limits</span>
              </td>
              ${limitCells}
            </tr>
          </tbody>
        </table>
      </div>
      <div class="list-meta">
        <span>令牌 TTL 越短，撤销越及时；离线宽限越短，越难被长期绕过。</span>
        <span>建议：TTL 30 天 · 宽限 7 天</span>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 产品
// ---------------------------------------------------------------------------

function viewProducts() {
  if (state.loading && !state.products.length) return loadingView();
  if (!state.products.length) {
    return `<div class="card">${emptyState({
      mark: 'box',
      title: '从第一个产品开始',
      text: '一个产品对应一个应用。创建时会自动生成「免费版」和「专业版」，之后可自由增减功能与版本。',
      action: `<button class="btn btn-brass" data-act="open-product-create">${icon('plus')}新建产品</button>`,
    })}</div>`;
  }

  return `
    <div class="product-grid">
      ${state.products
        .map(
          (product) => `
        <article class="card product-card">
          <div class="product-head">
            <div>
              <div class="product-name">${esc(product.name)}</div>
              <div class="product-id">${esc(product.id)}</div>
            </div>
            <div class="card-actions">
              <button class="btn btn-sm btn-icon" data-act="copy" data-copy="${esc(product.id)}" title="复制产品 ID">${icon('copy')}</button>
              <button class="btn btn-sm btn-icon" data-act="open-product-edit" data-id="${product.id}" title="编辑产品">${icon('edit')}</button>
            </div>
          </div>
          <div class="product-desc">${esc(product.description || '还没有描述。')}</div>
          <div class="chip-row">
            ${product.editions
              .map(
                (edition) =>
                  `<span class="chip ${edition.tier > 0 ? 'quota' : ''}">${esc(edition.name)} <span class="mono" style="font-size:8.5px;opacity:.65">${esc(edition.key)}</span></span>`,
              )
              .join('')}
          </div>
          <div class="chip-row">
            ${product.features.length
              ? product.features
                  .slice(0, 6)
                  .map(
                    (feature) =>
                      `<span class="chip">${esc(feature.name)}${feature.kind === 'quota' ? ` · ${esc(feature.unit || '')}` : ''}</span>`,
                  )
                  .join('') +
                (product.features.length > 6 ? `<span class="chip">+${product.features.length - 6}</span>` : '')
              : '<span class="faint" style="font-size:10.5px">尚未配置功能项</span>'}
          </div>
          <div class="product-metrics">
            <div><b>${product.activeLicenseCount}</b>有效授权</div>
            <div><b>${product.licenseCount}</b>累计签发</div>
            <div><b>${product.features.length}</b>功能项</div>
            <div><b>${product.editions.length}</b>版本</div>
          </div>
          <div class="product-foot">
            <button class="btn btn-sm btn-primary" data-act="goto-editions" data-id="${product.id}">权限矩阵</button>
            <button class="btn btn-sm" data-act="open-create-license" data-product="${product.id}">签发授权</button>
          </div>
        </article>`,
        )
        .join('')}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 激活设备
// ---------------------------------------------------------------------------

function viewDevices() {
  if (state.loading && state.activations.length === 0) return loadingView();
  const filters = state.filters.devices;
  return `
    <div class="card">
      <form class="filters" data-form="device-filter">
        <input class="input search" name="q" value="${esc(filters.q)}" placeholder="搜索设备、授权对象或指纹…" />
        <select class="select" name="productId" data-autosubmit>${productOptions(filters.productId)}</select>
        <select class="select" name="status" data-autosubmit>
          <option value="" ${filters.status === '' ? 'selected' : ''}>全部状态</option>
          <option value="active" ${filters.status === 'active' ? 'selected' : ''}>使用中</option>
          <option value="deactivated" ${filters.status === 'deactivated' ? 'selected' : ''}>已解绑</option>
        </select>
        <button class="btn btn-sm" type="submit">筛选</button>
        ${filters.q || filters.productId || filters.status !== 'active'
          ? '<button class="btn btn-sm btn-ghost" type="button" data-act="reset-device-filter">重置</button>'
          : ''}
      </form>
      ${state.activations.length
        ? `<div class="table-wrap">
            <table class="data">
              <thead><tr><th>设备</th><th>授权对象</th><th>产品 / 版本</th><th>指纹</th><th>最近验证</th><th>状态</th><th></th></tr></thead>
              <tbody>
                ${state.activations
                  .map(
                    (activation) => `
                  <tr>
                    <td>
                      <span class="cell-main">${esc(activation.deviceName || '未命名设备')}</span>
                      <span class="cell-sub">${esc([activation.platform, activation.appVersion ? `v${activation.appVersion}` : ''].filter(Boolean).join(' · ') || '—')}</span>
                    </td>
                    <td>
                      <span class="cell-main">${esc(activation.licenseeName || '—')}</span>
                      <span class="cell-sub mono" style="font-size:9.5px">${esc(activation.licenseKey)}</span>
                    </td>
                    <td>
                      <span>${esc(activation.productName)}</span>
                      <span class="cell-sub">${esc(activation.editionKey)}</span>
                    </td>
                    <td><span class="mono" style="font-size:10px">${esc(activation.fingerprintShort)}…</span></td>
                    <td>
                      <span style="font-size:11px">${relativeTime(activation.lastSeenAt)}</span>
                      <span class="cell-sub">${activation.lastIpMasked ? esc(activation.lastIpMasked) : fmtDateTime(activation.lastSeenAt)}</span>
                    </td>
                    <td>${activationBadge(activation.status)}</td>
                    <td>
                      ${activation.status === 'active'
                        ? `<button class="btn btn-sm btn-danger" data-act="open-deactivate" data-id="${activation.id}">解绑</button>`
                        : '<span class="faint" style="font-size:10px">—</span>'}
                    </td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          <div class="list-meta">
            <span>显示 ${state.activations.length} / ${state.activationsTotal} 台设备</span>
            <span>指纹是设备信息的单向哈希，不含原始隐私数据</span>
          </div>`
        : emptyState({
            mark: 'devices',
            title: filters.q || filters.productId ? '没有符合条件的设备' : '还没有设备激活',
            text: '用户在应用中输入授权密钥并联网激活后，设备会出现在这里。',
            action: '<button class="btn" data-act="refresh">刷新</button>',
          })}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 审计
// ---------------------------------------------------------------------------

function viewAudit() {
  if (state.loading && state.audit.items.length === 0) return loadingView();
  const chain = state.audit.chain;
  const filters = state.filters.audit;
  const actionOptions = Object.keys(ACTION_LABELS)
    .map(
      (action) =>
        `<option value="${action}" ${filters.action === action ? 'selected' : ''}>${esc(ACTION_LABELS[action])}</option>`,
    )
    .join('');

  return `
    <div class="chain-banner ${chain && !chain.ok ? 'bad' : ''}">
      <div>
        <div class="title">
          <span class="health-icon ${chain && !chain.ok ? 'warn' : ''}" style="margin-top:0">${icon(chain && !chain.ok ? 'alert' : 'shield')}</span>
          ${chain && chain.ok ? '审计链完整' : '审计链校验失败'}
        </div>
        <p>
          ${chain && chain.ok
            ? `共 ${chain.total} 条记录。每条记录都包含前一条的哈希，任何篡改都会破坏链条。`
            : chain?.reason === 'tail_truncated'
              ? '审计链尾部被截断：当前记录数与封条不一致。请立即检查数据目录与备份。'
              : `从第 ${chain?.brokenSeq ?? '?'} 条记录开始校验失败，请立即检查数据目录。`}
        </p>
      </div>
      <button class="btn btn-sm" data-act="verify-chain">${icon('refresh')}重新校验</button>
    </div>

    <div class="card">
      <form class="filters" data-form="audit-filter">
        <input class="input search" name="q" value="${esc(filters.q)}" placeholder="搜索操作人、摘要或对象…" />
        <select class="select" name="action" data-autosubmit>
          <option value="">全部动作</option>
          ${actionOptions}
        </select>
        <button class="btn btn-sm" type="submit">筛选</button>
        ${filters.q || filters.action ? '<button class="btn btn-sm btn-ghost" type="button" data-act="reset-audit-filter">重置</button>' : ''}
      </form>
      ${state.audit.items.length
        ? `<div class="table-wrap">
            <table class="data">
              <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>摘要</th><th>对象</th></tr></thead>
              <tbody>
                ${state.audit.items
                  .map((event) => {
                    const open = state.auditOpen.has(event.id);
                    return `
                    <tr class="clickable" data-act="toggle-audit" data-id="${event.id}">
                      <td><span class="mono" style="font-size:10.5px">${fmtDateTime(event.at)}</span></td>
                      <td><span class="actor"><span class="mini-dot"></span>${esc(actorLabel(event.actor))}</span></td>
                      <td><span class="chip">${esc(actionLabel(event.action))}</span></td>
                      <td><span class="cell-main" style="font-weight:400">${esc(event.summary)}</span></td>
                      <td><span class="mono" style="font-size:9.5px;color:var(--faint)">${esc(event.targetId)}</span></td>
                    </tr>
                    ${open
                      ? `<tr class="audit-detail-row"><td colspan="5"><pre class="audit-detail">${esc(JSON.stringify(event.detail, null, 2) || '—')}</pre></td></tr>`
                      : ''}`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
          <div class="list-meta">
            <span>显示 ${state.audit.items.length} / ${state.audit.total} 条记录</span>
            ${state.audit.total > state.audit.items.length
              ? `<button class="link-btn" data-act="load-more-audit">加载更多</button>`
              : '<span>已到最早一条</span>'}
          </div>`
        : emptyState({
            mark: 'audit',
            title: '没有符合条件的记录',
            text: '审计链从第一次登录开始记录，无法被悄悄修改。',
          })}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 设置
// ---------------------------------------------------------------------------

function viewSettings() {
  if (!state.settings) return loadingView();
  const { profile, publicKey, security, counts } = state.settings;
  const chainOk = security?.auditChain?.ok;
  return `
    <div class="settings-grid">
      <section class="card settings-card">
        <h3>管理员</h3>
        <p class="desc">显示名称会出现在审计日志中；密码使用 scrypt 加盐存储。</p>
        <form data-form="settings-profile" class="form-grid">
          <div class="field span-2">
            <label>显示名称</label>
            <input class="input" name="name" value="${esc(profile.name)}" maxlength="40" required />
          </div>
          <div class="span-2 form-actions">
            <button class="btn btn-sm" type="submit">保存名称</button>
          </div>
        </form>
        <hr class="divider" />
        <form data-form="settings-password" class="form-grid">
          <div class="field span-2">
            <label>当前密码</label>
            <input class="input" type="password" name="current" autocomplete="current-password" required />
          </div>
          <div class="field">
            <label>新密码</label>
            <input class="input" type="password" name="next" autocomplete="new-password" minlength="10" required />
          </div>
          <div class="field">
            <label>确认新密码</label>
            <input class="input" type="password" name="confirm" autocomplete="new-password" minlength="10" required />
          </div>
          <div class="span-2 form-actions">
            <button class="btn btn-sm" type="submit">更新密码</button>
          </div>
        </form>
        <div class="settings-foot">修改密码会让所有已登录会话失效，包括其他浏览器。</div>
      </section>

      <section class="card settings-card">
        <h3>签名公钥</h3>
        <p class="desc">
          应用用这颗公钥离线验证授权令牌。请把它钉在客户端里，而不是每次从服务器拉取。
        </p>
        <div class="kid-row">
          <span>kid</span><span class="mono" style="color:var(--ink)">${esc(publicKey.kid)}</span>
          <span class="faint">· ${esc(publicKey.alg)}</span>
        </div>
        <pre class="pubkey">${esc(JSON.stringify(publicKey.jwk, null, 2))}</pre>
        <div class="card-actions" style="margin-top:12px;flex-wrap:wrap">
          <button class="btn btn-sm" data-act="copy-jwk">${icon('copy')}复制 JWK</button>
          <a class="btn btn-sm" href="/api/admin/settings/public-key.jwk">${icon('download')}下载 JWK</a>
          <a class="btn btn-sm" href="/api/admin/settings/public-key.pem">${icon('download')}下载 PEM</a>
        </div>
        <div class="notice warn" style="margin-top:14px">
          ${icon('alert')}
          <span>私钥位于数据目录的 <span class="mono">keys/private.pem</span>，永远不要提交到 Git、不要发给客户端。</span>
        </div>
      </section>

      <section class="card settings-card">
        <h3>安全自查</h3>
        <p class="desc">这些项目决定授权系统在真实环境里的可信度。</p>
        <div class="checklist">
          <div class="checklist-item">
            <span class="mark">${chainOk ? '✓' : '!'}</span>
            <div>审计链 ${chainOk ? '完整' : '异常'}<br /><span>${security?.auditChain?.total ?? 0} 条记录通过哈希校验</span></div>
          </div>
          <div class="checklist-item">
            <span class="mark">✓</span>
            <div>数据目录已隔离<br /><span class="mono" style="font-size:9.5px">${esc(security?.dataDir || '')}</span><br /><span>已加入 .gitignore，密钥、数据库都不入版本库。</span></div>
          </div>
          <div class="checklist-item">
            <span class="mark">✓</span>
            <div>管理接口有 CSRF 与登录限流<br /><span>SameSite=Strict Cookie + 自定义请求头。</span></div>
          </div>
          <div class="checklist-item">
            <span class="mark">!</span>
            <div>部署到公网请使用 HTTPS<br /><span>并设置 <span class="mono">PROLICENSE_SECURE_COOKIE=1</span>，避免 Cookie 被明文传输。</span></div>
          </div>
          <div class="checklist-item">
            <span class="mark">!</span>
            <div>客户端的限制只能提高破解成本<br /><span>真正有价值的服务应在服务端校验授权。详见 README 的安全模型。</span></div>
          </div>
        </div>
        <div class="settings-foot">
          服务：${esc(security?.host || '127.0.0.1')}:${esc(security?.port || '')} · 授权 ${counts?.licenses ?? 0} · 设备 ${counts?.activations ?? 0} · 审计 ${counts?.audit ?? 0}
        </div>
      </section>

      <section class="pledge-card">
        <h3>尊重开发者</h3>
        <p>
          限制不是为了惩罚用户，而是为了让开发者的劳动被认真对待。
          当用户愿意付费，你给出稳定、透明、可解释的授权；当误会发生，
          有理由可查、有设备可释放、有联系可走。
        </p>
        <p style="margin-bottom:0">
          不监控内容、不收集无关隐私、不搞悄悄降级。授权应该体面，也应该可靠。
        </p>
        <div class="pledge-sign" style="margin-top:14px">Pro License Center v1.0</div>
      </section>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 授权详情抽屉
// ---------------------------------------------------------------------------

function licenseFromCache(id) {
  if (state.detail?.data?.license?.id === id) return state.detail.data.license;
  return (
    state.licenses.find((item) => item.id === id) ||
    state.overview?.expiring?.find((item) => item.id === id) ||
    null
  );
}

function drawerHtml() {
  if (!state.detail) return '';
  const { loading, data, error } = state.detail;
  let content = '';
  let header = `
    <div class="drawer-head">
      <div class="drawer-head-top">
        <div>
          <div class="drawer-sub">正在载入授权…</div>
          <h2 class="drawer-title">授权详情</h2>
        </div>
        <button class="close-btn" data-act="close-drawer" aria-label="关闭">${icon('close')}</button>
      </div>
    </div>`;
  content = '<div class="drawer-body"><div class="loading-view"><div class="skeleton" style="height:70px"></div><div class="skeleton" style="height:220px"></div></div></div>';

  if (!loading && error) {
    header = `
      <div class="drawer-head">
        <div class="drawer-head-top">
          <div><div class="drawer-sub">载入失败</div><h2 class="drawer-title">授权详情</h2></div>
          <button class="close-btn" data-act="close-drawer" aria-label="关闭">${icon('close')}</button>
        </div>
      </div>`;
    content = `<div class="drawer-body"><div class="notice danger">${icon('alert')}<span>${esc(error)}</span></div></div>`;
  }

  if (!loading && data) {
    const { license, activations, audit } = data;
    const product = state.products.find((item) => item.id === license.productId);
    const activeDevices = activations.filter((item) => item.status === 'active');
    header = `
      <div class="drawer-head">
        <div class="drawer-head-top">
          <div style="min-width:0">
            <div class="drawer-sub">${esc(license.productName)} · ${esc(license.editionName)}</div>
            <h2 class="drawer-title">${esc(license.licensee.name)}</h2>
            <div class="drawer-sub">
              ${statusBadge(license)}
              <span>${license.licensee.email ? esc(license.licensee.email) : '未填写邮箱'}</span>
              ${license.licensee.org ? `<span>· ${esc(license.licensee.org)}</span>` : ''}
            </div>
          </div>
          <button class="close-btn" data-act="close-drawer" aria-label="关闭">${icon('close')}</button>
        </div>
      </div>`;

    content = `
      <div class="drawer-body">
        <section class="drawer-section">
          <h4>授权密钥</h4>
          <div class="key-box">
            <span class="key">${esc(license.key)}</span>
            <div class="key-actions">
              <button class="btn btn-sm btn-icon" data-act="copy" data-copy="${esc(license.key)}" title="复制密钥">${icon('copy')}</button>
              <a class="btn btn-sm btn-icon" href="/api/admin/licenses/${license.id}/card" title="下载授权卡">${icon('download')}</a>
            </div>
          </div>
          <div class="field-hint" style="margin-top:7px">
            任何拿到这串密钥的人都能尝试激活。请通过私密渠道发送，并注意设备上限。
          </div>
        </section>

        <section class="drawer-section">
          <h4>为什么给他开</h4>
          <div class="why-box">${esc(license.reason || '未填写理由')}</div>
          <div class="field-hint" style="margin-top:8px">
            由 ${esc(license.grantedBy)} 于 ${fmtDateTime(license.issuedAt)} 签发 · 记录已写入审计链
          </div>
        </section>

        <section class="drawer-section">
          <h4>时间与限制</h4>
          <div class="detail-grid">
            <div class="detail-item">
              <span class="k">开始时间</span>
              <span class="v">${fmtDateTime(license.validFrom)}</span>
            </div>
            <div class="detail-item">
              <span class="k">到期时间</span>
              <span class="v">${license.perpetual ? '永久有效' : fmtDateTime(license.validUntil)}</span>
            </div>
            <div class="detail-item">
              <span class="k">剩余时间</span>
              <span class="v">${license.perpetual ? '不限期' : license.daysLeft !== null && license.daysLeft >= 0 ? `${license.daysLeft} 天` : '已到期'}</span>
            </div>
            <div class="detail-item">
              <span class="k">设备席位</span>
              <span class="v">${license.activeDevices} / ${license.maxDevices} 台</span>
            </div>
            <div class="detail-item">
              <span class="k">令牌 TTL / 离线宽限</span>
              <span class="v">${license.limits?.tokenTtlDays ?? '—'} 天 / ${license.limits?.graceDays ?? '—'} 天</span>
            </div>
            <div class="detail-item">
              <span class="k">状态</span>
              <span class="v">${statusBadge(license)}</span>
            </div>
          </div>
          ${license.note ? `<div class="notice" style="margin-top:12px">${icon('edit')}<span>${esc(license.note)}</span></div>` : ''}
        </section>

        <section class="drawer-section">
          <h4>当前权限</h4>
          <div class="chip-row">${featureChips(license, product)}</div>
          <div class="field-hint" style="margin-top:8px">
            权限由「${esc(license.editionName)}」版本定义，可按单份授权微调。修改版本权限后，用户下次心跳会拿到新令牌。
          </div>
        </section>

        <section class="drawer-section">
          <h4>已绑定设备</h4>
          ${activations.length
            ? `<div class="device-list">
                ${activations
                  .map(
                    (activation) => `
                  <div class="device-item ${activation.status !== 'active' ? 'inactive' : ''}">
                    <div class="device-icon">${icon('devices')}</div>
                    <div class="device-meta">
                      <b>${esc(activation.deviceName || '未命名设备')}</b>
                      <span>${esc([activation.platform, activation.appVersion ? `v${activation.appVersion}` : '', activation.fingerprintShort].filter(Boolean).join(' · '))}</span>
                      <span>最近验证 ${relativeTime(activation.lastSeenAt)}${activation.status !== 'active' ? ' · 已解绑' : ''}</span>
                    </div>
                    ${activation.status === 'active'
                      ? `<button class="btn btn-sm btn-danger" data-act="open-deactivate" data-id="${activation.id}">解绑</button>`
                      : `<span class="badge expired">已解绑</span>`}
                  </div>`,
                  )
                  .join('')}
              </div>`
            : '<div class="faint" style="font-size:11px">还没有设备激活。用户输入密钥并联网激活后会出现在这里。</div>'}
        </section>

        <section class="drawer-section">
          <h4>操作</h4>
          <div class="drawer-actions">
            ${!license.perpetual && license.status !== 'revoked'
              ? `<button class="btn btn-sm" data-act="open-renew" data-id="${license.id}">${icon('clock')}续期</button>`
              : ''}
            ${license.status === 'revoked'
              ? `<button class="btn btn-sm" data-act="open-reinstate" data-id="${license.id}">${icon('refresh')}恢复授权</button>`
              : `<button class="btn btn-sm btn-danger" data-act="open-revoke" data-id="${license.id}">${icon('lock')}撤销授权</button>`}
            ${activeDevices.length
              ? `<button class="btn btn-sm" data-act="open-reset-devices" data-id="${license.id}">${icon('devices')}重置设备</button>`
              : ''}
            <button class="btn btn-sm" data-act="open-note" data-id="${license.id}">${icon('edit')}编辑备注</button>
            <a class="btn btn-sm" href="/api/admin/licenses/${license.id}/card">${icon('download')}授权卡</a>
          </div>
        </section>

        <section class="drawer-section" style="margin-bottom:0">
          <h4>审计时间线</h4>
          <div class="timeline">
            ${audit && audit.length
              ? audit
                  .slice(0, 12)
                  .map(
                    (event) => `
                  <div class="timeline-item">
                    <div class="timeline-text">
                      ${esc(actionLabel(event.action))} · ${esc(actorLabel(event.actor))}
                      <span class="faint" style="display:block;font-size:9.5px">${esc(event.summary)}</span>
                    </div>
                    <div class="timeline-time">${fmtDateTime(event.at)}</div>
                  </div>`,
                  )
                  .join('')
              : '<div class="faint" style="font-size:11px">暂无关联记录。</div>'}
          </div>
        </section>
      </div>`;
  }

  return `
    <div class="overlay" data-close-overlay="drawer">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="授权详情">
        ${header}
        ${content}
      </aside>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// 模态框
// ---------------------------------------------------------------------------

function modalFrame({ title, sub = '', body, footer, form = '', size = '', headExtra = '' }) {
  const inner = `
    <div class="modal-head">
      <div>
        <h3>${esc(title)}</h3>
        ${sub ? `<p>${esc(sub)}</p>` : ''}
      </div>
      <button class="close-btn" type="button" data-act="close-modal" aria-label="关闭">${icon('close')}</button>
    </div>
    <div class="modal-body">${body}</div>
    <div class="modal-foot">${footer}</div>
  `;
  const tag = form ? 'form' : 'div';
  const attrs = form ? ` data-form="${form}"` : '';
  return `
    <div class="modal-overlay" data-close-overlay="modal">
      <${tag} class="modal ${size}"${attrs} role="dialog" aria-modal="true">
        ${inner}
      </${tag}>
    </div>
  `;
}

function closeFooter(label = '取消') {
  return `<button class="btn" type="button" data-act="close-modal">${esc(label)}</button>`;
}

function confirmModal() {
  const modal = state.modal;
  return modalFrame({
    title: modal.title || '确认操作',
    sub: modal.sub || '',
    size: 'modal-sm',
    body: `<div class="notice ${modal.danger ? 'danger' : ''}">${icon(modal.danger ? 'alert' : 'shield')}<span>${esc(modal.message || '')}</span></div>`,
    footer: `${closeFooter()}<button class="btn ${modal.danger ? 'btn-danger' : 'btn-primary'}" type="button" data-act="run-pending">${esc(modal.confirmLabel || '确认')}</button>`,
  });
}

function editionOptionList(product, selectedKey) {
  return product.editions
    .map(
      (edition) =>
        `<option value="${esc(edition.key)}" ${edition.key === selectedKey ? 'selected' : ''}>${esc(edition.name)}（${esc(edition.key)}）</option>`,
    )
    .join('');
}

function overrideRows(product) {
  if (!product.features.length) {
    return '<div class="field-hint">这个产品还没有功能项。可以先去「专业版与权限」里添加。</div>';
  }
  return product.features
    .map((feature) => {
      const control =
        feature.kind === 'quota'
          ? `<input class="input" type="number" min="0" max="100000" placeholder="跟随版本" data-override="${feature.key}" data-override-kind="quota" />`
          : `<select class="select" data-override="${feature.key}" data-override-kind="boolean">
              <option value="">跟随版本</option>
              <option value="true">强制开启</option>
              <option value="false">强制关闭</option>
            </select>`;
      return `
        <div class="override-row">
          <div class="name">${esc(feature.name)}<span>${esc(feature.key)}${feature.kind === 'quota' ? ` · 配额（${esc(feature.unit || '')}）` : ''}</span></div>
          ${control}
        </div>`;
    })
    .join('');
}

function licenseCreateModal(prefillProductId) {
  const product =
    state.products.find((item) => item.id === prefillProductId) ||
    state.products[0];
  if (!product) return null;
  const defaultEdition =
    product.editions.find((edition) => edition.key === 'pro') || product.editions[0];
  const maxDevices = defaultEdition?.limits?.maxDevices ?? 3;
  return modalFrame({
    title: '签发授权',
    sub: '写清为什么、给多久、给几台。审计链会记住这一刻。',
    form: 'license-create',
    size: 'modal-lg',
    body: `
      <section class="modal-section">
        <h4 class="modal-section-title"><span class="num">1</span>授权给谁</h4>
        <div class="form-grid">
          <div class="field">
            <label>产品</label>
            <select class="select" name="productId" data-license-product>
              ${state.products
                .map(
                  (item) =>
                    `<option value="${esc(item.id)}" ${item.id === product.id ? 'selected' : ''}>${esc(item.name)}（${esc(item.id)}）</option>`,
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>版本</label>
            <select class="select" name="editionKey" data-license-edition>
              ${editionOptionList(product, defaultEdition?.key)}
            </select>
          </div>
          <div class="field">
            <label>授权对象</label>
            <input class="input" name="licenseeName" maxlength="80" placeholder="姓名 / 昵称 / 团队名" required />
          </div>
          <div class="field">
            <label>邮箱（可选）</label>
            <input class="input" name="licenseeEmail" type="email" maxlength="120" placeholder="用于以后联系续期" />
          </div>
          <div class="field span-2">
            <label>组织（可选）</label>
            <input class="input" name="licenseeOrg" maxlength="120" placeholder="公司、团队或社群" />
          </div>
        </div>
      </section>

      <section class="modal-section">
        <h4 class="modal-section-title"><span class="num">2</span>为什么给他开</h4>
        <div class="field">
          <textarea class="textarea" name="reason" maxlength="500" required placeholder="例如：2026 年 11 月购买专业版；内测期间支持过早期版本；合作方演示账号。"></textarea>
          <div class="reason-presets">
            <button type="button" class="preset" data-act="reason-preset" data-value="购买专业版授权">购买</button>
            <button type="button" class="preset" data-act="reason-preset" data-value="早期支持者，感谢一路同行">早期支持者</button>
            <button type="button" class="preset" data-act="reason-preset" data-value="内测用户，用于功能验证">内测</button>
            <button type="button" class="preset" data-act="reason-preset" data-value="合作伙伴演示与联调">合作伙伴</button>
            <button type="button" class="preset" data-act="reason-preset" data-value="客服补偿，因服务问题延长使用">客服补偿</button>
          </div>
          <div class="field-hint">理由会写入审计日志。将来回看时，你会庆幸当时写清楚了。</div>
        </div>
      </section>

      <section class="modal-section">
        <h4 class="modal-section-title"><span class="num">3</span>给多久、给几台</h4>
        <div class="form-grid">
          <div class="field">
            <label>有效期</label>
            <select class="select" name="validity" data-validity-select>
              <option value="30">30 天</option>
              <option value="90">90 天</option>
              <option value="180">180 天</option>
              <option value="365" selected>365 天</option>
              <option value="perpetual">永久授权</option>
              <option value="custom">自定义到期日</option>
            </select>
          </div>
          <div class="field" data-validity-custom hidden>
            <label>到期日</label>
            <input class="input" type="date" name="validUntil" />
          </div>
          <div class="field">
            <label>设备上限</label>
            <input class="input" type="number" name="maxDevices" min="1" max="100" value="${maxDevices}" required />
            <div class="field-hint" data-device-hint>版本默认 ${maxDevices} 台；可单独放宽或收紧。</div>
          </div>
          <div class="field">
            <label>签发人</label>
            <input class="input" name="grantedBy" maxlength="80" value="${esc(state.session?.name || '维护者')}" />
          </div>
        </div>
        <div class="notice warn" style="margin-top:12px">
          ${icon('alert')}
          <span>永久授权没有到期日，但仍可撤销。建议优先使用 365 天，保留一次重新确认的机会。</span>
        </div>
      </section>

      <section class="modal-section">
        <details class="advanced">
          <summary>权限微调（可选）：为这一份授权单独开或关</summary>
          <div class="advanced-body" data-override-list>${overrideRows(product)}</div>
        </details>
      </section>

      <section class="modal-section">
        <div class="field">
          <label>备注（可选，仅管理员可见）</label>
          <textarea class="textarea" name="note" maxlength="2000" style="min-height:60px" placeholder="订单号、沟通记录、特殊约定…"></textarea>
        </div>
      </section>
    `,
    footer: `${closeFooter()}<button class="btn btn-brass" type="submit">签发授权</button>`,
  });
}

function licenseSuccessModal() {
  const license = state.modal.license;
  const product = state.products.find((item) => item.id === license.productId);
  return modalFrame({
    title: '授权已签发',
    size: 'modal-sm',
    body: `
      <div class="success-key">
        <div class="success-icon">${icon('check')}</div>
        <h3>${esc(license.licensee.name)}</h3>
        <p>${esc(license.productName)} · ${esc(license.editionName)} · ${license.perpetual ? '永久' : `至 ${fmtDate(license.validUntil)}`}</p>
        <div class="key-display">${esc(license.key)}</div>
        <div class="field-hint" style="margin-top:12px">
          把密钥发给对方，在应用中输入并联网激活。授权理由与设备上限已记录。
        </div>
        <div class="chip-row" style="justify-content:center;margin-top:14px">${featureChips(license, product)}</div>
      </div>
    `,
    footer: `
      <button class="btn" type="button" data-act="close-modal">关闭</button>
      <button class="btn" type="button" data-act="copy" data-copy="${esc(license.key)}">${icon('copy')}复制密钥</button>
      <a class="btn" href="/api/admin/licenses/${license.id}/card">${icon('download')}授权卡</a>
      <button class="btn btn-primary" type="button" data-act="open-license" data-id="${license.id}">查看详情</button>
    `,
  });
}

function renewModal(license) {
  return modalFrame({
    title: '续期授权',
    sub: `${license.licensee.name} · ${license.productName}`,
    form: 'renew',
    size: 'modal-sm',
    body: `
      <div class="notice">${icon('clock')}<span>当前到期：${license.perpetual ? '永久' : fmtDateTime(license.validUntil)}。已过期的授权从今天起算。</span></div>
      <div class="form-grid" style="margin-top:14px">
        <div class="field">
          <label>续期方式</label>
          <select class="select" name="method" data-renew-method>
            <option value="days">顺延天数</option>
            <option value="date">指定到期日</option>
          </select>
        </div>
        <div class="field" data-renew-days>
          <label>续期天数</label>
          <input class="input" type="number" name="days" min="1" max="36500" value="365" />
        </div>
        <div class="field span-2" data-renew-date hidden>
          <label>新的到期日</label>
          <input class="input" type="date" name="validUntil" />
        </div>
        <div class="field span-2">
          <label>续期说明（可选）</label>
          <input class="input" name="reason" maxlength="300" placeholder="例如：2027 年度续费" />
        </div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-brass" type="submit">确认续期</button>`,
  });
}

function revokeModal(license) {
  return modalFrame({
    title: '撤销授权',
    sub: `${license.licensee.name} · ${license.productName}`,
    form: 'revoke',
    size: 'modal-sm',
    body: `
      <div class="notice danger">
        ${icon('alert')}
        <span>撤销后，在线校验会立即失败，所有设备会被释放。已经缓存在设备上的离线令牌，在有效期与宽限期内仍可能被本地接受；缩短 TTL 和宽限期可以降低这一窗口。</span>
      </div>
      <div class="field" style="margin-top:14px">
        <label>撤销原因（必填）</label>
        <textarea class="textarea" name="reason" maxlength="300" required placeholder="写清楚为什么撤销，给未来的自己留一份解释。"></textarea>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-danger" type="submit">确认撤销</button>`,
  });
}

function reinstateModal(license) {
  return modalFrame({
    title: '恢复授权',
    sub: `${license.licensee.name} · ${license.productName}`,
    form: 'reinstate',
    size: 'modal-sm',
    body: `
      <div class="notice">${icon('refresh')}<span>恢复后授权会重新生效，但设备需要重新激活。请确认到期时间是否仍然合理。</span></div>
      <div class="field" style="margin-top:14px">
        <label>恢复原因（可选）</label>
        <textarea class="textarea" name="reason" maxlength="300" style="min-height:70px" placeholder="例如：误操作撤销，已核实用户身份"></textarea>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">恢复授权</button>`,
  });
}

function resetDevicesModal(license) {
  return modalFrame({
    title: '重置设备',
    sub: `${license.licensee.name} · 当前 ${license.activeDevices} 台使用中`,
    form: 'reset-devices',
    size: 'modal-sm',
    body: `
      <div class="notice warn">${icon('devices')}<span>所有已激活设备会被解绑并释放席位。用户需要重新输入密钥激活。</span></div>
      <div class="field" style="margin-top:14px">
        <label>重置原因（可选）</label>
        <input class="input" name="reason" maxlength="200" placeholder="例如：用户更换电脑" />
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">释放全部设备</button>`,
  });
}

function deactivateModal(activation) {
  return modalFrame({
    title: '解绑设备',
    sub: `${activation.deviceName || '未命名设备'} · ${activation.licenseeName}`,
    form: 'deactivate-device',
    size: 'modal-sm',
    body: `
      <div class="notice">${icon('devices')}<span>解绑会立即释放一个设备席位，该设备下次心跳会失败，需要重新激活。</span></div>
      <div class="field" style="margin-top:14px">
        <label>解绑原因（可选）</label>
        <input class="input" name="reason" maxlength="200" placeholder="例如：用户已换机" />
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-danger" type="submit">确认解绑</button>`,
  });
}

function noteModal(license) {
  return modalFrame({
    title: '编辑备注',
    sub: `${license.licensee.name} · ${license.productName}`,
    form: 'license-note',
    size: 'modal-sm',
    body: `
      <div class="field">
        <label>备注（仅管理员可见）</label>
        <textarea class="textarea" name="note" maxlength="2000" placeholder="订单号、沟通记录、特殊约定…">${esc(license.note || '')}</textarea>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">保存备注</button>`,
  });
}

function productCreateModal() {
  return modalFrame({
    title: '新建产品',
    sub: '会同时创建「免费版」与「专业版」两个初始版本。',
    form: 'product-create',
    size: 'modal-lg',
    body: `
      <div class="form-grid">
        <div class="field">
          <label>产品名称</label>
          <input class="input" name="name" maxlength="60" placeholder="例如：墨记 InkNote" required />
        </div>
        <div class="field">
          <label>产品 ID（可选）</label>
          <input class="input" name="id" maxlength="40" placeholder="inknote，留空自动生成" />
          <div class="field-hint">用于 SDK：new ProLicense({ productId: 'inknote' })。</div>
        </div>
        <div class="field span-2">
          <label>简介（可选）</label>
          <input class="input" name="description" maxlength="300" placeholder="一句话说明这个应用做什么" />
        </div>
        <div class="field span-2">
          <label>初始功能项（可选，每行一个）</label>
          <textarea class="textarea" name="features" style="min-height:110px" placeholder="云同步
批量导出 | batch_export
AI 润色 | ai_polish
协作人数 | seats | quota | 人"></textarea>
          <div class="field-hint">
            格式：<span class="mono">名称 | 标识 | 类型(boolean/quota) | 单位</span>。
            标识会进入代码，建议用英文；中文名称会自动生成 feature_1 之类的占位标识，之后不可修改。
          </div>
        </div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-brass" type="submit">创建产品</button>`,
  });
}

function productEditModal(product) {
  return modalFrame({
    title: '编辑产品',
    sub: `产品 ID 固定为 ${product.id}`,
    form: 'product-edit',
    size: 'modal-sm',
    body: `
      <div class="form-grid">
        <div class="field span-2">
          <label>名称</label>
          <input class="input" name="name" maxlength="60" value="${esc(product.name)}" required />
        </div>
        <div class="field span-2">
          <label>简介</label>
          <textarea class="textarea" name="description" maxlength="300" style="min-height:80px">${esc(product.description || '')}</textarea>
        </div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">保存</button>`,
  });
}

function featureCreateModal(product) {
  return modalFrame({
    title: '新增功能项',
    sub: `${product.name} · 功能标识会写进客户端代码`,
    form: 'feature-create',
    size: 'modal-sm',
    body: `
      <div class="form-grid">
        <div class="field span-2">
          <label>显示名称</label>
          <input class="input" name="name" maxlength="60" placeholder="例如：批量导出" required />
        </div>
        <div class="field">
          <label>类型</label>
          <select class="select" name="kind" data-feature-kind>
            <option value="boolean">开关（有 / 无）</option>
            <option value="quota">配额（数量）</option>
          </select>
        </div>
        <div class="field">
          <label>标识（可选）</label>
          <input class="input" name="key" maxlength="40" placeholder="batch_export" />
        </div>
        <div class="field" data-feature-unit hidden>
          <label>单位</label>
          <input class="input" name="unit" maxlength="10" placeholder="人 / 次 / 个项目" />
        </div>
        <div class="field span-2">
          <label>说明（可选）</label>
          <input class="input" name="description" maxlength="300" placeholder="这个能力具体是什么" />
        </div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">新增功能</button>`,
  });
}

function featureEditModal(feature) {
  return modalFrame({
    title: '编辑功能项',
    sub: `标识 ${feature.key} 不可修改`,
    form: 'feature-edit',
    size: 'modal-sm',
    body: `
      <div class="form-grid">
        <div class="field span-2">
          <label>显示名称</label>
          <input class="input" name="name" maxlength="60" value="${esc(feature.name)}" required />
        </div>
        <div class="field">
          <label>类型</label>
          <input class="input" value="${feature.kind === 'quota' ? `配额（${esc(feature.unit || '')}）` : '开关'}" disabled />
        </div>
        <div class="field">
          <label>标识</label>
          <input class="input mono" value="${esc(feature.key)}" disabled />
        </div>
        ${feature.kind === 'quota'
          ? `<div class="field span-2"><label>单位</label><input class="input" name="unit" maxlength="10" value="${esc(feature.unit || '')}" /></div>`
          : ''}
        <div class="field span-2">
          <label>说明</label>
          <input class="input" name="description" maxlength="300" value="${esc(feature.description || '')}" />
        </div>
        <label class="checkline span-2">
          <input type="checkbox" name="archived" ${feature.archived ? 'checked' : ''} />
          停用该功能项（从新令牌中移除，历史记录保留）
        </label>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">保存</button>`,
  });
}

function editionCreateModal(product) {
  return modalFrame({
    title: '新增版本',
    sub: `${product.name} · 版本是权限的默认集合`,
    form: 'edition-create',
    size: 'modal-sm',
    body: `
      <div class="form-grid">
        <div class="field">
          <label>版本名称</label>
          <input class="input" name="name" maxlength="40" placeholder="例如：团队版" required />
        </div>
        <div class="field">
          <label>版本标识</label>
          <input class="input" name="key" maxlength="30" placeholder="team" required />
        </div>
        <div class="field">
          <label>层级</label>
          <input class="input" type="number" name="tier" min="0" max="99" value="2" />
        </div>
        <div class="field">
          <label>价格文案（可选）</label>
          <input class="input" name="priceLabel" maxlength="40" placeholder="¥199 / 年" />
        </div>
        <div class="field span-2">
          <label>说明（可选）</label>
          <input class="input" name="description" maxlength="200" placeholder="这个版本面向谁" />
        </div>
        <div class="field"><label>设备上限</label><input class="input" type="number" name="maxDevices" min="1" max="100" value="3" /></div>
        <div class="field"><label>令牌 TTL（天）</label><input class="input" type="number" name="tokenTtlDays" min="1" max="365" value="30" /></div>
        <div class="field"><label>离线宽限（天）</label><input class="input" type="number" name="graceDays" min="0" max="60" value="7" /></div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">创建版本</button>`,
  });
}

function editionEditModal(edition, product) {
  return modalFrame({
    title: '编辑版本',
    sub: `${product.name} · ${edition.key} · 权限在矩阵中勾选`,
    form: 'edition-edit',
    size: 'modal-sm',
    body: `
      <div class="form-grid">
        <div class="field span-2">
          <label>版本名称</label>
          <input class="input" name="name" maxlength="40" value="${esc(edition.name)}" required />
        </div>
        <div class="field">
          <label>价格文案</label>
          <input class="input" name="priceLabel" maxlength="40" value="${esc(edition.priceLabel || '')}" placeholder="¥199 / 年" />
        </div>
        <div class="field">
          <label>设备上限</label>
          <input class="input" type="number" name="maxDevices" min="1" max="100" value="${edition.limits?.maxDevices ?? 3}" />
        </div>
        <div class="field">
          <label>令牌 TTL（天）</label>
          <input class="input" type="number" name="tokenTtlDays" min="1" max="365" value="${edition.limits?.tokenTtlDays ?? 30}" />
        </div>
        <div class="field">
          <label>离线宽限（天）</label>
          <input class="input" type="number" name="graceDays" min="0" max="60" value="${edition.limits?.graceDays ?? 7}" />
        </div>
        <div class="field span-2">
          <label>说明</label>
          <input class="input" name="description" maxlength="200" value="${esc(edition.description || '')}" />
        </div>
      </div>
    `,
    footer: `${closeFooter()}<button class="btn btn-primary" type="submit">保存</button>`,
  });
}

function modalHtml() {
  if (!state.modal) return '';
  const modal = state.modal;
  switch (modal.type) {
    case 'confirm':
      return confirmModal();
    case 'license-create':
      return licenseCreateModal(modal.productId);
    case 'license-success':
      return licenseSuccessModal();
    case 'renew':
      return renewModal(modal.license);
    case 'revoke':
      return revokeModal(modal.license);
    case 'reinstate':
      return reinstateModal(modal.license);
    case 'reset-devices':
      return resetDevicesModal(modal.license);
    case 'deactivate-device':
      return deactivateModal(modal.activation);
    case 'license-note':
      return noteModal(modal.license);
    case 'product-create':
      return productCreateModal();
    case 'product-edit':
      return productEditModal(modal.product);
    case 'feature-create':
      return featureCreateModal(modal.product);
    case 'feature-edit':
      return featureEditModal(modal.feature);
    case 'edition-create':
      return editionCreateModal(modal.product);
    case 'edition-edit':
      return editionEditModal(modal.edition, modal.product);
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// 动作
// ---------------------------------------------------------------------------

function showModal(modal) {
  state.modal = modal;
  state.pending = null;
  render();
}

function guardDirtyMatrix(then) {
  if (!state.matrix?.dirty) {
    then();
    return;
  }
  state.pending = then;
  state.modal = {
    type: 'confirm',
    title: '权限矩阵尚未保存',
    message:
      '新增或编辑功能项 / 版本会刷新矩阵，当前未保存的勾选与配额会丢失。建议先保存权限矩阵。',
    confirmLabel: '放弃改动并继续',
    danger: true,
  };
  render();
}

function closeModal() {
  state.modal = null;
  state.pending = null;
  render();
}

function closeDrawer() {
  state.detail = null;
  render();
}

async function openLicense(id, { silent = false } = {}) {
  state.modal = null;
  state.pending = null;
  state.detail = { id, loading: true, data: null, error: null };
  if (!silent) render();
  try {
    const data = await api(`/licenses/${id}`);
    if (state.detail?.id !== id) return;
    state.detail = { id, loading: false, data, error: null };
  } catch (error) {
    if (state.detail?.id !== id) return;
    state.detail = { id, loading: false, data: null, error: error.message };
  }
  render();
}

function markMatrixDirty() {
  if (!state.matrix) return;
  state.matrix.dirty = true;
  document.querySelector('[data-dirty]')?.classList.add('show');
  const save = document.querySelector('[data-dirty-save]');
  if (save) save.disabled = false;
}

function switchMatrixProduct(id) {
  const apply = () => {
    state.matrix = null;
    buildMatrix(id);
    render();
  };
  if (state.matrix?.dirty) {
    state.pending = apply;
    state.modal = {
      type: 'confirm',
      title: '放弃未保存的权限改动？',
      message: '切换产品会丢失当前矩阵里尚未保存的勾选与配额。',
      confirmLabel: '放弃并切换',
      danger: true,
    };
    render();
  } else {
    apply();
  }
}

async function saveMatrix(button) {
  if (!state.matrix) return;
  const matrix = state.matrix;
  if (button) button.disabled = true;
  try {
    await api(`/products/${matrix.productId}/entitlements`, {
      method: 'POST',
      body: {
        editions: matrix.editions.map((edition) => ({
          id: edition.id,
          key: edition.key,
          features: edition.features,
          limits: edition.limits,
        })),
      },
    });
    toast('权限矩阵已保存，新令牌会立即采用新权限');
    state.preferredProductId = matrix.productId;
    state.matrix = null;
    await loadRoute();
  } catch (error) {
    toast(error.message, 'error');
    if (button) button.disabled = false;
  }
}

function syncEditionDefaults(form, product) {
  if (!form || !product) return;
  const editionKey = form.querySelector('[name="editionKey"]')?.value;
  const edition = product.editions.find((item) => item.key === editionKey);
  const maxDevices = edition?.limits?.maxDevices ?? 3;
  const input = form.querySelector('[name="maxDevices"]');
  if (input) input.value = maxDevices;
  const hint = form.querySelector('[data-device-hint]');
  if (hint) {
    hint.textContent = `${edition?.name || '版本'}默认 ${maxDevices} 台；可单独放宽或收紧。`;
  }
}

function rebuildLicenseProduct(form, productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;
  const editionSelect = form.querySelector('[data-license-edition]');
  const defaultEdition =
    product.editions.find((edition) => edition.key === 'pro') || product.editions[0];
  if (editionSelect) {
    editionSelect.innerHTML = editionOptionList(product, defaultEdition?.key);
  }
  const overrides = form.querySelector('[data-override-list]');
  if (overrides) overrides.innerHTML = overrideRows(product);
  syncEditionDefaults(form, product);
}

const ACTIONS = {
  refresh: () => loadRoute(),
  logout: async () => {
    try {
      await api('/logout', { method: 'POST' });
    } catch {
      /* 即使退出请求失败，也回到登录页 */
    }
    state.session = null;
    state.detail = null;
    state.modal = null;
    state.overview = null;
    state.products = [];
    state.licenses = [];
    history.replaceState(null, '', location.pathname);
    renderLogin();
  },
  'close-modal': () => closeModal(),
  'close-drawer': () => closeDrawer(),
  'open-license': (el) => openLicense(el.dataset.id),
  copy: (el) => copyText(el.dataset.copy || ''),
  'copy-jwk': () => {
    if (!state.settings) return;
    copyText(JSON.stringify(state.settings.publicKey.jwk, null, 2));
  },
  'reason-preset': (el) => {
    const form = el.closest('form');
    const area = form?.querySelector('textarea[name="reason"]');
    if (area) {
      area.value = el.dataset.value || '';
      area.focus();
    }
  },
  'open-create-license': (el) => {
    if (!state.products.length) {
      toast('请先创建一个产品', 'error');
      showModal({ type: 'product-create' });
      return;
    }
    showModal({
      type: 'license-create',
      productId: el.dataset.product || state.matrix?.productId || undefined,
    });
  },
  'open-product-create': () => showModal({ type: 'product-create' }),
  'open-product-edit': (el) => {
    const product = state.products.find((item) => item.id === el.dataset.id);
    if (product) showModal({ type: 'product-edit', product });
  },
  'open-feature-create': () => {
    guardDirtyMatrix(() => {
      const product =
        state.products.find((item) => item.id === state.matrix?.productId) ||
        state.products[0];
      if (!product) {
        toast('请先创建产品', 'error');
        showModal({ type: 'product-create' });
        return;
      }
      showModal({ type: 'feature-create', product });
    });
  },
  'open-feature-edit': (el) => {
    guardDirtyMatrix(() => {
      const feature = state.matrix?.features.find((item) => item.id === el.dataset.id);
      if (feature) showModal({ type: 'feature-edit', feature });
    });
  },
  'open-edition-create': () => {
    guardDirtyMatrix(() => {
      const product =
        state.products.find((item) => item.id === state.matrix?.productId) ||
        state.products[0];
      if (!product) {
        toast('请先创建产品', 'error');
        showModal({ type: 'product-create' });
        return;
      }
      showModal({ type: 'edition-create', product });
    });
  },
  'open-edition-edit': (el) => {
    guardDirtyMatrix(() => {
      const edition =
        state.matrix?.editions.find((item) => item.id === el.dataset.id) ||
        state.products
          .flatMap((product) => product.editions)
          .find((item) => item.id === el.dataset.id);
      if (!edition) return;
      const product = state.products.find((item) => item.id === edition.productId);
      if (product) showModal({ type: 'edition-edit', edition, product });
    });
  },
  'open-renew': (el) => {
    const license = licenseFromCache(el.dataset.id);
    if (license) showModal({ type: 'renew', license });
  },
  'open-revoke': (el) => {
    const license = licenseFromCache(el.dataset.id);
    if (license) showModal({ type: 'revoke', license });
  },
  'open-reinstate': (el) => {
    const license = licenseFromCache(el.dataset.id);
    if (license) showModal({ type: 'reinstate', license });
  },
  'open-reset-devices': (el) => {
    const license = licenseFromCache(el.dataset.id);
    if (license) showModal({ type: 'reset-devices', license });
  },
  'open-note': (el) => {
    const license = licenseFromCache(el.dataset.id);
    if (license) showModal({ type: 'license-note', license });
  },
  'open-deactivate': (el) => {
    const activation =
      state.detail?.data?.activations?.find((item) => item.id === el.dataset.id) ||
      state.activations.find((item) => item.id === el.dataset.id);
    if (activation) showModal({ type: 'deactivate-device', activation });
  },
  'matrix-product': (el) => switchMatrixProduct(el.dataset.id),
  'save-matrix': (el) => saveMatrix(el),
  'goto-editions': (el) => {
    state.matrix = null;
    state.preferredProductId = el.dataset.id;
    if (state.route === 'editions') {
      loadRoute();
    } else {
      location.hash = '#/editions';
    }
  },
  'reset-license-filter': () => {
    state.filters.licenses = { q: '', productId: '', status: '' };
    loadRoute();
  },
  'reset-device-filter': () => {
    state.filters.devices = { q: '', productId: '', status: 'active' };
    loadRoute();
  },
  'reset-audit-filter': () => {
    state.filters.audit = { q: '', action: '' };
    loadRoute();
  },
  'toggle-audit': (el) => {
    const id = el.dataset.id;
    if (state.auditOpen.has(id)) state.auditOpen.delete(id);
    else state.auditOpen.add(id);
    render();
  },
  'load-more-audit': () => {
    state.auditLimit = Math.min(500, state.auditLimit + 100);
    loadRoute();
  },
  'verify-chain': async () => {
    try {
      const result = await api('/audit/verify');
      if (state.route === 'audit') {
        state.audit.chain = result;
        render();
      }
      toast(result.ok ? `审计链完整，共 ${result.total} 条记录` : '审计链校验失败，请检查数据目录', result.ok ? 'ok' : 'error');
    } catch (error) {
      toast(error.message, 'error');
    }
  },
  'run-pending': async () => {
    const pending = state.pending;
    state.pending = null;
    state.modal = null;
    render();
    if (pending) {
      try {
        await pending();
      } catch (error) {
        toast(error.message, 'error');
      }
    }
  },
};

function handleAction(act, el) {
  const fn = ACTIONS[act];
  if (!fn) return;
  try {
    const result = fn(el);
    if (result && typeof result.catch === 'function') {
      result.catch((error) => toast(error.message || '操作失败', 'error'));
    }
  } catch (error) {
    toast(error.message || '操作失败', 'error');
  }
}

// ---------------------------------------------------------------------------
// 表单
// ---------------------------------------------------------------------------

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parseFeatureLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map((line) => {
      const [name, key, kind, unit] = line.split('|').map((part) => part.trim());
      const payload = { name };
      if (key) payload.key = key;
      if (kind === 'quota') {
        payload.kind = 'quota';
        payload.unit = unit || '次';
      }
      return payload;
    });
}

async function refreshAfterMutation(message, licenseId) {
  state.modal = null;
  state.pending = null;
  if (message) toast(message);
  await loadRoute();
  if (licenseId && state.detail) {
    await openLicense(licenseId, { silent: true });
  }
}

const FORMS = {
  async login(form) {
    const password = String(form.querySelector('[name="password"]').value || '');
    if (!password) return;
    if (state.loginBusy) return;
    state.loginBusy = true;
    state.loginError = '';
    renderLogin();
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ProLicense-Admin',
        },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        state.loginError = data.error?.message || '登录失败，请检查密码。';
        state.loginBusy = false;
        renderLogin();
        return;
      }
      state.session = data.profile;
      state.loginBusy = false;
      if (!location.hash || !NAV_ITEMS.some((item) => item.route === parseRoute())) {
        history.replaceState(null, '', '#/overview');
      }
      state.route = parseRoute();
      await loadRoute();
    } catch {
      state.loginBusy = false;
      state.loginError = '无法连接服务器，请确认服务已启动。';
      renderLogin();
    }
  },

  async 'license-create'(form) {
    const data = formData(form);
    const overrides = {};
    form.querySelectorAll('[data-override]').forEach((input) => {
      const key = input.dataset.override;
      if (!key) return;
      if (input.dataset.overrideKind === 'boolean') {
        if (input.value !== '') overrides[key] = input.value === 'true';
      } else if (String(input.value).trim() !== '') {
        overrides[key] = num(input.value, 0);
      }
    });

    const body = {
      productId: data.productId,
      editionKey: data.editionKey,
      licenseeName: data.licenseeName,
      licenseeEmail: data.licenseeEmail,
      licenseeOrg: data.licenseeOrg,
      reason: data.reason,
      grantedBy: data.grantedBy,
      maxDevices: num(data.maxDevices, 1),
      featureOverrides: overrides,
      note: data.note,
    };
    if (data.validity === 'perpetual') {
      body.perpetual = true;
    } else if (data.validity === 'custom') {
      if (!data.validUntil) throw new Error('请选择自定义到期日');
      body.validUntil = data.validUntil;
    } else {
      body.days = num(data.validity, 30);
    }

    const result = await api('/licenses', { method: 'POST', body });
    state.modal = { type: 'license-success', license: result.license };
    toast('授权已签发');
    await loadRoute();
  },

  async 'product-create'(form) {
    const data = formData(form);
    const payload = {
      name: data.name,
      description: data.description,
      features: parseFeatureLines(data.features),
    };
    if (String(data.id || '').trim()) payload.id = String(data.id).trim();
    const result = await api('/products', { method: 'POST', body: payload });
    state.modal = null;
    state.matrix = null;
    state.preferredProductId = result.product.id;
    toast(`产品「${result.product.name}」已创建，去配置专业版权限吧`);
    if (state.route === 'editions') {
      await loadRoute();
    } else {
      location.hash = '#/editions';
    }
  },

  async 'product-edit'(form) {
    const product = state.modal.product;
    const data = formData(form);
    await api(`/products/${product.id}`, {
      method: 'PATCH',
      body: { name: data.name, description: data.description },
    });
    toast('产品已更新');
    state.modal = null;
    await loadRoute();
  },

  async 'feature-create'(form) {
    const product = state.modal.product;
    const data = formData(form);
    await api('/features', {
      method: 'POST',
      body: {
        productId: product.id,
        name: data.name,
        key: data.key,
        kind: data.kind,
        unit: data.unit,
        description: data.description,
      },
    });
    toast('功能项已新增，记得为专业版开启');
    state.modal = null;
    state.matrix = null;
    state.preferredProductId = product.id;
    await loadRoute();
  },

  async 'feature-edit'(form) {
    const feature = state.modal.feature;
    const data = formData(form);
    await api(`/features/${feature.id}`, {
      method: 'PATCH',
      body: {
        name: data.name,
        description: data.description,
        unit: data.unit,
        archived: form.querySelector('[name="archived"]')?.checked || false,
      },
    });
    toast('功能项已更新');
    state.modal = null;
    state.matrix = null;
    state.preferredProductId = feature.productId;
    await loadRoute();
  },

  async 'edition-create'(form) {
    const product = state.modal.product;
    const data = formData(form);
    await api('/editions', {
      method: 'POST',
      body: {
        productId: product.id,
        name: data.name,
        key: data.key,
        tier: num(data.tier, 2),
        priceLabel: data.priceLabel,
        description: data.description,
        limits: {
          maxDevices: num(data.maxDevices, 3),
          tokenTtlDays: num(data.tokenTtlDays, 30),
          graceDays: num(data.graceDays, 7),
        },
      },
    });
    toast('版本已创建，接着在矩阵里勾选权限');
    state.modal = null;
    state.matrix = null;
    state.preferredProductId = product.id;
    await loadRoute();
  },

  async 'edition-edit'(form) {
    const edition = state.modal.edition;
    const product = state.modal.product;
    const data = formData(form);
    await api(`/editions/${edition.id}`, {
      method: 'PATCH',
      body: {
        name: data.name,
        description: data.description,
        priceLabel: data.priceLabel,
        limits: {
          maxDevices: num(data.maxDevices, 3),
          tokenTtlDays: num(data.tokenTtlDays, 30),
          graceDays: num(data.graceDays, 7),
        },
      },
    });
    toast('版本已更新');
    state.modal = null;
    state.matrix = null;
    state.preferredProductId = product.id;
    await loadRoute();
  },

  async renew(form) {
    const license = state.modal.license;
    const data = formData(form);
    const body = { reason: data.reason };
    if (data.method === 'date') {
      if (!data.validUntil) throw new Error('请选择新的到期日');
      body.validUntil = data.validUntil;
    } else {
      body.days = num(data.days, 0);
      if (body.days < 1) throw new Error('续期天数至少为 1 天');
    }
    await api(`/licenses/${license.id}/renew`, { method: 'POST', body });
    await refreshAfterMutation('授权已续期', license.id);
  },

  async revoke(form) {
    const license = state.modal.license;
    const data = formData(form);
    await api(`/licenses/${license.id}/revoke`, {
      method: 'POST',
      body: { reason: data.reason },
    });
    await refreshAfterMutation('授权已撤销，设备席位已释放', license.id);
  },

  async reinstate(form) {
    const license = state.modal.license;
    const data = formData(form);
    await api(`/licenses/${license.id}/reinstate`, {
      method: 'POST',
      body: { reason: data.reason },
    });
    await refreshAfterMutation('授权已恢复，设备需要重新激活', license.id);
  },

  async 'reset-devices'(form) {
    const license = state.modal.license;
    const data = formData(form);
    await api(`/licenses/${license.id}/devices/reset`, {
      method: 'POST',
      body: { reason: data.reason },
    });
    await refreshAfterMutation('设备已全部释放', license.id);
  },

  async 'deactivate-device'(form) {
    const activation = state.modal.activation;
    const data = formData(form);
    await api(`/activations/${activation.id}/deactivate`, {
      method: 'POST',
      body: { reason: data.reason },
    });
    await refreshAfterMutation('设备已解绑', activation.licenseId);
  },

  async 'license-note'(form) {
    const license = state.modal.license;
    const data = formData(form);
    await api(`/licenses/${license.id}/note`, {
      method: 'PATCH',
      body: { note: data.note },
    });
    await refreshAfterMutation('备注已保存', license.id);
  },

  async 'settings-profile'(form) {
    const data = formData(form);
    const result = await api('/settings/profile', {
      method: 'POST',
      body: { name: data.name },
    });
    state.session = result.profile;
    toast('显示名称已更新');
    await loadRoute();
  },

  async 'settings-password'(form) {
    const data = formData(form);
    if (data.next !== data.confirm) throw new Error('两次输入的新密码不一致');
    const result = await api('/settings/password', {
      method: 'POST',
      body: { current: data.current, next: data.next },
    });
    state.session = result.profile;
    toast('密码已更新，其他会话已失效');
    await loadRoute();
  },

  async 'license-filter'(form) {
    const data = formData(form);
    state.filters.licenses = {
      q: String(data.q || '').trim(),
      productId: String(data.productId || ''),
      status: String(data.status || ''),
    };
    await loadRoute();
  },

  async 'device-filter'(form) {
    const data = formData(form);
    state.filters.devices = {
      q: String(data.q || '').trim(),
      productId: String(data.productId || ''),
      status: String(data.status || ''),
    };
    await loadRoute();
  },

  async 'audit-filter'(form) {
    const data = formData(form);
    state.filters.audit = {
      q: String(data.q || '').trim(),
      action: String(data.action || ''),
    };
    state.auditLimit = 100;
    await loadRoute();
  },
};

// ---------------------------------------------------------------------------
// 加载与渲染
// ---------------------------------------------------------------------------

async function loadRoute() {
  if (!state.session) return;
  state.loading = true;
  render();
  try {
    const productsData = await api('/products');
    state.products = productsData.items || [];

    if (state.route === 'overview') {
      state.overview = await api('/overview');
    }
    if (state.route === 'licenses') {
      const qs = queryString(state.filters.licenses);
      const data = await api(`/licenses${qs ? `?${qs}` : ''}`);
      state.licenses = data.items || [];
      state.licensesTotal = data.total || 0;
    }
    if (state.route === 'editions') {
      ensureMatrix();
    }
    if (state.route === 'devices') {
      const qs = queryString(state.filters.devices);
      const data = await api(`/activations${qs ? `?${qs}` : ''}`);
      state.activations = data.items || [];
      state.activationsTotal = data.total || 0;
    }
    if (state.route === 'audit') {
      const qs = queryString({ ...state.filters.audit, limit: state.auditLimit });
      state.audit = await api(`/audit?${qs}`);
    }
    if (state.route === 'settings') {
      state.settings = await api('/settings');
    }
    document.title = `尊重授权 · ${ROUTE_META[state.route]?.title || '控制台'}`;
  } catch (error) {
    if (state.session) toast(error.message, 'error');
  } finally {
    state.loading = false;
    render();
  }
}

// ---------------------------------------------------------------------------
// 全局事件
// ---------------------------------------------------------------------------

function handleMatrixInput(target) {
  if (!state.matrix) return;
  if (target.matches('[data-matrix]')) {
    const edition = state.matrix.editions.find(
      (item) => item.key === target.dataset.edition,
    );
    const key = target.dataset.feature;
    if (!edition || !key) return;
    if (target.dataset.matrix === 'boolean') {
      edition.features[key] = Boolean(target.checked);
    } else {
      edition.features[key] = Math.max(0, num(target.value, 0));
    }
    markMatrixDirty();
    return;
  }
  if (target.matches('[data-limit]')) {
    const edition = state.matrix.editions.find(
      (item) => item.key === target.dataset.edition,
    );
    if (!edition) return;
    edition.limits[target.dataset.limit] = num(target.value, 0);
    markMatrixDirty();
  }
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    const overlay = event.target.closest('[data-close-overlay]');
    if (overlay && event.target === overlay) {
      if (overlay.dataset.closeOverlay === 'drawer') closeDrawer();
      else closeModal();
      return;
    }
    const target = event.target.closest('[data-act]');
    if (!target) return;
    if (target.tagName === 'A' && (target.getAttribute('href') || '').startsWith('#/')) {
      return;
    }
    handleAction(target.dataset.act, target);
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    const type = form.dataset.form;
    const handler = FORMS[type];
    if (!handler) return;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      await handler(form);
    } catch (error) {
      toast(error.message || '操作失败', 'error');
    } finally {
      if (submit && document.body.contains(submit)) submit.disabled = false;
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    handleMatrixInput(target);

    if (target.matches('[data-license-product]')) {
      const form = target.closest('form');
      if (form) rebuildLicenseProduct(form, target.value);
      return;
    }
    if (target.matches('[data-license-edition]')) {
      const form = target.closest('form');
      const productId = form?.querySelector('[name="productId"]')?.value;
      const product = state.products.find((item) => item.id === productId);
      if (form && product) syncEditionDefaults(form, product);
      return;
    }
    if (target.matches('[data-validity-select]')) {
      const form = target.closest('form');
      const custom = form?.querySelector('[data-validity-custom]');
      if (custom) custom.hidden = target.value !== 'custom';
      return;
    }
    if (target.matches('[data-renew-method]')) {
      const form = target.closest('form');
      const days = form?.querySelector('[data-renew-days]');
      const date = form?.querySelector('[data-renew-date]');
      if (days) days.hidden = target.value !== 'days';
      if (date) date.hidden = target.value !== 'date';
      return;
    }
    if (target.matches('[data-feature-kind]')) {
      const form = target.closest('form');
      const unit = form?.querySelector('[data-feature-unit]');
      if (unit) unit.hidden = target.value !== 'quota';
      return;
    }
    if (target.matches('[data-autosubmit]')) {
      target.closest('form')?.requestSubmit();
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target instanceof HTMLElement && event.target.matches('[data-matrix], [data-limit]')) {
      handleMatrixInput(event.target);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (state.modal) closeModal();
      else if (state.detail) closeDrawer();
      return;
    }
    if (event.key !== 'Tab') return;
    const container = document.querySelector('.modal') || document.querySelector('.drawer');
    if (!container) return;
    const focusables = [
      ...container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => element.offsetParent !== null || element === document.activeElement);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = parseRoute();
    if (next === state.route) return;
    if (state.matrix?.dirty) {
      const leave = window.confirm('权限矩阵还有未保存的改动，确定离开吗？');
      if (!leave) {
        history.replaceState(null, '', `#/${state.route}`);
        return;
      }
    }
    state.route = next;
    state.matrix = null;
    state.detail = null;
    state.modal = null;
    state.auditOpen = new Set();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    loadRoute();
  });

  window.addEventListener('beforeunload', (event) => {
    if (!state.matrix?.dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------

async function start() {
  bindEvents();
  try {
    const response = await fetch('/api/admin/session', { credentials: 'same-origin' });
    const data = await response.json();
    if (data.authenticated) {
      state.session = data.profile;
      state.route = parseRoute();
      await loadRoute();
    } else {
      renderLogin();
    }
  } catch {
    renderLogin();
  }
}

start();