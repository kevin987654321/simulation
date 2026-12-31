// AcornTrade｜歷史價格／匯率自動帶入、觸覺回饋、下單區版面、圖表高度鎖定、側邊選單手勢
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    let fetchPriceTimer = null;
    function autoFetchHistoricalPrice() {
        autoFetchHistoricalFxRate();
        clearTimeout(fetchPriceTimer);
        fetchPriceTimer = setTimeout(async () => {
            const dateVal = document.getElementById("tm-date").value, hVal = document.getElementById("tm-hour").value, mVal = document.getElementById("tm-minute").value;
            const ticker = document.getElementById("tm-ticker").value.trim().toUpperCase(), priceInput = document.getElementById("tm-price");

            if (!dateVal || !ticker || hVal.length !== 2 || mVal.length !== 2) return;

            const timeVal = `${hVal}:${mVal}`, targetTime = new Date(`${dateVal}T${timeVal}`).getTime();
            if(isNaN(targetTime)) return;
            const targetSec = Math.floor(targetTime / 1000);

            priceInput.placeholder = "查詢中..."; priceInput.value = ""; 
            const nowSec = Math.floor(Date.now() / 1000), daysDiff = (nowSec - targetSec) / 86400;
            let interval = '1m'; if (daysDiff > 59) interval = '1d'; else if (daysDiff > 6) interval = '5m'; 

            try {
                const p1 = targetSec - (86400 * 4), p2 = targetSec + (86400 * 4); 
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${p1}&period2=${p2}&interval=${interval}`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }), json = await res.json();
                
                if(json.chart && json.chart.result && json.chart.result[0]) {
                    const result = json.chart.result[0], timestamps = result.timestamp || [], closes = result.indicators.quote[0].close || [];
                    if (timestamps.length > 0) {
                        let closestIdx = -1, minDiff = Infinity;
                        for(let i = 0; i < timestamps.length; i++) {
                            if(closes[i] === null || closes[i] === undefined) continue;
                            const diff = Math.abs(timestamps[i] - targetSec); if (diff < minDiff) { minDiff = diff; closestIdx = i; }
                        }
                        if(closestIdx !== -1) {
                            priceInput.value = closes[closestIdx].toFixed(2); priceInput.placeholder = "";
                            const fetchedDate = new Date(timestamps[closestIdx] * 1000), tStr = `${fetchedDate.getMonth()+1}/${fetchedDate.getDate()} ${String(fetchedDate.getHours()).padStart(2, '0')}:${String(fetchedDate.getMinutes()).padStart(2, '0')}`;
                            triggerDynamicFeedback(`精準撈取 ${tStr} 報價`, 'gray', priceInput, closes[closestIdx].toFixed(2));
                            return;
                        }
                    }
                }
                priceInput.placeholder = "查無此時段報價";
            } catch(e) { priceInput.placeholder = "查詢失敗"; }
        }, 600);
    }

    // ============================================================
    // 💱 時光機歷史匯率精準補登 (Historical FX Rate Accuracy)
    // 補登歷史交易時，自動查詢「交易當下那天」的實際結匯匯率並填入
    // 「結匯匯率」欄位（可手動覆寫），讓歷史對帳單的台幣成本被凍結在
    // 交易當下的匯率，而不是隨著之後即時匯率浮動。
    // ============================================================
    let fetchFxTimer = null;
    function autoFetchHistoricalFxRate() {
        const fxInput = document.getElementById("tm-fxrate");
        if (!fxInput) return;
        clearTimeout(fetchFxTimer);

        const dateVal = document.getElementById("tm-date").value, hVal = document.getElementById("tm-hour").value, mVal = document.getElementById("tm-minute").value;
        const ticker = document.getElementById("tm-ticker").value.trim().toUpperCase();
        if (!dateVal || !ticker || hVal.length !== 2 || mVal.length !== 2) return;

        const baseCur = getBaseCurrency();
        const currency = getCurrencyForTicker(ticker);
        if (currency === baseCur) { fxInput.value = '1'; fxInput.placeholder = ''; fxInput.disabled = true; return; }
        fxInput.disabled = false;

        const targetTime = new Date(`${dateVal}T${hVal}:${mVal}`).getTime();
        if (isNaN(targetTime)) return;
        const targetSec = Math.floor(targetTime / 1000);

        async function fetchClosestDailyClose(symbol) {
            const p1 = targetSec - (86400 * 5), p2 = targetSec + (86400 * 5);
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${p1}&period2=${p2}&interval=1d`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" });
            if (!res.ok) return null;
            const json = await res.json();
            if (json.chart && json.chart.result && json.chart.result[0]) {
                const result = json.chart.result[0], timestamps = result.timestamp || [], closes = result.indicators.quote[0].close || [];
                let closestIdx = -1, minDiff = Infinity;
                for (let i = 0; i < timestamps.length; i++) {
                    if (closes[i] === null || closes[i] === undefined) continue;
                    const diff = Math.abs(timestamps[i] - targetSec); if (diff < minDiff) { minDiff = diff; closestIdx = i; }
                }
                if (closestIdx !== -1 && closes[closestIdx] > 0) return closes[closestIdx];
            }
            return null;
        }

        fxInput.placeholder = "查詢歷史匯率中...";
        fetchFxTimer = setTimeout(async () => {
            try {
                let fxVal = null;
                if (baseCur === 'TWD') {
                    fxVal = await fetchClosestDailyClose(getCurrencyFxSymbol(currency));
                } else {
                    const directSym = currency === 'USD' ? `${baseCur}=X` : `${currency}${baseCur}=X`;
                    fxVal = await fetchClosestDailyClose(directSym);
                    if (!fxVal) {
                        const rFrom = currency === 'TWD' ? 1 : await fetchClosestDailyClose(getCurrencyFxSymbol(currency));
                        const rTo = await fetchClosestDailyClose(getCurrencyFxSymbol(baseCur));
                        if (rFrom && rTo && rTo > 0) fxVal = rFrom / rTo;
                    }
                }
                if (fxVal && isFinite(fxVal) && fxVal > 0) {
                    fxInput.value = fxVal.toFixed(4); fxInput.placeholder = '';
                    triggerDynamicFeedback(`已鎖定當日結匯匯率 ${fxVal.toFixed(4)}`, 'gray', fxInput, fxVal.toFixed(4));
                    return;
                }
                fxInput.placeholder = "查無歷史匯率，請手動輸入";
            } catch (e) { fxInput.placeholder = "查詢失敗，請手動輸入"; }
        }, 600);
    }

    function triggerDynamicFeedback(msg, type, targetBtn, valueText, opts) {
        // 🐗 手機版優先使用新版極簡小山豬彈出通知（電腦版仍維持既有 Toast 樣式）
        let handledByBoarNotif = false;
        if (window.innerWidth <= 768 && window.BoarNotif && typeof window.BoarNotif.notify === 'function' && window.BoarNotif.isEnabled()) {
            handledByBoarNotif = !!window.BoarNotif.notify(msg, type, valueText, opts);
        }

        if (!handledByBoarNotif) {
            const container = document.getElementById('toast-container'), toast = document.createElement('div');
            
            let iconClass = 'fa-circle-check';
            if (type === 'buy') iconClass = 'fa-circle-arrow-up';
            else if (type === 'sell') iconClass = 'fa-circle-arrow-down';
            else if (type === 'gray') iconClass = 'fa-clock-rotate-left'; 

            toast.className = `toast ${type}`; 
            toast.innerHTML = `<i class="fa-solid ${iconClass}" style="font-size:18px;"></i> <span>${msg}</span> <div class="toast-progress"></div>`;
            container.appendChild(toast); 
            setTimeout(() => { toast.classList.add('leaving'); setTimeout(() => toast.remove(), 350); }, 3000);
        }

        if (targetBtn && valueText) {
            const rect = targetBtn.getBoundingClientRect(), floatEl = document.createElement('div'); floatEl.className = 'float-popup';
            
            if (type === 'buy') floatEl.style.color = 'var(--color-buy)';
            else if (type === 'sell') floatEl.style.color = 'var(--color-sell)';
            else if (type === 'gray') floatEl.style.color = '#ccc';

            floatEl.style.left = `${rect.left + rect.width / 2 - 40}px`; floatEl.style.top = `${rect.top - 10}px`;
            floatEl.innerText = valueText; document.body.appendChild(floatEl); setTimeout(() => floatEl.remove(), 1200);
        }
        const navEl = document.getElementById('nav-total');
        if (navEl) {
            navEl.classList.remove('value-pulse'); void navEl.offsetWidth; navEl.classList.add('value-pulse');
        }
    }

    function adaptTradeLayout() { const panel = document.getElementById("shared-trade-panel"); if (window.innerWidth <= 768) document.getElementById("mobile-trade-col").appendChild(panel); else document.getElementById("desktop-trade-col").appendChild(panel); }

    // ✨ 下單區收合／展開：僅桌機版適用。改用 requestAnimationFrame 每一影格直接指定明確的 px
    // 寬度到 grid-template-columns，完全不依賴 CSS 對這個屬性做轉場動畫（詳見上方 CSS 註解），
    // 徹底避開「動畫卡在中間值」「重複點擊狀態打架」的問題。
    let tradeColRAF = null;
    function toggleTradeColumn() {
        if (window.innerWidth <= 768) return;
        const body = document.querySelector('.dashboard-body');
        const col = document.getElementById('desktop-trade-col');
        const panel = document.getElementById('shared-trade-panel');
        if (!body || !col || !panel) return;

        // 若上一個收合／展開動畫還在跑，先取消，並以「目前畫面上實際的寬度」作為新動畫的起點，
        // 這樣快速重複點擊也只會平順地接續播放，不會卡住或跳動。
        if (tradeColRAF) { cancelAnimationFrame(tradeColRAF); tradeColRAF = null; }

        const collapsing = !body.classList.contains('trade-col-collapsed');
        const gap = 14; // 對應 .dashboard-body 的 gap
        const naturalWidth = Math.max(0, (body.clientWidth - gap) / 4); // 3fr:1fr → 下單區固定佔可用寬度的 1/4
        const startWidth = col.getBoundingClientRect().width;
        const endWidth = collapsing ? 0 : naturalWidth;

        // 動畫全程用明確 px 鎖定欄寬，欄寬不會受內容大小影響，因此淡出/淡入可以跟欄寬動畫同步進行，
        // 不需要再分成「先淡出/後收欄寬」兩個階段。
        col.style.overflow = 'hidden';
        body.style.gridTemplateColumns = `1fr ${startWidth}px`;
        void body.offsetWidth; // 強制 reflow，確保起始寬度先套用，動畫才會從正確的起點開始

        body.classList.toggle('trade-col-collapsed', collapsing);
        document.body.classList.toggle('trade-col-collapsed', collapsing);
        panel.classList.toggle('trade-panel-fading', collapsing);

        const duration = 350;
        const startTime = performance.now();
        const ease = (t) => 1 - Math.pow(1 - t, 3); // cubic ease-out

        function step(now) {
            const t = Math.min(1, (now - startTime) / duration);
            const w = startWidth + (endWidth - startWidth) * ease(t);
            body.style.gridTemplateColumns = `1fr ${w}px`;
            if (t < 1) {
                tradeColRAF = requestAnimationFrame(step);
            } else {
                tradeColRAF = null;
                // 動畫結束，清空 inline style，交還給 CSS 規則（收合：.trade-col-collapsed{1fr 0fr}；
                // 展開：最上方原本的 3fr 1fr），確保靜止時的響應式行為與修改前完全一致。
                body.style.gridTemplateColumns = '';
                col.style.overflow = collapsing ? 'hidden' : '';
            }
        }
        tradeColRAF = requestAnimationFrame(step);
    }

    // 🩹 圖表區高度「隨視窗高度鎖定」：問題不只發生在動畫過程中，收合／展開「定型」後的
    // 靜止狀態，圖表區高度也可能出現些微落差（寬度改變連帶讓 Chart.js 響應式重繪，重繪結果
    // 偶爾跟純 CSS flex 算出來的高度差個幾 px），導致下方 Gemini 區塊的位置在兩種狀態下
    // 「定型」後仍有落差。做法：只要視窗高度沒變，就把圖表區高度明確鎖死在目前量到的實際高度，
    // 不論收合、展開、或任何跟寬度有關的版面調整都不會牽動它；只有當視窗高度真的改變時，
    // 才重新解鎖、量測一次「彈性狀態下應有的高度」、再鎖回新的高度，維持原本的響應式行為。
    // 手機版（<=768px）維持原本彈性版面，不套用鎖定。
    let chartHeightLockedForViewportH = null;
    function relockChartHeight() {
        const chartContainer = document.getElementById('chart-container');
        if (!chartContainer) return;
        const boarVisible = !document.body.classList.contains('hide-boar-scene') && !!document.getElementById('boar-scene-container');
        if (window.innerWidth <= 768 || boarVisible) {
            chartContainer.style.flex = '';
            chartContainer.style.height = '';
            chartHeightLockedForViewportH = null;
            return;
        }
        chartContainer.style.flex = '';
        chartContainer.style.height = '';
        void chartContainer.offsetHeight; // 強制 reflow，量出「彈性狀態下」應有的自然高度
        const naturalHeight = chartContainer.getBoundingClientRect().height;
        if (naturalHeight > 0) {
            chartContainer.style.flex = 'none';
            chartContainer.style.height = `${naturalHeight}px`;
        }
        chartHeightLockedForViewportH = window.innerHeight;
    }
    // 🩹 初次鎖定的時機很重要：此時開機流程（帳號資料、主題／設定 class）都還沒跑完，
    // 這裡量到的高度可能是「還沒套用完整設定」前的暫時值，鎖錯了會導致初始高度跟開機完成後
    // 應有的樣子對不上（要手動縮放視窗觸發一次重新量測才會恢復正常）。真正的初次鎖定改成在
    // startApp() 完全跑完、畫面確定穩定繪製過後才執行（見檔案最下方 startApp().then() 區塊），
    // 這裡先只註冊 resize 監聽，不在此時鎖定。
    window.addEventListener('resize', () => {
        if (window.innerWidth <= 768) { relockChartHeight(); return; }
        if (window.innerHeight !== chartHeightLockedForViewportH) relockChartHeight();
    });

    adaptTradeLayout(); window.addEventListener("resize", adaptTradeLayout);

    const sidebarEl = document.getElementById('sidebar'), overlayEl = document.getElementById('sidebar-overlay');
    let sStartX = 0, sStartY = 0, sCurrentX = 0, sLastX = 0, sLastTs = 0, sVelocityX = 0, sSmoothVelX = 0;
    let sIsDragging = false, sIsDetermined = false, sDragMode = null; // 'open' | 'close' | null
    let sGlideTimer = null, sMaterializeCleanupTimer = null, sRetractCleanupTimer = null;
    const SIDEBAR_WIDTH = 260, SWIPE_THRESHOLD = SIDEBAR_WIDTH * 0.25;
    const FULL_OPEN_ALPHA = 0.68;
    const GLASS_MAX_DRAG_ALPHA = +(FULL_OPEN_ALPHA * 0.80).toFixed(3); // 拉動過程背景變暗總量為完整展開的 80% (0.544)
    const BTN_OPEN_SLIDE_MS = 360;
    const BTN_OPEN_HALFWAY_MS = Math.round(BTN_OPEN_SLIDE_MS * 0.5); // 展開過程到一半時（180ms）開始平滑填色與內容過渡

    // 🎚️ 手機版右滑展開防抖＋臨界阻尼延緩跟手平滑化參數
    const SWIPE_JITTER_PX = 1.8;   // 防抖死區（px）：過濾手指微幅抖動
    const SWIPE_FOLLOW_RATE = 12;  // 跟手追隨係數：溫和延緩尾隨手指
    const SWIPE_MAX_SPEED = 1100;  // 最高均速上限（px/s）：防止突衝確保速度均勻

    let sRawTargetX = 0, sFilteredTargetX = 0, sVisualX = 0, sVisualVel = 0;
    let sDragRafId = null, sDragRafLastTs = 0;

    function stopSidebarDragRaf() {
        if (sDragRafId !== null) {
            cancelAnimationFrame(sDragRafId);
            sDragRafId = null;
        }
        sDragRafLastTs = 0;
        sVisualVel = 0;
    }

    function renderSidebarDragFrame(xPx) {
        const clamped = Math.max(0, Math.min(SIDEBAR_WIDTH, xPx));
        const progress = clamped / SIDEBAR_WIDTH;
        sidebarEl.style.transform = `translateX(${(clamped - SIDEBAR_WIDTH).toFixed(1)}px)`;
        sidebarEl.classList.toggle('glass-ready', progress >= 0.92);
        applyOverlaySlowDragVisual(progress, clamped);
    }

    function stepSidebarDragLoop(nowTs) {
        if (sDragMode !== 'open' || !sIsDragging) {
            sDragRafId = null;
            return;
        }
        const dt = sDragRafLastTs ? Math.min(0.05, Math.max(0.001, (nowTs - sDragRafLastTs) / 1000)) : 0.016;
        sDragRafLastTs = nowTs;

        const diff = sFilteredTargetX - sVisualX;

        if (Math.abs(diff) < 0.15 && Math.abs(sVisualVel) < 2) {
            sVisualX = sFilteredTargetX;
            sVisualVel = 0;
        } else {
            // 臨界阻尼速度追隨（kv = 4 * kp，阻尼比 ζ = 1.0 零過衝）＋ 最高均速上限，確保展開速度均勻平滑
            let desiredVel = diff * SWIPE_FOLLOW_RATE;
            if (desiredVel > SWIPE_MAX_SPEED) desiredVel = SWIPE_MAX_SPEED;
            else if (desiredVel < -SWIPE_MAX_SPEED) desiredVel = -SWIPE_MAX_SPEED;
            const velAlpha = 1 - Math.exp(-(SWIPE_FOLLOW_RATE * 4) * dt);
            sVisualVel += (desiredVel - sVisualVel) * velAlpha;
            sVisualX = Math.max(0, Math.min(SIDEBAR_WIDTH, sVisualX + sVisualVel * dt));
        }

        renderSidebarDragFrame(sVisualX);
        sDragRafId = requestAnimationFrame(stepSidebarDragLoop);
    }

    function startSidebarDragRaf() {
        if (sDragRafId === null) {
            sDragRafLastTs = performance.now();
            sDragRafId = requestAnimationFrame(stepSidebarDragLoop);
        }
    }

    function clearSidebarAnimTimers() {
        stopSidebarDragRaf();
        if (sGlideTimer) { clearTimeout(sGlideTimer); sGlideTimer = null; }
        if (sMaterializeCleanupTimer) { clearTimeout(sMaterializeCleanupTimer); sMaterializeCleanupTimer = null; }
        if (sRetractCleanupTimer) { clearTimeout(sRetractCleanupTimer); sRetractCleanupTimer = null; }
    }

    function clearOverlayInlineStyles() {
        overlayEl.style.opacity = '';
        overlayEl.style.left = '';
        overlayEl.style.backgroundColor = '';
    }

    function clearSidebarChildDelays() {
        Array.from(sidebarEl.children).forEach((child) => {
            child.style.transitionDelay = '';
        });
    }

    function applySidebarStaggerDelays(baseDelayMs, stepMs) {
        let visIdx = 0;
        Array.from(sidebarEl.children).forEach((child) => {
            const isHidden = window.getComputedStyle(child).display === 'none';
            if (isHidden) {
                child.style.transitionDelay = '0ms';
            } else {
                child.style.transitionDelay = `${baseDelayMs + Math.min(visIdx, 7) * stepMs}ms`;
                visIdx++;
            }
        });
    }

    function applyOverlaySlowDragVisual(progress, revealX) {
        const p = Math.max(0, Math.min(1, progress));
        // 放緩背景變暗曲線（只變暗不模糊）：前半段較緩，拉到底時達完整變暗的 80%（0.544），放開後補齊剩餘 20%
        const slow = Math.pow(p, 1.9);
        const alpha = (slow * GLASS_MAX_DRAG_ALPHA).toFixed(3);
        overlayEl.style.left = `${Math.max(0, Math.min(SIDEBAR_WIDTH, revealX)).toFixed(1)}px`;
        overlayEl.style.backgroundColor = `rgba(4, 4, 8, ${alpha})`;
    }

    function applyOverlayCloseDragVisual(progress) {
        const p = Math.max(0, Math.min(1, progress));
        const alpha = (p * FULL_OPEN_ALPHA).toFixed(3);
        overlayEl.style.left = '0px';
        overlayEl.style.backgroundColor = `rgba(4, 4, 8, ${alpha})`;
    }

    function beginSidebarMaterialize() {
        clearSidebarAnimTimers();
        // 先鎖定透明玻璃與 260px 右側暗度起點，強制 reflow 後平滑展開填色、微交錯滑入內容與完整背景變暗
        sidebarEl.classList.remove('dragging', 'glass-gliding', 'glass-retracting', 'btn-opening');
        applySidebarStaggerDelays(55, 24);

        void sidebarEl.offsetWidth;
        void overlayEl.offsetWidth;

        sidebarEl.classList.add('open', 'materializing');
        sidebarEl.classList.remove('glass-shell', 'glass-ready');
        sidebarEl.style.transform = '';

        overlayEl.classList.remove('dragging', 'dragging-open', 'glass-gliding', 'glass-retracting', 'btn-opening-ov');
        overlayEl.style.left = `${SIDEBAR_WIDTH}px`;
        overlayEl.style.opacity = '';
        overlayEl.style.backgroundColor = '';
        overlayEl.classList.add('active');

        sMaterializeCleanupTimer = setTimeout(() => {
            sMaterializeCleanupTimer = null;
            sidebarEl.classList.remove('materializing', 'btn-opening');
            overlayEl.classList.remove('btn-opening-ov');
            clearSidebarChildDelays();
            // 選單已完全成為不透明黑底，靜默將遮罩左緣歸回 0px，方便之後左滑關閉時底下已有完整暗幕
            if (sidebarEl.classList.contains('open')) {
                const prevTransition = overlayEl.style.transition;
                overlayEl.style.transition = 'none';
                overlayEl.style.left = '';
                void overlayEl.offsetWidth;
                overlayEl.style.transition = prevTransition;
            }
        }, 600);
    }

    function openSidebarWithButtonAnimation() {
        clearSidebarAnimTimers();
        clearSidebarChildDelays();
        clearOverlayInlineStyles();
        if (document.activeElement && document.activeElement.id === 'ai-mini-ticker-input') {
            try { document.activeElement.blur(); } catch (err) {}
        }

        // 點按左上角三條橫線按鈕：前半段（0 -> 180ms）維持透明玻璃滑出，過程至一半時平滑顯影填色與微交錯滑入內容
        sidebarEl.classList.remove('open', 'dragging', 'materializing', 'glass-gliding', 'glass-retracting', 'glass-ready', 'btn-opening');
        sidebarEl.classList.add('glass-shell');
        sidebarEl.style.transform = '';

        overlayEl.classList.remove('active', 'dragging', 'dragging-open', 'glass-gliding', 'glass-retracting', 'btn-opening-ov');
        overlayEl.style.left = '0px';
        overlayEl.style.backgroundColor = 'rgba(4, 4, 8, 0)';

        void sidebarEl.offsetWidth;
        void overlayEl.offsetWidth;

        // 前半段（0 -> 180ms）：透明玻璃滑出＋背景緩慢變暗至 80%
        sidebarEl.classList.add('btn-opening', 'open');
        overlayEl.classList.add('btn-opening-ov');
        overlayEl.style.left = `${SIDEBAR_WIDTH}px`;
        overlayEl.style.backgroundColor = `rgba(4, 4, 8, ${GLASS_MAX_DRAG_ALPHA})`;

        // 過程到一半（180ms）開始平滑填色、微交錯滑入內容與補齊完整背景變暗
        sGlideTimer = setTimeout(() => {
            sGlideTimer = null;
            if (!sidebarEl.classList.contains('open') || !sidebarEl.classList.contains('glass-shell')) return;
            applySidebarStaggerDelays(35, 22);
            sidebarEl.classList.remove('glass-shell', 'glass-ready');
            sidebarEl.classList.add('materializing');
            overlayEl.style.backgroundColor = '';
            overlayEl.classList.add('active');

            sMaterializeCleanupTimer = setTimeout(() => {
                sMaterializeCleanupTimer = null;
                sidebarEl.classList.remove('materializing', 'btn-opening');
                overlayEl.classList.remove('btn-opening-ov');
                clearSidebarChildDelays();
                if (sidebarEl.classList.contains('open')) {
                    const prevTransition = overlayEl.style.transition;
                    overlayEl.style.transition = 'none';
                    overlayEl.style.left = '';
                    void overlayEl.offsetWidth;
                    overlayEl.style.transition = prevTransition;
                }
            }, 600);
        }, BTN_OPEN_HALFWAY_MS);
    }

    function closeSidebarClean() {
        clearSidebarAnimTimers();
        clearSidebarChildDelays();
        sidebarEl.classList.remove('open', 'dragging', 'glass-shell', 'glass-ready', 'glass-gliding', 'glass-retracting', 'materializing', 'btn-opening');
        sidebarEl.style.transform = '';
        overlayEl.classList.remove('active', 'dragging', 'dragging-open', 'glass-gliding', 'glass-retracting', 'btn-opening-ov');
        clearOverlayInlineStyles();
    }

    function toggleSidebar() {
        if (window.innerWidth <= 768) {
            if (sidebarEl.classList.contains('open')) {
                closeSidebarClean();
            } else {
                openSidebarWithButtonAnimation();
            }
            return;
        }
        sidebarEl.classList.toggle('open');
        overlayEl.classList.toggle('active');
        sidebarEl.style.transform = '';
    }

    // 🖱️ 游標停留在左側選單範圍內時，可用滑鼠滾輪上下切換選單項目（依目前畫面上實際可見的項目切換，
    // 略過因裝置類型被 CSS 隱藏的項目，例如手機版限定的「下單櫃檯」，以及已被收合的「模擬」子選單項目）。
    // 切換節流依「設定」頁的 cfg-sidebar-wheel-mode 決定：
    //   'dynamic'（預設）：依滾動速度動態調整節流間隔，滾越快切換越快、滾越慢切換越慢；
    //   'fixed'：維持固定節流間隔，滾動速度不影響切換快慢。
    let sidebarWheelMode = 'dynamic';
    let sidebarWheelLocked = false;
    const SIDEBAR_WHEEL_FIXED_COOLDOWN = 100;
    const SIDEBAR_WHEEL_MIN_COOLDOWN = 60, SIDEBAR_WHEEL_MAX_COOLDOWN = 100;
    const SIDEBAR_WHEEL_MIN_SPEED = 25, SIDEBAR_WHEEL_MAX_SPEED = 40;
    sidebarEl.addEventListener('wheel', (e) => {
        const scrollInner = e.target && typeof e.target.closest === 'function'
            ? e.target.closest('.sub-group.open .sub-group-inner')
            : null;
        if (scrollInner && scrollInner.scrollHeight > scrollInner.clientHeight + 1) {
            return;
        }
        e.preventDefault();
        if (sidebarWheelLocked) return;
        const allItems = Array.from(sidebarEl.querySelectorAll('.menu-item[data-view]'));
        const isItemVisible = (el) => {
            if (el.offsetParent === null) return false;
            const subGroup = el.closest('.sub-group');
            if (subGroup && !subGroup.classList.contains('open')) return false;
            return true;
        };
        const items = allItems.filter(isItemVisible);
        if (!items.length) return;
        const dir = e.deltaY > 0 ? 1 : -1;
        let idx = items.findIndex(el => el.classList.contains('active'));
        let nextIdx;
        if (idx === -1) {
            // 若目前選中的是已被收合的子項目，依滾動方向順接至該群組前／後的下一個可見項目
            const activeRawIdx = allItems.findIndex(el => el.classList.contains('active'));
            if (activeRawIdx !== -1) {
                const candidate = dir > 0
                    ? allItems.slice(activeRawIdx + 1).find(isItemVisible)
                    : allItems.slice(0, activeRawIdx).reverse().find(isItemVisible);
                nextIdx = candidate ? items.indexOf(candidate) : (dir > 0 ? items.length - 1 : 0);
            } else {
                nextIdx = Math.max(0, Math.min(items.length - 1, dir > 0 ? 1 : 0));
            }
        } else {
            nextIdx = Math.max(0, Math.min(items.length - 1, idx + dir));
            if (nextIdx === idx) return;
        }

        let cooldown = SIDEBAR_WHEEL_FIXED_COOLDOWN;
        if (sidebarWheelMode === 'dynamic') {
            // 滾動速度以單次滾輪事件的 |deltaY| 估算：速度越快（數值越大）節流間隔越短，速度越慢節流間隔越長
            const speed = Math.max(SIDEBAR_WHEEL_MIN_SPEED, Math.min(SIDEBAR_WHEEL_MAX_SPEED, Math.abs(e.deltaY)));
            const speedPct = (speed - SIDEBAR_WHEEL_MIN_SPEED) / (SIDEBAR_WHEEL_MAX_SPEED - SIDEBAR_WHEEL_MIN_SPEED);
            cooldown = SIDEBAR_WHEEL_MAX_COOLDOWN - speedPct * (SIDEBAR_WHEEL_MAX_COOLDOWN - SIDEBAR_WHEEL_MIN_COOLDOWN);
        }

        sidebarWheelLocked = true;
        setTimeout(() => { sidebarWheelLocked = false; }, cooldown);
        const target = items[nextIdx];
        if (target) {
            target.click();
            if (target.closest('.sub-group.open') && typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }, { passive: false });
    
    // 📱 判斷本次觸控是否落在「滑動會觸發其他非捲動動作」的元件或遮罩上
    // 原則：只要滑動不會觸發其他動作或捲動，就允許右滑拉出側邊選單（不再硬性封鎖一般區域、純縱捲清單或右側 30% 區域）
    function isTouchBlockedByInteractiveAction(target, clientX, clientY) {
        if (!target || typeof target.closest !== 'function') return false;

        // 1. 啟動畫面、密碼鎖、已啟動的下拉重整、以及 touchstart 即刻輸入的玻璃數字鍵盤
        if (target.closest('#mobile-boot-splash, #boot-lock-overlay, #glass-numpad, #mobile-pull-reload-overlay.active')) {
            return true;
        }
        const pullOv = document.getElementById('mobile-pull-reload-overlay');
        if (pullOv && pullOv.classList.contains('active')) return true;
        if (window.BoarNotif && typeof window.BoarNotif.isDraggingCard === 'function' && window.BoarNotif.isDraggingCard()) return true;

        // 2. 具明確水平拖曳／檢視動作的元件：互動圖表畫布與各類水平滑桿
        if (target.closest('canvas, input[type="range"], .jelly-slider-input, .jelly-slider-container, .pct-slider-row, .pct-slider-track-hit')) {
            return true;
        }

        // 3. 正在聚焦編輯中的文字輸入欄位（水平滑動會移動游標、選取或橫捲文字；未聚焦欄位與勾選開關不阻擋）
        const editable = target.closest('input, textarea, [contenteditable="true"]');
        if (editable) {
            const tag = editable.tagName;
            const inputType = tag === 'INPUT' ? (editable.type || 'text').toLowerCase() : '';
            const isTextEditable = tag === 'TEXTAREA' || editable.isContentEditable ||
                (tag === 'INPUT' && !editable.readOnly && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'file', 'color', 'date', 'time', 'datetime-local', 'month', 'week'].includes(inputType));
            if (isTextEditable && document.activeElement === editable) {
                return true;
            }
        }

        // 4. 主頁小山豬互動區：手機版天空已改為僅點按才觸發流星，故天空允許滑動開選單；小山豬／地面／樹／道具仍保有原互動
        if (target.closest('#boar-scene-container')) {
            const canSwipeOnSky = !!(window.BoarScene && typeof window.BoarScene.isSkyAtClientPoint === 'function' && window.BoarScene.isSkyAtClientPoint(clientX, clientY));
            if (!canSwipeOnSky) return true;
        }

        return false;
    }

    // 🧭 蒐集觸控目標所有可捲動祖先與初始捲動位置，用於在鎖定選單拖曳前檢查：
    //   - 本次水平滑動方向是否會真的捲動某個橫向捲動容器（如橫向表格、橫向頁籤列）
    //   - 在判定為水平拖曳前，瀏覽器是否已經開始原生捲動（避免與捲動搶手勢）
    function collectScrollableAncestors(target) {
        const list = [];
        let el = target;
        while (el && el !== document.body && el !== document.documentElement) {
            if (el.id === 'sidebar' || el.id === 'sidebar-overlay') break;
            if (el.nodeType === 1 && el.tagName !== 'INPUT' && el.tagName !== 'SELECT') {
                const cs = window.getComputedStyle(el);
                const ox = cs.overflowX;
                const oy = cs.overflowY;
                const canScrollX = (ox === 'auto' || ox === 'scroll' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 1;
                const canScrollY = (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 1;
                if (canScrollX || canScrollY) {
                    list.push({
                        el,
                        canScrollX,
                        canScrollY,
                        startScrollLeft: Math.max(0, el.scrollLeft),
                        startScrollTop: Math.max(0, el.scrollTop)
                    });
                }
            }
            el = el.parentElement;
        }
        return list;
    }

    function willSwipeTriggerScroll(ancestors, swipeDir) {
        for (let i = 0; i < ancestors.length; i++) {
            const info = ancestors[i];
            const el = info.el;
            if (!el) continue;
            // 若在方向鎖定前，原生捲動已實際發生位移，一律交給原生捲動不搶手勢（夾限 >= 0 避開 iOS 邊界回彈誤判）
            const curTop = Math.max(0, el.scrollTop);
            const curLeft = Math.max(0, el.scrollLeft);
            if (Math.abs(curTop - info.startScrollTop) > 1 || Math.abs(curLeft - info.startScrollLeft) > 1) {
                return true;
            }
            if (info.canScrollX && el.scrollWidth > el.clientWidth + 1) {
                if (swipeDir === 'right') {
                    // 手指往右滑＝內容往左捲（scrollLeft 減少）：僅在 scrollLeft > 1 時才會觸發捲動
                    if (curLeft > 1) return true;
                } else if (swipeDir === 'left') {
                    // 手指往左滑＝內容往右捲（scrollLeft 增加）：僅在尚未捲到底時才會觸發捲動
                    const maxScrollLeft = el.scrollWidth - el.clientWidth;
                    if (curLeft < maxScrollLeft - 1) return true;
                }
            }
        }
        return false;
    }

    let activeTouches = 0;
    let sScrollAncestors = [];
    document.addEventListener('touchstart', (e) => {
        activeTouches = e.touches.length;
        if (window.innerWidth > 768) return;
        if (e.touches.length !== 1) {
            if (sDragMode) snapSidebar();
            else { sIsDragging = false; sScrollAncestors = []; }
            return;
        }
        if (isCardEditMode || document.body.classList.contains('mobile-splash-active')) {
            sIsDragging = false;
            sScrollAncestors = [];
            return;
        }
        const touch = e.touches[0];
        const isOpen = sidebarEl.classList.contains('open') && !sidebarEl.classList.contains('glass-retracting');
        if (!isOpen && isTouchBlockedByInteractiveAction(e.target, touch.clientX, touch.clientY)) {
            sIsDragging = false;
            sScrollAncestors = [];
            return;
        }
        if (isOpen && e.target && e.target.closest && e.target.closest('input[type="range"], .jelly-slider-input, .jelly-slider-container')) {
            sIsDragging = false;
            sScrollAncestors = [];
            return;
        }

        sStartX = touch.clientX;
        sStartY = touch.clientY;
        sCurrentX = sStartX;
        sLastX = sStartX;
        sLastTs = performance.now();
        sVelocityX = 0;
        sSmoothVelX = 0;
        sRawTargetX = 0;
        sFilteredTargetX = 0;
        sVisualX = 0;
        sVisualVel = 0;
        sScrollAncestors = collectScrollableAncestors(e.target);
        sIsDragging = true;
        sIsDetermined = false;
        sDragMode = null;
    }, {passive: true});
    
    document.addEventListener('touchmove', (e) => {
        if (!sIsDragging || window.innerWidth > 768 || isCardEditMode) return;
        if (e.touches.length !== 1) {
            if (sDragMode) snapSidebar();
            else { sIsDragging = false; sScrollAncestors = []; }
            return;
        }
        const nowTs = performance.now();
        sCurrentX = e.touches[0].clientX;
        const dt = Math.max(1, nowTs - sLastTs);
        sVelocityX = (sCurrentX - sLastX) / dt;
        sSmoothVelX = sSmoothVelX * 0.65 + sVelocityX * 0.35;
        sLastX = sCurrentX;
        sLastTs = nowTs;

        const diffX = sCurrentX - sStartX, diffY = e.touches[0].clientY - sStartY;
        const absX = Math.abs(diffX), absY = Math.abs(diffY);
        if (!sIsDetermined) {
            if (absX > 5 && absX > absY * 1.15) {
                sIsDetermined = true;
                const isOpen = sidebarEl.classList.contains('open') && !sidebarEl.classList.contains('glass-retracting');
                const pullOv = document.getElementById('mobile-pull-reload-overlay');
                const boarNotifDragging = !!(window.BoarNotif && typeof window.BoarNotif.isDraggingCard === 'function' && window.BoarNotif.isDraggingCard());
                if (e.defaultPrevented || (e.isTrusted && !e.cancelable) || (pullOv && pullOv.classList.contains('active')) || boarNotifDragging) {
                    sIsDragging = false;
                    sScrollAncestors = [];
                    return;
                }
                if (!isOpen && diffX > 0) {
                    // 若此次右滑會實際捲動任何橫向容器（或原生捲動已開始），則不開啟選單
                    if (willSwipeTriggerScroll(sScrollAncestors, 'right')) {
                        sIsDragging = false;
                        sScrollAncestors = [];
                        return;
                    }
                    sDragMode = 'open';
                    clearSidebarAnimTimers();
                    clearSidebarChildDelays();
                    // 確認進入右滑開選單後，取消互動區天空的點按待觸發流星、收起數值條按壓顯示並關閉迷你代號鍵盤
                    if (window.BoarScene && typeof window.BoarScene.cancelPendingSkyTap === 'function') {
                        window.BoarScene.cancelPendingSkyTap();
                    }
                    document.querySelectorAll('.stat-bar-card.pressing').forEach((c) => c.classList.remove('pressing'));
                    if (document.activeElement && document.activeElement.id === 'ai-mini-ticker-input') {
                        try { document.activeElement.blur(); } catch (err) {}
                    }
                    sidebarEl.classList.remove('open', 'materializing', 'glass-gliding', 'glass-retracting', 'btn-opening');
                    sidebarEl.classList.add('dragging', 'glass-shell');
                    overlayEl.classList.remove('active', 'glass-gliding', 'glass-retracting', 'btn-opening-ov');
                    overlayEl.classList.add('dragging-open');
                    const initX = Math.max(0, Math.min(SIDEBAR_WIDTH, diffX));
                    sRawTargetX = initX;
                    sFilteredTargetX = initX;
                    sVisualX = 0;
                    sVisualVel = 0;
                    renderSidebarDragFrame(0);
                    startSidebarDragRaf();
                } else if (isOpen && diffX < 0) {
                    if (willSwipeTriggerScroll(sScrollAncestors, 'left')) {
                        sIsDragging = false;
                        sScrollAncestors = [];
                        return;
                    }
                    sDragMode = 'close';
                    clearSidebarAnimTimers();
                    clearSidebarChildDelays();
                    sidebarEl.classList.remove('glass-shell', 'glass-ready', 'glass-gliding', 'glass-retracting', 'materializing', 'btn-opening');
                    sidebarEl.classList.add('dragging');
                    overlayEl.classList.remove('glass-gliding', 'glass-retracting', 'dragging-open', 'btn-opening-ov');
                    overlayEl.classList.add('dragging');
                } else {
                    sIsDragging = false;
                    sScrollAncestors = [];
                    return;
                }
            } else if (absY > 5 && absY * 1.15 >= absX) {
                sIsDragging = false;
                sScrollAncestors = [];
                return;
            } else {
                return;
            }
        }

        if (sDragMode === 'open') {
            if (e.cancelable) e.preventDefault();
            const clampedX = Math.max(0, Math.min(SIDEBAR_WIDTH, diffX));
            sRawTargetX = clampedX;
            // 防抖死區（連續遲滯濾波）：忽略微幅往復抖動，推越死區時連續平滑推進、兩端貼齊無死角
            if (clampedX === 0 || clampedX === SIDEBAR_WIDTH) {
                sFilteredTargetX = clampedX;
            } else {
                const delta = clampedX - sFilteredTargetX;
                if (Math.abs(delta) >= SWIPE_JITTER_PX) {
                    sFilteredTargetX = clampedX - Math.sign(delta) * (SWIPE_JITTER_PX * 0.5);
                }
            }
            startSidebarDragRaf();
        } else if (sDragMode === 'close') {
            if (e.cancelable) e.preventDefault();
            const clampedNeg = Math.max(-SIDEBAR_WIDTH, Math.min(0, diffX));
            const progress = 1 + clampedNeg / SIDEBAR_WIDTH;
            sidebarEl.style.transform = `translateX(${clampedNeg.toFixed(1)}px)`;
            applyOverlayCloseDragVisual(progress);
        }
    }, {passive: false});
    
    function snapSidebar() {
        stopSidebarDragRaf();
        sScrollAncestors = [];
        if (sidebarEl.style.transform === '' && !sDragMode) {
            sIsDragging = false;
            return;
        }

        const diffX = sCurrentX - sStartX;
        const mode = sDragMode;
        const velX = sSmoothVelX;
        const visualXAtEnd = sVisualX;
        const rawXAtEnd = sRawTargetX;

        sIsDragging = false;
        sIsDetermined = false;
        sDragMode = null;
        sStartX = 0;
        sCurrentX = 0;
        sVelocityX = 0;
        sSmoothVelX = 0;

        if (mode === 'open') {
            const clampedX = Math.max(0, Math.min(SIDEBAR_WIDTH, Math.max(diffX, rawXAtEnd)));
            const targetProgress = clampedX / SIDEBAR_WIDTH;
            const visualProgress = Math.max(0, Math.min(1, visualXAtEnd / SIDEBAR_WIDTH));
            const effectiveProgress = Math.max(targetProgress, visualProgress);
            const shouldOpen = (effectiveProgress >= 0.42) || (diffX > 36 && velX > 0.45);

            if (shouldOpen) {
                const readyProgress = visualProgress;
                if (readyProgress >= 0.92) {
                    // 已拉到底且平滑追隨已到位：立刻平滑過渡浮現黑底填色、微交錯內容與完整背景變暗
                    beginSidebarMaterialize();
                } else {
                    // 尚未完全追到邊緣（或中途甩滑）：維持透明玻璃由目前視覺位置平滑滑完剩餘距離，就位後再過渡顯影
                    sidebarEl.classList.remove('dragging');
                    sidebarEl.classList.add('glass-gliding', 'open', 'glass-ready');
                    overlayEl.classList.remove('dragging-open');
                    overlayEl.classList.add('glass-gliding');
                    void sidebarEl.offsetWidth;
                    sidebarEl.style.transform = '';
                    overlayEl.style.left = `${SIDEBAR_WIDTH}px`;
                    overlayEl.style.backgroundColor = `rgba(4, 4, 8, ${GLASS_MAX_DRAG_ALPHA})`;

                    const remainRatio = Math.max(0.22, 1 - readyProgress);
                    const glideMs = Math.round(90 + remainRatio * 145);
                    sGlideTimer = setTimeout(() => {
                        sGlideTimer = null;
                        if (sidebarEl.classList.contains('open') && sidebarEl.classList.contains('glass-shell')) {
                            beginSidebarMaterialize();
                        }
                    }, glideMs);
                }
            } else {
                // 拉幅不足放開：維持無內容透明玻璃原樣平滑退回左側，背景淡暗消散，完全不閃出黑底與文字
                sidebarEl.classList.remove('dragging', 'glass-ready', 'open');
                sidebarEl.classList.add('glass-retracting');
                overlayEl.classList.remove('dragging-open', 'active');
                overlayEl.classList.add('glass-retracting');
                void sidebarEl.offsetWidth;
                sidebarEl.style.transform = '';
                overlayEl.style.left = '0px';
                overlayEl.style.backgroundColor = 'rgba(4, 4, 8, 0)';

                sRetractCleanupTimer = setTimeout(() => {
                    sRetractCleanupTimer = null;
                    sidebarEl.classList.remove('glass-shell', 'glass-ready', 'glass-retracting');
                    overlayEl.classList.remove('glass-retracting');
                    clearOverlayInlineStyles();
                }, 260);
            }
            return;
        }

        // 左滑關閉（或中斷還原）
        sidebarEl.classList.remove('dragging');
        overlayEl.classList.remove('dragging');
        clearOverlayInlineStyles();
        if (mode === 'close') {
            const shouldClose = (diffX < -45) || (diffX < -24 && velX < -0.45);
            if (shouldClose) {
                sidebarEl.classList.remove('open');
                overlayEl.classList.remove('active');
            } else {
                sidebarEl.classList.add('open');
                overlayEl.classList.add('active');
            }
        }
        sidebarEl.style.transform = '';
    }
    
    document.addEventListener('touchend', e => { activeTouches = e.touches.length; if(activeTouches === 0) snapSidebar(); });
    document.addEventListener('touchcancel', e => { activeTouches = e.touches.length; snapSidebar(); }); 
    window.addEventListener('blur', () => { activeTouches = 0; snapSidebar(); }); 
    document.addEventListener('visibilitychange', () => { if(document.hidden) { activeTouches = 0; snapSidebar(); } });

    setInterval(() => {
        if (activeTouches === 0 && sidebarEl.style.transform !== '') snapSidebar();
    }, 150);

    // ⚡ 讓手機版右滑／按鈕開啟選單在過渡動畫過程中（glass-gliding / btn-opening / materializing）點擊動作立即生效：
    //    在手機瀏覽器（尤其 iOS Safari）中，點擊正在位移動畫或淡入中的選單項目時，原生 click 可能被延遲或吞掉；
    //    這裡在確認為乾淨點按（非拖曳）時於 touchend 同步觸發點擊並取消重複的延遲合成 click。
    (function initSidebarTransitionImmediateTap() {
        let sTransTap = null;

        function isSidebarInOpeningTransition() {
            return window.innerWidth <= 768 &&
                sidebarEl.classList.contains('open') &&
                !sidebarEl.classList.contains('dragging') &&
                !sidebarEl.classList.contains('glass-retracting') &&
                (sidebarEl.classList.contains('glass-gliding') ||
                 sidebarEl.classList.contains('btn-opening') ||
                 sidebarEl.classList.contains('materializing'));
        }

        function resolveSidebarClickableTarget(rawTarget, clientX, clientY) {
            if (!rawTarget || typeof rawTarget.closest !== 'function') return null;
            const direct = rawTarget.closest('.menu-item, .sub-toggle, .glass-title-text, #sidebar-overlay');
            if (direct) return direct;
            // 若項目正從 translateX(-12px) 滑入，手指落在該列最右側邊緣時以 Y 軸精準命中對應的可見選單列
            if (sidebarEl.contains(rawTarget) && clientX <= SIDEBAR_WIDTH) {
                const candidates = sidebarEl.querySelectorAll('.menu-item, .sub-toggle, .glass-title-text');
                for (let i = 0; i < candidates.length; i++) {
                    const el = candidates[i];
                    if (el.offsetParent === null) continue;
                    const subGroup = el.closest('.sub-group');
                    if (subGroup && !subGroup.classList.contains('open')) continue;
                    const rect = el.getBoundingClientRect();
                    if (rect.height > 0 && clientY >= rect.top && clientY <= rect.bottom) {
                        return el;
                    }
                }
            }
            return null;
        }

        function onTransitionTouchStart(e) {
            sTransTap = null;
            if (!isSidebarInOpeningTransition() || e.touches.length !== 1) return;
            const t = e.touches[0];
            const hit = resolveSidebarClickableTarget(e.target, t.clientX, t.clientY);
            if (!hit) return;
            sTransTap = {
                target: hit,
                startX: t.clientX,
                startY: t.clientY,
                startTs: performance.now(),
                moved: false
            };
        }

        function onTransitionTouchMove(e) {
            if (!sTransTap || !e.touches.length) return;
            const t = e.touches[0];
            if (sDragMode || Math.hypot(t.clientX - sTransTap.startX, t.clientY - sTransTap.startY) > 12) {
                sTransTap.moved = true;
            }
        }

        function onTransitionTouchEnd(e) {
            const tap = sTransTap;
            sTransTap = null;
            if (!tap || tap.moved || sDragMode) return;
            if (!sidebarEl.classList.contains('open') || sidebarEl.classList.contains('glass-retracting')) return;
            if (performance.now() - tap.startTs > 450) return;
            if (e.cancelable) e.preventDefault();
            tap.target.click();
        }

        function onTransitionTouchCancel() {
            sTransTap = null;
        }

        [sidebarEl, overlayEl].forEach((el) => {
            if (!el) return;
            el.addEventListener('touchstart', onTransitionTouchStart, { passive: true });
            el.addEventListener('touchmove', onTransitionTouchMove, { passive: true });
            el.addEventListener('touchend', onTransitionTouchEnd, { passive: false });
            el.addEventListener('touchcancel', onTransitionTouchCancel, { passive: true });
        });
    })();

    // 🔒 手機版鍵盤覆蓋防位移系統（搭配 viewport interactive-widget=overlays-content）：
    //    1) 以 --app-h 鎖定鍵盤彈出前的滿版高度，軟鍵盤開啟時不壓縮版面高度；
    //    2) 當主頁迷你代號選擇器（或上半畫面輸入欄位）聚焦使用系統鍵盤時，阻止 iOS Safari／PWA
    //       將頁面捲動或視覺視口（visualViewport.offsetTop）往上推擠，讓鍵盤直接覆蓋於頁面上方、版面維持原位不動。
    (function initMobileKeyboardOverlayLock() {
        const contentArea = document.getElementById('content-area');
        let lockedFullH = window.innerHeight || 0;
        let lockedFullW = window.innerWidth || 0;
        let overlayLockActive = false;
        let lockedSection = null;
        let lockedSectionScrollTop = 0;
        let lockScrollTopUntil = 0;
        let guardTimers = [];
        let blurRestoreTimers = [];

        function clearTimers(arr) {
            while (arr.length) clearTimeout(arr.pop());
        }

        function isTextKeyboardInput(el) {
            if (!el || el.nodeType !== 1) return false;
            if (el.readOnly || el.disabled) return false;
            if (el.isContentEditable) return true;
            const tag = el.tagName;
            if (tag === 'TEXTAREA') return true;
            if (tag === 'INPUT') {
                const tp = (el.type || 'text').toLowerCase();
                return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'file', 'color', 'date', 'time', 'datetime-local', 'month', 'week'].includes(tp);
            }
            return false;
        }

        function isMobileKeyboardInputFocused() {
            return window.innerWidth <= 768 && isTextKeyboardInput(document.activeElement);
        }

        function syncMobileAppHeight(force) {
            if (window.innerWidth > 768) {
                document.documentElement.style.removeProperty('--app-h');
                if (contentArea) contentArea.style.transform = '';
                return;
            }
            const curW = window.innerWidth || 0;
            const curH = window.innerHeight || 0;
            if (!curH) return;
            const orientationChanged = Math.abs(curW - lockedFullW) > 40;
            if (!force && !orientationChanged && isMobileKeyboardInputFocused() && curH < lockedFullH) {
                return;
            }
            lockedFullW = curW;
            lockedFullH = curH;
            document.documentElement.style.setProperty('--app-h', `${lockedFullH}px`);
        }

        function shouldLockOverlayFor(el) {
            if (window.innerWidth > 768 || !isTextKeyboardInput(el)) return false;
            if (el.id === 'ai-mini-ticker-input') return true;
            const rect = el.getBoundingClientRect();
            const baseH = lockedFullH || window.innerHeight || 800;
            return rect.bottom > 0 && rect.bottom <= baseH * 0.65;
        }

        function enforceNoUpwardShift() {
            if (!overlayLockActive || window.innerWidth > 768) return;
            if (window.scrollY !== 0 || window.scrollX !== 0) {
                window.scrollTo(0, 0);
            }
            if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
            if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
            if (lockedSection && (lockedSection.id === 'view-dashboard' || performance.now() <= lockScrollTopUntil)) {
                if (lockedSection.scrollTop !== lockedSectionScrollTop) {
                    lockedSection.scrollTop = lockedSectionScrollTop;
                }
            }
            if (contentArea) {
                const vv = window.visualViewport;
                const vvOffset = vv ? Math.max(0, vv.offsetTop) : 0;
                contentArea.style.transform = vvOffset > 0.5 ? `translate3d(0, ${vvOffset.toFixed(1)}px, 0)` : '';
            }
            if (typeof window.repositionAiTickerDropdown === 'function') {
                const dd = document.getElementById('ai-ticker-dropdown');
                if (dd && dd.classList.contains('show')) window.repositionAiTickerDropdown();
            }
        }

        function activateOverlayLock(targetEl) {
            clearTimers(blurRestoreTimers);
            clearTimers(guardTimers);
            syncMobileAppHeight(false);
            overlayLockActive = true;
            lockedSection = targetEl.closest ? targetEl.closest('.view-section') : document.querySelector('.view-section.active');
            lockedSectionScrollTop = lockedSection ? (lockedSection.id === 'view-dashboard' ? 0 : lockedSection.scrollTop) : 0;
            lockScrollTopUntil = performance.now() + 480;

            enforceNoUpwardShift();
            requestAnimationFrame(enforceNoUpwardShift);
            [50, 120, 220, 360, 500].forEach((ms) => {
                guardTimers.push(setTimeout(enforceNoUpwardShift, ms));
            });
        }

        function releaseOverlayLock() {
            clearTimers(guardTimers);
            overlayLockActive = false;
            lockedSection = null;
            if (contentArea) contentArea.style.transform = '';
            const resetRoot = () => {
                if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
                if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
                if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
                if (typeof window.repositionAiTickerDropdown === 'function') {
                    const dd = document.getElementById('ai-ticker-dropdown');
                    if (dd && dd.classList.contains('show')) window.repositionAiTickerDropdown();
                }
            };
            resetRoot();
            clearTimers(blurRestoreTimers);
            blurRestoreTimers.push(setTimeout(resetRoot, 80));
            blurRestoreTimers.push(setTimeout(() => {
                resetRoot();
                syncMobileAppHeight(false);
            }, 320));
        }

        document.addEventListener('focusin', (e) => {
            if (shouldLockOverlayFor(e.target)) {
                activateOverlayLock(e.target);
            }
        });

        document.addEventListener('focusout', () => {
            if (!overlayLockActive) return;
            setTimeout(() => {
                if (!shouldLockOverlayFor(document.activeElement)) {
                    releaseOverlayLock();
                }
            }, 20);
        });

        window.addEventListener('scroll', () => {
            if (overlayLockActive) enforceNoUpwardShift();
        }, { passive: true });

        window.addEventListener('resize', () => {
            syncMobileAppHeight(false);
            if (overlayLockActive) enforceNoUpwardShift();
        });

        if (window.visualViewport) {
            window.visualViewport.addEventListener('scroll', () => {
                if (overlayLockActive) enforceNoUpwardShift();
            });
            window.visualViewport.addEventListener('resize', () => {
                syncMobileAppHeight(false);
                if (overlayLockActive) enforceNoUpwardShift();
            });
        }

        syncMobileAppHeight(true);
        window.MobileKeyboardOverlay = {
            syncMobileAppHeight,
            isLocked: () => overlayLockActive,
            enforceNoUpwardShift
        };
    })();
