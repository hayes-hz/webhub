# Webhub — Web项目管理-webhub

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

**简介**：自研 Web 项目集中管理平台。上传 HTML 后系统自动落盘发布并生成可访问网址，支持后续更新与维护；
提供项目状态巡检、部署留痕、用户权限三项管理能力，并内置 AI 助手以 RAG 方式讲解平台规则条例。

## 访问地址

- 前端（开发模式 Vite 热更）：http://localhost:9212
- 后端 / 生产同源入口：http://localhost:9210
- 已发布站点的对外地址：`http://localhost:9210/sites/<访问标识>/`

> 端口已按《个人开发标准化指南》第一节登记：后端 9210、前端 9212（前端 = 后端 + 2）。
> 可用环境变量 `WEBHUB_PORT` 覆盖端口，`WEBHUB_BASE` 覆盖生成网址的前缀。

## 测试账号

| 用户名 | 密码 | 角色 | 权限 |
| --- | --- | --- | --- |
| admin | admin123 | 管理员 | 全部权限，含用户管理与 AI 配置 |
| ops | ops123456 | 运维 | 新建 / 更新 / 重新部署 / 删除项目；可重建知识库索引 |
| guest | guest123 | 访客 | 只读；可查看、提问、触发健康检查 |

权限在后端二次校验（`authRequired` + `CAN_EDIT` / `roleRequired`），不是靠前端隐藏按钮。

## 技术栈

- 后端：Node 22 + Express 4 + multer 2；无数据库，数据以 JSON 文件落盘
- 前端：React 18 + Vite 5；构建产物由后端同源托管，无独立部署步骤
- 助手：BM25 + 中文 bigram 检索（无向量库依赖）+ OpenAI 兼容接口生成
- 文档解析：mammoth（.docx）、pdf-parse（.pdf）

## 数据库

**无数据库**，全部数据以文件形式保存在项目内：

| 内容 | 位置 |
| --- | --- |
| 运行数据（用户 / 项目 / 部署记录 / AI 配置） | `data/data.json`（.tmp + rename 原子写，写入串行化） |
| 知识库文档 | `knowledge/`（内置《平台规则条例》，可放入自有文档） |
| 上传快照（唯一事实来源） | `storage/projects/<项目id>/source/` |
| 线上发布目录 | `publish/<访问标识>/` |
| 前端构建产物 | `frontend/dist/` |

清空全部运行数据：`npm run reset -- --yes`（清 `data/ storage/ publish/`，清完需重启服务才会重建初始数据）。

## 启动

```bash
npm install              # 首次
npm run dev              # 开发：API(9210) + Vite(9212) 同时启动
```

生产式运行（前后端同源，单端口）：

