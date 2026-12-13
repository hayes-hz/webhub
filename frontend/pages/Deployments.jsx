import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Empty, Icon, Spinner, useToast } from '../components/ui.jsx';
import { ACTION_LABEL, ACTION_TONE, fmtBytes, fmtTime, timeAgo } from '../lib/format.js';

const ACTION_OPTIONS = Object.keys(ACTION_LABEL);

export default function Deployments() {
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [filters, setFilters] = useState({ projectId: '', status: '', action: '', page: 1 });
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20, summary: null });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        projectId: filters.projectId,
        status: filters.status,
        action: filters.action,
        page: String(filters.page),
        pageSize: '20',
      });
      const r = await api(`/deployments?${qs}`);
      setData(r);
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    api('/projects')
      .then((r) => setProjects(r.items))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const patch = (next) => setFilters((prev) => ({ ...prev, ...next, page: next.page ?? 1 }));
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const summary = data.summary;

  return (
    <>
      <section className="stats">
        <div className="stat">
          <span className="stat-label">记录总数</span>
          <strong className="stat-value">{summary ? summary.all : '—'}</strong>
        </div>
        <div className="stat ok">
          <span className="stat-label">成功</span>
          <strong className="stat-value">{summary ? summary.success : '—'}</strong>
        </div>
        <div className="stat bad">
          <span className="stat-label">失败</span>
          <strong className="stat-value">{summary ? summary.failed : '—'}</strong>
        </div>
        <div className="stat info">
          <span className="stat-label">今日部署</span>
          <strong className="stat-value">{summary ? summary.today : '—'}</strong>
        </div>
      </section>

      <section className="panel">
        <div className="toolbar">
          <select
            className="select"
            value={filters.projectId}
            onChange={(e) => patch({ projectId: e.target.value })}
          >
            <option value="">全部项目</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={filters.action}
            onChange={(e) => patch({ action: e.target.value })}
          >
            <option value="">全部操作</option>
            {ACTION_OPTIONS.map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a]}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={filters.status}
            onChange={(e) => patch({ status: e.target.value })}
          >
            <option value="">全部结果</option>
            <option value="success">成功</option>
            <option value="failed">失败</option>
          </select>

          <div className="toolbar-right">
            <button type="button" className="btn ghost" onClick={load} disabled={loading}>
              <Icon name="refresh" size={14} />
              刷新
            </button>
          </div>
        </div>

        {loading && !data.items.length ? (
          <Spinner text="正在加载部署记录…" />
        ) : !data.items.length ? (
          <Empty text="没有符合条件的部署记录" icon="history" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: '17%' }}>部署时间</th>
                    <th style={{ width: '20%' }}>项目</th>
                    <th style={{ width: '11%' }}>版本</th>
                    <th style={{ width: '12%' }}>操作类型</th>
                    <th style={{ width: '13%' }}>操作人</th>
                    <th style={{ width: '9%' }}>结果</th>
                    <th style={{ width: '18%' }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <span className="mono small">{fmtTime(d.at)}</span>
                        <div className="cell-sub">{timeAgo(d.at)}</div>
                      </td>
                      <td>
                        <div className="cell-title">{d.projectName}</div>
                        <div className="cell-sub">/sites/{d.slug}/</div>
                      </td>
                      <td>
                        <span className="mono">{d.version}</span>
                      </td>
                      <td>
                        <span className={`tag ${ACTION_TONE[d.action] || 'info'}`}>
                          {ACTION_LABEL[d.action] || d.action}
                        </span>
                      </td>
                      <td>
                        {d.operatorName}
                        <div className="cell-sub">{d.operator}</div>
                      </td>
                      <td>
                        <span className={`pill ${d.status === 'success' ? 'ok' : 'bad'}`}>
                          <i className="dot" />
                          {d.status === 'success' ? '成功' : '失败'}
                        </span>
                      </td>
                      <td>
                        <div className="cell-desc" title={d.message}>
                          {d.message}
                        </div>
                        <div className="cell-sub">
                          {d.files} 个文件 · {fmtBytes(d.sizeBytes)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pager">
              <span>
                共 {data.total} 条 · 第 {data.page} / {totalPages} 页
              </span>
              <div>
                <button
                  type="button"
                  className="btn xs ghost"
                  disabled={data.page <= 1}
                  onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
                >
                  上一页
                </button>
                <button
                  type="button"
                  className="btn xs ghost"
                  disabled={data.page >= totalPages}
                  onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
