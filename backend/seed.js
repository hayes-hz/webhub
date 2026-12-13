import { hashPassword } from './auth.js';
import { getDb, nextId, save } from './store.js';
import { sourceRoot, writeFiles } from './publish.js';
import { deployFromSource, logDeploy } from './deploy.js';

const demoPage = (title, subtitle, accent, points) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,"Microsoft YaHei",sans-serif;
       background:linear-gradient(140deg,${accent},#0f172a);color:#fff}
  .card{max-width:560px;padding:40px;border-radius:18px;background:rgba(255,255,255,.12);
        backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.25)}
  h1{margin:0 0 8px;font-size:28px}
  p.sub{margin:0 0 20px;opacity:.8}
  li{margin:6px 0;opacity:.92}
</style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p class="sub">${subtitle}</p>
    <ul>${points.map((p) => `<li>${p}</li>`).join('')}</ul>
  </div>
</body>
</html>
`;

const DEMOS = [
  {
    name: '云游校园 3D（示例）',
    slug: 'campus-3d-demo',
    description: '南宁师范大学武鸣校区三维漫游页，用于演示“上传即发布”的主流程',
    version: 'v1.0.2',
    createVersion: 'v1.0.0',
    files: [
      {
        rel: 'index.html',
        content: demoPage('云游校园 3D（示例站点）', 'Webhub 示例项目 · 发布自上传快照', '#2563eb', [
          '这是平台初始化时写入的示例项目',
          '它的文件快照位于 storage/projects/<id>/source/',
          '当前页面来自 publish/campus-3d-demo/ 的静态托管',
        ]),
      },
    ],
  },
  {
    name: '个人主页（示例）',
    slug: 'profile-demo',
    description: '单页个人名片示例，占用极小，便于验证健康检查与更新流程',
    version: 'v1.0.0',
    files: [
      {
        rel: 'index.html',
        content: demoPage('个人主页（示例站点）', 'Webhub 示例项目 · 单文件静态页', '#0d9488', [
          '上传单个 index.html 也能正常发布',
          '健康检查会真实请求该地址并记录 HTTP 状态与耗时',
        ]),
      },
    ],
  },
];

const iso = (d) => d.toISOString();
const daysAgo = (days, hours = 0) =>
  iso(new Date(Date.now() - days * 864e5 - hours * 36e5));

function createDemo(demo, operator, createdAt) {
  const db = getDb();
  const project = {
    id: nextId('p'),
    name: demo.name,
    slug: demo.slug,
    description: demo.description,
    version: demo.version,
    entry: null,
    fileCount: 0,
    sizeBytes: 0,
    deployCount: 0,
    status: 'unknown',
    lastCheck: null,
    ownerId: operator.id,
    ownerName: operator.name,
    createdAt,
    updatedAt: createdAt,
    deployedAt: null,
  };
  db.projects.push(project);
  writeFiles(
    sourceRoot(project.id),
    demo.files.map((f) => ({ rel: f.rel, buffer: Buffer.from(f.content, 'utf8') })),
  );
  const info = deployFromSource(project);
  logDeploy(project, {
    action: 'create',
    operator,
    status: 'success',
    message: `首次发布成功，入口 ${info.entry}，共 ${info.fileCount} 个文件`,
    version: demo.createVersion || demo.version,
    files: info.fileCount,
    sizeBytes: info.sizeBytes,
  });
  return project;
}

/** 首次启动时写入可用的初始数据：管理员账号 + 示例项目 + 一段可信的部署历史 */
export async function bootstrap() {
  const db = getDb();
  let changed = false;

  if (!db.users.length) {
    const seedUser = (username, name, role, password) => {
      const { salt, hash } = hashPassword(password);
      return {
        id: nextId('u'),
        username,
        name,
        role,
        status: 'active',
        salt,
        passwordHash: hash,
        createdAt: daysAgo(30),
        lastLoginAt: null,
        createdBy: 'system',
      };
    };
    db.users.push(
      seedUser('admin', '系统管理员', 'admin', process.env.WEBHUB_ADMIN_PASSWORD || 'admin123'),
      seedUser('ops', '张运维', 'operator', 'ops123456'),
      seedUser('guest', '访客账号', 'viewer', 'guest123'),
    );
    changed = true;
    console.log('[Webhub] 初始化账号：admin/admin123（管理员）、ops/ops123456（运维）、guest/guest123（访客）');
  }

  if (!db.projects.length) {
    const admin = db.users.find((u) => u.role === 'admin') || db.users[0];
    const ops = db.users.find((u) => u.role === 'operator') || admin;

    // 让项目的创建 / 更新时刻与下面的历史记录对齐，避免「更新时间=启动时刻」与记录矛盾
    const stamp = (project, updatedAt) => {
      project.updatedAt = updatedAt;
      project.deployedAt = updatedAt;
    };

    const p1 = createDemo(DEMOS[0], ops, daysAgo(6, -10));
    p1.createdAt = daysAgo(6, 4);
    // 最后一次成功变更内容在 2 天前（3 天前的更新、1 天前的重新部署，故此处与版本链对齐）
    stamp(p1, daysAgo(2, 1));

    // 演示历史（初始示例数据）：把时间线拉到过去，构造一条单调递增的版本链 v1.0.0 → v1.0.2
    const created1 = db.deployments.find((d) => d.projectId === p1.id);
    if (created1) created1.at = daysAgo(6, 4);
    const history = [
      { action: 'update', version: 'v1.0.1', operator: admin, at: daysAgo(3, 2), message: '初始示例记录：修复移动端适配' },
      { action: 'update', version: 'v1.0.2', operator: ops, at: daysAgo(2, 1), message: '初始示例记录：新增深色模式' },
      { action: 'redeploy', version: 'v1.0.2', operator: ops, at: daysAgo(1, 5), message: '初始示例记录：入口文件缺失，部署失败', status: 'failed' },
    ];
    for (const h of history) {
      const rec = logDeploy(p1, {
        action: h.action,
        operator: h.operator,
        status: h.status || 'success',
        message: h.message,
        version: h.version,
        files: h.action === 'update' ? 1 : 0,
        sizeBytes: p1.sizeBytes,
      });
      rec.at = h.at;
    }

    const p2 = createDemo(DEMOS[1], admin, daysAgo(2, -6));
    p2.createdAt = daysAgo(2, 6);
    stamp(p2, daysAgo(2, 6));
    const created2 = db.deployments.find((d) => d.projectId === p2.id);
    if (created2) created2.at = daysAgo(2, 6);

    changed = true;
    console.log('[Webhub] 初始化示例项目：campus-3d-demo、profile-demo');
  }

  if (changed) save();
}
