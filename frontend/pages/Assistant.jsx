import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Field, Icon, Modal, Spinner, useToast } from '../components/ui.jsx';
import { fmtTime, timeAgo } from '../lib/format.js';

const SAMPLES = [
  '上传的文件有什么大小和数量限制？',
  '页面里的图片和样式为什么加载不出来？',
  '访问标识有什么命名要求？发布后能改吗？',
  '访客角色可以做哪些操作？',
  '健康检查判定"在线"的标准是什么？',
  '删除项目之后部署记录还在吗？',
];

const PROVIDER_HINTS = [
  { name: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { name: '本地 Ollama', url: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
];

/** 只还原 **粗体** 与 `代码`，其余字符一律转义后再注入，避免知识库文档带标签造成 XSS */
function renderInline(text) {
  const escaped = String(text || '').replace(
    /[&<>]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c],
  );
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function SourceList({ sources }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sources">
      <button type="button" className="src-toggle" onClick={() => setOpen((v) => !v)}>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={13} />
        依据 {sources.length} 条条例片段
      </button>
      {open ? (
        <ul>
          {sources.map((s) => (
            <li key={s.ref}>
              <div className="src-head">
                <span className="src-ref">[{s.ref}]</span> {s.file} · {s.section}
              </div>
              <p dangerouslySetInnerHTML={{ __html: renderInline(s.text) }} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SettingsDialog({ open, status, onClose, onSaved }) {
  const toast = useToast();
  const ai = status?.ai || {};
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [temperature, setTemperature] = useState('0.2');
  const [topK, setTopK] = useState('5');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setBaseUrl(ai.baseUrl || '');
    setModel(ai.model || '');
    setApiKey('');
    setTemperature(String(ai.temperature ?? 0.2));
    setTopK(String(ai.topK ?? 5));
    setError('');
  }, [open, ai.baseUrl, ai.model, ai.temperature, ai.topK]);

  const save = async (clearKey = false) => {
    setBusy(true);
    setError('');
    try {
      const r = await api('/ai/config', {
        method: 'PUT',
        body: {
          baseUrl,
          model,
          temperature: Number(temperature),
          topK: Number(topK),
          ...(clearKey ? { clearKey: true } : apiKey ? { apiKey } : {}),
        },
      });
      toast(clearKey ? '已清除模型密钥' : 'AI 设置已保存', 'ok');
      onSaved(r.ai);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      busy={busy}
      width={620}
      onClose={onClose}
      title="AI 助手设置"
      subtitle="使用 OpenAI 兼容接口，密钥仅保存在本地 data/data.json，不会回传给前端"
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="btn primary" onClick={() => save(false)} disabled={busy}>
            {busy ? '保存中…' : '保存设置'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="接口地址 Base URL" required hint="填到 /v1 为止">
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.deepseek.com/v1"
          />
        </Field>

        <Field label="模型名称" required>
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="deepseek-chat" />
        </Field>

        <Field label="API Key" hint={ai.keyMask ? `当前：${ai.keyMask}，留空则不修改` : '必填'}>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={ai.keyMask ? '留空则沿用已保存的密钥' : 'sk-...'}
            autoComplete="off"
          />
        </Field>

        <Field label="检索片段数" hint="交给模型参考的条例片段条数，1-10">
          <input value={topK} onChange={(e) => setTopK(e.target.value)} placeholder="5" />
        </Field>

        <Field label="温度" hint="0 最保守，适合条例问答">
          <input value={temperature} onChange={(e) => setTemperature(e.target.value)} placeholder="0.2" />
        </Field>
      </div>

      <div className="provider-hints">
        <span>常用配置：</span>
        {PROVIDER_HINTS.map((p) => (
          <button
            key={p.name}
            type="button"
            className="btn xs ghost"
            onClick={() => {
              setBaseUrl(p.url);
              setModel(p.model);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>

      {ai.keyMask ? (
        <button type="button" className="btn xs ghost danger clear-key" onClick={() => save(true)} disabled={busy}>
          清除已保存的密钥
        </button>
      ) : null}

      {error ? (
        <p className="form-error">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

export default function Assistant({ user }) {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const listRef = useRef(null);

  const canReindex = user.role === 'admin' || user.role === 'operator';
  const ai = status?.ai;

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api('/ai/status'));
    } catch (e) {
      toast(e.message, 'bad');
    }
  }, [toast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const send = async (preset) => {
    const question = String(preset ?? input).trim();
    if (!question || busy) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setBusy(true);
    try {
      const r = await api('/ai/chat', { method: 'POST', body: { question } });
      setMessages((prev) => [...prev, { role: 'ai', ...r }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', mode: 'error', answer: null, notice: e.message, sources: [] },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const reindex = async () => {
    setReindexing(true);
    try {
      const r = await api('/ai/reindex', { method: 'POST' });
      setStatus((prev) => ({ ...prev, knowledge: r.knowledge }));
      toast(`索引已重建：${r.knowledge.docCount} 个文档 / ${r.knowledge.chunkCount} 个片段`, 'ok');
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setReindexing(false);
    }
  };

  return (
    <>
      <section className="panel asst-bar">
        <div className="asst-bar-left">
          <span className="pill ok">
            <i className="dot" />
            知识库 {status?.knowledge?.docCount ?? '—'} 个文档 / {status?.knowledge?.chunkCount ?? '—'} 个片段
          </span>
          {status?.knowledge?.builtAt ? (
            <span className="cell-sub">索引于 {fmtTime(status.knowledge.builtAt)}（{timeAgo(status.knowledge.builtAt)}）</span>
          ) : null}
        </div>
        <div className="toolbar-right">
          {canReindex ? (
            <button type="button" className="btn ghost" onClick={reindex} disabled={reindexing}>
              <Icon name="refresh" size={14} />
              {reindexing ? '重建中…' : '重新索引'}
            </button>
          ) : null}
          {user.role === 'admin' ? (
            <button type="button" className="btn ghost" onClick={() => setSettingsOpen(true)}>
              <Icon name="settings" size={14} />
              模型设置
            </button>
          ) : null}
        </div>
      </section>

      {ai && !ai.configured ? (
        <p className="asst-hint">
          <Icon name="alert" size={14} />
          尚未配置模型，助手当前是<strong>纯检索模式</strong>：只返回命中的条例原文片段，不会生成归纳回答。
          {user.role === 'admin' ? (
            <button type="button" className="link-btn" onClick={() => setSettingsOpen(true)}>
              去配置
            </button>
          ) : (
            <span>请联系管理员在「模型设置」中配置接口。</span>
          )}
        </p>
      ) : null}

      {canReindex && status?.knowledge?.stale ? (
        <p className="asst-hint">
          <Icon name="alert" size={14} />
          knowledge/ 目录内容已变化，当前索引可能已过期。
          <button type="button" className="link-btn" onClick={reindex} disabled={reindexing}>
            立即重建
          </button>
        </p>
      ) : null}

      {status?.knowledge?.warnings?.length ? (
        <p className="asst-hint warn">
          <Icon name="alert" size={14} />
          {status.knowledge.warnings.length} 个文档未能提取文本：{status.knowledge.warnings.join('；')}
        </p>
      ) : null}

      <section className="panel asst-chat">
        <div className="chat-list" ref={listRef}>
          {!messages.length ? (
            <div className="chat-empty">
              <span className="asst-logo">
                <Icon name="sparkles" size={20} />
              </span>
              <strong>问点什么，我按条例回答</strong>
              <p>
                只依据 <code>knowledge/</code> 目录下的条例文档回答；条例没写的，我会直接说"未规定"，
                不编造。你也可以把自己的规则文档放进该目录，然后点"重新索引"。
              </p>
              <div className="samples">
                {SAMPLES.map((s) => (
                  <button key={s} type="button" className="sample" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m, i) => (
            <div key={`${m.role}-${i}`} className={`msg ${m.role}`}>
              <div className="msg-avatar">
                <Icon name={m.role === 'user' ? 'user' : 'sparkles'} size={15} />
              </div>
              <div className="msg-body">
                {m.content ? (
                  <div className="msg-text" dangerouslySetInnerHTML={{ __html: renderInline(m.content) }} />
                ) : null}
                {!m.content && m.notice ? (
                  <div className={`msg-notice${m.mode === 'error' ? ' bad' : ''}`}>
                    <Icon name={m.mode === 'error' ? 'alert' : 'pulse'} size={14} />
                    {m.notice}
                  </div>
                ) : null}
                {m.sources?.length ? <SourceList sources={m.sources} /> : null}
                {m.mode === 'llm' ? (
                  <div className="msg-meta">
                    {m.model} · {m.ms}ms
                    {m.usage?.total_tokens ? ` · ${m.usage.total_tokens} tokens` : ''}
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {busy ? (
            <div className="msg ai">
              <div className="msg-avatar">
                <Icon name="sparkles" size={15} />
              </div>
              <div className="msg-body">
                <Spinner text="正在检索条例并生成回答…" />
              </div>
            </div>
          ) : null}
        </div>

        <div className="asst-input">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="问一条规则，例如：上传文件有什么限制？（Enter 发送，Shift+Enter 换行）"
            disabled={busy}
          />
          <button type="button" className="btn primary" onClick={() => send()} disabled={busy || !input.trim()}>
            <Icon name="send" size={14} />
            发送
          </button>
        </div>
      </section>

      <SettingsDialog
        open={settingsOpen}
        status={status}
        onClose={() => setSettingsOpen(false)}
        onSaved={(next) => setStatus((prev) => ({ ...prev, ai: next }))}
      />
    </>
  );
}
