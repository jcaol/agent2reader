<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader：Markdown 筆記的網頁閱讀器">
</p>

<p align="center">
  <b>在任何瀏覽器閱讀您自己的筆記：電腦可以，手機也可以。</b><br>
  agent2reader 把 Markdown 筆記資料夾變成私人網站，附有搜尋、<br>
  呈現筆記如何相連的地圖，還可以向 AI 詢問筆記的內容。
</p>

<p align="center">
  <a href="#試用"><b>試用</b></a> ·
  <a href="#畫面">畫面</a> ·
  <a href="#可以做什麼">可以做什麼</a> ·
  <a href="#執行方式">在手機上閱讀</a> ·
  <a href="#隱私">隱私</a> ·
  <a href="#常見問題">常見問題</a> ·
  <a href="#文件">文件</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="授權條款：MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 或以上">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="可安裝的 PWA">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="可離線使用">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt-BR.md">Português (Brasil)</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ko.md">한국어</a> ·
  <b>繁體中文</b>
</p>

**適合您，如果** 您用 Markdown（以 `.md` 結尾的純文字檔）記筆記，並想在撰寫用的程式以外舒適地閱讀。Obsidian vault、Logseq graph、AI 替您寫的 wiki，或是一般的資料夾都可以。

**它不是** 寫作的地方：您繼續在現有的地方編輯筆記。它也不是代管服務：您要自己執行它，在您的電腦、伺服器或 Cloudflare 帳戶上。

- **不需要匯入。** 它直接讀取現有的資料夾，預設不會改動其中任何內容。
- **可離線使用。** 第一次開啟後，瀏覽器中就有一份筆記的副本。在其他裝置上，這需要 HTTPS 網址。
- **AI 可用可不用。** 只有「問 AI」畫面需要 AI 供應商和您自己的金鑰，其餘功能都不需要。

## 試用

坦白說，您需要：

