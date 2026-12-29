const TARGET_ENTITY = "camera.chuangmi_039c04_c643_camera_control";
const LOLLIPOP_ENTITY = "camera.lollipop_baby_camera";
const CAMERA_STREAM_MAP = {
  [TARGET_ENTITY]: "c400_hd",
  [LOLLIPOP_ENTITY]: "lollipop",
};

function getStreamUrl(opts = {}) {
  const host = window.location.hostname || "192.168.31.212";
  const params = new URLSearchParams({
    src: opts.src || "c400_hd",
    mode: opts.mode || (opts.src === "laptop_cam" ? "webrtc,mse" : "mse"),
  });
  if (opts.videoOnly) {
    params.set("media", "video");
    params.set("muted", "1");
  } else if (opts.muted) {
    params.set("muted", "1");
  }
  if (opts.controls === false) {
    params.set("controls", "0");
  }
  return `http://${host}:1984/stream.html?${params.toString()}`;
}

// 1. Force hui-picture-entity-card & hui-image for C400 & Lollipop to always use camera_view: "live"
customElements.whenDefined("hui-picture-entity-card").then((CardClass) => {
  const origSetConfig = CardClass.prototype.setConfig;
  CardClass.prototype.setConfig = function (config) {
    const ent = config && (config.entity || config.camera_image);
    if (ent && CAMERA_STREAM_MAP[ent]) {
      config = {
        ...config,
        camera_view: "live",
        aspect_ratio: config.aspect_ratio || "16:9",
        grid_options: config.grid_options || { columns: 6, rows: 3 },
      };
    }
    return origSetConfig.call(this, config);
  };
});

customElements.whenDefined("hui-image").then((ImageClass) => {
  const origUpdated = ImageClass.prototype.updated;
  ImageClass.prototype.updated = function (changedProps) {
    const ent = this.cameraImage || this.entity;
    if (ent && CAMERA_STREAM_MAP[ent] && this.cameraView !== "live") {
      this.cameraView = "live";
    }
    if (origUpdated) {
      return origUpdated.call(this, changedProps);
    }
  };
});

// 2. Patch ha-camera-stream to directly embed go2rtc stream.html for C400 & Lollipop
customElements.whenDefined("ha-camera-stream").then((StreamClass) => {
  const origGetCapabilities = StreamClass.prototype._getCapabilities;
  StreamClass.prototype._getCapabilities = async function () {
    const ent = this.stateObj && this.stateObj.entity_id;
    if (ent && CAMERA_STREAM_MAP[ent]) {
      this._capabilities = { frontend_stream_types: [] };
      return;
    }
    return origGetCapabilities.apply(this, arguments);
  };

  const origGetPosterUrl = StreamClass.prototype._getPosterUrl;
  StreamClass.prototype._getPosterUrl = async function () {
    const ent = this.stateObj && this.stateObj.entity_id;
    if (ent && CAMERA_STREAM_MAP[ent]) {
      return;
    }
    return origGetPosterUrl ? origGetPosterUrl.apply(this, arguments) : undefined;
  };

  const origUpdated = StreamClass.prototype.updated;
  StreamClass.prototype.updated = function (changedProps) {
    if (origUpdated) {
      origUpdated.call(this, changedProps);
    }
    const ent = this.stateObj && this.stateObj.entity_id;
    const streamName = ent && CAMERA_STREAM_MAP[ent];
    if (!streamName) {
      return;
    }
    const root = this.shadowRoot || this.renderRoot;
    if (!root) return;

    this.style.display = "block";
    this.style.width = "100%";
    this.style.height = "100%";
    this.style.aspectRatio = "16 / 9";

    const parent = this.parentElement;
    if (parent && parent.classList && parent.classList.contains("ratio")) {
      this.style.position = "absolute";
      this.style.top = "0";
      this.style.left = "0";
    }

    Array.from(root.children).forEach((el) => {
      if (el.tagName !== "STYLE" && (!el.classList || !el.classList.contains("go2rtc-c400-iframe"))) {
        el.style.display = "none";
      }
    });

    let iframe = root.querySelector("iframe.go2rtc-c400-iframe");
    // Only mute & strip audio on the card preview (!this.controls).
    // When user clicks into the camera control dialog (this.controls === true), enable full controls & audio!
    const isCardPreview = !this.controls;
    const targetSrc = getStreamUrl({
      src: streamName,
      videoOnly: isCardPreview,
      muted: true,
      controls: !isCardPreview,
    });
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.className = "go2rtc-c400-iframe";
      iframe.src = targetSrc;
      iframe.allow = isCardPreview ? "fullscreen" : "autoplay; fullscreen";
      iframe.style.cssText =
        "width:100%;height:100%;min-height:200px;border:0;display:block;background:#000;" +
        (this.controls ? "pointer-events:auto;" : "pointer-events:none;");
      iframe.addEventListener("load", () => {
        this.dispatchEvent(new Event("load"));
      });
      root.appendChild(iframe);
    } else {
      if (iframe.src !== targetSrc) {
        iframe.src = targetSrc;
      }
      iframe.style.pointerEvents = this.controls ? "auto" : "none";
    }
  };
});

// ============================================================================
// 3. Unified Floorplan + Network & IoT Topology Interactive Dashboard Card
// ============================================================================

const DEVICE_CATALOG = {
  wan_internet: {
    id: "wan_internet",
    icon: "🌐",
    name: "網際網路 (Internet / 5G)",
    room: "外部廣域網路 (WAN)",
    ip: "61.230.62.23 (HiNet) • DNS: 168.95.1.1",
    connType: "光纖/電話線 (WAN) + Ping 即時監控",
    model: "Chunghwa Telecom HiNet",
    primaryEntity: "binary_sensor.168_95_1_1",
    description: "中華電信 HiNet 外網連線，透過第一層數據機撥號上網並即時監控 168.95.1.1 外網連通性與延遲，搭配 Tailscale WireGuard P2P 加密隧道提供外網無縫穿透直連。",
    entities: [
      "binary_sensor.168_95_1_1",
      "sensor.168_95_1_1_round_trip_time_average",
      "sensor.system_monitor_ipv4_address_tailscale0",
      "sensor.system_monitor_ipv4_address_wlan0",
      "device_tracker.iphone"
    ]
  },
  iphone_tailscale: {
    id: "iphone_tailscale",
    icon: "📱",
    name: "iPhone (外出遠端連線)",
    room: "行動端 / 遠端穿透",
    ip: "Tailscale: 100.78.218.46",
    connType: "Tailscale P2P 加密隧道",
    model: "Apple iPhone (iPhone19,7)",
    deviceId: "ee70e807b3a7618c010ee3e520d13f46",
    primaryEntity: "device_tracker.private_ble_device_ccbbe6",
    description: "整合樹莓派 4 內建藍牙 BLE (IRK 室內在場與距離偵測) 與 Tailscale WireGuard P2P 加密隧道，在家精準顯示距書房距離，外網 5G 直連家中樹莓派 4。",
    entities: [
      "device_tracker.private_ble_device_ccbbe6",
      "sensor.private_ble_device_ccbbe6_estimated_distance",
      "device_tracker.private_ble_device_2d1e76",
      "sensor.private_ble_device_2d1e76_estimated_distance",
      "device_tracker.private_ble_device_342c35",
      "sensor.private_ble_device_342c35_estimated_distance",
      "device_tracker.iphone",
      "person.wo_de_zhu_bei_jia"
    ]
  },
  cht_modem: {
    id: "cht_modem",
    icon: "📠",
    name: "第一層：中華電信光世代數據機 (Askey RTF8207W)",
    room: "弱電箱 (第一層 NAT)",
    ip: "192.168.1.1 / 24 (HTTPS: 443)",
    connType: "Hop 2: 192.168.1.1 • Ping 即時監控",
    model: "Askey RTF8207W (CHT GPON)",
    primaryEntity: "binary_sensor.192_168_1_1",
    description: "中華電信光世代光纖數據機 (Askey RTF8207W)，負責 HiNet PPPoE 撥號上網與第一層 NAT (192.168.1.0/24)，下方透過實體網路線分別接入孝親房小米 BE3600 (192.168.1.103) 與主臥室 TP-Link_609C (192.168.1.101)。",
    entities: [
      "binary_sensor.192_168_1_1",
      "sensor.192_168_1_1_round_trip_time_average",
      "sensor.miwifi_44_f7_70_70_27_24_wan_ip_address",
      "sensor.tp_link_router_wan_ipv4_address",
      "sensor.system_monitor_ipv4_address_tailscale0"
    ]
  },
  xiaomi_router: {
    id: "xiaomi_router",
    icon: "🛜",
    name: "第二層 A：Xiaomi 路由器 BE3600 (RN06 / Xiaomi_wifi7)",
    room: "孝親房 (次臥)",
    ip: "LAN: 192.168.31.1 • WAN: 192.168.1.103",
    connType: "區網本地 API 即時監控 (MiWiFi)",
    model: "RN06 (xiaomi.router.rn06) • MAC: 44:F7:70:70:27:24",
    deviceId: "a84133e5750822defd8167475a9d7c8c",
    primaryEntity: "sensor.miwifi_44_f7_70_70_27_24_devices",
    description: "Xiaomi 路由器 BE3600 (型號 RN06，韌體 2.0.83)。全屋主力 2.4GHz / 5GHz Wi-Fi 7 區網路由器，已升級為區網本地 API (MiWiFi) 即時監控連線裝置數、WAN 下載/上傳網速、記憶體使用率、Wi-Fi 開關、指示燈與一鍵重啟。",
    entities: [
      "sensor.miwifi_44_f7_70_70_27_24_devices",
      "sensor.miwifi_44_f7_70_70_27_24_devices_5g",
      "sensor.miwifi_44_f7_70_70_27_24_devices_2_4g",
      "sensor.miwifi_44_f7_70_70_27_24_devices_lan",
      "sensor.miwifi_44_f7_70_70_27_24_wan_download_speed",
      "sensor.miwifi_44_f7_70_70_27_24_wan_upload_speed",
      "sensor.miwifi_44_f7_70_70_27_24_memory_usage",
      "sensor.miwifi_44_f7_70_70_27_24_memory_total",
      "sensor.miwifi_44_f7_70_70_27_24_uptime",
      "sensor.miwifi_44_f7_70_70_27_24_wan_ip_address",
      "binary_sensor.miwifi_44_f7_70_70_27_24_wan_link",
      "switch.miwifi_44_f7_70_70_27_24_wifi_guest",
      "switch.miwifi_44_f7_70_70_27_24_wifi_2_4g",
      "light.miwifi_44_f7_70_70_27_24_led",
      "update.miwifi_44_f7_70_70_27_24_firmware_update",
      "button.miwifi_44_f7_70_70_27_24_reboot"
    ]
  },
  pi4_hub: {
    id: "pi4_hub",
    icon: "🍓",
    name: "智慧家庭中樞：樹莓派 4 (Raspberry Pi 4 / 書房)",
    room: "書房 Study / 核心中控",
    ip: "192.168.31.212 • TS: 100.113.142.12",
    connType: "核心中控伺服器",
    model: "Raspberry Pi 4 Model B",
    deviceId: "d477379a0f476cc653d901db9fd87102",
    primaryEntity: "sensor.system_monitor_processor_temperature",
    description: "運行於書房核心工作區，運行 Home Assistant (8123)、go2rtc 2.5K 串流引擎 (1984/8554)、HomeKit Bridge (21063/21064/21065) 與藍牙 BLE 閘道 (hci0)。",
    entities: [
      "sensor.system_monitor_processor_temperature",
      "sensor.system_monitor_processor_use",
      "sensor.system_monitor_memory_usage",
      "sensor.system_monitor_memory_free",
      "sensor.system_monitor_disk_usage",
      "sensor.system_monitor_disk_free",
      "sensor.system_monitor_load_1_min",
      "sensor.system_monitor_ipv4_address_wlan0",
      "sensor.system_monitor_ipv4_address_tailscale0",
      "sensor.system_monitor_uptime"
    ]
  },
  c400_camera: {
    id: "c400_camera",
    icon: "📹",
    name: "小米攝影機 C400 (客廳)",
    room: "客廳 Living",
    ip: "192.168.31.104",
    connType: "go2rtc 直連 (2.5K HD)",
    model: "chuangmi.camera.039c04",
    deviceId: "6cccc6e672072b618af719a2f64ad7f9",
    primaryEntity: "camera.chuangmi_039c04_c643_camera_control",
    description: "客廳主視角 2.5K 超清智慧攝影機，已整合 go2rtc 低延遲串流直連，支援鏡頭休眠遮蔽、移動偵測、微光全彩與夜視控制。",
    entities: [
      "camera.chuangmi_039c04_c643_camera_control",
      "switch.chuangmi_039c04_c643_switch_status",
      "switch.chuangmi_039c04_c643_motion_detection",
      "switch.chuangmi_039c04_c643_glimmer_full_color",
      "switch.chuangmi_039c04_c643_wide_dynamic_range_mode",
      "switch.chuangmi_039c04_c643_time_watermark",
      "light.chuangmi_039c04_c643_indicator_light",
      "select.chuangmi_039c04_c643_night_shot",
      "select.chuangmi_039c04_c643_detection_sensitivity",
      "select.chuangmi_039c04_c643_recording_mode",
      "sensor.chuangmi_039c04_c643_status",
      "sensor.chuangmi_039c04_c643_storage_free_space",
      "sensor.mi_6253308962_message"
    ]
  },
  homepod_mini: {
    id: "homepod_mini",
    icon: "🔊",
    name: "HomePod Mini (小孩房)",
    room: "小孩房",
    ip: "192.168.31.229",
    connType: "HomeKit 中樞",
    model: "Apple HomePod Mini",
    deviceId: "644f76d707573bd40f743ce5ece7a71f",
    primaryEntity: "media_player.wo_shi_wo_shi",
    description: "小孩房智慧音箱暨 Apple HomeKit 家庭中樞，支援音樂播放、音量控制、Siri 語音與全屋廣播。",
    entities: ["media_player.wo_shi_wo_shi", "remote.wo_shi_wo_shi"]
  },
  bedside_lamp: {
    id: "bedside_lamp",
    icon: "💡",
    name: "米家床頭燈 2 (小孩房)",
    room: "小孩房",
    ip: "192.168.31.143",
    connType: "區網直連 + 藍牙網關",
    model: "yeelink.light.bslamp2",
    deviceId: "9545a1bc3603b71eac9d249f758baac6",
    primaryEntity: "light.yeelink_bslamp2_2a87_light",
    description: "小孩房智慧全彩床頭燈，支援無段亮度調節、冷暖色溫切換與 RGB 全彩情境燈光，並已開啟內建 ESP32 小米藍牙網關功能。",
    entities: [
      "light.yeelink_bslamp2_2a87_light",
      "button.yeelink_bslamp2_2a87_toggle"
    ]
  },
  samsung_m7: {
    id: "samsung_m7",
    icon: "🖥️",
    name: "Samsung M7 螢幕 (書房)",
    room: "書房 Study",
    ip: "192.168.31.97",
    connType: "區網直連",
    model: "Samsung M7 32\" (LS32AM700UCXZW)",
    deviceId: "0827c5f834211437310ecb523520b4cb",
    primaryEntity: "media_player.monitor_samsung_m7_32",
    description: "書房 32 吋 4K 智慧聯網螢幕，支援遠端電源開關、音量調整與媒體投放控制（同房間另有 Lollipop 嬰兒攝影機 192.168.31.102 駐點守護）。",
    entities: [
      "media_player.monitor_samsung_m7_32_ls32am700ucxzw",
      "media_player.monitor_samsung_m7_32",
      "remote.monitor_samsung_m7_32_ls32am700ucxzw",
      "camera.lollipop_baby_camera"
    ]
  },
  lollipop_camera: {
    id: "lollipop_camera",
    icon: "🍼",
    name: "Lollipop 嬰兒攝影機 (書房 - 樺)",
    room: "書房 Study",
    ip: "192.168.31.102 (MAC: 10:D0:7A:B4:A7:D4)",
    connType: "go2rtc 直連 + Apple HomeKit (Port 21065)",
    model: "lollipop-basic-162DEC40426A • ID: m3YYPO7gda",
    deviceId: "27b3754f9afed55222e60056f214d214",
    primaryEntity: "camera.lollipop_baby_camera",
    description: "書房智慧嬰兒監視器（寶寶：樺，生日 2025-04-12）。透過 go2rtc 直接拉取區網 192.168.31.102:554 原生 H.264 視訊與 AAC 音訊串流，並已接入 Apple HomeKit (Port 21065 零 CPU 轉碼)，具備哭聲偵測與環境噪音監測 (閾值 80dB)。",
    entities: [
      "camera.lollipop_baby_camera"
    ]
  },
  ble_clock: {
    id: "ble_clock",
    icon: "🌡️",
    name: "小米溫濕度時鐘 (客廳)",
    room: "客廳 Living",
    ip: "BLE: A4:C1:38:9D:F5:76",
    connType: "藍牙連 Pi4 (MiBeacon 解密直連)",
    model: "LYWSD02MMC / miaomiaoce.sensor_ht.o2",
    deviceId: "a938111f9f4127c32a6f233c0214d881",
    primaryEntity: "sensor.miaomiaoce_o2_f576_temperature",
    description: "客廳電子墨水溫濕度時鐘，已透過 32 位元 MiBeacon Bindkey 本地解密廣播與 GATT 特徵值，由樹莓派 4 藍牙即時接收溫度、濕度、電池電量與訊號強度。",
    entities: [
      "sensor.miaomiaoce_o2_f576_temperature",
      "sensor.miaomiaoce_o2_f576_relative_humidity",
      "sensor.miaomiaoce_o2_f576_battery_level",
      "sensor.miaomiaoce_o2_f576_signal_strength"
    ]
  },
  sony_tv: {
    id: "sony_tv",
    icon: "📺",
    name: "Sony 55X85K 電視 (客廳)",
    room: "客廳 Living",
    ip: "192.168.31.15",
    connType: "BRAVIA 區網直連 (Cast + Android TV)",
    model: "SONY KM-55X85K (4K VH21)",
    deviceId: "077f8e09daf4b36e2257bc16089a2194",
    primaryEntity: "media_player.sony_km_55x85k_2",
    description: "客廳 55 吋 4K 120Hz Google TV 智慧電視 (192.168.31.15)，支援電源控制、播放狀態同步、音量控制與遙控器操作。",
    entities: [
      "media_player.sony_km_55x85k_2",
      "media_player.sony_km_55x85k",
      "media_player.sony_km_55x85k_3",
      "remote.sony_km_55x85k",
      "sensor.sony_dian_shi_cpu_shi_yong_lu",
      "sensor.sony_dian_shi_ji_yi_ti_shi_yong_lu",
      "sensor.sony_dian_shi_chu_cun_kong_jian_shi_yong_lu",
      "sensor.sony_dian_shi_lian_xu_kai_ji_shi_jian",
      "sensor.sony_dian_shi_mu_qian_ying_yong_cheng_shi"
    ]
  },
  roborock_vacuum: {
    id: "roborock_vacuum",
    icon: "🤖",
    name: "米家掃地機器人 1代 (儲藏室)",
    room: "儲藏室 Storage",
    ip: "TP-Link_609C (192.168.0.111)",
    connType: "雲端橋接",
    model: "rockrobo.vacuum.v1",
    deviceId: "790059e23c7ab0a1ab980cc5dc6e6585",
    primaryEntity: "vacuum.rockrobo_v1_6536_robot_cleaner",
    description: "跨網段連線於 TP-Link_609C (192.168.0.111)，透過小米雲端與樹莓派同步，支援遠端開始清掃、暫停、返回充電與語音定位。",
    entities: [
      "vacuum.rockrobo_v1_6536_robot_cleaner",
      "sensor.rockrobo_v1_6536_status",
      "sensor.rockrobo_v1_6536_battery_level",
      "sensor.rockrobo_v1_6536_charging_state",
      "button.rockrobo_v1_6536_start_sweep",
      "button.rockrobo_v1_6536_stop_sweeping",
      "button.rockrobo_v1_6536_start_charge",
      "button.rockrobo_v1_6536_identify"
    ]
  },
  xiaoai_mini: {
    id: "xiaoai_mini",
    icon: "🔊",
    name: "小愛音箱 mini (書房)",
    room: "書房 Study",
    ip: "192.168.31.129 (MAC: 7C:49:EB:68:D7:AB)",
    connType: "Xiaomi Miot 區網/雲端整合 (DID: 88793664)",
    model: "xiaomi.wifispeaker.lx01 • 韌體: v1.48.4",
    deviceId: "ba2bf73b34d9e9086b9742084d5e680d",
    primaryEntity: "media_player.xiaomi_lx01_d7ab_play_control",
    description: "書房工作區小愛音箱 mini（小愛同學），支援米家語音助理、TTS 智慧文字語音播報、米家文字指令執行、媒體播放控制、停止鬧鐘與喚醒互動。",
    entities: [
      "media_player.xiaomi_lx01_d7ab_play_control",
      "text.xiaomi_lx01_d7ab_play_text",
      "text.xiaomi_lx01_d7ab_execute_text_directive",
      "button.xiaomi_lx01_d7ab_wake_up",
      "button.xiaomi_lx01_d7ab_play_music",
      "button.xiaomi_lx01_d7ab_stop_alarm",
      "button.xiaomi_lx01_d7ab_info",
      "sensor.xiaomi_lx01_d7ab_conversation"
    ]
  },
  tplink_router: {
    id: "tplink_router",
    icon: "📡",
    name: "TP-Link_609C 路由器 (主臥室)",
    room: "主臥室 Master Bedroom",
    ip: "LAN: 192.168.0.1 • WAN: 192.168.1.101",
    connType: "家中第二台 Wi-Fi 路由器 (HTTPS 即時監控)",
    model: "TP-Link (SSID: TP-Link_609C)",
    primaryEntity: "sensor.tp_link_router_total_clients",
    description: "擺放於主臥室的家中第二台 Wi-Fi 路由器，透過 HTTPS API 即時同步連線裝置數、CPU/RAM 負載與 Wi-Fi 開關，並提供儲藏室米家掃拖機器人 1 代連線。",
    entities: [
      "binary_sensor.master_bedroom_sleeping",
      "sensor.master_bedroom_wifi_activity",
      "sensor.tp_link_router_total_clients",
      "sensor.tp_link_router_total_main_wifi_clients",
      "sensor.tp_link_router_cpu_used",
      "sensor.tp_link_router_memory_used",
      "sensor.tp_link_router_wan_ipv4_address",
      "sensor.tp_link_router_port_0_link_speed",
      "switch.tp_link_router_wifi_2_4g",
      "switch.tp_link_router_wifi_5g",
      "switch.tp_link_router_guest_wifi_2_4g",
      "button.tp_link_router_reboot"
    ]
  },
  // Architectural Rooms & Legend Modals
  room_master: {
    id: "room_master",
    icon: "🛏️",
    name: "主臥室 (Master Bedroom)",
    room: "右上主臥區",
    ip: "床鋪尺寸: 180 × 188 cm • 第二台 Wi-Fi: TP-Link_609C",
    connType: "空間與網路配置",
    model: "成馨空間設計 · 御美學",
    primaryEntity: "sensor.miaomiaoce_o2_f576_temperature",
    description: "主臥室配置雙人加大床位 (180×188cm)、整排系統衣櫃、床頭 110V 電源插座組，並擺放家中第二台 Wi-Fi 路由器 TP-Link_609C (192.168.0.x)。",
    entities: [
      "sensor.miaomiaoce_o2_f576_temperature",
      "sensor.miaomiaoce_o2_f576_relative_humidity"
    ]
  },
  room_kitchen: {
    id: "room_kitchen",
    icon: "🍳",
    name: "廚房區 (Kitchen)",
    room: "左中下廚具區",
    ip: "配置專用迴路插座",
    connType: "空間與水電配置",
    model: "成馨空間設計 · 御美學",
    primaryEntity: "vacuum.rockrobo_v1_6536_robot_cleaner",
    description: "廚房與家電櫃區域，配置電器櫃專用插座與流理台動線，鄰接餐廳與儲藏室（掃地機器人駐點）。",
    entities: [
      "vacuum.rockrobo_v1_6536_robot_cleaner",
      "sensor.rockrobo_v1_6536_battery_level"
    ]
  },
  room_bath_guest: {
    id: "room_bath_guest",
    icon: "🚿",
    name: "客用衛浴 (Guest Bathroom)",
    room: "中上左衛浴區",
    ip: "乾濕分離配置",
    connType: "空間與水電配置",
    model: "成馨空間設計 · 御美學",
    primaryEntity: "sensor.miaomiaoce_o2_f576_relative_humidity",
    description: "客用衛浴空間，位於小孩房與主衛浴之間，配置防水插座與排風迴路。",
    entities: [
      "sensor.miaomiaoce_o2_f576_relative_humidity",
      "sensor.miaomiaoce_o2_f576_temperature"
    ]
  },
  room_bath_master: {
    id: "room_bath_master",
    icon: "🛁",
    name: "主臥衛浴 (Master Bathroom)",
    room: "中上右衛浴區",
    ip: "主臥專屬衛浴",
    connType: "空間與水電配置",
    model: "成馨空間設計 · 御美學",
    primaryEntity: "sensor.miaomiaoce_o2_f576_relative_humidity",
    description: "主臥室附屬衛浴與更衣動線區，配備獨立換氣與防水電源迴路。",
    entities: [
      "sensor.miaomiaoce_o2_f576_relative_humidity",
      "sensor.miaomiaoce_o2_f576_temperature"
    ]
  },
  room_hallway: {
    id: "room_hallway",
    icon: "🚪",
    name: "玄關與中央走廊 (Entrance & Hallway)",
    room: "中央動線軸",
    ip: "全屋動線核心",
    connType: "空間與水電配置",
    model: "成馨空間設計 · 御美學",
    primaryEntity: "camera.chuangmi_039c04_c643_camera_control",
    description: "大門入口玄關與中央走廊，串聯小孩房、孝親房、書房與客餐廳，受客廳 C400 智慧攝影機移動偵測守護。",
    entities: [
      "camera.chuangmi_039c04_c643_camera_control",
      "switch.chuangmi_039c04_c643_motion_detection",
      "sensor.mi_6253308962_message"
    ]
  },
  legend_outlets: {
    id: "legend_outlets",
    icon: "⚡",
    name: "全屋水電 ✕ 弱電圖例說明",
    room: "建築工程圖例",
    ip: "110V / 220V / CAT.6 / TV",
    connType: "成馨空間設計圖號",
    model: "Electrical & Weak-Current Legend",
    primaryEntity: "sensor.miwifi_44_f7_70_70_27_24_devices",
    description: "平面圖上標示之水電與弱電工程圖號：🔵 C 為電腦網路插座 (CAT.6)、🟠 Φ 為 110V/220V 電源插座、🟣 TV 為電視同軸插座、🟢 TEL 為電話弱電插座。",
    entities: [
      "sensor.miwifi_44_f7_70_70_27_24_devices",
      "sensor.system_monitor_ipv4_address_wlan0"
    ]
  }
};

class IotFloorplanTopologyCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._config = {};
    this._selectedDevice = null;
    this._hoveredDevice = null;
    this._viewMode = "split";
    this._initialized = false;
    this._lastModalStateSig = "";
    this._webSshOpen = false;
    this._abortController = null;
  }

  disconnectedCallback() {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
  }

  _getModalStateSig(devKey) {
    const dev = (window.__IOT_DEVICE_CATALOG || DEVICE_CATALOG)[devKey];
    if (!dev || !this._hass || !this._hass.states) return "";
    return dev.entities
      .map((eid) => {
        const s = this._hass.states[eid];
        if (!s) return `${eid}:null`;
        const bri = s.attributes?.brightness || "";
        return `${eid}:${s.state}:${bri}`;
      })
      .join("|");
  }

  setConfig(config) {
    this._config = config || {};
    try {
      if (!this._initialized) {
        this._renderSkeleton();
        this._loadFloorplanSvg();
        this._initialized = true;
      }
    } catch (e) {
      console.error("[iot-floorplan-topology-card] setConfig error:", e);
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._renderSkeleton();
      this._loadFloorplanSvg();
      this._initialized = true;
    }
    this._updateFloorplanStates();
    this._updateTopologyBadges();
    if (this._selectedDevice) {
      const sig = this._getModalStateSig(this._selectedDevice);
      if (sig !== this._lastModalStateSig) {
        this._lastModalStateSig = sig;
        this._renderModalContent(this._selectedDevice);
      }
    }
  }

  getCardSize() {
    return 12;
  }

  _fireMoreInfo(entityId) {
    if (!entityId) return;
    const ev = new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    });
    const haRoot = document.querySelector("home-assistant");
    if (haRoot) {
      haRoot.dispatchEvent(ev);
    } else {
      this.dispatchEvent(ev);
    }
  }

  _callService(domain, service, data) {
    if (!this._hass) return;
    this._hass.callService(domain, service, data);
  }

  _getState(entityId, fallback = "--") {
    if (!this._hass || !this._hass.states || !this._hass.states[entityId]) {
      return fallback;
    }
    return this._hass.states[entityId].state;
  }

  _getAttr(entityId, attr, fallback = "") {
    if (!this._hass || !this._hass.states || !this._hass.states[entityId]) {
      return fallback;
    }
    const val = this._hass.states[entityId].attributes?.[attr];
    return val !== undefined ? val : fallback;
  }

  _formatEntityValue(eid, st, unit) {
    if (eid.startsWith("button.")) {
      return "🔘 點擊觸發";
    }
    if (eid === "sensor.chuangmi_039c04_c643_storage_free_space") {
      const kb = parseFloat(st);
      if (!isNaN(kb)) {
        return kb >= 1048576
          ? `${(kb / 1048576).toFixed(2)} GB`
          : `${(kb / 1024).toFixed(1)} MB`;
      }
    }
    if (eid === "sensor.system_monitor_uptime" && st && st.includes("T")) {
      try {
        const bootDate = new Date(st);
        const diffSec = Math.max(0, Math.floor((Date.now() - bootDate.getTime()) / 1000));
        const days = Math.floor(diffSec / 86400);
        const hrs = Math.floor((diffSec % 86400) / 3600);
        const mins = Math.floor((diffSec % 3600) / 60);
        return `已連續運作 ${days > 0 ? days + "天 " : ""}${hrs}小時 ${mins}分`;
      } catch (e) {
        return st;
      }
    }
    const stateLabels = {
      on: "開啟 (on)",
      off: "關閉 (off)",
      playing: "播放中 (playing)",
      paused: "已暫停 (paused)",
      idle: "待機 (idle)",
      standby: "待命 (standby)",
      streaming: "串流中 (streaming)",
      docked: "充電座待命 (docked)",
      charging: "充電中 (charging)",
      cleaning: "清掃中 (cleaning)",
      returning: "回充中 (returning)",
      home: "在家 (home)",
      not_home: "外出中 (not_home)",
      normal: "正常 (normal)",
      unavailable: "離線 (unavailable)",
      unknown: "待命"
    };
    if (stateLabels[st]) {
      return stateLabels[st];
    }
    return `${st}${unit ? " " + unit : ""}`;
  }

  async _loadFloorplanSvg() {
    try {
      const [svgRes, cssRes] = await Promise.all([
        fetch("/local/floorplan/floorplan.svg?v=52", { cache: "no-cache" }),
        fetch("/local/floorplan/floorplan.css?v=52", { cache: "no-cache" }),
      ]);
      const svgText = await svgRes.text();
      const cssText = await cssRes.text();

      const styleEl = this.shadowRoot.getElementById("fp-dynamic-css");
      if (styleEl) styleEl.textContent = cssText;

      const fpContainer = this.shadowRoot.getElementById("fp-svg-container");
      if (fpContainer) {
        fpContainer.innerHTML = svgText;
        this._bindFloorplanEvents(fpContainer);
        this._updateFloorplanStates();
      }
    } catch (e) {
      console.error("Failed to load floorplan SVG/CSS:", e);
    }
  }

  _bindFloorplanEvents(fpContainer) {
    const svg = fpContainer.querySelector("svg");
    if (!svg) return;

    if (this._abortController) {
      this._abortController.abort();
    }
    this._abortController = new AbortController();
    const { signal } = this._abortController;

    const interactiveEls = svg.querySelectorAll("[data-device]");
    interactiveEls.forEach((el) => {
      const devKey = el.getAttribute("data-device");
      el.style.cursor = "pointer";

      el.addEventListener("mouseenter", () => {
        this._setHoverDevice(devKey);
      }, { signal });
      el.addEventListener("mouseleave", () => {
        this._setHoverDevice(null);
      }, { signal });
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._openDeviceModal(devKey);
      }, { signal });
    });

    // 解決 ISSUE #102: 觸控/點擊空白處重置高亮，杜絕行動端 Sticky Hover 黏滯
    svg.addEventListener("click", (ev) => {
      if (!ev.target.closest("[data-device]")) {
        this._setHoverDevice(null);
      }
    }, { signal });

    svg.addEventListener("mouseleave", () => {
      this._setHoverDevice(null);
    }, { signal });

    fpContainer.addEventListener("pointerdown", (ev) => {
      if (!ev.target.closest("[data-device]")) {
        this._setHoverDevice(null);
      }
    }, { signal });
  }

  _setHoverDevice(devKey) {
    this._hoveredDevice = devKey;
    const fpContainer = this.shadowRoot.getElementById("fp-svg-container");
    if (fpContainer) {
      fpContainer.querySelectorAll(".topology-highlight-room").forEach((el) =>
        el.classList.remove("topology-highlight-room")
      );
      fpContainer.querySelectorAll(".topology-highlight-entity").forEach((el) =>
        el.classList.remove("topology-highlight-entity")
      );
      if (devKey) {
        const roomMap = {
          bedside_lamp: "area.bedroom_northwest",
          homepod_mini: "area.bedroom_northwest",
          xiaomi_router: "area.bedroom_southwest",
          pi4_hub: "area.study_room",
          c400_camera: "area.living_dining",
          ble_clock: "area.living_dining",
          sony_tv: "area.living_dining",
          samsung_m7: "area.study_room",
          lollipop_camera: "area.study_room",
          roborock_vacuum: "area.storage",
          xiaoai_mini: "area.study_room",
          tplink_router: "area.bedroom_master",
          room_master: "area.bedroom_master",
          room_kitchen: "area.kitchen",
          room_bath_guest: "area.bathroom_guest",
          room_bath_master: "area.bathroom_master",
          room_hallway: "area.hallway",
        };
        const roomId = roomMap[devKey];
        if (roomId) {
          const roomEl = fpContainer.querySelector(`[id="${roomId}"]`);
          if (roomEl) roomEl.classList.add("topology-highlight-room");
        }
        fpContainer.querySelectorAll(`[data-device="${devKey}"]`).forEach((el) => {
          if (!el.classList.contains("ha-room")) {
            el.classList.add("topology-highlight-entity");
          }
        });
      }
    }

    this.shadowRoot.querySelectorAll(".topo-node[data-device]").forEach((node) => {
      if (devKey && node.getAttribute("data-device") === devKey) {
        node.classList.add("topo-node-active");
      } else {
        node.classList.remove("topo-node-active");
      }
    });
  }

  _updateFloorplanStates() {
    if (!this._hass) return;
    const fpContainer = this.shadowRoot.getElementById("fp-svg-container");
    if (!fpContainer) return;
    const svg = fpContainer.querySelector("svg");
    if (!svg) return;

    // 解決 ISSUE #101: 建立嚴格雙向別名映射表，確保 WebSocket 與 SVG 狀態 100% 同步
    const ID_ALIASES = {
      "media_player.sony_km_55x85k_2": ["media_player.sony_km_55x85k_2", "media_player.sony_55x85k"],
      "media_player.monitor_samsung_m7_32": ["media_player.monitor_samsung_m7_32", "media_player.samsung_m7"],
      "media_player.xiaomi_lx01_d7ab_play_control": ["media_player.xiaomi_lx01_d7ab_play_control", "media_player.xiaoai_mini_study"],
      "vacuum.rockrobo_v1_6536_robot_cleaner": ["vacuum.rockrobo_v1_6536_robot_cleaner", "vacuum.xiaomi_vacuum_v1"],
      "sensor.rockrobo_v1_6536_battery_level": ["sensor.rockrobo_v1_6536_battery_level", "svg-vacuum-battery"],
      "camera.chuangmi_039c04_c643_camera_control": ["camera.chuangmi_039c04_c643_camera_control", "camera.c400_camera_stream"],
      "camera.lollipop_baby_camera": ["camera.lollipop_baby_camera", "camera.study_lollipop_stream"],
      "media_player.wo_shi_wo_shi": ["media_player.wo_shi_wo_shi", "media_player.homepod_mini_xiao_hai_fang"]
    };

    const getSvgEl = (id) => {
      let el = svg.getElementById(id);
      if (el) return el;
      const aliases = ID_ALIASES[id];
      if (aliases) {
        for (const alias of aliases) {
          el = svg.getElementById(alias);
          if (el) return el;
        }
      }
      return null;
    };

    const setElClass = (id, clsList, removePrefix = []) => {
      const el = getSvgEl(id);
      if (!el) return;
      removePrefix.forEach((p) => {
        Array.from(el.classList).forEach((c) => {
          if (c.startsWith(p)) el.classList.remove(c);
        });
      });
      if (clsList) el.classList.add(clsList);
    };

    const setElText = (id, text) => {
      const el = getSvgEl(id);
      if (el) el.textContent = text;
    };

    // 1. Bedside lamp (light.yeelink_bslamp2_2a87_light) — 含 available: false 離線灰階偵測
    const lampState = this._getState("light.yeelink_bslamp2_2a87_light", "off");
    const lampAvail = this._getAttr("button.yeelink_bslamp2_2a87_info", "available", true);
    const lampErr = String(this._getAttr("button.yeelink_bslamp2_2a87_info", "miot_error", "") || "").toLowerCase();
    const lampOffline =
      ["unavailable", "unknown"].includes(lampState) ||
      lampAvail === false ||
      lampErr.includes("unable to discover") ||
      lampErr.includes("no response") ||
      lampErr.includes("offline");

    if (lampOffline) {
      setElClass("light.yeelink_bslamp2_2a87_light", "entity-unavailable", ["light-icon-"]);
      setElClass("area.bedroom_northwest", "room-light-off", ["room-light-"]);
    } else {
      setElClass(
        "light.yeelink_bslamp2_2a87_light",
        lampState === "on" ? "light-icon-on" : "light-icon-off",
        ["light-icon-", "entity-unavailable"]
      );
      setElClass(
        "area.bedroom_northwest",
        lampState === "on" ? "room-light-on" : "room-light-off",
        ["room-light-"]
      );
    }

    // 2. Temperature & Humidity
    const tempStr = this._getState("sensor.miaomiaoce_o2_f576_temperature", "NaN");
    const tempRaw = parseFloat(tempStr);
    if (!isNaN(tempRaw)) {
      setElText("sensor.miaomiaoce_o2_f576_temperature", `${tempRaw.toFixed(1)}°C`);
      const tCls =
        tempRaw < 21 ? "temp-cold" : tempRaw <= 25.5 ? "temp-comfortable" : tempRaw <= 28 ? "temp-warm" : "temp-hot";
      setElClass("sensor.miaomiaoce_o2_f576_temperature", tCls, ["temp-"]);
      const roomTempCls =
        tempRaw < 21 ? "room-temp-cold" : tempRaw <= 25.5 ? "room-temp-comfortable" : tempRaw <= 28 ? "room-temp-warm" : "room-temp-hot";
      setElClass("area.living_dining", roomTempCls, ["room-temp-"]);
    } else {
      setElText("sensor.miaomiaoce_o2_f576_temperature", "待機");
    }

    const humiStr = this._getState("sensor.miaomiaoce_o2_f576_relative_humidity", "NaN");
    const humiRaw = parseFloat(humiStr);
    if (!isNaN(humiRaw)) {
      setElText("sensor.miaomiaoce_o2_f576_relative_humidity", `${Math.round(humiRaw)}%`);
    } else {
      setElText("sensor.miaomiaoce_o2_f576_relative_humidity", "BLE");
    }

    // 2b. Routers & Pi4 live status on SVG
    const miDevLocal = this._getState("sensor.miwifi_44_f7_70_70_27_24_devices", "--");
    const devCount = !["--", "unavailable", "unknown"].includes(miDevLocal)
      ? miDevLocal
      : this._getState("sensor.xiaomi_rn06_2724_connected_device_number", "--");
    setElText("svg-router-status", `31.1 • ${devCount}台`);

    const tpCount = this._getState("sensor.tp_link_router_total_clients", "--");
    const mbSleep = this._getState("binary_sensor.master_bedroom_sleeping", "off") === "on";
    const mbIdleFp = parseInt(this._getAttr("sensor.master_bedroom_wifi_activity", "idle_minutes", 0), 10) || 0;
    const mbShortLabel = mbSleep ? "🌙就寢" : (mbIdleFp >= 3 ? `💤靜止${mbIdleFp}分` : "👀活動");
    setElText("svg-tplink-status", `0.1 • ${tpCount}台 • ${mbShortLabel}`);

    const cpuTemp = this._getState("sensor.system_monitor_processor_temperature", "--");
    const cpuUse = this._getState("sensor.system_monitor_processor_use", "--");
    if (cpuTemp !== "--") {
      setElText("svg-pi4-status", `${Math.round(parseFloat(cpuTemp) || 0)}°C • ${cpuUse}%`);
    }

    // 3. C400 Camera & Motion
    const camSwitch = this._getState("switch.chuangmi_039c04_c643_switch_status", "on");
    setElClass(
      "camera.chuangmi_039c04_c643_camera_control",
      camSwitch === "on" ? "camera-on" : "camera-off",
      ["camera-"]
    );
    const fovEl = svg.getElementById("camera-fov-cone") || svg.getElementById("c400-iso-fov");
    if (fovEl) fovEl.style.opacity = camSwitch === "on" ? "1" : "0.15";

    const motionState = this._getState("switch.chuangmi_039c04_c643_motion_detection", "off");
    setElClass(
      "switch.chuangmi_039c04_c643_motion_detection",
      motionState === "on" ? "cam-motion-on" : "cam-motion-off",
      ["cam-motion-"]
    );

    // 4. Vacuum
    const vacState = this._getState("vacuum.rockrobo_v1_6536_robot_cleaner", "docked");
    const vacClsMap = {
      cleaning: "vacuum-cleaning",
      returning: "vacuum-returning",
      docked: "vacuum-docked",
      error: "vacuum-error"
    };
    setElClass("vacuum.rockrobo_v1_6536_robot_cleaner", vacClsMap[vacState] || "vacuum-docked", ["vacuum-"]);
    setElClass("area.storage", vacState === "cleaning" ? "room-vacuum-active" : "", ["room-vacuum-"]);

    const batRaw = parseFloat(this._getState("sensor.rockrobo_v1_6536_battery_level", "NaN"));
    setElText("sensor.rockrobo_v1_6536_battery_level", `🔋${isNaN(batRaw) ? "--" : Math.round(batRaw)}%`);

    // 5. Samsung M7
    const m7State1 = this._getState("media_player.monitor_samsung_m7_32", "off");
    const m7State2 = this._getState("media_player.monitor_samsung_m7_32_ls32am700ucxzw", "off");
    const m7Active = !["off", "standby", "unavailable", "unknown"].includes(m7State1) || m7State2 === "on";
    setElClass("media_player.monitor_samsung_m7_32", m7Active ? "media-on" : "media-off", ["media-"]);
    setElClass("area.study_room", m7Active ? "room-media-on" : "", ["room-media-"]);

    // 6. Sony 55X85K TV
    const tvState1 = this._getState("media_player.sony_km_55x85k_2", "off");
    const tvState2 = this._getState("media_player.sony_km_55x85k", "off");
    const tvActive = !["off", "standby", "unavailable", "unknown"].includes(tvState1) || tvState2 === "on";
    setElClass("media_player.sony_km_55x85k_2", tvActive ? "media-on" : "media-off", ["media-"]);

    // 7. HomePod Mini
    const hpState = this._getState("media_player.wo_shi_wo_shi", "off");
    const hpActive = !["off", "standby", "unavailable", "unknown"].includes(hpState);
    setElClass("media_player.wo_shi_wo_shi", hpActive ? "media-on" : "media-off", ["media-"]);

    // 8. XiaoAi Mini (Master Bedroom)
    const xaState = this._getState("media_player.xiaomi_lx01_d7ab_play_control", "off");
    const xaVolErr = String(this._getAttr("media_player.xiaomi_lx01_d7ab_play_control", "speaker.volume.error", ""));
    const xaPlayErr = String(this._getAttr("media_player.xiaomi_lx01_d7ab_play_control", "play_control.playing_state.error", ""));
    const xaOffline = ["unavailable", "unknown", "off"].includes(xaState) || xaVolErr.includes("offline") || xaPlayErr.includes("offline");

    if (xaOffline) {
      setElClass("media_player.xiaomi_lx01_d7ab_play_control", "entity-unavailable", ["xiaoai-"]);
    } else {
      setElClass("media_player.xiaomi_lx01_d7ab_play_control", xaState === "playing" ? "xiaoai-playing" : "", ["xiaoai-", "entity-unavailable"]);
    }

    // 8. Lollipop Baby Camera (Study)
    setElClass("camera.lollipop_baby_camera", "camera-on", ["camera-"]);
  }

  _updateTopologyBadges() {
    if (!this._hass) return;
    const setBadge = (id, html, cls = "") => {
      const el = this.shadowRoot.getElementById(id);
      if (!el) return;
      el.innerHTML = html;
      if (cls) el.className = `status-pill ${cls}`;
    };

    const wanOnline = this._getState("binary_sensor.168_95_1_1", "on") === "on";
    const wanRttRaw = parseFloat(this._getState("sensor.168_95_1_1_round_trip_time_average", "NaN"));
    const wanRttText = !isNaN(wanRttRaw) ? ` • ${wanRttRaw.toFixed(1)}ms` : "";
    setBadge(
      "badge-wan-internet",
      wanOnline ? `🟢 HiNet${wanRttText}` : "🔴 外網斷線",
      wanOnline ? "pill-emerald" : "pill-muted"
    );

    const chtOnline = this._getState("binary_sensor.192_168_1_1", "on") === "on";
    const chtRttRaw = parseFloat(this._getState("sensor.192_168_1_1_round_trip_time_average", "NaN"));
    const chtRttText = !isNaN(chtRttRaw) ? ` • ${chtRttRaw.toFixed(1)}ms` : "";
    setBadge(
      "badge-cht-modem",
      chtOnline ? `🟢 192.168.1.1${chtRttText}` : "🔴 192.168.1.1 離線",
      chtOnline ? "pill-amber" : "pill-muted"
    );

    const miDevLocal = this._getState("sensor.miwifi_44_f7_70_70_27_24_devices", "--");
    const devCount = !["--", "unavailable", "unknown"].includes(miDevLocal)
      ? miDevLocal
      : this._getState("sensor.xiaomi_rn06_2724_connected_device_number", "--");
    const miDlRaw = parseFloat(this._getState("sensor.miwifi_44_f7_70_70_27_24_wan_download_speed", "NaN"));
    const miMemRaw = parseFloat(this._getState("sensor.miwifi_44_f7_70_70_27_24_memory_usage", "NaN"));
    const miDlText = !isNaN(miDlRaw) ? `↓${miDlRaw >= 10 ? miDlRaw.toFixed(0) : miDlRaw.toFixed(1)}M` : "";
    const miMemText = !isNaN(miMemRaw) ? `RAM ${Math.round(miMemRaw)}%` : "";
    const miExtras = [miDlText, miMemText].filter(Boolean).join(" • ");
    setBadge(
      "badge-xiaomi-router",
      `31.1 • ${devCount}台${miExtras ? " • " + miExtras : ""}`,
      "pill-blue"
    );

    const tpCount = this._getState("sensor.tp_link_router_total_clients", "--");
    const tpCpu = this._getState("sensor.tp_link_router_cpu_used", "--");
    const tpCpuShort = tpCpu !== "--" ? `${Math.round(parseFloat(tpCpu) || 0)}%` : "--";
    const mbSleep = this._getState("binary_sensor.master_bedroom_sleeping", "off") === "on";
    const mbIdleTp = parseInt(this._getAttr("sensor.master_bedroom_wifi_activity", "idle_minutes", 0), 10) || 0;
    const mbBadgeLabel = mbSleep ? "🌙就寢" : (mbIdleTp >= 3 ? `💤靜止${mbIdleTp}分` : "👀活動");
    setBadge("badge-tplink-router", `0.1 • ${tpCount}台 • CPU ${tpCpuShort} • ${mbBadgeLabel}`, "pill-blue");

    // iPhone & iPad BLE Presence & Estimated Distance (元 & 樺 & 元平板)
    const bleTrack = this._getState("device_tracker.private_ble_device_ccbbe6", "not_home");
    const bleDistRaw = parseFloat(this._getState("sensor.private_ble_device_ccbbe6_estimated_distance", "NaN"));
    const bleHome = bleTrack === "home";
    const distText = !isNaN(bleDistRaw) ? `${bleDistRaw.toFixed(1)}m` : "--";

    const huaTrack = this._getState("device_tracker.private_ble_device_2d1e76", "not_home");
    const huaDistRaw = parseFloat(this._getState("sensor.private_ble_device_2d1e76_estimated_distance", "NaN"));
    const huaHome = huaTrack === "home";
    const huaDistText = !isNaN(huaDistRaw) ? `${huaDistRaw.toFixed(1)}m` : "--";

    const ipadTrack = this._getState("device_tracker.private_ble_device_342c35", "not_home");
    const ipadDistRaw = parseFloat(this._getState("sensor.private_ble_device_342c35_estimated_distance", "NaN"));
    const ipadHome = ipadTrack === "home";
    const ipadDistText = !isNaN(ipadDistRaw) ? `${ipadDistRaw.toFixed(1)}m` : "--";

    const anyHome = bleHome || huaHome || ipadHome;
    const topoBleSummary = [
      bleHome ? `元 ${distText}` : "元 離家",
      huaHome ? `樺 ${huaDistText}` : "樺 離家",
      ipadHome ? `平板 ${ipadDistText}` : "平板 離家",
    ].join(" • ");
    setBadge(
      "badge-iphone-ble",
      `${anyHome ? "🟢" : "⚪"} ${topoBleSummary}`,
      anyHome ? "pill-emerald" : "pill-muted"
    );

    const fpBle = this.shadowRoot.getElementById("fp-ble-badge");
    if (fpBle) {
      fpBle.textContent = `📱 ${bleHome ? `元 ${distText}` : "元 離家"} | ${huaHome ? `樺 ${huaDistText}` : "樺 離家"} | ${ipadHome ? `平板 ${ipadDistText}` : "平板 離家"}`;
      fpBle.style.borderColor = anyHome ? "rgba(52, 211, 153, 0.55)" : "rgba(148, 163, 184, 0.3)";
      fpBle.style.color = anyHome ? "#6ee7b7" : "#94a3b8";
    }

    const cpuTemp = this._getState("sensor.system_monitor_processor_temperature", "--");
    const cpuUse = this._getState("sensor.system_monitor_processor_use", "--");
    const memUse = this._getState("sensor.system_monitor_memory_usage", "--");
    setBadge("badge-pi4", `CPU ${cpuUse}% • ${cpuTemp}°C • RAM ${memUse}%`, "pill-emerald");

    const c400Power = this._getState("switch.chuangmi_039c04_c643_switch_status", "on");
    setBadge(
      "badge-c400",
      c400Power === "on" ? "🟢 go2rtc 直連 (串流中)" : "⚪ 鏡頭休眠中",
      c400Power === "on" ? "pill-emerald" : "pill-muted"
    );

    const hpState = this._getState("media_player.wo_shi_wo_shi", "off");
    setBadge(
      "badge-homepod",
      hpState === "playing" ? "🎵 播放中 • HomeKit 中樞" : "🟢 HomeKit 中樞",
      "pill-emerald"
    );

    const lampState = this._getState("light.yeelink_bslamp2_2a87_light", "off");
    const lampAvail = this._getAttr("button.yeelink_bslamp2_2a87_info", "available", true);
    const lampErr = String(this._getAttr("button.yeelink_bslamp2_2a87_info", "miot_error", "") || "").toLowerCase();
    const lampOffline =
      ["unavailable", "unknown"].includes(lampState) ||
      lampAvail === false ||
      lampErr.includes("unable to discover") ||
      lampErr.includes("no response") ||
      lampErr.includes("offline");

    if (lampOffline) {
      setBadge("badge-lamp", "🔴 離線 (無回應)", "pill-muted");
    } else {
      setBadge(
        "badge-lamp",
        lampState === "on" ? "🟡 已開啟 (點擊調光)" : "⚪ 已關閉 (區網直連)",
        lampState === "on" ? "pill-amber" : "pill-emerald"
      );
    }

    const m7State = this._getState("media_player.monitor_samsung_m7_32_ls32am700ucxzw", "off");
    setBadge(
      "badge-m7",
      m7State === "on" ? "🟢 螢幕開啟 • 區網直連" : "⚪ 待機 • 區網直連",
      m7State === "on" ? "pill-emerald" : "pill-muted"
    );

    const t = this._getState("sensor.miaomiaoce_o2_f576_temperature", "unavailable");
    const h = this._getState("sensor.miaomiaoce_o2_f576_relative_humidity", "unavailable");
    const b = this._getState("sensor.miaomiaoce_o2_f576_battery_level", "100");
    const bleText =
      t !== "unavailable" && t !== "unknown"
        ? `🌡️ ${t}°C • 💧 ${h}% • 🔋${b}%`
        : "藍牙連 Pi4 (廣播休眠)";
    setBadge("badge-ble", bleText, "pill-emerald");

    const tvState2 = this._getState("media_player.sony_km_55x85k_2", "off");
    const tvState1 = this._getState("media_player.sony_km_55x85k", "off");
    const tvOn = tvState2 === "playing" || tvState2 === "on" || tvState1 === "on";
    setBadge(
      "badge-sony-tv",
      tvOn ? `🟢 電視開啟 (${tvState2 === "playing" ? "播放中" : "已連線"})` : "⚪ 電視待機中",
      tvOn ? "pill-emerald" : "pill-amber"
    );

    setBadge("badge-lollipop", "🟢 go2rtc 直連 (串流中)", "pill-emerald");

    const xaState = this._getState("media_player.xiaomi_lx01_d7ab_play_control", "off");
    const xaVolErr = String(this._getAttr("media_player.xiaomi_lx01_d7ab_play_control", "speaker.volume.error", ""));
    const xaPlayErr = String(this._getAttr("media_player.xiaomi_lx01_d7ab_play_control", "play_control.playing_state.error", ""));
    const xaOffline = ["unavailable", "unknown", "off"].includes(xaState) || xaVolErr.includes("offline") || xaPlayErr.includes("offline");

    if (xaOffline) {
      setBadge("badge-xiaoai", "⚪ 離線待機 (已斷電)", "pill-muted");
    } else {
      const xaVol = Math.round((parseFloat(this._getAttr("media_player.xiaomi_lx01_d7ab_play_control", "volume_level", 0.36)) || 0.36) * 100);
      setBadge(
        "badge-xiaoai",
        xaState === "playing" ? `🎵 播放中 • 音量 ${xaVol}%` : `🟢 在線 • 音量 ${xaVol}%`,
        xaState === "playing" ? "pill-emerald" : "pill-amber"
      );
    }

    const vacBat = this._getState("sensor.rockrobo_v1_6536_battery_level", "100");
    const vacStatus = this._getState("vacuum.rockrobo_v1_6536_robot_cleaner", "docked");
    const vacMap = { cleaning: "清掃中", docked: "充電待命", returning: "回充中", idle: "待機", paused: "已暫停" };
    setBadge(
      "badge-vacuum",
      `🔋${Math.round(parseFloat(vacBat) || 100)}% • ${vacMap[vacStatus] || vacStatus} (雲端橋接)`,
      vacStatus === "cleaning" ? "pill-emerald" : "pill-blue"
    );
  }

  _openDeviceModal(devKey, autoOpenSsh = false) {
    const dev = (window.__IOT_DEVICE_CATALOG || DEVICE_CATALOG)[devKey];
    if (!dev) return;
    if (this._selectedDevice !== devKey) {
      this._webSshOpen = false;
    }
    if (autoOpenSsh) {
      this._webSshOpen = true;
    }
    this._selectedDevice = devKey;
    this._lastModalStateSig = this._getModalStateSig(devKey);
    const backdrop = this.shadowRoot.getElementById("device-modal-backdrop");
    if (backdrop) {
      backdrop.classList.add("open");
      this._renderModalContent(devKey);
    }
  }

  _closeDeviceModal() {
    this._selectedDevice = null;
    this._lastModalStateSig = "";
    this._webSshOpen = false;
    const backdrop = this.shadowRoot.getElementById("device-modal-backdrop");
    if (backdrop) {
      backdrop.classList.remove("open");
    }
    const bodyEl = this.shadowRoot.getElementById("modal-dynamic-body");
    if (bodyEl) {
      bodyEl.innerHTML = "";
    }
  }

  _renderModalContent(devKey) {
    const dev = (window.__IOT_DEVICE_CATALOG || DEVICE_CATALOG)[devKey];
    if (!dev) return;

    const titleEl = this.shadowRoot.getElementById("modal-title");
    const subEl = this.shadowRoot.getElementById("modal-subtitle");
    const bodyEl = this.shadowRoot.getElementById("modal-dynamic-body");
    if (!titleEl || !subEl || !bodyEl) return;

    titleEl.innerHTML = `<span style="font-size:22px">${dev.icon}</span> <span>${dev.name}</span>`;
    subEl.innerHTML = `
      <span class="meta-tag">📍 ${dev.room}</span>
      <span class="meta-tag mono">🌐 ${dev.ip}</span>
      <span class="meta-tag">🔗 ${dev.connType}</span>
      <span class="meta-tag">🏷️ ${dev.model}</span>
    `;

    let controlsHtml = "";

    if (devKey === "c400_camera") {
      const camPower = this._getState("switch.chuangmi_039c04_c643_switch_status", "on") === "on";
      const motion = this._getState("switch.chuangmi_039c04_c643_motion_detection", "on") === "on";
      const wdr = this._getState("switch.chuangmi_039c04_c643_wide_dynamic_range_mode", "off") === "on";
      const fullColor = this._getState("switch.chuangmi_039c04_c643_glimmer_full_color", "on") === "on";
      const watermark = this._getState("switch.chuangmi_039c04_c643_time_watermark", "on") === "on";
      const led = this._getState("light.chuangmi_039c04_c643_indicator_light", "off") === "on";
      const nightShot = this._getState("select.chuangmi_039c04_c643_night_shot", "Auto");
      const sdFreeKb = parseFloat(this._getState("sensor.chuangmi_039c04_c643_storage_free_space", "0"));
      const sdUsedKb = parseFloat(this._getState("sensor.chuangmi_039c04_c643_storage_used_space", "0"));
      const sdFreeText = !isNaN(sdFreeKb) && sdFreeKb > 0
        ? `${(sdFreeKb / 1024).toFixed(1)} MB (已用 ${(sdUsedKb / 1048576).toFixed(2)} GB)`
        : "--";
      const lastMsg = this._getState("sensor.mi_6253308962_message", "無近期事件");

      const eventBarHtml = `
        <span>🔔 最新事件：${lastMsg}</span>
        <span>💾 記憶卡剩餘：${sdFreeText}</span>
      `;
      const c400ControlsInner = `
        <div class="section-title">🎛️ 攝影機即時控制</div>
        <div class="control-grid">
          <button class="ctrl-btn ${camPower ? "active-emerald" : ""}" data-action="toggle-switch" data-entity="switch.chuangmi_039c04_c643_switch_status">
            <span>${camPower ? "👁️ 鏡頭運作中" : "🙈 鏡頭休眠遮蔽"}</span>
            <small>點擊切換電源</small>
          </button>
          <button class="ctrl-btn ${motion ? "active-amber" : ""}" data-action="toggle-switch" data-entity="switch.chuangmi_039c04_c643_motion_detection">
            <span>🚨 移動偵測：${motion ? "開啟" : "關閉"}</span>
            <small>畫面變動推播警報</small>
          </button>
          <button class="ctrl-btn ${fullColor ? "active-blue" : ""}" data-action="toggle-switch" data-entity="switch.chuangmi_039c04_c643_glimmer_full_color">
            <span>🌈 微光全彩：${fullColor ? "開啟" : "關閉"}</span>
            <small>低光源彩色畫面</small>
          </button>
          <button class="ctrl-btn ${wdr ? "active-blue" : ""}" data-action="toggle-switch" data-entity="switch.chuangmi_039c04_c643_wide_dynamic_range_mode">
            <span>☀️ WDR 寬動態：${wdr ? "開啟" : "關閉"}</span>
            <small>逆光清晰度增強</small>
          </button>
          <button class="ctrl-btn ${watermark ? "active-emerald" : ""}" data-action="toggle-switch" data-entity="switch.chuangmi_039c04_c643_time_watermark">
            <span>🕒 時間浮水印：${watermark ? "開啟" : "關閉"}</span>
            <small>畫面右上角時間戳</small>
          </button>
          <button class="ctrl-btn ${led ? "active-blue" : ""}" data-action="toggle-light" data-entity="light.chuangmi_039c04_c643_indicator_light">
            <span>💡 狀態指示燈：${led ? "開啟" : "關閉"}</span>
            <small>機身藍燈顯示</small>
          </button>
        </div>
        <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span style="font-size:12px;color:#cbd5e1;">🌙 夜視模式 (${nightShot})：</span>
          <button class="mini-pill-btn" data-action="select-option" data-entity="select.chuangmi_039c04_c643_night_shot" data-option="Auto">自動 (Auto)</button>
          <button class="mini-pill-btn" data-action="select-option" data-entity="select.chuangmi_039c04_c643_night_shot" data-option="On">常開 (On)</button>
          <button class="mini-pill-btn" data-action="select-option" data-entity="select.chuangmi_039c04_c643_night_shot" data-option="Off">關閉 (Off)</button>
        </div>
      `;

      this._updateModalBodyPreservingStream(bodyEl, eventBarHtml, c400ControlsInner, dev);
      return;
    }

    if (devKey === "pi4_hub") {
      const host = window.location.hostname || "192.168.31.212";
      const webSshUrl = `http://${host}:7681`;
      const nativeSshUri = `ssh://yuan@${host}`;
      const sshCmd = `ssh yuan@${host}`;
      const go2rtcUrl = `http://${host}:1984`;

      const existingSshWrap = bodyEl.querySelector("#pi4-ssh-wrap");
      const entityRowsHtml = dev.entities
        .map((eid) => {
          const st = this._getState(eid, "未連線");
          const fname = this._getAttr(eid, "friendly_name", eid);
          const unit = this._getAttr(eid, "unit_of_measurement", "");
          const formattedVal = this._formatEntityValue(eid, st, unit);
          const rowAction = eid.startsWith("button.") ? "press-btn" : "more-info";
          return `
            <div class="entity-row" data-action="${rowAction}" data-entity="${eid}">
              <div>
                <div class="ent-name">${fname}</div>
                <div class="ent-id">${eid}</div>
              </div>
              <div class="ent-val">
                <span>${formattedVal}</span>
                <span class="ent-arrow">↗</span>
              </div>
            </div>
          `;
        })
        .join("");

      if (existingSshWrap) {
        if (this._webSshOpen && existingSshWrap.style.display === "none") {
          existingSshWrap.style.display = "block";
          existingSshWrap.style.marginTop = "12px";
          const iframe = bodyEl.querySelector("#pi4-webssh-iframe");
          if (iframe && (iframe.src === "about:blank" || !iframe.src.includes(":7681"))) {
            iframe.src = webSshUrl;
          }
          const btnSpan = bodyEl.querySelector("#btn-toggle-webssh span");
          if (btnSpan) btnSpan.textContent = "🔽 收合網頁內嵌 SSH 終端機";
        }
        const entBox = bodyEl.querySelector("#pi4-entity-list");
        if (entBox) {
          entBox.innerHTML = entityRowsHtml;
          this._bindModalActions(entBox);
        }
        return;
      }

      bodyEl.innerHTML = `
        <div class="modal-desc">${dev.description}</div>
        <div id="pi4-ssh-controls" class="modal-section">
          <div class="section-title">💻 樹莓派 4 遠端維運與一鍵 SSH 終端機</div>
          <div class="control-grid">
            <button id="btn-toggle-webssh" class="ctrl-btn active-emerald" data-action="toggle-webssh">
              <span>${this._webSshOpen ? "🔽 收合網頁內嵌 SSH 終端機" : "💻 一鍵展開 Web SSH 終端機"}</span>
              <small>免安裝軟體 • 瀏覽器內直接輸入指令</small>
            </button>
            <a class="ctrl-btn active-blue" href="${webSshUrl}" target="_blank" style="text-decoration:none;">
              <span>🖥️ 全螢幕獨立視窗 Web SSH</span>
              <small class="mono">${webSshUrl}</small>
            </a>
            <a class="ctrl-btn active-amber" href="${nativeSshUri}" style="text-decoration:none;">
              <span>🚀 喚起電腦本機 SSH 程式</span>
              <small class="mono">${nativeSshUri}</small>
            </a>
            <button class="ctrl-btn" data-action="copy-ssh" data-cmd="${sshCmd}">
              <span id="copy-ssh-label">📋 複製 SSH 連線指令</span>
              <small class="mono">${sshCmd}</small>
            </button>
          </div>
          <div id="pi4-ssh-wrap" style="margin-top:${this._webSshOpen ? "12px" : "0"};display:${this._webSshOpen ? "block" : "none"};">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12px;color:#34d399;">
              <span>🟢 已連線至 yuan@${host} (bash -l)</span>
              <a href="${webSshUrl}" target="_blank" style="color:#38bdf8;text-decoration:none;">↗ 在新分頁全螢幕開啟</a>
            </div>
            <iframe id="pi4-webssh-iframe" src="${this._webSshOpen ? webSshUrl : "about:blank"}" style="width:100%;height:340px;border:1px solid rgba(16,185,129,0.45);border-radius:10px;background:#0f172a;display:block;"></iframe>
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">📊 關聯實體即時狀態 (點擊任一項目開啟 HA 原生詳細控制與歷史圖表)</div>
          <div id="pi4-entity-list" class="entity-list">
            ${entityRowsHtml}
          </div>
        </div>
        <div id="pi4-footer-actions" style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap;">
          <a class="action-link-btn" href="${go2rtcUrl}" target="_blank">🎬 go2rtc 串流後台 (:1984)</a>
          <a class="action-link-btn" href="/config/devices/device/${dev.deviceId}" target="_top">⚙️ 前往 HA 設備管理頁面</a>
          <button class="action-primary-btn" data-action="more-info" data-entity="${dev.primaryEntity}">
            🎛️ 開啟 HA 原生詳細控制視窗
          </button>
        </div>
      `;

      this._bindModalActions(bodyEl);
      return;
    }

    if (devKey === "ble_clock") {
      const temp = this._getState("sensor.miaomiaoce_o2_f576_temperature", "--");
      const humi = this._getState("sensor.miaomiaoce_o2_f576_relative_humidity", "--");
      const bat = this._getState("sensor.miaomiaoce_o2_f576_battery_level", "100");
      const rssi = this._getState("sensor.miaomiaoce_o2_f576_signal_strength", "-31");
      const tempNum = parseFloat(temp);
      const comfortText = isNaN(tempNum)
        ? "讀取中"
        : tempNum < 21
        ? "❄️ 微涼偏冷"
        : tempNum <= 26.5
        ? "🌿 舒適宜人"
        : "☀️ 溫暖偏熱";

      controlsHtml = `
        <div class="modal-section">
          <div class="section-title">🌡️ 客廳即時環境監測看板 (MiBeacon 藍牙直連)</div>
          <div class="control-grid">
            <div class="ctrl-btn active-amber" data-action="more-info" data-entity="sensor.miaomiaoce_o2_f576_temperature">
              <span>🌡️ 客廳溫度：${temp} °C</span>
              <small>體感狀態：${comfortText} (點擊看曲線)</small>
            </div>
            <div class="ctrl-btn active-blue" data-action="more-info" data-entity="sensor.miaomiaoce_o2_f576_relative_humidity">
              <span>💧 客廳濕度：${humi} %</span>
              <small>相對濕度即時廣播 (點擊看曲線)</small>
            </div>
            <div class="ctrl-btn active-emerald" data-action="more-info" data-entity="sensor.miaomiaoce_o2_f576_battery_level">
              <span>🔋 電池電量：${bat} %</span>
              <small>CR2032 雙電池 (2.962V 滿電)</small>
            </div>
            <div class="ctrl-btn" data-action="more-info" data-entity="sensor.miaomiaoce_o2_f576_signal_strength">
              <span>📶 藍牙訊號：${rssi} dBm</span>
              <small>Pi 4 (hci0) + 床頭燈藍牙網關</small>
            </div>
          </div>
        </div>
      `;
    } else if (devKey === "xiaomi_router") {
      const guestOn = this._getState("switch.miwifi_44_f7_70_70_27_24_wifi_guest", "off") === "on";
      const wifi24On = this._getState("switch.miwifi_44_f7_70_70_27_24_wifi_2_4g", "on") === "on";
      const ledOn = this._getState("light.miwifi_44_f7_70_70_27_24_led", "on") === "on";
      const fwState = this._getState("update.miwifi_44_f7_70_70_27_24_firmware_update", "off");
      const fwCur = this._getAttr("update.miwifi_44_f7_70_70_27_24_firmware_update", "installed_version", "2.0.83");
      const fwLat = this._getAttr("update.miwifi_44_f7_70_70_27_24_firmware_update", "latest_version", fwCur);

      const KNOWN_IP_MAP = {
        "192.168.31.212": { icon: "🍓", label: "樹莓派 4 中樞", room: "書房", target: "pi4_hub", cls: "active-emerald" },
        "192.168.31.104": { icon: "📹", label: "小米攝影機 C400", room: "客廳", target: "c400_camera", cls: "active-blue" },
        "192.168.31.15":  { icon: "📺", label: "Sony 55X85K 電視", room: "客廳", target: "sony_tv", cls: "active-blue" },
        "192.168.31.143": { icon: "💡", label: "米家床頭燈 2", room: "小孩房", target: "bedside_lamp", cls: "active-amber" },
        "192.168.31.229": { icon: "🔊", label: "HomePod Mini", room: "小孩房", target: "homepod_mini", cls: "active-emerald" },
        "192.168.31.97":  { icon: "🖥️", label: "Samsung M7 螢幕", room: "書房", target: "samsung_m7", cls: "active-blue" },
        "192.168.31.102": { icon: "🍼", label: "Lollipop 嬰兒攝影機", room: "書房 (樺)", target: "lollipop_camera", cls: "active-emerald" },
        "192.168.31.129": { icon: "🔊", label: "小愛音箱 mini", room: "書房", target: "xiaoai_mini", cls: "active-amber" },
        "192.168.31.164": { icon: "📱", label: "元 iPhone", room: "行動裝置", target: "iphone_tailscale", cls: "active-emerald" },
        "192.168.31.230": { icon: "📲", label: "元 iPad", room: "行動裝置", target: "iphone_tailscale", cls: "active-emerald" },
      };

      const allStates = (this._hass && this._hass.states) ? Object.values(this._hass.states) : [];
      const onlineClients = allStates
        .filter((s) => s.entity_id.startsWith("device_tracker.miwifi_") && s.state === "home")
        .sort((a, b) => {
          const ipA = String(a.attributes?.ip || "0.0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
          const ipB = String(b.attributes?.ip || "0.0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
          for (let i = 0; i < 4; i++) {
            if (ipA[i] !== ipB[i]) return ipA[i] - ipB[i];
          }
          return 0;
        });

      const formatMiSignal = (sig) => {
        const v = parseFloat(sig);
        if (isNaN(v)) return "";
        if (v >= 70) return ` • 🟢 ${Math.round(v)}%`;
        if (v >= 45) return ` • 🟡 ${Math.round(v)}%`;
        return ` • 🔴 ${Math.round(v)}%`;
      };

      const clientCardsHtml = onlineClients.length > 0
        ? onlineClients
            .map((s) => {
              const ip = s.attributes?.ip || "--";
              const rawName = s.attributes?.friendly_name || s.entity_id.replace("device_tracker.miwifi_", "");
              const conn = s.attributes?.connection || "Wi-Fi";
              const sigText = formatMiSignal(s.attributes?.signal);
              const known = KNOWN_IP_MAP[ip];
              if (known) {
                return `
                  <div class="ctrl-btn ${known.cls}" data-action="open-dev" data-target="${known.target}">
                    <span>${known.icon} ${known.label}</span>
                    <small class="mono">${ip} • ${known.room} • ${conn}${sigText}</small>
                  </div>
                `;
              }
              const lower = rawName.toLowerCase();
              const icon = lower.includes("iphone") ? "📱" : lower.includes("ipad") ? "📲" : lower.includes("laptop") || lower.includes("desktop") || lower.includes("mac") ? "💻" : "📶";
              return `
                <div class="ctrl-btn" data-action="more-info" data-entity="${s.entity_id}">
                  <span>${icon} ${rawName}</span>
                  <small class="mono">${ip} • ${conn}${sigText}</small>
                </div>
              `;
            })
            .join("")
        : `<div style="padding:10px 12px;color:#94a3b8;font-size:12.5px;">目前無偵測到在線裝置</div>`;

      controlsHtml = `
        <div class="modal-section">
          <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span>🎛️ 小米 BE3600 快捷控制與韌體狀態</span>
            <a class="mini-pill-btn" href="http://192.168.31.1" target="_blank" style="text-decoration:none;border-color:rgba(56,189,248,0.5);color:#38bdf8;">🌐 開啟路由器管理後台 (192.168.31.1) ↗</a>
          </div>
          <div class="control-grid">
            <button class="ctrl-btn ${guestOn ? "active-emerald" : ""}" data-action="toggle-switch" data-entity="switch.miwifi_44_f7_70_70_27_24_wifi_guest">
              <span>${guestOn ? "📶 訪客 Wi-Fi：已開啟" : "🔒 訪客 Wi-Fi：已關閉"}</span>
              <small>點擊一鍵開關訪客網路</small>
            </button>
            <button class="ctrl-btn ${wifi24On ? "active-blue" : ""}" data-action="toggle-switch" data-entity="switch.miwifi_44_f7_70_70_27_24_wifi_2_4g">
              <span>📡 2.4G Wi-Fi：${wifi24On ? "開啟" : "關閉"}</span>
              <small>IoT 設備主頻段開關</small>
            </button>
            <button class="ctrl-btn ${ledOn ? "active-amber" : ""}" data-action="toggle-light" data-entity="light.miwifi_44_f7_70_70_27_24_led">
              <span>💡 路由器指示燈：${ledOn ? "開啟" : "關閉"}</span>
              <small>孝親房夜間可一鍵關燈</small>
            </button>
            <button class="ctrl-btn ${fwState === "on" ? "active-amber" : "active-emerald"}" data-action="more-info" data-entity="update.miwifi_44_f7_70_70_27_24_firmware_update">
              <span>${fwState === "on" ? "⬆️ 有新韌體可更新" : "✅ 韌體已是最新"}</span>
              <small class="mono">目前 v${fwCur}${fwLat && fwLat !== fwCur ? " ➔ v" + fwLat : ""}</small>
            </button>
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">🛜 小米 WiFi 7 路由器 (192.168.31.1) 即時在線設備一覽 (目前 ${onlineClients.length} 台在線)</div>
          <div class="control-grid">
            ${clientCardsHtml}
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">🏷️ Xiaomi 路由器 BE3600 (RN06) 原廠硬體規格</div>
          <div class="control-grid" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr));">
            <div class="ctrl-btn active-blue" style="cursor:default;">
              <span>📦 產品名稱 / 型號</span>
              <small class="mono">Xiaomi 路由器 BE3600 (Model: RN06)</small>
            </div>
            <div class="ctrl-btn" style="cursor:default;">
              <span>🔢 SN 序號 / MAC</span>
              <small class="mono">SN: 60388/K4Y100066 • 44:F7:70:70:27:24</small>
            </div>
            <div class="ctrl-btn" style="cursor:default;">
              <span>🛡️ 安規認證 / 電源</span>
              <small class="mono">NCC: CCAH24LP1190T2 • 12V ⎓ 1.5A</small>
            </div>
          </div>
        </div>
      `;
    } else if (devKey === "tplink_router") {
      const tp24On = this._getState("switch.tp_link_router_wifi_2_4g", "on") === "on";
      const tp5gOn = this._getState("switch.tp_link_router_wifi_5g", "on") === "on";
      const tpGuest24On = this._getState("switch.tp_link_router_guest_wifi_2_4g", "off") === "on";
      const tpGuest5gOn = this._getState("switch.tp_link_router_guest_wifi_5g", "off") === "on";
      const mbSleeping = this._getState("binary_sensor.master_bedroom_sleeping", "off") === "on";
      const mbIdle = parseInt(this._getAttr("sensor.master_bedroom_wifi_activity", "idle_minutes", 0), 10) || 0;
      const mbDeltaKb = parseFloat(this._getState("sensor.master_bedroom_wifi_activity", "0")) || 0;
      const mbRateStr = mbDeltaKb >= 1024 ? `+${(mbDeltaKb / 1024).toFixed(1)} MB/分` : `+${Math.round(mbDeltaKb)} KB/分`;
      const mbStatusBanner = mbSleeping
        ? `<div style="background:rgba(99,102,241,0.18);border:1px solid rgba(129,140,248,0.45);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;"><span style="color:#c7d2fe;font-weight:700;">🌙 主臥室疑似已就寢</span><span class="mono" style="font-size:12px;color:#94a3b8;">已連續靜止 ${mbIdle} 分鐘 • 本分流量 ${mbRateStr}</span></div>`
        : mbIdle >= 3
          ? `<div style="background:rgba(245,158,11,0.14);border:1px solid rgba(251,191,36,0.4);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;"><span style="color:#fde68a;font-weight:700;">💤 主臥室靜止中 (已靜止 ${mbIdle} 分鐘)</span><span class="mono" style="font-size:12px;color:#cbd5e1;">滿 15 分鐘將判定就寢 • 本分流量 ${mbRateStr}</span></div>`
          : `<div style="background:rgba(16,185,129,0.14);border:1px solid rgba(52,211,153,0.4);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;"><span style="color:#6ee7b7;font-weight:700;">👀 主臥室活動中</span><span class="mono" style="font-size:12px;color:#cbd5e1;">本分總流量 ${mbRateStr}${mbIdle > 0 ? " • 靜止 " + mbIdle + " 分鐘" : ""}</span></div>`;

      const KNOWN_TP_IP_MAP = {
        "192.168.0.111": { icon: "🤖", label: "米家掃拖機器人 1代", room: "儲藏室", target: "roborock_vacuum", cls: "active-amber" },
        "192.168.0.135": { icon: "🖥️", label: "27\" Smart Monitor M5", room: "主臥室", cls: "active-blue" },
        "192.168.0.154": { icon: "💻", label: "薾之電腦 (erhchih)", room: "主臥室", cls: "active-blue" },
        "192.168.0.199": { icon: "📲", label: "薾之 iPad", room: "行動裝置", cls: "active-emerald" },
        "192.168.0.241": { icon: "📱", label: "薾之 iPhone", room: "行動裝置", cls: "active-emerald" },
        "192.168.0.248": { icon: "📱", label: "薾之 iPhone", room: "行動裝置", cls: "active-emerald" },
      };

      const allStates = (this._hass && this._hass.states) ? Object.values(this._hass.states) : [];
      const tpOnlineClients = allStates
        .filter((s) =>
          s.entity_id.startsWith("device_tracker.") &&
          !s.entity_id.startsWith("device_tracker.miwifi_") &&
          s.state === "home" &&
          s.attributes?.source_type === "router" &&
          String(s.attributes?.ip || "").startsWith("192.168.0.")
        )
        .sort((a, b) => {
          const ipA = String(a.attributes?.ip || "0.0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
          const ipB = String(b.attributes?.ip || "0.0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
          for (let i = 0; i < 4; i++) {
            if (ipA[i] !== ipB[i]) return ipA[i] - ipB[i];
          }
          return 0;
        });

      const formatTpSignal = (sig) => {
        const v = parseFloat(sig);
        if (isNaN(v) || v === 0) return "";
        if (v >= -55) return ` • 🟢 ${Math.round(v)} dBm`;
        if (v >= -69) return ` • 🟡 ${Math.round(v)} dBm`;
        return ` • 🔴 ${Math.round(v)} dBm`;
      };

      const tpClientCardsHtml = tpOnlineClients.length > 0
        ? tpOnlineClients
            .map((s) => {
              const ip = s.attributes?.ip || "--";
              const rawName = s.attributes?.host_name || s.attributes?.friendly_name || s.entity_id.replace("device_tracker.", "");
              const band = s.attributes?.band || s.attributes?.connection || "Wi-Fi";
              const sigText = formatTpSignal(s.attributes?.signal);
              const spd = (parseFloat(s.attributes?.down_speed) || 0) + (parseFloat(s.attributes?.up_speed) || 0);
              const actBadge = spd >= 2000 ? " • 🔥活躍" : " • 💤待機";
              const known = KNOWN_TP_IP_MAP[ip];
              if (known) {
                const actionAttrs = known.target
                  ? `data-action="open-dev" data-target="${known.target}"`
                  : `data-action="more-info" data-entity="${s.entity_id}"`;
                return `
                  <div class="ctrl-btn ${known.cls}" ${actionAttrs}>
                    <span>${known.icon} ${known.label}</span>
                    <small class="mono">${ip} • ${known.room} • ${band}${sigText}${actBadge}</small>
                  </div>
                `;
              }
              const lower = String(rawName).toLowerCase();
              const icon = lower.includes("iphone") ? "📱"
                : lower.includes("ipad") ? "📲"
                : lower.includes("rockrobo") ? "🤖"
                : lower.includes("samsung") ? "📺"
                : lower.includes("laptop") || lower.includes("desktop") || lower.includes("mac") ? "💻"
                : "📶";
              return `
                <div class="ctrl-btn" data-action="more-info" data-entity="${s.entity_id}">
                  <span>${icon} ${rawName}</span>
                  <small class="mono">${ip} • ${band}${sigText}${actBadge}</small>
                </div>
              `;
            })
            .join("")
        : `<div style="padding:10px 12px;color:#94a3b8;font-size:12.5px;">目前無偵測到在線裝置</div>`;

      controlsHtml = `
        <div class="modal-section">
          ${mbStatusBanner}
          <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span>🎛️ TP-Link_609C 快捷控制面板</span>
            <a class="mini-pill-btn" href="https://192.168.1.101:443" target="_blank" style="text-decoration:none;border-color:rgba(192,132,252,0.5);color:#c084fc;">🌐 開啟路由器管理後台 (192.168.1.101) ↗</a>
          </div>
          <div class="control-grid">
            <button class="ctrl-btn ${tp24On ? "active-blue" : ""}" data-action="toggle-switch" data-entity="switch.tp_link_router_wifi_2_4g">
              <span>📡 主 Wi-Fi 2.4G：${tp24On ? "開啟" : "關閉"}</span>
              <small>掃地機等 2.4G 設備頻段</small>
            </button>
            <button class="ctrl-btn ${tp5gOn ? "active-emerald" : ""}" data-action="toggle-switch" data-entity="switch.tp_link_router_wifi_5g">
              <span>⚡ 主 Wi-Fi 5G：${tp5gOn ? "開啟" : "關閉"}</span>
              <small>主臥高速 5G 頻段</small>
            </button>
            <button class="ctrl-btn ${tpGuest24On ? "active-amber" : ""}" data-action="toggle-switch" data-entity="switch.tp_link_router_guest_wifi_2_4g">
              <span>${tpGuest24On ? "📶 訪客 2.4G：已開啟" : "🔒 訪客 2.4G：已關閉"}</span>
              <small>點擊一鍵開關訪客網路</small>
            </button>
            <button class="ctrl-btn ${tpGuest5gOn ? "active-amber" : ""}" data-action="toggle-switch" data-entity="switch.tp_link_router_guest_wifi_5g">
              <span>${tpGuest5gOn ? "📶 訪客 5G：已開啟" : "🔒 訪客 5G：已關閉"}</span>
              <small>點擊一鍵開關訪客網路</small>
            </button>
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">📡 TP-Link_609C (192.168.0.1) 即時在線設備一覽 (目前 ${tpOnlineClients.length} 台在線)</div>
          <div class="control-grid">
            ${tpClientCardsHtml}
          </div>
        </div>
      `;
    } else if (devKey === "lollipop_camera") {
      const lollipopStreamUrl = getStreamUrl({ src: "lollipop", muted: true, controls: true });
      const entityRowsHtml = dev.entities
        .map((eid) => {
          const st = this._getState(eid, "未連線");
          const fname = this._getAttr(eid, "friendly_name", eid);
          const unit = this._getAttr(eid, "unit_of_measurement", "");
          const formattedVal = this._formatEntityValue(eid, st, unit);
          const rowAction = eid.startsWith("button.") ? "press-btn" : "more-info";
          return `
            <div class="entity-row" data-action="${rowAction}" data-entity="${eid}">
              <div>
                <div class="ent-name">${fname}</div>
                <div class="ent-id">${eid}</div>
              </div>
              <div class="ent-val">
                <span>${formattedVal}</span>
                <span class="ent-arrow">↗</span>
              </div>
            </div>
          `;
        })
        .join("");

      const existingLollipopIframe = bodyEl.querySelector("iframe.modal-lollipop-stream");
      if (existingLollipopIframe) {
        const entBox = bodyEl.querySelector("#lollipop-entity-list");
        if (entBox) {
          entBox.innerHTML = entityRowsHtml;
          this._bindModalActions(entBox);
        }
        return;
      }
      bodyEl.innerHTML = `
        <div class="modal-desc">${dev.description}</div>
        <div class="modal-section">
          <div class="section-title">🍼 Lollipop 720p HD 即時監控畫面 (go2rtc H.264 + AAC 零延遲直連 • 點擊右上角可開聲音)</div>
          <div id="modal-lollipop-stream-holder" class="stream-box">
            <iframe class="modal-lollipop-stream" src="${lollipopStreamUrl}" allow="autoplay; fullscreen" style="width:100%;aspect-ratio:16/9;border:0;border-radius:10px;background:#000;display:block;"></iframe>
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">👶 嬰兒守護與感測設定摘要 (Lollipop Smart Baby Monitor)</div>
          <div class="control-grid">
            <div class="ctrl-btn active-emerald" style="cursor:default;">
              <span>👶 守護寶寶資訊</span>
              <small>小名：樺 • 生日：2025-04-12</small>
            </div>
            <div class="ctrl-btn active-blue" style="cursor:default;">
              <span>😭 哭聲偵測 (Cry Detection)</span>
              <small>已啟用 • 靈敏度：中 (Level 1)</small>
            </div>
            <div class="ctrl-btn active-amber" style="cursor:default;">
              <span>🔊 環境噪音警報 (Noise Alert)</span>
              <small>已啟用 • 觸發閾值：80 dB</small>
            </div>
            <div class="ctrl-btn active-blue" data-action="open-dev" data-target="samsung_m7">
              <span>🖥️ 同房間設備：Samsung M7</span>
              <small>點擊切換至書房 32" 智慧螢幕控制</small>
            </div>
          </div>
        </div>
        <div class="modal-section">
          <div class="section-title">📊 關聯實體即時狀態 (點擊任一項目開啟 HA 原生詳細控制與歷史圖表)</div>
          <div id="lollipop-entity-list" class="entity-list">
            ${entityRowsHtml}
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap;">
          <a class="action-link-btn" href="${getStreamUrl({ src: "lollipop" })}" target="_blank">🔗 全螢幕獨立開啟 Lollipop 串流</a>
          <a class="action-link-btn" href="/config/devices/device/${dev.deviceId}" target="_top">⚙️ 設備設定</a>
          <button class="action-primary-btn" data-action="more-info" data-entity="${dev.primaryEntity}">
            🎛️ HA 原生控制視窗
          </button>
        </div>
      `;
      this._bindModalActions(bodyEl);
      return;
    } else if (devKey === "wan_internet" || devKey === "cht_modem") {
      const tsIp = this._getState("sensor.system_monitor_ipv4_address_tailscale0", "100.113.142.12");
      const lanIp = this._getState("sensor.system_monitor_ipv4_address_wlan0", "192.168.31.212");
      const wanOnline = this._getState("binary_sensor.168_95_1_1", "on") === "on";
      const wanRttRaw = parseFloat(this._getState("sensor.168_95_1_1_round_trip_time_average", "NaN"));
      const wanRttText = !isNaN(wanRttRaw) ? `${wanRttRaw.toFixed(1)} ms` : "偵測中";
      const chtOnline = this._getState("binary_sensor.192_168_1_1", "on") === "on";
      const chtRttRaw = parseFloat(this._getState("sensor.192_168_1_1_round_trip_time_average", "NaN"));
      const chtRttText = !isNaN(chtRttRaw) ? `${chtRttRaw.toFixed(1)} ms` : "偵測中";
      controlsHtml = `
        <div class="modal-section">
          <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span>🖧 全屋雙層 NAT 路由與 Tailscale P2P 穿透架構</span>
            <a class="mini-pill-btn" href="https://192.168.1.1" target="_blank" style="text-decoration:none;border-color:rgba(251,191,36,0.5);color:#fbbf24;">🌐 開啟小烏龜管理後台 (https://192.168.1.1) ↗</a>
          </div>
          <div class="control-grid">
            <div class="ctrl-btn active-blue">
              <span>🌐 中華電信 HiNet 外網</span>
              <small class="mono">${wanOnline ? "🟢 在線" : "🔴 斷線"} • 61.230.62.23 • 延遲 ${wanRttText}</small>
            </div>
            <div class="ctrl-btn active-amber">
              <span>📠 第一層：Askey RTF8207W</span>
              <small class="mono">${chtOnline ? "🟢 在線" : "🔴 離線"} • 192.168.1.1 • 延遲 ${chtRttText}</small>
            </div>
            <div class="ctrl-btn active-blue" data-action="open-dev" data-target="xiaomi_router">
              <span>🛜 第二層 A：小米 BE3600</span>
              <small class="mono">WAN: 192.168.1.103 ➔ LAN: 192.168.31.1</small>
            </div>
            <div class="ctrl-btn active-blue" data-action="open-dev" data-target="tplink_router">
              <span>📡 第二層 B：TP-Link_609C</span>
              <small class="mono">WAN: 192.168.1.101 ➔ LAN: 192.168.0.1</small>
            </div>
            <div class="ctrl-btn active-emerald" data-action="open-dev" data-target="pi4_hub">
              <span>🍓 樹莓派 4 雙網卡中樞</span>
              <small class="mono">LAN: ${lanIp} / TS: ${tsIp}</small>
            </div>
          </div>
        </div>
      `;
    } else if (devKey === "bedside_lamp") {
      const isOn = this._getState("light.yeelink_bslamp2_2a87_light", "off") === "on";
      const briRaw = this._getAttr("light.yeelink_bslamp2_2a87_light", "brightness", 180);
      const briPct = Math.round(((parseFloat(briRaw) || 180) / 255) * 100);
      controlsHtml = `
        <div class="modal-section">
          <div class="section-title">💡 米家床頭燈 2 燈光與情境控制</div>
          <div class="control-grid">
            <button class="ctrl-btn ${isOn ? "active-amber" : ""}" data-action="toggle-light" data-entity="light.yeelink_bslamp2_2a87_light">
              <span>${isOn ? "💡 燈光已開啟 (點擊關閉)" : "🌑 燈光已關閉 (點擊開啟)"}</span>
              <small>目前亮度：${isOn ? briPct + "%" : "0%"}</small>
            </button>
            <button class="ctrl-btn" data-action="more-info" data-entity="light.yeelink_bslamp2_2a87_light">
              <span>🎨 開啟全彩調色盤</span>
              <small>調整 RGB 色彩與進階色溫</small>
            </button>
          </div>
          <div style="margin-top:12px;">
            <label style="font-size:12px;color:#cbd5e1;display:block;margin-bottom:6px;">🔆 亮度快速切換：</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="mini-pill-btn" data-action="light-bri" data-entity="light.yeelink_bslamp2_2a87_light" data-bri="15">🌙 夜燈 15%</button>
              <button class="mini-pill-btn" data-action="light-bri" data-entity="light.yeelink_bslamp2_2a87_light" data-bri="40">🛋️ 柔和 40%</button>
              <button class="mini-pill-btn" data-action="light-bri" data-entity="light.yeelink_bslamp2_2a87_light" data-bri="75">📖 閱讀 75%</button>
              <button class="mini-pill-btn" data-action="light-bri" data-entity="light.yeelink_bslamp2_2a87_light" data-bri="100">☀️ 全亮 100%</button>
            </div>
          </div>
          <div style="margin-top:12px;">
            <label style="font-size:12px;color:#cbd5e1;display:block;margin-bottom:6px;">🌈 情境色彩快捷：</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="mini-pill-btn" data-action="light-rgb" data-entity="light.yeelink_bslamp2_2a87_light" data-rgb="255,180,107">🕯️ 溫馨暖橘</button>
              <button class="mini-pill-btn" data-action="light-rgb" data-entity="light.yeelink_bslamp2_2a87_light" data-rgb="255,244,229">🤍 舒適暖白</button>
              <button class="mini-pill-btn" data-action="light-rgb" data-entity="light.yeelink_bslamp2_2a87_light" data-rgb="56,189,248">🌊 海洋冰藍</button>
              <button class="mini-pill-btn" data-action="light-rgb" data-entity="light.yeelink_bslamp2_2a87_light" data-rgb="192,132,252">💜 薰衣草紫</button>
            </div>
          </div>
        </div>
      `;
    } else if (devKey === "roborock_vacuum") {
      const vacState = this._getState("vacuum.rockrobo_v1_6536_robot_cleaner", "docked");
      const vacBat = this._getState("sensor.rockrobo_v1_6536_battery_level", "100");
      const vacCharge = this._getState("sensor.rockrobo_v1_6536_charging_state", "charging");
      controlsHtml = `
        <div class="modal-section">
          <div class="section-title">🤖 米家掃地機器人 遠端操控面板</div>
          <div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <span class="meta-tag">狀態：<b>${this._formatEntityValue("vacuum.rockrobo_v1_6536_robot_cleaner", vacState, "")}</b></span>
            <span class="meta-tag">電量：<b>🔋 ${Math.round(parseFloat(vacBat) || 100)}%</b></span>
            <span class="meta-tag">充電狀態：<b>${this._formatEntityValue("", vacCharge, "")}</b></span>
          </div>
          <div class="control-grid">
            <button class="ctrl-btn active-emerald" data-action="press-btn" data-entity="button.rockrobo_v1_6536_start_sweep" data-vac-cmd="start">
              <span>▶️ 開始清掃</span>
              <small>啟動全屋自動清掃</small>
            </button>
            <button class="ctrl-btn active-amber" data-action="press-btn" data-entity="button.rockrobo_v1_6536_stop_sweeping" data-vac-cmd="stop">
              <span>⏹️ 停止清掃</span>
              <small>暫停目前清掃任務</small>
            </button>
            <button class="ctrl-btn active-blue" data-action="press-btn" data-entity="button.rockrobo_v1_6536_start_charge" data-vac-cmd="return_to_base">
              <span>⚡ 返回充電座</span>
              <small>結束清掃並回充</small>
            </button>
            <button class="ctrl-btn" data-action="press-btn" data-entity="button.rockrobo_v1_6536_identify" data-vac-cmd="locate">
              <span>🔊 尋找機器人</span>
              <small>發出語音定位提示</small>
            </button>
          </div>
        </div>
      `;
    } else if (devKey === "sony_tv" || devKey === "samsung_m7" || devKey === "homepod_mini") {
      const mainEntity = dev.primaryEntity;
      const altEntity = devKey === "sony_tv" ? "media_player.sony_km_55x85k" : (devKey === "samsung_m7" ? "media_player.monitor_samsung_m7_32_ls32am700ucxzw" : mainEntity);
      const st = this._getState(mainEntity, "off");
      const stAlt = this._getState(altEntity, "off");
      let tvSysHtml = "";
      if (devKey === "sony_tv") {
        const tvCpu = this._getState("sensor.sony_dian_shi_cpu_shi_yong_lu", "--");
        const tvMem = this._getState("sensor.sony_dian_shi_ji_yi_ti_shi_yong_lu", "--");
        const tvMemAvail = this._getAttr("sensor.sony_dian_shi_ji_yi_ti_shi_yong_lu", "mem_avail_mb", "--");
        const tvMemTotal = this._getAttr("sensor.sony_dian_shi_ji_yi_ti_shi_yong_lu", "mem_total_mb", "--");
        const tvDisk = this._getState("sensor.sony_dian_shi_chu_cun_kong_jian_shi_yong_lu", "--");
        const tvDiskAvail = this._getAttr("sensor.sony_dian_shi_chu_cun_kong_jian_shi_yong_lu", "storage_avail", "--");
        const tvDiskTotal = this._getAttr("sensor.sony_dian_shi_chu_cun_kong_jian_shi_yong_lu", "storage_total", "--");
        const tvUp = this._getState("sensor.sony_dian_shi_lian_xu_kai_ji_shi_jian", "--");
        const tvApp = this._getState("sensor.sony_dian_shi_mu_qian_ying_yong_cheng_shi", "--");
        tvSysHtml = `
          <div class="modal-section">
            <div class="section-title">📊 Sony 55X85K 即時系統狀態 (ADB 監控)</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
              <div style="background:rgba(30,41,59,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:10px 12px;">
                <div style="font-size:11px;color:#94a3b8;">CPU 使用率</div>
                <div style="font-size:20px;font-weight:700;color:#fbbf24;margin-top:2px;">${tvCpu}${tvCpu !== "--" && tvCpu !== "unavailable" ? "%" : ""}</div>
                <div style="font-size:11px;color:#64748b;margin-top:2px;">MediaTek MT5895 (4核)</div>
              </div>
              <div style="background:rgba(30,41,59,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:10px 12px;">
                <div style="font-size:11px;color:#94a3b8;">記憶體使用率</div>
                <div style="font-size:20px;font-weight:700;color:#38bdf8;margin-top:2px;">${tvMem}${tvMem !== "--" && tvMem !== "unavailable" ? "%" : ""}</div>
                <div style="font-size:11px;color:#64748b;margin-top:2px;">可用 ${tvMemAvail} / ${tvMemTotal} MB</div>
              </div>
              <div style="background:rgba(30,41,59,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:10px 12px;">
                <div style="font-size:11px;color:#94a3b8;">內部儲存空間</div>
                <div style="font-size:18px;font-weight:700;color:#a78bfa;margin-top:2px;">${tvDisk}${tvDisk !== "--" && tvDisk !== "unavailable" ? "%" : ""}</div>
                <div style="font-size:11px;color:#64748b;margin-top:2px;">剩餘 ${tvDiskAvail} / ${tvDiskTotal}</div>
              </div>
              <div style="background:rgba(30,41,59,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:10px 12px;">
                <div style="font-size:11px;color:#94a3b8;">目前 App / 連續開機</div>
                <div style="font-size:15px;font-weight:700;color:#4ade80;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${tvApp}</div>
                <div style="font-size:11px;color:#64748b;margin-top:3px;">已開機 ${tvUp}</div>
              </div>
            </div>
          </div>
        `;
      }
      controlsHtml = `
        ${tvSysHtml}
        <div class="modal-section">
          <div class="section-title">🎛️ 媒體播放與電源遙控 (${st} / ${stAlt})</div>
          <div class="control-grid">
            <button class="ctrl-btn active-blue" data-action="media-cmd" data-entity="${altEntity}" data-cmd="toggle">
              <span>⏻ 電源開關切換</span>
              <small>${this._getAttr(altEntity, "friendly_name", altEntity)}</small>
            </button>
            <button class="ctrl-btn active-emerald" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="media_play_pause">
              <span>⏯️ 播放 / 暫停</span>
              <small>切換媒體播放狀態</small>
            </button>
            <button class="ctrl-btn" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="volume_down">
              <span>🔉 音量調小 (-)</span>
              <small>Volume Down</small>
            </button>
            <button class="ctrl-btn" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="volume_up">
              <span>🔊 音量調大 (+)</span>
              <small>Volume Up</small>
            </button>
            ${
              devKey === "samsung_m7"
                ? `<button class="ctrl-btn active-emerald" data-action="open-dev" data-target="lollipop_camera">
                    <span>🍼 書房 Lollipop 嬰兒攝影機</span>
                    <small>點擊開啟寶寶 (樺) 即時監控畫面</small>
                  </button>`
                : ""
            }
          </div>
        </div>
      `;
    } else if (devKey === "xiaoai_mini") {
      const mainEntity = dev.primaryEntity;
      const st = this._getState(mainEntity, "idle");
      const volErr = String(this._getAttr(mainEntity, "speaker.volume.error", ""));
      const isOffline = ["unavailable", "unknown", "off"].includes(st) || volErr.includes("offline");
      const volRaw = this._getAttr(mainEntity, "volume_level", 0.36);
      const volPct = Math.round((parseFloat(volRaw) || 0.36) * 100);
      const isMuted = this._getAttr(mainEntity, "is_volume_muted", false);
      const offlineWarning = isOffline ? `
        <div style="background:rgba(239,68,68,0.18);border:1px solid rgba(239,68,68,0.5);border-radius:10px;padding:10px 14px;margin-bottom:12px;color:#fca5a5;font-size:12.5px;display:flex;align-items:center;gap:10px;">
          <span style="font-size:18px;">⚠️</span>
          <div><b>小愛音箱目前處於離線狀態 (Device offline)</b><br><small style="color:#cbd5e1;">設備目前拔除電源或未連接 Wi-Fi，在線功能將於插上電源連線後自動恢復。</small></div>
        </div>
      ` : "";
      controlsHtml = `
        <div class="modal-section">
          ${offlineWarning}
          <div class="section-title">🔊 小愛音箱 mini 媒體播放與語音控制 (狀態: ${isOffline ? "⚪ 離線中" : "🟢 在線"} • 音量: ${volPct}%)</div>
          <div class="control-grid">
            <button class="ctrl-btn active-emerald" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="media_play_pause">
              <span>⏯️ 播放 / 暫停</span>
              <small>切換音樂播放</small>
            </button>
            <button class="ctrl-btn" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="volume_down">
              <span>🔉 音量調小 (-)</span>
              <small>降低音量</small>
            </button>
            <button class="ctrl-btn" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="volume_up">
              <span>🔊 音量調大 (+)</span>
              <small>提高音量</small>
            </button>
            <button class="ctrl-btn ${isMuted ? "active-amber" : ""}" data-action="media-cmd" data-entity="${mainEntity}" data-cmd="volume_mute" data-mute="${!isMuted}">
              <span>${isMuted ? "🔇 取消靜音" : "🔈 設為靜音"}</span>
              <small>切換靜音狀態</small>
            </button>
            <button class="ctrl-btn active-blue" data-action="press-btn" data-entity="button.xiaomi_lx01_d7ab_wake_up">
              <span>⚡ 喚醒小愛</span>
              <small>點擊喚醒智慧語音</small>
            </button>
            <button class="ctrl-btn active-amber" data-action="press-btn" data-entity="button.xiaomi_lx01_d7ab_stop_alarm">
              <span>🔔 停止鬧鐘</span>
              <small>停止進行中的鬧鐘</small>
            </button>
          </div>

          <!-- TTS 智慧文字語音播報 -->
          <div style="margin-top:14px;background:rgba(30,41,59,0.5);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:12px;">
            <div style="font-size:12.5px;font-weight:700;color:#f97316;margin-bottom:8px;">📢 小愛 TTS 智慧語音文字播報</div>
            <div style="display:flex;gap:8px;margin-bottom:8px;">
              <input type="text" id="xiaoai-tts-input" placeholder="輸入要讓小愛播報的文字，例如：歡迎回家、開飯囉！" style="flex:1;background:#0f172a;border:1px solid rgba(148,163,184,0.3);border-radius:8px;padding:8px 12px;color:#f8fafc;font-size:13px;" />
              <button class="mini-pill-btn" style="background:#ea580c;color:#fff;border-color:#f97316;padding:8px 14px;font-weight:600;" data-action="xiaoai-tts">🗣️ 立即播報</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="mini-pill-btn" data-action="quick-tts" data-text="歡迎回家！今天辛苦了！">👋 歡迎回家</button>
              <button class="mini-pill-btn" data-action="quick-tts" data-text="準備吃晚飯囉，請大家洗手用餐！">🍲 開飯廣播</button>
              <button class="mini-pill-btn" data-action="quick-tts" data-text="現在時間已晚，該準備睡覺了，晚安！">🌙 晚安就寢</button>
              <button class="mini-pill-btn" data-action="quick-tts" data-text="提醒您，出門請記得帶鑰匙與關好門窗。">🚪 出門提醒</button>
            </div>
          </div>

          <!-- 執行文字指令 (米家聯動控制) -->
          <div style="margin-top:12px;background:rgba(30,41,59,0.5);border:1px solid rgba(148,163,184,0.18);border-radius:10px;padding:12px;">
            <div style="font-size:12.5px;font-weight:700;color:#38bdf8;margin-bottom:8px;">🤖 執行米家文字指令 (語音命令模擬)</div>
            <div style="display:flex;gap:8px;">
              <input type="text" id="xiaoai-directive-input" placeholder="輸入米家指令，例如：打開客廳燈、現在幾度、關閉床頭燈" style="flex:1;background:#0f172a;border:1px solid rgba(148,163,184,0.3);border-radius:8px;padding:8px 12px;color:#f8fafc;font-size:13px;" />
              <button class="mini-pill-btn" style="background:#0284c7;color:#fff;border-color:#38bdf8;padding:8px 14px;font-weight:600;" data-action="xiaoai-directive">🚀 執行指令</button>
            </div>
          </div>
        </div>
      `;
    }

    bodyEl.innerHTML = `
      <div class="modal-desc">${dev.description}</div>
      ${controlsHtml}
      <div class="modal-section">
        <div class="section-title">📊 關聯實體即時狀態 (點擊任一項目開啟 HA 原生詳細控制與歷史圖表)</div>
        <div class="entity-list">
          ${dev.entities
            .map((eid) => {
              const st = this._getState(eid, "未連線");
              const fname = this._getAttr(eid, "friendly_name", eid);
              const unit = this._getAttr(eid, "unit_of_measurement", "");
              const formattedVal = this._formatEntityValue(eid, st, unit);
              const rowAction = eid.startsWith("button.") ? "press-btn" : "more-info";
              return `
                <div class="entity-row" data-action="${rowAction}" data-entity="${eid}">
                  <div>
                    <div class="ent-name">${fname}</div>
                    <div class="ent-id">${eid}</div>
                  </div>
                  <div class="ent-val">
                    <span>${formattedVal}</span>
                    <span class="ent-arrow">↗</span>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;">
        ${
          dev.deviceId
            ? `<a class="action-link-btn" href="/config/devices/device/${dev.deviceId}" target="_top">⚙️ 前往 HA 設備管理頁面</a>`
            : ""
        }
        <button class="action-primary-btn" data-action="more-info" data-entity="${dev.primaryEntity}">
          🎛️ 開啟 HA 原生詳細控制視窗
        </button>
      </div>
    `;

    this._bindModalActions(bodyEl);
  }

  _updateModalBodyPreservingStream(bodyEl, eventBarHtml, c400ControlsInner, dev) {
    const entityRowsHtml = dev.entities
      .map((eid) => {
        const st = this._getState(eid, "未連線");
        const fname = this._getAttr(eid, "friendly_name", eid);
        const unit = this._getAttr(eid, "unit_of_measurement", "");
        const formattedVal = this._formatEntityValue(eid, st, unit);
        const rowAction = eid.startsWith("button.") ? "press-btn" : "more-info";
        return `
          <div class="entity-row" data-action="${rowAction}" data-entity="${eid}">
            <div>
              <div class="ent-name">${fname}</div>
              <div class="ent-id">${eid}</div>
            </div>
            <div class="ent-val">
              <span>${formattedVal}</span>
              <span class="ent-arrow">↗</span>
            </div>
          </div>
        `;
      })
      .join("");

    // If the stream iframe is already mounted in the DOM, update ONLY the non-stream sections in-place
    // so the browser NEVER detaches or reloads the iframe!
    const existingIframe = bodyEl.querySelector("iframe.modal-c400-stream");
    if (existingIframe) {
      const evBar = bodyEl.querySelector("#c400-event-bar");
      const ctrlBox = bodyEl.querySelector("#c400-controls-box");
      const entBox = bodyEl.querySelector("#c400-entity-list");
      if (evBar) evBar.innerHTML = eventBarHtml;
      if (ctrlBox) {
        ctrlBox.innerHTML = c400ControlsInner;
        this._bindModalActions(ctrlBox);
      }
      if (entBox) {
        entBox.innerHTML = entityRowsHtml;
        this._bindModalActions(entBox);
      }
      return;
    }

    bodyEl.innerHTML = `
      <div class="modal-desc">${dev.description}</div>
      <div class="modal-section">
        <div class="section-title">📹 2.5K HD 即時監控畫面 (go2rtc MSE 低延遲直連)</div>
        <div id="modal-stream-holder" class="stream-box">
          <iframe class="modal-c400-stream" src="${getStreamUrl()}" allow="autoplay; fullscreen" style="width:100%;aspect-ratio:16/9;border:0;border-radius:10px;background:#000;display:block;"></iframe>
        </div>
        <div id="c400-event-bar" style="margin-top:8px;font-size:12px;color:#94a3b8;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
          ${eventBarHtml}
        </div>
      </div>
      <div id="c400-controls-box" class="modal-section">
        ${c400ControlsInner}
      </div>
      <div class="modal-section">
        <div class="section-title">📊 關聯實體即時狀態 (點擊任一項目開啟 HA 原生詳細控制與歷史圖表)</div>
        <div id="c400-entity-list" class="entity-list">
          ${entityRowsHtml}
        </div>
      </div>
      <div id="c400-footer-actions" style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;">
        <a class="action-link-btn" href="${getStreamUrl()}" target="_blank">🔗 全螢幕獨立開啟 2.5K 串流</a>
        <a class="action-link-btn" href="/config/devices/device/${dev.deviceId}" target="_top">⚙️ 設備設定</a>
        <button class="action-primary-btn" data-action="more-info" data-entity="${dev.primaryEntity}">
          🎛️ HA 原生控制視窗
        </button>
      </div>
    `;

    const ctrlBox = bodyEl.querySelector("#c400-controls-box");
    const entBox = bodyEl.querySelector("#c400-entity-list");
    const footerBox = bodyEl.querySelector("#c400-footer-actions");
    if (ctrlBox) this._bindModalActions(ctrlBox);
    if (entBox) this._bindModalActions(entBox);
    if (footerBox) this._bindModalActions(footerBox);
  }

  _bindModalActions(container) {
    container.querySelectorAll("[data-action]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const action = el.getAttribute("data-action");
        const entity = el.getAttribute("data-entity");

        if (action === "more-info") {
          this._fireMoreInfo(entity);
        } else if (action === "open-dev") {
          const targetDev = el.getAttribute("data-target");
          if (targetDev) this._openDeviceModal(targetDev);
        } else if (action === "toggle-webssh") {
          this._webSshOpen = !this._webSshOpen;
          const host = window.location.hostname || "192.168.31.212";
          const webSshUrl = `http://${host}:7681`;
          const wrap = this.shadowRoot.getElementById("pi4-ssh-wrap");
          const iframe = this.shadowRoot.getElementById("pi4-webssh-iframe");
          const btnSpan = el.querySelector("span");
          if (wrap && iframe) {
            if (this._webSshOpen) {
              wrap.style.display = "block";
              wrap.style.marginTop = "12px";
              if (iframe.src === "about:blank" || !iframe.src.includes(":7681")) {
                iframe.src = webSshUrl;
              }
              if (btnSpan) btnSpan.textContent = "🔽 收合網頁內嵌 SSH 終端機";
            } else {
              wrap.style.display = "none";
              wrap.style.marginTop = "0";
              if (btnSpan) btnSpan.textContent = "💻 一鍵展開 Web SSH 終端機";
            }
          }
        } else if (action === "copy-ssh") {
          const cmd = el.getAttribute("data-cmd") || "ssh yuan@192.168.31.212";
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(cmd);
          } else {
            const ta = document.createElement("textarea");
            ta.value = cmd;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          const lbl = el.querySelector("#copy-ssh-label") || el.querySelector("span");
          if (lbl) {
            const orig = lbl.textContent;
            lbl.textContent = "✅ 已複製 SSH 指令！";
            setTimeout(() => {
              lbl.textContent = orig;
            }, 2000);
          }
        } else if (action === "toggle-switch") {
          this._callService("switch", "toggle", { entity_id: entity });
        } else if (action === "toggle-light") {
          this._callService("light", "toggle", { entity_id: entity });
        } else if (action === "select-option") {
          const option = el.getAttribute("data-option");
          this._callService("select", "select_option", { entity_id: entity, option });
        } else if (action === "light-bri") {
          const bri = parseInt(el.getAttribute("data-bri"), 10);
          this._callService("light", "turn_on", { entity_id: entity, brightness_pct: bri });
        } else if (action === "light-rgb") {
          const rgb = el
            .getAttribute("data-rgb")
            .split(",")
            .map((n) => parseInt(n, 10));
          this._callService("light", "turn_on", { entity_id: entity, rgb_color: rgb });
        } else if (action === "press-btn") {
          this._callService("button", "press", { entity_id: entity });
          const vacCmd = el.getAttribute("data-vac-cmd");
          if (vacCmd) {
            this._callService("vacuum", vacCmd, { entity_id: "vacuum.rockrobo_v1_6536_robot_cleaner" });
          }
        } else if (action === "media-cmd") {
          const cmd = el.getAttribute("data-cmd");
          if (cmd === "volume_mute") {
            const isMute = el.getAttribute("data-mute") === "true";
            this._callService("media_player", "volume_mute", { entity_id: entity, is_volume_muted: isMute });
          } else {
            this._callService("media_player", cmd, { entity_id: entity });
          }
        } else if (action === "xiaoai-tts") {
          const inp = container.querySelector("#xiaoai-tts-input");
          if (inp && inp.value.trim()) {
            this._callService("text", "set_value", { entity_id: "text.xiaomi_lx01_d7ab_play_text", value: inp.value.trim() });
            inp.value = "";
          }
        } else if (action === "quick-tts") {
          const text = el.getAttribute("data-text");
          if (text) {
            this._callService("text", "set_value", { entity_id: "text.xiaomi_lx01_d7ab_play_text", value: text });
          }
        } else if (action === "xiaoai-directive") {
          const inp = container.querySelector("#xiaoai-directive-input");
          if (inp && inp.value.trim()) {
            this._callService("text", "set_value", { entity_id: "text.xiaomi_lx01_d7ab_execute_text_directive", value: inp.value.trim() });
            inp.value = "";
          }
        }
      });
    });
  }

  _setViewMode(mode) {
    this._viewMode = mode;
    const grid = this.shadowRoot.getElementById("main-split-grid");
    if (grid) {
      grid.setAttribute("data-mode", mode);
    }
    this.shadowRoot.querySelectorAll(".mode-btn[data-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-mode") === mode);
    });
  }

  _renderSkeleton() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          box-sizing: border-box;
          width: 100%;
          min-height: calc(100vh - 56px);
          background: #090d16;
          color: #f8fafc;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
          padding: 14px 18px 24px;
        }
        * { box-sizing: border-box; }

        .top-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          background: linear-gradient(135deg, rgba(30, 41, 59, 0.85), rgba(15, 23, 42, 0.92));
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 16px;
          padding: 12px 18px;
          margin-bottom: 14px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
        }
        .brand-title {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .brand-title h1 {
          margin: 0;
          font-size: 17px;
          font-weight: 700;
          letter-spacing: 0.3px;
          color: #f8fafc;
        }
        .brand-title p {
          margin: 2px 0 0;
          font-size: 12px;
          color: #94a3b8;
        }
        .toolbar-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .mode-btn {
          background: rgba(15, 23, 42, 0.8);
          color: #cbd5e1;
          border: 1px solid rgba(148, 163, 184, 0.25);
          border-radius: 10px;
          padding: 6px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .mode-btn:hover {
          border-color: #38bdf8;
          color: #fff;
        }
        .mode-btn.active {
          background: rgba(56, 189, 248, 0.18);
          border-color: #38bdf8;
          color: #38bdf8;
        }

        .split-grid {
          display: grid;
          grid-template-columns: minmax(420px, 1.12fr) minmax(420px, 1fr);
          gap: 16px;
          align-items: start;
        }
        .split-grid[data-mode="floorplan"] {
          grid-template-columns: 1fr;
        }
        .split-grid[data-mode="floorplan"] .topology-panel {
          display: none;
        }
        .split-grid[data-mode="topology"] {
          grid-template-columns: 1fr;
          max-width: 920px;
          margin: 0 auto;
        }
        .split-grid[data-mode="topology"] .floorplan-panel {
          display: none;
        }
        @media (max-width: 1100px) {
          .split-grid {
            grid-template-columns: 1fr;
          }
        }

        .panel-card {
          background: #111827;
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 18px;
          padding: 16px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
        }
        .panel-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 12px;
          margin-bottom: 12px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.14);
        }
        .panel-header h2 {
          margin: 0;
          font-size: 15px;
          font-weight: 700;
          color: #f8fafc;
        }
        .panel-header p {
          margin: 3px 0 0;
          font-size: 11.5px;
          color: #94a3b8;
        }
        .badge-tag {
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 600;
          background: rgba(59, 130, 246, 0.16);
          color: #60a5fa;
          border: 1px solid rgba(59, 130, 246, 0.3);
          white-space: nowrap;
        }

        #fp-svg-container {
          width: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          background: #0f172a;
          border-radius: 14px;
          overflow: hidden;
          border: 1px solid rgba(148, 163, 184, 0.12);
        }
        #fp-svg-container svg {
          width: 100%;
          height: auto;
          max-height: calc(100vh - 185px);
          display: block;
        }

        .topo-stack {
          display: flex;
          flex-direction: column;
          gap: 10px;
          font-size: 12.5px;
        }
        .topo-row-2col {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        @media (max-width: 600px) {
          .topo-row-2col {
            grid-template-columns: 1fr;
          }
        }
        .topo-connector {
          display: flex;
          justify-content: space-around;
          align-items: center;
          color: #94a3b8;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 11.5px;
          padding: 1px 0;
        }
        .topo-node {
          position: relative;
          padding: 11px 14px;
          border-radius: 13px;
          border: 1px solid rgba(148, 163, 184, 0.2);
          background: rgba(15, 23, 42, 0.85);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
          transition: transform 0.18s ease, border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
        }
        .topo-node:hover, .topo-node.topo-node-active {
          transform: translateY(-2px);
          border-color: #38bdf8 !important;
          box-shadow: 0 6px 20px rgba(56, 189, 248, 0.22);
          background: rgba(30, 41, 59, 0.95);
        }
        .topo-node-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .topo-icon {
          font-size: 20px;
          line-height: 1;
          flex-shrink: 0;
        }
        .topo-title {
          font-weight: 600;
          color: #f8fafc;
          font-size: 13px;
          line-height: 1.3;
        }
        .topo-sub {
          color: #94a3b8;
          font-size: 11.5px;
          line-height: 1.35;
          margin-top: 2px;
        }
        .mono {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }

        .node-purple {
          border-color: rgba(168, 85, 247, 0.45);
          background: rgba(168, 85, 247, 0.1);
        }
        .node-purple .topo-title { color: #c084fc; }

        .node-amber {
          border-color: rgba(245, 158, 11, 0.42);
          background: rgba(245, 158, 11, 0.06);
        }
        .node-amber .topo-title { color: #fbbf24; }

        .node-blue {
          border: 2px solid rgba(59, 130, 246, 0.55);
          background: rgba(59, 130, 246, 0.1);
        }
        .node-blue .topo-title { color: #60a5fa; }

        .node-emerald {
          border: 2px solid rgba(16, 185, 129, 0.55);
          background: rgba(16, 185, 129, 0.1);
        }
        .node-emerald .topo-title { color: #34d399; }

        .node-dashed {
          border-style: dashed;
          border-color: rgba(148, 163, 184, 0.35);
        }

        .status-pill {
          padding: 3px 8px;
          border-radius: 7px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
          flex-shrink: 0;
        }
        .pill-amber {
          background: rgba(245, 158, 11, 0.18);
          color: #fbbf24;
        }
        .pill-blue {
          background: rgba(59, 130, 246, 0.2);
          color: #60a5fa;
        }
        .pill-emerald {
          background: rgba(16, 185, 129, 0.18);
          color: #34d399;
        }
        .pill-muted {
          background: rgba(148, 163, 184, 0.15);
          color: #94a3b8;
        }

        .modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.78);
          backdrop-filter: blur(6px);
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.22s ease;
        }
        .modal-backdrop.open {
          opacity: 1;
          pointer-events: auto;
        }
        .modal-card {
          width: 100%;
          max-width: 680px;
          max-height: 90vh;
          overflow-y: auto;
          background: #0f172a;
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 20px;
          padding: 20px 22px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
          color: #f8fafc;
        }
        .modal-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.16);
        }
        .modal-title {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 18px;
          font-weight: 700;
        }
        .modal-subtitle {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 8px;
        }
        .meta-tag {
          font-size: 11.5px;
          padding: 3px 8px;
          border-radius: 6px;
          background: rgba(30, 41, 59, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.2);
          color: #cbd5e1;
        }
        .close-btn {
          background: rgba(30, 41, 59, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.25);
          color: #cbd5e1;
          width: 32px;
          height: 32px;
          border-radius: 8px;
          font-size: 16px;
          cursor: pointer;
          flex-shrink: 0;
        }
        .close-btn:hover {
          background: rgba(239, 68, 68, 0.2);
          border-color: #ef4444;
          color: #fca5a5;
        }
        .modal-desc {
          margin: 12px 0;
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.5;
        }
        .modal-section {
          background: rgba(17, 24, 39, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.15);
          border-radius: 14px;
          padding: 14px;
          margin-top: 12px;
        }
        .section-title {
          font-size: 13px;
          font-weight: 700;
          color: #38bdf8;
          margin-bottom: 10px;
        }
        .control-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
          gap: 8px;
        }
        .ctrl-btn {
          background: rgba(30, 41, 59, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 10px;
          padding: 10px 12px;
          color: #f8fafc;
          text-align: left;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 3px;
          transition: all 0.18s ease;
        }
        .ctrl-btn span {
          font-size: 13px;
          font-weight: 600;
        }
        .ctrl-btn small {
          font-size: 11px;
          color: #94a3b8;
        }
        .ctrl-btn:hover {
          border-color: #38bdf8;
          transform: translateY(-1px);
        }
        .ctrl-btn.active-emerald {
          background: rgba(16, 185, 129, 0.16);
          border-color: rgba(16, 185, 129, 0.55);
        }
        .ctrl-btn.active-amber {
          background: rgba(245, 158, 11, 0.18);
          border-color: rgba(245, 158, 11, 0.6);
        }
        .ctrl-btn.active-blue {
          background: rgba(59, 130, 246, 0.18);
          border-color: rgba(59, 130, 246, 0.55);
        }
        .mini-pill-btn {
          background: rgba(30, 41, 59, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.3);
          color: #e2e8f0;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 12px;
          cursor: pointer;
        }
        .mini-pill-btn:hover {
          border-color: #38bdf8;
          color: #38bdf8;
        }
        .entity-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .entity-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 11px;
          border-radius: 9px;
          background: rgba(30, 41, 59, 0.55);
          border: 1px solid rgba(148, 163, 184, 0.12);
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .entity-row:hover {
          background: rgba(56, 189, 248, 0.12);
          border-color: rgba(56, 189, 248, 0.4);
        }
        .ent-name {
          font-size: 12.5px;
          font-weight: 600;
          color: #e2e8f0;
        }
        .ent-id {
          font-size: 11px;
          color: #64748b;
          font-family: monospace;
        }
        .ent-val {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12.5px;
          font-weight: 600;
          color: #38bdf8;
          font-family: monospace;
        }
        .ent-arrow {
          color: #94a3b8;
          font-size: 13px;
        }
        .action-primary-btn {
          background: #0284c7;
          color: #fff;
          border: 0;
          border-radius: 10px;
          padding: 9px 15px;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .action-primary-btn:hover {
          background: #0369a1;
        }
        .action-link-btn {
          background: rgba(30, 41, 59, 0.9);
          color: #cbd5e1;
          border: 1px solid rgba(148, 163, 184, 0.25);
          border-radius: 10px;
          padding: 8px 13px;
          font-size: 12.5px;
          text-decoration: none;
          font-weight: 600;
        }
        .action-link-btn:hover {
          border-color: #38bdf8;
          color: #fff;
        }

        /* 2.5D 傾斜模型視角 & 日夜氛圍光影 */
        .fp-controls {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .fp-toggle-btn {
          background: rgba(15, 23, 42, 0.85);
          color: #cbd5e1;
          border: 1px solid rgba(148, 163, 184, 0.28);
          border-radius: 999px;
          padding: 5px 11px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.25s ease;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .fp-toggle-btn:hover {
          border-color: #38bdf8;
          color: #fff;
        }
        .fp-toggle-btn.active {
          background: linear-gradient(135deg, rgba(6, 182, 212, 0.28), rgba(59, 130, 246, 0.32));
          border-color: #38bdf8;
          color: #e0f2fe;
          box-shadow: 0 0 12px rgba(56, 189, 248, 0.35);
        }
        .fp-toggle-btn.day-active {
          background: linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(251, 191, 36, 0.28));
          border-color: #fbbf24;
          color: #fef3c7;
          box-shadow: 0 0 12px rgba(251, 191, 36, 0.35);
        }
        #fp-svg-container {
          perspective: 1400px;
          perspective-origin: 50% 44%;
          overflow: hidden;
          border-radius: 14px;
          transition: background 0.5s ease, box-shadow 0.5s ease;
        }
        #fp-svg-container svg {
          transition: transform 0.65s cubic-bezier(0.16, 1, 0.3, 1), filter 0.45s ease;
          transform-origin: 50% 48%;
        }
        #fp-svg-container.fp-iso-mode svg {
          transform: rotateX(46deg) rotateZ(-22deg) scale(0.84);
          filter: drop-shadow(-18px 28px 26px rgba(0, 0, 0, 0.72));
        }
        #fp-svg-container.fp-day-mode {
          background: radial-gradient(circle at 28% 18%, rgba(254, 243, 199, 0.16), rgba(56, 189, 248, 0.06) 55%, transparent 80%);
        }
        #fp-svg-container.fp-day-mode svg {
          filter: brightness(1.22) contrast(1.06) saturate(1.12);
        }
        #fp-svg-container.fp-iso-mode.fp-day-mode svg {
          transform: rotateX(46deg) rotateZ(-22deg) scale(0.84);
          filter: brightness(1.22) contrast(1.06) saturate(1.12) drop-shadow(-16px 26px 24px rgba(15, 23, 42, 0.55));
        }
      </style>
      <style id="fp-dynamic-css"></style>

      <!-- Top Navigation & Quick Switcher -->
      <div class="top-bar">
        <div class="brand-title">
          <span style="font-size:24px">🏡</span>
          <div>
            <h1>御美學 · 全屋空間平面圖 ✕ 網路與 IoT 設備拓撲中控台</h1>
            <p>滑鼠移過設備可雙向定位房間位置 • 點擊平面圖或拓撲圖任一設備與房間即可查看資訊並直接控制</p>
          </div>
        </div>
        <div class="toolbar-actions">
          <button class="mode-btn active" data-mode="split">📐 並排雙視圖 (平面圖 + 拓撲圖)</button>
          <button class="mode-btn" data-mode="floorplan">🗺️ 放大平面圖</button>
          <button class="mode-btn" data-mode="topology">🖧 放大網路拓撲</button>
          <button id="top-btn-pi4-ssh" class="mode-btn" style="border-color:rgba(16,185,129,0.5);color:#34d399;background:rgba(16,185,129,0.12);">💻 一鍵 SSH 樹莓派 4</button>
        </div>
      </div>

      <!-- Main Split Layout -->
      <div id="main-split-grid" class="split-grid" data-mode="split">

        <!-- Left Column: Interactive Architectural Floorplan -->
        <div class="panel-card floorplan-panel">
          <div class="panel-header">
            <div>
              <h2>🗺️ 全屋互動式空間平面圖 (Interactive Floorplan)</h2>
              <p>點擊房內燈具、攝影機、電視、螢幕、音箱、路由器、掃地機或任一房間即可開啟控制面板</p>
            </div>
            <div class="fp-controls">
              <button id="fp-btn-iso" class="fp-toggle-btn" title="切換 2.5D 傾斜微縮模型 / 2D 俯視">🧊 2.5D 傾斜視角</button>
              <button id="fp-btn-theme" class="fp-toggle-btn" title="切換夜間霓虹 / 白晝採光氛圍">🌙 夜間霓虹</button>
              <span id="fp-ble-badge" class="badge-tag" style="cursor:pointer;" title="iPhone BLE 室內距離偵測 (點擊查看詳情)">📱 BLE 偵測中</span>
            </div>
          </div>
          <div id="fp-svg-container">
            <div style="padding:60px;color:#64748b;font-size:13px;">載入平面圖中...</div>
          </div>
        </div>

        <!-- Right Column: Whole-Home Network Architecture & IoT Device Topology -->
        <div class="panel-card topology-panel">
          <div class="panel-header">
            <div>
              <h2>🏠 全屋網路架構與 IoT 設備拓撲圖</h2>
              <p>中華電信數據機 (192.168.1.1) ➔ 小米 BE3600 (31.1) ＆ TP-Link_609C (0.1)</p>
            </div>
            <span class="badge-tag">Double NAT + Tailscale 穿透</span>
          </div>

          <div class="topo-stack">
            <!-- Tier 1: WAN / Internet & Tailscale -->
            <div class="topo-row-2col">
              <div class="topo-node" data-device="wan_internet">
                <div class="topo-node-left">
                  <span class="topo-icon">🌐</span>
                  <div>
                    <div class="topo-title">網際網路 (Internet / 5G)</div>
                    <div class="topo-sub">外網 IP: <span class="mono">61.230.62.23</span> (HiNet)</div>
                  </div>
                </div>
                <span id="badge-wan-internet" class="status-pill pill-emerald mono">HiNet</span>
              </div>

              <div class="topo-node node-purple" data-device="iphone_tailscale">
                <div class="topo-node-left">
                  <span class="topo-icon">📱</span>
                  <div>
                    <div class="topo-title">iPhone (BLE 定位 / 外出遠端)</div>
                    <div class="topo-sub">Tailscale: <span class="mono">100.78.218.46</span> (直通 Pi4)</div>
                  </div>
                </div>
                <span id="badge-iphone-ble" class="status-pill pill-emerald">📡 BLE 偵測中</span>
              </div>
            </div>

            <div class="topo-connector">
              <span>│ 光纖/電話線 (WAN)</span>
              <span style="color:#c084fc">┆ Tailscale P2P 加密隧道 (穿過兩層 NAT)</span>
            </div>

            <!-- Tier 2: CHT Router -->
            <div class="topo-node node-amber" data-device="cht_modem">
              <div class="topo-node-left">
                <span class="topo-icon">📠</span>
                <div>
                  <div class="topo-title">第一層：中華電信光世代數據機 (Askey RTF8207W)</div>
                  <div class="topo-sub">網段：<span class="mono">192.168.1.1 / 24</span> • 負責撥號上網與第一層 NAT</div>
                </div>
              </div>
              <span id="badge-cht-modem" class="status-pill pill-amber mono">192.168.1.1</span>
            </div>

            <div class="topo-connector">
              <span>↙ 實體線 WAN (孝親房主網段)</span>
              <span style="color:#c084fc">↘ 實體線 WAN (主臥室次網段)</span>
            </div>

            <!-- Tier 3: Dual Second-Layer Routers (Xiaomi BE3600 + TP-Link_609C) -->
            <div class="topo-row-2col">
              <div class="topo-node node-blue" data-device="xiaomi_router">
                <div class="topo-node-left">
                  <span class="topo-icon">🛜</span>
                  <div>
                    <div class="topo-title">第二層 A：Xiaomi BE3600 (孝親房)</div>
                    <div class="topo-sub">主網段：<span class="mono">192.168.31.1</span> • WAN: <span class="mono">192.168.1.103</span></div>
                  </div>
                </div>
                <span id="badge-xiaomi-router" class="status-pill pill-blue mono">31.1</span>
              </div>

              <div class="topo-node node-purple" data-device="tplink_router">
                <div class="topo-node-left">
                  <span class="topo-icon">📡</span>
                  <div>
                    <div class="topo-title">第二層 B：TP-Link_609C (主臥室)</div>
                    <div class="topo-sub">次網段：<span class="mono">192.168.0.1</span> • WAN: <span class="mono">192.168.1.101</span></div>
                  </div>
                </div>
                <span id="badge-tplink-router" class="status-pill pill-blue mono">0.1</span>
              </div>
            </div>

            <div class="topo-connector">
              <span>├─── 2.4GHz / 5GHz Wi-Fi 區網互聯 (192.168.31.x) ───┐</span>
            </div>

            <!-- Tier 4: Core Hub Pi 4 -->
            <div class="topo-node node-emerald" data-device="pi4_hub">
              <div class="topo-node-left">
                <span class="topo-icon">🍓</span>
                <div>
                  <div class="topo-title">智慧家庭中樞：樹莓派 4 (Raspberry Pi 4 / 書房)</div>
                  <div class="topo-sub">
                    位置：<span class="mono">書房 Study</span> • 區網 IP: <span class="mono">192.168.31.212</span> • TS: <span class="mono">100.113.142.12</span><br>
                    服務：Home Assistant (8123) + go2rtc (8554) + Scrypted (11080) + WebSSH (7681) + 藍牙 (hci0)
                  </div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button id="topo-quick-ssh-btn" class="status-pill pill-blue" style="border:1px solid rgba(56,189,248,0.45);cursor:pointer;" title="點擊直接開啟 Web SSH 終端機">💻 一鍵 SSH</button>
                <span id="badge-pi4" class="status-pill pill-emerald">核心中控</span>
              </div>
            </div>

            <!-- Tier 5: 6 Smart Devices Grid -->
            <div class="topo-row-2col">
              <!-- C400 -->
              <div class="topo-node" data-device="c400_camera">
                <div class="topo-node-left">
                  <span class="topo-icon">📹</span>
                  <div>
                    <div class="topo-title">小米攝影機 C400 (客廳)</div>
                    <div class="topo-sub mono">192.168.31.104</div>
                  </div>
                </div>
                <span id="badge-c400" class="status-pill pill-emerald">go2rtc 直連</span>
              </div>

              <!-- HomePod Mini -->
              <div class="topo-node" data-device="homepod_mini">
                <div class="topo-node-left">
                  <span class="topo-icon">🔊</span>
                  <div>
                    <div class="topo-title">HomePod Mini (小孩房)</div>
                    <div class="topo-sub mono">192.168.31.229</div>
                  </div>
                </div>
                <span id="badge-homepod" class="status-pill pill-emerald">HomeKit 中樞</span>
              </div>

              <!-- Bedside Lamp 2 -->
              <div class="topo-node" data-device="bedside_lamp">
                <div class="topo-node-left">
                  <span class="topo-icon">💡</span>
                  <div>
                    <div class="topo-title">米家床頭燈 2 (小孩房)</div>
                    <div class="topo-sub mono">192.168.31.143</div>
                  </div>
                </div>
                <span id="badge-lamp" class="status-pill pill-emerald">區網直連</span>
              </div>

              <!-- Samsung M7 -->
              <div class="topo-node" data-device="samsung_m7">
                <div class="topo-node-left">
                  <span class="topo-icon">🖥️</span>
                  <div>
                    <div class="topo-title">Samsung M7 螢幕 (書房)</div>
                    <div class="topo-sub mono">192.168.31.97</div>
                  </div>
                </div>
                <span id="badge-m7" class="status-pill pill-emerald">區網直連</span>
              </div>

              <!-- BLE Clock -->
              <div class="topo-node" data-device="ble_clock">
                <div class="topo-node-left">
                  <span class="topo-icon">🌡️</span>
                  <div>
                    <div class="topo-title">小米溫濕度時鐘 (客廳)</div>
                    <div class="topo-sub mono">BLE: A4:C1:38:9D:F5:76</div>
                  </div>
                </div>
                <span id="badge-ble" class="status-pill pill-blue">藍牙連 Pi4</span>
              </div>

              <!-- Sony 55X85K TV -->
              <div class="topo-node" data-device="sony_tv">
                <div class="topo-node-left">
                  <span class="topo-icon">📺</span>
                  <div>
                    <div class="topo-title">Sony 55X85K 電視 (客廳)</div>
                    <div class="topo-sub mono">192.168.31.15 (BRAVIA 4K)</div>
                  </div>
                </div>
                <span id="badge-sony-tv" class="status-pill pill-emerald">已連動</span>
              </div>

              <!-- Lollipop Baby Camera -->
              <div class="topo-node" data-device="lollipop_camera">
                <div class="topo-node-left">
                  <span class="topo-icon">🍼</span>
                  <div>
                    <div class="topo-title">Lollipop 嬰兒攝影機 (書房 - 樺)</div>
                    <div class="topo-sub mono">192.168.31.102 (Port 554 RTSP)</div>
                  </div>
                </div>
                <span id="badge-lollipop" class="status-pill pill-emerald">go2rtc 直連</span>
              </div>

              <!-- XiaoAi Speaker Mini -->
              <div class="topo-node" data-device="xiaoai_mini">
                <div class="topo-node-left">
                  <span class="topo-icon">🔊</span>
                  <div>
                    <div class="topo-title">小愛音箱 mini (書房)</div>
                    <div class="topo-sub mono">192.168.31.129 • DID: 88793664</div>
                  </div>
                </div>
                <span id="badge-xiaoai" class="status-pill pill-amber">語音助理</span>
              </div>
            </div>

            <!-- Second Subnet Device: Vacuum (connected to Tier 3B TP-Link_609C) -->
            <div class="topo-node node-dashed" data-device="roborock_vacuum">
              <div class="topo-node-left">
                <span class="topo-icon">🤖</span>
                <div>
                  <div class="topo-title">次網段設備：米家掃地機器人 1代 (儲藏室)</div>
                  <div class="topo-sub">連線於第二層 B <span class="mono">TP-Link_609C (192.168.0.111)</span> • 透過小米雲端與樹莓派同步</div>
                </div>
              </div>
              <span id="badge-vacuum" class="status-pill pill-blue">雲端橋接</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Unified Device Info & Control Modal -->
      <div id="device-modal-backdrop" class="modal-backdrop">
        <div class="modal-card" id="device-modal-card">
          <div class="modal-top">
            <div>
              <div id="modal-title" class="modal-title"></div>
              <div id="modal-subtitle" class="modal-subtitle"></div>
            </div>
            <button id="modal-close-btn" class="close-btn" title="關閉">✕</button>
          </div>
          <div id="modal-dynamic-body"></div>
        </div>
      </div>
    `;

    this.shadowRoot.querySelectorAll(".mode-btn[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._setViewMode(btn.getAttribute("data-mode"));
      });
    });

    const topSshBtn = this.shadowRoot.getElementById("top-btn-pi4-ssh");
    if (topSshBtn) {
      topSshBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._openDeviceModal("pi4_hub", true);
      });
    }

    const topoQuickSshBtn = this.shadowRoot.getElementById("topo-quick-ssh-btn");
    if (topoQuickSshBtn) {
      topoQuickSshBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._openDeviceModal("pi4_hub", true);
      });
    }

    this.shadowRoot.querySelectorAll(".topo-node[data-device]").forEach((node) => {
      const devKey = node.getAttribute("data-device");
      node.addEventListener("mouseenter", () => this._setHoverDevice(devKey));
      node.addEventListener("mouseleave", () => this._setHoverDevice(null));
      node.addEventListener("click", () => this._openDeviceModal(devKey));
    });

    const backdrop = this.shadowRoot.getElementById("device-modal-backdrop");
    const closeBtn = this.shadowRoot.getElementById("modal-close-btn");
    const modalCard = this.shadowRoot.getElementById("device-modal-card");
    if (closeBtn) closeBtn.addEventListener("click", () => this._closeDeviceModal());
    if (backdrop) {
      backdrop.addEventListener("click", (ev) => {
        if (ev.target === backdrop) this._closeDeviceModal();
      });
    }
    if (modalCard) {
      modalCard.addEventListener("click", (ev) => ev.stopPropagation());
    }

    // 2.5D 傾斜模型視角 & 日夜氛圍光影切換（記憶至 localStorage）
    const fpStage = this.shadowRoot.getElementById("fp-svg-container");
    const isoBtn = this.shadowRoot.getElementById("fp-btn-iso");
    const themeBtn = this.shadowRoot.getElementById("fp-btn-theme");

    const applyFpVisualModes = () => {
      const isIso = localStorage.getItem("ha_fp_iso_mode") === "1";
      const isDay = localStorage.getItem("ha_fp_day_mode") === "1";
      if (fpStage) {
        fpStage.classList.toggle("fp-iso-mode", isIso);
        fpStage.classList.toggle("fp-day-mode", isDay);
      }
      if (isoBtn) {
        isoBtn.classList.toggle("active", isIso);
        isoBtn.textContent = isIso ? "🧊 2.5D 微縮中" : "🗺️ 2D 俯視中";
      }
      if (themeBtn) {
        themeBtn.classList.toggle("day-active", isDay);
        themeBtn.textContent = isDay ? "☀️ 白晝採光" : "🌙 夜間霓虹";
      }
    };

    if (isoBtn) {
      isoBtn.addEventListener("click", () => {
        const next = localStorage.getItem("ha_fp_iso_mode") === "1" ? "0" : "1";
        localStorage.setItem("ha_fp_iso_mode", next);
        applyFpVisualModes();
      });
    }
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const next = localStorage.getItem("ha_fp_day_mode") === "1" ? "0" : "1";
        localStorage.setItem("ha_fp_day_mode", next);
        applyFpVisualModes();
      });
    }
    const fpBleBadge = this.shadowRoot.getElementById("fp-ble-badge");
    if (fpBleBadge) {
      fpBleBadge.addEventListener("click", () => this._openDeviceModal("iphone_tailscale"));
    }
    applyFpVisualModes();
  }
}

window.__IOT_DEVICE_CATALOG = DEVICE_CATALOG;

if (!customElements.get("iot-floorplan-topology-card")) {
  customElements.define("iot-floorplan-topology-card", IotFloorplanTopologyCard);
} else {
  const ExistingClass = customElements.get("iot-floorplan-topology-card");
  Object.getOwnPropertyNames(IotFloorplanTopologyCard.prototype).forEach((name) => {
    if (name !== "constructor") {
      const desc = Object.getOwnPropertyDescriptor(IotFloorplanTopologyCard.prototype, name);
      if (desc) {
        Object.defineProperty(ExistingClass.prototype, name, desc);
      }
    }
  });
}
