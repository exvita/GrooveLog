# --------------------GrooveLog V1.3----------------------
# -------------黑胶唱片收藏档案与聆听记录本--------------

GrooveLog 是一款面向黑胶唱片收藏者的 **本地优先（Local-First）PWA Web 应用**。无需账号注册或云端数据库，所有藏品、压缩封面、聆听日志、艺人档案与曲目歌单均直接保存在浏览器的 **IndexedDB** 中；支持手机端拍照识碟、多视图藏品架浏览、艺人全碟 / 合辑系列收集进度表。
> [!IMPORTANT]
> 需在使用前按页面提示在底部「设置」中配置 API 接口（默认 Gemini 或自定义国内外大模型）。
# 演示网页（建议手机端使用） https://vinyl.exvita.com/

---

## V1.3 更新内容
- **盘面颜色预览与色彩分布下钻**：入库扫描与详情主图新增「露出半张黑胶盘面」的实体颜色展示，内置经典黑胶、红透、蓝透、白胶、白透等多种碟面色彩，点击即可切换颜色；「听歌统计」新增「盘面颜色分布」，仅展示已收录颜色并支持点击直接查看该分类下的全部专辑。
- **Top 1–3 三级数据库阶梯检索**：默认优先匹配 **Top 1 · Apple Music / iTunes**（免 Token、高准确度），若封面或曲目未命中，支持在识碟预览页与详情页手动切换 **Top 2 / Top 3** 备选数据库再次匹配。
- **三路检索展示与流派管理升级**：详情页外部渠道重构为 **Apple Music、豆包 App 搜索、Google 搜索** 三路结果展示与快捷生成简评；「听歌统计」支持流派右侧快捷更名及多流派批量合并，并支持从单曲列表直接点击跳转艺人页。
- **多模型 API 通道管理（国内外接口）**：「设置 → API 接口」升级为分层配置弹窗，支持在 **站点默认 Gemini**、**中国国内主流 API**（豆包 / DeepSeek / 通义千问 / 智谱 / Kimi 等）与 **国外主流 API**（OpenAI / Claude 等）之间按需切换。
- **节日 / 生肖 / 节气主题与视听氛围系统**：「设置」新增界面风格模块，提供极简、圣诞冬夜、中国农历生肖年、二十四节气及自定义导入风格；支持昼夜模式跟随系统、字体与字号调整、克制不挡交互的微粒特效、自适应背景轻音乐，并提供支持一键复制/导出规范文本与 JSON 模板的弹窗说明。
- **细节优化与问题修复**：去掉推荐加载时重复的转圈图标、修正统计列表超长歌名溢出与右侧空白适配、提升深色及节日主题文字对比度、校准氛围音乐播放倍速等若干体验细节。

## V1.2 更新内容
- **唱片评分系统**：支持 1–5 星评分（入库、详情页、编辑页均可打分）与按「评分最高」排序展示。
- **直接拍照 + 照片旋转校对**：点击「拍照加碟」直接调起相机，拍照或相册选图后支持左/右 90° 旋转摆正再识别；精简相册上传弹窗移除重复拍照按钮。
- **底部 5 Tab 与全新「设置」页**：将首页顶部的「API 接口」「本地备份」「添加到桌面 App」集中收纳进底部最右侧「设置」页，首页抬头更简洁。
- **5 种视图布局与齐整排布**：原「瀑布流」更名为「单列」，视图顺序调整为 **单列 ｜ 双列 ｜ 三列 ｜ 四列 ｜ 列表**，并统一规范多列卡片信息区固定高度，消除过长标题导致的空白行。
- **聆听计数竞态修复**：修复首次打开详情页时后台补全歌单/链接覆盖首次「记录本次聆听」计数的问题。

## V1.1 更新内容
主流程（封面识别、艺人档案、合辑清单）升级为高日配额的 `gemini-3.5-flash-lite`（500 次/天），视觉封面校验与限流自动兜底切换至 `gemini-3.1-flash-lite`（独立 500 次/天），选碟推荐保留 `gemini-4-hydrogen` 并支持限流无感回落，大幅提升免费 API Key 的日可用额度与稳定性。

