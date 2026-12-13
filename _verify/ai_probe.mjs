/** AI 助手接口链路探针：知识库状态 / 检索降级 / 模型配置 / 错误分支 / 权限 */
const BASE = 'http://127.0.0.1:9210';

const request = async (path, { method = 'GET', token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
};

const login = async (u, p) =>
  (await request('/api/auth/login', { method: 'POST', body: { username: u, password: p } })).data?.token;

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' —— ' + detail : ''}`);
};

const admin = await login('admin', 'admin123');
const ops = await login('ops', 'ops123456');
const guest = await login('guest', 'guest123');

console.log('\n重置为未配置状态（保证探针可重复运行）');
const resetCfg = await request('/api/ai/config', {
  token: admin,
  method: 'PUT',
  body: { clearKey: true, baseUrl: '', model: '', temperature: 0.2, topK: 5 },
});
check('起始状态为未配置', resetCfg.data?.ai?.configured === false && resetCfg.data?.ai?.topK === 5,
  JSON.stringify(resetCfg.data?.ai));

console.log('\n知识库状态');
const status = await request('/api/ai/status', { token: admin });
check('状态接口返回知识库与模型配置', status.data?.knowledge?.chunkCount > 0,
  `${status.data?.knowledge?.docCount} 文档 / ${status.data?.knowledge?.chunkCount} 片段`);
check('初始状态未配置模型', status.data?.ai?.configured === false, `configured=${status.data?.ai?.configured}`);

console.log('\n问答（未配置模型 → 纯检索降级）');
const chat1 = await request('/api/ai/chat', { token: admin, method: 'POST', body: { question: '上传文件有什么大小和数量限制？' } });
check('返回检索片段（未配置时按默认 topK=5）', chat1.data?.sources?.length === 5, `命中 ${chat1.data?.sources?.length} 条`);
check('降级模式标记为 search', chat1.data?.mode === 'search', `mode=${chat1.data?.mode}`);
check('命中正确的条款（第八条 体积与数量上限）', /第八条/.test(chat1.data?.sources?.[0]?.text || ''),
  (chat1.data?.sources?.[0]?.text || '').slice(0, 40));
const chatEmpty = await request('/api/ai/chat', { token: admin, method: 'POST', body: { question: '今天天气怎么样' } });
check('无关问题不硬凑片段', chatEmpty.data?.sources?.length === 0 && /没有检索到/.test(chatEmpty.data?.answer || ''));
const chatBad = await request('/api/ai/chat', { token: admin, method: 'POST', body: { question: '   ' } });
check('空问题被拒', chatBad.status === 400, `HTTP ${chatBad.status}`);
const chatLong = await request('/api/ai/chat', { token: admin, method: 'POST', body: { question: 'x'.repeat(1001) } });
check('超长问题被拒', chatLong.status === 400, `HTTP ${chatLong.status}`);

console.log('\n模型配置');
const cfgDenied = await request('/api/ai/config', { token: guest, method: 'PUT', body: { baseUrl: 'http://x' } });
check('访客不能修改模型配置', cfgDenied.status === 403, `HTTP ${cfgDenied.status}`);
const cfgSave = await request('/api/ai/config', {
  token: admin,
  method: 'PUT',
  body: { baseUrl: 'http://127.0.0.1:59999/v1/', model: 'probe-model', apiKey: 'sk-probe-1234567890abcd', temperature: 0.1, topK: 4 },
});
check('管理员保存配置成功', cfgSave.status === 200 && cfgSave.data?.ai?.configured === true, JSON.stringify(cfgSave.data?.ai));
check('Base URL 末尾斜杠被规整', cfgSave.data?.ai?.baseUrl === 'http://127.0.0.1:59999/v1', cfgSave.data?.ai?.baseUrl);
check('设置页 topK 生效', cfgSave.data?.ai?.topK === 4, `topK=${cfgSave.data?.ai?.topK}`);
check('接口只回密钥掩码，不回传明文', typeof cfgSave.data?.ai?.keyMask === 'string'
  && !JSON.stringify(cfgSave.data).includes('1234567890abcd'), `keyMask=${cfgSave.data?.ai?.keyMask}`);

const status2 = await request('/api/ai/status', { token: admin });
check('状态接口同样不泄露密钥', !JSON.stringify(status2.data).includes('sk-probe'), '');

console.log('\n问答（已配置但地址不可达 → 错误分支）');
const chat2 = await request('/api/ai/chat', { token: admin, method: 'POST', body: { question: '健康检查判定在线的标准是什么？' } });
check('模型不可达时返回明确错误而非崩溃', chat2.status === 200 && chat2.data?.mode === 'error',
  `${chat2.data?.notice || ''}`.slice(0, 90));
check('失败时仍返回命中的条例片段', chat2.data?.sources?.length > 0, `命中 ${chat2.data?.sources?.length} 条`);

console.log('\n索引重建与权限');
const reindexGuest = await request('/api/ai/reindex', { token: guest, method: 'POST' });
check('访客不能重建索引', reindexGuest.status === 403, `HTTP ${reindexGuest.status}`);
const reindexOps = await request('/api/ai/reindex', { token: ops, method: 'POST' });
check('运维可以重建索引', reindexOps.status === 200 && reindexOps.data?.knowledge?.chunkCount > 0,
  `${reindexOps.data?.knowledge?.chunkCount} 片段`);

console.log('\n收尾：清除探针写入的密钥与地址，恢复未配置状态');
const cleared = await request('/api/ai/config', {
  token: admin,
  method: 'PUT',
  body: { clearKey: true, baseUrl: '', model: '', temperature: 0.2, topK: 5 },
});
check('探测残留已清空', cleared.data?.ai?.configured === false && cleared.data?.ai?.keyMask === '',
  JSON.stringify(cleared.data?.ai));

console.log(`\n总计 ${pass + fail} 项：通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
