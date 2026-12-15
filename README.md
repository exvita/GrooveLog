# --------------------GrooveLog V1.6----------------------
# -------------黑胶唱片收藏档案与聆听记录本--------------

GrooveLog 是一款面向黑胶唱片收藏者的 **本地优先（Local-First）PWA Web 应用**。无需账号注册或云端数据库，所有藏品、压缩封面、聆听日志、艺人档案与曲目歌单均直接保存在浏览器的 **IndexedDB** 中；支持手机端拍照识碟、多视图藏品架浏览、艺人全碟 / 合辑系列收集进度表、多尺寸晒碟海报导出与养护账本。
> [!IMPORTANT]
> 需在使用前按页面提示在底部「设置」中配置 API 接口（默认 Gemini 或自定义国内外大模型）。
# 演示网页（建议手机端使用） https://vinyl.exvita.com/

---

## 手机端截图
<p>
<img width="270" alt="IMG_6686" src="https://github.com/user-attachments/assets/8a781736-0f05-4ef7-b021-bd0d964849eb" />
<img width="270" alt="IMG_6687" src="https://github.com/user-attachments/assets/05d49a9a-db2b-46f8-b35c-76f961196ef0" />
<img width="270" alt="IMG_6688" src="https://github.com/user-attachments/assets/36b8e21d-d9f5-4e98-b44b-5f66e388b9ef" />
</p>

---

## V1.6 更新内容
- **藏品页默认视图与工具栏对齐**：默认改为四列视图与每页 100 张展示，每页数量与排序靠左对齐、「海报」按钮固定在最右侧。
- **艺人 / 合辑系列页排版统一**：标题移至顶部配 50% 等宽切换标签，单列至四列改用上方正方封面卡片、默认列表视图，并配齐 `20/50/100/全部` 分页与最右侧「海报」按钮。
- **艺人封面建档与操作按钮完善**：个人/乐队页新增「传封面识艺人」识图建档能力，新建与已归档筛选栏补充独立的「新建」和「搜索」按钮。
- **多尺寸海报生成与统计页居中控件**：海报导出新增 `2×2 / 3×3 / 4×4` 三种宫格尺寸，统计页顶部的尺寸选择与「生成海报」按钮整体居中对齐。
- **「此刻点碟」交互与文案优化**：改为默认空白并仅点击「换一张」才触发推荐（切页保留结果），50/50 定位选择按钮、完整 3–4 行氛围描述与右侧「详情」按钮一并就位。
- **统计榜单顺序调整与完整备份**：将「近期放碟动态（5条）」移至「最常转动唱片榜（5条）」上方，本地 JSON 备份同步保存与恢复个人 API Key 配置。

