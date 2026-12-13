import express from 'express';
import { ROLES, hashPassword, publicUser } from '../auth.js';
import { getDb, save } from '../store.js';
import { newUserId } from '../deploy.js';

const router = express.Router();

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,24}$/;
const activeAdminCount = () =>
  getDb().users.filter((u) => u.role === 'admin' && u.status === 'active').length;

router.get('/', (req, res) => {
  res.json({ items: getDb().users.map(publicUser), roles: ROLES });
});

router.post('/', (req, res) => {
  const db = getDb();
  const username = String(req.body?.username || '').trim();
  const name = String(req.body?.name || '').trim();
  const role = String(req.body?.role || 'viewer');
  const password = String(req.body?.password || '');

  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ message: '用户名需为 3-24 位字母 / 数字 / . _ -' });
  }
  if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ message: '用户名已存在' });
  }
  if (!Object.keys(ROLES).includes(role)) {
    return res.status(400).json({ message: '角色不合法' });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: '密码至少 6 位' });
  }

  const { salt, hash } = hashPassword(password);
  const user = {
    id: newUserId(),
    username,
    name: name || username,
    role,
    status: 'active',
    salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
    createdBy: req.user.username,
  };
  db.users.push(user);
  save();
  res.status(201).json({ user: publicUser(user) });
});

router.patch('/:id', (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: '用户不存在' });

  const { name, role, status, password } = req.body || {};
  const isSelf = user.id === req.user.id;

  if (role !== undefined && !Object.keys(ROLES).includes(role)) {
    return res.status(400).json({ message: '角色不合法' });
  }
  if (isSelf && role !== undefined && role !== user.role) {
    return res.status(400).json({ message: '不能修改自己的角色' });
  }
  if (isSelf && status === 'disabled') {
    return res.status(400).json({ message: '不能停用自己的账号' });
  }
  const losingAdmin =
    (role !== undefined && role !== 'admin') || status === 'disabled';
  if (user.role === 'admin' && losingAdmin && activeAdminCount() <= 1) {
    return res.status(400).json({ message: '系统至少需保留一名启用状态的管理员' });
  }
  if (password !== undefined && String(password).length < 6) {
    return res.status(400).json({ message: '密码至少 6 位' });
  }

  if (name !== undefined) user.name = String(name).trim() || user.username;
  if (role !== undefined) user.role = role;
  if (status !== undefined) user.status = status === 'disabled' ? 'disabled' : 'active';
  if (password !== undefined) {
    const { salt, hash } = hashPassword(String(password));
    user.salt = salt;
    user.passwordHash = hash;
  }
  save();
  res.json({ user: publicUser(user) });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  if (user.id === req.user.id) {
    return res.status(400).json({ message: '不能删除当前登录账号' });
  }
  if (user.role === 'admin' && activeAdminCount() <= 1) {
    return res.status(400).json({ message: '系统至少需保留一名启用状态的管理员' });
  }

  db.users = db.users.filter((u) => u.id !== user.id);
  save();
  res.json({ ok: true });
});

export default router;
