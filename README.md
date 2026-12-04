# BanGDreamPKU 网站

纯静态网站，由 GitHub Pages 从 `main` 分支发布。

## 加群二维码

原图保存在私有仓库 `BanGDreamPKU/display-images` 的 `public/qr.png`。
本站只发布 `join/qr.enc`。访客输入树洞编号后，浏览器在本地解密图片；
编号不会发送到服务器，也不会写入浏览器存储。显示和保存图片使用临时 Blob URL，
隐藏二维码或离开页面时释放该 URL。

格式由 `join/qr-crypto.mjs` 定义：8 字节版本标记 `BDPKUQR1`、16 字节随机盐、
12 字节随机 IV，随后为 AES-256-GCM 密文和 16 字节认证标签。以去掉首尾空白的
UTF-8 口令通过 PBKDF2-SHA256（210,000 次）派生密钥，完整头部参与认证。
树洞编号仅用作入群门槛；公开密文可离线尝试编号，不提供服务器限速能力。

## 更新图片或口令

网站仓库需配置两个 Actions secrets：

- `DISPLAY_IMAGES_TOKEN`：fine-grained personal access token，资源所有者选择
  `BanGDreamPKU`，只授权 `display-images` 仓库，Contents 权限设为 **Read-only**。
  该私有仓库禁用了 deploy keys，因此使用这个专用只读 token。
- `JOIN_PASSPHRASE`：当前树洞编号。不要把编号写进源码或 workflow 输入参数。

更新私有仓库中的 `public/qr.png` 和 `manifest.sha256` 后，私有仓库的
`publish-display-images` 工作流会自动校验图片并通过 `workflow_dispatch`
触发本站的 **Update join QR**（需在 `display-images` 仓库配置仅授予本站
**Actions: Read and write** 的 `SITE_DISPATCH_TOKEN`）。

修改 `JOIN_PASSPHRASE` 或需手动重跑时，也可在本站仓库 Actions 中直接运行
**Update join QR**（选择 `main`）。工作流读取并校验私有原图，加密并验证
解密结果，只提交 `join/qr.enc`，然后显式请求 Pages 重新构建。仍兼容
`repository_dispatch` 事件 `join-qr-updated`。

此工作流适用于当前从 `main` 根目录发布的 Pages 配置。若以后改用自定义 Pages
部署工作流，需要同步调整最后的发布步骤。原有图片服务器无需参与本站的验证和取图。

本地更新（Node.js 22+；原图放在仓库外）：

```bash
# 使用当前 gh 登录获取原图，暂存在系统临时目录。
qr_source=$(mktemp /tmp/bangdream-qr.XXXXXX.png)
gh api repos/BanGDreamPKU/display-images/contents/public/qr.png --jq .content | base64 --decode > "$qr_source"
read -rsp '树洞编号: ' JOIN_PASSPHRASE
export JOIN_PASSPHRASE
node scripts/encrypt-join-qr.mjs "$qr_source" join/qr.enc
unset JOIN_PASSPHRASE
rm -- "$qr_source"
node --test tests/qr-crypto.test.mjs
```

`join/qr.enc` 与页面代码一同提交。不要将原图或 GitHub 访问凭据提交到本站仓库。
本地预览可运行 `python3 -m http.server 8000`，访问 `http://localhost:8000/join/`。
生产环境需要 HTTPS，以使用浏览器内置 Web Crypto API。
