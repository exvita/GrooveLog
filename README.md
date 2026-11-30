<img width="590" height="1278" alt="IMG_6558" src="https://github.com/user-attachments/assets/f70d4ded-0783-4d0c-8fc0-c8aceb6376dd" /><img width="590" height="1278" alt="IMG_6560" src="https://github.com/user-attachments/assets/ba56171c-7ec6-4228-8022-ffc77ff94a0b" /># -----------------------GrooveLog-----------------------
# -------------黑胶唱片收藏档案与聆听记录本-------------

GrooveLog 是一款面向黑胶唱片收藏者的 **本地优先（Local-First）PWA Web 应用**。无需账号注册或云端数据库，所有藏品、压缩封面、聆听日志、艺人档案与曲目歌单均直接保存在浏览器的 **IndexedDB** 中；支持手机端拍照识碟、多视图藏品架浏览、艺人全碟 / 合辑系列收集进度表，以及网友各自填写 API Key 的多人共享模式。
#演示网页https://vinyl.exvita.com/

---

## 手机端截图
<img width="590" height="1278" alt="IMG_6555" src="https://github.com/user-attachments/assets/816ef394-9e3f-4e01-b3c2-7d7d787e99ab" />
<img width="590" height="1278" alt="IMG_6556" src="https://github.com/user-attachments/assets/b3a1193c-c653-476b-b771-3d4242e33c20" />
<img width="590" height="1278" alt="IMG_6557" src="https://github.com/user-attachments/assets/a326f8b3-ca00-418c-8e64-00f4017d2d1f" />
<img width="590" height="1278" alt="IMG_6558" src="https://github.com/user-attachments/assets/806debfe-fa7f-45fb-ba45-bd6266bcbc91" />
<img width="590" height="1278" alt="IMG_6559" src="https://github.com/user-attachments/assets/32fc8bcf-11c1-433c-9602-c8ee15dabb79" />
<img width="590" height="1278" alt="IMG_6560" src="https://github.com/user-attachments/assets/bcc5296e-b882-49cc-a2b0-3ca6df3e044c" />
<img width="590" height="1278" alt="IMG_6561" src="https://github.com/user-attachments/assets/90494153-ba68-43ec-a8c4-8b5ff9fe36e7" />


---

## 核心功能
### 1. 拍照识碟与官方同版封面校验
- 支持手机直接拍照、相册选图或视频截帧识别黑胶封面。
- 识别专辑名称、艺人、发行年份、流派、厂牌、唱片规格及代表曲目。
- 自动联网检索高清官方专辑封面并做同版视觉一致性比对；未找到同版官方封面时，自动将实拍图裁剪压缩为 `800×800 WebP` 保存在本地。
- 识别或更新档案时自动抓取并本地缓存 **完整专辑歌单** 与 **网易云音乐 / QQ 音乐 / Apple Music** 直达链接。

### 2. 多视图黑胶藏品架与分页浏览
- 支持 **瀑布流 / 列表 / 双列 / 三列** 四种布局视图切换（手机端与桌面端均适配并记忆偏好）。
- 支持 **20 / 50 / 100 张每页或全部显示** 的分页控制，减少大量封面位图渲染带来的移动端内存压力。
- 支持关键词搜索（专辑名、艺术家、厂牌、风格标签）、流派筛选与多维度排序（最近入库 / 聆听最多 / 最近播放 / 年份升序）。
- 支持一键记录「听一次」与聆听笔记，详情抽屉支持修改档案、替换/重新匹配封面、编辑歌单与平台链接。

### 3. 艺术家档案 & 合辑系列收集 Check List
- **个人 / 乐队档案**：展示音乐人生卒/成立时间、生平风格演变、重要里程碑时间线，以及核心专辑 Check List。
- **合辑系列表格（Various Artists）**：针对无单一固定艺人的合辑黑胶，支持通过封面或系列名称生成全卷对照表。
- Check List 自动比对本地黑胶库计算集碟进度，同时也支持 **自由勾选/取消勾选**、**手动添加专辑（支持从同系列或本地唱片复制）**、一键加入想收清单或拍照补齐。