> **<small>往期更新记录</small>**
>
> **<small>V1.5 更新内容</small>**
> - <small>**高清黑胶海报导出（支持 iPhone 保存）**：内置纯本地 Canvas 宫格与单张纪念海报生成，配套全屏长按保存与临时 PNG 文件流接口。</small>
> - <small>**AI「此刻点碟」场景推荐**：结合本地时间、二十四节气、节假日与可选位置天气，从架上挑选最应景的一张黑胶。</small>
> - <small>**唱针工时与黑胶养护账本**：支持统计唱针额定寿命与待洗碟唱片，详情抽屉可打卡「洗碟」「换内袋」并纳入 JSON 备份。</small>
> - <small>**封套质感与转盘微动效**：「聆听 +1」支持滑开封套并展示 2.4 秒唱盘旋转动画，转动期间自动锁定列表排序防止跳动。</small>
> - <small>**艺人 / 系列编辑与模型设置优化**：艺人及合辑系列均支持编辑文本与裁剪封面，重构设置页多模型编辑弹窗防止页面滚动跑偏。</small>
> - <small>**「圣诞冬夜」与「农历丙午马年」节日升级**：完善昼夜双色板、顶栏微灯串/朱砂印章、飞马鎏金星尘与「聆听 +1」节日微粒特效及限定海报皮肤。</small>
>
> **<small>V1.4 更新内容</small>**
> - <small>**档案实收对齐与自定义总规模**：艺人及合辑系列以本地藏品自动补全清单，总卷数/总张数支持行内修改并持久化保存。</small>
> - <small>**Check List 统一排版与单行排序**：统一采用 `40×40` 封面小图与双行精简排版，支持按名称、加入时间及听歌次数升降序切换。</small>
> - <small>**随机挑碟与主题特效优化**：统计页新增随机挑碟卡片，主题切换「极简唱片馆」一键关闭特效，节日主题升级为 6 瓣雪花与飞马粒子。</small>
> - <small>**移动端防放大与接口升级**：修复手机端输入框自动聚焦放大，统一默认 Gemini 模型通道并强化 PHP 代理兜底解析。</small>
>
> **<small>V1.3 更新内容</small>**
> - <small>**盘面颜色预览与色彩分布**：支持经典黑胶及多种透明/纯色彩胶切换，统计页新增按盘面颜色下钻查看对应专辑。</small>
> - <small>**Top 1–3 三级数据库检索**：优先匹配 Apple Music / iTunes，支持在预览与详情页手动切换 MusicBrainz 或公开黑胶目录重试。</small>
> - <small>**三路搜索整合与流派合并**：详情页整合 Apple Music、豆包与 Google 检索，统计页支持流派快捷更名与批量合并。</small>
> - <small>**多模型 API 通道管理**：设置页支持在站点默认 Gemini 与国内外主流大模型（豆包、DeepSeek、OpenAI、Claude 等）间自由切换。</small>
> - <small>**节日主题与自定义导入**：支持昼夜跟随系统、字体字号调节、自定义背景壁纸与主题 JSON 导入导出。</small>
>
> **<small>V1.2 更新内容</small>**
> - <small>**唱片评分系统**：支持 1–5 星个人打分与按「评分最高」排序浏览。</small>
> - <small>**直接拍照与照片旋转**：拍照或选图后支持左右 90° 旋转摆正封面再识图。</small>
> - <small>**底部 5 Tab 与全新设置页**：将 API 配置、本地备份与 PWA 安装入口统一收纳至底部「设置」页。</small>
> - <small>**五种视图与齐整排布**：规范单列、双列、三列、四列与列表布局，多列卡片固定行高消除参差空行。</small>
> - <small>**聆听计数竞态修复**：修复首次打开详情页后台补全资料时覆盖「聆听 +1」计数的问题。</small>
>
> **<small>V1.1 更新内容</small>**
> - <small>**主力模型配额优化**：主力识图与档案生成升级至高日配额模型并支持限流自动兜底切换，提升免费 Key 稳定性。</small>

---

## 核心功能
### 1. 拍照识碟、半盘颜色预览与三级数据库匹配
- 点击顶部 **「拍照加碟」** 直接调起手机相机拍照，或通过「相册 / 手动」选图；支持左右 90° 旋转摆正后再识别封面。
- 自动识别专辑、艺人、年份、流派、厂牌与代表曲目，内置经典黑胶及多款透明/纯色盘面半盘预览，入库与详情页随时切换色彩。
- 默认优先联网匹配 **Top 1 · Apple Music / iTunes** 高清官方封面与曲目，未命中时可手动切换 **Top 2（MusicBrainz）** 与 **Top 3（公开黑胶目录）**，也可裁剪压缩为 `800×800 WebP` 本地保存。
- 唱片详情页整合 **Apple Music、豆包 App 搜索、Google 搜索** 三路检索，并支持一键生成 AI 专辑背景与乐评摘要。

### 2. 多视图黑胶藏品架、评分与分页浏览
- 支持 **单列 / 双列 / 三列 / 四列 / 列表** 五种布局（藏品页默认四列），固定行高排布整齐，支持 **20 / 50 / 100 张每页或全部显示**（默认 100 张/页）。
- 支持 **1–5 星评分**、关键词搜索、流派筛选与多维度排序，一键「聆听 +1」附带滑开封套与 2.4 秒唱盘旋转动画。
- 藏品架、艺人/系列页最右侧与统计页顶部均支持导出 **2×2 / 3×3 / 4×4 晒碟宫格海报**，详情页支持导出 **单张黑胶纪念海报**（含 iPhone 长按保存模式）。

### 3. 个人 / 乐队档案 & 合辑系列收集 Check List
- 顶部统一标题配合 50% 宽度子标签切换；均支持 **传封面识别（识艺人 / 识系列）**、输入名称新建、列表与 1–4 列正方封面视图切换、分页与排序筛选。
- 展示音乐人生卒/成立时间、生平里程碑或合辑系列全卷对照表，自动对齐本地实收唱片并支持编辑资料、裁剪封面与自定义总规模。

