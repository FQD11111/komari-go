# KomariGo iOS 安装说明

> [!IMPORTANT]
> **为什么未签名 IPA 不能在手机上直接点开安装？**
> iOS 系统内核（AMFI / `installd`）强制校验所有安装包的苹果数字签名（`_CodeSignature`）与设备授权描述文件（`embedded.mobileprovision`），未签名 IPA 缺少这两项校验凭证，会被系统直接拦截并提示「无法验证其完整性」。

> [!WARNING]
> **给朋友分发必读：每人必须用自己的 Apple ID 单独签名！**
> 个人免费 Apple ID 签出来的安装包只绑定**签名者自己账号的证书**和**当时连接的那台 iPhone 的设备 UDID**。**A 用自己 Apple ID 签好的 IPA 发给 B 的手机，B 依然装不上**；每位朋友都必须下载原始的 `KomariGo-*-unsigned.ipa`，在自己设备上用自己的 Apple ID 重签安装。

---

## 安装前准备

1. **确认系统版本**：设备需为 **iOS 15.0 及以上**（`arm64` 架构的 iPhone；iPad 兼容模式可运行）。
2. **注意解压层级**：若从 GitHub Actions 的 **Artifacts** 下载，浏览器拿到的是 `KomariGo-unsigned.ipa.zip`（GitHub 会自动套一层 `.zip`），请**先解压一次**取出里面的 `.ipa` 文件，切勿直接把 `.zip` 改后缀成 `.ipa`。
3. **关闭 / 开启必要开关（iOS 16+）**：自签安装完成后，需在手机 **设置 → 隐私与安全性 → 开发者模式** 中开启开发者模式并重启，同时在 **设置 → 通用 → VPN 与设备管理** 中信任自己的 Apple ID 证书。

---

## 四条可行安装路径对比

| 路径 | 适用设备 / 电脑 | 签名方式与账号 | 有效期与数量限制 | 优缺点与适用人群 |
| :--- | :--- | :--- | :--- | :--- |
| **① Sideloadly** | Windows / macOS 电脑 + 数据线 | 个人免费 Apple ID（工具自动重签） | **7 天**到期需重装；同一免费账号最多 **3 个**自签 App | **最推荐新手**：无需在手机常驻商店 App，3 个名额全留给业务 App，操作简单 |
| **② AltStore / SideStore** | 电脑（AltServer 初次配对）+ iPhone | 个人免费 Apple ID（7 天签） | **7 天**周期，支持**同 Wi-Fi / 手机端自动续签**；最多 **3 个** App（商店本身占 1 个） | 适合长期使用、不想每周插线重装的用户（SideStore 配合本地 VPN 无需开电脑即可续签） |
| **③ TrollStore（巨魔）** | **仅限特定 iOS 版本**（如 iOS 14.0–16.6.1、16.7 RC、17.0） | 利用 CoreTrust 漏洞**免签安装** | **永久有效，无 7 天过期、无 3 个 App 上限** | **体验最佳但门槛高**：仅支持对应漏洞版本，iOS 17.0 以上常规新版不可用 |
| **④ Safari Web 版兜底** | 任意 iPhone（无需电脑、无需签） | 无需 IPA 与签名，直接使用 Web 版 | **永久有效，无任何名额限制** | 在 Safari 打开你的 Komari 面板网页 → 分享 → **「添加到主屏幕」**，零折腾兜底方案 |

---

## 各路径操作步骤

### 路径 ①：Sideloadly（Windows / macOS，最简单）

