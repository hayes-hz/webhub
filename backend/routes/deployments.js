import express from 'express';
import { getDb } from '../store.js';

const router = express.Router();

router.get('/', (req, res) => {
  const db = getDb();
  const projectId = String(req.query.projectId || '');
  const status = String(req.query.status || '');
  const action = String(req.query.action || '');
  const operator = String(req.query.operator || '');
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 20));

  // 记录按写入顺序存储，跨项目交替写入会打乱时间序：读取时统一按时间倒序
  let list = [...db.deployments].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  if (projectId) list = list.filter((d) => d.projectId === projectId);
  if (status) list = list.filter((d) => d.status === status);
  if (action) list = list.filter((d) => d.action === action);
  if (operator) list = list.filter((d) => d.operator === operator);

  const today = new Date().toISOString().slice(0, 10);
  res.json({
    total: list.length,
    page,
    pageSize,
    items: list.slice((page - 1) * pageSize, page * pageSize),
    summary: {
      all: db.deployments.length,
      success: db.deployments.filter((d) => d.status === 'success').length,
      failed: db.deployments.filter((d) => d.status === 'failed').length,
      today: db.deployments.filter((d) => String(d.at).slice(0, 10) === today).length,
    },
  });
});

export default router;