---

## 手机端截图
<p>
<img width="270" alt="IMG_6555" src="https://github.com/user-attachments/assets/816ef394-9e3f-4e01-b3c2-7d7d787e99ab" />
<img width="270" alt="IMG_6556" src="https://github.com/user-attachments/assets/b3a1193c-c653-476b-b771-3d4242e33c20" />
<img width="270" alt="IMG_6557" src="https://github.com/user-attachments/assets/a326f8b3-ca00-418c-8e64-00f4017d2d1f" />
</p>
<p>
<img width="270" alt="IMG_6558" src="https://github.com/user-attachments/assets/806debfe-fa7f-45fb-ba45-bd6266bcbc91" />
<img width="270" alt="IMG_6560" src="https://github.com/user-attachments/assets/bcc5296e-b882-49cc-a2b0-3ca6df3e044c" />
<img width="270" alt="IMG_6561" src="https://github.com/user-attachments/assets/90494153-ba68-43ec-a8c4-8b5ff9fe36e7" />
</p>

---

## 核心功能
### 1. 拍照识碟、半盘颜色预览与三级数据库匹配
- 点击顶部 **「拍照加碟」** 直接调起手机相机拍照，或通过「相册 / 手动」从照片图库与本地文件中选图。
- 拍照或选图后先进入 **方向旋转预览页**，支持左/右 90° 手动旋转摆正，确保封面识图与本地保存方向准确。
- 识别专辑名称、艺人、发行年份、流派、厂牌、唱片规格及代表曲目，并内置 **露出半张黑胶盘面** 的实体颜色预览（经典黑胶、红透、蓝透、白胶、白透等多种配色），入库与详情页点击盘面均可随时换色。
- 默认优先联网匹配 **Top 1 · Apple Music / iTunes**（免 Token、高准确度）高清官方封面与完整曲目；若未命中或版本不符，支持在识碟预览页与详情页手动切换 **Top 2（MusicBrainz / Cover Art Archive）** 与 **Top 3（公开黑胶目录）** 重试匹配，也可将实拍图裁剪压缩为 `800×800 WebP` 本地保存。
- 唱片详情页整合 **Apple Music、豆包 App 搜索、Google 搜索** 三路检索展示，并支持一键生成 AI 专辑背景与乐评摘要。

### 2. 多视图黑胶藏品架、评分与分页浏览
- 支持 **单列 / 双列 / 三列 / 四列 / 列表** 五种布局视图切换（手机端与桌面端均适配并记忆偏好），多列视图采用固定文字行高，版面整齐无多余空白。
- 支持 **1–5 星个人评分** 与多维度排序（最近入库 / 评分最高 / 聆听最多 / 最近播放 / 年份升序）。
- 支持 **20 / 50 / 100 张每页或全部显示** 的分页控制，减少大量封面位图渲染带来的移动端内存压力。
- 支持关键词搜索（专辑名、艺术家、厂牌、风格标签）与流派筛选，以及一键记录「听一次」与聆听笔记；详情抽屉支持修改档案、评分、盘面颜色、替换/重新匹配封面与编辑歌单。

### 3. 艺术家档案 & 合辑系列收集 Check List
- **个人 / 乐队档案**：展示音乐人生卒/成立时间、生平风格演变、重要里程碑时间线，以及核心专辑 Check List；支持从歌曲曲目或唱片卡直接点击跳转对应艺人页。
- **合辑系列表格（Various Artists）**：针对无单一固定艺人的合辑黑胶，支持通过封面或系列名称生成全卷对照表。
- Check List 自动比对本地黑胶库计算集碟进度，同时也支持 **自由勾选/取消勾选**、**手动添加专辑（支持从同系列或本地唱片复制）**、一键加入想收清单或拍照补齐。

