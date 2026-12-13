import fs from 'node:fs';
import net from 'node:net';
import { DATA_DIR, PORT, PUBLISH_DIR, STORAGE_DIR } from './config.js';

const TARGETS = [DATA_DIR, STORAGE_DIR, PUBLISH_DIR];

if (!process.argv.includes('--yes')) {
  console.error('该操作会清空 data/ storage/ publish/ 三个由本平台生成的目录。');
  console.error('确认后请执行： npm run reset -- --yes');
  process.exit(1);
}

/** 服务在跑时清数据没有意义：内存里的 db 会在下次巡检落盘时把数据写回来 */
const running = await new Promise((resolve) => {
  const socket = net.connect({ port: PORT, host: '127.0.0.1' });
  const done = (value) => {
    socket.destroy();
    resolve(value);
  };
  socket.once('connect', () => done(true));
  socket.once('error', () => done(false));
  socket.setTimeout(600, () => done(false));
});
if (running) {
  console.error(`检测到端口 ${PORT} 仍有服务在运行，请先停止服务再执行 reset，`);
  console.error('否则本次清空会被运行中进程的内存数据覆盖回去。');
  process.exit(1);
}

/** Windows 上刚退出的进程可能尚未释放目录句柄，删除会抛 EPERM/EBUSY，重试几次 */
function removeDirRobust(dir) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      if (attempt === 5) {
        const hint =
          e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'ENOTEMPTY'
            ? '目录仍被占用：请确认服务与编辑器已退出（终端 Ctrl+C、关闭打开的 data.json）后重试'
            : e.message;
        throw new Error(`删除 ${dir} 失败（${e.code || 'UNKNOWN'}）：${hint}`);
      }
      // 同步等待 300ms 后重试，避免依赖异步调度
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
      continue;
    }
    if (fs.existsSync(dir)) continue; // 仍有残留继续重试
    return;
  }
  throw new Error(`删除 ${dir} 后仍存在残留，请手动检查`);
}

for (const dir of TARGETS) {
  removeDirRobust(dir);
  console.log(`已清空 ${dir}`);
}
console.log('下次启动将重新生成初始数据。');
