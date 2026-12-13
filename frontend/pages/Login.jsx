import React, { useState } from 'react';
import { api, getToken, setToken } from '../api.js';
import { Icon } from '../components/ui.jsx';

const FEATURES = [
  { icon: 'upload', title: '上传即发布', text: '选择 HTML 文件或整个文件夹，落盘后立即生成可访问网址。' },
  { icon: 'pulse', title: '状态可观测', text: '周期性真实请求线上地址，记录 HTTP 状态码与响应耗时。' },
  { icon: 'history', title: '变更有留痕', text: '每次发布 / 重部署 / 更新都写入部署记录，时间版本人员可追溯。' },
];

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/auth/login', { method: 'POST', body: { username, password } });
      setToken(r.token);
      onLogin(r.user);
    } catch (err) {
      setError(err.message);
      setToken(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <section className="login-left">
        <div className="brand big">
          <span className="brand-mark">W</span>
          <div>
            <strong>Webhub</strong>
            <small>自研 Web 项目集中管理平台</small>
          </div>
        </div>
        <h2>一处托管你所有自研 Web 项目</h2>
        <ul className="feature-list">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="feature-icon">
                <Icon name={f.icon} size={16} />
              </span>
              <div>
                <strong>{f.title}</strong>
                <p>{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="login-right">
        <form className="login-card" onSubmit={submit}>
          <h3>登录控制台</h3>
          <p className="login-sub">请使用管理员分配的账号登录</p>

          <label className="field">
            <span className="field-label">用户名</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="请输入用户名"
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">密码</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="请输入密码"
            />
          </label>

          {error ? (
            <p className="login-error">
              <Icon name="alert" size={14} />
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn primary block" disabled={busy}>
            {busy ? '登录中…' : '登 录'}
          </button>

          <div className="login-hint">
            <strong>初始账号</strong>
            <span>管理员 admin / admin123</span>
            <span>运维 ops / ops123456</span>
            <span>访客 guest / guest123</span>
          </div>
        </form>
      </section>
    </div>
  );
}
