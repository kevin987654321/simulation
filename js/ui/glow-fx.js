// AcornTrade｜流光特效、陀螺儀授權、iOS 加入主畫面提示、流光強度
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    /* =========================================
       ✨ 流光特效 (Glow Border FX)
       桌機：滑鼠移動追蹤，只有滑鼠所在的卡片邊框會亮起（與參考版本行為一致）。
       手機：改由陀螺儀（裝置傾斜）驅動虛擬光源位置，效果自動減弱；
             不需要使用者持續觸摸螢幕，且游標/光源正下方不會出現填色光暈，
             只有卡片「邊框」會依距離發亮。
       手機（手指觸控）：手指觸摸/滑動時，比照桌機游標即時追蹤觸點位置呈現流光，
             手指放開（touchend/touchcancel）時立即消失；可於「系統設定」關閉。
             與陀螺儀模式各自獨立（各自使用不同的啟動 class），互不影響。
       ========================================= */
    const GlowFX = (function () {
        let rafId = null;         // 桌機滑鼠／陀螺儀共用（兩者互斥，共用排程不會有競爭問題）
        let touchRafId = null;    // 觸控使用獨立排程佇列，避免陀螺儀高頻更新把觸控的更新請求「餓死」
        let gyroActive = false;
        let gyroBaseline = null;
        const TOUCH_ACTIVE_CLASS = 'glow-touch-active';

        function isTouchDevice() {
            return (('ontouchstart' in window) || navigator.maxTouchPoints > 0) &&
                   window.matchMedia('(pointer: coarse)').matches;
        }

        // 設定中可關閉「手指觸控流光特效」，預設開啟（未設定過視為開啟）
        function isTouchGlowEnabled() {
            return localStorage.getItem('SETTING_GLOW_TOUCH_ENABLE') !== 'false';
        }

        function updateTargets(clientX, clientY, activeClass) {
            const panels = document.querySelectorAll('.glass-panel, .glow-line, .glow-divide-top, .chart-glow-btn');
            for (let i = 0; i < panels.length; i++) {
                const el = panels[i];
                // 📱 手機陀螺儀／觸控模式：跳過「非目前顯示頁面」內的元件。
                // .view-section 未啟用時是 opacity:0（非 display:none），仍佔滿版面，
                // 不會被下方的可視範圍檢查排除掉，导致每一幀都要對所有分頁裡的大量卡片
                // 做 getBoundingClientRect（觸發 layout）與樣式寫入，這正是手機卡頓、發熱的主因。
                // 這裡只在陀螺儀／觸控路徑套用此優化；桌機滑鼠模式與不屬於任何分頁的元件（彈窗、
                // 共用交易面板等）不受影響，維持原本行為。
                if (activeClass) {
                    const section = el.closest('.view-section');
                    if (section && !section.classList.contains('active')) continue;
                }
                const rect = el.getBoundingClientRect();
                if (rect.bottom < -80 || rect.top > window.innerHeight + 80 || rect.right < -80 || rect.left > window.innerWidth + 80) continue;
                el.style.setProperty('--gx', (clientX - rect.left) + 'px');
                el.style.setProperty('--gy', (clientY - rect.top) + 'px');
                if (activeClass && !el.classList.contains(activeClass)) el.classList.add(activeClass);
            }
        }

        function schedule(clientX, clientY, activeClass) {
            if (rafId) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                updateTargets(clientX, clientY, activeClass);
            });
        }

        // --- 桌機：滑鼠追蹤 ---
        document.addEventListener('mousemove', (e) => {
            if (gyroActive) return;
            schedule(e.clientX, e.clientY, false);
        }, { passive: true });

        // --- 手機：陀螺儀驅動虛擬光源 ---
        function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

        function handleOrientation(e) {
            if (e.beta === null || e.beta === undefined || e.gamma === null || e.gamma === undefined) return;
            if (!gyroBaseline) gyroBaseline = { beta: e.beta, gamma: e.gamma };

            const dBeta = clamp(e.beta - gyroBaseline.beta, -35, 35);
            const dGamma = clamp(e.gamma - gyroBaseline.gamma, -35, 35);

            const vx = window.innerWidth / 2 + (dGamma / 35) * (window.innerWidth * 0.5);
            const vy = window.innerHeight / 2 + (dBeta / 35) * (window.innerHeight * 0.5);

            schedule(vx, vy, 'glow-gyro-active');
        }

        function activateGyro() {
            if (gyroActive) return;
            gyroActive = true;
            gyroBaseline = null;
            window.addEventListener('deviceorientation', handleOrientation, true);
        }

        // --- 手機：手指觸控追蹤（跟隨手指位置，放開即消失） ---
        // 🩹 使用獨立的 touchRafId，不與陀螺儀共用排程佇列：
        // 陀螺儀的 deviceorientation 事件觸發頻率非常高，若與觸控共用同一個
        // requestAnimationFrame 排程，陀螺儀啟用時會幾乎持續佔滿排程空檔，
        // 導致觸控的更新請求永遠排不進去（看起來像完全沒有反應）。
        //
        // 🩹 與陀螺儀「目前頁面所有卡片一起依距離發光」的機制不同，觸控改成
        // 比照桌機滑鼠 :hover 的行為：用 elementFromPoint 找出手指實際壓著的
        // 那張卡片，只讓「這一張」卡片發光（其餘卡片不受影響）；手指移動到別
        // 張卡片上時，前一張會自動熄滅。.view-section 未啟用時帶有
        // pointer-events:none，elementFromPoint 天生就會跳過非目前頁面的卡片，
        // 不需要再另外判斷。
        //
        // 🩹 放開手指時，除了移除已啟用的 class，也要 cancelAnimationFrame()
        // 取消掉「還沒來得及執行」的排程：若最後一次 touchmove 排到下一影格才
        // 執行，而 touchend 是在那一影格「之前」同步觸發並清除 class，那個晚一
        // 步才執行的 touchmove 回呼會在清除之後又把 class 加回去，造成流光殘
        // 留在畫面上（帶角度滑開時，手指離開前幾乎都會多觸發一次 touchmove，
        // 所以特別容易發生；純垂直上抬則較少觸發，才會看起來「沒事」）。
        let touchActiveEl = null;

        function updateTouchTarget(clientX, clientY) {
            const hit = document.elementFromPoint(clientX, clientY);
            const panel = hit ? hit.closest('.glass-panel, .glow-line, .glow-divide-top, .chart-glow-btn') : null;
            if (panel !== touchActiveEl) {
                if (touchActiveEl) touchActiveEl.classList.remove(TOUCH_ACTIVE_CLASS);
                touchActiveEl = panel;
                if (touchActiveEl) touchActiveEl.classList.add(TOUCH_ACTIVE_CLASS);
            }
            if (touchActiveEl) {
                const rect = touchActiveEl.getBoundingClientRect();
                touchActiveEl.style.setProperty('--gx', (clientX - rect.left) + 'px');
                touchActiveEl.style.setProperty('--gy', (clientY - rect.top) + 'px');
            }
        }

        function scheduleTouch(clientX, clientY) {
            if (touchRafId) return;
            touchRafId = requestAnimationFrame(() => {
                touchRafId = null;
                updateTouchTarget(clientX, clientY);
            });
        }

        function clearTouchGlow() {
            if (touchRafId) { cancelAnimationFrame(touchRafId); touchRafId = null; } // 取消尚未執行的排程，避免殘留
            if (touchActiveEl) { touchActiveEl.classList.remove(TOUCH_ACTIVE_CLASS); touchActiveEl = null; }
        }

        function handleTouch(e) {
            if (!isTouchGlowEnabled()) return;
            if (!e.touches || !e.touches.length) return;
            const t = e.touches[0];
            scheduleTouch(t.clientX, t.clientY);
        }

        document.addEventListener('touchstart', handleTouch, { passive: true });
        document.addEventListener('touchmove', handleTouch, { passive: true });
        // 手指放開／被中斷（如來電、切換 App）時，立即清除流光效果
        document.addEventListener('touchend', clearTouchGlow, { passive: true });
        document.addEventListener('touchcancel', clearTouchGlow, { passive: true });

        return { activateGyro, isTouchDevice, clearTouchGlow };
    })();

    /* =========================================
       ✨ 陀螺儀權限機制
       - iOS 13+：DeviceOrientationEvent.requestPermission()，必須在使用者手勢中呼叫
       - Android 等裝置：不需手動要求權限，偵測到 API 存在即可直接綁定
       - 使用 localStorage 記錄「是否已詢問過」與「授權結果」，僅首次載入詢問一次
       ========================================= */
    const GYRO_STATUS_KEY = 'GYRO_PERMISSION_STATUS';   // 'granted' | 'denied'
    const GYRO_SEEN_KEY = 'GYRO_ONBOARDING_SEEN';       // '1' 代表已經詢問過（無論結果為何）

    function updateGyroPermissionUI() {
        const btn = document.getElementById('gyro-permission-btn');
        const desc = document.getElementById('gyro-permission-desc');
        if (!btn) return;
        const status = localStorage.getItem(GYRO_STATUS_KEY);
        if (status === 'granted') {
            btn.innerHTML = '<i class="fa-solid fa-check"></i>重新授權';
            if (desc) desc.textContent = '陀螺儀已授權，手機版流光特效會依裝置傾斜方向呈現。因iOS限制，每次重啟App需要重新授權(重新整理不需要)';
        } else {
            btn.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> 授權';
            if (desc) desc.textContent = status === 'denied'
                ? '目前尚未授權陀螺儀，點擊按鈕可重新請求權限'
                : '授權後，流光特效可依裝置傾斜方向呈現。因iOS限制，每次重啟App需要重新授權(重新整理不需要)';
        }
    }

    async function requestGyroPermission(fromSettings) {
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                // iOS 13+：務必在使用者手勢（click）中同步呼叫，不可先 await 其他非同步流程
                const result = await DeviceOrientationEvent.requestPermission();
                if (result === 'granted') {
                    localStorage.setItem(GYRO_STATUS_KEY, 'granted');
                    GlowFX.activateGyro();
                } else {
                    localStorage.setItem(GYRO_STATUS_KEY, 'denied');
                }
            } else if (typeof DeviceOrientationEvent !== 'undefined') {
                // Android 等不需手動授權的裝置
                localStorage.setItem(GYRO_STATUS_KEY, 'granted');
                GlowFX.activateGyro();
            } else {
                localStorage.setItem(GYRO_STATUS_KEY, 'denied');
            }
        } catch (err) {
            localStorage.setItem(GYRO_STATUS_KEY, 'denied');
        }
        localStorage.setItem(GYRO_SEEN_KEY, '1');
        updateGyroPermissionUI();
        if (fromSettings) {
            const s = localStorage.getItem(GYRO_STATUS_KEY);
            triggerDynamicFeedback(s === 'granted' ? '陀螺儀已授權！' : '未取得陀螺儀權限', s === 'granted' ? 'buy' : 'gray', null, null);
        }
    }
    window.requestGyroPermission = requestGyroPermission;

    function initGyroOnboarding() {
        // 已取消手機版首次進站自動跳出的陀螺儀授權視窗；使用者可自行於「設定」頁手動點擊授權
        updateGyroPermissionUI();
        if (!GlowFX.isTouchDevice()) return; // 僅手機/觸控裝置需要處理

        const status = localStorage.getItem(GYRO_STATUS_KEY);
        if (status === 'granted') { GlowFX.activateGyro(); return; }
        // 不再自動跳出授權視窗，僅靜靜等待使用者於設定頁手動授權
    }

    /* =========================================
       📲 iOS Safari「加入主畫面」引導彈窗
       僅在「iOS 裝置」且「非以獨立網頁 App 模式啟動」時，於啟動時跳出提示，
       引導使用者以 Safari 加入主畫面以獲得全螢幕體驗；可勾選「不再提示」關閉。
       ========================================= */
    const IOS_A2HS_DONTSHOW_KEY = 'IOS_A2HS_DONTSHOW';

    function isIosDevice() {
        const ua = window.navigator.userAgent || '';
        const isIPhoneIpadIpod = /iPad|iPhone|iPod/.test(ua);
        // iPadOS 13+ 的 UA 會模擬成 Mac，需另外用觸控點數判斷
        const isIpadOS13Plus = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
        return isIPhoneIpadIpod || isIpadOS13Plus;
    }

    function isRunningAsWebApp() {
        // iOS Safari：加入主畫面後以獨立模式啟動會有 navigator.standalone === true
        // 一般瀏覽器規範：display-mode: standalone
        return window.navigator.standalone === true
            || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    }

    function initIosAddToHomeScreenPrompt() {
        try {
            if (!isIosDevice() || isRunningAsWebApp()) return;
            if (localStorage.getItem(IOS_A2HS_DONTSHOW_KEY) === '1') return;

            const overlay = document.getElementById('ios-a2hs-overlay');
            const closeBtn = document.getElementById('ios-a2hs-close-btn');
            const dontShowCheckbox = document.getElementById('ios-a2hs-dontshow-checkbox');
            if (!overlay || !closeBtn) return;

            overlay.style.display = 'flex';

            closeBtn.addEventListener('click', () => {
                if (dontShowCheckbox && dontShowCheckbox.checked) {
                    localStorage.setItem(IOS_A2HS_DONTSHOW_KEY, '1');
                }
                overlay.style.display = 'none';
            });
        } catch (e) {
            console.error('iOS 加入主畫面提示初始化失敗', e);
        }
    }

    /* =========================================
       ✨ 流光特效強度設定（系統設定頁滑桿）
       預設 100% = 與參考版本外觀完全相同
       ========================================= */
    function applyGlowIntensity(pct) {
        const f = pct / 100; // 0 ~ 2
        document.documentElement.style.setProperty('--glow-user-strength', f.toFixed(2));
        document.documentElement.style.setProperty('--glow-radius', Math.round(300 * Math.max(f, 0.15)) + 'px');
        document.documentElement.style.setProperty('--glow-brightness', Math.max(f, 0.05).toFixed(2));
    }

    function initGlowIntensityControl() {
        const slider = document.getElementById('cfg-glow-intensity');
        const valDisplay = document.getElementById('cfg-glow-intensity-val');
        const thumb = document.getElementById('glow-jelly-thumb');
        if (!slider) return;

        const saved = parseInt(localStorage.getItem('SETTING_GLOW_INTENSITY'), 10);
        const initVal = isNaN(saved) ? 100 : Math.max(0, Math.min(200, saved));
        slider.value = initVal;
        valDisplay.value = initVal + '%';
        applyGlowIntensity(initVal);
        thumb.style.left = `${((initVal - slider.min) / (slider.max - slider.min)) * 162}px`;

        slider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value, 10);
            valDisplay.value = val + '%';
            localStorage.setItem('SETTING_GLOW_INTENSITY', val);
            applyGlowIntensity(val);
            thumb.style.left = `${((val - e.target.min) / (e.target.max - e.target.min)) * 162}px`;
        });

        // 🩹 修復：流光特效強度拉桿右側數值框，讓使用者可直接輸入數字（原本為 readonly）
        function commitGlowIntensityInput() {
            const min = parseInt(slider.min, 10), max = parseInt(slider.max, 10);
            let val = parseInt(valDisplay.value.replace('%', '').trim(), 10);
            if (isNaN(val)) val = parseInt(slider.value, 10);
            val = Math.max(min, Math.min(max, val));
            slider.value = val;
            valDisplay.value = val + '%';
            localStorage.setItem('SETTING_GLOW_INTENSITY', val);
            applyGlowIntensity(val);
            thumb.style.left = `${((val - min) / (max - min)) * 162}px`;
        }
        valDisplay.addEventListener('change', commitGlowIntensityInput);
        valDisplay.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    }
