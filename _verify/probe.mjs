/** 定向探针：删除用户接口实际返回什么 */
const BASE = 'http://127.0.0.1:9210';

const req = async (path, { method = 'GET', token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text };
};

const t = (await req('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } })).text;
const token = JSON.parse(t).token;

const uname = `probe${Date.now().toString(36).slice(-5)}`;
const created = await req('/api/users', {
  method: 'POST',
  token,
  body: { username: uname, name: '探针账号', role: 'viewer', password: 'probe123' },
});
console.log('创建用户:', created.status, created.text);
const uid = JSON.parse(created.text).user.id;

const patched = await req(`/api/users/${uid}`, { method: 'PATCH', token, body: { status: 'disabled' } });
console.log('停用用户:', patched.status, patched.text);

const del = await req(`/api/users/${uid}`, { method: 'DELETE', token });
console.log('删除用户:', del.status, del.text);

console.log('--- 非法 slug 归一化行为 ---');
const form = new FormData();
form.append('relPaths', JSON.stringify(['index.html']));
form.append('name', '非法标识探针');
form.append('slug', '!!!');
form.append('version', 'v1.0.0');
form.append('files', new Blob(['<h1>x</h1>'], { type: 'text/html' }), 'index.html');
const r = await fetch(BASE + '/api/projects', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
const txt = await r.text();
console.log('slug="!!!" ->', r.status, txt.slice(0, 240));
