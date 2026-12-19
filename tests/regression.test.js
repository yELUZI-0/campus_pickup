// node --test。只使用内存数据，不连接腾讯云。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execute } = require('../cloud/functions/api/requests');

function browser(fetch) {
  const storage = new Map();
  const env = vm.createContext({
    window: {}, fetch, crypto, location: { hostname: 'localhost', search: '?cloud' },
    document: { addEventListener() {} },
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }
  });
  for (const name of ['schools/ustc/school', 'js/config', 'js/rules', 'js/cloud', 'js/views']) {
    const file = require.resolve('../' + name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), env, { filename: file });
  }
  return env.window;
}

const { CONFIG: C, makeRules, Views } = browser();
const R = makeRules(C), U = R.forUser, A = R.forAdmin;
const create = (s, building = C.buildings[0]) => U.createOrder(s, 'lin', {
  pointId: C.pickupPoints[0].id, building, reward: 2, wait: 15, method: 'code', info: { code: 'TEST' }
});
const total = s => s.users.reduce((n, u) => n + u.points + u.frozen, 0);
function balances(s) {
  assert.equal(total(s), 3 * C.signupPoints);
  for (const u of s.users) {
    const active = s.orders.filter(o => o.buyerId === u.id && ['waiting', 'accepted'].includes(o.status));
    assert.equal(u.frozen, active.reduce((n, o) => n + o.reward, 0));
    assert.ok(u.points >= 0);
  }
}

test('整批接单和送达先校验，跨楼栋、重复或无效订单不改余额和状态', () => {
  const s = R.newState(), a = create(s), b = create(s, C.buildings[1]);
  assert.throws(() => U.acceptOrders(s, 'chen', [a.id, a.id], 10));
  assert.throws(() => U.acceptOrders(s, 'chen', [a.id, 'missing'], 10));
  assert.equal(a.status, 'waiting');
  U.acceptOrders(s, 'chen', [a.id, b.id], 10);
  assert.throws(() => U.deliverOrders(s, 'chen', [a.id, b.id], 'sample'), /楼栋/);
  assert.equal(a.status, 'accepted');
  balances(s);
});

test('同楼送达只支付一次，争议不能被放弃或确认抹掉，赔付不能重复', () => {
  const s = R.newState(), a = create(s), b = create(s), ids = [a.id, b.id];
  U.acceptOrders(s, 'chen', ids, 10);
  U.report(s, 'lin', a.id, '测试');
  assert.throws(() => U.giveBack(s, 'chen', a.id));
  U.deliverOrders(s, 'chen', ids, 'sample');
  assert.throws(() => U.deliverOrders(s, 'chen', ids, 'sample'));
  assert.throws(() => U.receive(s, 'lin', a.id));
  A.adminResolve(s, a.id, 'runner');
  assert.throws(() => A.adminResolve(s, a.id, 'runner'));
  U.receive(s, 'lin', b.id);
  balances(s);
});

test('取消、退单、超时后冻结积分与进行中的订单一致', () => {
  const s = R.newState(), a = create(s), b = create(s);
  U.cancelByBuyer(s, 'lin', a.id);
  U.acceptOrders(s, 'chen', [b.id], 10);
  U.giveBack(s, 'chen', b.id);
  b.deadline = Date.now() - 1;
  assert.equal(R.expire(s), 1);
  assert.equal(R.expire(s), 0);
  balances(s);
});

test('仅接单期间双方能看到对方号码，页面生成拨号链接，结束后删除取餐信息', () => {
  const s = R.newState(), a = create(s);
  const visible = id => R.viewFor(s, id).orders.find(o => o.id === a.id);
  assert.equal(visible('chen').contactPhone, undefined);
  U.acceptOrders(s, 'chen', [a.id], 10);
  for (const [me, other] of [['chen', 'lin'], ['lin', 'chen']]) {
    assert.equal(visible(me).contactPhone, s.users.find(u => u.id === other).phone);
  }
  const buyer = R.viewFor(s, 'lin');
  assert.match(Views.order(buyer, buyer.users.find(u => u.id === 'lin'), { orderId: a.id }), /href="tel:\d{11}"/);
  assert.equal(visible('zhou'), undefined);
  assert.equal(visible('admin').contactPhone, undefined);
  assert.equal(visible('admin').info.code, undefined);
  U.deliverOrders(s, 'chen', [a.id], 'sample');
  assert.equal(visible('lin').contactPhone, undefined);
  assert.equal(visible('chen').info.code, undefined);
  assert.equal(a.contactPhone, undefined);
});

test('同一编号仅冻结一次，回执不下发，改参数不能复用编号', () => {
  const s = R.newState(), q = { me: 'lin', action: 'createOrder', args: [{}], requestId: 'a'.repeat(32) };
  const submit = () => execute(s, q, () => create(s));
  const count = s.orders.length, first = submit();
  assert.equal(submit().result.id, first.result.id);
  assert.equal(s.orders.length, count + 1);
  assert.equal(R.viewFor(s, 'admin').settings.receipts, undefined);
  q.args = [{ reward: 3 }];
  assert.throws(submit, /内容/);
  balances(s);
});

test('旧口令的失败回复晚到、切换身份断网都不能破坏当前会话', async () => {
  let reply;
  const { Store } = browser(async (_, options) => {
    const q = JSON.parse(options.body);
    if (q.code === 'OLD') return new Promise(resolve => { reply = () => resolve({ json: () => ({ badCode: true }) }); });
    if (q.me === 'chen') throw Error();
    return { json: () => ({ ok: true, state: { who: q.me }, version: 1 }) };
  });
  const old = Store.join('old');
  await Store.join('new');
  reply();
  await assert.rejects(old);
  assert.ok(Store.joined());
  await Store.as('lin');
  await assert.rejects(Store.as('chen'));
  assert.equal(Store.read().who, 'lin');
});

test('丢失回复后重试复用编号，成功后再下相同订单使用新编号', async () => {
  const ids = [];
  const { Store } = browser(async (_, options) => {
    const q = JSON.parse(options.body);
    if (q.requestId && ids.push(q.requestId) === 1) throw Error();
    return { json: () => ({ ok: true, state: {}, version: 1 }) };
  });
  await Store.join('test');
  await Store.as('lin');
  await assert.rejects(Store.createOrder('lin', {}));
  await Store.createOrder('lin', {});
  await Store.createOrder('lin', {});
  assert.match(ids[0], /^[a-f0-9]{32}$/);
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[1], ids[2]);
});

test('消息按用户保留，其他人的通知不会挤掉我的消息', () => {
  const s = R.newState();
  A.adminPause(s, 'chen');
  const first = s.notices[0].id;
  for (let i = 0; i < 205; i++) A.adminPause(s, 'lin');
  assert.equal(s.notices.filter(n => n.userId === 'lin').length, 200);
  assert.ok(s.notices.some(n => n.id === first));
});

test('空订单返回业务提示，不改变状态', () => {
  const s = R.newState();
  assert.throws(() => U.createOrder(s, 'lin', null), { rule: true });
  balances(s);
});
