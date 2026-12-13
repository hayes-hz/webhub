import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { DATA_FILE, DIST_DIR, PORT, PUBLIC_BASE, PUBLISH_DIR } from './config.js';
import { getDb, init } from './store.js';
import { ROLES, authRequired, publicUser, roleRequired } from './auth.js';
import { bootstrap } from './seed.js';
import { checkAll, startScheduler } from './health.js';
import { buildIndex, indexMeta } from './knowledge.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import projectRoutes from './routes/projects.js';
import deploymentRoutes from './routes/deployments.js';
import aiRoutes from './routes/ai.js';

init();
await bootstrap();
await buildIndex();

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---- 接口 ----
app.use('/api/auth', authRoutes);
app.get('/api/auth/me', authRequired, (req, res) => res.json({ user: publicUser(req.user) }));
app.get('/api/meta', authRequired, (req, res) =>
  res.json({ baseUrl: PUBLIC_BASE, roles: ROLES, healthIntervalSec: getDb().settings.healthIntervalSec }),
);
app.use('/api/projects', authRequired, projectRoutes);
app.use('/api/deployments', authRequired, deploymentRoutes);
app.use('/api/users', authRequired, roleRequired('admin'), userRoutes);
app.use('/api/ai', authRequired, aiRoutes);

// ---- 已发布站点：/sites/<slug>/ 直接静态托管 ----
app.use(
  '/sites',
  express.static(PUBLISH_DIR, { extensions: ['html'], index: ['index.html'], fallthrough: true }),
);

// ---- 生产构建产物（npm run build 后生效；开发期走 Vite） ----
const spaIndex = path.join(DIST_DIR, 'index.html');
if (fs.existsSync(spaIndex)) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/sites')) {
      return next();
    }
    res.sendFile(spaIndex);
  });
}

app.use((req, res) => res.status(404).json({ message: `路径不存在：${req.method} ${req.path}` }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const map = {
      LIMIT_FILE_SIZE: '单个文件超过 32MB 上限',
      LIMIT_FILE_COUNT: '文件数量超过 400 个上限',
    };
    return res.status(400).json({ message: map[err.code] || `上传失败：${err.code}` });
  }
  const status = err.status || 500;
  if (status >= 500) console.error('[api]', err);
  res.status(status).json({ message: err.message || '服务器内部错误' });
});

const server = app.listen(PORT, () => {
  const kb = indexMeta();
  console.log(`[Webhub] API   : http://localhost:${PORT}/api`);
  console.log(`[Webhub] 发布根: ${PUBLISH_DIR}  ->  ${PUBLIC_BASE}/sites/<slug>/`);
  console.log(`[Webhub] 数据  : ${DATA_FILE}`);
  console.log(`[Webhub] 知识库: ${kb.docCount} 个文档 / ${kb.chunkCount} 个片段  <-  ${kb.dir}`);
  const { seconds } = startScheduler();
  console.log(`[Webhub] 健康巡检: 每 ${seconds}s 全量探测一次`);
  // 启动后立刻做一轮巡检，让页面状态即时可信
  checkAll(getDb().projects).catch(() => {});
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
