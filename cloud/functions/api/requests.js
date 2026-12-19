// 回执和订单在同一笔事务里提交。只存摘要和返回编号，不保存请求原文或照片。
const crypto = require('crypto');
const MAX_RECEIPTS = 100;

function execute(s, q, apply) {
  const id = q.requestId;
  if (id === undefined) return { result: apply() }; // 兼容旧网页
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) {
    throw Object.assign(new Error('请求编号不正确'), { rule: true });
  }
  const digest = crypto.createHash('sha256')
    .update(JSON.stringify([q.me, q.action, q.args])).digest('hex');
  const previous = (s.settings.receipts || []).find(x => x.id === id);
  if (previous) {
    if (previous.digest !== digest) throw Object.assign(new Error('请求内容已改变，请重新提交'), { rule: true });
    return { replay: true, result: previous.result };
  }

  const result = apply();
  // reset 会换掉 settings，所以要在操作之后再取回执列表。
  const receipt = { id, digest, result: result && result.id ? { id: result.id } : null };
  s.settings.receipts = [receipt, ...(s.settings.receipts || [])].slice(0, MAX_RECEIPTS);
  return { result };
}

module.exports = { execute };
