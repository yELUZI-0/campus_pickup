// 演示版的数据：存在自己的浏览器里，不需要网络。规则在 rules.js。
window.LocalStore = (function () {
  const KEY = 'campus-pickup-v4';
  const C = window.CONFIG, R = window.makeRules(C);

  let sms = null;      // 刚发出的验证码
  let verified = null; // 刚验证过、还没注册的手机号

  function fail(msg) { throw new Error(msg); }

  function read() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.users && s.orders && s.notices) {
        s.orders.forEach(o => { o.events = o.events || []; }); // 旧数据里没有的内容，补上空的
        return s;
      }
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
    R.expire(s);
    const result = fn(s);
    write(s);
    return result;
  }

  function reset() {
    const s = R.newState();
    ['campus-pickup-v1', 'campus-pickup-v2', 'campus-pickup-v3'].forEach(k => localStorage.removeItem(k)); // 清掉旧版本的数据
    write(s);
    return s;
  }

  const store = {
    KEY, cloud: false, read, reset,
    limitOf: R.limitOf, carrying: R.carrying, blockReason: R.blockReason,
    expire: () => {
      const s = read();
      const n = R.expire(s);
      if (n) write(s);
      return n;
    },

    // 演示版没有短信，验证码直接返回给页面显示
    sendCode: phone => {
      if (!/^\d{11}$/.test(phone)) fail('请填写11位手机号');
      sms = { phone, code: String(1000 + Math.floor(Math.random() * 9000)), at: Date.now() };
      return sms.code;
    },
    // 验证通过：老用户返回用户，新号码返回 null，接着去填资料
    login: (phone, code) => {
      if (!sms || sms.phone !== phone || Date.now() - sms.at > 5 * 60000) fail('请先获取验证码');
      if (sms.code !== String(code).trim()) fail('验证码不对');
      verified = phone;
      sms = null;
      return read().users.find(u => u.phone === phone) || null;
    },
    verifiedPhone: () => verified
  };

  // 其余操作直接用 rules.js 里的规则，例如 store.receive(用户, 订单)
  [R.forUser, R.forAdmin].forEach(list => Object.keys(list).forEach(name => {
    store[name] = (...args) => change(s => list[name](s, ...args));
  }));
  store.register = d => {
    const u = change(s => R.forUser.register(s, d, verified));
    verified = null;
    return u;
  };
  return store;
})();
