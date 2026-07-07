# Academic Reading Block

A Chrome Extension that bridges **Zotero** and **Google Calendar** to help researchers, PhD candidates, and students actually read the papers they save.

[English Guide](#english-version) | [中文版指南](#中文版)

---

## English Version

> **Design Principle**: Zotero is the source of truth for your literature. Google Calendar is the source of truth for your time. This extension serves as the scheduling and planning layer between them.

---

### 1. Target Audience

Academic Reading Block is designed for:
* **PhD Candidates & Researchers** who struggle with a growing "read-later" backlog of papers.
* **Academics** who want to schedule dedicated reading slots into their busy calendar.
* **Students** looking to build a structured literature review routine.

---

### 2. Prerequisites & System Setup

To use this tool, your computer and accounts need to meet the following requirements:
* **Browser**: Google Chrome, Microsoft Edge, Brave, or any Chromium-based web browser.
* **Zotero**: A Zotero account (either synced online or running the Zotero desktop client connected to Zotero Web).
* **Google Account**: A Google account to access Google Calendar.
* **Google Cloud Console Access**: Required to create your own Google OAuth Client ID (for secure, direct authentication from your browser).

---

### 3. First-Time Setup & Installation

#### Step 1: Load the Chrome Extension
1. Clone this repository or download the source code:
   ```bash
   git clone https://github.com/your-username/academic-reading-block.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** in the top-left corner.
5. Select the root folder of this project (the directory containing `manifest.json`).
6. Take note of the **Extension ID** displayed on the extension's card (e.g. `abcdefghijklmnopqrstuvwxyzabcdef`). You will need this for the Google Calendar setup.

---

### 4. Linking Zotero

The extension connects to Zotero via the Zotero Web API. You need to fetch your **User ID** and generate a **Private API Key**.

1. Log in to your account at [zotero.org](https://www.zotero.org/).
2. Go to **Settings** → [Feeds/API Keys](https://www.zotero.org/settings/keys).
3. Under **Key Validation**, copy your **User ID** (a 6-8 digit number).
4. Click **Create new private key**.
5. Configure the key:
   * **Key Description**: `Academic Reading Block`
   * **Personal Library**: Check **Allow write access**. *This is crucial for the extension to sync reading status tags back to Zotero.*
6. Click **Save Key**.
7. **Copy the API Key immediately**. Zotero will only display it once.
8. Open the Academic Reading Block dashboard (click the extension icon -> **Open Dashboard**).
9. Go to the **Connections** tab, enter your **User ID** and **API Key**, and click **Test Connection**. A green dot indicates success.

---

### 5. Linking Google Calendar

Because of Google's security policies, you must register a personal OAuth client on Google Cloud Console to interact with your calendar.

#### Step 1: Create a Google Cloud Project
1. Visit the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project named `Academic Reading Block`.
3. In the left sidebar, navigate to **APIs & Services** → **Library**. Search for **Google Calendar API** and click **Enable**.

#### Step 2: Configure OAuth Consent Screen
1. Navigate to **APIs & Services** → **OAuth consent screen**.
2. Select User Type: **External**, then click **Create**.
3. Fill in the App Name (`Academic Reading Block`) and your support/developer emails.
4. In the **Scopes** phase, click **Add or Remove Scopes** and add:
   * `https://www.googleapis.com/auth/calendar.events` (To manage calendar events)
   * `https://www.googleapis.com/auth/userinfo.email` (To view your connected email)
5. In the **Test users** phase, **add your own Google email address**. *If you miss this step, Google will block your login attempts.*

#### Step 3: Create OAuth Credentials
1. Navigate to **APIs & Services** → **Credentials**.
2. Click **Create Credentials** → **OAuth client ID**.
3. Set Application Type to **Chrome extension**.
4. In the **Item ID** field, paste your **Extension ID** from `chrome://extensions/`.
5. Click **Create** and copy the generated **Client ID**.

#### Step 4: Add Client ID to the Code
1. Open the project's [manifest.json](file:///Volumes/MacOS2T/Techasset2026/Academic_readlater_20260707/manifest.json) in a text editor.
2. In the `oauth2` section, replace the placeholder client ID:
   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     ...
   }
   ```
3. Save the file.
4. Go back to `chrome://extensions/` and click the **Reload** (circular arrow) icon on the Academic Reading Block card.
5. In the extension dashboard under **Connections**, click **Connect Google Calendar** and approve the OAuth consent popup.

