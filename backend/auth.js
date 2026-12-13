import crypto from 'node:crypto';
import { getDb } from './store.js';

/** 角色定义与权限矩阵（前端也有同名标签，改动请同步 frontend/lib/format.js） */
export const ROLES = {
  admin: { label: '管理员', desc: '全部权限，含用户管理' },
  operator: { label: '运维', desc: '可新建 / 更新 / 重新部署 / 删除项目' },
  viewer: { label: '访客', desc: '只读，可触发健康检查' },
};

export const CAN_EDIT = ['admin', 'operator'];

export function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  return { salt: s, hash: crypto.scryptSync(String(password), s, 64).toString('hex') };
}

export function verifyPassword(password, salt, hash) {
  const a = crypto.scryptSync(String(password), salt || '', 64);
  const b = Buffer.from(hash || '', 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function signToken(user) {
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, exp: Date.now() + 7 * 864e5 }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getDb().settings.secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expect = crypto
    .createHmac('sha256', getDb().settings.secret)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

/** 剔除敏感字段后返回给前端 */
export function publicUser(user) {
  if (!user) return null;
  const { passwordHash, salt, ...rest } = user;
  return rest;
}

export function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token || '';
  const data = readToken(token);
  if (!data) return res.status(401).json({ message: '未登录或登录已过期' });
  const user = getDb().users.find((u) => u.id === data.uid);
  if (!user) return res.status(401).json({ message: '账号不存在' });
  if (user.status !== 'active') return res.status(403).json({ message: '账号已被停用' });
  req.user = user;
  next();
}

export function roleRequired(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: '未登录' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: '当前角色无权执行该操作' });
    }
    next();
  };
}
