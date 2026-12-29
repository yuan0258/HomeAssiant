# 🏡 御美學 (Yu-Aesthetics) · Home Assistant 全屋智慧家庭中控與 Antigravity Skill

本儲存庫完整收錄「御美學」智慧家庭中控系統（運行於 **Raspberry Pi 4**）的：
1. **Antigravity 專屬維運 Skill**：[`.agents/skills/home-assistant-smart-home/SKILL.md`](./.agents/skills/home-assistant-smart-home/SKILL.md)（同時同步於 [`skills/home-assistant-smart-home/`](./skills/home-assistant-smart-home/)）
2. **全屋互動式空間平面圖 ✕ 網路與 IoT 設備拓撲中控台**：[`config/www/c400-go2rtc.js`](./config/www/c400-go2rtc.js) 與 [`config/www/floorplan/floorplan.svg`](./config/www/floorplan/floorplan.svg)
3. **go2rtc 2.5K 零延遲 MSE 串流與總覽靜音播放器**：[`go2rtc/www/stream.html`](./go2rtc/www/stream.html) 與 [`go2rtc/go2rtc.yaml.example`](./go2rtc/go2rtc.yaml.example)
4. **Home Assistant 核心設定與 Xiaomi 路由器 BE3600 (RN06) 設備清冊**：[`config/configuration.yaml`](./config/configuration.yaml)

---

## 🖧 全屋雙層 NAT 網路與 Tailscale 穿透拓撲

```text
[ 🌐 中華電信 HiNet WAN (61.230.62.23) ]       [ 📱 iPhone 外出遠端連線 (Tailscale: 100.78.218.46) ]
                  │                                                ┆
                  ▼ (光纖 / 電話線)                                 ┆ (Tailscale WireGuard P2P 加密穿透)
[ 📠 第一層：中華電信路由器 / 數據機 (小烏龜) ]                     ┆
   • 網段：192.168.1.1 / 24 (負責撥號與第一層 NAT)                  ┆
                  │                                                ┆
                  ▼ (實體網路線接入 WAN 口)                        ┆
[ 🛜 第二層：Xiaomi 路由器 BE3600 (Model: RN06 / 孝親房) ]          ┆
   • 主網段：192.168.31.1 / 24 (miwifi.com)                        ┆
   • MAC：44:F7:70:70:27:24 | SN：60388/K4Y100066                  ┆
   • SSID：MissH (預設 SSID: m06_minet_2724)                       ┆
                  │                                                ┆
                  ├─── 2.4GHz / 5GHz Wi-Fi 7 區網互聯 ─────────────┤
                  ▼                                                ▼
[ 🍓 智慧家庭中樞：樹莓派 4 (Raspberry Pi 4 Model B) ] ◄───────────┘
   • 區網 IP：192.168.31.212 | Tailscale IP：100.113.142.12
   • 核心服務：
     - Home Assistant (Port 8123)
     - go2rtc 2.5K 串流伺服器 (Port 1984 / RTSP 8554)
     - ttyd 一鍵 WebSSH 終端機 (Port 7681)
     - Apple HomeKit Bridges (Port 21063 / 21064 / 21065)
     - Bluetooth Passive BLE Gateway (hci0)
```

---

## 🏷️ 主力路由器硬體規格紀錄：Xiaomi 路由器 BE3600 (`RN06`)

| 項目 | 規格 / 識別碼 |
| :--- | :--- |
| **產品名稱** | Xiaomi 路由器 BE3600 (`Xiaomi Router BE3600`) |
| **產品型號 (Model)** | `RN06` (`xiaomi.router.rn06`) |
| **預設網路名稱 (Wi-Fi / SSID)** | `m06_minet_2724` (目前運作 SSID：`MissH`) |
| **管理頁面 (Management Interface)** | `http://miwifi.com` 或 `http://192.168.31.1` |
| **輸入電源 (Input)** | `12V ⎓ 1.5A` |
| **SN (序號)** | `60388/K4Y100066` |
| **MAC 位址** | `44:F7:70:70:27:24` |
| **製造號碼 (SKU)** | `DVB4494US` |
| **製造年份** | `2024年` |
| **NCC 認證編號** | `CCAH24LP1190T2` |
| **BSMI 認證** | `D39245 (RoHS)` |
| **FCC ID** | `2AIMRRN06` |

