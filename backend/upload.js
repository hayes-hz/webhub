import fs from 'node:fs';
import multer from 'multer';
import { MAX_FILE_BYTES, MAX_FILES, TMP_DIR } from './config.js';
import { sanitizeRel } from './publish.js';

fs.mkdirSync(TMP_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TMP_DIR),
  filename: (req, file, cb) =>
    cb(null, `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
});

export const uploadBundle = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES },
}).array('files', MAX_FILES);

/**
 * 前端通过 relPaths 字段传真实相对路径（保留目录结构，且绕开 multipart 文件名编码问题）。
 */
export function collectFiles(req) {
  const raws = req.files || [];
  let rels = [];
  try {
    rels = JSON.parse(req.body?.relPaths || '[]');
  } catch {
    rels = [];
  }
  const files = raws.map((f, i) => ({
    rel: sanitizeRel(rels[i] || f.originalname, `file_${i}`),
    buffer: fs.readFileSync(f.path),
  }));
  for (const f of raws) {
    try {
      fs.rmSync(f.path, { force: true });
    } catch {
      /* 临时文件清理失败不影响主流程 */
    }
  }
  return files;
}
