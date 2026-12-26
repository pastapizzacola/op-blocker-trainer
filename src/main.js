// 《舉對攔網訓練》v0.1 主入口與 120 Hz 固定步長模擬主迴圈
// 職責：
//   - 串接 config / sim / input / scene / ui
//   - 物理（120 Hz）與渲染（requestAnimationFrame）分離並做插值
//   - 暫停、直向旋轉、visibilitychange、blur 自動暫停並清空所有觸控與速度狀態（T08）
//   - 恢復後重置幀時間戳，絕不補跑遺漏時間

import {
  APP_VERSION,
  SIM,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
} from './config.js';
import {
  createSim,
  applySettingsToSim,
  resetPlayerPose,
  resetStrafe3m,
  clearVelocityAndSyncPrev,
  applyLookDelta,
  stepSim,
  getInterpolatedState,
} from './sim.js';
import { createInput } from './input.js';
import { createSceneController } from './scene.js';
import { createUI } from './ui.js';

function getElements() {
  const $ = (id) => document.getElementById(id);
  return {
    canvas: $('renderCanvas'),
    joyZone: $('joyZone'),
    lookZone: $('lookZone'),
    joyBase: $('joyBase'),
    joyKnob: $('joyKnob'),
    ballCount: $('ballCount'),
    btnDebugToggle: $('btnDebugToggle'),
    btnFullscreen: $('btnFullscreen'),
    btnPause: $('btnPause'),
    pauseOverlay: $('pauseOverlay'),
    pauseReason: $('pauseReason'),
    btnResume: $('btnResume'),
    btnResetPos: $('btnResetPos'),
    btnResetDefaults: $('btnResetDefaults'),
    portraitOverlay: $('portraitOverlay'),
    debugBar: $('debugBar'),
    dbgPos: $('dbgPos'),
    dbgVx: $('dbgVx'),
    dbgFov: $('dbgFov'),
    dbg3m: $('dbg3m'),
    btnStrafeReset: $('btnStrafeReset'),
    btnFovDec: $('btnFovDec'),
    btnFovInc: $('btnFovInc'),
    inFov: $('inFov'),
    valFov: $('valFov'),
    inHeight: $('inHeight'),
    valHeight: $('valHeight'),
    inReach: $('inReach'),
    valReach: $('valReach'),
    inNet: $('inNet'),
    valNet: $('valNet'),
    inSens: $('inSens'),
    valSens: $('valSens'),
    speedBtns: Array.from(document.querySelectorAll('[data-speed]')),
    netPresetBtns: Array.from(document.querySelectorAll('[data-net]')),
  };
}

function isPortraitViewport() {
  return window.innerHeight > window.innerWidth;
}