### 4. 听歌统计、AI「此刻点碟」、养护账本与主题系统
- **「此刻点碟」**：默认空白手动点击「换一张」推荐（切换页面保持结果），结合本地时间、节气、节日及 50/50 可选定位天气生成 3–4 行完整氛围描述，右侧直达唱片详情。
- **统计与养护**：展示近期放碟动态（5 条）、最常转动唱片榜（5 条）、流派分布（支持快捷更名与合并）、盘面颜色分布，以及唱针工时追踪与高频唱片待洗碟提醒。
- **界面风格与节日主题**：提供 **极简唱片馆**、**圣诞冬夜**、**农历丙午马年** 与 **自定义导入风格**，支持昼夜跟随系统、字体字号调整、壁纸毛玻璃与主题 JSON 导入导出。

### 5. 多模型 API 通道与完整本地备份
- 底部 **「设置」** 页集中管理 **Gemini 默认接口 / 国内外大模型接口**、**本地备份与迁移**（JSON 备份已同步包含个人 API Key 与模型配置，支持合并或覆盖恢复）以及 **添加到桌面 App（PWA）**。

---

## 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide Icons
- **动效与氛围**：Motion + HTML5 Canvas 轻量微粒系统（6 瓣雪花 / 飞马鎏金星尘 / 节日放碟微粒，极简主题纯无特效）
- **本地存储与离线**：Browser IndexedDB（黑胶档案、聆听日志、艺人/系列缓存、自定义壁纸）+ `localStorage`（视图/分页偏好、多模型 API 配置、主题字体与唱针参数）+ `vite-plugin-pwa`
- **AI 与外部检索**：`@google/genai` SDK（`gemini-3.5-flash-lite` 主力模型 + `gemini-3.1-flash-lite` 备选兜底）、OpenAI 兼容及 Anthropic 协议透传；联动 Apple Music / iTunes、MusicBrainz / Cover Art Archive 与公开目录检索
- **后端代理（二选一）**：Node.js / Express（`server.ts`）或 Apache + PHP 7.4–8.3（`public/api/index.php`）

---

## 目录结构

