import express from 'express';
import { CAN_EDIT } from '../auth.js';
import { getDb, save } from '../store.js';
import { collectFiles, uploadBundle } from '../upload.js';
import { listFiles, removeProjectFiles, sourceRoot, writeFiles } from '../publish.js';
import { checkAll, checkProject } from '../health.js';
import { deployFromSource, logDeploy, newProjectId, projectUrl } from '../deploy.js';

const router = express.Router();

const SLUG_RE = /^[a-z0-9][a-z0-9\-_]{1,48}$/;
const view = (p) => ({ ...p, url: projectUrl(p) });

const normalizeSlug = (v) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '');

function uniqueSlug(base, excludeId) {
  const db = getDb();
  let slug = base;
  let n = 1;
  while (db.projects.some((p) => p.slug === slug && p.id !== excludeId)) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
}

/** v1.0.2 -> v1.0.3；无法识别数字时补 .1 */
function bumpVersion(v) {
  const m = String(v || '').match(/^(.*?)(\d+)(\D*)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : `${v || 'v1.0'}.1`;
}

function statsOf() {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const lastCheck = db.projects
    .map((p) => p.lastCheck?.at)
    .filter(Boolean)
    .sort()
    .pop();
  return {
    total: db.projects.length,
    online: db.projects.filter((p) => p.status === 'online').length,
    offline: db.projects.filter((p) => p.status === 'offline').length,
    unknown: db.projects.filter((p) => !p.status || p.status === 'unknown').length,
    deploymentsToday: db.deployments.filter((d) => String(d.at).slice(0, 10) === today).length,
    lastCheckAt: lastCheck || null,
  };
}

/** GET /api/projects —— 列表 + 概览统计 */
router.get('/', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');

  let items = db.projects;
  if (q) {
    items = items.filter((p) =>
      [p.name, p.slug, p.description, p.ownerName].some((v) =>
        String(v || '').toLowerCase().includes(q),
      ),
    );
  }
  if (status !== 'all') {
    items = items.filter((p) => (p.status || 'unknown') === status);
  }
  res.json({ items: items.map(view), stats: statsOf() });
});

router.get('/:id', (req, res) => {
  const project = getDb().projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  res.json({ project: view(project), files: listFiles(sourceRoot(project.id)) });
});

/** POST /api/projects —— 上传文件并首次发布 */
router.post('/', uploadBundle, async (req, res, next) => {
  try {
    if (!CAN_EDIT.includes(req.user.role)) {
      return res.status(403).json({ message: '当前角色无权新建项目' });
    }
    const files = collectFiles(req);
    if (!files.length) return res.status(400).json({ message: '请至少上传一个文件（建议包含 index.html）' });

    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ message: '项目名称不能为空' });

    // 访问标识一旦发布即固定在网址里，不做静默兜底：推导不出就明确报错
    const desired = normalizeSlug(req.body.slug || name);
    if (!desired) {
      return res.status(400).json({
        message: '无法确定访问标识，请填写 2-49 位小写字母 / 数字 / - / _（访问地址的最后一段）',
      });
    }
    if (!SLUG_RE.test(desired)) {
      return res
        .status(400)
        .json({ message: '访问标识需为 2-49 位小写字母 / 数字 / - / _，且以字母或数字开头' });
    }

    const now = new Date().toISOString();
    const project = {
      id: newProjectId(),
      name,
      slug: uniqueSlug(desired),
      description: String(req.body.description || '').trim(),
      version: String(req.body.version || '').trim() || 'v1.0.0',
      entry: null,
      fileCount: 0,
      sizeBytes: 0,
      deployCount: 0,
      status: 'unknown',
      lastCheck: null,
      ownerId: req.user.id,
      ownerName: req.user.name || req.user.username,
      createdAt: now,
      updatedAt: now,
      deployedAt: null,
    };

    writeFiles(sourceRoot(project.id), files);
    getDb().projects.unshift(project);
    const info = deployFromSource(project);
    logDeploy(project, {
      action: 'create',
      operator: req.user,
      status: 'success',
      message: `首次发布成功，入口 ${info.entry}，共 ${info.fileCount} 个文件`,
      files: info.fileCount,
      sizeBytes: info.sizeBytes,
    });

    const check = await checkProject(project);
    res.status(201).json({ project: view(project), check });
  } catch (e) {
    next(e);
  }
});

