// 处理点击、输入和刷新。画面在 views.js，规则在 rules.js。
// 数据 S 有两种：演示版立刻完成，联网版要等网络，所以修改数据的地方都写了 await。
(function () {
  const C = window.CONFIG, S = window.Store, V = window.Views;
  const $ = sel => document.querySelector(sel);
  const main = $('#main');

  const TABS = [['home', '首页', 'home'], ['run', '接单', 'run'], ['new', '下单', 'new'], ['orders', '订单', 'orders'], ['me', '我的', 'me']];
  const ADMIN_TABS = [['overview', '概况', 'overview'], ['a-orders', '订单', 'orders'], ['a-users', '用户', 'me'], ['a-settings', '设置', 'settings']];
  const TITLES = { home: C.appName, run: '接单', new: '下单', orders: '我的订单', me: '我的', notices: '消息', rules: '互助规则', order: '订单详情', login: '登录', register: '填写资料', welcome: '',
    overview: '管理后台', 'a-orders': '全部订单', 'a-users': '用户', 'a-settings': '设置' };

  // 当前身份按窗口分别记录，所以可以开两个窗口扮演两个人；重新打开时沿用上次的
  // me 为空就是没登录
  let me = sessionStorage.getItem('who') || localStorage.getItem('last-who') || '';
  let tab = 'home';
  const OPEN = ['welcome', 'login', 'register']; // 不登录也能看的页面
  const ui = { onlyMine: true, point: '', picked: new Set(), eta: C.etaOptions[0], reporting: null, ordersTab: 'buy', prefill: null, q: '', status: '', orderId: '', spot: C.dropSpots[0] };
  readHash();

  // 网址 # 后面是页面名，订单详情还带编号，例如 #order/o1001
  function readHash() {
    const [t, id] = location.hash.slice(1).split('/');
    tab = t || 'home';
    ui.orderId = id || '';
  }

  // 从取餐点的二维码进来（网址带 ?point=west），直接打开这个点的接单列表
  const fromQr = new URLSearchParams(location.search).get('point');
  if (C.pickupPoints.some(p => p.id === fromQr)) {
    tab = 'run';
    ui.point = fromQr;
    ui.onlyMine = false;
    history.replaceState(null, '', location.pathname + '#run');
  }

  let toastTimer;
  function toast(msg) {
    $('#toast').textContent = msg;
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2600);
  }

  // 执行一个操作：成功就提示并刷新，失败就显示原因
  let busy = false; // 上一个操作还没完成时，不接受新的，免得重复提交
  async function attempt(fn) {
    if (busy) return false;
    busy = true;
    const slow = S.cloud && setTimeout(() => document.body.classList.add('busy'), 250);
    try { await fn(); return true; } catch (e) { toast(e.message); return false; } finally {
      busy = false;
      clearTimeout(slow);
      document.body.classList.remove('busy');
    }
  }

  async function run(fn, ok) {
    if (busy) return;
    if (await attempt(fn) && ok) toast(ok);
    render();
  }

  async function setMe(id) {
    if (S.cloud && S.joined()) await S.as(id);
    me = id;
    sessionStorage.setItem('who', id);
    localStorage.setItem('last-who', id);
    ui.picked.clear();
    ui.prefill = null;
    seen = newestNotice();
  }

  // ---------- 显示 ----------
  const current = s => s.users.find(u => u.id === me && !u.closed);
  const isAdmin = () => me === 'admin';
  const SUB = ['notices', 'rules', 'order', 'login', 'register']; // 左上角显示返回的页面

  function renderTop(s, u) {
    const unread = u ? s.notices.filter(n => n.userId === u.id && !n.read).length : 0;
    $('#title').innerHTML = (SUB.includes(tab) ? `<button type="button" class="back" data-act="back" aria-label="返回">${V.icon('back')}</button>` : '') + TITLES[tab];
    $('#top-right').innerHTML = u ? `<span class="points"><b>${u.points}</b> 积分</span>
      <button type="button" class="bell" data-tab="notices" aria-label="消息，${unread} 条未读">${V.icon('bell')}${unread ? `<span>${unread}</span>` : ''}</button>` : '';
    document.title = (unread ? `(${unread}) ` : '') + C.appName + ' · 校园代取';
    $('#who').innerHTML = (me ? '' : '<option value="">未登录</option>') + s.users.filter(x => !x.closed).map(x => `<option value="${x.id}">${V.esc(x.name)}（${V.esc(x.building)}）</option>`).join('')
      + '<option value="admin">管理员</option>';
    $('#who').value = me;
  }

  function acceptButton(s) {
    const b = $('#accept');
    if (!b) return;
    const u = current(s), n = ui.picked.size, room = S.limitOf(u) - S.carrying(s, me).length;
    const sum = s.orders.filter(o => ui.picked.has(o.id)).reduce((t, o) => t + o.reward, 0);
    b.disabled = !n || n > room || !!S.blockReason(s, me);
    b.textContent = !n ? '先勾选要带的订单' : n > room ? `你现在最多再带 ${Math.max(0, room)} 份` : `接下 ${n} 单，共 ${sum} 积分`;
  }

  // 换取餐点或取餐方式时重画这几栏，已经填的内容留着
  function methodFields(method) {
    const box = $('#method-fields'), old = {};
    box.querySelectorAll('input').forEach(i => { old[i.name] = i.value; });
    box.innerHTML = V.methodFields($('#point').value, current(S.read()), method);
    box.querySelectorAll('input').forEach(i => { if (old[i.name]) i.value = old[i.name]; });
  }

  function waitHint() {
    if (!$('#wait-hint')) return;
    const min = Number($('#order-form').elements.wait.value);
    $('#wait-hint').textContent = `到 ${V.clock(Date.now() + min * 60000)} 还没人接，会自动取消并退回积分，需要你自己去取。`;
  }

  function render() {
    S.expire();
    const s = S.read();
    if (me && !isAdmin() && !current(s)) setMe('').catch(() => {}); // 例如重置后，注册的用户不存在了
    const u = current(s);
    const tabs = isAdmin() ? ADMIN_TABS : u ? TABS : [];
    // 当前身份不能看的页面，换成对应的第一页
    const allowed = !me ? OPEN : tabs.map(t => t[0]).concat(u ? ['notices', 'rules', 'order'] : ['order']);
    if (!allowed.includes(tab) || (tab === 'register' && !S.verifiedPhone())) {
      if (!me && !OPEN.includes(tab)) ui.next = tab; // 登录后接着去原来想看的页面
      tab = allowed[0];
    }
    document.body.dataset.page = tab;
    document.body.classList.toggle('guest', !me);
    renderTop(s, u);
    $('#nav').innerHTML = tabs.map(([id, label, ic]) =>
      `<button type="button" data-tab="${id}" ${id === tab ? 'aria-current="page"' : ''}>${V.icon(ic)}<span>${label}</span></button>`).join('');
    if (tab === 'run') {
      const visible = V.runList(s, u, ui);
      ui.picked = new Set([...ui.picked].filter(id => visible.some(o => o.id === id)));
    }
    main.innerHTML = V[tab](s, u, ui);
    if (S.cloud && (tab === 'order' || tab === 'overview')) {
      s.orders.filter(o => tab === 'order' ? o.id === ui.orderId : o.issue && !o.issue.resolved).forEach(o => S.photo(o.photoId));
    }
    if (tab === 'new' && $('#point')) { methodFields((ui.prefill || {}).method); waitHint(); }
    if (tab === 'run') acceptButton(s);
    tick();
  }

  // 切换页面，并记进浏览器历史，这样手机的返回键可以用
  let pushed = 0;
  function go(t, id) {
    const hash = '#' + t + (id ? '/' + id : '');
    if (location.hash !== hash) { history.pushState(null, '', hash); pushed++; }
    show(t, id);
  }

  function show(t, id) {
    if (t !== 'new') ui.prefill = null;
    tab = t;
    ui.orderId = id || '';
    ui.reporting = null;
    render();
    window.scrollTo(0, 0);
    if (tab === 'notices') markRead();
  }

  async function markRead() {
    if (!S.read().notices.some(n => n.userId === me && !n.read)) return;
    try { await S.readNotices(me); } catch (e) { return; } // 没标记成也不影响看消息
    renderTop(S.read(), current(S.read()));
  }

  // 数据在别处变了：马上更新。正在填表或搜索时，不打断输入
  function refresh() {
    const s = S.read();
    if (document.activeElement === $('#q')) $('#order-rows').innerHTML = V.orderRows(s, ui);
    else if (!main.querySelector('form')) return render();
    if (!me || isAdmin() || current(s)) renderTop(s, current(s));
    else render();
  }

  function newestNotice() {
    const n = S.read().notices.find(x => x.userId === me && !x.read);
    return n ? n.at + n.text : '';
  }
  let seen = newestNotice();
  function announceNew() {
    const now = newestNotice();
    if (now && now !== seen) toast(S.read().notices.find(x => x.userId === me && !x.read).text);
    seen = now;
  }

  function tick() {
    document.querySelectorAll('[data-left]').forEach(el => { el.textContent = V.left(Number(el.dataset.left)); });
    document.querySelectorAll('[data-urgent]').forEach(el => el.classList.toggle('bad', Number(el.dataset.urgent) - Date.now() < 120000));
  }

  // ---------- 照片和导出 ----------
  // 照片压缩后再保存，浏览器的存储空间很小
  function shrink(file, done) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      done(c.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('这张照片打不开，请换一张'); };
    img.src = url;
  }

  // 导出的表格不含手机号和取餐码
  function exportOrders() {
    const s = S.read();
    // 以 = + - @ 开头的文字会被 Excel 当成公式，前面加一个单引号
    const cell = v => '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
    const rows = [['编号', '时间', '取餐点', '送到', '下单', '接单', '报酬', '状态']].concat(V.filterOrders(s, ui).map(o =>
      [o.no, new Date(o.createdAt).toLocaleString('zh-CN'), V.pointName(o), o.building, V.nameOf(s, o.buyerId), o.runnerId ? V.nameOf(s, o.runnerId) : '', o.reward, V.STATUS[o.status]]));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = '订单.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`已导出 ${rows.length - 1} 单`);
  }

  // 演示用：让另一位同学自动接单、取餐、送达
  function simulate(id) {
    const s = S.read();
    const helper = s.users.find(u => u.id !== me && !u.closed && !S.blockReason(s, u.id) && S.carrying(s, u.id).length < S.limitOf(u));
    if (!helper) return toast('没有可以接单的同学，请重置数据');
    const steps = [
      () => S.acceptOrders(helper.id, [id], C.etaOptions[0]),
      () => S.toggleTaken(helper.id, id),
      () => S.deliverOrders(helper.id, [id], 'sample', C.dropSpots[0])
    ];
    (function next() {
      // 中途如果订单被取消或数据被重置，就停下来
      try { steps.shift()(); } catch (e) { return; }
      refresh();
      announceNew();
      if (steps.length) setTimeout(next, 2500);
    })();
  }

  // ---------- 按钮 ----------
  // 登录成功后去哪里
  async function enter(id) {
    await setMe(id);
    const next = ui.next && ui.next !== 'home' && V[ui.next] ? ui.next : 'home';
    ui.next = null;
    history.replaceState(null, '', '#' + next);
    show(next);
  }

  const ACTIONS = {
    'pick-me': id => attempt(() => enter(id)),
    retry: () => location.reload(),
    'leave-cloud': () => { S.leave(); setMe('').catch(() => {}); go('welcome'); },
    demo: () => {
      // 示例订单会过期。隔几天再打开时补几单，免得页面是空的
      S.expire();
      if (!S.read().orders.some(o => o.status === 'waiting')) try { S.addSamples(); } catch (e) { /* 例如已暂停下单，就保持原样 */ }
      const first = C.demoUsers.find(d => S.read().users.some(x => x.id === d.id && !x.closed));
      if (first) enter(first.id); else { S.reset(); enter(C.demoUsers[0].id); }
    },
    back: () => { if (pushed) history.back(); else show('home'); },
    'send-code': () => {
      try {
        const code = S.sendCode($('#login-phone').value.trim());
        $('#code-hint').innerHTML = `演示版不发短信，验证码是 <b class="sms">${code}</b>`;
        $('#login-code').focus();
      } catch (e) { toast(e.message); }
    },
    logout: async () => {
      ui.next = null;
      await attempt(() => setMe(''));
      go('welcome');
    },
    'close-account': () => {
      try { S.closeAccount(me); } catch (e) { return toast(e.message); }
      setMe('');
      ui.next = null;
      go('welcome');
      toast('账号已注销');
    },
    reset: () => { ui.picked.clear(); run(S.reset, '演示数据已重置'); },
    call: () => toast('演示版不会真的拨号'),
    'at-point': id => { ui.point = id; ui.onlyMine = false; go('run'); },
    scope: id => { ui.onlyMine = id === 'mine'; render(); },
    point: id => { ui.point = id; render(); },
    'show-all': () => { ui.onlyMine = false; ui.point = ''; render(); },
    samples: () => run(async () => { await S.addSamples(); ui.onlyMine = false; ui.point = ''; }, '已放入示例订单'),
    accept: () => {
      const n = ui.picked.size;
      run(async () => { await S.acceptOrders(me, [...ui.picked], ui.eta); ui.picked.clear(); window.scrollTo(0, 0); }, `已接 ${n} 单`);
    },
    taken: id => run(() => S.toggleTaken(me, id)),
    sample: ids => run(() => S.deliverOrders(me, ids.split(','), 'sample', ui.spot), '已送达，积分到账'),
    'give-back': id => run(() => S.giveBack(me, id), '已放回接单列表'),
    cancel: id => run(() => S.cancelByBuyer(me, id), '已取消，积分已退回'),
    'cancel-late': id => run(() => S.cancelLate(me, id), '已取消，积分已退回'),
    extend: id => run(() => S.extend(me, id), '已多等 15 分钟'),
    order: id => go('order', id),
    simulate,
    receive: id => run(() => S.receive(me, id), '好的，祝用餐愉快'),
    again: id => {
      const o = S.read().orders.find(x => x.id === id);
      ui.prefill = { pointId: o.pointId, method: o.method, building: o.building, reward: o.reward, note: o.note };
      go('new');
    },
    'open-report': id => { ui.reporting = id; render(); },
    'close-report': () => { ui.reporting = null; render(); },
    report: (id, b) => run(async () => { await S.report(me, id, b.dataset.text); ui.reporting = null; }, '已报告给管理员'),
    'orders-tab': id => { ui.ordersTab = id; render(); },
    status: id => { ui.status = id; render(); },
    export: exportOrders,
    copy: url => {
      if (!navigator.clipboard) return toast('请长按链接手动复制');
      navigator.clipboard.writeText(url).then(() => toast('链接已复制'), () => toast('请长按链接手动复制'));
    },
    'admin-cancel': id => run(() => S.adminCancel(id), '已取消，积分已退回'),
    'resolve-none': id => run(() => S.adminResolve(id, 'none'), '已标记处理'),
    'resolve-platform': id => run(() => S.adminResolve(id, 'platform'), '已补偿下单人'),
    'resolve-runner': id => run(() => S.adminResolve(id, 'runner'), '已退回报酬并扣信用分'),
    grant: id => run(() => S.adminGrant(id), `已送 ${C.grantPoints} 积分`),
    pause: id => run(() => S.adminPause(id), '已更新')
  };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (t) return go(t.dataset.tab);
    const b = e.target.closest('[data-act]');
    if (!b) return;
    // 不可撤销的操作要点两次
    if (b.dataset.confirm && !b.dataset.armed) {
      const text = b.textContent;
      b.dataset.armed = '1';
      b.textContent = b.dataset.confirm;
      setTimeout(() => { delete b.dataset.armed; b.textContent = text; }, 3000);
      return;
    }
    ACTIONS[b.dataset.act](b.dataset.id, b);
  });

  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'who') {
      const id = t.value;
      if (S.cloud) { if (!await attempt(() => setMe(id))) return render(); } else setMe(id);
      show(OPEN.includes(tab) ? 'home' : tab);
      history.replaceState(null, '', '#' + tab);
    } else if (t.id === 'point' || t.id === 'method') methodFields($('#method') && $('#method').value);
    else if (t.id === 'run-point') { t.blur(); ui.point = t.value; render(); }
    else if (t.name === 'wait') waitHint();
    else if ('spot' in t.dataset) ui.spot = t.value;
    else if (t.name === 'eta') ui.eta = Number(t.value);
    else if (t.dataset.pick) {
      if (t.checked) ui.picked.add(t.dataset.pick); else ui.picked.delete(t.dataset.pick);
      acceptButton(S.read());
    } else if (t.dataset.photo && t.files[0]) {
      const ids = t.dataset.photo.split(',');
      shrink(t.files[0], p => run(() => S.deliverOrders(me, ids, p, ui.spot), '已送达，积分到账'));
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id !== 'q') return;
    ui.q = e.target.value;
    $('#order-rows').innerHTML = V.orderRows(S.read(), ui);
  });

  const SUBMIT = {
    'login-form': d => {
      const u = S.login(d['login-phone'].trim(), d['login-code']);
      if (u) { enter(u.id); toast('欢迎回来，' + u.name); } else go('register');
    },
    'join-form': async d => { await S.join(d['join-code']); render(); },
    'order-form': async d => { await S.createOrder(me, Object.assign({ info: d }, d)); ui.ordersTab = 'buy'; go('orders'); toast('下单成功'); },
    'profile-form': async d => { await S.updateProfile(me, { building: d.building, phone: d['my-phone'] }); render(); toast('已保存'); },
    'settings-form': async d => { await S.adminSettings(d); render(); toast('已保存'); },
    'register-form': d => {
      enter(S.register({ name: d.name, building: d.building, invite: d.invite, agree: d.agree }).id);
      toast('注册成功');
    }
  };
  document.addEventListener('submit', e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    attempt(() => SUBMIT[e.target.id](d));
  });

  window.addEventListener('popstate', () => { pushed = Math.max(0, pushed - 1); readHash(); show(tab, ui.orderId); });

  window.addEventListener('storage', e => { if (e.key === S.KEY) { refresh(); announceNew(); } });

  // 每秒更新倒计时，并检查有没有超时的订单
  setInterval(() => {
    if (S.expire()) { refresh(); announceNew(); }
    tick();
  }, 1000);

  if (!S.cloud) render();
  else {
    S.onChange(() => {
      if (!S.joined()) { setMe(''); go('welcome'); return; }
      refresh();
      announceNew();
    });
    S.startPolling();
    start();
  }

  // 联网版打开时先取数据，取到才显示
  async function start() {
    // 扫带口令的二维码进来（网址带 #join=口令），自动填好
    const invite = /^#join=(\w+)$/.exec(location.hash);
    if (invite) { history.replaceState(null, '', location.pathname + location.search); readHash(); }
    main.innerHTML = '<p class="empty">正在连接…</p>';
    try {
      if (invite && !S.joined()) await S.join(invite[1]);
      if (S.joined()) await setMe(me);
      else me = '';
    } catch (e) {
      toast(e.message);
      if (S.joined()) { main.innerHTML = V.offline(); return; }
      me = '';
    }
    render();
  }
})();
