import express from 'express';
import { getDb, save } from '../store.js';
import { publicUser, signToken, verifyPassword } from '../auth.js';

const router = express.Router();

router.post('/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const user = getDb().users.find((u) => u.username.toLowerCase() === username.toLowerCase());

  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    return res.status(401).json({ message: '用户名或密码错误' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ message: '账号已被停用，请联系管理员' });
  }

  user.lastLoginAt = new Date().toISOString();
  save();
  res.json({ token: signToken(user), user: publicUser(user) });
});

export default router;