### 4. 听歌统计、猜你喜欢与视听主题系统
- **听歌统计**：统计累计聆听次数、流派分布（支持快捷更名及多流派批量合并）、**盘面颜色分布**（仅显示已收录色彩，点击可展开查看对应专辑）、常听唱片排行、近期聆听流水与想收清单。
- **猜你喜欢**：结合本地藏品与聆听次数偏好生成推荐清单，支持一键加入想收或直接拍照收录。
- **界面风格与视听氛围**：提供 **极简唱片馆 / 圣诞冬夜 / 中国农历生肖年 / 二十四节气 / 自定义导入** 多种预设风格；支持昼夜模式（跟随系统/白天/黑夜）、三种字体与四档字号调节、克制轻盈的页面微粒特效（雪花/金烁/花瓣/萤火/落叶）及自适应循环轻音乐；支持导入本地背景壁纸、循环音乐与主题 JSON，并在弹窗内查看参数标准、一键复制或导出示例模板。

### 5. 多人分发友好：国内外多模型 API 通道与本地备份
- 底部 **「设置」** 页集中收纳 **API 接口与模型通道**、**本地备份与迁移**（导出完整 JSON 备份文件，支持「合并保留」或「覆盖替换」恢复）以及 **添加到桌面 App（PWA）**。
- API 设置支持在 **站点默认 Gemini**、**中国国内主流大模型**（豆包 / DeepSeek / 通义千问 / 智谱 / Kimi 等 OpenAI 兼容接口）与 **国外主流大模型**（OpenAI / Claude 等）之间按需切换。
- 将网站分发给朋友或网友使用时，每位访问者填入的密钥与模型地址仅保存在各自浏览器的 `localStorage` 中，互不干扰、不消耗站长配额，并支持一键「测试连接」。

---

## 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide Icons
- **动画与视听**：Motion + HTML5 Canvas 轻量微粒系统 + Web Audio API 主题氛围合成器（兼支持自定义循环音频）
- **本地存储与离线**：Browser IndexedDB（黑胶档案、聆听日志、艺人/系列缓存、自定义壁纸与音频）+ `localStorage`（视图偏好、多模型 API 配置、主题字体设置）+ `vite-plugin-pwa`（Service Worker 与主屏幕安装）
- **AI 与外部检索**：`@google/genai` SDK（`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` / `gemini-4-hydrogen`）、OpenAI 兼容及 Anthropic 协议透传；联动 Apple Music / iTunes、MusicBrainz / Cover Art Archive 与公开目录检索
- **后端代理（二选一）**：
  - **Node.js / Express**：`server.ts`（开发环境 `tsx` 热运行与独立 Node 部署）
  - **Apache + PHP（7.4 – 8.3）**：`public/api/index.php`（基于 cURL + JSON，零 Composer 依赖，支持默认 Gemini 与国内外第三方大模型请求头透传，适配 Bluehost 等共享虚拟主机）

---

## 目录结构

```text
├── index.html                      # 应用入口 HTML 与元数据配置
├── server.ts                       # Express 开发服务器与多模型 API 后端代理
├── vite.config.ts                  # Vite 8 与 PWA（Service Worker / Manifest）配置
├── public/
│   ├── .htaccess                   # Apache 重写、SPA 路由回退与敏感文件保护规则
│   ├── icon.svg / pwa-*.png        # PWA 应用图标资源
│   └── api/
│       ├── index.php               # PHP 后端代理（Bluehost / Apache 共享主机用）
│       └── config.example.php      # PHP 端默认 API Key 配置示例
├── src/
│   ├── App.tsx                     # 主应用状态调度、主题/音频同步与页面路由
│   ├── index.css                   # 全局样式与昼夜/节日主题 CSS 变量映射
│   ├── types/vinyl.ts              # 唱片、盘面颜色、数据库分级与档案数据结构定义
│   ├── lib/
│   │   ├── apiClient.ts            # 前端多模型 API 请求封装（默认 Gemini / 国内 / 国外）
│   │   ├── db.ts                   # IndexedDB 本地数据库封装与完整备份导入导出
│   │   ├── discColors.ts           # 黑胶盘面色彩与透明材质视觉配置
│   │   ├── imageUtils.ts           # 前端图片旋转、正方形裁剪与 WebP 压缩工具
│   │   ├── sampleData.ts           # 首次体验示例黑胶数据
│   │   └── theme.ts                # 节日/生肖/节气主题解析、字体字号与 Web Audio 合成控制
│   └── components/                 # 藏品架、半盘颜色预览、拍照入库、详情编辑、艺人/系列、统计、推荐、特效与设置组件
└── BLUEHOST_DEPLOY.md              # Bluehost 共享空间详细部署说明
```

