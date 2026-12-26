// 《舉對攔網訓練》v0.1 全域設定與統一座標基準
// 座標系：公尺制、Y 軸向上、左手座標系（Babylon.js 預設，與 Enyu913/3Dvolleyball 室內場一致）
//   - 球網位於 z = 0
//   - 我方半場 z ∈ [-9, 0]，面向球網為 +Z
//   - 面向球網時：右側（右標誌竿／對方 4 號位主攻）為 +X，左側（中央／對方舉球員）為 -X

export const APP_VERSION = '0.1.0';
export const STORAGE_KEY = 'op_block_trainer_cfg_v1';

// 固定物理模擬步長：120 Hz（物理與渲染分離，渲染端做插值）
export const SIM = {
  FIXED_HZ: 120,
  DT: 1 / 120,
  MAX_FRAME_DT: 0.05, // 單幀最大補步上限，避免背景回來或掉幀暴衝
};

// 標準室內排球場尺寸（公尺）— 對齊 3Dvolleyball DIMS.indoor，便於 v0.2 / v0.3 無痛銜接
export const COURT = {
  WIDTH: 9.0,
  LENGTH: 18.0,
  HALF_W: 4.5,
  HALF_L: 9.0,
  ATTACK_LINE: 3.0,
  LINE_W: 0.05,
  NET_Z: 0.0,
  NET_BAND_H: 1.0,       // 網面高度（頂緣往下 1.0 m）
  TOP_TAPE_H: 0.07,      // 上白帶寬度 7 cm
  BOT_TAPE_H: 0.05,      // 下白帶寬度 5 cm
  ANTENNA_X: 4.5,        // 邊線正上方
  ANTENNA_ABOVE: 0.80,   // 高出網頂 80 cm（總長 1.80 m）
  POST_X: 5.25,          // 球柱距邊線 0.75 m
  FREE_ZONE_X: 4.0,      // 場外無障礙區寬度
  FREE_ZONE_Z: 5.0,      // 端線外無障礙區深度
};

// 玩家我方 2 號位（右前排 OP）初始站位與前排活動範圍（避免穿網與撞竿）
export const PLAYER_BOUNDS = {
  SPAWN_X: 2.60,         // 右前排 2 號位
  SPAWN_Z: -1.15,        // 距球網 1.15 m（標準舉對閱讀預備距離，兼顧網帶視野與橫移空間）
  X_MIN: -4.20,          // 前排左界（保留距左標誌竿安全距離）
  X_MAX: 4.30,           // 前排右界（保留距右標誌竿安全距離）
  Z_MIN: -3.00,          // 三米攻擊線（前排後界）
  Z_MAX: -0.52,          // 網前防穿網界線（距網心 0.52 m）
};

// 轉頭角度限制（弧度）— 面向球網為 yaw = 0，右轉為正、左轉為負
export const LOOK_LIMITS = {
  YAW_MIN: -115 * Math.PI / 180, // 可充分向左看對方舉球員與中線
  YAW_MAX: 95 * Math.PI / 180,   // 可向右看過右標誌竿與對方 4 號位助跑
  PITCH_MIN: -30 * Math.PI / 180, // 限制下看角度（不做低頭看腳）
  PITCH_MAX: 55 * Math.PI / 180,  // 可仰頭觀察高球與扣球最高點
};

// 橫移速度檔位（慢／一般／快）
// 包含加速、慣性煞車線性減速與速度阻尼，讓微調到全速平順且放開搖桿自然煞停
export const SPEED_PRESETS = {
  slow: {
    label: '慢',
    maxSpeed: 3.2,       // m/s（3 公尺約 1.05 s）
    accel: 14.0,         // m/s²
    brakeDecel: 10.5,    // m/s² 放開搖桿基礎煞車
    brakeDrag: 2.6,      // 1/s 速度阻尼（平滑收尾）
  },
  normal: {
    label: '一般',
    maxSpeed: 4.2,       // m/s（3 公尺約 0.83 s）
    accel: 18.5,         // m/s²
    brakeDecel: 13.0,    // m/s²
    brakeDrag: 3.0,      // 1/s
  },
  fast: {
    label: '快',
    maxSpeed: 5.2,       // m/s（3 公尺約 0.69 s）
    accel: 24.0,         // m/s²
    brakeDecel: 16.5,    // m/s²
    brakeDrag: 3.4,      // 1/s
  },
};

// 體能與鏡頭預設值（所有欄位皆可於設定面板即時微調）
export const DEFAULT_SETTINGS = {
  heightCm: 180,         // 身高（cm）
  blockReachCm: 305,     // 攔網摸高（cm，保留給 v0.3 起跳與手部延伸）
  netHeightM: 2.43,      // 網高（m，預設男網 2.43，可調至女網 2.24 等）
  speedPreset: 'normal', // 'slow' | 'normal' | 'fast'
  fovDeg: 85,            // 水平視野（度，Pixel 9a 橫向實測可即時調整）
  lookSens: 1.0,         // 轉頭靈敏度倍率
};

