// Babylon.js 極簡 3D 排球場、低多邊形佔位對手與第一人稱鏡頭／雙手結構
// 座標系（公尺、Y 向上、Babylon 左手系）：
//   +X = 面向球網之右側（右標誌竿、對方 4 號位主攻）
//   -X = 面向球網之左側（中線、對方舉球員）
//   +Z = 面向球網（球網 z = 0，我方在 z < 0，對方在 z > 0）

import { COURT, HANDS_SPEC, OPPONENTS_V01 } from './config.js';

function makeMat(scene, name, hex, opts = {}) {
  const mat = new BABYLON.StandardMaterial(name, scene);
  mat.diffuseColor = BABYLON.Color3.FromHexString(hex);
  mat.specularColor = opts.specular
    ? BABYLON.Color3.FromHexString(opts.specular)
    : new BABYLON.Color3(0.04, 0.04, 0.04);
  if (opts.emissive) {
    mat.emissiveColor = BABYLON.Color3.FromHexString(opts.emissive);
  }
  if (opts.alpha != null) {
    mat.alpha = opts.alpha;
  }
  if (opts.backFaceCulling === false) {
    mat.backFaceCulling = false;
  }
  return mat;
}

// 程式產生真實細線 10 cm 球網網格貼圖（高透光度，不遮暗對面球場）
function createNetGridTexture(scene) {
  const size = 128;
  const tex = new BABYLON.DynamicTexture('netGridTex', { width: size, height: size }, scene, true);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  // 約 3% 細網線覆蓋率（模擬 2~3 mm 排球網繩，其餘 97% 完全透明）
  ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
  ctx.fillRect(0, 0, size, 3);
  ctx.fillRect(0, 0, 3, size);
  tex.hasAlpha = true;
  tex.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
  tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  tex.uScale = 95; // 9.5 m / 0.10 m = 95 格（標準 10 cm 網目）
  tex.vScale = 9;  // 0.88 m / 0.10 m ≈ 9 格
  tex.update();
  return tex;
}

// 程式產生標誌竿紅白 10 cm 相間條紋貼圖
function createAntennaTexture(scene) {
  const tex = new BABYLON.DynamicTexture('antennaTex', { width: 32, height: 360 }, scene, false);
  const ctx = tex.getContext();
  const bands = 18; // 1.80 m / 0.10 m = 18 節
  const bh = 360 / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, i * bh, 32, bh + 0.5);
  }
  tex.update();
  return tex;
}

