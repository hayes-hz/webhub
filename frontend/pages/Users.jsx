import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ConfirmDialog, Empty, Field, Icon, Modal, Spinner, useToast } from '../components/ui.jsx';
import { ROLE_DESC, ROLE_LABEL, fmtTime, timeAgo } from '../lib/format.js';

function UserDialog({ open, target, roles, currentUser, onClose, onDone }) {
  const toast = useToast();
  const isEdit = Boolean(target);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('viewer');
  const [status, setStatus] = useState('active');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setBusy(false);
    setPassword('');
    if (isEdit) {
      setUsername(target.username);
      setName(target.name || '');
      setRole(target.role);
      setStatus(target.status);
    } else {
      setUsername('');
      setName('');
      setRole('viewer');
      setStatus('active');
    }
  }, [open, target, isEdit]);

  const isSelf = isEdit && target.id === currentUser.id;
  const roleKeys = Array.isArray(roles) && roles.length ? roles : Object.keys(ROLE_LABEL);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      if (isEdit) {
        const body = { name, role, status };
        if (password) body.password = password;
        await api(`/users/${target.id}`, { method: 'PATCH', body });
        toast(`已更新用户「${target.username}」`, 'ok');
      } else {
        await api('/users', { method: 'POST', body: { username, name, role, password } });
        toast(`已创建用户「${username}」`, 'ok');
      }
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
      onClose={onClose}
      width={520}
      title={isEdit ? `编辑用户：${target?.username}` : '新增用户'}
      subtitle={isEdit ? `创建于 ${fmtTime(target?.createdAt)}` : '为平台成员分配账号与角色'}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="btn primary" onClick={submit} disabled={busy}>
            {busy ? '提交中…' : isEdit ? '保存修改' : '创建用户'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {!isEdit && (
          <Field label="用户名" required hint="登录使用，3-24 位字母 / 数字 / . _ -">
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="例如：zhangsan" />
          </Field>
        )}

        <Field label="姓名">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="用于展示与部署记录留痕" />
        </Field>

        <Field label="角色" hint={isSelf ? '不能修改自己的角色' : ROLE_DESC[role]}>
          <select value={role} onChange={(e) => setRole(e.target.value)} disabled={isSelf}>
            {roleKeys.map((k) => (
              <option key={k} value={k}>
                {ROLE_LABEL[k] || k}
              </option>
            ))}
          </select>
        </Field>

        {isEdit && (
          <Field label="账号状态" hint={isSelf ? '不能停用自己' : ''}>
            <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={isSelf}>
              <option value="active">启用</option>
              <option value="disabled">停用</option>
            </select>
          </Field>
        )}

        <Field label={isEdit ? '重置密码' : '初始密码'} required={!isEdit} hint="至少 6 位；编辑时留空表示不修改">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isEdit ? '留空则不修改密码' : '请输入初始密码'}
            autoComplete="new-password"
          />
        </Field>
      </div>

      {error ? (
        <p className="form-error">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

export default function Users({ user }) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState({ type: null, target: null });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api('/users');
      setItems(r.items);
      setRoles(Object.keys(r.roles || {}));
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const closeDialog = () => setDialog({ type: null, target: null });

  const toggleStatus = async (u) => {
    setBusy(true);
    try {
      await api(`/users/${u.id}`, {
        method: 'PATCH',
        body: { status: u.status === 'active' ? 'disabled' : 'active' },
      });
      toast(`已${u.status === 'active' ? '停用' : '启用'}「${u.username}」`, 'ok');
      load();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async () => {
    setBusy(true);
    try {
      await api(`/users/${dialog.target.id}`, { method: 'DELETE' });
      toast(`已删除用户「${dialog.target.username}」`, 'ok');
      closeDialog();
      load();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="panel">
        <div className="toolbar">
          <div className="legend">
            {Object.entries(ROLE_LABEL).map(([key, label]) => (
              <span key={key} className={`role-tag ${key}`}>
                {label}
              </span>
            ))}
            <span className="cell-sub">角色决定可执行的操作，权限在后端二次校验</span>
          </div>
          <div className="toolbar-right">
            <button type="button" className="btn ghost" onClick={load} disabled={loading}>
              <Icon name="refresh" size={14} />
              刷新
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => setDialog({ type: 'create', target: null })}
            >
              <Icon name="plus" size={14} />
              新增用户
            </button>
          </div>
        </div>

        {loading && !items.length ? (
          <Spinner text="正在加载用户列表…" />
        ) : !items.length ? (
          <Empty text="暂无用户" icon="users" />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: '20%' }}>用户</th>
                  <th style={{ width: '16%' }}>角色</th>
                  <th style={{ width: '12%' }}>状态</th>
                  <th style={{ width: '18%' }}>创建时间</th>
                  <th style={{ width: '18%' }}>最近登录</th>
                  <th style={{ width: '16%' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="cell-title">
                          {u.name || u.username}
                          {isSelf ? <span className="self-tag">当前账号</span> : null}
                        </div>
                        <div className="cell-sub">@{u.username}</div>
                      </td>
                      <td>
                        <span className={`role-tag ${u.role}`}>{ROLE_LABEL[u.role] || u.role}</span>
                        <div className="cell-sub">{ROLE_DESC[u.role]}</div>
                      </td>
                      <td>
                        <span className={`pill ${u.status === 'active' ? 'ok' : 'idle'}`}>
                          <i className="dot" />
                          {u.status === 'active' ? '启用' : '停用'}
                        </span>
                      </td>
                      <td>
                        <span className="mono small">{fmtTime(u.createdAt)}</span>
                      </td>
                      <td>
                        <span className="mono small">{u.lastLoginAt ? fmtTime(u.lastLoginAt) : '从未登录'}</span>
                        {u.lastLoginAt ? <div className="cell-sub">{timeAgo(u.lastLoginAt)}</div> : null}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn xs ghost"
                            onClick={() => setDialog({ type: 'edit', target: u })}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn xs ghost"
                            disabled={isSelf || busy}
                            onClick={() => toggleStatus(u)}
                          >
                            {u.status === 'active' ? '停用' : '启用'}
                          </button>
                          <button
                            type="button"
                            className="btn xs ghost danger"
                            disabled={isSelf || busy}
                            onClick={() => setDialog({ type: 'delete', target: u })}
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UserDialog
        open={dialog.type === 'create' || dialog.type === 'edit'}
        target={dialog.type === 'edit' ? dialog.target : null}
        roles={roles}
        currentUser={user}
        onClose={closeDialog}
        onDone={() => {
          closeDialog();
          load();
        }}
      />

      <ConfirmDialog
        open={dialog.type === 'delete'}
        danger
        busy={busy}
        title="删除用户"
        confirmText="确认删除"
        text={`将删除账号「${dialog.target?.username}」。该用户创建过的项目会保留，负责人显示为历史姓名。`}
        onCancel={closeDialog}
        onConfirm={onDelete}
      />
    </>
  );
}
