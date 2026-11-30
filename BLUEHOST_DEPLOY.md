# GrooveLog — Bluehost 共享空间（PHP）部署指南

本应用已完成对 **Bluehost 共享主机（Apache + PHP）** 的适配：打包后只需把静态文件连同 `/api/index.php` 和 `.htaccess` 上传到你的空间根目录或子域名目录即可运行，无需 Node.js 环境。

---

## 第一步：打包静态与 PHP 文件
在项目根目录运行打包命令：

```bash
npm run build
```

打包完成后，所有要上传的文件都在 `dist/` 文件夹中（包含前端网页、PWA 图标、`.htaccess` 以及 `api/` 文件夹）。

---

## 第二步：上传到 Bluehost 空间
1. 登录 Bluehost 控制面板 -> 打开 **File Manager（文件管理器）**。
2. 进入你的站点根目录（如果是主域名，通常是 `public_html/`；建议新建一个独立子域名如 `vinyl.你的域名.com` 指向它的目录，这样路径 `/` 最干净）。
3. **重要：在 File Manager 右上角 Settings（设置）里勾选「Show Hidden Files (dotfiles)」**，确保 `.htaccess` 能看到并正确覆盖上传。
4. 将本地 `dist/` 文件夹内的**所有内容**上传（或打成 zip 上传后在空间里解压）到该站点目录。

---

## 第三步：配置 Gemini API Key
1. 进入空间目录下的 `api/` 文件夹。
2. 将 `config.example.php` 复制一份并重命名为 **`config.php`**。
3. 编辑 `config.php`，把 `'在此处替换为你的_GEMINI_API_KEY'` 替换为你从 [Google AI Studio](https://aistudio.google.com/apikey) 获取的真实 API Key 并保存。
   - `.htaccess` 已内置访问拦截规则，外部浏览器无法直接访问 `config.php`。

---

## 第四步：验证是否生效
1. 用浏览器打开 `https://你的域名/api/health`。
   - 如果返回 `{"ok":true,"runtime":"php"}`，说明 Apache 重写规则和 PHP 代理已正常工作！
2. 用手机 Safari / Chrome 打开 `https://你的域名/`，即可拍照识碟、匹配同版官方封面或自动保存为 800×800 WebP，并通过「添加到主屏幕」作为独立 App 使用（记得开启 HTTPS，Bluehost 自带免费 Let's Encrypt SSL，开启后手机摄像头才能正常调用）。
