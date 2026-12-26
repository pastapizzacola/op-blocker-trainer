// 手機橫向雙指分區觸控 + 桌面鍵盤滑鼠除錯備用輸入
// 參考 Enyu913/3Dvolleyball/input.js：
//   1. 左區（約 40%）觸碰點生成浮動搖桿，右區（約 60%）滑動控制轉頭
//   2. 雙指以 pointerId 獨立追蹤，互不干擾，並含漏收 pointerup 時之自我修復機制
//   3. 關鍵差異（T12 硬性要求）：搖桿輸出永遠綁定固定球場座標（右=+X、上=+Z），絕不隨轉頭旋轉
//   4. 配合 CSS 24px 左右安全內縮邊距，避免 Pixel 9a 觸發 Android 邊緣返回手勢

import { clamp } from './config.js';

const JOY_MAX_RADIUS = 58; // 浮動搖桿最大推距（px）

export function createInput(els, hooks = {}) {
  const state = {
    enabled: true,
    lookSens: 1.0,
    // 左側浮動搖桿狀態
    joyId: -1,
    joyOriginX: 0,
    joyOriginY: 0,
    sx: 0, // 固定球場右向（+X）
    sy: 0, // 固定球場往網方向（+Z）
    // 右側轉頭滑動狀態
    lookId: -1,
    lookLastX: 0,
    lookLastY: 0,
    // 待消費之轉頭累積增量（弧度）
    pendingYaw: 0,
    pendingPitch: 0,
    // 桌面鍵盤除錯狀態
    keys: Object.create(null),
  };

  function updateJoyVisual() {
    if (!els.joyBase || !els.joyKnob) return;
    if (state.joyId >= 0) {
      els.joyBase.classList.add('active');
      els.joyBase.style.left = `${state.joyOriginX}px`;
      els.joyBase.style.top = `${state.joyOriginY}px`;
      const kx = state.sx * JOY_MAX_RADIUS;
      const ky = -state.sy * JOY_MAX_RADIUS;
      els.joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    } else {
      els.joyBase.classList.remove('active');
      els.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
    }
  }

  function clearJoy() {
    state.joyId = -1;
    state.sx = 0;
    state.sy = 0;
    updateJoyVisual();
  }

  function clearLook() {
    state.lookId = -1;
  }

  function reset() {
    clearJoy();
    clearLook();
    state.pendingYaw = 0;
    state.pendingPitch = 0;
    for (const k of Object.keys(state.keys)) {
      state.keys[k] = false;
    }
  }

  // 將螢幕位移換算為轉頭角（弧度），依視口短邊標準化使手機與桌面手感一致
  function addLookPixels(dx, dy) {
    const baseSpan = Math.max(320, Math.min(window.innerWidth, window.innerHeight));
    const radPerPx = (2.15 / baseSpan) * state.lookSens;
    // 向右滑（dx > 0）→ 向右轉頭（+yaw）
    // 向上滑（dy < 0）→ 抬頭仰望（+pitch）
    state.pendingYaw += dx * radPerPx;
    state.pendingPitch += -dy * radPerPx * 0.85;
  }

  // ---------- 左側 40% 區：浮動搖桿（固定球場方向） ----------
  function onJoyDown(e) {
    if (!state.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerId === state.lookId) return;
    // 自我修復（借鑑 3Dvolleyball）：若舊 pointerId 漏收放開，新手指直接接手不卡死
    if (state.joyId >= 0 && e.pointerId === state.joyId) return;

    state.joyId = e.pointerId;
    state.joyOriginX = e.clientX;
    state.joyOriginY = e.clientY;
    state.sx = 0;
    state.sy = 0;
    try {
      els.joyZone.setPointerCapture(e.pointerId);
    } catch {
      // 忽略瀏覽器不支援或已失效之 capture
    }
    updateJoyVisual();
    e.preventDefault();
  }

  function onJoyMove(e) {
    if (!state.enabled) return;
    if (e.pointerId !== state.joyId) return;
    let dx = (e.clientX - state.joyOriginX) / JOY_MAX_RADIUS;
    let dy = (e.clientY - state.joyOriginY) / JOY_MAX_RADIUS;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    // 螢幕右方 = +X（往右標誌竿）；螢幕上方（dy < 0）= +Z（靠近球網）
    state.sx = dx;
    state.sy = -dy;
    updateJoyVisual();
    e.preventDefault();
  }

  function onJoyUp(e) {
    if (e.pointerId !== state.joyId) return;
    clearJoy();
  }

  if (els.joyZone) {
    els.joyZone.addEventListener('pointerdown', onJoyDown);
    els.joyZone.addEventListener('pointermove', onJoyMove);
    els.joyZone.addEventListener('pointerup', onJoyUp);
    els.joyZone.addEventListener('pointercancel', onJoyUp);
    els.joyZone.addEventListener('lostpointercapture', onJoyUp);
  }

  // ---------- 右側 60% 空白區：滑動轉頭 ----------
  function onLookDown(e) {
    if (!state.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    if (e.pointerId === state.joyId) return;
    if (state.lookId >= 0 && e.pointerId === state.lookId) return;

    state.lookId = e.pointerId;
    state.lookLastX = e.clientX;
    state.lookLastY = e.clientY;
    try {
      els.lookZone.setPointerCapture(e.pointerId);
    } catch {
      // 忽略 capture 例外
    }
    e.preventDefault();
  }

  function onLookMove(e) {
    if (!state.enabled) return;
    // 自我修復：若手指正在右區按著拖曳卻漏了 pointerdown，直接接管
    if (
      e.pointerId !== state.lookId &&
      e.pointerId !== state.joyId &&
      (e.buttons & 1) !== 0 &&
      e.pointerType === 'touch'
    ) {
      state.lookId = e.pointerId;
      state.lookLastX = e.clientX;
      state.lookLastY = e.clientY;
      try {
        els.lookZone.setPointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
      return;
    }
    if (e.pointerId !== state.lookId) return;
    const dx = e.clientX - state.lookLastX;
    const dy = e.clientY - state.lookLastY;
    state.lookLastX = e.clientX;
    state.lookLastY = e.clientY;
    addLookPixels(dx, dy);
    e.preventDefault();
  }

  function onLookUp(e) {
    if (e.pointerId !== state.lookId) return;
    clearLook();
  }

  if (els.lookZone) {
    els.lookZone.addEventListener('pointerdown', onLookDown);
    els.lookZone.addEventListener('pointermove', onLookMove);
    els.lookZone.addEventListener('pointerup', onLookUp);
    els.lookZone.addEventListener('pointercancel', onLookUp);
    els.lookZone.addEventListener('lostpointercapture', onLookUp);
    els.lookZone.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // 防護：阻擋觸控區的瀏覽器雙擊縮放、捲動與長按選取（不干擾按鈕與設定面板）
  const preventTouchDefault = (e) => {
    if (state.enabled) e.preventDefault();
  };
  for (const zone of [els.joyZone, els.lookZone]) {
    if (!zone) continue;
    zone.addEventListener('touchstart', preventTouchDefault, { passive: false });
    zone.addEventListener('touchmove', preventTouchDefault, { passive: false });
  }

  // ---------- 桌面鍵盤備用（開發與桌面測試用） ----------
  function onKeyDown(e) {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat && hooks.onTogglePause) {
        hooks.onTogglePause();
      }
      return;
    }

    if (!state.enabled) return;
    state.keys[e.code] = true;
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    state.keys[e.code] = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // 鍵盤備用轉頭（Q/E 左右轉、R/F 微調仰俯，便於無滑鼠筆電測試）
  function sampleKeyLook(dt) {
    if (!state.enabled || dt <= 0) return;
    const k = state.keys;
    const yawDir = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0);
    const pitchDir = (k.KeyR ? 1 : 0) - (k.KeyF ? 1 : 0);
    const keyTurnSpeed = 1.85 * state.lookSens;
    if (yawDir !== 0) state.pendingYaw += yawDir * keyTurnSpeed * dt;
    if (pitchDir !== 0) state.pendingPitch += pitchDir * keyTurnSpeed * 0.75 * dt;
  }

  return {
    setEnabled(v) {
      const next = !!v;
      if (state.enabled === next) return;
      state.enabled = next;
      if (!next) reset();
    },

    setLookSens(v) {
      state.lookSens = clamp(Number(v) || 1.0, 0.4, 2.0);
    },

    // 輸出固定球場座標移動指令（T12：完全不接收 yaw，永遠沿固定球場軸向）
    getMoveCmd() {
      if (!state.enabled) return { moveX: 0, moveZ: 0 };
      const k = state.keys;
      const kx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      const kz = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);

      let moveX = state.sx;
      let moveZ = state.sy;

      if (kx !== 0 || kz !== 0) {
        const km = Math.hypot(kx, kz);
        moveX = kx / km;
        moveZ = kz / km;
      }

      return { moveX, moveZ };
    },

    // 取出並清空本幀累積之轉頭增量（弧度）
    consumeLookDelta(dt) {
      sampleKeyLook(dt);
      const out = { dYaw: state.pendingYaw, dPitch: state.pendingPitch };
      state.pendingYaw = 0;
      state.pendingPitch = 0;
      return out;
    },

    // 供測試與除錯檢視目前觸控指標狀態
    getDebugPointers() {
      return {
        joyId: state.joyId,
        lookId: state.lookId,
        sx: state.sx,
        sy: state.sy,
        enabled: state.enabled,
      };
    },

    reset,
  };
}