function buildCourt(scene) {
  const root = new BABYLON.TransformNode('courtRoot', scene);

  // 無障礙外圍地板（極簡淺冷灰）
  const freeW = COURT.WIDTH + COURT.FREE_ZONE_X * 2;
  const freeL = COURT.LENGTH + COURT.FREE_ZONE_Z * 2;
  const outerFloor = BABYLON.MeshBuilder.CreateGround(
    'outerFloor',
    { width: freeW, height: freeL },
    scene,
  );
  outerFloor.parent = root;
  outerFloor.position.y = 0;
  outerFloor.material = makeMat(scene, 'outerFloorMat', '#dce3ec');
  outerFloor.freezeWorldMatrix();

  // 場內木質調霧面地板（9m x 18m）
  const playFloor = BABYLON.MeshBuilder.CreateGround(
    'playFloor',
    { width: COURT.WIDTH, height: COURT.LENGTH },
    scene,
  );
  playFloor.parent = root;
  playFloor.position.y = 0.002;
  playFloor.material = makeMat(scene, 'playFloorMat', '#e6cca7');
  playFloor.freezeWorldMatrix();

  // 前排攻擊區微深色階（視覺辨識三米區尺度）
  const frontZone = BABYLON.MeshBuilder.CreateGround(
    'frontZone',
    { width: COURT.WIDTH, height: COURT.ATTACK_LINE * 2 },
    scene,
  );
  frontZone.parent = root;
  frontZone.position.y = 0.003;
  frontZone.material = makeMat(scene, 'frontZoneMat', '#dfb886');
  frontZone.freezeWorldMatrix();

  // 標準 5 cm 白色場線
  const lineMat = makeMat(scene, 'lineMat', '#ffffff', { emissive: '#333842' });
  const lw = COURT.LINE_W;
  const yLine = 0.006;

  const addLine = (name, w, d, x, z) => {
    const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: 0.004, depth: d }, scene);
    m.parent = root;
    m.position.set(x, yLine, z);
    m.material = lineMat;
    m.freezeWorldMatrix();
    return m;
  };

  // 左右邊線（x = ±4.5）
  addLine('sidelineL', lw, COURT.LENGTH, -COURT.HALF_W + lw / 2, 0);
  addLine('sidelineR', lw, COURT.LENGTH, COURT.HALF_W - lw / 2, 0);
  // 兩端底線（z = ±9.0）
  addLine('endlineNear', COURT.WIDTH, lw, 0, -COURT.HALF_L + lw / 2);
  addLine('endlineFar', COURT.WIDTH, lw, 0, COURT.HALF_L - lw / 2);
  // 中線（z = 0）
  addLine('centerLine', COURT.WIDTH, lw, 0, 0);
  // 我方與對方三米攻擊線（z = ±3.0）
  addLine('attackLineNear', COURT.WIDTH, lw, 0, -COURT.ATTACK_LINE);
  addLine('attackLineFar', COURT.WIDTH, lw, 0, COURT.ATTACK_LINE);

  // 三米線外側官方虛線延伸（每側 5 段 15cm 實線、間隔 20cm）
  for (const side of [-1, 1]) {
    for (const zSign of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const xDash = side * (COURT.HALF_W + 0.20 + i * 0.35 + 0.075);
        addLine(`atkDash_${side}_${zSign}_${i}`, 0.15, lw, xDash, zSign * COURT.ATTACK_LINE);
      }
    }
  }

  // 極簡室內體育館遠景背景（提供轉頭時的空間深度與水平參考，無雜亂裝飾）
  const wallMat = makeMat(scene, 'wallMat', '#edf1f6');
  const trimMat = makeMat(scene, 'trimMat', '#cbd5e1');
  const pillarMat = makeMat(scene, 'pillarMat', '#d6dde6');
  const wallH = 9.0;
  const wx = freeW / 2;
  const wz = freeL / 2;

  const makeWall = (name, w, h, d, x, y, z, mat) => {
    const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.parent = root;
    m.position.set(x, y, z);
    m.material = mat;
    m.freezeWorldMatrix();
    return m;
  };

  makeWall('wallFar', freeW, wallH, 0.2, 0, wallH / 2, wz, wallMat);
  makeWall('wallNear', freeW, wallH, 0.2, 0, wallH / 2, -wz, wallMat);
  makeWall('wallLeft', 0.2, wallH, freeL, -wx, wallH / 2, 0, wallMat);
  makeWall('wallRight', 0.2, wallH, freeL, wx, wallH / 2, 0, wallMat);

  // 2.4m 高度腰線（幫助判斷視線水平與網高比例）
  makeWall('trimFar', freeW, 0.14, 0.24, 0, 2.43, wz - 0.02, trimMat);
  makeWall('trimLeft', 0.24, 0.14, freeL, -wx + 0.02, 2.43, 0, trimMat);
  makeWall('trimRight', 0.24, 0.14, freeL, wx - 0.02, 2.43, 0, trimMat);

  // 兩側低調立柱（強化左右橫移的速度感與空間定位）
  for (let z = -10; z <= 10; z += 5) {
    makeWall(`pillarL_${z}`, 0.35, wallH, 0.35, -wx + 0.2, wallH / 2, z, pillarMat);
    makeWall(`pillarR_${z}`, 0.35, wallH, 0.35, wx - 0.2, wallH / 2, z, pillarMat);
  }
}

