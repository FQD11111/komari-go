# KomariGo iOS

KomariGo 的 iOS 原生壳工程（Swift + `WKWebView`），无任何第三方依赖，无 Storyboard，最低支持 iOS 15.0。

## 环境要求

- macOS + Xcode 15 及以上（仅本地编译需要）
- [XcodeGen](https://github.com/yonaskolb/XcodeGen)（用于根据 `project.yml` 生成 `.xcodeproj`）

```bash
brew install xcodegen
```

---

## 三种出包方式

### 方式一：Xcode 打开直接跑真机

1. 在仓库根目录生成 Xcode 工程：
   ```bash
   xcodegen generate
   ```
2. 用 Xcode 打开生成的工程：
   ```bash
   open KomariGo.xcodeproj
   ```
3. 在 Xcode 左侧选择 `KomariGo` target -> `Signing & Capabilities`：
   - 勾选 `Automatically manage signing`
   - 在 `Team` 中选择你的 Apple ID（个人免费账号即可用于真机调试）
   - 若个人账号遇到 Bundle Identifier 冲突，可将 `com.lcdcxp.komarigo` 临时改为你自己的唯一标识
4. 用数据线连接 iPhone（开启开发者模式并在手机上信任设备），顶部运行目标选择你的真机，按 `Cmd + R` 编译运行。

---

### 方式二：命令行 `xcodebuild` 构建

1. 生成 Xcode 工程：
   ```bash
   xcodegen generate
   ```
2. 构建未签名的 Release `.app` 并打包为 `.ipa`：
   ```bash
   xcodebuild \
     -project KomariGo.xcodeproj \
     -scheme KomariGo \
     -sdk iphoneos \
     -configuration Release \
     -derivedDataPath build \
     CODE_SIGNING_ALLOWED=NO \
     CODE_SIGNING_REQUIRED=NO

   rm -rf Payload KomariGo-unsigned.ipa
   mkdir -p Payload
   cp -R build/Build/Products/Release-iphoneos/KomariGo.app Payload/
   zip -r KomariGo-unsigned.ipa Payload
   ```
3. 如果本机已登录开发者证书并希望直接用命令行签名：
   ```bash
   xcodebuild \
     -project KomariGo.xcodeproj \
     -scheme KomariGo \
     -sdk iphoneos \
     -configuration Release \
     -derivedDataPath build \
     -allowProvisioningUpdates \
     DEVELOPMENT_TEAM=<你的TeamID>
   ```

---

### 方式三：GitHub Actions 出未签名 IPA 再自签

仓库内置了 `.github/workflows/ios-unsigned-ipa.yml`，无需本地 Mac 即可在云端 `macos-14` runner 自动构建未签名 IPA：

1. 将代码推送到 GitHub 仓库的 `main` / `master` 分支，或在 GitHub 仓库页面进入 **Actions -> Build Unsigned iOS IPA -> Run workflow** 手动触发。
2. 等待工作流执行完毕，在任务详情页底部的 **Artifacts** 中下载 `KomariGo-unsigned.ipa`。
3. 使用以下任意工具将未签名 IPA 自签并安装到 iPhone：
   - **TrollStore（巨魔）**：系统支持时可直接永久安装未签名 IPA，无需重签。
   - **AltStore / SideStore**：导入 IPA 并使用个人 Apple ID 签名安装（每 7 天续签一次）。
   - **Sideloadly / 爱思助手 / 轻松签（ESign）**：导入 `KomariGo-unsigned.ipa`，填入 Apple ID 或自备证书签名后安装。

---

## 目录结构

```text
.
├── .github/workflows/ios-unsigned-ipa.yml   # GitHub Actions 未签名 IPA 构建工作流
├── project.yml                              # XcodeGen 工程配置文件
├── README.md
└── KomariGo/
    ├── App.swift                            # @main 入口与 UIWindow 配置
    ├── WebViewController.swift              # WKWebView 壳（全屏、禁用缩放与回弹）
    ├── Bridge.swift                         # NativeBridge JS 桥接与 URLSession 网络实现
    ├── Info.plist                           # ATS 明文允许、竖屏方向与状态栏配置
    ├── Assets.xcassets/                     # AppIcon 图标资源
    └── Resources/web/                       # 前端静态页面（以 folder reference 打包）
```