export const SETTING_LIMITS = {
  heightCm: { min: 155, max: 210, step: 1 },
  blockReachCm: { min: 240, max: 365, step: 1 },
  netHeightM: { min: 2.15, max: 2.50, step: 0.01 },
  fovDeg: { min: 65, max: 105, step: 1 },
  lookSens: { min: 0.4, max: 2.0, step: 0.05 },
};

// 輕度重心連動參數（抑制橫移晃動，不做會暈眩的步頻上下抖動）
export const COM_COUPLING = {
  MAX_DIP_M: 0.026,      // 高速橫移時重心略降 2.6 cm
  MAX_ROLL_RAD: 0.016,   // 橫移時輕微內傾（約 0.9 度上限）
  RESPONSE_HZ: 10.0,     // 平滑阻尼頻率
};

// 第一人稱雙手與前臂基準（預留給 v0.3 攔網封手與防交錯間距）
// 參考 3Dvolleyball HANDOFF v0.9.435：左右手維持明確分離半寬，禁止向內交錯
export const HANDS_SPEC = {
  HALF_WIDTH_M: 0.23,    // 左右手中心各距中線 23 cm（總間距 46 cm，永不交錯）
  READY_FORWARD_M: 0.48, // 準備姿勢位於身體前方距離（Pixel 9a 橫向 2.2:1 視野下穩定露出下緣）
  READY_DROP_EYE_M: 0.165, // 準備姿勢手掌位於眼高下方距離（保持畫面中央淨空）
  BLK_HALF_W_M: 0.24,    // v0.3 預留：攔網封手面半寬（對齊 3Dvolleyball blk.hw）
  BLK_FORWARD_M: 0.50,   // v0.3 預留：攔網封手面前伸距離（對齊 blk.f）
};

// 對方場地佔位球員（v0.1 低多邊形靜態參考，檢驗方向感與尺度；v0.2 接入舉球／助跑動畫）
export const OPPONENTS_V01 = [
  {
    id: 'opp_setter',
    role: 'S',
    label: '對方舉球員',
    x: -1.35,            // 我方左側偏中（對方右側插上舉球位）
    z: 0.95,             // 對方網前
    heightM: 1.82,
    faceYaw: Math.PI * 0.72, // 面向自家 4 號位主攻方向
    color: '#0d9488',    // 明亮青綠色球衣（區分舉球員）
  },
  {
    id: 'opp_oh4',
    role: 'OH4',
    label: '對方 4 號位主攻',
    x: 3.35,             // 我方右側（靠右標誌竿、對方左前 4 號位）
    z: 3.10,             // 對方三米線附近準備助跑
    heightM: 1.90,
    faceYaw: Math.PI,    // 面向球網（-Z）
    color: '#ef4444',    // 醒目紅橘色球衣（主攻手視覺錨點）
  },
  {
    id: 'opp_mb',
    role: 'MB',
    label: '對方攔中',
    x: 0.35,             // 中央偏右參考深度
    z: 2.65,
    heightM: 1.95,
    faceYaw: Math.PI,
    color: '#3b82f6',    // 清晰藍色球衣
  },
];

// 身高換算第一人稱眼高（含自然預備微蹲）
export function computeEyeHeight(heightCm) {
  const h = heightCm / 100;
  const standingEye = h * 0.935;
  const readyCrouch = 0.085;
  return Math.max(1.25, standingEye - readyCrouch);
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function loadSettings() {
  const out = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw);
    if (typeof saved.heightCm === 'number') {
      out.heightCm = clamp(saved.heightCm, SETTING_LIMITS.heightCm.min, SETTING_LIMITS.heightCm.max);
    }
    if (typeof saved.blockReachCm === 'number') {
      out.blockReachCm = clamp(saved.blockReachCm, SETTING_LIMITS.blockReachCm.min, SETTING_LIMITS.blockReachCm.max);
    }
    if (typeof saved.netHeightM === 'number') {
      out.netHeightM = clamp(saved.netHeightM, SETTING_LIMITS.netHeightM.min, SETTING_LIMITS.netHeightM.max);
    }
    if (saved.speedPreset && SPEED_PRESETS[saved.speedPreset]) {
      out.speedPreset = saved.speedPreset;
    }
    if (typeof saved.fovDeg === 'number') {
      out.fovDeg = clamp(saved.fovDeg, SETTING_LIMITS.fovDeg.min, SETTING_LIMITS.fovDeg.max);
    }
    if (typeof saved.lookSens === 'number') {
      out.lookSens = clamp(saved.lookSens, SETTING_LIMITS.lookSens.min, SETTING_LIMITS.lookSens.max);
    }
  } catch {
    // 無痕或儲存空間不可用時沿用預設值
  }
  return out;
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 忽略儲存失敗
  }
}
