// AcornTrade｜雲端同步、手動同步、遠端登入
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 👤 多帳號管理系統
    // 每個帳號各自擁有獨立的 localStorage 資料鍵（storageKey），
    // 預設帳號沿用原本的 DATA_KEY，確保舊資料無痛升級、不遺失。
    // ============================================================
    const ACCOUNTS_META_KEY = "ACORNTRADE_ACCOUNTS";
    const ACTIVE_ACCOUNT_KEY = "ACORNTRADE_ACTIVE_ACCOUNT_ID";
    const CLOUD_SYNC_URL = "https://script.google.com/macros/s/AKfycbygqIVZYbWY-uepN-Oi8ieJxbYjQg1eeHhALg5JdleoXC3-zrge2RgivQaWxmwp2_BQ/exec";

    // --- ☁️ 遠端登入 / 雲端同步：與 Google Apps Script 溝通 ---
    // 注意：使用 text/plain 當作 Content-Type 可避免瀏覽器對 GAS 發出 CORS 預檢請求 (preflight)
    async function callCloudApi(payload) {
        try {
            const res = await fetch(CLOUD_SYNC_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify(payload)
            });
            const text = await res.text();
            return JSON.parse(text);
        } catch (e) {
            return { success: false, msg: '無法連線至雲端同步伺服器，請檢查網路連線' };
        }
    }

    // 將指定帳號目前的資料上傳/註冊至雲端 (需已設定密碼且已啟用同步)
    async function cloudSyncAccount(accountId, { silent = false } = {}) {
        const acc = ACCOUNTS.find(a => a.id === accountId);
        if (!acc || !acc.syncEnabled || !acc.hasPassword) return { success: false, msg: '此帳號尚未啟用遠端同步' };
        // 🩹 龐大的歷史交易紀錄已改存 IndexedDB，非目前使用中的帳號需合併 localStorage 輕量欄位＋IndexedDB 的 ledger 才是完整資料
        const raw = await getAccountRawStateJSON(acc);
        const result = await callCloudApi({ action: 'sync', accountId: acc.id, accountName: acc.name, passwordHash: acc.passwordHash, stateJSON: raw });

        // 🔒 樂觀鎖：雲端偵測到本機資料是舊版本（例如另一台裝置已上傳過更新版本），中止本次上傳避免覆蓋或造成重複交易
        if (result && result.isOutdated === true) {
            alert('⚠️ 雲端有更新的資料！為避免覆蓋進度或重複交易，系統已暫停上傳。\n請立刻【重新整理】網頁以下載最新資料！');
            return result;
        }

        if (!silent) {
            if (result.success) triggerDynamicFeedback(`「${acc.name}」已同步至雲端`, 'buy', null, null, { variant: 'hold-to-cloud' });
            else triggerDynamicFeedback(result.msg || '雲端同步失敗', 'sell', null, null);
        }
        return result;
    }

    // 🖱️ 帳號管理頁的「手動同步」按鈕：不受「自動雲端同步」開關影響，讓使用者隨時可強制推送目前帳號資料
    // ✨ 同步期間，電腦版左側選單的 logo.png 也會換成跟手機版頂端標題長按同步時一樣的畫線＋填色動畫，
    // 尺寸維持與原本 logo.png 一致（25x25），同步結束（不論成功或失敗）後換回原本的 <img>。
    // 🩹 這裡改用 DOM API 直接組出 <svg>／設定「行內樣式」，不依賴外部 CSS 選擇器或字串比對：
    // 先前用字串取代 class 屬性、外觀完全交給另一條 CSS 規則負責的做法，一旦樣式表載入順序、
    // 選擇器優先權跟預期不同（例如視窗寬度落在手機版 @media 區間，讓另一條寫死 32px、
    // 且沒有 fill/stroke 設定的規則覆蓋過去），path 就會退回瀏覽器預設的「純黑色實心填滿」，
    // 在接近全黑的側邊選單背景上等於完全看不見，變成「logo 直接變空白」。改成行內樣式後，
    // 顏色／線寬／動畫都直接寫在元素上，優先權高於任何外部樣式表規則，不會再被覆蓋掉。
    function buildSyncLogoSvg(targetId, sizePx = 25) {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = MOBILE_HEADER_SYNC_SVG;
        const svg = wrapper.firstElementChild;
        svg.removeAttribute('class');
        svg.id = targetId;
        svg.style.display = 'block';
        svg.style.width = `${sizePx}px`;
        svg.style.height = `${sizePx}px`;
        svg.style.flexShrink = '0';
        svg.style.pointerEvents = 'none';
        svg.querySelectorAll('path').forEach(path => {
            path.removeAttribute('class');
            path.style.fill = 'transparent';
            path.style.stroke = '#fff';
            path.style.strokeWidth = '22';
            path.style.animation = 'header-sync-draw 2s ease-in-out infinite, header-sync-fill 1s ease-in-out infinite';
        });
        return svg;
    }
    function buildSidebarSyncLogo() {
        return buildSyncLogoSvg('sidebar-logo-img', 25);
    }
    function swapElementWithSyncLogo(targetId, sizePx = 25) {
        const el = document.getElementById(targetId);
        if (!el) return null;
        const originalOuterHTML = el.outerHTML;
        const svg = buildSyncLogoSvg(targetId, sizePx);
        el.replaceWith(svg);
        svg.querySelectorAll('path').forEach(path => {
            const len = path.getTotalLength();
            path.style.strokeDasharray = len;
            path.style.strokeDashoffset = len;
        });
        return () => {
            const cur = document.getElementById(targetId);
            if (cur) cur.outerHTML = originalOuterHTML;
        };
    }
    async function manualSyncAccount(accountId) {
        const btn = document.getElementById(`manual-sync-btn-${accountId}`);
        const originalHtml = btn ? btn.innerHTML : null;
        if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 同步中...`; }
        const activeAcc = (typeof getActiveAccount === 'function') ? getActiveAccount() : null;
        if (activeAcc && activeAcc.id === accountId && (typeof drillActive === 'undefined' || !drillActive)) {
            if (typeof state !== 'undefined' && state && typeof state.cash === 'number') {
                state.cash = Math.round(state.cash * 100) / 100;
            }
            if (typeof persistAccountState === 'function') {
                persistAccountState(activeAcc.storageKey, state);
            }
        }
        const restoreSidebarLogo = swapElementWithSyncLogo('sidebar-logo-img', 25);
        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setSaving === 'function') {
            window.MobileHeaderBoar.setSaving(true);
        }
        try {
            const acc = ACCOUNTS.find(a => a.id === accountId);
            const canCloudSync = !!(acc && acc.syncEnabled && acc.hasPassword);
            const [result] = await Promise.all([
                cloudSyncAccount(accountId, { silent: false }),
                new Promise(resolve => setTimeout(resolve, 2000))
            ]);
            if (!canCloudSync && typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback(`「${acc ? acc.name : '目前帳號'}」已儲存本機進度`, 'buy', null, null, { variant: 'hold-to-cloud' });
            }
            return result;
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; }
            if (restoreSidebarLogo) restoreSidebarLogo();
            if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setSaving === 'function') {
                window.MobileHeaderBoar.setSaving(false);
            }
        }
    }


    /* =========================================
       🐗 手機版右上角小山豬：
       - 離開首頁時：從螢幕右側外走入右上角位置待機（微呼吸＋眨眼）
       - 點擊返回首頁：跳躍開心回饋 → 返回首頁 → 轉身朝右走出螢幕 → 互動區小山豬自螢幕外走向初始位置並落下一顆果實
       - 長按（550ms）：維持儲存／同步功能並播放線條描繪與開心跳躍回饋
       ========================================= */
    const MOBILE_HEADER_SYNC_SVG = `<svg class="header-sync-svg" viewBox="0 0 496 496" xmlns="http://www.w3.org/2000/svg">
        <path class="header-sync-path" d="M259.178833,91.620316 C266.152069,94.934486 272.700317,98.379951 277.908752,103.589928 C283.011871,108.694580 289.504822,108.220306 295.551880,108.523460 C344.408264,110.972809 385.764587,129.306213 418.210571,166.279938 C437.514679,188.277908 448.762573,214.225723 454.480133,242.844391 C458.486877,262.899597 459.683197,283.179657 458.057190,303.347961 C455.578064,334.098083 446.966400,363.327271 431.471344,390.274506 C425.828156,400.088501 420.326691,409.922821 411.079712,417.090759 C401.337677,424.642487 390.129456,426.322052 378.938690,423.606262 C364.540344,420.112030 355.471100,409.974640 352.789398,395.285614 C348.311829,370.759674 331.376770,359.983490 309.402649,358.832397 C295.328979,358.095123 282.177917,364.178741 270.123108,371.666809 C263.031036,376.072144 256.557739,381.220581 250.735092,387.259766 C241.262070,397.084961 231.579987,406.681915 220.445496,414.722229 C210.753357,421.721039 200.168716,425.218903 188.206848,424.324493 C183.785828,423.993866 180.937454,421.597290 180.750931,417.189270 C180.006531,399.597839 184.693558,383.705048 195.955185,369.903229 C206.505859,356.972778 220.039047,347.552246 233.303284,337.809631 C249.422501,325.970062 265.001678,313.588318 276.214508,296.636841 C279.072357,292.316376 281.273468,287.668671 283.318329,282.933533 C284.305695,280.647156 284.890503,278.276733 282.161041,276.882874 C279.273407,275.408264 277.488159,277.089111 276.189972,279.582947 C270.214691,291.061584 262.165863,300.963959 252.975311,309.986420 C231.483459,331.085205 206.158264,343.900024 175.813232,346.484253 C149.076248,348.761230 123.219795,345.956085 99.448463,332.908020 C75.099579,319.542847 55.906422,300.830475 44.203632,275.147919 C41.824776,269.927307 40.333305,264.570740 40.635674,258.772461 C40.765663,256.279724 40.864357,253.754517 40.623890,251.278397 C39.229172,236.916824 44.315315,225.222595 55.027901,215.813095 C55.636559,215.278473 56.553093,215.094360 58.105061,214.397446 C47.136478,210.994873 47.093258,206.782822 49.126503,196.286469 C58.953934,145.553680 88.471291,110.264412 135.872742,90.230148 C159.810760,80.112732 185.263123,76.740616 211.014023,78.939468 C227.458420,80.343643 243.866089,83.606644 259.178833,91.620316 M136.503616,233.121658 C144.786255,246.569733 142.371689,261.336639 141.762207,275.878571 C141.748871,276.197021 141.555679,276.506714 141.453873,276.822906 C139.672470,282.355927 135.646469,284.320007 128.203781,283.285614 C124.147514,282.721924 121.954041,279.328796 121.586708,274.190399 C121.202812,268.820343 123.540802,263.639709 122.546143,258.315155 C119.906662,244.185638 113.130081,233.393616 99.015381,227.868622 C87.272476,223.272034 76.484428,225.429337 68.034691,233.573547 C59.872730,241.440384 57.895439,251.962448 62.643532,263.040070 C69.257164,278.470093 78.753258,291.687988 92.143456,301.942200 C117.020317,320.992889 144.724258,330.928772 176.218674,325.581726 C210.863998,319.699646 237.971298,301.805145 255.688583,271.107758 C261.898224,260.348755 269.617493,255.256287 282.520325,255.260300 C293.603180,255.263733 305.389618,266.589325 305.275238,277.835114 C305.207489,284.496338 303.793732,290.647491 301.116241,296.641022 C293.077911,314.634827 279.167938,327.863403 264.887634,340.645691 C252.624786,351.622131 238.806305,360.669922 225.722229,370.631287 C216.291367,377.811310 209.236404,386.688721 204.652725,398.930786 C207.553680,396.997284 209.546921,395.812256 211.383438,394.420441 C220.291763,387.669067 228.327454,379.964722 235.997787,371.851624 C260.099091,346.359039 289.156647,334.684723 324.461945,339.600403 C347.098541,342.752197 368.546417,363.051819 372.374664,385.748535 C372.986115,389.373566 374.082428,392.838776 375.912476,396.058075 C379.849426,402.983734 387.770813,405.271545 394.696198,401.525299 C399.352203,399.006653 403.062958,395.586182 405.661835,390.927795 C408.173676,386.425354 410.909943,382.047974 413.415619,377.542206 C429.296692,348.984344 437.970459,318.240387 438.409393,285.694916 C438.726898,262.149475 433.622498,239.207993 424.412598,217.374863 C418.093170,202.393829 409.756073,188.649399 398.660065,176.685349 C378.358093,154.795135 352.980194,141.580582 324.521240,133.886292 C317.494904,131.986603 310.337006,130.067322 302.416687,130.163757 C303.233246,131.666473 303.776947,132.665833 304.319519,133.665817 C312.102661,148.009659 316.951752,163.276093 318.159485,179.563553 C318.603638,185.553360 315.583496,188.834198 310.674591,189.347061 C301.758698,190.278580 298.859619,186.426895 297.822876,180.893448 C296.963898,176.308762 295.841309,171.820633 294.606873,167.349915 C290.928406,154.027313 284.896393,141.897430 275.927246,131.317307 C274.350067,129.456818 272.912506,127.160332 269.871216,127.606369 C259.716431,129.095673 249.491623,129.949539 239.372131,131.889343 C232.066605,133.289734 225.136490,136.649414 217.489349,136.262024 C212.523285,136.010452 208.851227,132.289215 208.667328,127.338562 C208.405243,120.282173 210.736038,117.249893 217.655548,115.164734 C226.421539,112.523155 235.542526,111.445686 245.190613,109.308769 C166.206543,76.537895 76.553574,130.129715 69.132538,207.236252 C76.200897,205.167374 83.362114,205.914139 90.472656,205.622192 C111.521431,204.758011 125.457748,215.837189 136.503616,233.121658 z"></path>
        <path class="header-sync-path" d="M163.737595,208.556061 C168.357605,195.675308 183.182693,191.818542 192.254745,200.715836 C196.543381,204.921860 198.265625,214.504791 195.190323,220.696320 C192.366333,226.381836 187.732788,229.538834 180.883209,229.422821 C168.315140,229.209961 163.488083,223.690872 163.737595,208.556061 z"></path>
    </svg>`;

    const MobileHeaderBoar = (() => {
        const SVG_NS = 'http://www.w3.org/2000/svg';
        const btn = document.getElementById('mobile-header-logo-btn');
        const perchBtn = document.getElementById('mobile-header-perch-btn');
        const mover = document.getElementById('mh-boar-mover');
        const headPath = document.getElementById('mh-boar-head');
        const bodyPath = document.getElementById('mh-boar-body');
        const eyeEl = document.getElementById('mh-boar-eye');
        const eyeHappyEl = document.getElementById('mh-boar-eye-happy');
        const fxGroup = document.getElementById('mh-boar-fx');

        const st = {
            mode: 'offscreen', // 'offscreen' | 'walk-in' | 'idle' | 'feedback-hop' | 'walk-out'
            x: 225,
            facing: 1, // 1: 朝左, -1: 朝右
            visualFacing: 1,
            gaitPhase: 0,
            hopY: 0,
            vy: 0,
            stretchX: 1,
            stretchY: 1,
            happyTimer: 0,
            blinkTimer: 2.8,
            blinkDur: 0,
            breathOrigin: performance.now() * 0.001,
            isSaving: false,
            onExited: null
        };
        const fxList = [];
        let rafId = null;
        let lastTs = performance.now();

        function syncPerchCue() {
            if (!perchBtn) return;
            const dashEl = document.getElementById('view-dashboard');
            const onDash = !!(dashEl && dashEl.classList.contains('active'));
            const sceneHidden = document.body.classList.contains('hide-boar-scene');
            const headerBoarAway = !btn || btn.classList.contains('boar-away') || st.mode === 'offscreen';
            const notifActive = !!(btn && btn.classList.contains('notif-takeover'));
            const inScene = !window.BoarScene || (typeof window.BoarScene.isInScene === 'function' ? window.BoarScene.isInScene() : true);
            const showPerch = onDash && !sceneHidden && headerBoarAway && !notifActive && inScene;
            perchBtn.classList.toggle('perch-hidden', !showPerch);
        }

        function spawnHeaderFx(kind) {
            if (!fxGroup) return;
            if (kind === 'sparks') {
                for (let i = -1; i <= 1; i++) {
                    const ang = -Math.PI / 2 + i * 0.55;
                    const p = document.createElementNS(SVG_NS, 'path');
                    p.setAttribute('d', 'M 0 0 L 0 -11');
                    fxGroup.appendChild(p);
                    fxList.push({
                        el: p,
                        x: 42 + st.x + Math.cos(ang) * 14,
                        y: 12 + Math.sin(ang) * 10,
                        vx: Math.cos(ang) * 58,
                        vy: Math.sin(ang) * 58,
                        rot: (ang * 180) / Math.PI + 90,
                        age: 0,
                        life: 0.42
                    });
                }
            } else if (kind === 'heart') {
                const p = document.createElementNS(SVG_NS, 'path');
                p.setAttribute('d', 'M 0 3 C -2 -2, -8 -2, -8 2.5 C -8 6.5, -2 9.5, 0 12 C 2 9.5, 8 6.5, 8 2.5 C 8 -2, 2 -2, 0 3 Z');
                p.setAttribute('stroke-width', '2.8');
                fxGroup.appendChild(p);
                fxList.push({
                    el: p,
                    x: 44 + st.x,
                    y: 6,
                    vx: 0,
                    vy: -38,
                    rot: 0,
                    scale: 1.05,
                    age: 0,
                    life: 0.9
                });
            }
        }

        function ensureRaf() {
            if (rafId === null) {
                lastTs = performance.now();
                rafId = requestAnimationFrame(step);
            }
        }

        function stopRaf() {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
        }

        function applyTransform(nowSec, bounceY, tilt) {
            if (!mover) return;
            const breath = (st.mode === 'idle' && !st.isSaving) ? Math.sin((nowSec - st.breathOrigin) * 2.8) * 0.024 : 0;
            const sx = st.visualFacing * st.stretchX * (1 - breath * 0.6);
            const sy = st.stretchY * (1 + breath);
            const tx = 50 + st.x;
            const ty = 82.8 + st.hopY + bounceY;
            mover.setAttribute(
                'transform',
                `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) translate(-50, -82.8)`
            );
        }

        function step(now) {
            if (!btn || !mover) { rafId = null; return; }
            const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
            lastTs = now;
            const tSec = now * 0.001;

            if (st.happyTimer > 0) st.happyTimer -= dt;
            st.stretchX += (1 - st.stretchX) * Math.min(1, dt * 14);
            st.stretchY += (1 - st.stretchY) * Math.min(1, dt * 14);

            if (st.hopY < 0 || st.vy !== 0) {
                st.vy += 980 * dt;
                st.hopY += st.vy * dt;
                if (st.hopY >= 0) {
                    st.hopY = 0;
                    st.vy = 0;
                    st.stretchX = 1.15;
                    st.stretchY = 0.86;
                    if (st.mode === 'feedback-hop') {
                        if (document.body.classList.contains('hide-boar-scene')) {
                            st.mode = 'idle';
                            st.facing = 1;
                        } else {
                            st.mode = 'walk-out';
                            st.facing = -1;
                            st.gaitPhase = 0;
                        }
                    }
                }
            }

            let bounceY = 0;
            let tilt = 0;

            if (st.mode === 'walk-in') {
                st.facing = 1;
                const speed = 300;
                st.x -= speed * dt;
                st.gaitPhase += 17 * dt;
                bounceY = -Math.abs(Math.sin(st.gaitPhase)) * 8.5;
                tilt = Math.cos(st.gaitPhase) * 4.2;
                if (st.x <= 0) {
                    st.x = 0;
                    st.mode = 'idle';
                    st.stretchX = 1.12;
                    st.stretchY = 0.89;
                    syncPerchCue();
                }
            } else if (st.mode === 'walk-out') {
                st.facing = -1;
                const speed = 470;
                st.x += speed * dt;
                st.gaitPhase += 20 * dt;
                bounceY = -Math.abs(Math.sin(st.gaitPhase)) * 9.5;
                tilt = -Math.cos(st.gaitPhase) * 4.6;
                if (st.x >= 225) {
                    st.x = 225;
                    st.mode = 'offscreen';
                    btn.classList.add('boar-away');
                    const cb = st.onExited;
                    st.onExited = null;
                    applyTransform(tSec, 0, 0);
                    syncPerchCue();
                    if (typeof cb === 'function') cb();
                    if (fxList.length === 0 && !st.isSaving) {
                        rafId = null;
                        return;
                    }
                }
            }

            st.visualFacing += (st.facing - st.visualFacing) * Math.min(1, dt * 18);
            if (Math.abs(st.visualFacing) < 0.08) {
                st.visualFacing = 0.08 * (st.facing >= 0 ? 1 : -1);
            }

            st.blinkTimer -= dt;
            if (st.blinkTimer <= 0) {
                st.blinkDur = 0.13;
                st.blinkTimer = 2.5 + Math.random() * 3.2;
            }
            if (st.blinkDur > 0) st.blinkDur -= dt;

            const chartOv = (window.BoarChartFX && typeof window.BoarChartFX.getBoarMotionOverride === 'function' && st.mode === 'idle' && !btn.classList.contains('boar-away') && !btn.classList.contains('notif-takeover'))
                ? window.BoarChartFX.getBoarMotionOverride('header')
                : null;

            const showHappy = st.happyTimer > 0 || st.isSaving || (chartOv && chartOv.eyeMode === 'happy');
            if (eyeEl && eyeHappyEl) {
                if (showHappy) {
                    eyeEl.style.display = 'none';
                    eyeHappyEl.style.display = 'block';
                } else {
                    eyeHappyEl.style.display = 'none';
                    eyeEl.style.display = 'block';
                    const bY = st.blinkDur > 0 ? 0.15 : (chartOv && chartOv.eyeMode === 'focused' ? 0.45 : 1);
                    eyeEl.setAttribute('transform', `translate(36.5, 43) scale(1, ${bY}) translate(-36.5, -43)`);
                }
            }

            if (chartOv) {
                const prevDx = st.x;
                const prevHop = st.hopY;
                const prevSx = st.stretchX;
                const prevSy = st.stretchY;
                st.x += (chartOv.dx || 0) * 1.9;
                st.hopY += (chartOv.dy || 0) * 1.9;
                st.stretchX *= (chartOv.scaleX || 1);
                st.stretchY *= (chartOv.scaleY || 1);
                applyTransform(tSec, bounceY, tilt + (chartOv.rot || 0));
                st.x = prevDx;
                st.hopY = prevHop;
                st.stretchX = prevSx;
                st.stretchY = prevSy;
            } else {
                applyTransform(tSec, bounceY, tilt);
            }

            for (let i = fxList.length - 1; i >= 0; i--) {
                const f = fxList[i];
                f.age += dt;
                const p = f.age / f.life;
                if (p >= 1) {
                    f.el.remove();
                    fxList.splice(i, 1);
                } else {
                    f.x += f.vx * dt;
                    f.y += f.vy * dt;
                    const sc = f.scale || 1;
                    f.el.setAttribute('transform', `translate(${f.x.toFixed(1)}, ${f.y.toFixed(1)}) rotate(${(f.rot || 0).toFixed(1)}) scale(${sc})`);
                    f.el.setAttribute('opacity', (1 - p).toFixed(2));
                }
            }

            if (window.innerWidth > 768 && st.mode === 'idle' && !st.isSaving && fxList.length === 0) {
                rafId = null;
                return;
            }
            rafId = requestAnimationFrame(step);
        }

        function walkInFromOffscreen() {
            if (!btn || !mover) return;
            st.onExited = null;
            btn.classList.remove('boar-away');
            st.mode = 'walk-in';
            st.x = 215;
            st.facing = 1;
            st.visualFacing = 1;
            st.gaitPhase = 0;
            st.hopY = 0;
            st.vy = 0;
            st.happyTimer = 0;
            applyTransform(performance.now() * 0.001, 0, 0);
            syncPerchCue();
            ensureRaf();
        }

        function showPerchedIdle() {
            if (!btn || !mover) return;
            st.onExited = null;
            btn.classList.remove('boar-away');
            st.mode = 'idle';
            st.x = 0;
            st.facing = 1;
            st.visualFacing = 1;
            st.hopY = 0;
            st.vy = 0;
            applyTransform(performance.now() * 0.001, 0, 0);
            syncPerchCue();
            if (window.innerWidth <= 768) ensureRaf();
        }

        function hideOffscreen() {
            if (!btn || !mover) return;
            st.onExited = null;
            st.mode = 'offscreen';
            st.x = 225;
            st.hopY = 0;
            st.vy = 0;
            st.happyTimer = 0;
            btn.classList.add('boar-away');
            applyTransform(performance.now() * 0.001, 0, 0);
            syncPerchCue();
            if (!st.isSaving && fxList.length === 0) stopRaf();
        }

        function walkOutToOffscreen(onExited) {
            if (!btn || !mover) return;
            st.onExited = typeof onExited === 'function' ? onExited : null;
            if (btn.classList.contains('boar-away') || st.mode === 'offscreen') {
                if (st.onExited) { const cb = st.onExited; st.onExited = null; cb(); }
                return;
            }
            st.mode = 'walk-out';
            st.facing = -1;
            st.gaitPhase = 0;
            syncPerchCue();
            ensureRaf();
        }

        function playReturnHomeAndExit(onExited) {
            if (!btn || !mover) {
                if (typeof onExited === 'function') onExited();
                return;
            }
            btn.classList.remove('boar-away');
            st.x = Math.min(st.x, 40);
            st.onExited = typeof onExited === 'function' ? onExited : null;
            st.mode = 'feedback-hop';
            st.happyTimer = 1.0;
            st.stretchX = 1.22;
            st.stretchY = 0.78;
            st.vy = -215;
            spawnHeaderFx('sparks');
            syncPerchCue();
            ensureRaf();
        }

        function setSaving(saving) {
            if (!btn || !mover) return;
            const next = !!saving;
            st.isSaving = next;
            if (next) {
                if (st.mode !== 'offscreen' && !btn.classList.contains('boar-away') && !btn.classList.contains('notif-takeover')) {
                    st.happyTimer = 2.4;
                    st.vy = -190;
                    st.stretchX = 1.18;
                    st.stretchY = 0.82;
                    spawnHeaderFx('heart');
                    [headPath, bodyPath].forEach(p => {
                        if (!p) return;
                        const len = p.getTotalLength();
                        p.style.strokeDasharray = len;
                        p.style.strokeDashoffset = len;
                        p.style.animation = 'header-sync-draw 1.25s ease-in-out infinite';
                    });
                    ensureRaf();
                }
            } else {
                [headPath, bodyPath].forEach(p => {
                    if (!p) return;
                    p.style.strokeDasharray = '';
                    p.style.strokeDashoffset = '';
                    p.style.animation = '';
                });
            }
        }

        function syncWithDashboardState() {
            if (!btn || !mover) return;
            if (st.mode === 'feedback-hop' || st.mode === 'walk-out' || st.mode === 'walk-in') return;
            const dashEl = document.getElementById('view-dashboard');
            const onDash = !!(dashEl && dashEl.classList.contains('active'));
            const sceneHidden = document.body.classList.contains('hide-boar-scene');
            const awayInHeader = !!(window.BoarScene && typeof window.BoarScene.isAwayInHeader === 'function' && window.BoarScene.isAwayInHeader());
            if (onDash && !sceneHidden && !awayInHeader) {
                st.mode = 'offscreen';
                st.x = 225;
                btn.classList.add('boar-away');
                applyTransform(performance.now() * 0.001, 0, 0);
                if (!st.isSaving && fxList.length === 0) stopRaf();
            } else {
                btn.classList.remove('boar-away');
                st.mode = 'idle';
                st.x = 0;
                st.facing = 1;
                st.visualFacing = 1;
                applyTransform(performance.now() * 0.001, 0, 0);
                if (window.innerWidth <= 768) ensureRaf();
            }
            syncPerchCue();
        }

        function setNotifTakingOver(active) {
            const takingOver = !!active;
            if (!takingOver && btn && mover && !btn.classList.contains('boar-away')) {
                // 🩹 交接回頂端小山豬前先同步歸零姿態、呼吸相位與描邊狀態，避免解除遮罩瞬間產生 1 幀閃爍或縮放跳動
                const nowSec = performance.now() * 0.001;
                st.mode = 'idle';
                st.x = 0;
                st.facing = 1;
                st.visualFacing = 1;
                st.hopY = 0;
                st.vy = 0;
                st.stretchX = 1;
                st.stretchY = 1;
                st.happyTimer = 0;
                st.blinkDur = 0;
                st.breathOrigin = nowSec;
                [headPath, bodyPath].forEach(p => {
                    if (!p) return;
                    p.style.strokeDasharray = '';
                    p.style.strokeDashoffset = '';
                    p.style.animation = '';
                });
                if (eyeEl && eyeHappyEl) {
                    eyeHappyEl.style.display = 'none';
                    eyeEl.style.display = 'block';
                    eyeEl.setAttribute('transform', 'translate(36.5, 43) scale(1, 1) translate(-36.5, -43)');
                }
                applyTransform(nowSec, 0, 0);
                if (window.innerWidth <= 768) ensureRaf();
            }
            if (btn) btn.classList.toggle('notif-takeover', takingOver);
            if (perchBtn) perchBtn.classList.toggle('notif-takeover', takingOver);
            if (!takingOver) syncPerchCue();
        }

        function getFrontFootViewport() {
            if (!btn || btn.classList.contains('boar-away') || btn.classList.contains('notif-takeover')) return null;
            const svgEl = document.getElementById('mobile-header-boar-svg');
            if (!svgEl) return null;
            const rect = svgEl.getBoundingClientRect();
            if (!rect || rect.width <= 0 || rect.height <= 0) return null;
            const face = st.visualFacing >= 0 ? 1 : -1;
            const sx = rect.left + rect.width * (face >= 0 ? 0.385 : 0.615);
            const sy = rect.top + rect.height * 0.815;
            return {
                zone: 'header',
                boarX: rect.left + rect.width * 0.5,
                boarY: rect.top + rect.height * 0.83,
                facing: face,
                sx,
                sy,
                scale: rect.width / 44
            };
        }

        function getDebugState() {
            return {
                mode: st.mode,
                x: st.x,
                facing: st.facing,
                isSaving: st.isSaving,
                boarAway: btn ? btn.classList.contains('boar-away') : null,
                notifTakeover: btn ? btn.classList.contains('notif-takeover') : null,
                perchVisible: perchBtn ? (!perchBtn.classList.contains('perch-hidden') && !perchBtn.classList.contains('notif-takeover')) : null
            };
        }

        syncWithDashboardState();
        window.addEventListener('resize', syncWithDashboardState);

        return {
            walkInFromOffscreen,
            showPerchedIdle,
            hideOffscreen,
            walkOutToOffscreen,
            playReturnHomeAndExit,
            setSaving,
            setNotifTakingOver,
            syncPerchCue,
            syncWithDashboardState,
            getFrontFootViewport,
            getDebugState
        };
    })();
    window.MobileHeaderBoar = MobileHeaderBoar;

    let mobileHeaderLongPressTimer = null;
    let mobileHeaderLongPressTriggered = false; // 這次按壓是否已被判定為長按（用來擋掉放開手指後接著觸發的 click 導頁）
    let mobileHeaderSyncing = false; // 避免同步進行中被重複長按觸發
    let mobileHeaderReturning = false;

    // 🐗 點擊主頁右上角「空位召回圖示 [ ↑ ]」：將互動場景中的小山豬召回至頂端列右側待機
    function handleMobileHeaderPerchClick() {
        if (mobileHeaderSyncing || mobileHeaderReturning) return;
        if (typeof drillActive !== 'undefined' && drillActive) return;
        const dashEl = document.getElementById('view-dashboard');
        if (!dashEl || !dashEl.classList.contains('active')) return;
        if (document.body.classList.contains('hide-boar-scene')) return;

        if (navigator.vibrate) navigator.vibrate(10);
        const perchBtn = document.getElementById('mobile-header-perch-btn');
        if (perchBtn) perchBtn.classList.add('perch-hidden');

        if (window.BoarScene && typeof window.BoarScene.dashOutForHeaderRecall === 'function') {
            window.BoarScene.dashOutForHeaderRecall(() => {
                setTimeout(() => {
                    if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.walkInFromOffscreen === 'function') {
                        window.MobileHeaderBoar.walkInFromOffscreen();
                    }
                }, 75);
            });
        } else if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.walkInFromOffscreen === 'function') {
            window.MobileHeaderBoar.walkInFromOffscreen();
        }
    }
    window.handleMobileHeaderPerchClick = handleMobileHeaderPerchClick;

    // 🐗 從頂端列將小山豬派回主頁互動場景（點擊場景任意處或點擊停駐在主頁頂端的小山豬時呼叫）
    function summonBoarFromHeaderToScene(targetX = 186, intent = null) {
        if (mobileHeaderReturning) return;
        mobileHeaderReturning = true;
        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.walkOutToOffscreen === 'function') {
            window.MobileHeaderBoar.walkOutToOffscreen(() => {
                mobileHeaderReturning = false;
                setTimeout(() => {
                    const dashEl = document.getElementById('view-dashboard');
                    if (dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene')) {
                        if (window.BoarScene && typeof window.BoarScene.enterFromHeader === 'function') {
                            window.BoarScene.enterFromHeader(targetX, intent);
                        }
                    }
                }, 75);
            });
            setTimeout(() => { mobileHeaderReturning = false; }, 1200);
        } else {
            mobileHeaderReturning = false;
            if (window.BoarScene && typeof window.BoarScene.enterFromHeader === 'function') {
                window.BoarScene.enterFromHeader(targetX, intent);
            }
        }
    }
    window.summonBoarFromHeaderToScene = summonBoarFromHeaderToScene;

    // 點擊右上角小山豬：
    // - 若已在主頁（被召回停駐於頂端列）：跳躍開心回饋 → 朝右衝出螢幕 → 從互動場景右側衝入並前蹄煞停就位（同時恢復右上角 [ ↑ ] 圖示）
    // - 若在其他頁面：跳躍開心回饋 → 返回首頁 → 朝右走出螢幕 → 互動區小山豬自右側衝入初始位置並落下一顆果實
    function handleMobileHeaderLogoClick() {
        if (mobileHeaderLongPressTriggered) { mobileHeaderLongPressTriggered = false; return; }
        if (mobileHeaderSyncing || mobileHeaderReturning) return;
        if (typeof drillActive !== 'undefined' && drillActive) return;

        if (typeof window.__cancelHeaderBoarNavTimers === 'function') {
            window.__cancelHeaderBoarNavTimers();
        }
        mobileHeaderReturning = true;
        if (navigator.vibrate) navigator.vibrate(10);

        const dashEl = document.getElementById('view-dashboard');
        const alreadyOnDash = !!(dashEl && dashEl.classList.contains('active'));
        const sceneEnabled = !document.body.classList.contains('hide-boar-scene');

        if (alreadyOnDash && sceneEnabled) {
            if (window.MobileHeaderBoar) {
                window.MobileHeaderBoar.playReturnHomeAndExit(() => {
                    mobileHeaderReturning = false;
                    setTimeout(() => {
                        const dEl = document.getElementById('view-dashboard');
                        if (dEl && dEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene')) {
                            if (window.BoarScene && typeof window.BoarScene.enterFromHeader === 'function') {
                                window.BoarScene.enterFromHeader(186, null);
                            }
                        }
                    }, 75);
                });
                setTimeout(() => { mobileHeaderReturning = false; }, 1200);
            } else {
                mobileHeaderReturning = false;
            }
            return;
        }

        if (sceneEnabled && window.BoarScene && typeof window.BoarScene.prepareReturnEntrance === 'function') {
            window.BoarScene.prepareReturnEntrance();
        }

        const dashMenuItem = document.getElementById('menu-item-dashboard') || document.querySelectorAll('.menu-item')[0];
        window.__returningViaHeaderBoar = true;
        try {
            switchView('view-dashboard', dashMenuItem, true);
        } finally {
            window.__returningViaHeaderBoar = false;
        }

        if (window.MobileHeaderBoar) {
            window.MobileHeaderBoar.playReturnHomeAndExit(() => {
                mobileHeaderReturning = false;
                if (sceneEnabled && window.BoarScene && typeof window.BoarScene.startReturnEntrance === 'function') {
                    const dEl = document.getElementById('view-dashboard');
                    if (dEl && dEl.classList.contains('active')) {
                        window.BoarScene.startReturnEntrance();
                    }
                }
            });
            // 安全保護：確保極端情況下旗標不會永久鎖住
            setTimeout(() => { mobileHeaderReturning = false; }, 1200);
        } else {
            mobileHeaderReturning = false;
        }
    }
    function handleMobileHeaderTitleClick() {
        handleMobileHeaderLogoClick();
    }

    async function triggerMobileHeaderManualSync() {
        if (mobileHeaderSyncing || mobileHeaderReturning) return;
        const logoBtn = document.getElementById('mobile-header-logo-btn');
        if (!logoBtn || logoBtn.classList.contains('boar-away')) return;
        const acc = (typeof getActiveAccount === 'function') ? getActiveAccount() : null;
        if (!acc) return;
        mobileHeaderSyncing = true;
        if (navigator.vibrate) navigator.vibrate(15);
        try {
            await manualSyncAccount(acc.id);
        } finally {
            mobileHeaderSyncing = false;
        }
    }

    // 長按判定：按住超過 550ms 視為長按，中途手指大幅移動（>10px）或提早放開則視為一般點擊
    function setupMobileHeaderLogoLongPress() {
        const logoBtn = document.getElementById('mobile-header-logo-btn');
        if (!logoBtn) return;
        const LONG_PRESS_MS = 550;
        let pressStartX = 0, pressStartY = 0, lastTouchTime = 0;

        function cancelPressTimer() {
            clearTimeout(mobileHeaderLongPressTimer);
            mobileHeaderLongPressTimer = null;
        }

        logoBtn.addEventListener('contextmenu', function (e) {
            e.preventDefault();
        });

        logoBtn.addEventListener('touchstart', function (e) {
            lastTouchTime = Date.now();
            if (mobileHeaderSyncing) return;
            const t = e.touches[0];
            pressStartX = t ? t.clientX : 0;
            pressStartY = t ? t.clientY : 0;
            mobileHeaderLongPressTriggered = false;
            cancelPressTimer();
            mobileHeaderLongPressTimer = setTimeout(() => {
                mobileHeaderLongPressTriggered = true;
                triggerMobileHeaderManualSync();
            }, LONG_PRESS_MS);
        }, { passive: true });

        logoBtn.addEventListener('touchmove', function (e) {
            if (!mobileHeaderLongPressTimer) return;
            const t = e.touches[0];
            if (!t) return;
            if (Math.hypot(t.clientX - pressStartX, t.clientY - pressStartY) > 10) {
                cancelPressTimer();
            }
        }, { passive: true });

        logoBtn.addEventListener('touchend', function (e) {
            lastTouchTime = Date.now();
            cancelPressTimer();
            if (mobileHeaderLongPressTriggered) {
                if (e.cancelable) e.preventDefault();
                setTimeout(() => { mobileHeaderLongPressTriggered = false; }, 350);
            }
        }, { passive: false });

        logoBtn.addEventListener('touchcancel', cancelPressTimer, { passive: true });

        // 支援桌面端手機模擬／滑鼠長按測試
        logoBtn.addEventListener('mousedown', function (e) {
            if (e.button !== 0 || Date.now() - lastTouchTime < 600 || mobileHeaderSyncing) return;
            pressStartX = e.clientX;
            pressStartY = e.clientY;
            mobileHeaderLongPressTriggered = false;
            cancelPressTimer();
            mobileHeaderLongPressTimer = setTimeout(() => {
                mobileHeaderLongPressTriggered = true;
                triggerMobileHeaderManualSync();
            }, LONG_PRESS_MS);
        });
        logoBtn.addEventListener('mousemove', function (e) {
            if (!mobileHeaderLongPressTimer) return;
            if (Math.hypot(e.clientX - pressStartX, e.clientY - pressStartY) > 10) cancelPressTimer();
        });
        logoBtn.addEventListener('mouseup', function () {
            cancelPressTimer();
            if (mobileHeaderLongPressTriggered) {
                setTimeout(() => { mobileHeaderLongPressTriggered = false; }, 350);
            }
        });
        logoBtn.addEventListener('mouseleave', function () {
            cancelPressTimer();
            if (mobileHeaderLongPressTriggered) {
                setTimeout(() => { mobileHeaderLongPressTriggered = false; }, 350);
            }
        });
    }
    setupMobileHeaderLogoLongPress();

    /* =========================================
       📱 手機版頂端中間隱形區塊「下拉重新整理」
       從原本標題的位置往下拉：過程中出現重新整理圖示並隨下拉距離旋轉、畫面逐漸浮現半透明黑色遮罩；
       當下拉超過螢幕一半高度（閾值）時畫面與圖示變亮，此時放開即重新整理網頁。
       ========================================= */
    function setupMobileCenterPullToReload() {
        const zone = document.getElementById('mobile-pull-reload-zone');
        const overlay = document.getElementById('mobile-pull-reload-overlay');
        const indicator = document.getElementById('mobile-pull-reload-indicator');
        const icon = document.getElementById('mobile-pull-reload-icon');
        if (!zone || !overlay || !indicator || !icon) return;

        let isPulling = false;
        let isReloading = false;
        let overlayShown = false;
        let overThreshold = false;
        let startX = 0;
        let startY = 0;
        let currentY = 0;
        let releaseTimer = null;
        let animClearTimer = null;
        let lastTouchTs = 0;

        function startPull(clientX, clientY) {
            if (isReloading || window.innerWidth > 768) return;
            const sb = document.getElementById('sidebar');
            if (sb && (sb.classList.contains('open') || sb.classList.contains('dragging'))) return;
            clearTimeout(releaseTimer);
            clearTimeout(animClearTimer);
            isPulling = true;
            overlayShown = false;
            overThreshold = false;
            startX = clientX;
            startY = clientY;
            currentY = clientY;
            overlay.classList.remove('is-releasing', 'threshold-reached', 'threshold-anim', 'is-reloading');
        }

        function movePull(clientX, clientY, rawEvent) {
            if (!isPulling || isReloading) return;
            currentY = clientY;
            const pullDist = Math.max(0, currentY - startY);
            if (!overlayShown) {
                const sb = document.getElementById('sidebar');
                if (sb && sb.classList.contains('dragging')) {
                    isPulling = false;
                    return;
                }
                const absDx = Math.abs(clientX - startX);
                const absDy = Math.abs(clientY - startY);
                if (absDx > 5 && absDx > absDy * 1.15) {
                    // 使用者是在頂端列水平滑動（例如右滑拉出選單），立即放棄下拉重整
                    isPulling = false;
                    return;
                }
                if (pullDist <= 6 || pullDist < absDx) return;
            }
            if (pullDist > 4 && rawEvent && rawEvent.cancelable) rawEvent.preventDefault();

            if (!overlayShown) {
                overlayShown = true;
                overlay.classList.add('active');
                overlay.style.opacity = '1';
            }

            const vh = Math.max(200, window.innerHeight || 800);
            const halfScreenY = vh * 0.5;
            const thresholdDist = Math.max(80, halfScreenY - startY);
            const progress = pullDist / thresholdDist;
            const nowOver = currentY > halfScreenY;

            if (nowOver !== overThreshold) {
                overThreshold = nowOver;
                clearTimeout(animClearTimer);
                overlay.classList.add('threshold-anim');
                overlay.classList.toggle('threshold-reached', nowOver);
                if (nowOver) {
                    overlay.style.backgroundColor = 'rgba(255, 255, 255, 0.11)';
                    if (navigator.vibrate) navigator.vibrate(12);
                } else {
                    overlay.style.backgroundColor = `rgba(0, 0, 0, ${(0.68 * Math.min(1, progress)).toFixed(3)})`;
                    animClearTimer = setTimeout(() => {
                        if (!overThreshold) overlay.classList.remove('threshold-anim');
                    }, 230);
                }
            } else if (!nowOver) {
                overlay.style.backgroundColor = `rgba(0, 0, 0, ${(0.68 * Math.min(1, progress)).toFixed(3)})`;
            }

            const startCenterY = 26;
            const centerY = currentY <= halfScreenY
                ? (startCenterY + (halfScreenY - startCenterY) * Math.min(1, progress))
                : (halfScreenY + (currentY - halfScreenY) * 0.28);
            const indOpacity = Math.min(1, Math.max(0, (pullDist - 6) / 36));
            const scale = nowOver ? 1.12 : (0.76 + 0.24 * Math.min(1, progress));

            indicator.style.opacity = indOpacity.toFixed(3);
            indicator.style.transform = `translate3d(0, ${(centerY - 22).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
            icon.style.transform = `rotate(${(progress * 360).toFixed(1)}deg)`;
        }

        function endPull() {
            if (!isPulling || isReloading) return;
            isPulling = false;
            if (!overlayShown) return;

            const vh = Math.max(200, window.innerHeight || 800);
            const halfScreenY = vh * 0.5;
            const pullDist = Math.max(0, currentY - startY);

            if (currentY > halfScreenY && pullDist > 30) {
                isReloading = true;
                overlay.classList.add('is-reloading', 'threshold-reached');
                indicator.style.opacity = '1';
                indicator.style.transform = `translate3d(0, ${(halfScreenY - 22).toFixed(1)}px, 0) scale(1.1)`;
                setTimeout(() => { location.reload(); }, 140);
                return;
            }

            clearTimeout(animClearTimer);
            overlay.classList.remove('threshold-reached', 'threshold-anim');
            overlay.classList.add('is-releasing');
            overlay.style.opacity = '0';
            overlay.style.backgroundColor = 'rgba(0, 0, 0, 0)';
            indicator.style.opacity = '0';
            indicator.style.transform = 'translate3d(0, 0px, 0) scale(0.65)';
            releaseTimer = setTimeout(() => {
                overlay.classList.remove('active', 'is-releasing');
                overlay.style.opacity = '';
                overlay.style.backgroundColor = '';
                indicator.style.opacity = '';
                indicator.style.transform = '';
                icon.style.transform = '';
                overlayShown = false;
            }, 270);
        }

        zone.addEventListener('touchstart', function (e) {
            if (e.touches.length !== 1) return;
            lastTouchTs = Date.now();
            startPull(e.touches[0].clientX, e.touches[0].clientY);
        }, { passive: true });

        zone.addEventListener('touchmove', function (e) {
            if (!isPulling || !e.touches.length) return;
            lastTouchTs = Date.now();
            movePull(e.touches[0].clientX, e.touches[0].clientY, e);
        }, { passive: false });

        zone.addEventListener('touchend', function () {
            lastTouchTs = Date.now();
            endPull();
        }, { passive: true });

        zone.addEventListener('touchcancel', endPull, { passive: true });

        // 同時支援滑鼠拖曳（便於瀏覽器手機版預覽測試）
        zone.addEventListener('mousedown', function (e) {
            if (e.button !== 0 || Date.now() - lastTouchTs < 600) return;
            startPull(e.clientX, e.clientY);
        });
        window.addEventListener('mousemove', function (e) {
            if (!isPulling || Date.now() - lastTouchTs < 600) return;
            movePull(e.clientX, e.clientY, e);
        });
        window.addEventListener('mouseup', function () {
            if (!isPulling || Date.now() - lastTouchTs < 600) return;
            endPull();
        });
    }
    setupMobileCenterPullToReload();

    // 依目前使用中帳號的變動，延遲(去抖動)自動推送至雲端，避免頻繁操作時過度發送請求
    let cloudSyncDebounceTimer = null;
    let cloudSyncPendingAccountId = null; // 目前正排隊等待去抖動送出同步的帳號 id
    function scheduleCloudSync() {
        if (!AUTO_SYNC_ENABLED) return; // 🩹 使用者已關閉「自動雲端同步」，僅保留帳號管理頁的手動同步按鈕可用
        const acc = getActiveAccount();
        if (!acc || !acc.syncEnabled || !acc.hasPassword) return;
        clearTimeout(cloudSyncDebounceTimer);
        cloudSyncPendingAccountId = acc.id;
        cloudSyncDebounceTimer = setTimeout(() => { cloudSyncPendingAccountId = null; cloudSyncAccount(acc.id, { silent: true }); }, 2500);
    }

    // 🩹 修復「好友／展示櫃不會同步」：立即取消尚在排隊(去抖動)中的雲端同步計時器，並馬上補推一次，
    // 不要讓這類「一次性、不頻繁」的操作繼續等待原本給連續交易用的 2.5 秒去抖動延遲——
    // 也用於「切換本機帳號前」，確保切換前尚未送出的異動不會被遺留在計時器裡而遺失或跑錯帳號
    async function flushPendingCloudSync() {
        if (!cloudSyncDebounceTimer) return;
        clearTimeout(cloudSyncDebounceTimer);
        cloudSyncDebounceTimer = null;
        const id = cloudSyncPendingAccountId;
        cloudSyncPendingAccountId = null;
        if (id) { await cloudSyncAccount(id, { silent: true }); }
    }

    // 啟用/關閉指定帳號的遠端同步；啟用前提為該帳號必須已設定密碼 (雲端驗證需要 passwordHash)
    async function toggleAccountSync(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc) return;

        if (!acc.syncEnabled) {
            if (!acc.hasPassword) {
                const goSet = confirm(`啟用遠端同步前，「${acc.name}」必須先設定密碼（雲端驗證需要密碼保護）。\n是否現在為此帳號設定密碼？`);
                renderAccountManagerList();
                if (!goSet) return;
                await setAccountPassword(accountId);
                if (!acc.hasPassword) return;
            }
            acc.syncEnabled = true;
            saveAccountsMeta(); renderAccountManagerList();
            triggerDynamicFeedback(`正在為「${acc.name}」啟用雲端同步...`, 'gray', null, null);
            const result = await cloudSyncAccount(accountId, { silent: true });
            if (result && result.success) {
                triggerDynamicFeedback(`「${acc.name}」已啟用遠端登入`, 'buy', null, null, { variant: 'hold-to-cloud' });
            } else {
                acc.syncEnabled = false; saveAccountsMeta();
                triggerDynamicFeedback((result && result.msg) || '連線雲端失敗，已取消啟用', 'sell', null, null);
            }
            renderAccountManagerList();
        } else {
            acc.syncEnabled = false;
            saveAccountsMeta(); renderAccountManagerList();
            triggerDynamicFeedback(`已關閉「${acc.name}」的遠端登入`, 'gray', null, null);
        }
    }

    // 從雲端登入既有帳號：以獨一無二的 accountId（登入碼，如遊戲引繼碼）＋密碼向雲端驗證，避免同名帳號造成的登入衝突
    async function remoteLoginAccount() {
        const inputId = prompt('請輸入雲端帳號登入碼 (Account ID)：');
        if (!inputId || !inputId.trim()) return;
        const trimmedId = inputId.trim();

        const pwd = await openPasswordModal({ title: `登入雲端帳號「${trimmedId}」`, desc: '請輸入此雲端帳號的密碼以取回資料' });
        if (pwd === null) return;

        const passwordHash = await hashPassword(pwd);
        triggerDynamicFeedback('正在連線雲端驗證帳號...', 'gray', null, null);
        const result = await callCloudApi({ action: 'login', accountId: trimmedId, passwordHash });

        if (!result || !result.success) { triggerDynamicFeedback((result && result.msg) || '登入失敗，請確認登入碼與密碼是否正確', 'sell', null, null); return; }

        let importedState = null;
        try { importedState = JSON.parse(result.stateJSON); } catch (e) { importedState = null; }
        if (!importedState) { triggerDynamicFeedback('雲端資料格式錯誤，無法還原', 'sell', null, null); return; }
        importedState.baseCurrency = (typeof importedState.baseCurrency === 'string' && importedState.baseCurrency.trim()) ? importedState.baseCurrency.trim().toUpperCase() : 'TWD';
        importedState.initialCapital = (typeof importedState.initialCapital === 'number' && isFinite(importedState.initialCapital) && importedState.initialCapital > 0) ? importedState.initialCapital : DEFAULT_INITIAL_CAPITAL;
        importedState.initialCapitalCurrency = (typeof importedState.initialCapitalCurrency === 'string' && importedState.initialCapitalCurrency.trim()) ? importedState.initialCapitalCurrency.trim().toUpperCase() : importedState.baseCurrency;
        importedState.stopLoss = importedState.stopLoss || { enabled: false, percent: 10 };
        importedState.limitOrders = importedState.limitOrders || [];
        importedState.lastActiveAt = importedState.lastActiveAt || 0;
        importedState.cardTags = importedState.cardTags || {};
        importedState.dcaPlans = importedState.dcaPlans || [];

        const id = result.accountId || trimmedId || generateAccountId();
        if (ACCOUNTS.find(a => a.id === id)) { alert('本機已經存在此帳號，無法重複登入！'); return; }

        const storageKey = `ACORNTRADE_DATA_${id}`;
        const finalName = result.accountName || '雲端下載帳戶';
        // 🩹 從雲端下載的完整資料（含歷史交易紀錄）落地時，ledger 拆存進 IndexedDB，localStorage 只留輕量欄位
        persistAccountState(storageKey, importedState);
        ACCOUNTS.push({
            id, name: finalName, storageKey,
            baseCurrency: importedState.baseCurrency,
            initialCapital: importedState.initialCapital,
            initialCapitalCurrency: importedState.initialCapitalCurrency,
            hasPassword: true, passwordHash, syncEnabled: true, requirePasswordOnBoot: true, createdAt: Date.now()
        });
        saveAccountsMeta();
        renderAccountManagerList();
        triggerDynamicFeedback(`已從雲端登入帳號「${finalName}」`, 'buy', null, null, { variant: 'cloud-pull' });
    }

    // 修改雲端登入碼（accountId）：僅已啟用雲端同步的帳號可修改；需先向雲端查詢確認新代碼全域唯一，通過後才將雲端資料遷移至新代碼並刪除舊代碼
    async function changeAccountLoginCode(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc || !acc.syncEnabled) return;
        if (acc.hasPassword) { const ok = await verifyAccountPassword(acc); if (!ok) return; }

        const inputId = prompt(`請輸入「${acc.name}」的新登入碼（英數字/底線/連字號，3-40字，需全域唯一）：`, acc.id);
        if (!inputId || !inputId.trim()) return;
        const newId = inputId.trim();
        if (newId === acc.id) return;
        if (!/^[a-zA-Z0-9_-]{3,40}$/.test(newId)) { alert('登入碼格式不正確，僅能包含英文字母、數字、底線與連字號，長度需為 3-40'); return; }
        if (ACCOUNTS.find(a => a.id === newId)) { alert('本機已存在相同登入碼的帳號，請換一個'); return; }

        triggerDynamicFeedback('正在向雲端查詢登入碼是否可用...', 'gray', null, null);
        const check = await callCloudApi({ action: 'check_id', accountId: newId });
        if (!check || !check.success) { triggerDynamicFeedback((check && check.msg) || '查詢失敗，請稍後再試', 'sell', null, null); return; }
        if (check.exists) { triggerDynamicFeedback('此登入碼已被使用，請換一個', 'sell', null, null); return; }

        const oldId = acc.id;
        // 🩹 龐大的歷史交易紀錄已改存 IndexedDB，非目前使用中的帳號需合併 localStorage 輕量欄位＋IndexedDB 的 ledger 才是完整資料
        const raw = await getAccountRawStateJSON(acc);
        triggerDynamicFeedback('查詢確認唯一，正在更新登入碼...', 'gray', null, null);
        const createResult = await callCloudApi({ action: 'sync', accountId: newId, accountName: acc.name, passwordHash: acc.passwordHash, stateJSON: raw });
        if (!createResult || !createResult.success) { triggerDynamicFeedback((createResult && createResult.msg) || '更新登入碼失敗', 'sell', null, null); return; }
        await callCloudApi({ action: 'delete', accountId: oldId }); // 清除舊登入碼在雲端的資料

        acc.id = newId;
        if (activeAccountId === oldId) { activeAccountId = newId; localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId); }
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(`登入碼已更新為「${newId}」`, 'buy', null, null);
    }
