/** 检索打分细节探针：看同一问题的不同问法排名差异 */
import { buildIndex, search, tokenize } from '../backend/knowledge.js';

await buildIndex();

const QUESTIONS = [
  '上传的文件有什么大小和数量限制？',
  '上传文件有什么大小和数量限制？',
  '文件大小上限是多少',
  '访问标识能改吗？',
  '访客能做什么？',
  '怎么重置数据',
];

for (const q of QUESTIONS) {
  console.log(`\nQ: ${q}`);
  console.log(`   tokens: ${tokenize(q).join(' ')}`);
  search(q, 5).forEach((h) => {
    const head = h.text.slice(0, 24).replace(/\n/g, ' ');
    console.log(`   [${h.ref}] score=${h.score} matched=${h.matched}  ${head}`);
  });
}