/** PATCH /api/projects/:id —— 仅改元信息，不动已发布内容 */
router.patch('/:id', (req, res) => {
  if (!CAN_EDIT.includes(req.user.role)) {
    return res.status(403).json({ message: '当前角色无权修改项目' });
  }
  const project = getDb().projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });

  const { name, description, version } = req.body || {};
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ message: '项目名称不能为空' });
    project.name = String(name).trim();
  }
  if (description !== undefined) project.description = String(description).trim();
  if (version !== undefined && String(version).trim()) project.version = String(version).trim();
  project.updatedAt = new Date().toISOString();
  save();
  res.json({ project: view(project) });
});

/** POST /api/projects/:id/redeploy —— 不动内容，从上传快照重建发布目录 */
router.post('/:id/redeploy', async (req, res, next) => {
  try {
    if (!CAN_EDIT.includes(req.user.role)) {
      return res.status(403).json({ message: '当前角色无权重新部署' });
    }
    const project = getDb().projects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ message: '项目不存在' });

    const info = deployFromSource(project);
    logDeploy(project, {
      action: 'redeploy',
      operator: req.user,
      status: 'success',
      message: `重新部署成功，入口 ${info.entry}，共 ${info.fileCount} 个文件`,
      files: info.fileCount,
      sizeBytes: info.sizeBytes,
    });
    const check = await checkProject(project);
    res.json({ project: view(project), check });
  } catch (e) {
    const project = getDb().projects.find((p) => p.id === req.params.id);
    if (project) {
      logDeploy(project, {
        action: 'redeploy',
        operator: req.user,
        status: 'failed',
        message: e.message,
      });
      await checkProject(project);
    }
    next(e);
  }
});

/** POST /api/projects/:id/update —— 上传新版本，替换快照后重新发布 */
router.post('/:id/update', uploadBundle, async (req, res, next) => {
  try {
    if (!CAN_EDIT.includes(req.user.role)) {
      return res.status(403).json({ message: '当前角色无权更新项目' });
    }
    const project = getDb().projects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ message: '项目不存在' });

    const files = collectFiles(req);
    if (!files.length) return res.status(400).json({ message: '请至少上传一个文件' });

    const nextVersion =
      String(req.body.version || '').trim() || bumpVersion(project.version);
    if (req.body.name !== undefined && String(req.body.name).trim()) {
      project.name = String(req.body.name).trim();
    }
    if (req.body.description !== undefined) {
      project.description = String(req.body.description).trim();
    }

    writeFiles(sourceRoot(project.id), files);
    project.version = nextVersion;
    const info = deployFromSource(project);
    logDeploy(project, {
      action: 'update',
      operator: req.user,
      status: 'success',
      message: `更新至 ${nextVersion}，入口 ${info.entry}，共 ${info.fileCount} 个文件`,
      files: info.fileCount,
      sizeBytes: info.sizeBytes,
    });
    const check = await checkProject(project);
    res.json({ project: view(project), check });
  } catch (e) {
    next(e);
  }
});

/** POST /api/projects/:id/check —— 单个健康检查 */
router.post('/:id/check', async (req, res, next) => {
  try {
    const project = getDb().projects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ message: '项目不存在' });
    const check = await checkProject(project);
    res.json({ project: view(project), check });
  } catch (e) {
    next(e);
  }
});

/** POST /api/projects/check-all */
router.post('/check-all', async (req, res, next) => {
  try {
    const results = await checkAll(getDb().projects);
    res.json({
      checked: results.length,
      online: results.filter((r) => r.ok).length,
      offline: results.filter((r) => !r.ok).length,
      stats: statsOf(),
    });
  } catch (e) {
    next(e);
  }
});

/** DELETE /api/projects/:id —— 项目与发布目录一并清理，部署记录保留以备审计 */
router.delete('/:id', (req, res) => {
  if (!CAN_EDIT.includes(req.user.role)) {
    return res.status(403).json({ message: '当前角色无权删除项目' });
  }
  const db = getDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });

  db.projects = db.projects.filter((p) => p.id !== project.id);
  removeProjectFiles(project.id, project.slug);
  save();
  logDeploy(project, {
    action: 'delete',
    operator: req.user,
    status: 'success',
    message: `项目已删除，发布地址 ${projectUrl(project)} 同步下线`,
  });
  res.json({ ok: true });
});

export default router;