### 4. 听歌统计、猜你喜欢与本地备份
- **听歌统计**：统计累计聆听次数、流派分布、常听唱片排行、近期聆听流水与想收清单。
- **猜你喜欢**：结合本地藏品与聆听次数偏好生成推荐清单，支持一键加入想收或直接拍照收录。
- **本地数据备份与迁移**：支持导出完整 JSON 备份文件（含实拍封面、日志与缓存档案），换设备时可选择「合并保留」或「覆盖替换」恢复。

### 5. 多人分发友好：自带 API 接口配置
- 页面顶部「本地备份」旁内置 **「API 接口」** 设置弹窗。
- 将网站分发给朋友或网友使用时，每位访问者可填入自己的 **Gemini API Key** 或自定义后端接口地址（仅保存在各自浏览器的 `localStorage` 中，互不干扰、不消耗站长配额），并支持一键「测试连接」。

---

## 技术栈

- **前端**：React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons
- **本地存储**：Browser IndexedDB + `localStorage` + `vite-plugin-pwa`（支持添加到手机主屏幕离线查看）
- **后端代理（二选一）**：
  - **Node.js / Express**：`server.ts`（开发环境与独立 Node 部署）
  - **Apache + PHP（7.4 – 8.3）**：`public/api/index.php`（零 Composer 依赖，适合 Bluehost 等共享虚拟主机）

---

## 目录结构

```text
├── index.html                  # 应用入口 HTML
├── server.ts                   # Express 开发服务器与后端 API 代理
├── public/
│   ├── .htaccess               # Apache 重写与敏感文件保护规则
│   └── api/
│       ├── index.php           # PHP 后端代理（Bluehost / Apache 部署用）
│       └── config.example.php  # PHP 端 API Key 配置示例
├── src/
│   ├── App.tsx                 # 主应用状态与页面调度
│   ├── types/vinyl.ts          # 数据结构类型定义
│   ├── lib/
│   │   ├── apiClient.ts        # 前端 API 请求封装（支持自定义接口与 Key）
│   │   ├── db.ts               # IndexedDB 本地数据库封装与导入导出
│   │   └── imageUtils.ts       # 前端图片裁剪与 WebP 压缩工具
│   └── components/             # 藏品架、拍照入库、详情抽屉、艺人/系列档案、统计与弹窗组件
└── BLUEHOST_DEPLOY.md          # Bluehost 共享空间详细部署说明
```

---

## 本地运行（Node.js）

### 环境要求
- Node.js 18+（或 Bun）
- 一个 [Google AI Studio](https://aistudio.google.com/apikey) 的 Gemini API Key（可选，也可在页面右上角「API 接口」弹窗中动态填入）

### 启动步骤

1. 安装依赖：
   ```bash
   npm install
   ```

2. 配置环境变量（参考 `.env.example`）：
   ```bash
   cp .env.example .env
   ```
   编辑 `.env` 文件，填入 `GEMINI_API_KEY`：
   ```env
   GEMINI_API_KEY="你的_GEMINI_API_KEY"
   ```

3. 启动开发服务器（默认监听 `3000` 端口）：
   ```bash
   npm run dev
   ```

4. 构建生产版本：
   ```bash
   npm run build
   ```
   构建产物输出在 `dist/` 目录，可使用 `npm start` 运行 Node 服务，或直接把 `dist/` 部署到支持 PHP 的共享主机。

---

## 共享空间（Apache / Bluehost）部署

如果你希望直接部署到无需 Node.js 的 PHP 虚拟主机：

1. 本地执行 `npm run build` 生成 `dist/` 文件夹。
2. 将 `dist/` 内所有文件（包含隐藏文件 `.htaccess` 与 `api/` 目录）上传到站点根目录。
3. 复制 `api/config.example.php` 为 `api/config.php`，按需填入默认 `GEMINI_API_KEY`（如果不填，访问者也可直接在网页顶部点击「API 接口」填写各自密钥使用）。

完整步骤请查看 [BLUEHOST_DEPLOY.md](./BLUEHOST_DEPLOY.md)。

---

## 隐私与数据说明

- 所有唱片收藏、封面图片、聆听记录与个人 API 配置均存储在用户自己的浏览器本地（IndexedDB / `localStorage`），应用服务端不保存用户个人数据。
- 建议定期通过顶部 **「本地备份」** 导出 JSON 文件妥善保存，以防清理浏览器缓存导致数据丢失。
