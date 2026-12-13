import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, '..');
export const PORT = Number(process.env.WEBHUB_PORT || 9210);
/** 生成的可访问网址前缀；部署到其他主机时用 WEBHUB_BASE 覆盖 */
export const PUBLIC_BASE = (process.env.WEBHUB_BASE || `http://localhost:${PORT}`).replace(/\/+$/, '');

export const DATA_DIR = path.join(ROOT, 'data');
export const DATA_FILE = path.join(DATA_DIR, 'data.json');
/** 上传原始文件的快照目录（“重新部署”的还原来源） */
export const STORAGE_DIR = path.join(ROOT, 'storage', 'projects');
export const TMP_DIR = path.join(ROOT, 'storage', 'tmp');
/** 对外可访问的发布根目录，映射到 /sites/<slug>/ */
export const PUBLISH_DIR = path.join(ROOT, 'publish');
export const DIST_DIR = path.join(ROOT, 'frontend', 'dist');

export const MAX_FILE_BYTES = 32 * 1024 * 1024;
export const MAX_FILES = 400;
