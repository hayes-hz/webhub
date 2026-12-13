import { PUBLIC_BASE } from './config.js';
import { getDb, save } from './store.js';

/** 真实发起 HTTP 请求探测线上站点，而不是读缓存状态 */
export async function checkProject(project, { persist = true } = {}) {
  const url = `${PUBLIC_BASE}/sites/${project.slug}/${project.entry || 'index.html'}`;
  const startedAt = Date.now();
  let httpStatus = 0;
  let bytes = 0;
  let error = null;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
    httpStatus = res.status;
    const body = await res.text();
    bytes = Buffer.byteLength(body);
    if (!res.ok) error = `HTTP ${res.status}`;
    else if (!bytes) error = '响应内容为空';
  } catch (e) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    error = timeout ? '请求超时（8s）' : e?.cause?.code || e?.message || '请求失败';
  }

  const result = {
    at: new Date().toISOString(),
    ok: !error,
    httpStatus,
    ms: Date.now() - startedAt,
    bytes,
    error,
    url,
  };
  if (persist) {
    project.lastCheck = result;
    project.status = result.ok ? 'online' : 'offline';
    save();
  }
  return result;
}

export const checkAll = (projects) => Promise.all((projects || []).map((p) => checkProject(p)));

/** 周期性全量巡检，默认 60s（可在 data.json 的 settings.healthIntervalSec 调整） */
export function startScheduler() {
  const seconds = Math.max(15, Number(getDb().settings.healthIntervalSec) || 60);
  const timer = setInterval(() => {
    const projects = getDb().projects.filter((p) => p.entry);
    checkAll(projects).catch(() => {});
  }, seconds * 1000);
  timer.unref?.();
  return { timer, seconds };
}
