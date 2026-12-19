// 联网版的云函数：网页的每个请求都到这里。流程是 读数据 → 按规则修改 → 写回数据库 → 把这个人能看的部分发回去。
// 规则在 shared/rules.js，由 cloud/deploy.sh 从 js/ 复制过来，不要直接改那一份。
const { execute } = require('./requests');
const crypto = require('crypto');
const tcb = require('@cloudbase/node-sdk');

global.window = {};
require('./shared/school.js');
require('./shared/config.js');
require('./shared/rules.js');
const C = window.CONFIG, R = window.makeRules(C);

const app = tcb.init({ env: tcb.SYMBOL_DEFAULT_ENV });
const LISTS = ['users', 'orders', 'ledger', 'notices'];

// 可以直接显示给用户的错误
const refuse = msg => Object.assign(new Error(msg), { rule: true });

async function rpc(name, args) {
  const { data, error } = await app.rdb().rpc(name, args);
  if (error) throw new Error(name + ': ' + JSON.stringify(error));
  return data;
}

function apply(s, me, action, args) {
  if (action === 'reset') return Object.assign(s, R.newState(), { wipe: true });
  if (action === 'addSamples') return R.forAdmin.addSamples(s);
  if (me === 'admin') {
    if (!Object.hasOwn(R.forAdmin, action)) throw refuse('不能这样操作');
    return R.forAdmin[action](s, ...args);
  }
  // 测试阶段用固定的几个身份，所以不开放注册和注销
  if (!Object.hasOwn(R.forUser, action) || action === 'register' || action === 'closeAccount') throw refuse('不能这样操作');
  if (!s.users.some(u => u.id === me && !u.closed)) throw refuse('请先选择身份');
  if (action === 'deliverOrders' && args[1] !== 'sample' && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,700000}$/.test(args[1])) throw refuse('照片太大或格式不对，请换一张');
  return R.forUser[action](s, me, ...args);
}

// 比较修改前后，只写有变化的记录
function diff(before, s) {
  const changes = {};
  LISTS.forEach(k => {
    const now = new Map(s[k].map(x => [x.id, JSON.stringify(x)]));
    changes[k] = {
      set: s[k].filter(x => s.wipe || before[k].get(x.id) !== now.get(x.id)),
      del: s.wipe ? [] : [...before[k].keys()].filter(id => !now.has(id))
    };
  });
  changes.photos = { set: Object.keys(s.photos).map(id => ({ id, src: s.photos[id] })), del: [] };
  return changes;
}

async function handle(q) {
  const me = String(q.me || ''), action = q.action ? String(q.action) : '';
  const args = Array.isArray(q.args) ? q.args : [];
  const hash = crypto.createHash('sha256').update(String(q.code || '').trim().toUpperCase()).digest('hex');
  const known = action || q.photo ? -1 : Number(q.version) || -1;

  // 两个人同时操作时，后写的那个会发现版本变了，重新读一遍再算
  for (let i = 0; i < 10; i++) {
    const s = await rpc('load_state', { p_hash: hash, p_version: known, p_now: Date.now() });
    if (s.bad) return { ok: false, badCode: true, error: '测试口令不对' };
    if (s.same) return { ok: true, version: s.version };

    if (q.photo) {
      const id = String(q.photo);
      if (me !== 'admin' && !s.orders.some(o => o.photoId === id && (o.buyerId === me || o.runnerId === me))) throw refuse('没有权限查看');
      const { data, error } = await app.rdb().from('app_photos').select('data').eq('id', id);
      if (error) throw new Error('photo: ' + JSON.stringify(error));
      return { ok: true, src: data[0] ? data[0].data.src : '' };
    }

    const before = {};
    LISTS.forEach(k => { before[k] = new Map(s[k].map(x => [x.id, JSON.stringify(x)])); });
    s.photos = {};
    const first = !s.users.length; // 数据库还是空的，放入演示数据
    if (first) Object.assign(s, R.newState(), { wipe: true });
    let n = R.expire(s), version = s.version, result;
    if (action) {
      const outcome = execute(s, q, () => apply(s, me, action, args));
      result = outcome.result;
      if (!outcome.replay) n = 1;
    }
    if (n || first) {
      version = await rpc('commit_state', {
        p_version: s.version, p_next_no: s.nextNo, p_settings: s.settings, p_next_due: R.nextDue(s), p_wipe: !!s.wipe, p_changes: diff(before, s)
      });
      // 冲突时数据库返回 0，但工具包会把 0 变成 {}，所以只有拿到数字版本号才算写成功
      if (!(Number.isInteger(version) && version > 0)) { await new Promise(r => setTimeout(r, 30 + Math.random() * 120)); continue; }
    }
    return { ok: true, version, state: R.viewFor(s, me), result: result && result.id ? { id: result.id } : undefined };
  }
  throw refuse('现在操作的人太多，请再试一次');
}

exports.main = async event => {
  let body;
  try {
    // 新版云函数直接把请求内容交过来：网页发的是文字，命令行测试时是对象
    const q = typeof event === 'string' ? JSON.parse(event || '{}') : event;
    body = await handle(q || {});
  } catch (e) {
    if (!e.rule) console.error(e);
    body = { ok: false, error: e.rule ? e.message : '服务器出错，请稍后再试' };
  }
  return { statusCode: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
};