| 步骤 | 操作说明 |
| :--- | :--- |
| **1. 下载工具** | 前往 Sideloadly 官网下载对应 Windows / macOS 客户端；Windows 用户需同时安装苹果官网版 iTunes 与 iCloud（非 Microsoft Store 版）。 |
| **2. 连接手机** | 用数据线将 iPhone 连上电脑，并在手机弹窗点击**「信任此电脑」**。 |
| **3. 导入并签名** | 打开 Sideloadly，将 `KomariGo-*-unsigned.ipa` 拖入 IPA 图标框，在 `Apple ID` 栏填写**你自己的 Apple ID**，点击 **Start**。 |
| **4. 输入密码与验证** | 按提示输入 Apple ID 密码及手机收到的双重认证 6 位验证码（若需专用密码见下表）。 |
| **5. 手机端信任** | 安装完成后打开 **设置 → 通用 → VPN 与设备管理**，信任对应邮箱的开发者证书；iOS 16+ 需按提示开启**开发者模式**。 |

> 提示：免费个人账号 7 天后过期打不开时，无需卸载（保留本地数据），直接用 Sideloadly 同一个 Apple ID 再灌装一次即可续期。

---

### 路径 ②：AltStore / SideStore（自动续签）

| 步骤 | 操作说明 |
| :--- | :--- |
| **1. 安装服务端** | 电脑安装 **AltServer**（Windows 需官网版 iTunes/iCloud；macOS 需按提示启用邮件插件或内置签名服务）。 |
| **2. 装入商店 App** | 用数据线连接 iPhone，通过 AltServer 将 **AltStore**（或安装 **SideStore**）写入手机并信任证书。 |
| **3. 导入 KomariGo** | 将 `KomariGo-*-unsigned.ipa` 发送到手机「文件」App，在 AltStore / SideStore 的 `My Apps` 中点击左上角 `+` 选择该 IPA 完成自签安装。 |
| **4. 自动续签** | 保持 AltStore 后台（同局域网开启 AltServer）或使用 SideStore（配置 StosVPN/WireGuard 本地回环）即可在 7 天到期前自动刷新签名。 |

---

### 路径 ③：TrollStore（巨魔商店，特定版本永久免签）

