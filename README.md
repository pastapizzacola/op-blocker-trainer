# 舉對攔網訓練（OP Block Trainer）

**目前版本：v0.1 — 移動與視角測試版**

排球第一人稱 3D 攔網訓練（Babylon.js）。玩家為我方右前排 2 號位舉對（OP）。
本版只包含：場地與座標系、第一人稱鏡頭、120 Hz 固定步長移動物理、手機橫向雙指觸控與除錯列。
尚未包含球路攻擊（v0.2）與起跳封手（v0.3）。

## 試玩
- 手機橫向（目標裝置 Pixel 9a）開啟 GitHub Pages 網址，建議先按右上「全螢幕」。
- 左 40% 區：浮動搖桿（固定球場方向：上 = 靠近球網、右 = 往右標誌竿，不隨轉頭旋轉）。
- 右 60% 區：滑動轉頭。
- 桌面除錯：WASD／方向鍵移動、右區拖曳或 Q／E 轉頭、Esc／P 暫停。
- 自動化驗收頁：`tests/verify_v01.html`

## 本機測試
```powershell
# 一般本機
powershell -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 8080
# 模擬 GitHub Pages 子路徑（http://127.0.0.1:8080/op-block-trainer/）
powershell -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 8080 -BasePath op-block-trainer
```

## 改版發佈
修改任何 `src/*.js` 或 `styles.css` 後，先執行
`powershell -ExecutionPolicy Bypass -File .\scripts\stamp.ps1` 更新 `?v=` 內容雜湊，再提交並推送。

> 所有資源皆使用相對路徑，可部署於任何子路徑；外部資源只有 HTTPS 的 Babylon.js CDN。