```bash
npm run build            # 构建前端到 frontend/dist
npm start                # 访问 http://localhost:9210
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 并行启动 API 与 Vite 开发服务器 |
| `npm run dev:api` | 只起后端（`node --watch`，改后端自动重启） |
| `npm run dev:web` | 只起前端 Vite |
| `npm run build` | 构建前端到 `frontend/dist/` |
| `npm start` | 只起后端（若 `frontend/dist` 存在则一并托管前端） |
| `npm run reset -- --yes` | 清空 `data/ storage/ publish/` |

## 目录结构

```
Web项目管理-webhub/
├─ backend/                   # 后端工程（Express）
│  ├─ index.js                # 应用装配：路由挂载、/sites 静态托管、SPA 回退、错误处理
│  ├─ config.js               # 端口 / 目录常量（端口 9210 在此）
│  ├─ store.js                # JSON 落盘（原子写 + 串行化）
│  ├─ auth.js                 # scrypt 口令哈希、HMAC 签名 token、角色中间件
│  ├─ publish.js              # 路径清洗、快照写入、目录复制、入口探测、体积统计
│  ├─ upload.js               # multer 临时落盘 + relPaths 配对
│  ├─ deploy.js               # 从快照部署 + 部署记录写入
│  ├─ health.js               # 真实 HTTP 巡检 + 定时全量巡检
│  ├─ knowledge.js            # 知识库解析（md/txt/html/docx/pdf）、切片、BM25 检索
│  ├─ ai.js                   # 模型配置读写、提示词、OpenAI 兼容调用与降级
│  ├─ seed.js                 # 初始账号 / 示例项目 / 示例历史
│  ├─ reset.js                # 清空运行数据（含"服务在跑就拒绝"与句柄重试守卫）
│  └─ routes/                 # auth | users | projects | deployments | ai
├─ frontend/                  # 前端工程（React + Vite）
│  ├─ index.html              # Vite 入口
│  ├─ vite.config.js          # root 固定为 frontend/，代理 /api 与 /sites 到 9210
│  ├─ App.jsx / main.jsx / api.js / styles.css
│  ├─ pages/                  # Login | Projects | Deployments | Users | Assistant
│  ├─ components/             # ui.jsx（图标 / Modal / Toast / 状态标签）、UploadField.jsx
│  ├─ lib/format.js           # 角色与操作标签、时间与体积格式化、剪贴板
│  └─ dist/                   # 构建产物（由后端托管）
├─ knowledge/                 # 知识库文档（平台规则条例.md）
├─ _verify/                   # 验收脚本与截图（开发工具，非站点内容）
├─ data/ storage/ publish/    # 运行期生成，勿提交
└─ package.json               # 统一依赖与脚本入口
```

## 四个模块

### 1. 项目模块 `/api/projects`

- 列表展示：项目名、访问标识、文件数与体积、版本与部署次数、负责人、更新时间
- 状态列：在线 / 离线 / 待巡检 + 最近一次 HTTP 状态码、响应耗时、检查时间、失败原因
- 行内操作：访问地址可点击打开并可复制、状态行脉冲图标立即巡检、**重新部署**、**更新**、**删除**
- 工具栏：关键字搜索、状态筛选、全部巡检、刷新；5 张统计卡（总数 / 在线 / 离线 / 待巡检 / 今日部署）
- 页面每 15 秒静默刷新，服务端每 60 秒全量巡检

### 2. 部署记录模块 `/api/deployments`

- 记录每次 `新建发布 / 版本更新 / 重新部署 / 删除项目` 的时间、项目、版本、操作人、结果、说明、文件数与体积
- 支持按项目 / 操作类型 / 结果筛选与分页，顶部汇总总数、成功、失败、今日部署
- 失败同样留痕；项目删除后记录保留，用于追溯

### 3. 用户管理模块 `/api/users`（仅管理员）

- 用户列表：姓名、账号、角色、状态、创建时间、最近登录
- 新增用户、编辑（姓名 / 角色 / 状态 / 重置密码）、启停、删除
- 守卫：不能改自己的角色、不能停用或删除自己、系统至少保留一名启用状态的管理员

### 4. AI 助手模块 `/api/ai`

- **知识库**：`knowledge/` 目录，支持 `.md` `.txt` `.html` `.json` `.docx` `.pdf`；内置《平台规则条例》8 章 45 条
- **问答页**：对话流 + 依据片段（可展开看原文与出处）+ 示例问题；回答里的 `[1]` 对应片段序号
- **状态条**：显示文档数 / 片段数 / 索引时间；目录变化时提示"索引可能已过期"并可一键重建
- **权限**：提问 = 所有登录用户；重建索引 = admin/operator；模型配置 = 仅 admin
- **回答边界**：只依据检索到的片段回答，片段未涵盖时回答"条例中未规定"，不编造

## 接口一览

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | 公开 | 登录换取 token（7 天有效） |
| GET | `/api/auth/me` | 登录 | 当前用户 |
| GET | `/api/projects` | 登录 | 列表 + 统计，支持 `q`、`status` |
| GET | `/api/projects/:id` | 登录 | 单个项目 + 快照文件清单 |
| POST | `/api/projects` | admin/operator | 上传并首次发布（multipart） |
| PATCH | `/api/projects/:id` | admin/operator | 改名称 / 描述 / 版本（不重发内容） |
| POST | `/api/projects/:id/update` | admin/operator | 上传新版本，版本号留空自动 +1 |
| POST | `/api/projects/:id/redeploy` | admin/operator | 从快照重新部署 |
| POST | `/api/projects/:id/check` | 登录 | 单个巡检 |
| POST | `/api/projects/check-all` | 登录 | 全量巡检 |
| DELETE | `/api/projects/:id` | admin/operator | 删除项目与发布目录 |
| GET | `/api/deployments` | 登录 | 记录列表，支持项目 / 结果 / 操作 / 分页 |
| GET/POST/PATCH/DELETE | `/api/users` | admin | 用户增删改查 |
| GET | `/api/ai/status` | 登录 | 知识库状态 + 模型配置状态（不含密钥） |
| POST | `/api/ai/chat` | 登录 | 提问，返回回答与依据片段 |
| POST | `/api/ai/reindex` | admin/operator | 重新扫描 `knowledge/` 并重建索引 |
| PUT | `/api/ai/config` | admin | 保存 Base URL / 模型 / 密钥 / topK / 温度 |
| GET | `/sites/<访问标识>/` | 公开 | 已发布站点 |

## 关键实现说明

### 发布模型：快照 + 发布目录分离

```
storage/projects/<项目id>/source/   ← 上传文件快照（唯一事实来源）
publish/<访问标识>/                  ← 线上发布目录，被 /sites/<标识>/ 静态托管
```

- **新建 / 更新**：写入快照 → 从快照重建发布目录 → 探测入口 → 巡检 → 记一条部署记录
- **重新部署**：不动内容，只从快照重建发布目录（可用作目录被误删 / 需要重新释放时的恢复动作）
- **删除**：同时清理快照与发布目录，访问地址立即 404
- 入口探测：优先根目录 `index.html`，否则取层级最浅的第一个 `.html`

### 上传与目录结构

- 选择**文件夹**（`webkitdirectory`）上传时保留子目录，并自动去掉最外层目录名，使 `index.html` 落在站点根目录
- 普通多选无法携带目录信息，非 HTML 资源会被平铺到站点根目录 —— 含 `assets/` 之类子目录的项目请用「选择文件夹」
- 相对路径由前端 `relPaths` 字段随表单提交（同时规避 multipart 文件名编码问题），后端逐段清洗，拒绝 `..` 与绝对路径

### 访问标识（slug）

- 归一化：转小写、空格转 `-`、剔除非法字符；推导不出有效标识时明确报 400，不做静默兜底
- 发布后不可修改，保证已分享出去的网址长期有效

### 知识库检索（为什么不用向量库）

- **切片**：按标题分节后，以**空行分隔的段落**为最小单元 —— 条例这种"一条一段"的文档正好一条一片；
  短于 40 字的段落与下一段合并，超长段落按 600 字步长硬切
- **检索**：BM25（k1=1.5, b=0.75）+ 中文 bigram + 英文/数字整词
- **三层中文调优**：① 丢弃含虚字的 bigram（问句"上传的文件…"产生的 `传的`/`的文` 会把无关片段抬到第一）；
  ② 补一层非虚字单字（找回"能改吗"丢失的动词信号）；③ 单字只允许加分、不允许单独构成命中
  （否则"今天天气"会硬凑出片段让模型瞎答）
- **不做向量检索**：条例在几十条量级，词法检索足够且零依赖、可离线、结果可解释（能显示命中出处）

### AI 生成与降级

- 调用 OpenAI 兼容的 `POST {baseUrl}/chat/completions`，把命中片段拼进上下文，要求模型只用片段作答并标注引用编号
- **未配置模型** → 纯检索模式：直接返回命中片段原文，页面明确提示
- **模型调用失败** → 返回明确错误原因，同时仍附上命中片段
- **密钥处理**：仅保存在本地 `data/data.json`；接口只回传"是否已配置"与末四位掩码，从不回传明文

## 已知边界

- **仅本地运行**：生成的是 `http://localhost:9210/...` 地址，未做公网部署与本机以外访问的鉴权。
- **健康检查是自请求**：后端请求自己的 `/sites/...`，只能证明"服务能取到该资源"，不等于外网可达性探测。
- **单进程 JSON 存储**：适合单人 / 小团队；并发写通过串行化落盘规避损坏，但不是多实例方案。
- **无 HTTPS / 无防暴力破解**：登录接口未做限流，请勿直接暴露到公网。
- **AI 回答不作为执行依据**：回答由外部模型基于检索片段生成，可能有归纳偏差；与平台实际行为不一致时以平台返回结果与条例条文为准。
- **密钥明文存放**：模型密钥以明文保存在本地 `data/data.json`，请勿提交到仓库或分享。
- **提问会离开本机**：启用模型后，问题与命中片段会发送到所配置的服务商。
- **PDF 提取限制**：扫描版 / 纯图片 PDF 无法提取文字，索引时给出警告并跳过。
- **示例数据**：首次启动写入的 2 个示例项目与 5 条示例历史为演示数据（说明字段标注"初始示例记录"），可 reset 清空。
