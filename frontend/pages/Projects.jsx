import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, buildForm } from '../api.js';
import {
  ConfirmDialog,
  Empty,
  Field,
  Icon,
  Modal,
  Spinner,
  StatusPill,
  useToast,
} from '../components/ui.jsx';
import UploadField from '../components/UploadField.jsx';
import { copyText, fmtBytes, fmtTime, timeAgo } from '../lib/format.js';

const canEditProjects = (user) => user.role === 'admin' || user.role === 'operator';

const STAT_CARDS = [
  { key: 'total', label: '项目总数', tone: '' },
  { key: 'online', label: '在线', tone: 'ok' },
  { key: 'offline', label: '离线 / 异常', tone: 'bad' },
  { key: 'unknown', label: '待巡检', tone: 'idle' },
  { key: 'deploymentsToday', label: '今日部署', tone: 'info' },
];

/** 新建 / 更新共用的上传弹窗 */
function PublishDialog({ open, mode, project, onClose, onDone }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [version, setVersion] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setFiles([]);
    setBusy(false);
    if (mode === 'create') {
      setName('');
      setSlug('');
      setVersion('v1.0.0');
      setDescription('');
    } else {
      setName(project?.name || '');
      setVersion(project?.version || '');
      setDescription(project?.description || '');
    }
  }, [open, mode, project]);

  const submit = async () => {
    if (!name.trim()) return setError('请填写项目名称');
    if (mode === 'create' && !/^[a-zA-Z0-9][a-zA-Z0-9\-_]{1,48}$/.test(slug.trim())) {
      return setError('访问标识需为 2-49 位字母 / 数字 / - / _，且以字母或数字开头');
    }
    if (!files.length) return setError('请至少上传一个文件（建议包含 index.html）');

    setBusy(true);
    setError('');
    try {
      const fields = {
        name: name.trim(),
        version: version.trim(),
        description: description.trim(),
        ...(mode === 'create' ? { slug: slug.trim() } : {}),
      };
      const form = buildForm(files, fields);
      const r =
        mode === 'create'
          ? await api('/projects', { method: 'POST', form })
          : await api(`/projects/${project.id}/update`, { method: 'POST', form });
      toast(
        mode === 'create'
          ? `已发布「${r.project.name}」，地址 ${r.project.url}`
          : `「${r.project.name}」已更新至 ${r.project.version}`,
        'ok',
      );
      onDone();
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
      width={640}
      onClose={onClose}
      title={mode === 'create' ? '新建项目并发布' : `更新项目：${project?.name || ''}`}
      subtitle={
        mode === 'create'
          ? '上传完成后系统立即落盘发布并生成可访问网址'
          : `当前版本 ${project?.version || '—'}，上传新文件将替换快照并重新发布`
      }
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={busy}>
            {busy ? '正在发布…' : mode === 'create' ? '发布项目' : '上传并更新'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="项目名称" required>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：云游校园 3D" />
        </Field>

        {mode === 'create' && (
          <Field label="访问标识" required hint="访问地址的最后一段，发布后不可修改">
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="例如 campus-3d（小写字母 / 数字 / - / _）"
            />
          </Field>
        )}

        <Field label="版本号" hint={mode === 'update' ? '留空自动 +1' : ''}>
          <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v1.0.0" />
        </Field>

        <Field label="项目描述">
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="一句话说明这个项目是什么"
          />
        </Field>
      </div>

      <Field label="站点文件" required>
        <UploadField files={files} onChange={setFiles} disabled={busy} />
      </Field>

      {error ? (
        <p className="form-error">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

export default function Projects({ user }) {
  const toast = useToast();
  const editable = canEditProjects(user);

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [dialog, setDialog] = useState({ type: null, project: null });
  const [rowBusy, setRowBusy] = useState(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const r = await api(`/projects?q=${encodeURIComponent(q)}&status=${status}`);
        setItems(r.items);
        setStats(r.stats);
      } catch (e) {
        if (!silent) toast(e.message, 'bad');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [q, status, toast],
  );

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      load();
      return undefined;
    }
    const t = setTimeout(() => load(true), 250);
    return () => clearTimeout(t);
  }, [load]);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) loadRef.current(true);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const closeDialog = () => setDialog({ type: null, project: null });

  const runRow = async (project, fn, okMessage) => {
    setRowBusy(project.id);
    try {
      const r = await fn();
      toast(typeof okMessage === 'function' ? okMessage(r) : okMessage, 'ok');
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setRowBusy(null);
      load(true);
    }
  };

  const onRedeploy = (p) =>
    runRow(
      p,
      () => api(`/projects/${p.id}/redeploy`, { method: 'POST' }),
      (r) => `「${p.name}」重新部署完成，入口 ${r.project.entry}`,
    );

  const onCheck = (p) =>
    runRow(
      p,
      () => api(`/projects/${p.id}/check`, { method: 'POST' }),
      (r) =>
        r.check.ok
          ? `「${p.name}」响应正常 · HTTP ${r.check.httpStatus} · ${r.check.ms}ms`
          : `「${p.name}」异常：${r.check.error}`,
    );

  const onCheckAll = async () => {
    setCheckingAll(true);
    try {
      const r = await api('/projects/check-all', { method: 'POST' });
      toast(`巡检完成：在线 ${r.online} 个，异常 ${r.offline} 个`, r.offline ? 'info' : 'ok');
      load(true);
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setCheckingAll(false);
    }
  };

  const onDelete = async () => {
    const p = dialog.project;
    setDeleting(true);
    try {
      await api(`/projects/${p.id}`, { method: 'DELETE' });
      toast(`「${p.name}」已删除，发布地址同步下线`, 'ok');
      closeDialog();
      load(true);
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setDeleting(false);
    }
  };

  const onCopy = async (url, name) => {
    const ok = await copyText(url);
    toast(ok ? `已复制「${name}」访问地址` : '复制失败，请手动选择地址', ok ? 'ok' : 'bad');
  };

  return (
    <>
      <section className="stats">
        {STAT_CARDS.map((c) => (
          <div key={c.key} className={`stat ${c.tone}`}>
            <span className="stat-label">{c.label}</span>
            <strong className="stat-value">{stats ? stats[c.key] : '—'}</strong>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="toolbar">
          <div className="search-box">
            <Icon name="search" size={15} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索项目名称 / 访问标识 / 描述 / 负责人"
            />
          </div>

          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="online">在线</option>
            <option value="offline">离线 / 异常</option>
            <option value="unknown">待巡检</option>
          </select>

          <div className="toolbar-right">
            <button type="button" className="btn ghost" onClick={onCheckAll} disabled={checkingAll}>
              <Icon name="pulse" size={14} />
              {checkingAll ? '巡检中…' : '全部巡检'}
            </button>
            <button type="button" className="btn ghost" onClick={() => load()} disabled={loading}>
              <Icon name="refresh" size={14} />
              刷新
            </button>
            {editable ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => setDialog({ type: 'create', project: null })}
              >
                <Icon name="plus" size={14} />
                新建项目
              </button>
            ) : null}
          </div>
        </div>

        {stats?.lastCheckAt ? (
          <p className="panel-note">最近一次巡检：{fmtTime(stats.lastCheckAt)}</p>
        ) : null}

        {loading && !items.length ? (
          <Spinner text="正在加载项目列表…" />
        ) : !items.length ? (
          <Empty
            text={q || status !== 'all' ? '没有符合筛选条件的项目' : '还没有项目，点击右上角「新建项目」上传 HTML 发布'}
          />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: '23%' }}>项目</th>
                  <th style={{ width: '16%' }}>访问地址</th>
                  <th style={{ width: '21%' }}>状态 / 健康检查</th>
                  <th style={{ width: '10%' }}>版本</th>
                  <th style={{ width: '12%' }}>更新时间</th>
                  <th style={{ width: '18%' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id} className={rowBusy === p.id ? 'busy' : ''}>
                    <td>
                      <div className="cell-title">{p.name}</div>
                      <div className="cell-sub">
                        /{p.slug} · {p.fileCount} 个文件 · {fmtBytes(p.sizeBytes)}
                      </div>
                    </td>

                    <td>
                      <div className="url-cell">
                        <a
                          className="url-link"
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          title={`在新窗口打开 ${p.url}`}
                        >
                          {p.entry || 'index.html'}
                        </a>
                        <button
                          type="button"
                          className="icon-btn xs"
                          title="复制访问地址"
                          onClick={() => onCopy(p.url, p.name)}
                        >
                          <Icon name="copy" size={13} />
                        </button>
                      </div>
                      <div className="cell-sub">/sites/{p.slug}/</div>
                    </td>

                    <td>
                      <div className="status-cell">
                        <StatusPill status={p.status} />
                        <button
                          type="button"
                          className="icon-btn xs"
                          title="立即巡检"
                          onClick={() => onCheck(p)}
                          disabled={rowBusy === p.id}
                        >
                          <Icon name="pulse" size={13} />
                        </button>
                      </div>
                      <div className="cell-sub">
                        {p.lastCheck
                          ? `HTTP ${p.lastCheck.httpStatus || '—'} · ${p.lastCheck.ms}ms · ${timeAgo(p.lastCheck.at)}`
                          : '尚未巡检'}
                      </div>
                      {p.lastCheck && !p.lastCheck.ok ? (
                        <div className="cell-error">{p.lastCheck.error}</div>
                      ) : null}
                    </td>

                    <td>
                      <span className="mono">{p.version}</span>
                      <div className="cell-sub">已部署 {p.deployCount} 次</div>
                    </td>

                    <td>
                      <span className="mono small">{fmtTime(p.updatedAt)}</span>
                      <div className="cell-sub">负责人 {p.ownerName}</div>
                    </td>

                    <td>
                      <div className="row-actions">
                        {editable ? (
                          <>
                            <button
                              type="button"
                              className="btn xs ghost"
                              onClick={() => onRedeploy(p)}
                              disabled={rowBusy === p.id}
                            >
                              <Icon name="refresh" size={13} />
                              重新部署
                            </button>
                            <button
                              type="button"
                              className="btn xs ghost"
                              onClick={() => setDialog({ type: 'update', project: p })}
                              disabled={rowBusy === p.id}
                            >
                              <Icon name="upload" size={13} />
                              更新
                            </button>
                            <button
                              type="button"
                              className="btn xs ghost danger"
                              onClick={() => setDialog({ type: 'delete', project: p })}
                              disabled={rowBusy === p.id}
                            >
                              <Icon name="trash" size={13} />
                              删除
                            </button>
                          </>
                        ) : (
                          <span className="cell-sub">只读角色</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PublishDialog
        open={dialog.type === 'create' || dialog.type === 'update'}
        mode={dialog.type === 'update' ? 'update' : 'create'}
        project={dialog.project}
        onClose={closeDialog}
        onDone={() => {
          closeDialog();
          load(true);
        }}
      />

      <ConfirmDialog
        open={dialog.type === 'delete'}
        danger
        busy={deleting}
        title="删除项目"
        confirmText="确认删除"
        text={`将删除「${dialog.project?.name}」的项目记录、上传快照与发布目录，访问地址 ${dialog.project?.url || ''} 立即失效。部署记录会保留以备追溯。`}
        onCancel={closeDialog}
        onConfirm={onDelete}
      />
    </>
  );
}
