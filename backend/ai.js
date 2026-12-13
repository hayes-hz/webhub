import { getDb, save } from './store.js';
import { search } from './knowledge.js';

const DEFAULTS = { baseUrl: '', apiKey: '', model: '', temperature: 0.2, topK: 5 };

export function getConfig() {
  const db = getDb();
  db.settings.ai = { ...DEFAULTS, ...(db.settings.ai || {}) };
  return db.settings.ai;
}

const isReady = (c) => Boolean(c.baseUrl && c.apiKey && c.model);

/** 对外只暴露"是否已配置"与密钥末四位，绝不回传完整密钥 */
export function publicConfig() {
  const c = getConfig();
  return {
    baseUrl: c.baseUrl,
    model: c.model,
    temperature: c.temperature,
    topK: c.topK,
    configured: isReady(c),
    keyMask: c.apiKey ? `${c.apiKey.slice(0, 3)}****${c.apiKey.slice(-4)}` : '',
  };
}

export function setConfig(patch = {}) {
  const db = getDb();
  const cur = { ...DEFAULTS, ...(db.settings.ai || {}) };

  if (patch.baseUrl !== undefined) cur.baseUrl = String(patch.baseUrl).trim().replace(/\/+$/, '');
  if (patch.model !== undefined) cur.model = String(patch.model).trim();
  if (patch.temperature !== undefined) {
    const t = Number(patch.temperature);
    if (Number.isFinite(t) && t >= 0 && t <= 2) cur.temperature = t;
  }
  if (patch.topK !== undefined) {
    const k = Number(patch.topK);
    if (Number.isFinite(k)) cur.topK = Math.min(10, Math.max(1, Math.round(k)));
  }
  if (patch.clearKey) cur.apiKey = '';
  else if (patch.apiKey) cur.apiKey = String(patch.apiKey).trim();

  db.settings.ai = cur;
  save();
  return publicConfig();
}

const SYSTEM_PROMPT = `你是 Webhub 平台（自研 Web 项目集中管理平台）的规则条例讲解助手。
必须遵守：
1. 只依据用户消息里给出的【条例片段】回答，不得引入片段之外的信息，不得编造数字、流程或条款。
2. 片段未涵盖的内容，直接回答"条例中未规定"，并建议用户补充条例文档或换一种问法。
3. 用简体中文回答，条理清晰；涉及多条规则时分点列出。
4. 每个结论后用方括号标注依据的片段编号，例如 [1]、[2]。
5. 用你自己的话归纳，不要整段照抄原文；关键数字与专有名词必须与片段一致。
6. 不要添加"以上""希望有帮助"一类的收尾套话。`;

const buildContext = (hits) =>
  hits.map((h) => `[${h.ref}] 来源：${h.file} · ${h.section}\n${h.text}`).join('\n\n');

export async function ask(question) {
  const cfg = getConfig();
  const hits = search(question, cfg.topK || 5);
  const configured = isReady(cfg);
  const base = { question, sources: hits, configured };

  if (!hits.length) {
    return {
      ...base,
      mode: 'search',
      answer:
        '没有检索到与该问题相关的条例内容。可以换一种问法，或把相关规则文档放进 knowledge/ 目录后点"重新索引"。',
    };
  }

  if (!configured) {
    return {
      ...base,
      mode: 'search',
      answer: null,
      notice: '尚未配置模型，当前为纯检索模式：下面是与问题最相关的条例原文片段。',
    };
  }

  const started = Date.now();
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: cfg.temperature,
        stream: false,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `【条例片段】\n${buildContext(hits)}\n\n【问题】\n${question}` },
        ],
      }),
      signal: AbortSignal.timeout(60000),
    });

    const raw = await res.text();
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }

    if (!res.ok) {
      const msg = data?.error?.message || data?.message || raw.slice(0, 180) || `HTTP ${res.status}`;
      return { ...base, mode: 'error', answer: null, notice: `模型调用失败（HTTP ${res.status}）：${msg}` };
    }

    const answer = data?.choices?.[0]?.message?.content?.trim();
    if (!answer) return { ...base, mode: 'error', answer: null, notice: '模型返回了空内容' };

    return {
      ...base,
      mode: 'llm',
      answer,
      model: cfg.model,
      ms: Date.now() - started,
      usage: data?.usage || null,
    };
  } catch (e) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return {
      ...base,
      mode: 'error',
      answer: null,
      notice: `模型调用失败：${timeout ? '请求超时（60s）' : e?.cause?.code || e?.message || '未知错误'}`,
    };
  }
}
