// 订单、积分和信用分的规则。只修改传进来的数据 s，不管数据存在哪里。
// 演示版（store.js）和联网版（腾讯云上的云函数）共用这个文件，所以规则只需要改一处。
window.makeRules = function (C) {
  const MIN = 60 * 1000;
  const MAX_PHOTOS = 12; // 演示版只保留最近的照片，浏览器存储空间有限
  const METHODS = ['code', 'phone', 'counter']; // 取餐方式：取餐码、手机号、自己找

  // 不符合规则时的提示，可以直接显示给用户
  function fail(msg) { throw Object.assign(new Error(msg), { rule: true }); }

  // 编号以时间开头，按编号排序就是按时间排序
  let count = 0;
  function newId() {
    count = (count + 1) % 10000;
    return Date.now() + String(count).padStart(4, '0') + Math.random().toString(36).slice(2, 6);
  }

  const user = (s, id) => s.users.find(u => u.id === id) || fail('找不到该用户');
  const order = (s, id) => s.orders.find(o => o.id === id) || fail('找不到该订单');
  const pointName = o => (C.pickupPoints.find(p => p.id === o.pointId) || { name: '未知取餐点' }).name;

  // ---------- 积分、信用分、消息 ----------
  function log(s, userId, amount, reason, orderNo) {
    s.ledger.unshift({ id: newId(), userId, amount, reason, orderNo: orderNo || null, at: Date.now() });
  }

  function notify(s, userId, text, orderNo) {
    s.notices.unshift({ id: newId(), userId, text, orderNo: orderNo || null, at: Date.now(), read: false });
    // 每个人单独保留，避免其他人的消息被挤掉。
    let kept = 0;
    s.notices = s.notices.filter(n => n.userId !== userId || ++kept <= 200);
  }

  // 记下订单每一步发生的时间
  function event(o, text) {
    o.events.push({ at: Date.now(), text });
  }

  function credit(s, userId, amount) {
    const u = user(s, userId);
    u.credit = Math.max(0, Math.min(C.credit.max, u.credit + amount));
  }

  function freeze(s, o) {
    const u = user(s, o.buyerId);
    if (u.points < o.reward) fail('积分不足，当前可用 ' + u.points + ' 分');
    u.points -= o.reward;
    u.frozen += o.reward;
    log(s, u.id, -o.reward, '下单冻结', o.no);
  }

  function refund(s, o) {
    const u = user(s, o.buyerId);
    u.frozen -= o.reward;
    u.points += o.reward;
    log(s, u.id, o.reward, '取消退回', o.no);
  }

  function pay(s, o) {
    user(s, o.buyerId).frozen -= o.reward;
    const r = user(s, o.runnerId);
    r.points += o.reward;
    r.runs += 1;
    log(s, r.id, o.reward, '送达报酬', o.no);
  }

  // ---------- 订单 ----------
  function cancel(s, o, reason) {
    refund(s, o);
    o.status = 'cancelled';
    o.cancelReason = reason;
    o.info = {}; // 订单结束就删除取餐信息
    o.closedAt = Date.now();
    event(o, reason);
    if (o.issue && !o.issue.resolved) {
      o.issue.resolved = true;
      o.issue.result = reason;
    }
  }

  // 超时没人接的订单自动取消，快到时间的先提醒。返回改动了几单
  function expire(s) {
    const late = s.orders.filter(o => o.status === 'waiting' && o.deadline <= Date.now());
    late.forEach(o => {
      cancel(s, o, '超时没人接单，请自己去取');
      notify(s, o.buyerId, '没人接单，订单已自动取消，请自己去' + pointName(o) + '取餐。', o.no);
    });
    const soon = s.orders.filter(o => o.status === 'waiting' && !o.warned && o.deadline - Date.now() < C.warnBefore * MIN);
    soon.forEach(o => {
      o.warned = true;
      notify(s, o.buyerId, '还没人接单，' + C.warnBefore + ' 分钟内会自动取消。可以多等一会儿，或自己去取。', o.no);
    });
    return late.length + soon.length;
  }

  function cleanInfo(method, info) {
    const t = k => String(info[k] || '').trim().slice(0, 20);
    if (method === 'code') {
      if (!t('code')) fail('请填写取餐码');
      return { code: t('code') };
    }
    if (method === 'phone') {
      if (!/^\d{11}$/.test(t('phone'))) fail('请填写11位手机号');
      return { phone: t('phone') };
    }
    if (!t('shop') || !t('item')) fail('请填写店名和餐品');
    if (!/^\d{4}$/.test(t('tail'))) fail('请填写手机尾号后4位');
    return { shop: t('shop'), item: t('item'), tail: t('tail') };
  }

  function addOrder(s, buyerId, d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) fail('请填写订单信息');
    if (!s.settings.open) fail('平台暂停下单，请稍后再来');
    const point = C.pickupPoints.find(p => p.id === d.pointId) || fail('请选择取餐点');
    if (!C.buildings.includes(d.building)) fail('请选择送到哪里');
    const method = point.method || (METHODS.includes(d.method) ? d.method : fail('请选择取餐方式'));
    const reward = Number(d.reward), wait = Number(d.wait);
    if (!C.rewardOptions.includes(reward)) fail('请选择报酬');
    if (!C.waitOptions.includes(wait)) fail('请选择等待时间');
    const now = Date.now();
    const o = {
      id: 'o' + s.nextNo, no: s.nextNo, buyerId, runnerId: null,
      pointId: point.id, method, info: cleanInfo(method, d.info || {}),
      building: d.building, note: String(d.note || '').trim().slice(0, 60),
      reward, status: 'waiting', createdAt: now, deadline: now + wait * MIN,
      acceptedAt: null, takenAt: null, eta: null, photoId: null, closedAt: null,
      received: false, issue: null, cancelReason: null, spot: null, warned: false, events: []
    };
    event(o, '下单');
    freeze(s, o);
    s.nextNo += 1;
    s.orders.unshift(o);
    return o;
  }

  const carrying = (s, uid) => s.orders.filter(o => o.runnerId === uid && o.status === 'accepted');
  const limitOf = u => u.runs < C.newcomerRuns ? C.newcomerLimit : C.carryLimit;

  // 现在还能不能接单：返回原因，能接就返回空文字
  function blockReason(s, uid) {
    const u = user(s, uid);
    if (u.paused) return '管理员暂停了你的接单资格';
    if (u.credit < C.credit.min) return '信用分低于 ' + C.credit.min + '，暂时不能接单';
    return '';
  }

  // 整批检查通过后再改状态，避免前几单成功、后几单失败。
  function batch(s, ids) {
    if (!Array.isArray(ids) || !ids.length) fail('请先勾选订单');
    if (new Set(ids).size !== ids.length) fail('订单不能重复选择');
    return ids.map(id => order(s, id));
  }

  function accept(s, runnerId, ids, etaMin) {
    const r = user(s, runnerId);
    const blocked = blockReason(s, runnerId);
    if (blocked) fail(blocked);
    const list = batch(s, ids);
    if (!C.etaOptions.includes(Number(etaMin))) fail('请选择大约多久送到');
    if (carrying(s, runnerId).length + ids.length > limitOf(r)) fail('你一趟最多带 ' + limitOf(r) + ' 份');
    list.forEach(o => {
      if (o.buyerId === runnerId) fail('不能接自己的订单');
      if (o.status !== 'waiting') fail('#' + o.no + ' 已被接走或取消');
    });
    list.forEach(o => {
      o.status = 'accepted';
      o.runnerId = runnerId;
      o.acceptedAt = Date.now();
      o.eta = Date.now() + Number(etaMin) * MIN;
      event(o, r.name + ' 接单，预计 ' + etaMin + ' 分钟送到');
      notify(s, o.buyerId, r.name + ' 接了你的单，预计 ' + etaMin + ' 分钟内送到。', o.no);
    });
  }

  function myRun(s, runnerId, id) {
    const o = order(s, id);
    if (o.runnerId !== runnerId || o.status !== 'accepted') fail('订单状态已变化');
    return o;
  }

  // 同一栋楼的几份可以共用一张照片，一起送达
  function deliver(s, runnerId, ids, photo, spot) {
    const list = batch(s, ids);
    if (list.some(o => o.runnerId !== runnerId || o.status !== 'accepted')) fail('订单状态已变化');
    if (list.some(o => o.building !== list[0].building)) fail('不同楼栋请分别拍照送达');
    if (!photo) fail('请先添加送达照片');
    const place = C.dropSpots.includes(spot) ? spot : C.dropSpots[0];
    const photoId = photo === 'sample' ? 'sample' : 'p' + newId();
    list.forEach(o => {
      o.photoId = photoId;
      o.info = {};
      o.status = 'delivered';
      o.closedAt = Date.now();
      pay(s, o);
      o.spot = place;
      event(o, '送达，放在' + o.building + place);
      notify(s, o.buyerId, '餐已送到' + o.building + place + '，请尽快取餐。', o.no);
    });
    if (photoId !== 'sample') {
      s.photos[photoId] = photo;
      Object.keys(s.photos).sort().slice(0, -MAX_PHOTOS).forEach(k => { delete s.photos[k]; });
    }
  }

  function addUser(s, d) {
    const u = {
      id: d.id, name: d.name, building: d.building, phone: d.phone,
      points: C.signupPoints, frozen: 0, credit: C.credit.start, runs: d.runs || 0,
      paused: false, lastPoint: null
    };
    s.users.push(u);
    log(s, u.id, C.signupPoints, '新用户赠送');
    return u;
  }

  // ---------- 演示数据 ----------
  // 第 i 个取餐点的示例订单，送到某个演示同学住的楼。不写死地点，换学校也能用
  function sampleOrder(s, uid, i, to, more) {
    const p = C.pickupPoints[i % C.pickupPoints.length];
    const info = { code: '5-22' + (10 + s.nextNo % 90), phone: '10000000003', shop: '示例面馆', item: '牛肉面', tail: '0003' };
    const home = C.demoUsers.find(u => u.id === to).building;
    return addOrder(s, uid, Object.assign({ pointId: p.id, method: METHODS[i % 3], info, building: home }, more));
  }

  function addSamples(s) {
    s.users.filter(u => C.demoUsers.some(d => d.id === u.id) && !u.closed && u.points < 10).forEach(u => {
      u.points += 10;
      log(s, u.id, 10, '演示补充');
    });
    sampleOrder(s, 'zhou', 2, 'zhou', { reward: 3, wait: 45 });
    sampleOrder(s, 'zhou', 1, 'lin', { reward: 2, wait: 45, note: '有汤，请拿稳' });
    sampleOrder(s, 'chen', 0, 'chen', { reward: 2, wait: 30 });
    sampleOrder(s, 'lin', 0, 'lin', { reward: 1, wait: 45 });
  }

  // 一份全新的演示数据
  function newState() {
    const s = {
      nextNo: 1001, users: [], orders: [], ledger: [], notices: [], photos: {},
      settings: { open: true, announcement: C.announcement }
    };
    C.demoUsers.forEach(u => addUser(s, u));
    const done = sampleOrder(s, 'lin', 0, 'lin', { reward: 2, wait: 30 });
    accept(s, 'chen', [done.id], 10);
    deliver(s, 'chen', [done.id], 'sample');
    addSamples(s);
    return s;
  }

  // ---------- 每个人能看到什么 ----------
  // 联网版用：只把这个人该看的数据发给他的手机
  function viewFor(s, uid) {
    const admin = uid === 'admin';
    const pub = u => ({ id: u.id, name: u.name, building: u.building, runs: u.runs, credit: u.credit, closed: u.closed });
    const users = s.users.map(u => admin ? Object.assign({}, u, { phone: '' }) : u.id === uid ? u : pub(u));
    const orders = s.orders.map(o => {
      if (admin) return Object.assign({}, o, { info: {} });
      if (uid && (o.buyerId === uid || o.runnerId === uid)) {
        if (o.status !== 'accepted') return o;
        const other = o.buyerId === uid ? o.runnerId : o.buyerId;
        return { ...o, contactPhone: user(s, other).phone };
      }
      // 还没接的单：看不到取餐信息，也看不到是谁下的
      return uid && o.status === 'waiting' ? { id: o.id, no: o.no, buyerId: null, runnerId: null, pointId: o.pointId, building: o.building,
        note: o.note, reward: o.reward, status: o.status, createdAt: o.createdAt, deadline: o.deadline, info: {}, events: [], issue: null } : null;
    }).filter(Boolean);
    return {
      users, orders, photos: {},
      settings: {
        open: s.settings.open,
        announcement: s.settings.announcement === C.announcement ? C.cloudAnnouncement : s.settings.announcement
      },
      ledger: s.ledger.filter(l => l.userId === uid).slice(0, 20),
      notices: s.notices.filter(n => n.userId === uid).slice(0, 50)
    };
  }

  // 下一次需要自动提醒或取消订单的时间
  const nextDue = s => Math.min(...s.orders.filter(o => o.status === 'waiting')
    .map(o => o.warned ? o.deadline : o.deadline - C.warnBefore * MIN), 9e15);

  // 用户能做的事：第二个参数是操作的人
  const forUser = {
    closeAccount: (s, uid) => {
      if (s.orders.some(o => (o.buyerId === uid && (o.status === 'waiting' || o.status === 'accepted')) || (o.runnerId === uid && o.status === 'accepted'))) fail('还有进行中的订单，完成后才能注销');
      const u = user(s, uid);
      Object.assign(u, { name: '已注销用户', phone: '', points: 0, closed: true });
      s.ledger = s.ledger.filter(l => l.userId !== uid);
      s.notices = s.notices.filter(n => n.userId !== uid);
      s.orders.forEach(o => { if (o.buyerId === uid) o.note = ''; });
    },
    register: (s, d, phone) => {
      const name = String(d.name || '').trim().slice(0, 12);
      if (!name) fail('请填写昵称');
      if (!phone) fail('请先验证手机号');
      if (s.users.some(u => u.phone === phone)) fail('这个手机号已经注册过');
      if (!C.buildings.includes(d.building)) fail('请选择楼栋');
      if (String(d.invite || '').trim().toUpperCase() !== C.inviteCode) fail('邀请码不对');
      if (!d.agree) fail('请先阅读并同意规则');
      const u = addUser(s, { id: 'u' + Date.now(), name, phone, building: d.building });
      notify(s, u.id, '欢迎加入！已送你 ' + C.signupPoints + ' 积分。');
      return u;
    },
    updateProfile: (s, uid, d) => {
      const u = user(s, uid), phone = String(d.phone || '').trim();
      if (!C.buildings.includes(d.building)) fail('请选择楼栋');
      if (!/^\d{11}$/.test(phone)) fail('请填写11位手机号');
      if (s.users.some(x => x.id !== uid && x.phone === phone)) fail('这个手机号已被使用');
      u.building = d.building;
      u.phone = phone;
    },
    readNotices: (s, uid) => s.notices.forEach(n => { if (n.userId === uid) n.read = true; }),

    // ---------- 下单人 ----------
    createOrder: (s, uid, data) => {
      const o = addOrder(s, uid, data);
      user(s, uid).lastPoint = o.pointId;
      return o;
    },
    cancelByBuyer: (s, uid, id) => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'waiting') fail('已有人接单，不能取消，请打电话联系');
      cancel(s, o, '你已取消');
    },
    cancelLate: (s, uid, id) => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'accepted') fail('订单状态已变化');
      if (Date.now() < o.eta + C.lateCancel * MIN) fail('还没超时太久，请先打电话联系');
      credit(s, o.runnerId, C.credit.late);
      notify(s, o.runnerId, '订单严重超时，已被下单人取消，信用分 ' + C.credit.late + '。', o.no);
      cancel(s, o, '送餐严重超时，你已取消');
    },
    extend: (s, uid, id) => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'waiting') fail('订单状态已变化');
      o.deadline += 15 * MIN;
      o.warned = false;
      event(o, '多等 15 分钟');
    },
    receive: (s, uid, id) => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'delivered' || o.received) fail('订单状态已变化');
      if (o.issue && !o.issue.resolved) fail('请先等待管理员处理问题');
      o.received = true;
      event(o, '下单人已取到餐');
      credit(s, o.runnerId, C.credit.thanks);
      notify(s, o.runnerId, user(s, uid).name + ' 已取到餐，谢谢你！', o.no);
    },

    // ---------- 接单人 ----------
    acceptOrders: (s, uid, ids, eta) => accept(s, uid, ids, eta),
    toggleTaken: (s, uid, id) => {
      const o = myRun(s, uid, id);
      o.takenAt = o.takenAt ? null : Date.now();
      if (o.takenAt) event(o, '已取到餐'); else o.events = o.events.filter(e => e.text !== '已取到餐');
    },
    deliverOrders: (s, uid, ids, photo, spot) => deliver(s, uid, ids, photo, spot),
    // 接单人取不了：订单放回列表，至少再留10分钟给别人接
    giveBack: (s, uid, id) => {
      const o = myRun(s, uid, id);
      if (o.issue && !o.issue.resolved) fail('请先等待管理员处理问题');
      if (o.takenAt) fail('餐已经取到了，不能放弃');
      Object.assign(o, { status: 'waiting', runnerId: null, acceptedAt: null, eta: null, issue: null, warned: false });
      event(o, '接单同学取不了，重新等人接单');
      o.deadline = Math.max(o.deadline, Date.now() + 10 * MIN);
      credit(s, uid, C.credit.giveBack);
      notify(s, o.buyerId, '接单同学取不了，正在重新等人接单。', o.no);
    },

    report: (s, uid, id, text) => {
      const o = order(s, id);
      const by = o.buyerId === uid ? '下单人' : o.runnerId === uid ? '接单人' : fail('无权操作');
      if (o.status !== 'accepted' && o.status !== 'delivered') fail('当前状态不能报告问题');
      if (o.received) fail('你已确认取到餐');
      // 处理过但没有赔付的，可以再报告一次；赔过的不行
      if (o.issue && (!o.issue.resolved || o.issue.how !== 'none')) fail('已经报告过了');
      text = String(text).slice(0, 20);
      o.issue = { by, text, at: Date.now(), resolved: false, how: null, result: null };
      event(o, by + '报告：' + text);
      notify(s, by === '下单人' ? o.runnerId : o.buyerId, by + '报告了问题：' + text + '。管理员会处理。', o.no);
    }
  };

  // 只有管理员能做的事
  const forAdmin = {
    adminCancel: (s, id) => {
      const o = order(s, id);
      if (o.status !== 'waiting' && o.status !== 'accepted') fail('订单已结束');
      [o.buyerId, o.runnerId].filter(Boolean).forEach(uid => notify(s, uid, '管理员取消了订单，报酬已退回下单人。', o.no));
      cancel(s, o, '管理员已取消');
    },
    // how: none 只标记处理；platform 平台补偿；runner 接单人负责，退回报酬并扣信用分
    adminResolve: (s, id, how) => {
      const o = order(s, id);
      if (!o.issue || o.issue.resolved) fail('没有待处理的问题');
      if (!['none', 'platform', 'runner'].includes(how)) fail('请选择处理方式');
      if (how !== 'none') {
        if (o.status !== 'delivered') fail('还没送达，请改用取消订单');
        const b = user(s, o.buyerId), r = user(s, o.runnerId);
        if (how === 'runner') {
          const part = Math.min(r.points, o.reward); // 不够的部分由平台补
          r.points -= part;
          if (part) log(s, r.id, -part, '退回报酬', o.no);
          credit(s, r.id, C.credit.fault);
          notify(s, r.id, '判定由你负责，报酬已退回，信用分 ' + C.credit.fault + '。', o.no);
        }
        b.points += o.reward;
        log(s, b.id, o.reward, how === 'runner' ? '责任退回' : '平台补偿', o.no);
      }
      o.issue.resolved = true;
      o.issue.how = how;
      o.issue.result = { none: '已处理', platform: '平台补偿了 ' + o.reward + ' 积分', runner: '由接单人负责，退回 ' + o.reward + ' 积分' }[how];
      event(o, '问题已处理：' + o.issue.result);
      notify(s, o.buyerId, '你的订单问题已处理：' + o.issue.result + '。', o.no);
    },
    adminGrant: (s, uid) => {
      user(s, uid).points += C.grantPoints;
      log(s, uid, C.grantPoints, '管理员赠送');
      notify(s, uid, '管理员送了你 ' + C.grantPoints + ' 积分。');
    },
    adminPause: (s, uid) => {
      const u = user(s, uid);
      u.paused = !u.paused;
      notify(s, uid, u.paused ? '管理员暂停了你的接单资格。' : '你的接单资格已恢复。');
    },
    adminSettings: (s, d) => {
      s.settings.open = !!d.open;
      s.settings.announcement = String(d.announcement || '').trim().slice(0, 80);
    },
    addSamples: s => addSamples(s)
  };

  return { newState, expire, viewFor, nextDue, limitOf, carrying, blockReason, forUser, forAdmin };
};