function buildNetAssembly(scene, initialNetHeight) {
  const postsRoot = new BABYLON.TransformNode('netPostsRoot', scene);
  const netMoveRoot = new BABYLON.TransformNode('netMoveRoot', scene);

  const postMat = makeMat(scene, 'postMat', '#2563eb');
  const postPadMat = makeMat(scene, 'postPadMat', '#94a3b8');
  const tapeMat = makeMat(scene, 'tapeMat', '#f8fafc', { emissive: '#3b4252' });
  const sideBandMat = makeMat(scene, 'sideBandMat', '#f8fafc');
  const cableMat = makeMat(scene, 'cableMat', '#334155');

  // 左右球柱（固定於地面）
  for (const side of [-1, 1]) {
    const post = BABYLON.MeshBuilder.CreateCylinder(
      `netPost_${side}`,
      { diameter: 0.11, height: 2.65, tessellation: 12 },
      scene,
    );
    post.parent = postsRoot;
    post.position.set(side * COURT.POST_X, 1.325, 0);
    post.material = postMat;
    post.freezeWorldMatrix();

    const pad = BABYLON.MeshBuilder.CreateCylinder(
      `netPad_${side}`,
      { diameter: 0.16, height: 1.9, tessellation: 12 },
      scene,
    );
    pad.parent = postsRoot;
    pad.position.set(side * COURT.POST_X, 0.95, 0);
    pad.material = postPadMat;
    pad.freezeWorldMatrix();
  }

  // 可隨網高設定即時升降的球網本體（netMoveRoot.position.y = netHeightM）
  const netSpan = COURT.WIDTH + 0.5;
  const bandH = COURT.NET_BAND_H;

  // 上白帶（頂緣位於 y = 0，即世界高度 netHeightM）
  const topTape = BABYLON.MeshBuilder.CreateBox(
    'netTopTape',
    { width: netSpan, height: COURT.TOP_TAPE_H, depth: 0.022 },
    scene,
  );
  topTape.parent = netMoveRoot;
  topTape.position.set(0, -COURT.TOP_TAPE_H / 2, 0);
  topTape.material = tapeMat;

  // 下白帶（底緣位於 y = -1.0）
  const botTape = BABYLON.MeshBuilder.CreateBox(
    'netBotTape',
    { width: netSpan, height: COURT.BOT_TAPE_H, depth: 0.018 },
    scene,
  );
  botTape.parent = netMoveRoot;
  botTape.position.set(0, -bandH + COURT.BOT_TAPE_H / 2, 0);
  botTape.material = tapeMat;

  // 左右張力鋼索連接到球柱
  const topCable = BABYLON.MeshBuilder.CreateCylinder(
    'topCable',
    { diameter: 0.01, height: COURT.POST_X * 2, tessellation: 6 },
    scene,
  );
  topCable.parent = netMoveRoot;
  topCable.rotation.z = Math.PI / 2;
  topCable.position.set(0, -0.015, 0);
  topCable.material = cableMat;

  // 網格主面（使用細線透明材質，確保對面場地清晰明亮不被遮暗）
  const netPlane = BABYLON.MeshBuilder.CreatePlane(
    'netMeshPlane',
    { width: netSpan, height: bandH - COURT.TOP_TAPE_H - COURT.BOT_TAPE_H, sideOrientation: BABYLON.Mesh.DOUBLESIDE },
    scene,
  );
  netPlane.parent = netMoveRoot;
  netPlane.position.set(0, -COURT.TOP_TAPE_H - (bandH - COURT.TOP_TAPE_H - COURT.BOT_TAPE_H) / 2, 0);
  const netTex = createNetGridTexture(scene);
  const netMat = new BABYLON.StandardMaterial('netGridMat', scene);
  netMat.diffuseTexture = netTex;
  netMat.useAlphaFromDiffuseTexture = true;
  netMat.emissiveColor = new BABYLON.Color3(0.14, 0.17, 0.22);
  netMat.specularColor = new BABYLON.Color3(0, 0, 0);
  netMat.disableLighting = true;
  netMat.backFaceCulling = false;
  netPlane.material = netMat;

  // 左右邊線白帶（x = ±4.5）
  for (const side of [-1, 1]) {
    const sb = BABYLON.MeshBuilder.CreateBox(
      `sideBand_${side}`,
      { width: 0.05, height: bandH, depth: 0.024 },
      scene,
    );
    sb.parent = netMoveRoot;
    sb.position.set(side * COURT.ANTENNA_X, -bandH / 2, 0);
    sb.material = sideBandMat;
  }

  // 左右標誌竿（右側 x = +4.5 為 2 號位舉對攔網關鍵視覺錨點）
  const antMat = new BABYLON.StandardMaterial('antennaMat', scene);
  antMat.diffuseTexture = createAntennaTexture(scene);
  antMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
  antMat.emissiveColor = new BABYLON.Color3(0.18, 0.18, 0.18);

  const antLen = bandH + COURT.ANTENNA_ABOVE; // 1.80 m
  const antCenterY = COURT.ANTENNA_ABOVE - antLen / 2;
  for (const side of [-1, 1]) {
    const ant = BABYLON.MeshBuilder.CreateCylinder(
      side > 0 ? 'antennaRight' : 'antennaLeft',
      { diameter: 0.022, height: antLen, tessellation: 10 },
      scene,
    );
    ant.parent = netMoveRoot;
    // 略偏球網中心避免 z-fighting，固定在邊線正上方
    ant.position.set(side * COURT.ANTENNA_X, antCenterY, side > 0 ? -0.014 : 0.014);
    ant.material = antMat;
  }

  netMoveRoot.position.y = initialNetHeight;

  return {
    setNetHeight(h) {
      netMoveRoot.position.y = h;
    },
  };
}

