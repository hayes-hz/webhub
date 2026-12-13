import fs from 'node:fs';
import path from 'node:path';
import { PUBLISH_DIR, STORAGE_DIR } from './config.js';

/** 把上传时携带的相对路径清洗成安全的、以 / 分隔的站内路径 */
export function sanitizeRel(input, fallback = 'file') {
  const parts = String(input || '')
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:/, '')
    .split('/')
    .filter((p) => p && p !== '.' && p !== '..')
    .map((p) => p.replace(/[<>:"|?*\u0000-\u001f]/g, '_').trim())
    .filter(Boolean);
  return parts.length ? parts.join('/') : fallback;
}

/** 上传快照目录：重新部署的还原来源 */
export const sourceRoot = (projectId) => path.join(STORAGE_DIR, projectId, 'source');
/** 线上发布目录：被 /sites/<slug>/ 直接静态托管 */
export const siteRoot = (slug) => path.join(PUBLISH_DIR, slug);

export function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** files: [{ rel, buffer }] —— 写入前清理目标目录，保证发布目录与快照一致 */
export function writeFiles(root, files) {
  resetDir(root);
  const base = path.resolve(root);
  for (const f of files) {
    const target = path.resolve(path.join(root, ...sanitizeRel(f.rel).split('/')));
    if (target !== base && !target.startsWith(base + path.sep)) {
      throw new Error(`非法文件路径：${f.rel}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.buffer);
  }
  return files.length;
}

/**
 * 逐文件递归复制。
 * 不用 fs.cpSync：实测在含中文的项目路径下（D:\Mythought\Web项目管理-webhub）
 * cpSync 会让进程直接终结 —— 无 JS 异常、无 stderr、退出码 127，改手写递归后正常。
 */
function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(from, to);
    else fs.copyFileSync(from, to);
  }
}

export function copyTree(src, dst) {
  resetDir(dst);
  if (!fs.existsSync(src)) throw new Error('源文件快照不存在，请重新上传文件');
  copyDirRecursive(src, dst);
  return listFiles(dst).length;
}

function walk(dir, base, out) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, base, out);
    else if (e.isFile()) out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

export const listFiles = (dir) => walk(dir, dir, []);

/** 入口探测：优先根目录 index.html，否则取层级最浅的第一个 .html */
export function findEntry(dir) {
  const all = listFiles(dir);
  if (!all.length) return null;
  if (all.includes('index.html')) return 'index.html';
  const html = all.filter((f) => /\.html?$/i.test(f));
  if (!html.length) return null;
  html.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return html[0];
}

export function dirSize(dir) {
  let total = 0;
  for (const rel of listFiles(dir)) {
    try {
      total += fs.statSync(path.join(dir, ...rel.split('/'))).size;
    } catch {
      /* 忽略瞬时读取失败 */
    }
  }
  return total;
}

export function removeProjectFiles(projectId, slug) {
  fs.rmSync(path.join(STORAGE_DIR, projectId), { recursive: true, force: true });
  fs.rmSync(siteRoot(slug), { recursive: true, force: true });
}
