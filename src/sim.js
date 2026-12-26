// 純物理模擬核心（不碰 DOM、不碰 Babylon.js）
// 固定步長 120 Hz（SIM.DT），保存上一格狀態供渲染端線性插值。
// 設計預留 v0.2（球路狀態 ball）與 v0.3（起跳 y/vy 與攔網封手面）之擴充介面。

import {
  SIM,
  PLAYER_BOUNDS,
  LOOK_LIMITS,
  SPEED_PRESETS,
  COM_COUPLING,
  HANDS_SPEC,
  computeEyeHeight,
  clamp,
} from './config.js';

const DT = SIM.DT;

// 搖桿非線性響應曲線：微推可精準微調，推到底平順進入全速
export function shapeStickMagnitude(mag) {
  const deadzone = 0.08;
  if (mag <= deadzone) return 0;
  const u = clamp((mag - deadzone) / (1 - deadzone), 0, 1);
  // 0.32 線性 + 0.68 二次方：小偏移靈敏可控、大偏移爆發力足
  return 0.32 * u + 0.68 * u * u;
}

export function createSim(settings) {
  const eyeBaseY = computeEyeHeight(settings.heightCm);
  return {
    t: 0,
    ticks: 0,
    ballCount: 0, // v0.1 固定為 0，v0.2 接入發球／扣球計數
    player: {
      // 當前物理狀態（固定球場世界座標，公尺）
      x: PLAYER_BOUNDS.SPAWN_X,
      y: 0, // 腳底高度（v0.1 貼地為 0；v0.3 接入起跳高度）
      z: PLAYER_BOUNDS.SPAWN_Z,
      vx: 0,
      vy: 0,
      vz: 0,
      // 鏡頭轉頭角（弧度；嚴禁任何自動轉向、自動回正）
      yaw: 0,
      pitch: 0,
      // 輕度重心連動狀態（平滑阻尼）
      comDip: 0,
      comRoll: 0,
      eyeBaseY,
      // 上一物理步狀態（渲染插值用）
      px: PLAYER_BOUNDS.SPAWN_X,
      py: 0,
      pz: PLAYER_BOUNDS.SPAWN_Z,
      pYaw: 0,
      pPitch: 0,
      pComDip: 0,
      pComRoll: 0,
      // v0.3 預留：攔網封手面幾何基準（與 3Dvolleyball blk 結構對齊）
      blk: {
        f: HANDS_SPEC.BLK_FORWARD_M,
        hw: HANDS_SPEC.BLK_HALF_W_M,
        reachY: settings.blockReachCm / 100,
      },
    },
    // 除錯用「橫移 3 公尺耗時」量測器
    strafe3m: {
      active: false,
      anchorX: PLAYER_BOUNDS.SPAWN_X,
      startT: 0,
      dir: 0,
      dist: 0,
      idleT: 0,
      lastTimeSec: null,
      lastDir: 0,
    },
    // v0.2 預留接口（本版為 null，不執行球路更新）
    ball: null,
  };
}

export function applySettingsToSim(sim, settings) {
  sim.player.eyeBaseY = computeEyeHeight(settings.heightCm);
  sim.player.blk.reachY = settings.blockReachCm / 100;
}

export function resetPlayerPose(sim, settings) {
  const p = sim.player;
  p.x = p.px = PLAYER_BOUNDS.SPAWN_X;
  p.y = p.py = 0;
  p.z = p.pz = PLAYER_BOUNDS.SPAWN_Z;
  p.vx = p.vy = p.vz = 0;
  p.yaw = p.pYaw = 0;
  p.pitch = p.pPitch = 0;
  p.comDip = p.pComDip = 0;
  p.comRoll = p.pComRoll = 0;
  if (settings) applySettingsToSim(sim, settings);
  resetStrafe3m(sim);
}

export function resetStrafe3m(sim) {
  const m = sim.strafe3m;
  m.active = false;
  m.anchorX = sim.player.x;
  m.startT = sim.t;
  m.dir = 0;
  m.dist = 0;
  m.idleT = 0;
  m.lastTimeSec = null;
  m.lastDir = 0;
}

