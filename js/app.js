// 页面显示和按钮操作。订单规则不写在这里，都在 store.js。
(function () {
  const C = window.CONFIG, S = window.Store;
  const $ = sel => document.querySelector(sel);
  const main = $('#main');
  const TABS = [['new', '下单'], ['run', '接单'], ['orders', '我的订单'], ['me', '积分']];
  const STATUS = { waiting: '等待接单', accepted: '已接单', delivered: '已送达', cancelled: '已取消' };

  // 当前身份按窗口分别记录，所以可以开两个窗口扮演两个人
  let me = sessionStorage.getItem('who') || C.demoUsers[0].id;
  let tab = 'new';
  let onlyMine = true;          // 接单页：只看送到我这栋楼的
  let picked = new Set();       // 接单页：已勾选的订单
  let reporting = null;         // 正在填写问题的订单

  // ---------- 小工具 ----------
  // 用户填写的文字显示前都要经过 esc，防止被当成网页代码执行
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clock = t => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const left = t => {
    const s = Math.max(0, Math.ceil((t - Date.now()) / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const pointName = o => (C.pickupPoints.find(p => p.id === o.pointId) || { name: '未知取餐点' }).name;
  const nameOf = (s, id) => (s.users.find(u => u.id === id) || { name: '—' }).name;
  const sample = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 220"><rect width="480" height="220" fill="#cfdcd4"/>' +
    '<rect y="165" width="480" height="55" fill="#a9b9af"/><path d="M190 85h100l-10 90h-80z" fill="#d99a4e"/>' +
    '<path d="M215 85a25 25 0 0 1 50 0" fill="none" stroke="#7a4d1c" stroke-width="6"/>' +
    '<text x="16" y="30" font-size="16" fill="#3d4f45" font-family="sans-serif">示例照片</text></svg>');

  let toastTimer;
  function toast(msg) {
    $('#toast').textContent = msg;
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2600);
  }

  // 执行一个操作：成功就提示并刷新，失败就显示原因
  function run(fn, ok) {
    try { fn(); if (ok) toast(ok); } catch (e) { toast(e.message); }
    render();
  }

  // ---------- 公用的显示片段 ----------
  const choices = (name, list, value, unit) => '<div class="choices">' + list.map(v =>
    `<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${v} ${unit}</span></label>`).join('') + '</div>';

  const buildingOptions = value => C.buildings.map(b => `<option ${b === value ? 'selected' : ''}>${esc(b)}</option>`).join('');

  function pickupInfo(o) {
    if (o.method === 'code') return `<div><p class="code-label">取餐码</p><p class="code">${esc(o.info.code)}</p></div>`;
    if (o.method === 'phone') return `<div><p class="code-label">取餐手机号</p><p class="code">${esc(o.info.phone)}</p></div>`;
    return `<div><p class="code-label">${esc(o.info.shop)} · ${esc(o.info.item)} · 手机尾号</p><p class="code">${esc(o.info.tail)}</p>
      <p class="muted">请同时核对店名和尾号，对不上就打电话。</p></div>`;
  }

  function issueView(o) {
    if (o.issue) {
      return o.issue.resolved
        ? `<p class="notice ok">问题已处理：${esc(o.issue.text)}${o.compensated ? '，已补偿 ' + o.reward + ' 积分' : ''}</p>`
        : `<p class="notice bad">${esc(o.issue.by)}报告：${esc(o.issue.text)}。等待管理员处理。</p>`;
    }
    if (reporting !== o.id) return '';
    const list = o.status === 'accepted' ? ['取餐时已破损', '找不到餐', '取餐信息不对', '途中洒了'] : ['没找到餐', '餐洒了或破损', '拿错了'];
    return `<div><p class="muted">遇到了什么问题？</p><div class="actions">${list.map(t =>
      `<button class="btn" data-act="report" data-id="${o.id}" data-text="${t}">${t}</button>`).join('')}</div></div>`;
  }
  const reportButton = o => o.issue || reporting === o.id ? '' : `<button class="btn" data-act="open-report" data-id="${o.id}">报告问题</button>`;

  const head = (o, right) => `<div class="ticket-head"><div><p class="no">#${o.no} · ${clock(o.createdAt)}</p>
    <h3>${esc(pointName(o))} → ${esc(o.building)}</h3></div>${right}</div>`;
  const tag = o => `<span class="tag ${o.status}">${STATUS[o.status]}</span>`;
  const note = o => o.note ? `<p>备注：${esc(o.note)}</p>` : '';

  // ---------- 下单 ----------
  function viewNew(s, u) {
    return `<form id="order-form" class="panel">
      <div class="field"><label for="point">餐在哪里</label>
        <select id="point" name="pointId">${C.pickupPoints.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div id="method-fields"></div>
      <div class="field"><label for="building">送到哪栋楼下</label>
        <select id="building" name="building">${buildingOptions(u.building)}</select></div>
      <fieldset class="field"><legend>给接单同学的报酬</legend>${choices('reward', C.rewardOptions, C.defaultReward, '积分')}</fieldset>
      <fieldset class="field"><legend>最多等多久</legend>${choices('wait', C.waitOptions, C.defaultWait, '分钟')}
        <p class="muted" id="wait-hint" style="margin-top:6px"></p></fieldset>
      <div class="field"><label for="note">备注（选填）</label>
        <input id="note" name="note" type="text" maxlength="60" placeholder="例如：有汤，请拿稳"></div>
      <button class="btn main wide" type="submit">下单</button>
      <p class="muted" style="margin-top:10px">接单同学会看到你的取餐信息和手机号，仅用于取餐和联系。请不要填写登录或支付验证码。</p>
    </form>`;
  }

  // 取餐点不同，要填的内容也不同
  function fillMethod(u) {
    const p = C.pickupPoints.find(x => x.id === $('#point').value);
    const input = (id, label, value, attrs) =>
      `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" value="${esc(value)}" ${attrs}></div>`;
    $('#method-fields').innerHTML =
      p.method === 'code' ? input('code', '取餐码', '', 'type="text" required maxlength="20" autocomplete="off" placeholder="例如：3-0715"')
      : p.method === 'phone' ? input('phone', '点外卖用的手机号', u.phone, 'type="tel" required pattern="[0-9]{11}" maxlength="11" title="11位手机号"')
      : '<div class="two">' + input('shop', '店名', '', 'type="text" required maxlength="20"') + input('item', '餐品', '', 'type="text" required maxlength="20"') + '</div>'
        + input('tail', '手机尾号后4位', u.phone.slice(-4), 'type="tel" required pattern="[0-9]{4}" maxlength="4" title="4位数字"');
  }

  function waitHint() {
    const el = $('#wait-hint');
    if (!el) return;
    const min = Number($('#order-form').elements.wait.value);
    el.textContent = `到 ${clock(Date.now() + min * 60000)} 还没人接，会自动取消并退回积分，需要你自己去取。`;
  }

  // ---------- 接单 ----------
  function viewRun(s, u) {
    const mine = s.orders.filter(o => o.runnerId === u.id && o.status === 'accepted');
    const waiting = s.orders.filter(o => o.status === 'waiting' && o.buyerId !== u.id);
    const list = onlyMine ? waiting.filter(o => o.building === u.building) : waiting;
    picked = new Set([...picked].filter(id => list.some(o => o.id === id)));

    const running = mine.map(o => `<article class="ticket">${head(o, `<span class="reward"><b>${o.reward}</b> 积分</span>`)}
      <div class="ticket-body">${pickupInfo(o)}${note(o)}
        <p class="muted">下单人：${esc(nameOf(s, o.buyerId))}，预计 <time>${clock(o.eta)}</time> 前送到</p>
        ${issueView(o)}
        <div class="actions">
          <label class="btn main">拍照送达<input type="file" accept="image/*" data-photo="${o.id}"></label>
          <button class="btn" data-act="sample" data-id="${o.id}">用示例照片送达</button>
          <button class="btn" data-act="call">打电话</button>
          ${reportButton(o)}
          <button class="btn" data-act="give-back" data-id="${o.id}" data-confirm="确认不送了？">取不了</button>
        </div></div></article>`).join('');

    const open = list.map(o => `<article class="ticket"><label class="pick">
      <input type="checkbox" data-pick="${o.id}" ${picked.has(o.id) ? 'checked' : ''}>
      <div><h3>${esc(pointName(o))} → ${esc(o.building)}</h3>
        <p class="muted">剩余 <time data-left="${o.deadline}">${left(o.deadline)}</time>${o.note ? '，' + esc(o.note) : ''}</p></div>
      <span class="reward"><b>${o.reward}</b> 积分</span></label></article>`).join('');

    return (mine.length ? `<h2>正在送（${mine.length} 份）</h2>${running}` : '') +
      `<h2>可以顺手带的</h2>
      <div class="choices" style="margin-bottom:14px">
        <label><input type="radio" name="scope" value="mine" ${onlyMine ? 'checked' : ''}><span>送到${esc(u.building)}</span></label>
        <label><input type="radio" name="scope" value="all" ${onlyMine ? '' : 'checked'}><span>全部楼栋</span></label></div>` +
      (open ? open + `<div class="panel"><fieldset class="field"><legend>大约多久送到</legend>${choices('eta', C.etaOptions, C.etaOptions[0], '分钟')}</fieldset>
        <button class="btn main wide" data-act="accept" id="accept"></button></div>`
        : `<p class="empty">${onlyMine && waiting.length ? '这栋楼暂时没有订单，可以看看全部楼栋。' : '暂时没有等待接单的订单。'}</p>`);
  }

  function acceptButton(s) {
    const b = $('#accept');
    if (!b) return;
    const sum = s.orders.filter(o => picked.has(o.id)).reduce((n, o) => n + o.reward, 0);
    b.disabled = !picked.size;
    b.textContent = picked.size ? `接下 ${picked.size} 单，共 ${sum} 积分` : '先勾选要带的订单';
  }

  // ---------- 我的订单 ----------
  function viewOrders(s, u) {
    const list = s.orders.filter(o => o.buyerId === u.id);
    if (!list.length) return '<p class="empty">还没有订单。需要带餐时，去“下单”填一下就行。</p>';
    return list.map(o => {
      let body = '';
      if (o.status === 'waiting') {
        body = `<p class="notice">还没人接单。<time data-left="${o.deadline}">${left(o.deadline)}</time> 后自动取消，到时需要自己去取。</p>
          <div class="actions"><button class="btn" data-act="extend" data-id="${o.id}">多等 15 分钟</button>
          <button class="btn" data-act="cancel" data-id="${o.id}" data-confirm="确认取消？">取消订单</button></div>`;
      } else if (o.status === 'accepted') {
        body = `<p><b>${esc(nameOf(s, o.runnerId))}</b> 正在帮你带，预计 <time>${clock(o.eta)}</time> 前送到。</p>${issueView(o)}
          <div class="actions"><button class="btn" data-act="call">打电话</button>${reportButton(o)}</div>`;
      } else if (o.status === 'delivered') {
        body = `<p><time>${clock(o.closedAt)}</time> 由 ${esc(nameOf(s, o.runnerId))} 送到${esc(o.building)}楼下，请尽快取餐。</p>
          <img class="photo" src="${esc(o.photo === 'sample' ? sample : o.photo)}" alt="送达位置照片">${issueView(o)}
          <div class="actions">${reportButton(o)}</div>`;
      } else {
        body = `<p>${esc(o.cancelReason)}。${o.reward} 积分已退回。</p>`;
      }
      return `<article class="ticket">${head(o, tag(o))}<div class="ticket-body">${body}</div></article>`;
    }).join('');
  }

  // ---------- 积分 ----------
  function viewMe(s, u) {
    const rows = s.ledger.filter(l => l.userId === u.id).map(l => `<li><div>${esc(l.reason)}
      <p class="muted">${clock(l.at)}${l.orderNo ? ' · #' + l.orderNo : ''}</p></div>
      <span class="amount ${l.amount > 0 ? 'plus' : ''}">${l.amount > 0 ? '+' : ''}${l.amount}</span></li>`).join('');
    return `<div class="panel big-points"><div><b>${u.points}</b><span class="muted">可用积分</span></div>
        <div><b>${u.frozen}</b><span class="muted">冻结中</span></div></div>
      <p class="muted">下单时先冻结积分，送达后转给接单同学，取消则退回。积分不能购买或提现。</p>
      <h2><label for="my-building">我住在</label></h2>
      <select id="my-building" class="inline-select">${buildingOptions(u.building)}</select>
      <h2>积分记录</h2><ul class="rows">${rows}</ul>`;
  }

  // ---------- 管理后台 ----------
  function viewAdmin(s) {
    const count = st => s.orders.filter(o => o.status === st).length;
    const issues = s.orders.filter(o => o.issue && !o.issue.resolved);
    return `<div class="stats">${Object.keys(STATUS).map(k => `<div><b>${count(k)}</b>${STATUS[k]}</div>`).join('')}
        <div><b>${issues.length}</b>待处理问题</div></div>
      <h2>待处理问题</h2>${issues.map(o => `<article class="ticket">${head(o, tag(o))}<div class="ticket-body">
        <p>${esc(o.issue.by)}报告：<b>${esc(o.issue.text)}</b></p>
        <p class="muted">下单 ${esc(nameOf(s, o.buyerId))}，接单 ${esc(nameOf(s, o.runnerId))}，报酬 ${o.reward} 积分</p>
        <div class="actions">${o.status === 'delivered' && !o.compensated ? `<button class="btn main" data-act="resolve-pay" data-id="${o.id}">补偿下单人 ${o.reward} 积分</button>` : ''}
        ${o.status === 'accepted' ? `<button class="btn main" data-act="admin-cancel" data-id="${o.id}">取消并退回积分</button>` : ''}
        <button class="btn" data-act="resolve" data-id="${o.id}">标记已处理</button></div></div></article>`).join('') || '<p class="empty">没有待处理的问题。</p>'}
      <h2>全部订单</h2><div class="table-wrap"><table><thead><tr><th>编号</th><th>路线</th><th>下单</th><th>接单</th><th>报酬</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${s.orders.map(o => `<tr><td>#${o.no}</td><td>${esc(pointName(o))} → ${esc(o.building)}</td><td>${esc(nameOf(s, o.buyerId))}</td>
        <td>${o.runnerId ? esc(nameOf(s, o.runnerId)) : '—'}</td><td>${o.reward}</td><td>${tag(o)}</td>
        <td>${o.status === 'waiting' || o.status === 'accepted' ? `<button class="btn" data-act="admin-cancel" data-id="${o.id}" data-confirm="确认取消？">取消</button>` : '—'}</td></tr>`).join('')}</tbody></table></div>
      <h2>用户</h2><div class="table-wrap"><table><thead><tr><th>昵称</th><th>楼栋</th><th>可用</th><th>冻结</th><th>操作</th></tr></thead>
      <tbody>${s.users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.building)}</td><td>${u.points}</td><td>${u.frozen}</td>
        <td><button class="btn" data-act="grant" data-id="${u.id}">送 5 积分</button></td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- 显示整个页面 ----------
  function renderTop(s) {
    const u = s.users.find(x => x.id === me);
    $('#title').textContent = u ? C.appName : '管理后台';
    $('#balance').innerHTML = u ? `<b>${u.points}</b> 积分` : '';
  }

  function render() {
    S.expire();
    const s = S.read();
    const u = s.users.find(x => x.id === me);
    document.body.classList.toggle('admin', !u);
    renderTop(s);
    $('#nav').hidden = !u;
    $('#nav').innerHTML = TABS.map(([id, label]) => `<button type="button" data-tab="${id}" ${id === tab ? 'aria-current="page"' : ''}>${label}</button>`).join('');
    if (!u) { main.innerHTML = viewAdmin(s); return; }
    main.innerHTML = { new: viewNew, run: viewRun, orders: viewOrders, me: viewMe }[tab](s, u);
    if (tab === 'new') { fillMethod(u); waitHint(); }
    if (tab === 'run') acceptButton(s);
  }

  function go(t) { tab = t; reporting = null; render(); window.scrollTo(0, 0); }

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

  // ---------- 按钮 ----------
  const ACTIONS = {
    reset: () => { picked.clear(); run(S.reset, '演示数据已重置'); },
    call: () => toast('演示版不会真的拨号'),
    accept: () => {
      const eta = document.querySelector('input[name=eta]:checked').value, n = picked.size;
      run(() => { S.acceptOrders(me, [...picked], eta); picked.clear(); window.scrollTo(0, 0); }, `已接 ${n} 单`);
    },
    sample: id => run(() => S.deliverOrder(me, id, 'sample'), '已送达，积分到账'),
    'give-back': id => run(() => S.giveBack(me, id), '已放回接单列表'),
    cancel: id => run(() => S.cancelByBuyer(me, id), '已取消，积分已退回'),
    extend: id => run(() => S.extend(me, id), '已多等 15 分钟'),
    'open-report': id => { reporting = id; render(); },
    report: (id, b) => run(() => { S.report(me, id, b.dataset.text); reporting = null; }, '已报告给管理员'),
    'admin-cancel': id => run(() => S.adminCancel(id), '已取消，积分已退回'),
    resolve: id => run(() => S.adminResolve(id, false), '已标记处理'),
    'resolve-pay': id => run(() => S.adminResolve(id, true), '已补偿'),
    grant: id => run(() => S.adminGrant(id), '已送 5 积分')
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

  document.addEventListener('change', e => {
    const t = e.target, s = S.read();
    if (t.id === 'who') { me = t.value; sessionStorage.setItem('who', me); picked.clear(); go(tab); }
    else if (t.id === 'point') fillMethod(s.users.find(u => u.id === me));
    else if (t.name === 'wait') waitHint();
    else if (t.name === 'scope') { onlyMine = t.value === 'mine'; render(); }
    else if (t.id === 'my-building') run(() => S.setBuilding(me, t.value), '楼栋已更新');
    else if (t.dataset.pick) { t.checked ? picked.add(t.dataset.pick) : picked.delete(t.dataset.pick); acceptButton(s); }
    else if (t.dataset.photo && t.files[0]) shrink(t.files[0], p => run(() => S.deliverOrder(me, t.dataset.photo, p), '已送达，积分到账'));
  });

  document.addEventListener('submit', e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    try {
      S.createOrder(me, Object.assign({ info: d }, d));
      toast('下单成功');
      go('orders');
    } catch (err) { toast(err.message); }
  });

  // 另一个窗口改了数据：马上更新。正在填下单表时只更新积分，不清空表单
  function refresh() {
    if (tab === 'new' && me !== 'admin') renderTop(S.read());
    else render();
  }
  window.addEventListener('storage', e => { if (e.key === S.KEY) refresh(); });

  // 每秒更新倒计时，并检查有没有超时的订单
  setInterval(() => {
    if (S.expire()) refresh();
    document.querySelectorAll('[data-left]').forEach(el => { el.textContent = left(Number(el.dataset.left)); });
  }, 1000);

  $('#who').innerHTML = C.demoUsers.map(u => `<option value="${u.id}">${esc(u.name)}（${esc(u.building)}）</option>`).join('') + '<option value="admin">管理员</option>';
  $('#who').value = me;
  render();
})();