function boot() {
  if (!window.BABYLON) {
    throw new Error('Babylon.js 尚未載入完成');
  }

  const els = getElements();
  const settings = loadSettings();
  const sim = createSim(settings);
  const sceneCtrl = createSceneController(els.canvas, settings);

  const loop = {
    paused: false,
    portrait: isPortraitViewport(),
    pauseReason: '已暫停',
    accum: 0,
    lastTs: 0,
    debugUiTimer: 0,
  };

  let input = null;
  let ui = null;

  function applyPauseState(reason) {
    if (reason) loop.pauseReason = reason;
    const blocked = loop.paused || loop.portrait;
    if (blocked) {
      // T08：清空輸入、速度與時間累積，恢復時絕不補跑
      if (input) input.setEnabled(false);
      clearVelocityAndSyncPrev(sim);
      loop.accum = 0;
      loop.lastTs = 0;
    } else {
      loop.accum = 0;
      loop.lastTs = 0;
      if (input) input.setEnabled(true);
    }
    if (ui) {
      ui.setOverlayState(loop.paused, loop.portrait, loop.pauseReason);
      ui.updateDebugBar(sim);
    }
  }

  function pause(reason = '已暫停') {
    loop.paused = true;
    applyPauseState(reason);
  }

  function resume() {
    if (loop.portrait) return; // 直向時不可解除暫停，需先轉回橫向
    loop.paused = false;
    applyPauseState('');
  }

  function togglePause() {
    if (loop.portrait) return;
    if (loop.paused) resume();
    else pause('已暫停');
  }

  input = createInput(
    {
      joyZone: els.joyZone,
      lookZone: els.lookZone,
      joyBase: els.joyBase,
      joyKnob: els.joyKnob,
    },
    {
      onTogglePause: togglePause,
    },
  );
  input.setLookSens(settings.lookSens);

  ui = createUI(els, settings, {
    onSettingsChange(next) {
      saveSettings(next);
      applySettingsToSim(sim, next);
      sceneCtrl.applySettings(next);
      input.setLookSens(next.lookSens);
    },
    onRequestPause: () => pause('已暫停'),
    onRequestResume: () => resume(),
    onResetPosition: () => {
      resetPlayerPose(sim, settings);
      sceneCtrl.syncFromSim(getInterpolatedState(sim, 1));
      ui.updateDebugBar(sim);
    },
    onResetDefaults: () => {
      Object.assign(settings, DEFAULT_SETTINGS);
      saveSettings(settings);
      applySettingsToSim(sim, settings);
      sceneCtrl.applySettings(settings);
      input.setLookSens(settings.lookSens);
      ui.syncSettingsControls();
    },
    onResetStrafe3m: () => {
      resetStrafe3m(sim);
      ui.updateDebugBar(sim);
    },
  });

  ui.setBallCount(sim.ballCount);

  // ---------- 生命週期與方向偵測（T08 自動暫停） ----------
  function checkOrientation() {
    const nowPortrait = isPortraitViewport();
    if (nowPortrait && !loop.portrait) {
      loop.portrait = true;
      loop.paused = true; // 轉直後自動暫停，轉回橫向由玩家按繼續（避免意外滑動）
      applyPauseState('裝置曾轉為直向，已自動暫停');
    } else if (!nowPortrait && loop.portrait) {
      loop.portrait = false;
      applyPauseState();
    }
    sceneCtrl.resize();
  }

  window.addEventListener('resize', checkOrientation);
  window.addEventListener('orientationchange', () => {
    setTimeout(checkOrientation, 60);
  });
  if (window.matchMedia) {
    const mq = window.matchMedia('(orientation: portrait)');
    const onMq = () => checkOrientation();
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause('已切換分頁或背景，已自動暫停');
    }
  });
  window.addEventListener('blur', () => {
    pause('視窗失去焦點，已自動暫停');
  });
  window.addEventListener('pagehide', () => {
    pause('頁面進入背景，已自動暫停');
  });

  // 啟動時若處於直向，先鎖定提示轉橫
  if (loop.portrait) {
    loop.paused = true;
  }
  applyPauseState(loop.portrait ? '請旋轉為橫向開始訓練' : '');

  // 初次對齊鏡頭位置
  sceneCtrl.syncFromSim(getInterpolatedState(sim, 1));

  // ---------- 120 Hz 固定物理步長 + 渲染插值主迴圈 ----------
  function frame(ts) {
    requestAnimationFrame(frame);

    const active = !loop.paused && !loop.portrait && !document.hidden;
    if (active) {
      if (loop.lastTs === 0) {
        loop.lastTs = ts;
      }
      const rawDt = Math.max(0, (ts - loop.lastTs) / 1000);
      loop.lastTs = ts;
      const frameDt = Math.min(rawDt, SIM.MAX_FRAME_DT);

      // 轉頭即時套用（不經過固定步延遲，確保手機滑動跟手）
      const look = input.consumeLookDelta(frameDt);
      if (look.dYaw !== 0 || look.dPitch !== 0) {
        applyLookDelta(sim, look.dYaw, look.dPitch);
      }

      // 固定 120 Hz 物理步進
      loop.accum += frameDt;
      const moveCmd = input.getMoveCmd();
      let steps = 0;
      const maxStepsPerFrame = 8;
      while (loop.accum >= SIM.DT && steps < maxStepsPerFrame) {
        stepSim(sim, moveCmd, settings);
        loop.accum -= SIM.DT;
        steps += 1;
      }
      if (steps === maxStepsPerFrame) {
        // 避免低幀率持續累積落後時間
        loop.accum = 0;
      }

      const alpha = loop.accum / SIM.DT;
      sceneCtrl.syncFromSim(getInterpolatedState(sim, alpha));

      // 除錯列約 20 Hz 節流更新 DOM（降低手機 GC 與版面重排）
      loop.debugUiTimer += frameDt;
      if (loop.debugUiTimer >= 0.05) {
        loop.debugUiTimer = 0;
        ui.updateDebugBar(sim);
      }
    } else {
      loop.lastTs = 0;
      loop.accum = 0;
      sceneCtrl.syncFromSim(getInterpolatedState(sim, 1));
    }

    sceneCtrl.render();
  }

  requestAnimationFrame(frame);

  // 供開發除錯與自動化驗收使用之唯讀／受控介面
  window.__opTrainer = {
    version: APP_VERSION,
    sim,
    settings,
    input,
    sceneCtrl,
    ui,
    pause,
    resume,
    getState() {
      return {
        paused: loop.paused,
        portrait: loop.portrait,
        accum: loop.accum,
        ticks: sim.ticks,
        t: sim.t,
        player: { ...sim.player },
        strafe3m: { ...sim.strafe3m },
        pointers: input.getDebugPointers(),
        handSepM: sceneCtrl.handsRig.getHandSeparationM(),
      };
    },
    stepFixed(cmd, count = 1) {
      for (let i = 0; i < count; i++) {
        stepSim(sim, cmd, settings);
      }
      sceneCtrl.syncFromSim(getInterpolatedState(sim, 1));
      ui.updateDebugBar(sim);
    },
  };
}

boot();