// 建立低多邊形程式佔位球員（無外部模型、極低面數）
function buildLowPolyOpponent(scene, spec) {
  const root = new BABYLON.TransformNode(`opp_${spec.id}`, scene);
  root.position.set(spec.x, 0, spec.z);
  root.rotation.y = spec.faceYaw;

  const s = spec.heightM / 1.85; // 依真實身高等比例縮放
  const jerseyMat = makeMat(scene, `jersey_${spec.id}`, spec.color);
  const shortsMat = makeMat(scene, `shorts_${spec.id}`, '#1e293b');
  const skinMat = makeMat(scene, `skin_${spec.id}`, '#e2b798');
  const shoeMat = makeMat(scene, `shoe_${spec.id}`, '#f8fafc');
  const shadowMat = makeMat(scene, `shadow_${spec.id}`, '#0f172a', { alpha: 0.22 });

  // 腳底接觸圓影（零 GPU 陰影貼圖負擔）
  const disc = BABYLON.MeshBuilder.CreateDisc(
    `disc_${spec.id}`,
    { radius: 0.34 * s, tessellation: 14 },
    scene,
  );
  disc.parent = root;
  disc.rotation.x = Math.PI / 2;
  disc.position.y = 0.009;
  disc.material = shadowMat;

  // 雙腿（微蹲預備站姿）
  for (const side of [-1, 1]) {
    const leg = BABYLON.MeshBuilder.CreateCylinder(
      `leg_${spec.id}_${side}`,
      { diameterTop: 0.13 * s, diameterBottom: 0.10 * s, height: 0.84 * s, tessellation: 8 },
      scene,
    );
    leg.parent = root;
    leg.position.set(side * 0.12 * s, 0.44 * s, 0);
    leg.material = skinMat;

    const shoe = BABYLON.MeshBuilder.CreateBox(
      `shoe_${spec.id}_${side}`,
      { width: 0.11 * s, height: 0.08 * s, depth: 0.24 * s },
      scene,
    );
    shoe.parent = root;
    shoe.position.set(side * 0.12 * s, 0.04 * s, 0.04 * s);
    shoe.material = shoeMat;
  }

  // 短褲
  const shorts = BABYLON.MeshBuilder.CreateBox(
    `shorts_${spec.id}`,
    { width: 0.36 * s, height: 0.26 * s, depth: 0.22 * s },
    scene,
  );
  shorts.parent = root;
  shorts.position.set(0, 0.88 * s, 0);
  shorts.material = shortsMat;

  // 軀幹球衣
  const torso = BABYLON.MeshBuilder.CreateBox(
    `torso_${spec.id}`,
    { width: 0.42 * s, height: 0.52 * s, depth: 0.23 * s },
    scene,
  );
  torso.parent = root;
  torso.position.set(0, 1.26 * s, 0);
  torso.material = jerseyMat;

  // 頭部
  const head = BABYLON.MeshBuilder.CreateSphere(
    `head_${spec.id}`,
    { diameter: 0.23 * s, segments: 10 },
    scene,
  );
  head.parent = root;
  head.position.set(0, 1.67 * s, 0);
  head.material = skinMat;

  // 依角色給予辨識度高的雙臂姿勢（舉球員托球預備、主攻手微張助跑預備）
  const isSetter = spec.role === 'S';
  for (const side of [-1, 1]) {
    const arm = BABYLON.MeshBuilder.CreateCylinder(
      `arm_${spec.id}_${side}`,
      { diameterTop: 0.09 * s, diameterBottom: 0.075 * s, height: 0.56 * s, tessellation: 8 },
      scene,
    );
    arm.parent = root;
    if (isSetter) {
      // 舉球員：雙手舉於額前托球姿勢
      arm.position.set(side * 0.20 * s, 1.56 * s, 0.20 * s);
      arm.rotation.x = -0.95;
      arm.rotation.z = side * 0.24;
    } else {
      // 攻擊手：雙手自然微屈預備助跑
      arm.position.set(side * 0.28 * s, 1.20 * s, 0.08 * s);
      arm.rotation.x = -0.35;
      arm.rotation.z = -side * 0.18;
    }
    arm.material = skinMat;
  }

  return root;
}

