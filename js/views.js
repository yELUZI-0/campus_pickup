// 每个页面长什么样。这里只负责把数据变成画面，不修改数据。
// s = 全部数据，u = 当前用户，ui = 界面状态（选了哪个标签、勾了哪些订单等）
window.Views = (function () {
  const C = window.CONFIG, S = window.Store, X = window.SCHOOL;
  const STATUS = { waiting: '等待接单', accepted: '已接单', delivered: '已送达', cancelled: '已取消' };

  // ---------- 小工具 ----------
  // 用户填写的文字显示前都要经过 esc，防止被当成网页代码执行
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clock = t => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const when = t => {
    const d = new Date(t);
    return (d.toDateString() === new Date().toDateString() ? '' : (d.getMonth() + 1) + '月' + d.getDate() + '日 ') + clock(t);
  };
  const left = t => {
    const n = Math.max(0, Math.ceil((t - Date.now()) / 1000));
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  const pointName = o => (C.pickupPoints.find(p => p.id === o.pointId) || { name: '未知取餐点' }).name;
  const nameOf = (s, id) => (s.users.find(u => u.id === id) || { name: '—' }).name;
  const openIssue = o => o.issue && !o.issue.resolved;

  const ICONS = {
    home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
    run: 'M6 8h12l1 12H5zM9 8V7a3 3 0 0 1 6 0v1',
    new: 'M12 5v14M5 12h14',
    orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    back: 'M15 5l-7 7 7 7',
    bell: 'M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 22h4',
    overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'
  };
  const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

  const sample = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 220"><rect width="480" height="220" fill="#cfdcd4"/>' +
    '<rect y="165" width="480" height="55" fill="#a9b9af"/><path d="M190 85h100l-10 90h-80z" fill="#d99a4e"/>' +
    '<path d="M215 85a25 25 0 0 1 50 0" fill="none" stroke="#7a4d1c" stroke-width="6"/>' +
    '<text x="240" y="40" text-anchor="middle" font-size="16" fill="#3d4f45" font-family="sans-serif">示例照片</text></svg>');

  // ---------- 公用的显示片段 ----------
  const btn = (act, id, text, o) => `<button type="button" class="btn ${(o && o.cls) || ''}" data-act="${act}" data-id="${esc(id)}"
    ${o && o.confirm ? `data-confirm="${o.confirm}"` : ''}>${text}</button>`;
  const choices = (name, list, value, unit) => '<div class="choices">' + list.map(v =>
    `<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${v} ${unit}</span></label>`).join('') + '</div>';
  const segment = (act, list, value) => `<div class="segment">${list.map(([id, text]) =>
    `<button type="button" data-act="${act}" data-id="${id}" aria-pressed="${id === value}">${esc(text)}</button>`).join('')}</div>`;
  const buildingOptions = value => C.buildings.map(b => `<option ${b === value ? 'selected' : ''}>${esc(b)}</option>`).join('');
  const field = (id, label, value, attrs) =>
    `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" value="${esc(value)}" ${attrs}></div>`;
  const tag = o => `<span class="tag ${o.status}">${STATUS[o.status]}</span>`;
  const rewardTag = o => `<span class="reward"><b>${o.reward}</b> 积分</span>`;
  const head = (o, right) => `<div class="ticket-head"><div><p class="no">#${o.no}，${when(o.createdAt)}</p>
    <h3>${esc(pointName(o))} → ${esc(o.building)}</h3></div>${right}</div>`;
  const empty = (text, action) => `<div class="empty"><p>${text}</p>${action || ''}</div>`;

  function steps(o) {
    const now = o.status === 'delivered' ? 4 : o.status === 'accepted' ? (o.takenAt ? 3 : 2) : 1;
    return `<ol class="steps">${['已下单', '已接单', '已取餐', '已送达'].map((t, i) =>
      `<li class="${i < now ? 'done' : ''}" ${i === now - 1 ? 'aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`;
  }

  function pickupInfo(o) {
    const box = (label, value, more) => `<div class="locker"><p>${label}</p><p class="code">${esc(value)}</p>${more || ''}</div>`;
    if (o.method === 'code') return box('取餐码', o.info.code);
    if (o.method === 'phone') return box('取餐手机号', o.info.phone);
    return box(`${esc(o.info.shop)}，${esc(o.info.item)}，手机尾号`, o.info.tail, '<p>店名和尾号都要对上，对不上就打电话。</p>');
  }

  function photo(s, o) {
    const src = o.photoId === 'sample' ? sample : s.photos[o.photoId];
    return src ? `<img class="photo" src="${esc(src)}" alt="送达位置照片">` : '<p class="muted">照片已过期清理。</p>';
  }

  function issueView(o, ui) {
    if (ui.reporting === o.id) {
      const list = o.status === 'accepted' ? ['取餐时已破损', '找不到餐', '取餐信息不对', '途中洒了'] : ['没找到餐', '餐洒了或破损', '拿错了'];
      return `<div class="ask"><p>遇到了什么问题？</p><div class="actions">${list.map(t =>
        `<button type="button" class="btn" data-act="report" data-id="${o.id}" data-text="${t}">${t}</button>`).join('')}
        ${btn('close-report', o.id, '返回', { cls: 'quiet' })}</div></div>`;
    }
    if (!o.issue) return '';
    return o.issue.resolved
      ? `<p class="notice ok">问题已处理：${esc(o.issue.result)}</p>`
      : `<p class="notice bad">${esc(o.issue.by)}报告：${esc(o.issue.text)}。等待管理员处理。</p>`;
  }
  const canReport = (o, ui) => ui.reporting !== o.id && (!o.issue || (o.issue.resolved && o.issue.how === 'none'));
  const reportButton = (o, ui) => canReport(o, ui) ? btn('open-report', o.id, '有问题', { cls: 'quiet' }) : '';

  // 用一句话说清订单现在怎样了
  function headline(s, o, forBuyer) {
    const r = esc(nameOf(s, o.runnerId));
    if (o.status === 'waiting') return { text: '正在等人接单', sub: `<time data-left="${o.deadline}">${left(o.deadline)}</time> 后自动取消，到时需要自己去取` };
    if (o.status === 'accepted') return {
      text: o.takenAt ? `${r} 拿到餐了，正在送来` : `${r} 接单了，正去取餐`,
      sub: `预计 <time>${clock(o.eta)}</time> 前送到${Date.now() > o.eta ? '，已超过预计时间' + (forBuyer ? '，可以打电话问问' : '') : ''}`
    };
    if (o.status === 'delivered') return o.received
      ? { text: '已完成', sub: `${r} 帮你带的，${when(o.closedAt)} 送达` }
      : { text: forBuyer ? '餐到了，请尽快取' : '已送达，等下单人取餐', sub: `在${esc(o.building)}${esc(o.spot || '楼下')}，${when(o.closedAt)} 送达` };
    return { text: '已取消', sub: `${esc(o.cancelReason)}，${o.reward} 积分已退回` };
  }

  // 列表里的订单：只放状态和最常用的按钮，其余在详情页
  function buyerCard(s, o) {
    const h = headline(s, o, true);
    const main = o.status === 'waiting' ? btn('extend', o.id, '多等 15 分钟')
      : o.status === 'accepted' ? btn('call', o.id, '打电话')
      : o.status === 'delivered' && !o.received && !openIssue(o) ? btn('receive', o.id, '取到了，谢谢', { cls: 'main' })
      : isActive(o) ? '' : btn('again', o.id, '再来一单');
    const more = o.status === 'delivered' && !o.received ? '看照片和详情' : '查看详情';
    return `<article class="ticket">${head(o, tag(o))}<div class="ticket-body">
      ${isActive(o) ? steps(o) : ''}
      <div ${o.status === 'waiting' ? `class="state" data-urgent="${o.deadline}"` : 'class="state"'}><b>${h.text}</b><p>${h.sub}</p></div>
      ${openIssue(o) ? `<p class="notice bad">问题等待管理员处理：${esc(o.issue.text)}</p>` : ''}
      <div class="actions">${main}${btn('order', o.id, more, { cls: 'quiet' })}</div></div></article>`;
  }

  // 接单人的名字，加上带过多少单，方便下单人放心
  function runnerText(s, o) {
    const r = s.users.find(x => x.id === o.runnerId);
    return esc(r.name) + (r.closed ? '' : `，带过 ${r.runs} 单，信用分 ${r.credit}`);
  }

  // 订单详情：状态、照片、每一步的时间
  function order(s, u, ui) {
    const o = s.orders.find(x => x.id === ui.orderId);
    const admin = !u, buyer = u && o && o.buyerId === u.id, runner = u && o && o.runnerId === u.id;
    if (!o || !(admin || buyer || runner)) return empty('找不到这个订单，或者你没有权限查看。');
    const h = headline(s, o, buyer);
    const veryLate = o.status === 'accepted' && Date.now() > o.eta + C.lateCancel * 60000;
    const open = o.status === 'waiting' || o.status === 'accepted';
    const actions = !buyer ? (admin && open ? btn('admin-cancel', o.id, '取消并退回积分', { confirm: '确认取消？' }) : '')
      : o.status === 'waiting' ? btn('extend', o.id, '多等 15 分钟') + btn('cancel', o.id, '取消订单', { cls: 'quiet', confirm: '确认取消？' })
      : o.status === 'accepted' ? btn('call', o.id, '打电话') + (veryLate ? btn('cancel-late', o.id, '太久了，取消订单', { confirm: '确认取消？' }) : '') + reportButton(o, ui)
      : o.status === 'delivered' && !o.received ? (openIssue(o) ? '' : btn('receive', o.id, '取到了，谢谢', { cls: 'main' })) + reportButton(o, ui)
      : btn('again', o.id, '再来一单');
    const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const own = buyer && o.info ? [o.info.code, o.info.phone, o.info.shop && `${o.info.shop}，${o.info.item}，尾号 ${o.info.tail}`].filter(Boolean)[0] : '';
    return `<div class="split detail"><section>
        <div class="status ${o.status}${o.received ? ' received' : ''}" ${o.status === 'waiting' ? `data-urgent="${o.deadline}"` : ''}><h2>${h.text}</h2><p>${h.sub}</p></div>
        <div class="panel">${o.status === 'cancelled' ? '' : steps(o)}${o.status === 'delivered' ? photo(s, o) : ''}${issueView(o, ui)}
          ${actions ? `<div class="actions">${actions}</div>` : ''}</div>
        ${buyer && o.status === 'waiting' ? `<div class="panel demo"><p>一个人演示时，可以让系统扮演接单同学，几秒走完全程。</p>${btn('simulate', o.id, '模拟接单并送达')}</div>` : ''}
      </section><section>
        <h2>订单经过</h2><ol class="timeline panel">${o.events.slice().reverse().map(e => `<li><time>${when(e.at)}</time><span>${esc(e.text)}</span></li>`).join('')}</ol>
        <h2>订单信息</h2><dl class="panel">${row('编号', '#' + o.no)}${row('取餐点', esc(pointName(o)))}${row('取餐信息', esc(own || ''))}${row('送到', esc(o.building))}
          ${row('备注', esc(o.note))}${row('报酬', o.reward + ' 积分')}${buyer ? '' : row('下单人', esc(nameOf(s, o.buyerId)))}${o.runnerId ? row('接单人', runnerText(s, o)) : ''}</dl>
      </section></div>`;
  }

  const waitingFor = (s, u) => s.orders.filter(o => o.status === 'waiting' && o.buyerId !== u.id);
  const isActive = o => o.status === 'waiting' || o.status === 'accepted' || (o.status === 'delivered' && !o.received && Date.now() - o.closedAt < 86400000);

  const tripTime = t => t.leaveAt - Date.now() < 60000 ? '现在' : '约 ' + clock(t.leaveAt);
  const tripPoint = t => esc(pointName(t));

  // 下单时提示：有没有人正要去这个取餐点、回这栋楼
  function tripHint(s, u, pointId, building) {
    const t = S.activeTrips(s).find(x => x.userId !== u.id && x.pointId === pointId && x.building === building);
    return t ? `${esc(nameOf(s, t.userId))} ${tripTime(t)}去${tripPoint(t)}，回${esc(building)}。下单后会马上通知 TA。` : '';
  }

  // ---------- 首页 ----------
  function home(s, u, ui) {
    const active = s.orders.filter(o => o.buyerId === u.id && isActive(o));
    const running = S.carrying(s, u.id);
    const waiting = waitingFor(s, u);
    const trips = S.activeTrips(s).filter(t => t.userId !== u.id);
    const here = waiting.filter(o => o.building === u.building).length;
    return `${s.settings.open ? '' : '<p class="notice bad">平台暂停下单，已有的订单照常进行。</p>'}
      <div class="tiles">
        <button type="button" class="tile order" data-tab="new">${icon('new')}<b>帮我带一份</b><span>等同学送到楼下</span></button>
        <button type="button" class="tile carry" data-tab="run">${icon('run')}<b>我顺路带几份</b><span>${here ? `${esc(u.building)}有 ${here} 份在等` : `全校有 ${waiting.length} 份在等`}</span></button>
      </div>
      ${running.length ? `<button type="button" class="strip" data-tab="run"><b>你正在送 ${running.length} 份</b><span>去查看取餐信息</span></button>` : ''}
      ${active.length ? `<h2>进行中的订单</h2><div class="cards">${active.map(o => buyerCard(s, o)).join('')}</div>` : ''}
      ${trips.length ? `<h2>正要去取餐的同学</h2><ul class="rows">${trips.map(t => `<li><div><b>${esc(nameOf(s, t.userId))}</b> ${tripTime(t)}出发
        <p class="muted">${tripPoint(t)} → ${esc(t.building)}</p></div><button type="button" class="btn" data-act="ask-trip" data-id="${t.userId}">请 TA 带</button></li>`).join('')}</ul>` : ''}
      <h2>各取餐点在等的单</h2>
      <ul class="rows">${C.pickupPoints.map(p => {
        const n = waiting.filter(o => o.pointId === p.id).length;
        return `<li><button type="button" class="row-btn" data-act="at-point" data-id="${p.id}"><span>${esc(p.name)}</span><span class="${n ? 'count' : 'muted'}">${n ? n + ' 份' : '暂无'}</span></button></li>`;
      }).join('')}</ul>
      ${s.settings.announcement ? `<p class="announce"><b>公告</b>${esc(s.settings.announcement)}</p>` : ''}`;
  }

  // ---------- 下单 ----------
  function newOrder(s, u, ui) {
    const p = ui.prefill || {};
    const point = p.pointId || u.lastPoint || C.pickupPoints[0].id;
    if (!s.settings.open) return empty('平台暂停下单，请稍后再来。');
    return `<form id="order-form" class="panel narrow">
      <div class="field"><label for="point">餐在哪里</label>
        <select id="point" name="pointId">${C.pickupPoints.map(x => `<option value="${x.id}" ${x.id === point ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div id="method-fields"></div>
      <div class="field"><label for="building">送到哪栋楼下</label>
        <select id="building" name="building">${buildingOptions(p.building || u.building)}</select>
        <p class="trip-hint" id="trip-hint" aria-live="polite"></p></div>
      <fieldset class="field"><legend>给接单同学的报酬</legend>${choices('reward', C.rewardOptions, p.reward || C.defaultReward, '积分')}</fieldset>
      <fieldset class="field"><legend>最多等多久</legend>${choices('wait', C.waitOptions, C.defaultWait, '分钟')}
        <p class="muted hint" id="wait-hint"></p></fieldset>
      ${field('note', '备注（选填）', p.note || '', 'type="text" maxlength="60" placeholder="例如：有汤，请拿稳"')}
      <button class="btn main wide" type="submit">下单</button>
      <p class="muted hint">接单同学会看到你的取餐信息和手机号，仅用于取餐和联系。请不要填写登录或支付验证码。</p>
    </form>`;
  }

  // 取餐点不同，要填的内容也不同
  function methodFields(pointId, u) {
    const p = C.pickupPoints.find(x => x.id === pointId);
    if (p.method === 'code') return field('code', '取餐码', '', 'type="text" required maxlength="20" autocomplete="off" placeholder="例如：3-0715"');
    if (p.method === 'phone') return field('phone', '点外卖用的手机号', u.phone, 'type="tel" required pattern="[0-9]{11}" maxlength="11" title="11位手机号"');
    return '<div class="two">' + field('shop', '店名', '', 'type="text" required maxlength="20"') + field('item', '餐品', '', 'type="text" required maxlength="20"') + '</div>'
      + field('tail', '手机尾号后4位', u.phone.slice(-4), 'type="tel" required pattern="[0-9]{4}" maxlength="4" title="4位数字"');
  }

  // ---------- 接单 ----------
  // 接单列表里当前能看到的订单
  function runList(s, u, ui) {
    return waitingFor(s, u).filter(o => (!ui.onlyMine || o.building === u.building) && (!ui.point || o.pointId === ui.point));
  }

  function runnerCard(s, o, ui) {
    return `<article class="ticket ${o.takenAt ? 'taken' : ''}">${head(o, rewardTag(o))}<div class="ticket-body">
      ${pickupInfo(o)}${o.note ? `<p>备注：${esc(o.note)}</p>` : ''}
      <p class="muted">下单人：${esc(nameOf(s, o.buyerId))}，预计 <time>${clock(o.eta)}</time> 前送到${Date.now() > o.eta ? '，<b class="late">已超时</b>' : ''}</p>
      ${issueView(o, ui)}
      <div class="actions">${btn('taken', o.id, o.takenAt ? '✓ 已取到' : '取到了', { cls: o.takenAt ? 'on' : '' })}${btn('call', o.id, '打电话')}
        ${reportButton(o, ui)}${o.takenAt ? '' : btn('give-back', o.id, '取不了', { cls: 'quiet', confirm: '扣2信用分，确认？' })}</div></div></article>`;
  }

  // 按楼栋分组，一栋楼拍一张照就能全部送达
  function running(s, u, ui) {
    const mine = S.carrying(s, u.id);
    if (!mine.length) return '';
    return [...new Set(mine.map(o => o.building))].map(b => {
      const list = mine.filter(o => o.building === b);
      const taken = list.filter(o => o.takenAt);
      const send = taken.length ? taken : list; // 标记过“取到了”就只送这些，没标记就全部送
      const ids = send.map(o => o.id).join(',');
      return `<section><h2>送到${esc(b)}，${list.length} 份</h2><div class="cards">${list.map(o => runnerCard(s, o, ui)).join('')}</div>
        <div class="panel send"><p>${taken.length && taken.length < list.length ? `先送已取到的 ${send.length} 份` : `${send.length} 份放到楼下后，拍一张照`}</p>
          <div class="field"><label for="spot-${ids}">放在哪里</label><select id="spot-${ids}" data-spot>${C.dropSpots.map(x => `<option ${x === ui.spot ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
          <div class="actions"><label class="btn main">拍照送达 ${send.length} 份<input type="file" accept="image/*" data-photo="${ids}"></label>
          ${btn('sample', ids, '用示例照片')}</div></div></section>`;
    }).join('');
  }

  // 顺路预告：告诉大家我要去哪里取餐
  function tripPanel(s, u, ui) {
    const mine = S.activeTrips(s).find(t => t.userId === u.id);
    if (mine) return `<div class="panel trip"><p><b>你说了${tripTime(mine)}去${tripPoint(mine)}，回${esc(mine.building)}</b></p>
      <p class="muted">有顺路的新单会通知你。</p><div class="actions">${btn('trip-cancel', '', '不去了')}</div></div>`;
    if (!ui.tripOpen) return `<button type="button" class="strip" data-act="trip-open"><b>我正要去取餐</b><span>说一声，有顺路的单会通知你</span></button>`;
    const label = m => m ? m + ' 分钟后' : '现在';
    return `<div class="panel trip"><h3>去哪里取餐</h3>${segment('trip-point', C.pickupPoints.map(p => [p.id, p.name]), ui.trip.pointId)}
      <h3>什么时候去</h3>${segment('trip-delay', C.tripOptions.map(m => [String(m), label(m)]), ui.trip.delay)}
      <p class="muted">取完回${esc(u.building)}。楼栋可以在“我的”里改。</p>
      <div class="actions">${btn('trip-post', '', '告诉大家', { cls: 'main' })}${btn('trip-close', '', '返回', { cls: 'quiet' })}</div></div>`;
  }

  function run(s, u, ui) {
    const list = runList(s, u, ui);
    const all = waitingFor(s, u);
    const blocked = S.blockReason(s, u.id);
    const cards = list.map(o => `<article class="ticket"><label class="pick">
      <input type="checkbox" data-pick="${o.id}" ${ui.picked.has(o.id) ? 'checked' : ''}>
      <div><h3>${esc(pointName(o))} → ${esc(o.building)}</h3>
        <p class="muted">剩余 <time data-left="${o.deadline}">${left(o.deadline)}</time>${o.note ? '，' + esc(o.note) : ''}</p></div>
      ${rewardTag(o)}</label></article>`).join('');
    const none = all.length ? empty('这里暂时没有订单。', btn('show-all', '', '看看全部'))
      : empty('暂时没有等待接单的订单。', btn('samples', '', '放几单示例进来'));
    return `${running(s, u, ui)}${tripPanel(s, u, ui)}
      <h2>可以顺路带的</h2>
      <div class="filters">${segment('scope', [['mine', '送到' + u.building], ['all', '全部楼栋']], ui.onlyMine ? 'mine' : 'all')}
        ${segment('point', [['', '全部']].concat(C.pickupPoints.map(p => [p.id, p.name])), ui.point)}</div>
      ${blocked ? `<p class="notice bad">${blocked}。</p>` : ''}
      ${cards ? `<div class="cards">${cards}</div><div class="panel"><fieldset class="field"><legend>大约多久送到</legend>${choices('eta', C.etaOptions, ui.eta, '分钟')}</fieldset>
        <button type="button" class="btn main wide" data-act="accept" id="accept"></button>
        <p class="muted hint">你一趟最多带 ${S.limitOf(u)} 份${u.runs < C.newcomerRuns ? `，送满 ${C.newcomerRuns} 单后提高到 ${C.carryLimit} 份` : ''}。</p></div>` : none}`;
  }

  // ---------- 我的订单 ----------
  function orders(s, u, ui) {
    const bought = s.orders.filter(o => o.buyerId === u.id);
    const carried = s.orders.filter(o => o.runnerId === u.id && o.status !== 'accepted');
    const cards = list => `<div class="cards">${list.map(o => buyerCard(s, o)).join('')}</div>`;
    const active = bought.filter(isActive), ended = bought.filter(o => !isActive(o));
    const list = ui.ordersTab === 'buy'
      ? (active.length ? cards(active) : '') + (ended.length ? `<h2>已结束</h2>${cards(ended)}` : '') || empty('还没有下过单。', '<button type="button" class="btn main" data-tab="new">去下单</button>')
      : carried.map(o => `<article class="ticket">${head(o, rewardTag(o))}<div class="ticket-body">
          <p>${o.status === 'cancelled' ? esc(o.cancelReason) : `${when(o.closedAt)} 送达，${o.received ? esc(nameOf(s, o.buyerId)) + ' 已取到餐' : '等待 ' + esc(nameOf(s, o.buyerId)) + ' 取餐'}`}。</p>
          ${issueView(o, ui)}<div class="actions">${btn('order', o.id, '查看详情', { cls: 'quiet' })}</div></div></article>`).join('') || empty('还没有帮人带过。', '<button type="button" class="btn main" data-tab="run">去接单</button>');
    return segment('orders-tab', [['buy', '我下的单'], ['carry', '我带过的']], ui.ordersTab) + (ui.ordersTab === 'buy' ? list : `<div class="cards">${list}</div>`);
  }

  // ---------- 我的 ----------
  function me(s, u) {
    const rows = s.ledger.filter(l => l.userId === u.id).slice(0, 20).map(l => `<li><div>${esc(l.reason)}
      <p class="muted">${when(l.at)}${l.orderNo ? '，#' + l.orderNo : ''}</p></div>
      <span class="amount ${l.amount > 0 ? 'plus' : ''}">${l.amount > 0 ? '+' : ''}${l.amount}</span></li>`).join('');
    return `<div class="panel figures"><div><b>${u.points}</b><span>可用积分</span></div><div><b>${u.frozen}</b><span>冻结中</span></div>
        <div><b>${u.credit}</b><span>信用分</span></div><div><b>${u.runs}</b><span>带过的单</span></div></div>
      <div class="split"><section><h2>我的资料</h2><form id="profile-form" class="panel">
        <div class="field"><label for="my-building">我住在</label><select id="my-building" name="building">${buildingOptions(u.building)}</select></div>
        ${field('my-phone', '手机号', u.phone, 'type="tel" required pattern="[0-9]{11}" maxlength="11" title="11位手机号"')}
        <button class="btn" type="submit">保存</button></form>
        <ul class="rows"><li><button type="button" class="row-btn" data-tab="rules"><span>互助规则</span><span class="muted">责任、信用分、隐私</span></button></li></ul>
        <p class="muted hint">想下次打开更快：在浏览器菜单里选“添加到主屏幕”。</p></section>
      <section><h2>积分记录</h2><ul class="rows">${rows}</ul></section></div>
      <div class="actions account">${btn('logout', '', '退出登录')}${btn('close-account', '', '注销账号', { cls: 'quiet', confirm: '删除昵称和手机号，确认？' })}</div>`;
  }

  function notices(s, u) {
    const list = s.notices.filter(n => n.userId === u.id);
    return list.length ? `<ul class="rows narrow">${list.map(n => `<li>${n.orderNo ? `<button type="button" class="row-btn" data-act="order" data-id="o${n.orderNo}">` : '<div class="row-btn">'}<span class="${n.read ? '' : 'unread'}">${esc(n.text)}
      <span class="muted line">${when(n.at)}${n.orderNo ? '，#' + n.orderNo : ''}</span></span>${n.orderNo ? '</button>' : '</div>'}</li>`).join('')}</ul>` : empty('还没有消息。');
  }

  const rules = () => `<div class="cards">${C.rules.map(r => `<section class="panel rule"><h2>${esc(r.title)}</h2><ul>${r.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}</div>`;

  // ---------- 欢迎、登录、注册 ----------
  const welcome = () => `<section class="hero">
      <p class="school">${esc(X.name)}</p>
      <h1>${C.appName}</h1>
      <p class="slogan">${C.slogan}</p>
      <ol class="how"><li><b>下单</b>填好取餐信息和楼栋</li><li><b>有人顺路带</b>去取餐的同学一次带几份</li><li><b>楼下取餐</b>看照片就知道放在哪</li></ol>
      <button type="button" class="btn accent wide" data-tab="login">手机号登录或注册</button>
      <button type="button" class="btn ghost wide" data-act="demo">先用演示账号看看</button>
      ${X.motto ? `<p class="motto">${esc(X.motto)}</p>` : ''}</section>`;

  const login = (s, u, ui) => `<form id="login-form" class="panel narrow">
      ${field('login-phone', '手机号', ui.phone || '', 'type="tel" required pattern="[0-9]{11}" maxlength="11" title="11位数字" autocomplete="off" placeholder="演示请随便编，例如 10000000009"')}
      <div class="field"><label for="login-code">验证码</label><div class="with-btn">
        <input id="login-code" name="login-code" type="text" inputmode="numeric" required maxlength="4" autocomplete="one-time-code">
        ${btn('send-code', '', '获取验证码')}</div><p class="muted hint" id="code-hint" aria-live="polite">没注册过的手机号，验证后会自动进入注册。</p></div>
      <button class="btn main wide" type="submit">下一步</button></form>`;

  const register = () => `<form id="register-form" class="panel narrow">
      <p class="notice ok">手机号 ${esc(S.verifiedPhone())} 已验证</p>
      ${field('name', '昵称', '', 'type="text" required maxlength="12" autocomplete="off" placeholder="接单同学会看到"')}
      <div class="field"><label for="reg-building">住在哪栋楼</label><select id="reg-building" name="building">${buildingOptions('')}</select></div>
      ${field('invite', '邀请码', '', `type="text" required autocomplete="off" placeholder="演示邀请码：${C.inviteCode}"`)}
      <label class="check"><input type="checkbox" name="agree" required><span>我已阅读并同意互助规则，手机号只用于取餐和联系</span></label>
      <button class="btn main wide" type="submit">注册，领 ${C.signupPoints} 积分</button>
      <details><summary>查看互助规则</summary>${C.rules.map(r => `<h3>${esc(r.title)}</h3><ul>${r.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}</details>
    </form>`;

  // ---------- 管理后台 ----------
  function overview(s) {
    const of = st => s.orders.filter(o => o.status === st);
    const done = of('delivered').length, ended = done + of('cancelled').length;
    const taken = s.orders.filter(o => o.acceptedAt);
    const avg = taken.length ? Math.round(taken.reduce((n, o) => n + o.acceptedAt - o.createdAt, 0) / taken.length / 60000) : null;
    const issues = s.orders.filter(openIssue);
    const tile = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
    return `<div class="stats">${tile('等待接单', of('waiting').length)}${tile('正在送', of('accepted').length)}${tile('已送达', done)}
        ${tile('完成率', ended ? Math.round(done / ended * 100) + '%' : '—')}${tile('平均多久被接', avg === null ? '—' : avg < 1 ? '不到1分钟' : avg + '分钟')}</div>
      <h2>待处理问题${issues.length ? `（${issues.length}）` : ''}</h2>
      ${issues.length ? `<p class="muted lead">“接单人负责”会把报酬退给下单人，并扣接单人 ${-C.credit.fault} 信用分。“平台补偿”由平台送积分，不影响接单人。</p><div class="cards">${issues.map(o => `<article class="ticket">${head(o, tag(o))}<div class="ticket-body">
        <p>${esc(o.issue.by)}报告：<b>${esc(o.issue.text)}</b></p>
        <p class="muted">下单 ${esc(nameOf(s, o.buyerId))}，接单 ${esc(nameOf(s, o.runnerId))}，报酬 ${o.reward} 积分，${o.takenAt ? '接单人标记过已取到' : '接单人没有标记取餐'}</p>
        ${o.status === 'delivered' ? photo(s, o) : ''}
        <div class="actions">${o.status === 'delivered' ? btn('resolve-runner', o.id, '接单人负责') + btn('resolve-platform', o.id, '平台补偿') : btn('admin-cancel', o.id, '取消并退回积分')}
        ${btn('resolve-none', o.id, '只标记已处理', { cls: 'quiet' })}</div></div></article>`).join('')}</div>` : empty('没有待处理的问题。')}
      <h2>各取餐点</h2><div class="table-wrap"><table><thead><tr><th>取餐点</th><th class="n">等待</th><th class="n">正在送</th><th class="n">已送达</th><th class="n">已取消</th></tr></thead>
      <tbody>${C.pickupPoints.map(p => `<tr><td>${esc(p.name)}</td>${['waiting', 'accepted', 'delivered', 'cancelled'].map(st =>
        `<td class="n">${of(st).filter(o => o.pointId === p.id).length}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function filterOrders(s, ui) {
    const q = ui.q.trim().replace(/^#/, '').toLowerCase();
    return s.orders.filter(o => (!ui.status || o.status === ui.status) &&
      (!q || [o.no, pointName(o), o.building, nameOf(s, o.buyerId), o.runnerId ? nameOf(s, o.runnerId) : ''].join(' ').toLowerCase().includes(q)));
  }
  const orderRows = (s, ui) => filterOrders(s, ui).map(o => `<tr><td><button type="button" class="link" data-act="order" data-id="${o.id}">#${o.no}</button></td><td>${when(o.createdAt)}</td><td>${esc(pointName(o))} → ${esc(o.building)}</td>
    <td>${esc(nameOf(s, o.buyerId))}</td><td>${o.runnerId ? esc(nameOf(s, o.runnerId)) : '—'}</td><td class="n">${o.reward}</td><td>${tag(o)}</td>
    <td>${o.status === 'waiting' || o.status === 'accepted' ? btn('admin-cancel', o.id, '取消', { confirm: '确认取消？' }) : ''}</td></tr>`).join('')
    || '<tr><td colspan="8" class="muted">没有符合条件的订单。</td></tr>';

  const adminOrders = (s, u, ui) => `<div class="toolbar"><input id="q" type="search" value="${esc(ui.q)}" placeholder="搜编号、同学、楼栋或取餐点" aria-label="搜索订单">
      <button type="button" class="btn" data-act="export">导出表格</button></div>
      ${segment('status', [['', '全部']].concat(Object.entries(STATUS)), ui.status)}
      <div class="table-wrap"><table><thead><tr><th>编号</th><th>时间</th><th>路线</th><th>下单</th><th>接单</th><th class="n">报酬</th><th>状态</th><th>操作</th></tr></thead>
      <tbody id="order-rows">${orderRows(s, ui)}</tbody></table></div>`;

  const adminUsers = s => `<div class="table-wrap"><table><thead><tr><th>昵称</th><th>楼栋</th><th class="n">可用积分</th><th class="n">冻结</th><th class="n">信用分</th><th class="n">带过</th><th>接单</th><th>操作</th></tr></thead>
      <tbody>${s.users.filter(x => !x.closed).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.building)}</td><td class="n">${x.points}</td><td class="n">${x.frozen}</td><td class="n">${x.credit}</td><td class="n">${x.runs}</td>
        <td>${S.blockReason(s, x.id) ? '不可以' : '可以'}</td>
        <td><div class="actions flat">${btn('grant', x.id, `送 ${C.grantPoints} 积分`)}${btn('pause', x.id, x.paused ? '恢复接单' : '暂停接单')}</div></td></tr>`).join('')}</tbody></table></div>`;

  function adminSettings(s) {
    const base = location.href.split(/[?#]/)[0];
    return `<div class="split"><section><h2>平台设置</h2><form id="settings-form" class="panel">
        <label class="check"><input type="checkbox" name="open" ${s.settings.open ? 'checked' : ''}><span>允许下单。关掉后，已有订单照常进行</span></label>
        ${field('announcement', '首页公告', s.settings.announcement, 'type="text" maxlength="80" placeholder="留空就不显示"')}
        <button class="btn main" type="submit">保存</button></form></section>
      <section><h2>取餐点专用链接</h2><p class="muted">做成二维码贴在取餐点旁边，同学扫码后直接看到这个点在等的单。</p>
        <ul class="rows links">${C.pickupPoints.map(p => `<li><div>${esc(p.name)}<p class="muted url">${esc(base + '?point=' + p.id)}</p></div>
          ${btn('copy', base + '?point=' + p.id, '复制')}</li>`).join('')}</ul></section></div>`;
  }

  return {
    welcome, login,
    home, run, new: newOrder, orders, order, me, notices, rules, register,
    overview, 'a-orders': adminOrders, 'a-users': adminUsers, 'a-settings': adminSettings,
    tripHint, methodFields, runList, orderRows, filterOrders, esc, clock, when, left, icon, pointName, nameOf, STATUS
  };
})();
