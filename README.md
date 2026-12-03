# 朕的钱

[产品介绍](https://zhen-rich.rushroom.stream/) · [打开网页版](https://zhen-rich.rushroom.stream/index) · [下载 Android APK](https://zhen-rich.rushroom.stream/downloads/raise-up-android.apk) · [下载网页部署包](https://zhen-rich.rushroom.stream/downloads/raise-up-web.zip)

用网页或 Android 应用记录资产变化。两端共享 ReactLynx 界面、统计逻辑和 `ledger.json` 文件格式。没有已保存的账本时，应用显示独立建账引导。可以用 AI 建账、导入已有账本、手动建账或载入示例。已有账本时可从「设置 → 建账引导」重看。

## 运行网页版

使用 Node.js 22.12 或更新的 22.x 版本，在终端执行以下命令。

```sh
git clone https://github.com/benb365/zhen-rich.git
cd zhen-rich
npm ci
npm run dev
```

打开终端输出的本机地址即可使用。要部署到 HTTPS 静态网站，在项目根目录执行 `npm run build`，然后上传 `dist/web/` 中的全部内容。本地可用 `npm run preview` 预览这份构建。

## 用自己的 AI 建第一本账

1. 点「用自己的 AI 建账」，点击第一句提示词并发给常用的 AI。提示词带有参考文件的位置。在网页上，如果 AI 无法访问该地址，可点「下载账本格式参考」，将文件提供给 AI。[仓库中的参考文件](docs/ledger-reference.jsonc)
2. 逐项告诉 AI 盘点日期、机构、资产类型、金额和币种。确认录入完毕后，从自己的 AI 对话中复制完整的账本 JSON。
3. 回到应用点「去粘贴 JSON」，粘贴后核对截至当天的账户余额、已归属股数和贷款剩余本金，再点「确认使用」。已经有 `ledger.json` 文件时，可以在导入页切换到「选择文件」。

## 保存和迁移网页版账本

在手机或窄窗口上，点「总览」标题栏右侧的齿轮打开设置。宽窗口可直接点左侧栏底部的「设置」。换设备或浏览器时，在「账本管理」里选择「导出当前副本」，再到另一端选择「导入账本 → 选择文件」。

支持目录访问的桌面浏览器还可以在「账本管理」里选择「选择存储目录」。目录已有 `ledger.json` 时会打开该文件，空目录会保存当前账本。未选目录时，修改会保存在当前浏览器的本站数据中。

## 使用 Android 版

先按上文克隆仓库并执行 `npm ci`。配置 JDK 11 和 Android SDK Platform 33 后，在项目根目录执行以下命令。`npm run build` 会生成 Android 打包所需的 Lynx 模板。

```sh
npm run build
cd android
./gradlew assembleDebug
```

将项目内的 `android/app/build/outputs/apk/debug/app-debug.apk` 传到 Android 6.0 或更新版本的设备，点击安装。此 APK 使用开发签名，系统可能会要求允许当前文件管理器安装应用。

首次点击「复制提示词」时，Android 10 及以上会把参考文件保存到 `Download/朕的钱/ledger-reference.jsonc`，无需申请存储权限。Android 6–9 会打开系统文件选择器，由你指定保存位置。再次复制时会复用可用的参考文件。提示词带实际保存位置；如果你的 AI 无法读取手机路径，可在 AI 中通过文件选择器打开这份参考文件。

修改自动保存到应用私有目录。需要导出时，点「总览」标题栏右侧的齿轮打开设置，在「账本管理」里点「导出当前副本」，再用系统文件选择器指定保存位置。导入时可以先查看账户和记录条数，再确认替换。

## 开发检查

在项目根目录运行测试和类型检查。

```sh
npm test
npm run typecheck
```

业务口径见[产品计划](docs/product-plan.md)，文件字段、周期流水和兼容规则见[本地存储格式](docs/local-storage-format.md)。