---

## 📦 全屋智慧家庭設備一覽

| 空間 | 設備名稱 | IP / 識別碼 | 連線方式 | 核心實體 (`entity_id`) |
| :--- | :--- | :--- | :--- | :--- |
| **孝親房** | 🛜 Xiaomi 路由器 BE3600 (`RN06`) | `192.168.31.1` (`44:F7:70:70:27:24`) | WAN / LAN 閘道 | `sensor.xiaomi_rn06_2724_connected_device_number` |
| **書房** | 🍓 樹莓派 4 智慧中樞 | `192.168.31.212` (`TS: 100.113.142.12`) | Wi-Fi + Tailscale | `sensor.system_monitor_processor_temperature` |
| **書房** | 🖥️ Samsung M7 32吋智慧螢幕 | `192.168.31.97` | 區網直連 (Tizen / DLNA) | `media_player.monitor_samsung_m7_32` |
| **書房** | 🍼 Lollipop 嬰兒攝影機 (樺) | `192.168.31.102` (`10:D0:7A:B4:A7:D4`) | go2rtc RTSP 直連 (`554`) | `camera.lollipop_baby_camera` |
| **書房** | 🔊 小愛音箱 mini (小愛同學) | `192.168.31.129` (`7C:49:EB:68:D7:AB`) | Xiaomi Miot 整合 (`lx01`) | `media_player.xiaomi_lx01_d7ab_play_control` |
| **客廳** | 📹 小米智慧攝影機 C400 | `192.168.31.104` | go2rtc 2.5K RTSP 直連 | `camera.chuangmi_039c04_c643_camera_control` |
| **客廳** | 🌡️ 小米電子溫濕度時鐘 | `BLE: A4:C1:38:9D:F5:76` | 藍牙 BLE 連 Pi 4 (`hci0`) | `sensor.miaomiaoce_o2_f576_temperature` |
| **客廳** | 📺 Sony 55吋 4K 智慧電視 (`55X85K`) | `192.168.31.15` | 區網直連 (Android TV) | `media_player.55x85k` |
| **小孩房** | 🔊 Apple HomePod Mini | `192.168.31.229` | HomeKit 中樞 | `media_player.wo_shi` |
| **小孩房** | 💡 米家床頭燈 2 | `192.168.31.143` | 區網直連 + 藍牙網關 | `light.yeelink_bslamp2_2a87_light` |
| **儲藏室** | 🤖 米家掃地機器人 (1代) | `192.168.31.240` | Xiaomi Miot Cloud Bridge | `vacuum.rockrobo_v1_6536_robot_cleaner` |

---

## 🎬 雙攝影機零 CPU 轉碼串流與總覽靜音架構 (`go2rtc`)

1. **客廳：小米智慧攝影機 C400 (`192.168.31.104`, `c400_hd`)**：
   * 原生 2.5K (`2560×1440`) H.265 + AAC 直通 MSE，0% CPU 轉碼負擔。
2. **書房：Lollipop 嬰兒攝影機 - 樺 (`192.168.31.102`, `lollipop`)**：
   * 區網 RTSP 位址：`rtsp://192.168.31.102:554/live/<MD5(cam_setting.objectId)>/ch00_0`
   * 透過 `-c:v copy -bsf:v filter_units=remove_types=0 -c:a copy` 零轉碼剔除韌體 RTP 封包開頭的 `type=0` 空 NAL 單元，解決 MSE 解碼與 `api/frame.jpeg` 快照擷取問題。
3. **`/home/overview` 預覽強制靜音 ✕ Control 視窗一鍵開聲音**：
   * 總覽卡片預覽自動附加 `media=video&muted=1&controls=0`（不拉音軌、強制靜音）。
   * 點擊進入詳細控制視窗或平面圖彈窗時，自動啟用 `<video controls>` 與右上角 **「🔇 點擊開啟現場聲音」** 按鈕。

---

## 🛠️ Antigravity Skill 結構與使用方式

本專案內建符合 Antigravity Customization System 規範的 Skill：