---

### 6. Detailed Feature & Usage Guide

Once connected, you can navigate through the dashboard tabs:

```mermaid
graph TD
    A[Connections] -->|Configure APIs| B[Collections]
    B -->|Select literature folders| C[Preferences]
    C -->|Set schedule & limits| D[Reading Queue]
    D -->|Organize paper priorities| E[Calendar Plan]
    E -->|Generate & push events| F[Google Calendar]
```

* **Connections Tab**: Connects Zotero and Google Calendar securely. All credentials are saved in your local browser storage (`chrome.storage.local`).
* **Collections Tab**:
  1. Click **Fetch Collections** to load your Zotero folder hierarchy.
  2. Select the collections you save your read-later papers in.
  3. Click **Save Selection & Fetch Papers** to sync the papers' metadata (titles, authors, publication year, DOI, URLs).
* **Preferences Tab**:
  * **Reading Days**: Check the days of the week you plan to read.
  * **Time Slots**: Specify your preferred reading window (e.g., 09:00 - 11:00).
  * **Duration**: Set the duration per paper (e.g., 45 minutes).
  * **Max Blocks**: Cap the number of reading blocks scheduled per week.
* **Reading Queue Tab**:
  * Displays papers fetched from Zotero.
  * You can sort, reprioritize, mark papers as important, or manually override their status.
* **Calendar Plan Tab**:
  1. Click **Generate Reading Blocks** to let the scheduling algorithm automatically assign papers to your upcoming free slots.
  2. Review the generated plan.
  3. Click **Create Google Calendar Events** to push the scheduled blocks to your Google Calendar.
  4. Each calendar event includes the paper title, creators, publication details, links to Zotero, DOIs, and a checklist to guide your reading process.

#### Status Syncing (Write-back to Zotero)
The extension tracks reading statuses and writes them back to Zotero as tags:
* `unread` -> Not yet read.
* `scheduled` -> Assigned to a calendar block.
* `read` -> Fully read. Writes tag `arb:read` to Zotero.
* `skimmed` -> Quick-scanned. Writes tag `arb:skimmed` to Zotero.
* `postponed` -> Deferred. Writes tag `arb:postponed` to Zotero.
* `important` -> High priority. Writes tag `arb:important` to Zotero.

---

### 7. Future Roadmap

We plan to implement the following features in upcoming versions:
1. **Visual Analytics Dashboard**: A statistics tab to visualize reading streaks, papers read over time, hours spent reading, and categorizations.
2. **Refined Reading Depth Modes**: Distinguish between *Skimming* (quick 15-minute scan focusing on abstracts and conclusions) and *Intensive Reading* (deep analysis of methodology and equations) with different templates and checklist prompts.
3. **Group Library Support**: Allowing sync from collaborative Zotero group libraries.
4. **Spaced Repetition Schedule**: Re-scheduling important papers for review after 1, 7, and 30 days.

---

### 8. Acknowledgments & Credits

