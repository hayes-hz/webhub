/** 知识库切片与检索质量探针（不依赖服务，直接调 knowledge.js） */
import { buildIndex, indexMeta, search } from '../backend/knowledge.js';

const meta = await buildIndex();
console.log(`文档 ${meta.docCount} 个 · 片段 ${meta.chunkCount} 个`);
for (const d of meta.docs) console.log(`  ${d.file}  (${d.size} B, ${d.chunks} 片段)`);
if (meta.warnings.length) console.log('警告：', meta.warnings);

const QUESTIONS = [
  '上传文件有什么大小和数量限制？',
  '访问标识可以修改吗？有什么命名要求？',
  '访客角色可以做哪些操作？',
  '健康检查判定在线的标准是什么？',
  '删除项目之后部署记录还在吗？',
  '为什么图片和样式加载不出来？',
  '重置数据要怎么做？',
  '今天天气怎么样',
];

let ok = 0;
for (const q of QUESTIONS) {
  const hits = search(q, 3);
  console.log(`\nQ: ${q}`);
  if (!hits.length) {
    console.log('  （无命中）');
    continue;
  }
  hits.forEach((h) => {
    const text = h.text.replace(/\n+/g, ' ').slice(0, 58);
    console.log(`  [${h.ref}] score=${h.score}  ${h.section}  → ${text}…`);
  });
  if (hits[0].score >= 1) ok += 1;
}
console.log(`\n有实质命中的问题：${ok}/${QUESTIONS.length}`);