// 暫停、轉直、切背景時呼叫：立即清空速度與重心殘留，並同步上一格快照避免恢復瞬間跳動（T08）
export function clearVelocityAndSyncPrev(sim) {
  const p = sim.player;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.px = p.x;
  p.py = p.y;
  p.pz = p.z;
  p.pYaw = p.yaw;
  p.pPitch = p.pitch;
  p.pComDip = p.comDip;
  p.pComRoll = p.comRoll;
  // 中斷進行中的 3m 計時，避免把暫停前後拼在一起
  sim.strafe3m.active = false;
  sim.strafe3m.dist = 0;
  sim.strafe3m.idleT = 0;
}

// 即時套用轉頭增量（保留在物理狀態並做上下限裁切；永不自動回正）
export function applyLookDelta(sim, dYaw, dPitch) {
  const p = sim.player;
  p.yaw = clamp(p.yaw + dYaw, LOOK_LIMITS.YAW_MIN, LOOK_LIMITS.YAW_MAX);
  p.pitch = clamp(p.pitch + dPitch, LOOK_LIMITS.PITCH_MIN, LOOK_LIMITS.PITCH_MAX);
}

// 單步固定物理更新（120 Hz）
// cmd: { moveX, moveZ } — 嚴格為固定球場座標輸入（+X 右標誌竿方向、+Z 球網方向），絕不吃 yaw
export function stepSim(sim, cmd, settings) {
  const p = sim.player;
  const preset = SPEED_PRESETS[settings.speedPreset] || SPEED_PRESETS.normal;

  // 1. 儲存上一格狀態（渲染插值用）
  p.px = p.x;
  p.py = p.y;
  p.pz = p.z;
  p.pYaw = p.yaw;
  p.pPitch = p.pitch;
  p.pComDip = p.comDip;
  p.pComRoll = p.comRoll;

  // 2. 固定球場方向移動輸入（T12 硬性保證：與 p.yaw 完全無關）
  let ix = Number.isFinite(cmd.moveX) ? cmd.moveX : 0;
  let iz = Number.isFinite(cmd.moveZ) ? cmd.moveZ : 0;
  const rawMag = Math.hypot(ix, iz);
  const shapedMag = shapeStickMagnitude(Math.min(1, rawMag));

  let hasInput = false;
  let tvx = 0;
  let tvz = 0;
  if (shapedMag > 0 && rawMag > 1e-6) {
    hasInput = true;
    const nx = ix / rawMag;
    const nz = iz / rawMag;
    const targetSpeed = preset.maxSpeed * shapedMag;
    tvx = nx * targetSpeed;
    tvz = nz * targetSpeed;
  }

  // 3. 加速與自然慣性煞車
  if (hasInput) {
    const dvx = tvx - p.vx;
    const dvz = tvz - p.vz;
    const dvMag = Math.hypot(dvx, dvz);
    // 反向急停轉向時給予適度煞車輔助（1.25x），正向推進用 preset.accel
    const dot = p.vx * tvx + p.vz * tvz;
    const accRate = dot < 0 ? preset.accel * 1.25 : preset.accel;
    const maxDv = accRate * DT;
    if (dvMag <= maxDv) {
      p.vx = tvx;
      p.vz = tvz;
    } else {
      const k = maxDv / dvMag;
      p.vx += dvx * k;
      p.vz += dvz * k;
    }
  } else {
    // 放開搖桿：結合線性庫倫煞車 + 速度阻尼，無瞬停也無無限滑行
    const spd = Math.hypot(p.vx, p.vz);
    if (spd > 1e-4) {
      const drop = (preset.brakeDecel + preset.brakeDrag * spd) * DT;
      const nextSpd = Math.max(0, spd - drop);
      const scale = nextSpd / spd;
      p.vx *= scale;
      p.vz *= scale;
    } else {
      p.vx = 0;
      p.vz = 0;
    }
  }

  // 4. 半隱式歐拉積分 + 前排範圍與防穿網邊界限制
  const prevX = p.x;
  p.x += p.vx * DT;
  p.z += p.vz * DT;

  if (p.x < PLAYER_BOUNDS.X_MIN) {
    p.x = PLAYER_BOUNDS.X_MIN;
    if (p.vx < 0) p.vx = 0;
  } else if (p.x > PLAYER_BOUNDS.X_MAX) {
    p.x = PLAYER_BOUNDS.X_MAX;
    if (p.vx > 0) p.vx = 0;
  }

  if (p.z < PLAYER_BOUNDS.Z_MIN) {
    p.z = PLAYER_BOUNDS.Z_MIN;
    if (p.vz < 0) p.vz = 0;
  } else if (p.z > PLAYER_BOUNDS.Z_MAX) {
    p.z = PLAYER_BOUNDS.Z_MAX;
    if (p.vz > 0) p.vz = 0;
  }

  // 5. 輕度重心連動（高速橫移微降重心 + 微幅阻尼側傾，抑制晃動）
  const speedRatio = clamp(Math.hypot(p.vx, p.vz) / preset.maxSpeed, 0, 1);
  const lateralRatio = clamp(p.vx / preset.maxSpeed, -1, 1);
  const targetDip = COM_COUPLING.MAX_DIP_M * speedRatio * speedRatio;
  // 面向球網（+Z）往右移動（+vx）時，重心微向移動方向內傾
  const targetRoll = -COM_COUPLING.MAX_ROLL_RAD * lateralRatio;
  const alphaCom = 1 - Math.exp(-COM_COUPLING.RESPONSE_HZ * DT);
  p.comDip += (targetDip - p.comDip) * alphaCom;
  p.comRoll += (targetRoll - p.comRoll) * alphaCom;

  // 6. 推進模擬時鐘
  sim.t += DT;
  sim.ticks += 1;

  // 7. 簡易「橫移 3 公尺耗時」量測（自動偵測單向連續橫移達 3.0 m）
  updateStrafe3m(sim, prevX, p.x, p.vx);
}