Special thanks to **Zara Zhang** for the inspiration. Seeing her project [reading-block](https://github.com/zarazhangrui/reading-block) inspired me to create a tool tailored specifically for academic researchers to manage their literature backlog and schedule reading habits.

---

## 中文版

> **设计理念**：Zotero 是您文献的单一信任源，Google Calendar（谷歌日历）是您时间的单一信任源。本插件则是连接文献与时间的规划排程层。

---

### 1. 适用人群

本工具专门针对以下人群设计：
* **博士生、硕士生及科研人员**：需要面对堆积如山的“待读文献（Read-Later）”队列。
* **学术工作者**：希望在繁忙的日程表中强制锁定专用的文献阅读时间。
* **学生与自学者**：希望建立系统化的文献研读习惯。

---

### 2. 环境依赖与电脑设置

要正常运行此插件，您的电脑和账号需满足以下设置：
* **浏览器**：Google Chrome, Microsoft Edge, Brave 或其他支持 Manifest V3 的 Chromium 内核浏览器。
* **Zotero**：拥有 Zotero 账号（支持网页同步或在本地客户端启用了 Zotero Web 同步）。
* **Google 账号**：拥有 Google Calendar 服务的使用权限。
* **Google Cloud Console 访问权限**：需要登录谷歌云控制台，为自己申请专属的谷歌 OAuth 客户端凭证（Client ID），以确保数据直接从浏览器安全传输，不经过第三方服务器。

---

### 3. 第一次使用配置方法

#### 步骤 1：加载 Chrome 扩展程序
1. 克隆本仓库或下载源码包：
   ```bash
   git clone https://github.com/your-username/academic-reading-block.git
   ```
2. 打开 Chrome 浏览器，访问 `chrome://extensions/`。
3. 开启右上角的 **开发者模式** (Developer mode)。
4. 点击左上角的 **加载已解压的扩展程序** (Load unpacked)。
5. 选择本项目的根目录（即包含 `manifest.json` 的文件夹）。
6. 加载成功后，复制扩展程序卡片上的 **ID**（例如：`abcdefghijklmnopqrstuvwxyzabcdef`），后续配置谷歌日历时需要用到。

---

### 4. 链接 Zotero 的方法

本插件通过 Zotero Web API 与您的文献库交互。您需要获取 **User ID** 并生成 **Private API Key**。

1. 登录 [Zotero 官网](https://www.zotero.org/)。
2. 进入个人设置界面：[Feeds/API Keys](https://www.zotero.org/settings/keys)。
3. 在 **Key Validation** 区域，复制您的 **User ID**（一串 6-8 位的数字）。
4. 点击 **Create new private key**（创建新的私钥）。
5. 填写密钥配置：
   * **Key Description**（密钥描述）：`Academic Reading Block`
   * **Personal Library**：**勾选 Allow write access**（允许写入权限）。*这非常重要，否则插件无法在您读完论文后将状态标签同步回 Zotero。*
6. 点击 **Save Key** 保存。
7. **立刻复制并保存页面显示的 API Key**。离开该页面后，Zotero 将无法再次展示完整的 Key。
8. 点击浏览器右上角插件图标 -> **Open Dashboard** 进入仪表盘。
9. 切换到 **Connections** 标签页，填入 **User ID** 和 **API Key**，点击 **Test Connection** 测试。显示绿点则连接成功。

---

### 5. 链接 Google Calendar 的方法

基于谷歌的安全限制，您需要在 Google Cloud Console 注册一个属于自己的凭据，以实现安全的本地授权。

#### 步骤 1：新建 Google Cloud 项目
1. 访问 [Google Cloud Console](https://console.cloud.google.com/)。
2. 新建一个项目，命名为 `Academic Reading Block`。
3. 在左侧导航栏选择 **APIs & Services** → **Library**，搜索 **Google Calendar API** 并点击 **Enable**（启用）。

#### 步骤 2：配置 OAuth 同意屏幕
1. 进入 **APIs & Services** → **OAuth consent screen**。
2. 用户类型（User Type）选择 **External**（外部），点击 **Create**。
3. 填入应用名称 (`Academic Reading Block`) 和您的邮箱。
4. 在 **Scopes**（范围）步骤中，点击 **Add or Remove Scopes** 勾选并添加：
   * `https://www.googleapis.com/auth/calendar.events`（管理日历事件）
   * `https://www.googleapis.com/auth/userinfo.email`（获取登录邮箱展示连接状态）
5. 在 **Test users**（测试用户）步骤中，**必须添加您自己的 Google 邮箱地址**。*如果不添加，您在授权登录时会被谷歌拦截并报错。*

#### 步骤 3：创建 OAuth 凭据
1. 进入 **APIs & Services** → **Credentials**。
2. 点击 **Create Credentials** → **OAuth client ID**。
3. 应用类型（Application type）选择 **Chrome extension**。
4. 在 **Item ID** 输入框中，粘贴您在 `chrome://extensions/` 复制的**插件 ID**。
5. 点击 **Create** 并复制生成的 **Client ID**。

#### 步骤 4：将凭据填入代码
1. 用文本编辑器打开项目根目录下的 [manifest.json](file:///Volumes/MacOS2T/Techasset2026/Academic_readlater_20260707/manifest.json)。
2. 找到 `oauth2` 下的 `client_id`，将 placeholder 替换为您的 Client ID：
   ```json
   "oauth2": {
     "client_id": "您的CLIENT_ID.apps.googleusercontent.com",
     ...
   }
   ```
3. 保存文件。
4. 返回 Chrome 的 `chrome://extensions/`，找到 Academic Reading Block，点击右下角的 **重新加载**（圆圈箭头）图标。
5. 重新打开插件的仪表盘，在 **Connections** 中点击 **Connect Google Calendar**，并在弹出的页面中完成谷歌账号授权。

---

### 6. 具体功能使用指南

成功连接后，您可以通过以下五个步骤轻松规划阅读计划：

* **Connections (连接设置)**：配置 Zotero 和 Google 日历 API 密钥。所有密钥保存在您的本地浏览器中 (`chrome.storage.local`)，绝不上传到任何服务器。
* **Collections (文献分类)**：
  1. 点击 **Fetch Collections** 拉取您的 Zotero 文献分类目录。
  2. 勾选您存放待读文献的文件夹（如 `To Read`, `Thesis References`）。
  3. 点击 **Save Selection & Fetch Papers** 同步这些文献的基本信息（标题、作者、年份、DOI/URL 链接等）。
* **Preferences (阅读偏好)**：
  * **阅读天数 (Reading Days)**：选择您想在星期几进行文献阅读（如周一至周五）。
  * **时间窗口 (Time Slots)**：设置每天允许阅读的时间段（如 09:00 - 11:00）。
  * **单次时长 (Duration)**：设置阅读每篇文献的时长（默认 45 分钟）。
  * **最大额度 (Max Blocks)**：设置每周最多排程的阅读块数量。
* **Reading Queue (待读队列)**：
  * 展示当前从 Zotero 中同步过来的文献。
  * 可对文献进行排序、置顶、标记重要度或手动变更状态。
* **Calendar Plan (日历计划)**：
  1. 点击 **Generate Reading Blocks**，智能排程算法会根据您的空闲时间窗和阅读习惯，自动为这些文献排程。
  2. 在预览区检查排程效果。
  3. 点击 **Create Google Calendar Events** 将排程日程推送到您的 Google 日历。
  4. 日程详情里会自动附带文献标题、作者、Zotero 链接、DOI/URL 地址，并内置阅读任务清单。

#### 阅读状态同步说明
在插件中变更文献状态后，会自动往您的 Zotero 中同步对应的标签 (Tags)：
* `unread` -> 待读
* `scheduled` -> 已排程
* `read` -> 已读，同步写入标签 `arb:read`
* `skimmed` -> 略读，同步写入标签 `arb:skimmed`
* `postponed` -> 延后，同步写入标签 `arb:postponed`
* `important` -> 重要，同步写入标签 `arb:important`

---

### 7. 后续优化方向

我们将在后续版本中推出以下重要功能：
1. **可视化分析面板**：新增统计图表卡片，可视化展示每日/每周的文献阅读数量、阅读时长、阅读习惯曲线以及文献分类占比。
2. **细化阅读深度模式 (精读/略读)**：区分*略读模式 (Skimming)*（15-20 分钟，侧重摘要、引言与结论）与*精读模式 (Deep Reading)*（60分钟以上，侧重公式推导、实验方法与核心结论），并匹配不同的日程任务模板与阅读检查单。
3. **群组文献库支持**：支持拉取并同步 Zotero 群组文献分类中的文献。
4. **渐进式复习排程**：引入间隔重复算法，对标记为重要的文献在 1 天、7 天、30 天后自动排程复习。

---

### 8. 致谢

特别感谢 **Zara Zhang**。看到她制作的项目 [reading-block](https://github.com/zarazhangrui/reading-block) 给开发本作带来了极大的灵感。在此基础之上，我们做出了更契合学术科研人员日常文献阅读习惯的规划与状态同步插件。
