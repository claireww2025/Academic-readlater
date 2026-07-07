# Academic Reading Block — 初始配置与连接指南

本指南将一步步带您获取 **Zotero** 的凭据、配置 **Google Calendar** 授权，并完成扩展程序的首次初始化。

---

## 第一部分：如何获取 Zotero User ID 和 API Key

Zotero API 允许扩展程序安全地读取您的文献库并同步阅读状态标签。

### 步骤 1：登录 Zotero 网页端
1. 在浏览器中打开 [Zotero 官网](https://www.zotero.org/) 并登录您的账号。

### 步骤 2：进入 API 设置页面
1. 登录后，点击页面右上角的个人头像或用户名，选择 **Settings**（设置）。
2. 在设置菜单中，点击 **Feeds/API** 选项卡（或者直接访问链接：[zotero.org/settings/keys](https://www.zotero.org/settings/keys)）。

### 步骤 3：获取 User ID
1. 在页面顶部，您会看到一行字：
   > *"Your userID for use in API calls is **XXXXXXX**"*
2. **XXXXXXX**（通常是一串 6-8 位的纯数字）就是您的 **User ID**。请把它复制并保存下来。

### 步骤 4：创建 API Key (Private Key)
1. 在同一页面下方，点击 **Create new private key**（创建新的私钥）。
2. 填写配置项：
   * **Key Description**（密钥描述）：输入一个便于识别的名字，例如 `Academic Reading Block`。
   * **Personal Library**（个人文献库权限）：
     * **Allow write access**（允许写入访问）：**必须勾选**。这允许扩展程序在您阅读完文献后，将状态标签（如 `arb:read`）写回您的 Zotero。
   * **Group Libraries**（群组文献库权限）：本版本主要支持个人库，保持默认设置或设为 Read/Write 均可。
3. 点击最下方的 **Save Key** 按钮。
4. **⚠️ 重要提示**：页面刷新后，会显示一串很长的字符（即 **API Key**）。**请立即将其复制并妥善保存**。一旦离开该页面，Zotero 将不会再次完整显示这个 Key。

---

## 第二部分：如何链接 Google Calendar (谷歌日历)

由于谷歌的 API 安全限制，Chrome 扩展程序需要配置您专属的谷歌 OAuth 客户端凭据（Client ID）。

### 步骤 1：获取您的扩展程序 ID
1. 打开 Chrome 浏览器，访问 `chrome://extensions/`。
2. 开启右上角的 **开发者模式** (Developer mode)。
3. 找到您刚刚加载的 **Academic Reading Block** 扩展，复制其卡片上的 **ID**（例如：`agimcdknbgk...`）。

### 步骤 2：在 Google Cloud Console 创建凭据
1. 访问 [Google Cloud Console](https://console.cloud.google.com/)。
2. 新建一个项目，命名为 `Academic Reading Block`。
3. 启用 API：在左侧菜单中搜索并进入 **APIs & Services -> Library**，找到 **Google Calendar API** 并点击 **Enable**（启用）。
4. 配置 OAuth 同意屏幕 (OAuth consent screen)：
   * 选择 **External**（外部用户），点击 Create。
   * 填写应用名称（`Academic Reading Block`）和您的电子邮箱。
   * 在 **Scopes**（范围）步骤中，添加以下两个范围：
     * `https://www.googleapis.com/auth/calendar.events`（管理您的日历事件）
     * `https://www.googleapis.com/auth/userinfo.email`（获取邮箱以展示连接状态）
   * 在 **Test users**（测试用户）步骤中，**必须添加您自己的 Google 邮箱地址**（否则您在授权时会遇到报错）。
5. 创建凭据 (Credentials)：
   * 点击左侧 **Credentials**，再点击顶部 **Create Credentials -> OAuth client ID**。
   * Application type（应用类型）选择：**Chrome extension**（Chrome 扩展程序）。
   * Name：输入 `Reading Block Client`。
   * **Item ID**：粘贴您在**步骤 1**中复制的扩展程序 **ID**。
   * 点击 Create。创建成功后，复制弹出框中的 **Client ID**。

### 步骤 3：修改扩展代码并重载
1. 用文本编辑器打开您下载的扩展程序根目录下的 `manifest.json` 文件。
2. 找到 `"oauth2"` 部分的 `"client_id"`：
   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     ...
   }
   ```
3. 将 `"YOUR_CLIENT_ID.apps.googleusercontent.com"` 替换为您刚刚复制的真实 **Client ID**，保存文件。
4. 返回 Chrome 的 `chrome://extensions/` 页面，点击 Academic Reading Block 卡片右下角的**圆形箭头（重新加载）**按钮，使配置生效。

---

## 第三部分：首次初始化与配置工作流

1. **进入仪表盘**：
   * 点击浏览器右上角扩展程序图标 -> **Open Dashboard**。
2. **测试连接**：
   * 在 **Connections** 标签页下，输入您的 Zotero User ID 和 API Key，点击 **Test Connection**。若成功会显示绿色圆点。
   * 点击 **Connect Google Calendar**，在弹出的谷歌页面中选择您的账号并点击“继续/允许”完成授权。
3. **选择同步的文献分类**：
   * 切换到 **Collections** 标签页，点击 **Fetch Collections**。
   * 勾选您平时保存待读论文的分类（可多选），点击 **Save Selection & Fetch Papers**。扩展程序会自动下载这些论文的元数据（标题、作者、年份、DOI 等）。
4. **设定阅读习惯**：
   * 切换到 **Preferences** 标签页，勾选您计划阅读的星期数（例如周一至周五）、每天的阅读时间段、单次阅读文献数（默认 2 篇）、每次阅读的时长（默认 45 分钟）。点击 **Save Preferences**。
5. **排程并写入日历**：
   * 切换到 **Calendar Plan** 标签页，点击 **Generate Reading Blocks**。算法将根据您的待读队列和偏好生成未来的阅读时间表。
   * 预览满意后，点击 **Create Google Calendar Events**。打开您的 Google Calendar 网页端或手机 App，您就会发现日历中已自动创建好了日程，并在日程详情里附带了要读的论文标题、Zotero 链接、DOI/URL 链接以及学术阅读任务清单。
