// 联网版的数据：存在腾讯云，所有手机看到同一份。规则在云函数里执行，网页只负责发请求。
// 用法和 store.js 一样，只是修改数据的操作要等网络，所以返回 Promise。
window.CloudStore = (function () {
  const C = window.CONFIG, R = window.makeRules(C);
  const EMPTY = { users: [], orders: [], ledger: [], notices: [], settings: { open: true, announcement: '' } };

  // 本机测试时可以换成自己电脑上的接口
  const API = (location.hostname === 'localhost' && localStorage.getItem('cloud-api')) || C.cloudApi;

  let code = localStorage.getItem('cloud-code') || ''; // 测试口令
  let me = '';
  let version = 0;      // 手里这份数据的版本，没变化时服务器就不用重新发
  let data = EMPTY;
  let photos = {};    // 已经下载的照片
  let changed = () => {};

  function fail(msg) { throw new Error(msg); }

  // 每次切换成功后旧请求全部失效，即使又换回同一身份。
  let generation = 0;
  let pending = new Map();
  function replaceSession(nextCode, who, response) {
    generation++;
    code = nextCode;
    me = who;
    version = response ? response.version : 0;
    data = response ? response.state : EMPTY;
    photos = {};
    pending = new Map();
  }

  function leave() {
    replaceSession('', '', null);
    localStorage.removeItem('cloud-code');
  }

  async function post(body, candidate = code) {
    const started = generation;
    let r;
    try {
      const res = await fetch(API, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ code: candidate, me, ...body })
      });
      r = await res.json();
    } catch (e) { fail('网络不通，请稍后再试'); }
    if (started !== generation) fail('身份已切换');
    if (r.badCode && candidate === code && code) {
      leave();
      changed();
    }
    if (!r.ok) fail(r.error || '服务器出错，请稍后再试');
    return r;
  }

  function take(r) {
    if (!r.state || r.version < version) return false;
    version = r.version;
    data = r.state;
    return true;
  }

  async function sync() {
    return !!code && take(await post({ version }));
  }

  function requestId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  async function act(name, args) {
    // 回复丢失时，原样重试沿用同一个编号。每种操作只留最近一次，避免堆积照片。
    const key = JSON.stringify(args);
    const last = pending.get(name);
    const ticket = last && last.key === key ? last : { key, id: requestId() };
    pending.set(name, ticket);
    const r = await post({ action: name, args, requestId: ticket.id });
    if (pending.get(name) === ticket) pending.delete(name);
    take(r);
    return r.result;
  }

  const store = {
    cloud: true,
    read: () => Object.assign({}, data, { photos }),
    expire: () => 0, // 超时由云函数处理
    limitOf: R.limitOf, carrying: R.carrying, blockReason: R.blockReason,
    verifiedPhone: () => null,

    joined: () => !!code,
    leave,
    join: async input => {
      const candidate = String(input).trim().toUpperCase();
      if (!candidate) fail('请填写测试口令');
      const r = await post({ me: '' }, candidate);
      localStorage.setItem('cloud-code', candidate);
      replaceSession(candidate, '', r);
    },
    // 请求失败时保留原身份和对应数据，避免新身份读到旧数据。
    as: async id => {
      if (!code || (id === me && version)) return;
      const r = await post({ me: id });
      replaceSession(code, id, r);
    },
    sync,
    onChange: fn => { changed = fn; },
    photo: async id => {
      if (!id || id === 'sample' || id in photos) return;
      const cache = photos;
      cache[id] = null; // 正在下载
      try { cache[id] = (await post({ photo: id })).src || ''; } catch (e) { delete cache[id]; return; }
      if (cache === photos) changed();
    },
    reset: () => act('reset', [])
  };

  [R.forUser, R.forAdmin].forEach(list => Object.keys(list).forEach(name => {
    // 第一个参数是操作的人，服务器已经知道，不用再发
    store[name] = (...args) => act(name, list === R.forUser ? args.slice(1) : args);
  }));

  // 定时看看有没有新变化。云函数按运行时间计费，所以没人用时要停下来：
  // 5 分钟内碰过屏幕，4 秒一次；之后如果还有进行中的订单，15 秒一次，最多 40 分钟；其余时候不问，碰一下屏幕就恢复
  function interval() {
    const idle = Date.now() - touched;
    if (idle < 5 * 60000) return 4000;
    const open = data.orders.some(o => (o.buyerId === me || o.runnerId === me) && (o.status === 'waiting' || o.status === 'accepted'));
    return open && idle < 40 * 60000 ? 15000 : Infinity;
  }
  let touched = Date.now(), last = 0, waiting = false;
  ['click', 'input', 'touchstart'].forEach(e => document.addEventListener(e, () => { touched = Date.now(); }, { passive: true }));
  async function poll() {
    if (waiting || !code || !version || document.hidden) return;
    if (Date.now() - last < interval()) return;
    waiting = true;
    last = Date.now();
    try { if (await sync()) changed(); } catch (e) { /* 断网时下次再试 */ }
    waiting = false;
  }
  store.startPolling = () => {
    setInterval(poll, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); last = 0; poll(); } });
  };
  return store;
})();

// 用哪一份数据：看网页放在哪里。本机测试时可以在网址后面加 ?cloud
window.Store = location.hostname === window.CONFIG.cloudHost || (location.hostname === 'localhost' && /[?&]cloud\b/.test(location.search))
  ? window.CloudStore : window.LocalStore;
