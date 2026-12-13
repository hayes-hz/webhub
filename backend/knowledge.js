import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

/** 知识库目录：平台条例 + 用户自带文档都放这里 */
export const KNOWLEDGE_DIR = path.join(ROOT, 'knowledge');

const PLAIN_EXT = new Set(['.md', '.markdown', '.txt', '.html', '.htm', '.json']);
const RICH_EXT = new Set(['.docx', '.pdf']);
const SKIP_DIR = new Set(['node_modules', '.git', '__pycache__']);

/* ---------------- 文档解析 ---------------- */

const stripHtml = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n');

async function readDoc(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  if (PLAIN_EXT.has(ext)) {
    const raw = fs.readFileSync(absPath, 'utf8');
    return ext === '.html' || ext === '.htm' ? stripHtml(raw) : raw;
  }
  if (ext === '.docx') {
    const mod = await import('mammoth');
    const mammoth = mod.default || mod;
    const { value } = await mammoth.extractRawText({ buffer: fs.readFileSync(absPath) });
    return value;
  }
  if (ext === '.pdf') {
    // pdf-parse v2 是 ESM 的 class API（无 lib/ 子路径），必须用 new PDFParse + getText
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(fs.readFileSync(absPath)) });
    try {
      const { text } = await parser.getText();
      return text;
    } finally {
      try {
        await parser.destroy?.();
      } catch {
        /* 释放失败不影响已提取的文本 */
      }
    }
  }
  return null;
}

function walk(dir, out = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP_DIR.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/* ---------------- 分片 ---------------- */

const MAX_CHUNK = 900; // 单个片段上限
const MIN_CHUNK = 40; // 短于此长度（标题行、孤立要点）与下一段合并
const OVERLAP_STEP = 600; // 超长段落硬切步长，天然保留 300 字重叠

/** 切片以"段落"为最小单元：条例这种一条一段的文档正好一条一片，检索才能精确命中 */
function splitChunks(text, file) {
  const lines = String(text || '').split(/\r?\n/);
  const sections = [];
  let cur = { title: '', body: [] };
  for (const line of lines) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line.trim());
    if (heading) {
      sections.push(cur);
      cur = { title: heading[1].trim(), body: [] };
      continue;
    }
    cur.body.push(line);
  }
  sections.push(cur);

  const out = [];
  for (const s of sections) {
    const section = s.title || '(正文)';
    const paras = s.body
      .join('\n')
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    for (let i = 0; i < paras.length; i += 1) {
      let text = paras[i];
      while (
        text.replace(/\s/g, '').length < MIN_CHUNK &&
        i + 1 < paras.length &&
        text.length + paras[i + 1].length <= MAX_CHUNK
      ) {
        i += 1;
        text = `${text}\n\n${paras[i]}`;
      }
      if (text.length <= MAX_CHUNK) {
        out.push({ section, text });
        continue;
      }
      for (let k = 0; k < text.length; k += OVERLAP_STEP) {
        out.push({ section, text: text.slice(k, k + MAX_CHUNK) });
      }
    }
  }
  return out.filter((c) => c.text.replace(/\s/g, '').length >= 8).map((c) => ({ ...c, file }));
}

/* ---------------- 检索（BM25 + 中文 bigram） ---------------- */

/** 虚字表：跨词边界的 bigram（如"的"生成的"传的""的文"）几乎都是噪音，会抬高无关片段的得分 */
const STOP_CHARS = new Set(
  '的了是在有和与或及等也就都还把被给让对为以从到这那吗呢吧啊我你他她它什么多少怎如何请需该会要之其此时地得着过很更最又再只',
);

export function tokenize(text) {
  const lower = String(text || '').toLowerCase();
  const tokens = [];
  for (const m of lower.matchAll(/[a-z0-9_]+/g)) tokens.push(m[0]);
  for (const m of lower.matchAll(/[\u4e00-\u9fa5]+/g)) {
    const s = m[0];
    if (s.length === 1) {
      if (!STOP_CHARS.has(s)) tokens.push(s);
      continue;
    }
    for (let i = 0; i < s.length - 1; i += 1) {
      const bigram = s.slice(i, i + 2);
      if (STOP_CHARS.has(bigram[0]) || STOP_CHARS.has(bigram[1])) continue;
      tokens.push(bigram);
    }
    // 再补一层实义单字：bigram 会丢掉"能改吗""有哪些"这类短问句里的关键动词
    for (const ch of s) {
      if (!STOP_CHARS.has(ch)) tokens.push(ch);
    }
  }
  return tokens;
}