```text
.agents/skills/home-assistant-smart-home/
├── SKILL.md                                  # 主技能說明與標準作業程序 (SOP)
├── references/
│   ├── network-and-iot-inventory.md          # 全屋網路拓撲、Xiaomi BE3600 (RN06) 規格與設備清冊
│   ├── camera-go2rtc-architecture.md         # C400 2.5K 零 CPU 串流、防黑屏閃爍與 /home/overview 靜音架構
│   └── webssh-ttyd-setup.md                  # 樹莓派 4 一鍵 WebSSH (ttyd 7681) 架構與管理指南
└── scripts/
    └── deploy_dashboard.py                   # 自動更新 Lovelace 快取版本 (?v=N) 並重載設定之腳本
```

### 安裝至全域 Antigravity Skills
```bash
cp -r .agents/skills/home-assistant-smart-home ~/.gemini/config/skills/
```


---

## ✨ 近期新增功能與整合

### 1. 舊裝置相容中控面板 ([`config/www/ipad-panel.html`](./config/www/ipad-panel.html))
- 專為 **iPad Air 1 / iPhone 6 Plus（iOS 12.5.7 Safari）** 以純 ES5 語法打造，同時支援電腦與新 iPhone 自動響應式排版。
- **依裝置自動分流串流**：
  - 電腦 / 新 iPhone（支援 MSE）：客廳 C400、書房寶寶樺、客廳 Sony 電視自動走 **MSE 零轉碼直通（0%～2% Pi 4 CPU）**。
  - 舊 iPad Air 1 / iOS 12：自動降級走省電 **MJPEG**（C400 改抓 `subtype=1` 子碼流，CPU 由 186% 降至 **14%**）或 **1 秒雙緩衝快照**。
  - 內建 `visibilitychange` 偵測，鎖螢幕或切背景自動斷流省電。
- 整合全屋溫濕度、Pi 4 / Sony 電視 CPU 與記憶體狀態、床頭燈 2 亮度滑桿、掃地機器人、客廳電視訊息推送、以及客廳音量提醒開關與門檻滑桿。

### 2. 客廳 Sony 55X85K 即時串流與系統監控 ([`scripts/tv_stream_bridge.py`](./scripts/tv_stream_bridge.py))
- 透過 ADB 按需串流（沒人看時 0% 負載，自動清理電視端 `screenrecord`）：
  - `/stream.ts`：**720p H.264 零轉碼直通（`-c:v copy`）**，供 `go2rtc` (`sony_tv`) 走 MSE。
  - `/stream.mjpeg`：**540p 6fps 省電 MJPEG**，供舊 iPad Air 1 (`sony_tv_mjpeg`) 使用。
- `/tv-stats.json` 即時回報 Sony 55X85K 的 **CPU、記憶體、內部儲存空間、連續開機時間、目前前景 App**，並已接入 Home Assistant 5 個 REST 感測器與全屋平面圖 Sony 電視彈窗（`c400-go2rtc.js?v=56`）。
- 支援自訂訊息推送彈窗（`rest_command.tv_custom_popup`）。

### 3. 客廳音量偵測與自動電視彈窗提醒 ([`scripts/living_room_noise.py`](./scripts/living_room_noise.py))
- 僅於 **平日（週一～週五）18:00～22:00** 自動啟動，只拉取 C400 純音軌（`-vn`，約 4% CPU），非時段自動停止（0% CPU）。
- 3 秒移動平均 + 連續超過門檻（`input_number.living_room_noise_threshold`，預設 72 dB）4 秒才觸發客廳電視彈窗提示小聲一點，並附 60 秒冷卻防連環彈窗（[`config/automations.yaml`](./config/automations.yaml)）。

### 4. go2rtc 管理首頁與穩定度優化 ([`go2rtc/www/index.html`](./go2rtc/www/index.html) / [`go2rtc/go2rtc.yaml.example`](./go2rtc/go2rtc.yaml.example))
- `http://192.168.31.212:1984/` 首頁新增「畫質 / 編碼 / 用途」彩色標註。
- 書房 Lollipop 攝影機加入 `-timeout 5000000`（5 秒 RTSP 逾時自動重連），解決斷電復電後串流卡死問題。
