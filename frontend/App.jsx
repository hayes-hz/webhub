import React, { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import { Icon, Spinner, ToastProvider } from './components/ui.jsx';
import { ROLE_LABEL } from './lib/format.js';
import Login from './pages/Login.jsx';
import Projects from './pages/Projects.jsx';
import Deployments from './pages/Deployments.jsx';
import Users from './pages/Users.jsx';
import Assistant from './pages/Assistant.jsx';

const NAV = [
  { key: 'projects', label: '项目', icon: 'grid' },
  { key: 'deployments', label: '部署记录', icon: 'history' },
  { key: 'assistant', label: 'AI 助手', icon: 'sparkles' },
  { key: 'users', label: '用户管理', icon: 'users', roles: ['admin'] },
];

const readHash = () => (window.location.hash || '').replace(/^#\/?/, '') || 'projects';

function Shell({ user, onLogout }) {
  const [route, setRoute] = useState(readHash);

  useEffect(() => {
    const onHash = () => setRoute(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const items = NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  const current = items.find((i) => i.key === route) || items[0];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">W</span>
          <div>
            <strong>Webhub</strong>
            <small>Web 项目管理平台</small>
          </div>
        </div>

        <nav className="nav">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item${current.key === item.key ? ' active' : ''}`}
              onClick={() => {
                window.location.hash = `#/${item.key}`;
              }}
              style={{ display: 'block', width: '100%', textAlign: 'left' }}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="foot-title">
            <Icon name="link" size={13} /> 发布地址规则
          </div>
          <code>/sites/&lt;访问标识&gt;/</code>
          <p>上传即发布，占用本地 9210 端口</p>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <h1>{current.label}</h1>
          <div className="user-chip">
            <div className="avatar">{(user.name || user.username).slice(0, 1)}</div>
            <div className="user-meta">
              <strong>{user.name || user.username}</strong>
              <span className={`role-tag ${user.role}`}>{ROLE_LABEL[user.role] || user.role}</span>
            </div>
            <button type="button" className="icon-btn" onClick={onLogout} title="退出登录">
              <Icon name="logout" />
            </button>
          </div>
        </header>

        <main className="content">
          {current.key === 'projects' && <Projects user={user} />}
          {current.key === 'deployments' && <Deployments />}
          {current.key === 'assistant' && <Assistant user={user} />}
          {current.key === 'users' && <Users user={user} />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      if (!getToken()) {
        setReady(true);
        return;
      }
      try {
        const r = await api('/auth/me');
        setUser(r.user);
      } catch {
        setToken(null);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  return (
    <ToastProvider>
      {!ready ? (
        <div className="boot">
          <Spinner text="正在连接 Webhub…" />
        </div>
      ) : user ? (
        <Shell
          user={user}
          onLogout={() => {
            setToken(null);
            setUser(null);
          }}
        />
      ) : (
        <Login onLogin={setUser} />
      )}
    </ToastProvider>
  );
}