- **一部裝有 [Node.js](https://nodejs.org) 22 或以上版本和 git 的電腦。** 自動測試只在 Linux 上執行。macOS 的指令相同，但在 macOS 和 Windows 上都未經測試。
- **終端機**，用來貼上三行指令。沒有圖形化的安裝程式。
- **約 400 MB 的可用磁碟空間**，以及首次啟動所需的幾分鐘。
- **一個筆記資料夾。** 手邊沒有的話，可以用下面的範例。

請把 `~/Notes` 換成您自己的筆記路徑。名稱中有空格時要加引號，例如 `~/"My Notes"`。

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

在瀏覽器開啟 http://127.0.0.1:8780/ ，然後按 **連接**。「閘道位址」和「Token」留空即可：只有筆記在另一部機器上時才需要。您的筆記就會出現，而且只有這部電腦能開啟這個網址。

**閱讀期間請讓終端機一直開著**；在其中按 `Ctrl+C` 就會停止程式。改天要再次啟動，請回到該資料夾（`cd agent2reader`），只執行三行中的最後一行。

**手邊沒有筆記？** 把最後一行換成 `npm run demo`。它會在 http://127.0.0.1:8791/ 提供截圖中的範例，token 是 `demo-token-demo-token`，並需要 `python3`。

**有多個資料夾？** 全部寫上：`npm run gateway -- ~/Notes ~/Work/wiki`。每個資料夾各自成為一個 *知識庫*（KB），您可以在應用程式中切換。

想在手機上閱讀，請看 [執行方式](#執行方式)。

## 畫面

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="範例知識庫的知識地圖：268 個頁面分成八個有顏色、有名稱的群組，旁邊列出主題，以及連接各主題的頁面">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="文章列表：分頁、tag，以及按月份排列的文章和首段">
  <img src="docs/assets/map-page.webp" width="405"
    alt="地圖聚焦於 Reranking 頁面：以線連到與它有連結的頁面並標出名稱，地圖其餘部分淡化">
  <br><i>文章列表和 tag；在地圖上聚焦一個頁面，顯示與它有連結的頁面。</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="頁面的末段：通往其他頁面的連結，其中一條是虛線，因為該頁面尚不存在；以及反向連結清單">
  <img src="docs/assets/ask.webp" width="405"
    alt="「問 AI」畫面上的回答：三個重點，各附編號引用，以及送給模型的頁面">
  <br><i>頁面的末段：虛線的連結尚未有頁面，之後是反向連結。「問 AI」的回答，附有引用。</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="頁面中的圖片：長條圖，下方是通往 PDF 檔案的連結">
  <br><i>筆記中的圖片，以及下載 PDF 的連結。</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="八種介面語言各自的「設定」最上方：英文、德文、西班牙文、法文、日文、韓文、廣東話和繁體中文">
  <br><i>八種介面語言的「設定」最上方：上排是英文、德文、西班牙文和法文，下排是日文、韓文、廣東話和繁體中文。</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="手機尺寸的畫面：文章列表中展開的最新一期每週摘要">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="手機尺寸的畫面：深色主題的頁面">
  <br><i>在手機上：最新一期每週摘要，以及深色主題的頁面。</i>
</p>

*截圖取自人工合成的範例 KB。「問 AI」畫面上的回答是為截圖而寫的，並沒有呼叫任何模型。*

## 可以做什麼

| | |
|---|---|
| **瀏覽** | 最新的文章在最前面，可按月份和 tag 查看。概念、每週摘要、已存回答（「問答紀錄」）和原文（wiki 所根據的文章）各有分頁，上次造訪後新增的頁面也有自己的分頁（「新增」） |
| **閱讀** | 筆記之間的連結在應用程式內開啟，滑鼠移到連結上會顯示預覽。每個頁面列出 *反向連結*（連到這一頁的頁面），並有目錄和鄰近頁面的小圖。Obsidian 的 callout 和 `==標記==`、待辦清單和註腳也可使用，`agent2kb` KB 除外 |
| **尋找** | 全文搜尋，離線也可使用：頁面要包含您輸入的所有字詞（只計前八個）才會找到。`Ctrl/Cmd+K` 或 `/` 可按標題跳到頁面，並先列出已加星和最近看過的頁面 |
| **看地圖** | 把互相連結的筆記顯示為有名稱的群組：[詳見下文](#知識地圖) |
| **問 AI** | 向 AI 提出問題。它根據您的筆記回答，並說明用了哪些頁面：[詳見下文](#問-ai) |
| **做記號** | 為頁面加星，或標記一段文字並加上筆記。只保存在這部裝置 |
| **圖片和檔案** | PNG、JPEG、GIF、WebP 和 AVIF 圖片直接顯示在頁面中。PDF、Word、Excel、PowerPoint 和 EPUB 檔案（DOCX、XLSX、PPTX）可以下載。每個上限 25 MB；SVG 和其他檔案只顯示名稱。您可以為個別 KB [關閉這項功能](docs/sources.md#pictures-and-other-files) |
| **追查缺少的頁面** | 連結指向還沒有人寫的頁面時，會列出提到它的頁面 |
| **看趨勢** | 每月新文章、每月 tag，以及哪些工具和名稱愈來愈常或愈來愈少出現（最後這項需要筆記中有 `entities:` 欄位） |
| **知道是誰寫的** | 在 AI 製作的 wiki 中，頁面會標明是原始來源還是 AI 衍生。您自己的筆記沒有這種標示 |
| **調整外觀** | 淺色、深色，或跟系統的佈景主題；文字大小 14 至 28 px |

**語言。** 介面有英文、德文、西班牙文、法文、日文、韓文、廣東話和繁體中文。最後兩種是分開的選項：廣東話是以繁體字書寫的口語，繁體中文則是標準書面語。首次使用時，會採用您瀏覽器語言清單中第一個有支援的語言，沒有的話就用英文；可以在「設定」中更改。瀏覽器語言是粵語（`yue`）時會使用廣東話，是其他任何中文時則使用繁體中文。本頁引述的按鈕和畫面名稱都照繁體中文介面的寫法，這個介面把 gateway 稱為「閘道」。德文、西班牙文、法文、日文、韓文和繁體中文的介面，以及本頁的各個譯本，都是機器翻譯，未經母語人士檢查。您的筆記絕不會被翻譯。頁面可以註明自己的語言（`lang: ja`），讓中文、日文和韓文的字以正確的字形顯示；沒有註明的話，應用程式會 [從內文判斷](docs/sources.md#the-language-of-a-page)。

### 知識地圖

幾千則筆記畫成一張網，只會是一團毛線。這張地圖是為了讓人看得懂而設計的：

- **主題。** 互相連結的頁面會聚在一起。主題以其中連結最多的概念頁命名；沒有概念頁的話，就以連結最多的頁面命名。最大的八個主題有自己的顏色。
- **放大。** 從全圖進入主題、子主題，再到單一頁面和它的連結。返回按鈕和 `Esc` 可以退回外層。
- **保持不變。** 同樣的筆記會得到同樣的地圖；新增筆記時，其餘的大致留在原位。
- **靈感。** 地圖旁邊列出：連接多個主題的頁面、彼此連結很少的大主題、提過卻從未寫過的主題，以及沒有任何連結的頁面。
- **篩選。** 按主題、類型或新舊上色；按類型、連結數或日期隱藏頁面；或以時間線逐月播放。

原文、已存回答和摘要不在地圖上。3,000 頁首次繪製約需 10 秒，之後會存放在裝置上。

### 問 AI

- **您需要** Anthropic 的金鑰（用於 Claude），或任何提供 OpenAI 相容網址、並接受瀏覽器呼叫的服務。在「設定」中輸入，也可以在那裡測試。費用由供應商向您收取。
- **會送出什麼：** 您的問題和最符合的 8 個頁面（可設為 3 至 15 個）。回答附有編號引用，可開啟該頁面，並列出所有送出的內容。追問時也會送出先前的問題和回答。
- **如何找到頁面：** 根據問題中的字詞，而不是意思。"log" 也會找到 "logging"，但關於汽車的問題不會找到只寫了 "automobile" 的筆記。[找得到和找不到的內容](docs/sources.md#what-ask-finds)。
- **回答可能有錯。** 請開啟引用的頁面核對。
- **保留回答：** 下載成 `.md` 檔。也可以讓應用程式把回答存入 KB：這項功能預設關閉，以 `--save-answers` 啟動才會開啟（在設定檔中則為該 KB 加上 `save_answers: true`），之後「將答案加入知識庫」預設為勾選。每個回答都是一個新檔案，您的頁面絕不會改動。[存放位置](docs/sources.md#saving-answers-into-a-kb)。
- **請留在畫面上**，直到回答寫完。中途離開，回答就會遺失。

## 執行方式

請先從自己的電腦開始。要在手機或其他電腦上閱讀，就需要其他方式之一，因為它們讓應用程式有 HTTPS 網址（網址列上的鎖頭）。沒有 HTTPS，瀏覽器不會把應用程式留作離線使用，也不能把它安裝成應用程式。

| 方式 | 適合 | 需要什麼 |
|---|---|---|
| **您自己的電腦** | 在那部電腦上閱讀 | [上面](#試用) 的三行指令 |
| **伺服器加 Docker** | 手機、其他電腦、其他人 | 一部伺服器，以及 HTTPS 所需的網域名稱。[指南](docs/docker.md) |
| **配合 agent2kb** | 由 AI 根據您的資料建立的 wiki | agent2kb 的 Docker 設定，它可以替您啟動這個閱讀器。[第一步](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md)、[閱讀器](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare 放在您的電腦前面** | 隨處閱讀，筆記留在家中 | 一個 Cloudflare 帳戶，以及一部保持開機的電腦。[指南](docs/cloudflare.md) |
| **只用 Cloudflare** | 自己沒有電腦或伺服器要一直執行 | 放在線上儲存空間（S3 bucket）的筆記，以及 Cloudflare 的付費方案（每月 5 美元）。文字的副本會存放在 Cloudflare。[指南](docs/cloudflare-d1.md) |

**登入。** 在您自己的電腦以外，沒有密碼登入或存取 token，應用程式就不會啟動。一個指令就能建立附隨機密碼的登入。多人使用時，請為每人指定角色：*admin*（所有 KB）、*editor*（部分 KB，可儲存回答）或 *reader*（部分 KB，只能閱讀）。[指南](docs/users.md)。

**更多設定。** `npm run gateway -- --help` 會列出所有選項。[reader.example.yaml](reader.example.yaml) 是附說明的設定檔，用於 S3 bucket 和個別 KB 的設定。

## 運作方式

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="agent2reader 的運作方式：gateway（Node 程序或 Cloudflare Worker）從資料夾或 S3 bucket
    讀取您的筆記，預設唯讀；瀏覽器中的應用程式在裝置上保存一份副本，並可透過 gateway 搜尋；使用「問 AI」時，問題和所需的
    頁面由裝置送到您自己的 LLM 供應商">
</picture>
</p>

它有兩個部分。**Gateway** 是一個小程式，在筆記所在的地方執行並讀取筆記。**應用程式** 在您的瀏覽器中執行：它從 gateway 取得頁面、保存副本，並在您的裝置上搜尋和繪圖。在 Cloudflare 上，*Worker*（由 Cloudflare 替您執行的小程式）會取代 gateway，或放在它前面。

Gateway 每 60 秒檢查一次有沒有改動的檔案，應用程式只取得改動的部分。原文在您或「問 AI」開啟時才取得，圖片則在您看到時才取得，所以要在那之後才能離線使用。圖片和檔案最多保存 200 MB。

### 可以讀取什麼

電腦上的資料夾，或任何 S3 相容的儲存空間（AWS、Cloudflare R2、MinIO、SeaweedFS）。Gateway 會自動辨認以下版面：

| 版面 | 是什麼 | 辨認依據 |
|---|---|---|
| `obsidian` | Obsidian vault | `.obsidian/` 資料夾 |
| `logseq` | 以 Markdown 保存的 Logseq graph | `logseq/`，以及 `pages/` 或 `journals/` |
| `llm-wiki` | 按 Andrej Karpathy 的模式由 AI 維護的 wiki | `wiki/`，旁邊通常有 `raw/` 或 `CLAUDE.md` 之類的檔案 |
| `llm-wiki-flat` | 同樣的 wiki，但沒有 `wiki/` 資料夾 | `concepts/` 或 `entities/`，以及 `index.md` 和 `log.md` 之類的檔案 |
| `agent2kb` | 由 [agent2kb](https://agent2kb.com) 製作的 KB | `wiki/` 和 `outputs/` 並列 |
| `markdown` | 其他任何 Markdown 資料夾 | 以上皆非 |

這是推測，您可以推翻它：例如 AI 的 wiki 放在您的 vault 裡面時，寫上 `layout: llm-wiki`。`exclude:` 可以排除檔案和資料夾。確切的規則，以及標題、日期和 tag 的來源：[docs/sources.md](docs/sources.md#layouts)。

### 哪一部分需要 agent2kb

只有一項：讓已存回答改進 wiki。[agent2kb](https://github.com/jcaol/agent2kb) 是另一個程式，由 AI 把您的資料整理成 wiki。在 `agent2kb` KB 中，已存回答會在 agent2kb 下次執行（`a2kb compile`）時納入考慮，閱讀器不能啟動它。在其他版面中，已存回答一直是獨立的頁面。其餘功能都不需要 agent2kb。

## 隱私

應用程式沒有追蹤功能，也不需要向我們註冊帳戶。有什麼會離開您的裝置，取決於您使用的功能：

| 您做什麼 | 送出什麼 | 送到哪裡 |
|---|---|---|
| 閱讀、瀏覽、使用地圖 | 頁面已在裝置上的話，什麼都不送 | — |
| 同步，或首次開啟原文、圖片或檔案 | 您要哪個頁面或檔案 | 您的 gateway |
| 搜尋，而 gateway 搜尋已開啟（**預設開啟**） | 搜尋字詞 | 您的 gateway |
| **問 AI** | **您的問題和找到的頁面的文字**（最多 15 個頁面，每頁 12,000 個字元，合計 80,000 個）；追問時還包括先前的問題、回答和頁面標題 | **您選擇的 AI 供應商，由裝置直接送出** |
| 問 AI，而 gateway 搜尋已開啟（**預設開啟**） | 整個問題，用來找出頁面 | 您的 gateway |
| 開啟含有其他網站圖片的頁面（預設會載入） | 您的 IP 位址 | 那些網站 |

**如果您使用 Cloudflare**，您與 gateway 之間的一切都會經過它，包括搜尋字詞和問題。用 *Cloudflare 放在您的電腦前面* 時，那裡不會存放任何內容。*只用 Cloudflare* 時，Worker 就是 gateway：筆記的文字會 **存放** 在 Cloudflare 的資料庫（D1），Cloudflare 也持有您儲存空間的金鑰；圖片和檔案只是經過。兩種方式的請求記錄都已關閉。

**不想把搜尋字詞和問題送到 gateway**，請在「設定」中關閉「同時在閘道上搜尋」。之後搜尋和「問 AI」會使用裝置上的副本，「問 AI」選中的頁面可能不同。AI 供應商仍會收到問題和頁面。「問 AI」需要的原文仍會取得，您儲存的回答仍會連同問題送到 gateway。

**您的 AI 金鑰和存取 token** 存放在這個瀏覽器中。金鑰只送到 AI 供應商，token 只送到 gateway。如果您用密碼登入，瀏覽器中就沒有 token。任何能使用您瀏覽器設定檔的人都能讀到它們：在共用電腦上，用完後請在「設定」中移除 KB 連線和金鑰。

**有一項費用要留意：** 使用 Claude Opus 5.5、Sonnet 5.5 或 Fable 5.2 時，模型基於安全理由拒絕的問題會改用另一個模型重試，兩次都可能收費。見 [Anthropic 的文件](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing)。

## 安全須知

- **應用程式不能編輯或刪除頁面。** 開啟 `save_answers` 後，它可以新增回答檔案，除此之外什麼都不能做。
- **只提供屬於 KB 的內容：** Markdown 頁面，以及頁面顯示或連結的圖片和文件。隱藏的資料夾和通往資料夾外的連結會排除。
- **存取權以 KB 為單位，不是以頁面為單位。** 能閱讀一個 KB 的人，就能閱讀它的全部內容。能在其中撰寫頁面的人，可以連結其中任何圖片或文件，即使讀者很難注意到那個連結。[詳情](docs/sources.md#pictures-and-other-files)。
- **頁面視為不可信任**，因為內容可能來自網路：指令碼、表單和框架會移除，AI 的回答也一樣，並會要求瀏覽器只執行應用程式自己的指令碼。
- **AI 金鑰在瀏覽器中使用**，這是刻意的設計：金鑰留在您手上，而不是放在伺服器。

[SECURITY.md](SECURITY.md) 有詳細說明，並說明如何私下回報漏洞。

## 與其他做法比較

agent2reader 用來閱讀，不是用來撰寫。筆記留在您的資料夾或儲存空間，您以網址開啟它。代價是您要讓某個東西持續執行：gateway 或 Worker。

**Obsidian 加 Sync 或 Publish**

- *更適合：* 撰寫（它的主要強項）、使用外掛，以及在可以安裝它的裝置上使用。它可以離線運作，也沒有需要持續執行的程式。應用程式免費；Sync 和 Publish 是付費附加服務。
- *筆記存放位置：* 每部裝置。在 Obsidian 的伺服器上，Sync 存放端對端加密的副本，Publish 存放您選擇的頁面。
- *其他讀者：* Sync 可以與他人共用 vault，對方需要安裝應用程式，並有自己的 Sync 訂閱。Publish 是最接近 agent2reader 的選擇：由 Obsidian 託管的網站，以網址開啟，可供所有人或持有密碼的人閱讀，有搜尋、關係圖和懸停預覽。
- *並用：* 在 Obsidian 撰寫，在這裡閱讀同一個 vault：可以在沒有安裝它的電腦上閱讀，也可以為每個人指定不同的 KB。

**靜態網站產生器，例如 Quartz 或 MkDocs**

- *更適合：* 向所有人發佈：純檔案、搜尋引擎找得到的頁面、各種主題，而且只需要網頁主機。agent2reader 適合不公開的筆記：它有登入，會要求搜尋引擎不要收錄，內容更改後也不必重新建置。
- *筆記存放位置：* 您的 repository 和網頁主機。您在自己的編輯器中撰寫，然後重新建置。
- *其他讀者：* 所有人，除非主機加以限制。預設不可離線使用。
- *連結關係圖：* Quartz 以外掛提供，預設開啟；MkDocs 沒有內建。

**託管的筆記服務**

- *更適合：* 一起撰寫、往往多人同時編輯，又不想自行執行任何程式的團隊。
- *筆記存放位置：* 供應商的伺服器。agent2reader 則讓筆記以檔案形式留在您選擇的地方。
- *其他讀者：* 透過帳戶和分享連結，以網址或應用程式開啟。離線使用和連結關係圖視服務而定。

## 常見問題

**我需要 agent2kb 嗎？** 不需要。任何 Markdown 資料夾都可以；見 [哪一部分需要 agent2kb](#哪一部分需要-agent2kb)。

**我需要 AI 或金鑰嗎？** 只有「問 AI」才需要。

**「問 AI」可以使用我自己電腦上的 AI 嗎？** 應用程式可以呼叫任何 OpenAI 相容、並接受瀏覽器呼叫（CORS）的網址，例如本機的 Ollama，這時金鑰可填可不填。尚未針對特定的本機伺服器測試。

**可以在裡面編輯筆記嗎？** 不可以。請在平常的地方編輯，下次同步後就會在這裡看到改動。

**在 Safari 或 Firefox 上能用嗎？** 還不知道：目前只在 Chrome 上測試過。歡迎回報。

**如何放到手機的主畫面？** 用手機的瀏覽器開啟它的 HTTPS 網址，然後選擇「安裝」或「加入主畫面」。自動測試使用手機大小的 Chrome 視窗，而不是真正的手機。

**能處理多少筆記？** 測試所用的最大 KB 有 3,300 頁。

### 限制

- 不能編輯，不能匯入，應用程式商店中也沒有它。
- 聲音和影片只顯示名稱。PDF 只能下載，不會在應用程式內顯示。
- 數學式和 Mermaid 圖表照寫法顯示，程式碼沒有顏色，嵌入的筆記（`![[note]]`）是一個連結。
- 內文的 `#tags` 只在 Obsidian vault 和 Logseq graph 中計算；檔案開頭欄位區（*frontmatter*）的 tag 在所有版面都會計算。
- 超過 4 MB 的 Markdown 檔案會略過。
- 地圖不能編輯。在實際顯示卡上移動有多順暢，尚未測量。

日後可能加入的功能見 [ROADMAP.md](ROADMAP.md)。

## 文件

以下文件為英文。

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | 資料夾和 S3 bucket、各種版面、連結、儲存回答，以及儲存空間出錯時的處理 |
| [docs/docker.md](docs/docker.md) | 在伺服器上使用 Docker、HTTPS、已發佈的映像檔 |
| [docs/users.md](docs/users.md) | 多人使用：角色、每人可看的 KB、密碼 |
| [docs/cloudflare.md](docs/cloudflare.md) | 在 gateway 前面加上 Cloudflare Worker |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | 只用 Cloudflare：Worker 加 D1 索引 |
| [reader.example.yaml](reader.example.yaml) | 附註解的設定檔 |
| [CHANGELOG.md](CHANGELOG.md) | 各版本的內容 |
| [ROADMAP.md](ROADMAP.md) | 日後可能加入的功能 |

## 參與貢獻

[CONTRIBUTING.md](CONTRIBUTING.md) 說明如何設定環境、有哪些指令、原始碼的結構，以及需要執行的檢查。請遵守[行為準則](CODE_OF_CONDUCT.md)，並按 [SECURITY.md](SECURITY.md) 的說明私下回報安全問題。

## 商標

agent2reader 是一個獨立的開源專案，與 Obsidian、Anthropic、OpenAI、Google、Amazon Web Services、Cloudflare 或本 repository 中提及的任何其他公司或產品均無隸屬關係，亦未獲其背書或贊助。所有產品名稱、標誌與商標均為其各自所有者的財產，僅用於說明相容性。

## 授權條款

[MIT](LICENSE)。編譯器 agent2kb 是另一個專案，仍採用 AGPL-3.0。應用程式所包含的套件，其授權條款列於應用程式檔案旁的 `third-party-notices.txt`。