---

## 本地运行（Node.js）

### 环境要求
- Node.js 18+（建议 Node.js 20+ 或 22+；或使用 Bun）
- 默认接口可配置一个 [Google AI Studio](https://aistudio.google.com/apikey) 的 `GEMINI_API_KEY`（**可选**：如果不配环境变量，也可启动后直接在应用底部「设置 → API 接口」填入 Gemini 或豆包 / DeepSeek / OpenAI / Claude 等密钥）

### 启动步骤

1. 安装依赖：
   ```bash
   npm install
   ```

2. 配置环境变量（参考 `.env.example`，如全部由前端设置页填 Key 可跳过）：
   ```bash
   cp .env.example .env
   ```
   编辑 `.env` 文件，填入默认 `GEMINI_API_KEY`：
   ```env
   GEMINI_API_KEY="你的_GEMINI_API_KEY"
   ```

3. 启动开发服务器（运行 `tsx server.ts`，默认监听 `3000` 端口）：
   ```bash
   npm run dev
   ```

4. 类型检查与构建生产版本：
   ```bash
   npm run lint
   npm run build
   ```
   构建产物输出在 `dist/` 目录（已自动包含 PWA 资源、`.htaccess` 与 `api/` 目录）。若需以 Node 服务直接运行生产环境，可执行 `npm start`（需 Node.js 22.6+ 原生运行 `.ts`）或 `npx tsx server.ts`。

---

## 共享空间（Apache / Bluehost）部署

如果你希望直接部署到无需 Node.js 的 PHP 虚拟主机：

1. 本地执行 `npm run build` 生成完整的 `dist/` 文件夹。
2. 将 `dist/` 内**所有文件**（务必在文件管理器开启「显示隐藏文件」，确保 `.htaccess`、`manifest.webmanifest`、`sw.js` 与 `api/` 目录一同上传）部署到站点根目录或独立子域名目录。
3. API 密钥配置（二选一）：
   - **站长统一提供默认额度**：将 `api/config.example.php` 复制重命名为 `api/config.php`，填入默认 `GEMINI_API_KEY`（`.htaccess` 已内置拦截规则保护 `config.php` 不被外部访问）。
   - **纯自填密钥分发**：无需修改 `config.php`，访问者可直接在网页底部「设置 → API 接口」填写各自的 Gemini、国内主流大模型或国外主流大模型 Key 使用。
4. 打开 `https://你的域名/api/health`，若返回 `{"ok":true,"runtime":"php"}` 即表示代理生效；建议开启免费 SSL（HTTPS），以便正常调用手机摄像头拍照识碟及安装 PWA。

完整步骤请查看 [BLUEHOST_DEPLOY.md](./BLUEHOST_DEPLOY.md)。

---

## 隐私与数据说明

- 所有唱片收藏、实拍/官方封面、盘面颜色、评分、聆听记录、自定义壁纸与背景音乐（IndexedDB）以及个人 API 配置与主题偏好（`localStorage`）均仅保存在用户自己的浏览器本地，服务端代理仅负责转发识图与文本请求，不存储任何个人数据。
- 建议定期通过 **「设置 → 本地备份与迁移」** 导出完整 JSON 备份文件妥善保存（自定义主题配置亦可在风格设置区单独导出），以防清理浏览器缓存导致本地数据丢失。