```text
├── .env.example                    # 环境变量示例（GEMINI_API_KEY）
├── index.html                      # 应用入口 HTML、防自动放大 Viewport 与 PWA 元数据
├── package.json                    # 项目依赖与 dev / build / lint / start 脚本
├── server.ts                       # Express 开发/生产服务器与多模型 API 后端代理
├── tsconfig.json                   # TypeScript 编译配置
├── vite.config.ts                  # Vite 8 与 PWA（Service Worker / Manifest）配置
├── BLUEHOST_DEPLOY.md              # Bluehost 共享空间详细部署说明
├── public/
│   ├── .htaccess                   # Apache 重写、SPA 路由回退与敏感文件保护规则
│   ├── icon.svg                    # 应用矢量主图标
│   ├── apple-touch-icon.png        # iOS 主屏幕图标
│   ├── pwa-192x192.png             # PWA 192×192 图标
│   ├── pwa-512x512.png             # PWA 512×512 图标
│   ├── pwa-maskable-512x512.png    # PWA 自适应遮罩图标
│   └── api/
│       ├── index.php               # PHP 后端代理（Bluehost / Apache 共享主机用）
│       └── config.example.php      # PHP 端默认 API Key 配置示例
└── src/
    ├── main.tsx                    # React 应用挂载入口
    ├── App.tsx                     # 主应用状态调度、主题同步与页面路由
    ├── index.css                   # 全局样式、暗黑/节日变量映射与封套纹理规则
    ├── assets/images/              # 本地静态示例图与默认封套资源
    ├── types/
    │   └── vinyl.ts                # 唱片、盘面颜色、艺人/系列、养护与备份数据结构
    ├── hooks/
    │   └── usePWAInstall.ts        # PWA 安装提示与主屏幕状态 Hook
    ├── lib/
    │   ├── ambientContext.ts       # 本地时段/节气/节假日与可选定位上下文构建
    │   ├── apiClient.ts            # 前端多模型 API 请求封装（默认 Gemini / 国内 / 国外）
    │   ├── careLedger.ts           # 唱针工时配置、损耗计算与黑胶养护日期工具
    │   ├── db.ts                   # IndexedDB 本地数据库封装与完整 JSON 备份导入导出
    │   ├── discColors.ts           # 黑胶盘面色彩与透明材质视觉配置
    │   ├── imageUtils.ts           # 前端图片旋转、正方形裁剪与 WebP 压缩工具
    │   ├── posterGenerator.ts      # 纯本地 Canvas 2×2/3×3/4×4 宫格与单张 PNG 海报合成
    │   ├── sampleData.ts           # 首次体验示例黑胶数据
    │   ├── theme.ts                # 极简/圣诞/生肖主题解析、字体字号与自定义配色管理
    │   └── themeContext.tsx        # 运行时主题预设与昼夜状态 Context
    └── components/
        ├── AmbientEffects.tsx      # Canvas 节日飘雪 / 飞马鎏金微粒系统
        ├── ApiSettingsModal.tsx    # 多模型 API 通道配置与连通性测试弹窗
        ├── ArtistProfileView.tsx   # 个人/乐队档案、传封面识艺人、Check List 与分页列表
        ├── BackupModal.tsx         # 本地 JSON 备份导出与合并/覆盖恢复弹窗
        ├── CaptureDrawer.tsx       # 拍照/选图旋转校对、AI 识碟与三级数据库匹配抽屉
        ├── CoverImage.tsx          # 统一封面加载、占位图与错误回退组件
        ├── PosterExportModal.tsx   # 2×2/3×3/4×4 与单张黑胶海报皮肤预览与导出弹窗
        ├── PWAInstallButton.tsx    # 添加到桌面 App 安装按钮组件
        ├── RecommendationsView.tsx # 猜你喜欢与想收愿望单页面
        ├── SeriesCatalogView.tsx   # 合辑系列识别、全卷收集表与多视图分页列表
        ├── SettingsView.tsx        # 底部设置页（API 通道、界面主题、备份与 PWA 入口）
        ├── SpinBurst.tsx           # 「聆听 +1」转盘飞溅微粒动效（含节日专属雪花/金星）
        ├── StarRating.tsx          # 1–5 星交互评分组件
        ├── StatsView.tsx           # 聆听统计、AI「此刻点碟」、流派/盘面分布与养护账本
        ├── TopBarAndNav.tsx        # 顶部节日装饰栏与底部 5 Tab 导航
        ├── VinylDetailDrawer.tsx   # 唱片详情、盘面换色、编辑歌单、养护打卡与单张海报导出
        ├── VinylDiscPreview.tsx    # 半盘/全盘 SVG 质感唱盘渲染组件
        └── VinylShelfView.tsx      # 藏品架（单/双/三/四列/列表、100张分页、排序与海报入口）
```

---

## 本地运行（Node.js）

1. 安装依赖：`npm install`
2. 配置环境变量（可选，亦可启动后在「设置 → API 接口」填写）：`cp .env.example .env` 并填入 `GEMINI_API_KEY`
3. 启动开发服务器（默认监听 `3000` 端口）：`npm run dev`
4. 类型检查与生产构建：`npm run lint && npm run build`（产物位于 `dist/`，生产直跑可执行 `npm start`）

---

## 共享空间（Apache / Bluehost）部署

1. 本地执行 `npm run build` 生成完整的 `dist/` 文件夹。
2. 将 `dist/` 内**所有文件**（含 `.htaccess`、`manifest.webmanifest`、`sw.js` 与 `api/`）上传至站点目录。
3. 可将 `api/config.example.php` 复制重命名为 `api/config.php` 配置默认 `GEMINI_API_KEY`，或留空由访问者在前端设置页自行填入。
4. 访问 `https://你的域名/api/health` 返回 `{"ok":true,"runtime":"php"}` 即表示代理生效；建议开启 HTTPS 以启用拍照与 PWA 安装。

完整步骤请查看 [BLUEHOST_DEPLOY.md](./BLUEHOST_DEPLOY.md)。

---

## 隐私与数据说明

- 所有唱片收藏、封面、盘面颜色、评分、聆听与养护记录（IndexedDB）以及个人 API 配置与主题偏好（`localStorage`）均仅保存在本地浏览器；服务端代理仅作请求转发与海报下载文件流瞬时中转。
- 建议定期通过 **「设置 → 本地备份与迁移」** 导出完整 JSON 备份文件妥善保存。
