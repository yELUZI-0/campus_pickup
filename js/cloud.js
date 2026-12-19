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
  const photos = {};    // 已经下载的照片
  let changed = () => {};

  function fail(msg) { throw new Error(msg); }

  async function post(body) {
    let r;
    try {
      // 用 text/plain 可以少发一次预检请求
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ code, me }, body)) });
      r = await res.json();
    } catch (e) { fail('网络不通，请稍后再试'); }
    if (r.badCode) leave();
    if (!r.ok) fail(r.error || '服务器出错，请稍后再试');
    return r;
  }

  // 收到新数据。如果等待期间换了身份，或者手里的已经更新，就丢掉
  function take(r, who) {
    if (who !== me || !r.state || r.version < version) return false;
    version = r.version;
    data = r.state;
    return true;
  }

  async function sync() {
    if (!code) return false;
    const who = me;
    return take(await post({ version }), who);
  }

  async function act(name, args) {
    const who = me;
    const r = await post({ action: name, args });
    take(r, who);
    return r.result;
  }

  function leave() {
    code = '';
    localStorage.removeItem('cloud-code');
    version = 0;
    data = EMPTY;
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
      code = String(input).trim().toUpperCase();
      if (!code) fail('请填写测试口令');
      version = 0;
      try { await sync(); } catch (e) { leave(); throw e; }
      localStorage.setItem('cloud-code', code);
    },
    // 换身份：每个人能看到的数据不同，要重新取
    as: async id => {
      if (id === me && version) return;
      me = id;
      version = 0;
      await sync();
    },
    sync,
    onChange: fn => { changed = fn; },
    photo: async id => {
      if (!id || id === 'sample' || id in photos) return;
      photos[id] = null; // 正在下载
      try { photos[id] = (await post({ photo: id })).src || ''; } catch (e) { delete photos[id]; return; }
      changed();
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
    if (waiting || !code || document.hidden) return;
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