| 步骤 | 操作说明 |
| :--- | :--- |
| **1. 确认系统支持** | 仅支持 **iOS 14.0 – 16.6.1、16.7 RC (20H18)、17.0** 等具备 CoreTrust 漏洞的系统版本（可在 [ios.cfw.guide](https://ios.cfw.guide/installing-trollstore/) 核对机型与系统）。 |
| **2. 直接安装** | 将未签名的 `KomariGo-*-unsigned.ipa` 下载到手机「文件」App → 点击「分享」→ 选择用 **TrollStore** 打开 → 点击 `Install`。 |
| **3. 完成** | 无需 Apple ID，无需信任证书，永久有效且不占 3 个自签 App 名额。 |

---

### 路径 ④：免安装兜底（Safari「添加到主屏幕」）

| 步骤 | 操作说明 |
| :--- | :--- |
| **1. 打开页面** | 使用 iPhone 自带 **Safari** 浏览器访问你部署的 Komari 服务端 Web 地址。 |
| **2. 添加桌面图标** | 点击底部工具栏中央的**分享按钮**（方框向上箭头），下滑选择**「添加到主屏幕」**，确认名称后点击「添加」。 |
| **3. 使用效果** | 桌面会出现独立图标，从主屏幕打开即全屏 Web App 体验，**完全绕过 Apple ID 签名、7 天续签与设备数限制**。 |

---

## 常见报错对照表

| 报错原文（中文 / 英文） | 真实原因 | 解决步骤 |
| :--- | :--- | :--- |
| **「无法安装此 App，因为无法验证其完整性」**<br>`Unable to Install ... Its integrity could not be verified` | 1. 拿了别人签好的包，你的设备 UDID 不在描述文件里；<br>2. 安装包本身未签名或签完后被修改损坏；<br>3. 证书已被苹果吊销（常见于共享企业签）。 | 1. 确认使用的是**未签名原始 IPA**，且由**你自己的 Apple ID** 重新签名安装；<br>2. 若使用 Sideloadly，勾选自动生成新 Bundle ID 或关闭冲突插件后重签；<br>3. 不要使用他人转发的已签名 IPA。 |
| **`This app cannot be installed because its integrity could not be verified`**<br>（在手机上直接点开 IPA / AirDrop / Safari 直接装） | 直接把未签名 IPA 传到手机打开，包内没有 `_CodeSignature` 和 `embedded.mobileprovision`，iOS 原生安装器直接拒收。 | **不要在手机上直接点开未签名 IPA**（除非你的手机已安装 TrollStore）。普通设备请改用电脑 **Sideloadly** 或 **AltStore / SideStore** 签名后再装。 |
| **`The app was not signed` / `codesign failed`** | 1. 导入工具的 IPA 依然缺少有效签名流程，或工具本身登录态失效；<br>2. 从 GitHub Actions 下载的 `.ipa.zip` 未先解压，包内不是 `Payload/KomariGo.app` 结构；<br>3. Windows 解压重打包破坏了可执行文件权限。 | 1. 检查文件头确认是真正的 `.ipa`（若为 `.ipa.zip` 请先解压一层）；<br>2. 重新登录 Apple ID 或更新 Sideloadly / AltServer 到最新版本；<br>3. macOS 本地打包请勿使用无权限保留的压缩方式二次打包。 |
| **`Provisioning profile doesn't include the application-identifier entitlement`** | 签名用的描述文件（`embedded.mobileprovision`）中的 `application-identifier`（TeamID + Bundle ID）与当前重签后的 `CFBundleIdentifier` 不一致，或原包残留了不匹配的签名/描述文件。 | 1. 在 Sideloadly 中展开高级选项，勾选或填写与你账号匹配的新 Bundle ID（例如改为 `com.yourname.komarigo`）；<br>2. 若使用 Xcode 编译，在 `Signing & Capabilities` 修改唯一的 `Bundle Identifier` 并勾选 `Automatically manage signing`。 |
| **`Your device is not supported` / `requires iOS 15.0 or later`** | 工程配置 `deploymentTarget`（`MinimumOSVersion`）为 **iOS 15.0**，且要求 `arm64` 架构，目标设备系统版本低于 iOS 15.0。 | 将 iPhone 升级至 **iOS 15.0 或更高版本**；若老旧设备无法升级，只能使用 **路径 ④（Safari 添加到主屏幕）**。 |
| **`Maximum number of apps for free development profiles has been reached`** | 免费个人 Apple ID 同一时间在一台设备上**最多只能激活 3 个自签 App**（注意 AltStore/SideStore 本体也占 1 个名额）。 | 1. 在手机上长按卸载之前用同一 Apple ID 自签的其他旧 App（腾出 3 个名额之一）；<br>2. 或换用另一个 Apple ID 签名；<br>3. 也可以先用 Sideloadly（商店本身不占名额）腾出空位。 |
| **「Apple ID 需要专用密码」 / `app-specific password` / 登录认证失败** | 开启了双重认证的 Apple ID 在部分第三方旧版工具或特定校验接口下要求使用 App 专用密码，或电脑未安装苹果官方服务组件。 | 1. 优先更新 Sideloadly / AltServer 至最新版（新版通常直接支持标准 6 位双重认证码）；<br>2. 若仍提示专用密码，登录 [account.apple.com](https://account.apple.com) → **登录和安全 → App 专用密码** 生成一段专用密码填入；<br>3. Windows 确认已安装**官网独立版** iTunes 与 iCloud。 |
| **「未受信任的开发者」 / `Untrusted Developer` / 打不开需开启开发者模式** | 个人证书首次安装默认不被信任，或 iOS 16+ 未开启系统开发者模式。 | 1. 打开 **设置 → 通用 → VPN 与设备管理**，点击你的 Apple ID 邮箱并选择**信任**；<br>2. iOS 16 及以上版本前往 **设置 → 隐私与安全性 → 开发者模式**，打开开关并按提示重启手机。 |