const K1 = 1.5;
const B = 0.75;

let index = { builtAt: null, docs: [], chunks: [], df: new Map(), avgdl: 0, warnings: [] };

function buildFrom(docsWithText) {
  const chunks = [];
  const df = new Map();
  let totalLen = 0;

  for (const doc of docsWithText) {
    for (const c of splitChunks(doc.text, doc.file)) {
      const tokens = tokenize(`${c.section}\n${c.text}`);
      const tf = new Map();
      for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
      const chunk = { ...c, tf, len: tokens.length };
      chunks.push(chunk);
      totalLen += tokens.length;
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    }
  }

  return {
    builtAt: new Date().toISOString(),
    docs: docsWithText.map((d) => ({ file: d.file, size: d.size, mtime: d.mtime, chunks: chunks.filter((c) => c.file === d.file).length })),
    chunks,
    df,
    avgdl: chunks.length ? totalLen / chunks.length : 1,
  };
}

export async function buildIndex() {
  fs.mkdirSync(KNOWLEDGE_DIR, { recursive: true });
  const files = walk(KNOWLEDGE_DIR);
  const accepted = [];
  const warnings = [];

  for (const abs of files) {
    const ext = path.extname(abs).toLowerCase();
    if (!PLAIN_EXT.has(ext) && !RICH_EXT.has(ext)) continue;
    const stat = fs.statSync(abs);
    const rel = path.relative(KNOWLEDGE_DIR, abs).replace(/\\/g, '/');
    try {
      const text = await readDoc(abs);
      if (!text || !text.trim()) {
        warnings.push(`${rel}：未提取到文本${ext === '.pdf' ? '（扫描版或纯图片 PDF 无法提取）' : ''}`);
        continue;
      }
      accepted.push({ file: rel, text, size: stat.size, mtime: stat.mtime.toISOString() });
    } catch (e) {
      warnings.push(`${rel}：解析失败（${e.message}）`);
    }
  }

  index = buildFrom(accepted);
  index.warnings = warnings;
  index.stamp = accepted.map((d) => `${d.file}@${d.mtime}-${d.size}`).join('|');
  return indexMeta();
}

/** knowledge/ 目录是否在索引构建之后被改动过（增删文件、改内容） */
export function directoryChanged() {
  const current = walk(KNOWLEDGE_DIR)
    .filter((abs) => {
      const ext = path.extname(abs).toLowerCase();
      return PLAIN_EXT.has(ext) || RICH_EXT.has(ext);
    })
    .map((abs) => {
      try {
        const stat = fs.statSync(abs);
        const rel = path.relative(KNOWLEDGE_DIR, abs).replace(/\\/g, '/');
        return `${rel}@${stat.mtime.toISOString()}-${stat.size}`;
      } catch {
        return abs;
      }
    })
    .join('|');
  return current !== (index.stamp || '');
}

export function indexMeta() {
  return {
    dir: KNOWLEDGE_DIR,
    builtAt: index.builtAt,
    docs: index.docs,
    docCount: index.docs.length,
    chunkCount: index.chunks.length,
    warnings: index.warnings,
    stale: directoryChanged(),
  };
}

export function isIndexReady() {
  return index.chunks.length > 0;
}

export function search(query, topK = 5) {
  const qTokens = [...new Set(tokenize(query))];
  if (!qTokens.length || !index.chunks.length) return [];
  const N = index.chunks.length;

  const scored = index.chunks.map((c) => {
    let score = 0;
    let strong = 0; // 命中的长度 ≥2 的词（bigram / 英文数字词）数量
    for (const t of qTokens) {
      const tf = c.tf.get(t);
      if (!tf) continue;
      const df = index.df.get(t) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * c.len) / index.avgdl)));
      if (t.length >= 2) strong += 1;
    }
    return { ...c, score, strong };
  });

  return scored
    // 实义单字只允许加分、不允许单独构成命中，否则"今天天气"这类无关问句会因单字命中而硬凑片段
    .filter((c) => c.strong > 0)
    .sort((a, b) => b.score - a.score || b.strong - a.strong)
    .slice(0, topK)
    .map((c, i) => ({
      ref: i + 1,
      file: c.file,
      section: c.section,
      text: c.text,
      score: Number(c.score.toFixed(3)),
    }));
}
