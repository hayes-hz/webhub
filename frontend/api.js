const TOKEN_KEY = 'webhub_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 200) };
  }
  if (!res.ok) {
    const err = new Error(data?.message || `请求失败（HTTP ${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 组装 multipart：relPaths 必须先于 files 追加，后端按顺序配对 */
export function buildForm(files, fields = {}) {
  const form = new FormData();
  form.append('relPaths', JSON.stringify(files.map((f) => f.rel)));
  for (const [key, value] of Object.entries(fields)) form.append(key, value ?? '');
  for (const f of files) form.append('files', f.file, f.rel.split('/').pop());
  return form;
}