function updateStrafe3m(sim, prevX, currX, vx) {
  const m = sim.strafe3m;
  const absVx = Math.abs(vx);

  if (!m.active) {
    if (absVx >= 0.25) {
      m.active = true;
      m.anchorX = prevX;
      m.startT = sim.t - DT;
      m.dir = Math.sign(vx);
      m.dist = Math.abs(currX - m.anchorX);
      m.idleT = 0;
    }
    return;
  }

  const signedDelta = (currX - m.anchorX) * m.dir;
  // 若明顯折返，改以折返點重新起算
  if (absVx >= 0.25 && Math.sign(vx) !== m.dir) {
    m.anchorX = prevX;
    m.startT = sim.t - DT;
    m.dir = Math.sign(vx);
    m.dist = Math.abs(currX - m.anchorX);
    m.idleT = 0;
    return;
  }

  if (absVx < 0.06) {
    m.idleT += DT;
    if (m.idleT >= 0.22) {
      m.active = false;
      m.dist = 0;
      m.idleT = 0;
      return;
    }
  } else {
    m.idleT = 0;
  }

  const prevSigned = (prevX - m.anchorX) * m.dir;
  m.dist = Math.max(0, signedDelta);

  if (signedDelta >= 3.0) {
    // 步內線性插值提高毫秒精度
    const stepD = Math.max(1e-6, signedDelta - prevSigned);
    const frac = clamp((3.0 - prevSigned) / stepD, 0, 1);
    const exactEndT = (sim.t - DT) + frac * DT;
    m.lastTimeSec = Math.max(0.01, exactEndT - m.startT);
    m.lastDir = m.dir;
    m.active = false;
    m.dist = 3.0;
    m.idleT = 0;
  }
}

// 取得渲染插值後之鏡頭／玩家狀態（alpha ∈ [0, 1]）
export function getInterpolatedState(sim, alpha) {
  const a = clamp(alpha, 0, 1);
  const p = sim.player;
  const lerp = (u, v) => u + (v - u) * a;
  const x = lerp(p.px, p.x);
  const y = lerp(p.py, p.y);
  const z = lerp(p.pz, p.z);
  const comDip = lerp(p.pComDip, p.comDip);
  const comRoll = lerp(p.pComRoll, p.comRoll);
  return {
    x,
    y,
    z,
    eyeY: y + p.eyeBaseY - comDip,
    yaw: p.yaw,      // 轉頭維持零延遲直接響應（消除手滑轉頭遲滯）
    pitch: p.pitch,
    comRoll,
    comDip,
    vx: p.vx,
    vz: p.vz,
  };
}
