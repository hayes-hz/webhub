/**
 * Webhub 端到端验收脚本（Node 22 原生 fetch / FormData，无第三方依赖）
 * 用法：node e2e.mjs [baseUrl]   默认 http://127.0.0.1:9210
 */
const BASE = process.argv[2] || 'http://127.0.0.1:9210';

let pass = 0;
let fail = 0;
const results = [];

function check(name, ok, detail = '') {
  if (ok) {
    pass += 1;
    results.push(`  [PASS] ${name}${detail ? ' —— ' + detail : ''}`);
  } else {
    fail += 1;
    results.push(`  [FAIL] ${name}${detail ? ' —— ' + detail : ''}`);
  }
}

async function request(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, text };
}

const login = async (username, password) => {
  const r = await request('/api/auth/login', { method: 'POST', body: { username, password } });
  return r.data?.token;
};

const bundle = (files) => {
  const form = new FormData();
  form.append('relPaths', JSON.stringify(files.map((f) => f.rel)));
  for (const [k, v] of Object.entries(files.fields || {})) form.append(k, v);
  for (const f of files) {
    form.append('files', new Blob([f.content], { type: 'text/html' }), f.rel.split('/').pop());
  }
  return form;
};

const slug = `e2e-${Date.now().toString(36)}`;

const run = async () => {
  console.log(`\nWebhub 端到端验收 @ ${BASE}`);
  console.log(`测试项目标识：${slug}\n`);

  // ---- 1. 鉴权 ----
  const admin = await login('admin', 'admin123');
  check('管理员登录返回 token', Boolean(admin));

  const noAuth = await request('/api/projects');
  check('未携带 token 访问受保护接口被拒', noAuth.status === 401, `HTTP ${noAuth.status}`);

  const badLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'wrong-password' },
  });
  check('错误密码登录被拒', badLogin.status === 401, `HTTP ${badLogin.status}`);

  // ---- 2. 上传即发布 ----
  const v1 = [
    { rel: 'index.html', content: '<!doctype html><title>E2E v1</title><h1>E2E v1</h1><script src="assets/app.js"></script>' },
    { rel: 'assets/app.js', content: 'console.log("v1");' },
  ];
  v1.fields = { name: 'E2E 端到端测试站点', slug, version: 'v0.1.0', description: '自动化验收创建' };

  const created = await request('/api/projects', { method: 'POST', token: admin, form: bundle(v1) });
  const project = created.data?.project;
  check('上传文件后创建项目并自动发布', created.status === 201 && Boolean(project), `HTTP ${created.status}`);
  check('生成可访问网址', Boolean(project?.url?.includes(`/sites/${slug}/`)), project?.url);
  check('自动探测入口文件（含子目录资源）', project?.entry === 'index.html', `entry=${project?.entry}`);
  check('统计文件数量', project?.fileCount === 2, `fileCount=${project?.fileCount}`);
  check('创建后立即健康检查为在线', project?.lastCheck?.ok === true && project?.lastCheck?.httpStatus === 200,
    `HTTP ${project?.lastCheck?.httpStatus} · ${project?.lastCheck?.ms}ms`);

  const site1 = await request(`/sites/${slug}/`);
  check('发布地址可直接访问且内容正确', site1.status === 200 && site1.text.includes('E2E v1'), `HTTP ${site1.status}`);
  const asset1 = await request(`/sites/${slug}/assets/app.js`);
  check('子目录静态资源可访问', asset1.status === 200 && asset1.text.includes('v1'), `HTTP ${asset1.status}`);

  const savedToken = await login('admin', 'admin123');
  check('重复登录签发有效 token', Boolean(savedToken));

  // ---- 3. 健康检查 ----
  const checked = await request(`/api/projects/${project.id}/check`, { method: 'POST', token: admin });
  check('单个项目手动巡检返回耗时与状态码',
    checked.data?.check?.ok === true && checked.data?.check?.ms >= 0,
    `HTTP ${checked.data?.check?.httpStatus} · ${checked.data?.check?.ms}ms · ${checked.data?.check?.bytes} bytes`);

  const checkAll = await request('/api/projects/check-all', { method: 'POST', token: admin });
  check('全量巡检返回在线/异常计数', typeof checkAll.data?.online === 'number', JSON.stringify(checkAll.data));

  // ---- 4. 重新部署 ----
  const before = (await request(`/api/projects/${project.id}`, { token: admin })).data.project.deployCount;
  const redeploy = await request(`/api/projects/${project.id}/redeploy`, { method: 'POST', token: admin });
  check('重新部署成功且部署次数 +1',
    redeploy.status === 200 && redeploy.data?.project?.deployCount === before + 1,
    `${before} -> ${redeploy.data?.project?.deployCount}`);
  check('重新部署后发布内容仍在', (await request(`/sites/${slug}/`)).text.includes('E2E v1'));

  // ---- 5. 更新版本 ----
  const v2 = [{ rel: 'index.html', content: '<!doctype html><title>E2E v2</title><h1>E2E v2 已更新</h1>' }];
  v2.fields = { name: 'E2E 端到端测试站点', version: '', description: '自动化验收更新' };
  const updated = await request(`/api/projects/${project.id}/update`, { method: 'POST', token: admin, form: bundle(v2) });
  check('上传新版本自动递进版本号（补丁位 +1）',
    updated.status === 200 && updated.data?.project?.version === 'v0.1.1',
    `${project.version} -> ${updated.data?.project?.version}`);
  const site2 = await request(`/sites/${slug}/`);
  check('线上内容已切换为新版本', site2.text.includes('E2E v2 已更新'));
  check('旧文件被清理（assets/app.js 应 404）', (await request(`/sites/${slug}/assets/app.js`)).status === 404);
  check('更新后健康检查为在线', updated.data?.project?.lastCheck?.ok === true);

  // ---- 6. 部署记录 ----
  const records = await request(`/api/deployments?projectId=${project.id}`, { token: admin });
  const actions = (records.data?.items || []).map((d) => d.action);
  check('部署记录完整记录 create / redeploy / update',
    ['create', 'redeploy', 'update'].every((a) => actions.includes(a)),
    actions.join(' > '));
  const first = records.data?.items?.[0];
  check('记录包含时间 / 版本 / 操作人 / 结果',
    Boolean(first?.at && first?.version && first?.operator && first?.status),
    `${first?.at} · ${first?.version} · ${first?.operatorName} · ${first?.status}`);
  const filtered = await request('/api/deployments?status=failed&page=1&pageSize=5', { token: admin });
  check('部署记录支持按结果筛选与分页', Array.isArray(filtered.data?.items) && filtered.data.pageSize === 5);

  // ---- 7. 权限 ----
  const viewerLogin = await request('/api/auth/login', { method: 'POST', body: { username: 'guest', password: 'guest123' } });
  const viewer = viewerLogin.data?.token;
  const viewerCreate = await request('/api/projects', { method: 'POST', token: viewer, form: bundle(v1) });
  check('访客角色无法新建项目', viewerCreate.status === 403, `HTTP ${viewerCreate.status}`);
  const viewerDelete = await request(`/api/projects/${project.id}`, { method: 'DELETE', token: viewer });
  check('访客角色无法删除项目', viewerDelete.status === 403, `HTTP ${viewerDelete.status}`);
  const viewerUsers = await request('/api/users', { token: viewer });
  check('访客角色无法访问用户管理', viewerUsers.status === 403, `HTTP ${viewerUsers.status}`);

  const opsLogin = await request('/api/auth/login', { method: 'POST', body: { username: 'ops', password: 'ops123456' } });
  const ops = opsLogin.data?.token;
  const opsUsers = await request('/api/users', { token: ops });
  check('运维角色无法访问用户管理', opsUsers.status === 403, `HTTP ${opsUsers.status}`);
  const opsRedeploy = await request(`/api/projects/${project.id}/redeploy`, { method: 'POST', token: ops });
  check('运维角色可以重新部署', opsRedeploy.status === 200, `HTTP ${opsRedeploy.status}`);
  check('运维部署记录以本人留痕',
    (await request(`/api/deployments?projectId=${project.id}`, { token: ops })).data.items[0].operator === 'ops');

  // ---- 8. 用户管理 ----
  const newUser = await request('/api/users', {
    method: 'POST',
    token: admin,
    body: { username: `tester${Date.now().toString(36).slice(-4)}`, name: '验收测试号', role: 'viewer', password: 'test1234' },
  });
  check('管理员可创建用户', newUser.status === 201 && newUser.data?.user?.role === 'viewer', `HTTP ${newUser.status}`);
  const newUserLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: newUser.data.user.username, password: 'test1234' },
  });
  check('新用户可登录', Boolean(newUserLogin.data?.token));
  const disabled = await request(`/api/users/${newUser.data.user.id}`, {
    method: 'PATCH',
    token: admin,
    body: { status: 'disabled' },
  });
  check('管理员可停用用户', disabled.data?.user?.status === 'disabled');
  const disabledLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: newUser.data.user.username, password: 'test1234' },
  });
  check('停用后无法登录', disabledLogin.status === 403, `HTTP ${disabledLogin.status}`);
  const delUser = await request(`/api/users/${newUser.data.user.id}`, { method: 'DELETE', token: admin });
  check('管理员可删除用户', delUser.status === 200, `HTTP ${delUser.status} · ${delUser.data?.message || 'ok'}`);
  const delSelf = await request('/api/users/' + (await request('/api/auth/me', { token: admin })).data.user.id, {
    method: 'DELETE',
    token: admin,
  });
  check('禁止删除当前登录账号', delSelf.status === 400, `HTTP ${delSelf.status}`);

  // ---- 9. 参数校验 ----
  const badSlug = [{ rel: 'index.html', content: '<h1>x</h1>' }];
  badSlug.fields = { name: '非法标识测试', slug: '!!!', version: 'v1' };
  const slugRes = await request('/api/projects', { method: 'POST', token: admin, form: bundle(badSlug) });
  check('无法推导访问标识时被拒（不做静默兜底）', slugRes.status === 400,
    `HTTP ${slugRes.status} · ${slugRes.data?.message}`);

  const cnSlug = [{ rel: 'index.html', content: '<h1>x</h1>' }];
  cnSlug.fields = { name: '中文名称且未填标识', slug: '', version: 'v1' };
  const cnRes = await request('/api/projects', { method: 'POST', token: admin, form: bundle(cnSlug) });
  check('中文名称且未填标识时明确报错而非生成随机标识', cnRes.status === 400,
    `HTTP ${cnRes.status} · ${cnRes.data?.message}`);

  const mixed = [{ rel: 'index.html', content: '<h1>mixed</h1>' }];
  mixed.fields = { name: '大小写与空格归一化测试', slug: ' Mixed Slug_01 ', version: 'v1.0.0' };
  const mixedRes = await request('/api/projects', { method: 'POST', token: admin, form: bundle(mixed) });
  check('大写 / 空格访问标识被归一化为规范值',
    mixedRes.status === 201 && mixedRes.data?.project?.slug === 'mixed-slug_01',
    `slug=${mixedRes.data?.project?.slug}`);
  if (mixedRes.status === 201) {
    await request(`/api/projects/${mixedRes.data.project.id}`, { method: 'DELETE', token: admin });
  }

  const noName = [{ rel: 'index.html', content: '<h1>x</h1>' }];
  noName.fields = { name: '', version: 'v1' };
  const nameRes = await request('/api/projects', { method: 'POST', token: admin, form: bundle(noName) });
  check('缺少项目名称被拒', nameRes.status === 400, `HTTP ${nameRes.status} · ${nameRes.data?.message}`);

  const noFile = [];
  noFile.fields = { name: '空文件测试', version: 'v1' };
  const fileRes = await request('/api/projects', { method: 'POST', token: admin, form: bundle(noFile) });
  check('未上传文件被拒绝', fileRes.status === 400, `HTTP ${fileRes.status} · ${fileRes.data?.message}`);

  const notFound = await request('/api/projects/not-exist-id', { token: admin });
  check('访问不存在项目返回 404', notFound.status === 404, `HTTP ${notFound.status}`);

  // ---- 10. 删除项目 ----
  const removed = await request(`/api/projects/${project.id}`, { method: 'DELETE', token: admin });
  check('删除项目成功', removed.status === 200);
  check('删除后发布地址立即失效', (await request(`/sites/${slug}/`)).status === 404);
  check('项目已从列表移除',
    !(await request('/api/projects', { token: admin })).data.items.some((p) => p.id === project.id));
  check('删除动作写入部署记录',
    (await request('/api/deployments?projectId=' + project.id, { token: admin })).data.items.some((d) => d.action === 'delete'));

  console.log(results.join('\n'));
  console.log(`\n总计 ${pass + fail} 项：通过 ${pass}，失败 ${fail}`);
  console.log(fail === 0 ? '结论：全部通过\n' : '结论：存在失败项，需要修复\n');
  process.exit(fail === 0 ? 0 : 1);
};

run().catch((e) => {
  console.error('验收脚本异常终止：', e);
  process.exit(2);
});
