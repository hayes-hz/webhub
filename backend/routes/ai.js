import express from 'express';
import { CAN_EDIT, roleRequired } from '../auth.js';
import { ask, publicConfig, setConfig } from '../ai.js';
import { buildIndex, indexMeta } from '../knowledge.js';

const router = express.Router();

/** 知识库与模型配置状态（任何登录用户可读，用于展示"是否已配置"） */
router.get('/status', (req, res) => {
  res.json({ knowledge: indexMeta(), ai: publicConfig() });
});

/** 重新扫描 knowledge/ 目录并重建索引 */
router.post('/reindex', roleRequired(...CAN_EDIT), async (req, res, next) => {
  try {
    res.json({ knowledge: await buildIndex() });
  } catch (e) {
    next(e);
  }
});

router.put('/config', roleRequired('admin'), (req, res) => {
  res.json({ ai: setConfig(req.body || {}) });
});

router.post('/chat', async (req, res, next) => {
  try {
    const question = String(req.body?.question || '').trim();
    if (!question) return res.status(400).json({ message: '请输入问题' });
    if (question.length > 1000) return res.status(400).json({ message: '问题过长，请控制在 1000 字以内' });
    res.json(await ask(question));
  } catch (e) {
    next(e);
  }
});

export default router;