// 第一人稱雙手與前臂佔位結構（不做完整身體、不做低頭看腳；預留 v0.3 舉手封網與防交錯間距）
function buildFirstPersonHands(scene) {
  const rigRoot = new BABYLON.TransformNode('fpHandsRig', scene);
  const skinMat = makeMat(scene, 'fpSkinMat', '#e6be9e');
  const sleeveMat = makeMat(scene, 'fpSleeveMat', '#2563eb');

  const hw = HANDS_SPEC.HALF_WIDTH_M;
  const fwd = HANDS_SPEC.READY_FORWARD_M;
  const drop = HANDS_SPEC.READY_DROP_EYE_M;

  const sides = {};
  for (const side of [-1, 1]) {
    const armGroup = new BABYLON.TransformNode(`fpArm_${side}`, scene);
    armGroup.parent = rigRoot;
    // 嚴格以 ±hw 分離，確保左右手掌與前臂永不向內交錯
    armGroup.position.set(side * hw, -drop, fwd);
    armGroup.rotation.x = -0.32;
    armGroup.rotation.y = -side * 0.08;

    // 前臂
    const forearm = BABYLON.MeshBuilder.CreateCylinder(
      `fpForearm_${side}`,
      { diameterTop: 0.068, diameterBottom: 0.086, height: 0.30, tessellation: 10 },
      scene,
    );
    forearm.parent = armGroup;
    forearm.position.set(0, -0.17, -0.05);
    forearm.rotation.x = 0.28;
    forearm.material = skinMat;

    // 護腕（藍色點綴，強化第一人稱視覺層次）
    const cuff = BABYLON.MeshBuilder.CreateCylinder(
      `fpCuff_${side}`,
      { diameter: 0.078, height: 0.055, tessellation: 10 },
      scene,
    );
    cuff.parent = armGroup;
    cuff.position.set(0, -0.06, -0.02);
    cuff.rotation.x = 0.28;
    cuff.material = sleeveMat;

    // 手掌（張開預備封網手型）
    const palm = BABYLON.MeshBuilder.CreateBox(
      `fpPalm_${side}`,
      { width: 0.105, height: 0.145, depth: 0.028 },
      scene,
    );
    palm.parent = armGroup;
    palm.position.set(0, 0.035, 0.01);
    palm.material = skinMat;

    // 拇指（朝內側微張，辨識左右手）
    const thumb = BABYLON.MeshBuilder.CreateBox(
      `fpThumb_${side}`,
      { width: 0.028, height: 0.075, depth: 0.024 },
      scene,
    );
    thumb.parent = armGroup;
    thumb.position.set(-side * 0.062, 0.015, 0.012);
    thumb.rotation.z = side * 0.45;
    thumb.material = skinMat;

    sides[side < 0 ? 'left' : 'right'] = armGroup;
  }

  return {
    root: rigRoot,
    left: sides.left,
    right: sides.right,
    // 更新雙手位置：錨定於面向球網的身體朝向，轉頭看舉球員時雙手留在網前不擋視線
    update(interp) {
      rigRoot.position.set(interp.x, interp.eyeY, interp.z);
      // 身體略微跟隨視角最多 ±10 度，維持攔網正對球網的穩定結構
      const torsoYaw = Math.max(-0.18, Math.min(0.18, interp.yaw * 0.14));
      rigRoot.rotation.y = torsoYaw;
      rigRoot.rotation.z = interp.comRoll * 0.65;
    },
    // v0.3 預留：檢查目前雙手掌世界座標間距（確保不交錯）
    getHandSeparationM() {
      sides.left.computeWorldMatrix(true);
      sides.right.computeWorldMatrix(true);
      return BABYLON.Vector3.Distance(
        sides.left.getAbsolutePosition(),
        sides.right.getAbsolutePosition(),
      );
    },
  };
}

