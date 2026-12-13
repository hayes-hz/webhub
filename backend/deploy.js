import crypto from 'node:crypto';
import { PUBLIC_BASE } from './config.js';
import { getDb, nextId, save } from './store.js';
import { copyTree, dirSize, findEntry, siteRoot, sourceRoot } from './publish.js';

export const projectUrl = (p) =>
  `${PUBLIC_BASE}/sites/${p.slug}/${p.entry || 'index.html'}`;

/** 从上传快照重建发布目录并校验入口——「重新部署」与「版本更新」共用此逻辑 */
export function deployFromSource(project) {
  const src = sourceRoot(project.id);
  const dst = siteRoot(project.slug);
  const fileCount = copyTree(src, dst);
  const entry = findEntry(dst);
  if (!entry) {
    throw new Error('未找到可访问的 HTML 入口（需包含 index.html 或任意 .html 文件）');
  }
  const at = new Date().toISOString();
  project.entry = entry;
  project.fileCount = fileCount;
  project.sizeBytes = dirSize(dst);
  project.deployedAt = at;
  project.updatedAt = at;
  project.deployCount = (project.deployCount || 0) + 1;
  save();
  return { fileCount, entry, sizeBytes: project.sizeBytes, at };
}

/** 每次创建 / 重部署 / 更新 / 删除都留一条部署记录 */
export function logDeploy(project, { action, operator, status, message, version, files, sizeBytes }) {
  const db = getDb();
  const rec = {
    id: nextId('d'),
    projectId: project.id,
    projectName: project.name,
    slug: project.slug,
    version: version || project.version || '—',
    action,
    operator: operator?.username || 'system',
    operatorName: operator?.name || operator?.username || '系统',
    status,
    message: message || '',
    files: files ?? project.fileCount ?? 0,
    sizeBytes: sizeBytes ?? project.sizeBytes ?? 0,
    at: new Date().toISOString(),
  };
  db.deployments.unshift(rec);
  if (db.deployments.length > 2000) db.deployments.length = 2000;
  save();
  return rec;
}

export const newProjectId = () => nextId('p');
export const newUserId = () => nextId('u');
export const randomToken = () => crypto.randomBytes(4).toString('hex');
