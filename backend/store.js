import fs from 'node:fs';
import crypto from 'node:crypto';
import { DATA_DIR, DATA_FILE } from './config.js';

const template = () => ({
  users: [],
  projects: [],
  deployments: [],
  settings: { secret: '', healthIntervalSec: 60 },
  seq: {},
});

let db = template();
/** 串行化落盘，避免并发写把 data.json 写坏 */
let queue = Promise.resolve();

export function init() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DATA_FILE)) {
    const raw = fs.readFileSync(DATA_FILE, 'utf8').trim();
    if (raw) {
      try {
        db = JSON.parse(raw);
      } catch (e) {
        throw new Error(`data.json 解析失败：${e.message}`);
      }
    }
  }
  const t = template();
  for (const key of Object.keys(t)) {
    if (db[key] === undefined || db[key] === null) db[key] = t[key];
  }
  if (!db.settings.secret) db.settings.secret = crypto.randomBytes(32).toString('hex');
  if (!db.settings.healthIntervalSec) db.settings.healthIntervalSec = 60;
  save();
  return db;
}

export function getDb() {
  return db;
}

export function nextId(prefix) {
  db.seq[prefix] = (db.seq[prefix] || 0) + 1;
  return `${prefix}${Date.now().toString(36)}${db.seq[prefix].toString(36)}`;
}

/** 原子写：先写 .tmp 再 rename，避免中途崩溃留下半截 JSON */
export function save() {
  queue = queue
    .then(() => fs.promises.writeFile(`${DATA_FILE}.tmp`, JSON.stringify(db, null, 2), 'utf8'))
    .then(() => fs.promises.rename(`${DATA_FILE}.tmp`, DATA_FILE))
    .catch((e) => console.error('[store] 落盘失败：', e.message));
  return queue;
}
