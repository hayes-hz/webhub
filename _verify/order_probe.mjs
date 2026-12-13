/** 经服务 API 验证检索排序（读到的是运行进程内存里的索引） */
const BASE = 'http://127.0.0.1:9210';

const login = async (username, password) => {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return (await res.json()).token;
};

const token = await login('admin', 'admin123');
const status = await fetch(`${BASE}/api/ai/status`, { headers: { Authorization: `Bearer ${token}` } });
const st = await status.json();
console.log(`索引：${st.knowledge.docCount} 文档 / ${st.knowledge.chunkCount} 片段 · 构建于 ${st.knowledge.builtAt}`);
console.log(`目录是否已变更（stale）：${st.knowledge.stale}`);

for (const q of ['上传的文件有什么大小和数量限制？', '访问标识能改吗？']) {
  const res = await fetch(`${BASE}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ question: q }),
  });
  const d = await res.json();
  console.log(`\nQ: ${q}   (mode=${d.mode})`);
  (d.sources || []).slice(0, 3).forEach((s) => {
    console.log(`  [${s.ref}] score=${s.score}  ${s.section}  → ${s.text.slice(0, 22).replace(/\n/g, ' ')}`);
  });
}
