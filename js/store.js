// 订单和积分规则。页面只能通过这里的函数改数据。
// 现在数据存在浏览器里；以后要接真正的数据库，主要改这个文件。
window.Store = (function () {
  const KEY = 'campus-pickup-v1';
  const MIN = 60 * 1000;
  const C = window.CONFIG;

  function fail(msg) { throw new Error(msg); }

  // ---------- 读写 ----------
  function read() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.users && s.orders && s.ledger) return s;
    } catch (e) { /* 数据损坏时重新生成 */ }
    return reset();
  }

  function write(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {
      fail('浏览器存储空间不足，请重置演示数据');
    }
  }

  // 每次修改前都重新读取，避免两个窗口互相覆盖
  function change(fn) {
    const s = read();
    expire(s);
    const result = fn(s);
    write(s);
    return result;
  }

  const user = (s, id) => s.users.find(u => u.id === id) || fail('找不到该用户');
  const order = (s, id) => s.orders.find(o => o.id === id) || fail('找不到该订单');

  // ---------- 积分 ----------
  function log(s, userId, amount, reason, orderNo) {
    s.ledger.unshift({ userId, amount, reason, orderNo: orderNo || null, at: Date.now() });
  }

  function freeze(s, o) {
    const u = user(s, o.buyerId);
    if (u.points < o.reward) fail('积分不足，当前可用 ' + u.points + ' 分');
    u.points -= o.reward;
    u.frozen += o.reward;
    log(s, u.id, -o.reward, '下单冻结', o.no);
  }

  function refund(s, o, reason) {
    const u = user(s, o.buyerId);
    u.frozen -= o.reward;
    u.points += o.reward;
    log(s, u.id, o.reward, reason, o.no);
  }

  function pay(s, o) {
    user(s, o.buyerId).frozen -= o.reward;
    const r = user(s, o.runnerId);
    r.points += o.reward;
    log(s, r.id, o.reward, '送达报酬', o.no);
  }

  // ---------- 订单 ----------
  function cancel(s, o, reason) {
    refund(s, o, '取消退回');
    o.status = 'cancelled';
    o.cancelReason = reason;
    o.closedAt = Date.now();
  }

  // 超时没人接的订单自动取消，返回取消了几单
  function expire(s) {
    const late = s.orders.filter(o => o.status === 'waiting' && o.deadline <= Date.now());
    late.forEach(o => cancel(s, o, '超时没人接单，请自己去取'));
    return late.length;
  }

  function cleanInfo(method, info) {
    const t = k => String(info[k] || '').trim();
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
    const point = C.pickupPoints.find(p => p.id === d.pointId) || fail('请选择取餐点');
    if (!C.buildings.includes(d.building)) fail('请选择送到哪里');
    const reward = Number(d.reward), wait = Number(d.wait);
    if (!C.rewardOptions.includes(reward)) fail('请选择报酬');
    if (!C.waitOptions.includes(wait)) fail('请选择等待时间');
    const now = Date.now();
    const o = {
      id: 'o' + s.nextNo, no: s.nextNo++, buyerId, runnerId: null,
      pointId: point.id, method: point.method, info: cleanInfo(point.method, d.info || {}),
      building: d.building, note: String(d.note || '').trim().slice(0, 60),
      reward, status: 'waiting', createdAt: now, deadline: now + wait * MIN,
      eta: null, photo: null, issue: null, compensated: false, cancelReason: null, closedAt: null
    };
    freeze(s, o);
    s.orders.unshift(o);
    return o;
  }

  function accept(s, runnerId, ids, etaMin) {
    if (!ids.length) fail('请先勾选订单');
    ids.forEach(id => {
      const o = order(s, id);
      if (o.buyerId === runnerId) fail('不能接自己的订单');
      if (o.status !== 'waiting') fail('#' + o.no + ' 已被接走或取消');
      o.status = 'accepted';
      o.runnerId = runnerId;
      o.eta = Date.now() + Number(etaMin) * MIN;
    });
  }

  function myRun(s, runnerId, id) {
    const o = order(s, id);
    if (o.runnerId !== runnerId || o.status !== 'accepted') fail('订单状态已变化');
    return o;
  }

  function deliver(s, runnerId, id, photo) {
    const o = myRun(s, runnerId, id);
    if (!photo) fail('请先添加送达照片');
    o.photo = photo;
    o.status = 'delivered';
    o.closedAt = Date.now();
    pay(s, o);
  }

  // ---------- 演示数据 ----------
  function reset() {
    const s = { nextNo: 1001, users: [], orders: [], ledger: [] };
    C.demoUsers.forEach(u => {
      s.users.push(Object.assign({ points: C.signupPoints, frozen: 0 }, u));
      log(s, u.id, C.signupPoints, '新用户赠送');
    });
    const done = addOrder(s, 'lin', { pointId: 'west', info: { code: '3-0715' }, building: '3号楼', reward: 2, wait: 30 });
    accept(s, 'chen', [done.id], 10);
    deliver(s, 'chen', done.id, 'sample');
    addOrder(s, 'zhou', { pointId: 'east', info: { shop: '老街面馆', item: '牛肉面', tail: '0003' }, building: '5号楼', reward: 3, wait: 45 });
    addOrder(s, 'zhou', { pointId: 'south', info: { phone: '10000000003' }, building: '3号楼', reward: 2, wait: 45, note: '有汤，请拿稳' });
    addOrder(s, 'chen', { pointId: 'west', info: { code: '5-2208' }, building: '3号楼', reward: 2, wait: 30 });
    write(s);
    return s;
  }

  return {
    KEY, read, reset,
    expire: () => {
      const s = read();
      const n = expire(s);
      if (n) write(s);
      return n;
    },
    createOrder: (uid, data) => change(s => addOrder(s, uid, data)),
    acceptOrders: (uid, ids, eta) => change(s => accept(s, uid, ids, eta)),
    deliverOrder: (uid, id, photo) => change(s => deliver(s, uid, id, photo)),
    cancelByBuyer: (uid, id) => change(s => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'waiting') fail('已有人接单，不能取消，请打电话联系');
      cancel(s, o, '你已取消');
    }),
    extend: (uid, id) => change(s => {
      const o = order(s, id);
      if (o.buyerId !== uid || o.status !== 'waiting') fail('订单状态已变化');
      o.deadline += 15 * MIN;
    }),
    // 接单人取不了：订单放回列表，至少再留10分钟给别人接
    giveBack: (uid, id) => change(s => {
      const o = myRun(s, uid, id);
      o.status = 'waiting';
      o.runnerId = null;
      o.eta = null;
      o.deadline = Math.max(o.deadline, Date.now() + 10 * MIN);
    }),
    report: (uid, id, text) => change(s => {
      const o = order(s, id);
      const by = o.buyerId === uid ? '下单人' : o.runnerId === uid ? '接单人' : fail('无权操作');
      if (o.status !== 'accepted' && o.status !== 'delivered') fail('当前状态不能报告问题');
      if (o.issue && !o.issue.resolved) fail('已经报告过，等待管理员处理');
      o.issue = { by, text, at: Date.now(), resolved: false };
    }),
    setBuilding: (uid, b) => change(s => {
      if (!C.buildings.includes(b)) fail('请选择楼栋');
      user(s, uid).building = b;
    }),
    adminCancel: id => change(s => {
      const o = order(s, id);
      if (o.status !== 'waiting' && o.status !== 'accepted') fail('订单已结束');
      cancel(s, o, '管理员已取消');
      if (o.issue) o.issue.resolved = true;
    }),
    adminResolve: (id, compensate) => change(s => {
      const o = order(s, id);
      if (!o.issue || o.issue.resolved) fail('没有待处理的问题');
      if (compensate) {
        if (o.status !== 'delivered' || o.compensated) fail('该订单不能补偿');
        const u = user(s, o.buyerId);
        u.points += o.reward;
        o.compensated = true;
        log(s, u.id, o.reward, '平台补偿', o.no);
      }
      o.issue.resolved = true;
    }),
    adminGrant: uid => change(s => {
      user(s, uid).points += 5;
      log(s, uid, 5, '管理员赠送');
    })
  };
})();
