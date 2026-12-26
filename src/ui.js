// 繁體中文白色極簡介面管理：HUD、全螢幕切換、暫停／設定面板、直向鎖定提示與可收合除錯列

import { SPEED_PRESETS, SETTING_LIMITS, computeEyeHeight, clamp } from './config.js';

export function createUI(els, settings, callbacks) {
  let debugOpen = false;
  let paused = false;
  let portraitBlocked = false;

  // ---------- 設定面板同步 ----------
  function syncSettingsControls() {
    if (els.inFov) els.inFov.value = String(settings.fovDeg);
    if (els.valFov) els.valFov.textContent = `${settings.fovDeg}°`;

    if (els.inHeight) els.inHeight.value = String(settings.heightCm);
    if (els.valHeight) {
      const eyeM = computeEyeHeight(settings.heightCm).toFixed(2);
      els.valHeight.textContent = `${settings.heightCm} cm（眼高 ${eyeM} m）`;
    }

    if (els.inReach) els.inReach.value = String(settings.blockReachCm);
    if (els.valReach) els.valReach.textContent = `${settings.blockReachCm} cm`;

    if (els.inNet) els.inNet.value = settings.netHeightM.toFixed(2);
    if (els.valNet) els.valNet.textContent = `${settings.netHeightM.toFixed(2)} m`;

    if (els.inSens) els.inSens.value = settings.lookSens.toFixed(2);
    if (els.valSens) els.valSens.textContent = `${settings.lookSens.toFixed(2)}x`;

    if (els.speedBtns) {
      for (const btn of els.speedBtns) {
        const key = btn.dataset.speed;
        btn.classList.toggle('active', key === settings.speedPreset);
        btn.setAttribute('aria-pressed', key === settings.speedPreset ? 'true' : 'false');
      }
    }
  }

  function updateSetting(key, value) {
    settings[key] = value;
    syncSettingsControls();
    if (callbacks.onSettingsChange) callbacks.onSettingsChange(settings);
  }

  // 即時滑桿綁定
  if (els.inFov) {
    els.inFov.addEventListener('input', () => {
      const v = clamp(Number(els.inFov.value), SETTING_LIMITS.fovDeg.min, SETTING_LIMITS.fovDeg.max);
      updateSetting('fovDeg', Math.round(v));
    });
  }
  if (els.inHeight) {
    els.inHeight.addEventListener('input', () => {
      const v = clamp(Number(els.inHeight.value), SETTING_LIMITS.heightCm.min, SETTING_LIMITS.heightCm.max);
      updateSetting('heightCm', Math.round(v));
    });
  }
  if (els.inReach) {
    els.inReach.addEventListener('input', () => {
      const v = clamp(Number(els.inReach.value), SETTING_LIMITS.blockReachCm.min, SETTING_LIMITS.blockReachCm.max);
      updateSetting('blockReachCm', Math.round(v));
    });
  }
  if (els.inNet) {
    els.inNet.addEventListener('input', () => {
      const v = clamp(Number(els.inNet.value), SETTING_LIMITS.netHeightM.min, SETTING_LIMITS.netHeightM.max);
      updateSetting('netHeightM', Math.round(v * 100) / 100);
    });
  }
  if (els.inSens) {
    els.inSens.addEventListener('input', () => {
      const v = clamp(Number(els.inSens.value), SETTING_LIMITS.lookSens.min, SETTING_LIMITS.lookSens.max);
      updateSetting('lookSens', Math.round(v * 20) / 20);
    });
  }

  // 網高快速預設（男網 2.43 / 女網 2.24）
  if (els.netPresetBtns) {
    for (const btn of els.netPresetBtns) {
      btn.addEventListener('click', () => {
        const h = Number(btn.dataset.net);
        if (Number.isFinite(h)) updateSetting('netHeightM', h);
      });
    }
  }

  // 橫移速度檔位（慢／一般／快）
  if (els.speedBtns) {
    for (const btn of els.speedBtns) {
      btn.addEventListener('click', () => {
        const key = btn.dataset.speed;
        if (SPEED_PRESETS[key]) updateSetting('speedPreset', key);
      });
    }
  }

  // ---------- 全螢幕切換 ----------
  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function syncFullscreenBtn() {
    if (!els.btnFullscreen) return;
    const on = isFullscreen();
    els.btnFullscreen.textContent = on ? '退出全螢幕' : '全螢幕';
    els.btnFullscreen.classList.toggle('active', on);
  }

  async function toggleFullscreen() {
    try {
      if (!isFullscreen()) {
        const target = document.documentElement;
        if (target.requestFullscreen) {
          await target.requestFullscreen({ navigationUI: 'hide' });
        } else if (target.webkitRequestFullscreen) {
          target.webkitRequestFullscreen();
        }
        // 支援時順手鎖定橫向（Android Chrome / Pixel 9a）
        if (screen.orientation && screen.orientation.lock) {
          try {
            await screen.orientation.lock('landscape');
          } catch {
            // 部分瀏覽器不允許鎖定方向，忽略即可
          }
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      }
    } catch {
      // 不支援 Fullscreen API 時靜默處理
    } finally {
      syncFullscreenBtn();
    }
  }

  if (els.btnFullscreen) {
    els.btnFullscreen.addEventListener('click', toggleFullscreen);
  }
  document.addEventListener('fullscreenchange', syncFullscreenBtn);
  document.addEventListener('webkitfullscreenchange', syncFullscreenBtn);

  // ---------- 暫停／繼續／重置 ----------
  if (els.btnPause) {
    els.btnPause.addEventListener('click', () => {
      if (callbacks.onRequestPause) callbacks.onRequestPause();
    });
  }
  if (els.btnResume) {
    els.btnResume.addEventListener('click', () => {
      if (callbacks.onRequestResume) callbacks.onRequestResume();
    });
  }
  if (els.btnResetPos) {
    els.btnResetPos.addEventListener('click', () => {
      if (callbacks.onResetPosition) callbacks.onResetPosition();
    });
  }
  if (els.btnResetDefaults) {
    els.btnResetDefaults.addEventListener('click', () => {
      if (callbacks.onResetDefaults) callbacks.onResetDefaults();
    });
  }

  // ---------- 可收合極簡除錯列 ----------
  function setDebugOpen(open) {
    debugOpen = !!open;
    if (els.debugBar) els.debugBar.classList.toggle('hidden', !debugOpen);
    if (els.btnDebugToggle) {
      els.btnDebugToggle.classList.toggle('active', debugOpen);
      els.btnDebugToggle.textContent = debugOpen ? '隱藏除錯' : '除錯';
    }
  }

  if (els.btnDebugToggle) {
    els.btnDebugToggle.addEventListener('click', () => setDebugOpen(!debugOpen));
  }
  if (els.btnStrafeReset) {
    els.btnStrafeReset.addEventListener('click', () => {
      if (callbacks.onResetStrafe3m) callbacks.onResetStrafe3m();
    });
  }
  // 除錯列即時 FOV 微調（無需進暫停即可邊看 3D 邊測手機視野負擔）
  if (els.btnFovDec) {
    els.btnFovDec.addEventListener('click', () => {
      const next = clamp(settings.fovDeg - 2, SETTING_LIMITS.fovDeg.min, SETTING_LIMITS.fovDeg.max);
      updateSetting('fovDeg', next);
    });
  }
  if (els.btnFovInc) {
    els.btnFovInc.addEventListener('click', () => {
      const next = clamp(settings.fovDeg + 2, SETTING_LIMITS.fovDeg.min, SETTING_LIMITS.fovDeg.max);
      updateSetting('fovDeg', next);
    });
  }

  // 初始化狀態
  syncSettingsControls();
  syncFullscreenBtn();
  setDebugOpen(false);

  return {
    syncSettingsControls,
    setDebugOpen,

    setBallCount(n) {
      if (els.ballCount) els.ballCount.textContent = String(n);
    },

    setOverlayState(isPaused, isPortrait, reasonText = '') {
      paused = !!isPaused;
      portraitBlocked = !!isPortrait;
      if (els.portraitOverlay) {
        els.portraitOverlay.classList.toggle('hidden', !portraitBlocked);
      }
      if (els.pauseOverlay) {
        // 直向提示優先顯示；轉回橫向時若仍在暫停態則顯示暫停面板
        els.pauseOverlay.classList.toggle('hidden', portraitBlocked || !paused);
      }
      if (els.pauseReason && reasonText) {
        els.pauseReason.textContent = reasonText;
      }
    },

    updateDebugBar(sim) {
      if (!debugOpen) return;
      const p = sim.player;
      if (els.dbgPos) {
        els.dbgPos.textContent = `(${p.x.toFixed(2)}, ${p.z.toFixed(2)}) m`;
      }
      if (els.dbgVx) {
        const sign = p.vx > 0.01 ? '+' : '';
        els.dbgVx.textContent = `${sign}${p.vx.toFixed(2)} m/s`;
      }
      if (els.dbgFov) {
        els.dbgFov.textContent = `${settings.fovDeg}°`;
      }
      if (els.dbg3m) {
        const m = sim.strafe3m;
        if (m.active) {
          const elap = Math.max(0, sim.t - m.startT);
          els.dbg3m.textContent = `量測中 ${m.dist.toFixed(2)}m (${elap.toFixed(2)}s)`;
        } else if (m.lastTimeSec != null) {
          const dirTxt = m.lastDir > 0 ? '→' : '←';
          els.dbg3m.textContent = `${m.lastTimeSec.toFixed(2)} s (${dirTxt})`;
        } else {
          els.dbg3m.textContent = '待橫移 3m';
        }
      }
    },
  };
}