export function createSceneController(canvas, settings) {
  const engine = new BABYLON.Engine(canvas, true, {
    preserveDrawingBuffer: false,
    stencil: false,
    powerPreference: 'high-performance',
    antialias: true,
  });

  // 適度限制高 DPI 手機像素倍率，兼顧 Pixel 9a 銳利度與 60 FPS 效能預算
  const capDpr = Math.min(window.devicePixelRatio || 1, 2);
  engine.setHardwareScalingLevel(1 / capDpr);

  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.93, 0.95, 0.97, 1.0);
  scene.ambientColor = new BABYLON.Color3(0.28, 0.30, 0.34);

  // 柔和明亮的極簡室內燈光（無即時陰影貼圖，保持低耗且地板不過曝）
  const hemi = new BABYLON.HemisphericLight('hemiLight', new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.96;
  hemi.groundColor = new BABYLON.Color3(0.76, 0.78, 0.82);

  const dir = new BABYLON.DirectionalLight('dirLight', new BABYLON.Vector3(-0.35, -1, 0.45), scene);
  dir.intensity = 0.28;

  // 第一人稱攝影機（鎖定水平 FOV 模式，便於實測手機橫向視野）
  const camera = new BABYLON.FreeCamera('fpCam', new BABYLON.Vector3(0, 1.6, -0.85), scene);
  camera.fovMode = BABYLON.Camera.FOVMODE_HORIZONTAL_FIXED;
  camera.fov = (settings.fovDeg * Math.PI) / 180;
  camera.minZ = 0.08;
  camera.maxZ = 75;
  // 嚴禁任何 Babylon 內建控制或自動目標鎖定
  camera.inputs.clear();

  buildCourt(scene);
  const netCtrl = buildNetAssembly(scene, settings.netHeightM);
  const opponents = OPPONENTS_V01.map((spec) => buildLowPolyOpponent(scene, spec));
  const handsRig = buildFirstPersonHands(scene);

  return {
    engine,
    scene,
    camera,
    opponents,
    handsRig,

    applySettings(nextSettings) {
      camera.fov = (nextSettings.fovDeg * Math.PI) / 180;
      netCtrl.setNetHeight(nextSettings.netHeightM);
    },

    // 依物理插值結果更新鏡頭與雙手結構（絕無自動追球／自動轉向／自動回正）
    syncFromSim(interp) {
      camera.position.set(interp.x, interp.eyeY, interp.z);
      // Babylon 左手系 FreeCamera：rotation.y 正值向右轉、rotation.x 負值抬頭仰望
      camera.rotation.set(-interp.pitch, interp.yaw, interp.comRoll);
      handsRig.update(interp);
    },

    render() {
      scene.render();
    },

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      engine.setHardwareScalingLevel(1 / dpr);
      engine.resize();
    },
  };
}
