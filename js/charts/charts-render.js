// AcornTrade｜區間比較工具、買賣點標記、renderAllCharts
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 🔍📏 圖表區間比較工具：桌機在圖表上按住游標時按空白鍵、在游標處建立一個「分身」（放開消失），
    // 分身與游標本體之間形成一個區間；手機則是兩指同時按住原地不動一陣子後啟用，改用兩指位置決定區間。
    // 顯示區間漲跌金額與百分比，區間外的圖表壓暗；折線圖的區間內另外依區間自己的漲跌獨立判色，
    // K 線圖的區間內維持每根K棒原本自己的紅綠（不重新判色），僅套用「區間外壓暗」與顯示漲跌幅度。
    let chartIntervalSel = { active: false, canvasId: null, i1: null, i2: null };

    function pixelXToDataIndex(chart, canvas, clientX) {
        const rect = canvas.getBoundingClientRect();
        let idx = null;
        try {
            const xScale = chart.scales && chart.scales.x;
            if (xScale && typeof xScale.getValueForPixel === 'function') {
                const v = xScale.getValueForPixel(clientX - rect.left);
                if (typeof v === 'number' && !isNaN(v)) idx = v;
            }
        } catch (e) {}
        if (idx === null) return null;
        const totalLen = (chart.data.labels || []).length;
        if (totalLen === 0) return null;
        return Math.max(0, Math.min(totalLen - 1, Math.round(idx)));
    }

    // 🩹 拖曳過程（滑鼠移動／手指移動）會非常頻繁地觸發 updateChartIntervalSelection，若每次都立刻
    // renderAllCharts 容易造成明顯延遲；用 requestAnimationFrame 節流，每個影格最多重繪一次
    let intervalRenderRafId = null;
    function scheduleIntervalRender() {
        if (intervalRenderRafId) return;
        intervalRenderRafId = requestAnimationFrame(() => {
            intervalRenderRafId = null;
            renderAllCharts(false);
            updateChartIntervalLabel();
        });
    }

    function startChartIntervalSelection(canvasId, initialIndex) {
        if (initialIndex === null) return;
        chartIntervalSel.active = true;
        chartIntervalSel.canvasId = canvasId;
        chartIntervalSel.i1 = initialIndex;
        chartIntervalSel.i2 = initialIndex;
        chartIntervalSel._lastIntervalColor = null; // 全新一次選取，清掉上次殘留的顏色記憶
        renderAllCharts(false);
        updateChartIntervalLabel();
    }
    function updateChartIntervalSelection(canvasId, newIndex) {
        if (!chartIntervalSel.active || chartIntervalSel.canvasId !== canvasId || newIndex === null) return;
        if (chartIntervalSel.i2 === newIndex) return;
        chartIntervalSel.i2 = newIndex;
        scheduleIntervalRender();
    }
    // 📱 手機兩指版本：兩指都可能同時移動，用這個函式取代上面單邊（僅 i2）的版本，
    // 只要「任一邊」的索引真的改變了就重繪，兩指的更新路徑完全對稱，不會有一邊卡頓的問題
    function updateChartIntervalSelectionBoth(canvasId, newI1, newI2) {
        if (!chartIntervalSel.active || chartIntervalSel.canvasId !== canvasId) return;
        if (newI1 === null || newI2 === null) return;
        if (chartIntervalSel.i1 === newI1 && chartIntervalSel.i2 === newI2) return;
        chartIntervalSel.i1 = newI1;
        chartIntervalSel.i2 = newI2;
        scheduleIntervalRender();
    }
    function endChartIntervalSelection() {
        if (!chartIntervalSel.active) return;
        if (intervalRenderRafId) { cancelAnimationFrame(intervalRenderRafId); intervalRenderRafId = null; }
        chartIntervalSel.active = false;
        chartIntervalSel.canvasId = null;
        chartIntervalSel.i1 = null;
        chartIntervalSel.i2 = null;
        hideChartIntervalLabel();
        renderAllCharts(false);
    }

    // 依目前區間兩端的索引，算出漲跌金額／百分比，更新對應圖表（桌機／手機各自獨立）的浮動標籤位置與內容
    function updateChartIntervalLabel() {
        if (!chartIntervalSel.active) return;
        const isChDayChart = chartIntervalSel.canvasId === 'cardHistoryDayChart';
        const isMobileChart = chartIntervalSel.canvasId === 'mobileStockChart';
        const chart = isChDayChart ? window.cardHistoryDayChart : (isMobileChart ? mobileChart : navChart);
        const canvas = document.getElementById(chartIntervalSel.canvasId);
        const labelEl = document.getElementById(isChDayChart ? 'ch-day-interval-label' : (isMobileChart ? 'chart-interval-label-mobile' : 'chart-interval-label'));
        if (!chart || !canvas || !labelEl) return;
        const prices = isChDayChart ? ((window.chDayChartData && window.chDayChartData.prices) || []) : (stockHistData.prices || []);
        const i1 = chartIntervalSel.i1, i2 = chartIntervalSel.i2;
        if (i1 === null || i2 === null || !prices.length || i1 >= prices.length || i2 >= prices.length) { labelEl.style.display = 'none'; return; }
        const loIdx = Math.min(i1, i2), hiIdx = Math.max(i1, i2);
        const startPrice = prices[loIdx], endPrice = prices[hiIdx];
        const delta = endPrice - startPrice;
        const pct = startPrice !== 0 ? (delta / startPrice) * 100 : 0;
        labelEl.innerText = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}\n${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
        const rootStyle = getComputedStyle(document.documentElement);
        labelEl.style.color = delta >= 0 ? (rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa') : (rootStyle.getPropertyValue('--color-down').trim() || '#ff4560');
        try {
            const xPix1 = chart.scales.x.getPixelForValue(i1), xPix2 = chart.scales.x.getPixelForValue(i2);
            labelEl.style.left = `${(xPix1 + xPix2) / 2}px`;
            labelEl.style.display = 'block';
        } catch (e) { labelEl.style.display = 'none'; }
    }
    function hideChartIntervalLabel() {
        const a = document.getElementById('chart-interval-label'), b = document.getElementById('chart-interval-label-mobile'), c = document.getElementById('ch-day-interval-label');
        if (a) a.style.display = 'none';
        if (b) b.style.display = 'none';
        if (c) c.style.display = 'none';
    }

    function getStockDatasets(data, showNodes, densityVal, canvasId) {
        const chartType = document.getElementById("cfg-chart-type") ? document.getElementById("cfg-chart-type").value : 'KLINE';
        // 顏色改讀取即時的 --color-up / --color-down（僅代表漲跌方向的專用變數），
        // 讓「紅綠反轉」設定能連動走勢圖配色，但不影響其他用途的紅／綠色
        const rootStyle = getComputedStyle(document.documentElement);
        const upHex = rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa';
        const downHex = rootStyle.getPropertyValue('--color-down').trim() || '#ff4560';

        // 🔍 是否有作用中的區間比較，且正是這張圖表
        const sel = (chartIntervalSel.active && canvasId && chartIntervalSel.canvasId === canvasId && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) ? chartIntervalSel : null;
        const selMin = sel ? Math.min(sel.i1, sel.i2) : null;
        const selMax = sel ? Math.max(sel.i1, sel.i2) : null;
        const DIM_ALPHA = 0.18; // 區間外壓暗透明度

        if (chartType === 'KLINE') {
            const upSolid = hexToRgba(upHex, 0.9);
            const downSolid = hexToRgba(downHex, 0.9);

            // K 線圖：區間內維持每根K棒原本自己的紅綠（不套用區間自己的漲跌判色），區間外整體壓暗
            const colors = data.ohlc.map((d, i) => {
                const inRange = !sel || (i >= selMin && i <= selMax);
                return inRange ? (d.c >= d.o ? upSolid : downSolid) : hexToRgba(d.c >= d.o ? upHex : downHex, DIM_ALPHA);
            });
            const borderColors = data.ohlc.map((d, i) => {
                const inRange = !sel || (i >= selMin && i <= selMax);
                const hex = d.c >= d.o ? upHex : downHex;
                return inRange ? hex : hexToRgba(hex, DIM_ALPHA + 0.15);
            });
            const dataBody = data.ohlc.map(d => {
                let o = d.o, c = d.c;
                if(Math.abs(o - c) < 0.0001) c = o + 0.01; 
                return [o, c];
            });
            const dataWick = data.ohlc.map(d => [d.l, d.h]);

            return [
                { label: 'Body', type: 'bar', data: dataBody, backgroundColor: colors, borderColor: borderColors, borderWidth: 1, barPercentage: 0.8, categoryPercentage: 0.8, grouped: false, order: 2 },
                { label: 'Wick', type: 'bar', data: dataWick, backgroundColor: borderColors, barThickness: 2, grouped: false, order: 1 } 
            ];
        } else {
            // 折線圖：整條線先依「這次選定時間範圍」頭尾的漲跌決定主色（取代原本寫死的固定綠色），
            // 若有作用中的區間比較，區間內的線段改成依「區間自己」的漲跌獨立判色，區間外壓暗。
            // 🩹 游標所在位置實際顯示的那個小圓點，是 Chart.js 滑鼠互動時自動畫出來的「作用中的點」
            // （由 pointHover 系列屬性控制），不是資料集本身的 pointBackgroundColor／pointRadius 陣列
            // （那個陣列只決定「平常沒有互動時，哪些點要固定顯示」，跟游標互動時顯示的高亮點是兩回事）。
            // 之前誤改到後者、還連帶把點的大小/白色外框形狀也一起改掉了；這裡改回原本單純的
            // pointRadius 陣列（形狀完全復原），只針對 pointHoverBackgroundColor／pointHoverBorderColor
            // 這兩個「游標互動時的顏色」做調整——有作用中的區間時顯示區間自己的漲跌色，否則就跟整體同色。
            const overallUp = data.prices.length > 1 ? data.prices[data.prices.length - 1] >= data.prices[0] : true;
            const mainColor = overallUp ? upHex : downHex;
            const mainFill = hexToRgba(mainColor, 0.05);

            let segmentStyle, hoverColor = mainColor;
            let pointBorderColorVal = mainColor, pointBgColorVal = mainFill;
            if (sel) {
                // 🩹 剛開始選取的那一瞬間，區間還沒有寬度（selMin === selMax），這時候沒有「區間自己」的
                // 漲跌可以判斷，之前退而求其次直接借用「整體」的漲跌色頂著——但整體色很可能跟區間即將呈現的
                // 顏色是相反的，等使用者一開始拖曳、區間有了寬度、算出真正的區間色時，就會跟這個借用的
                // 起始顏色不一樣，Chart.js 的 hover 轉場動畫就會忠實地把這個「錯誤的起始色」淡出。
                // 改成記住「上一次真正算出來、有意義」的區間顏色，寬度是零的這一瞬間就沿用它。
                let intervalColor;
                if (selMax > selMin) {
                    const intervalUp = data.prices[selMax] >= data.prices[selMin];
                    intervalColor = intervalUp ? upHex : downHex;
                    sel._lastIntervalColor = intervalColor;
                } else {
                    intervalColor = sel._lastIntervalColor || mainColor;
                }
                const dimColor = hexToRgba(mainColor, DIM_ALPHA + 0.25);
                const dimFill = hexToRgba(mainColor, 0.02);
                segmentStyle = {
                    borderColor: (ctx) => (ctx.p0DataIndex >= selMin && ctx.p1DataIndex <= selMax) ? intervalColor : dimColor,
                    backgroundColor: (ctx) => (ctx.p0DataIndex >= selMin && ctx.p1DataIndex <= selMax) ? hexToRgba(intervalColor, 0.12) : dimFill,
                };
                hoverColor = intervalColor;
                // 🩹 真正的成因在這裡：滑鼠移動時，游標離開的那個點會從「hover 顏色」淡出回「平常（非
                // hover）狀態」的顏色——但之前只改了 pointHoverBackgroundColor／pointHoverBorderColor，
                // 平常狀態的顏色從沒設過，會繼續繼承資料集整體的顏色（紅）。所以即使區間全程都是綠色沒有
                // 翻轉過，只要滑鼠一移動，離開中的那個點依然會從「hover 綠」淡出到「平常紅」，這段淡出
                // 動畫看起來就是「綠色節點底下冒出紅色殘影」。這裡讓平常狀態的點顏色也比照 segment 的規則、
                // 依索引落在區間內外決定，跟 hover 顏色統一，離開 hover 時就不會再有顏色不一致的問題。
                pointBorderColorVal = (ctx) => (ctx.dataIndex >= selMin && ctx.dataIndex <= selMax) ? intervalColor : dimColor;
                pointBgColorVal = (ctx) => (ctx.dataIndex >= selMin && ctx.dataIndex <= selMax) ? hexToRgba(intervalColor, 0.05) : dimFill;
            }

            return [{
                label: 'Stock', type: 'line', data: data.prices,
                borderColor: mainColor, backgroundColor: mainFill,
                borderWidth: 1.5, tension: 0.2, fill: true,
                pointRadius: computePointRadiusArray(data.prices.length, showNodes, densityVal),
                // 🩹 原本的空心圓點外觀，其實是 Chart.js 在沒有另外指定 pointBackgroundColor 時，
                // 自動沿用「資料集本身」的 backgroundColor（這裡是 5% 透明度的極淡填色）／borderColor
                // （完全不透明）畫出來的效果——淡到看不見的填色＋清楚的實心外框，就是「空心」的由來。
                // 這裡改成比照同樣的邏輯自己重建：填色一樣用 5% 透明度，外框才是完全不透明的顏色，
                // 維持原本的空心外觀，只是顏色依區間狀態而定（平常態、hover 態都統一用同一套規則）。
                pointBackgroundColor: pointBgColorVal,
                pointBorderColor: pointBorderColorVal,
                pointHoverBackgroundColor: hexToRgba(hoverColor, 0.05),
                pointHoverBorderColor: hoverColor,
                pointHoverBorderWidth: 1.5,
                segment: segmentStyle,
            }];
        }
    }

    // 👁️ 個股走勢圖：歷史買賣點標記
    // chartTradeMarkerInfo[dataIndex] = { buys: [...ledger紀錄], sells: [...ledger紀錄] }，供 tooltip 顯示明細用
    let chartTradeMarkerInfo = {};

    // 👁️✨ 小眼睛開關的顯示/隱藏：不要直接切換 display 造成憑空出現/消失，改成觸發 eyeJellySlideIn/Out
    // 這兩組 CSS 動畫（滑入＋碰撞回彈／被撞縮再滑出），詳見 CSS 裡對應的 @keyframes 說明
    function animateEyeToggleVisibility(btn, show) {
        if (!btn) return;
        // 🩹 若快速連續切換（退場動畫還沒播完就又要求顯示），先取消上一次的「延遲隱藏」計時器，
        // 否則等它稍後觸發時會把「這次剛顯示出來」的按鈕又蓋回 display:none
        if (btn._eyeHideTimer) { clearTimeout(btn._eyeHideTimer); btn._eyeHideTimer = null; }
        const currentlyVisible = btn.style.display !== 'none';
        if (show) {
            if (currentlyVisible && !btn.classList.contains('eye-anim-out')) return; // 已經穩定顯示中，不重複播放
            btn.style.display = 'flex';
            btn.classList.remove('eye-anim-out');
            void btn.offsetWidth; // 強制 reflow，確保剛移除的 class 不會讓瀏覽器誤判動畫沒有變化而跳過重播
            btn.classList.add('eye-anim-in');
        } else {
            if (!currentlyVisible) return; // 已經是隱藏狀態，不重複播放退場動畫
            btn.classList.remove('eye-anim-in');
            void btn.offsetWidth;
            btn.classList.add('eye-anim-out');
            btn._eyeHideTimer = setTimeout(() => {
                btn.style.display = 'none';
                btn.classList.remove('eye-anim-out');
                btn._eyeHideTimer = null;
            }, 320);
        }
    }

    function updateTradeMarkerToggleUI() {
        const btn = document.getElementById('chart-trade-marker-toggle');
        const icon = document.getElementById('chart-trade-marker-icon');
        const btnM = document.getElementById('chart-trade-marker-toggle-mobile');
        const iconM = document.getElementById('chart-trade-marker-icon-mobile');
        const iconClass = showTradeMarkersOnChart ? 'fa-solid fa-eye' : 'fa-regular fa-eye';
        if (btn) btn.classList.toggle('active', showTradeMarkersOnChart);
        if (icon) icon.className = iconClass;
        if (btnM) btnM.classList.toggle('active', showTradeMarkersOnChart);
        if (iconM) iconM.className = iconClass;
    }

    function toggleTradeMarkersOnChart() {
        showTradeMarkersOnChart = !showTradeMarkersOnChart;
        localStorage.setItem(TRADE_MARKERS_KEY, showTradeMarkersOnChart); // 記住選擇，重新整理後維持
        updateTradeMarkerToggleUI();
        renderAllCharts(false);
    }

    // 👁️ 小眼睛按鈕：短按切換「標記歷史買賣點」，長按（500ms）快速切換「K線圖／折線圖」
    function handleTradeMarkerEyeClick(e) {
        const btn = e && e.currentTarget ? e.currentTarget : null;
        if (btn && btn._eyeLongPressTriggered) {
            btn._eyeLongPressTriggered = false;
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            return;
        }
        toggleTradeMarkersOnChart();
    }
    window.handleTradeMarkerEyeClick = handleTradeMarkerEyeClick;

    function setupTradeMarkerEyeLongPress() {
        const LONG_PRESS_MS = 500;
        ['chart-trade-marker-toggle', 'chart-trade-marker-toggle-mobile'].forEach((btnId) => {
            const btn = document.getElementById(btnId);
            if (!btn || btn._eyeLongPressBound) return;
            btn._eyeLongPressBound = true;
            btn._eyeLongPressTriggered = false;

            let pressTimer = null;
            let startX = 0;
            let startY = 0;
            let lastTouchTs = 0;
            const isMobileBtn = btnId === 'chart-trade-marker-toggle-mobile';

            function clearTimer() {
                if (pressTimer !== null) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            }

            function fireLongPress() {
                pressTimer = null;
                btn._eyeLongPressTriggered = true;
                if (navigator.vibrate) navigator.vibrate(14);
                const iconEl = btn.querySelector('i');
                if (iconEl && typeof iconEl.animate === 'function') {
                    iconEl.animate(
                        [{ transform: 'scale(1)' }, { transform: 'scale(1.38)' }, { transform: 'scale(1)' }],
                        { duration: 240, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
                    );
                }
                if (typeof quickToggleChartType === 'function') {
                    quickToggleChartType(isMobileBtn);
                }
            }

            btn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
            });

            btn.addEventListener('touchstart', (e) => {
                lastTouchTs = Date.now();
                const t = e.touches && e.touches[0];
                startX = t ? t.clientX : 0;
                startY = t ? t.clientY : 0;
                btn._eyeLongPressTriggered = false;
                clearTimer();
                pressTimer = setTimeout(fireLongPress, LONG_PRESS_MS);
            }, { passive: true });

            btn.addEventListener('touchmove', (e) => {
                if (!pressTimer) return;
                const t = e.touches && e.touches[0];
                if (t && Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
                    clearTimer();
                }
            }, { passive: true });

            btn.addEventListener('touchend', (e) => {
                lastTouchTs = Date.now();
                clearTimer();
                if (btn._eyeLongPressTriggered) {
                    if (e.cancelable) e.preventDefault();
                    setTimeout(() => { btn._eyeLongPressTriggered = false; }, 350);
                }
            }, { passive: false });

            btn.addEventListener('touchcancel', () => {
                clearTimer();
                btn._eyeLongPressTriggered = false;
            }, { passive: true });

            btn.addEventListener('mousedown', (e) => {
                if (e.button !== 0 || Date.now() - lastTouchTs < 600) return;
                startX = e.clientX;
                startY = e.clientY;
                btn._eyeLongPressTriggered = false;
                clearTimer();
                pressTimer = setTimeout(fireLongPress, LONG_PRESS_MS);
            });

            btn.addEventListener('mousemove', (e) => {
                if (!pressTimer) return;
                if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
                    clearTimer();
                }
            });

            btn.addEventListener('mouseup', () => {
                clearTimer();
                if (btn._eyeLongPressTriggered) {
                    setTimeout(() => { btn._eyeLongPressTriggered = false; }, 350);
                }
            });

            btn.addEventListener('mouseleave', () => {
                clearTimer();
                if (btn._eyeLongPressTriggered) {
                    setTimeout(() => { btn._eyeLongPressTriggered = false; }, 350);
                }
            });
        });
    }

    updateTradeMarkerToggleUI(); // 頁面載入時依已記住的設定同步兩個開關按鈕的初始外觀
    setupTradeMarkerEyeLongPress();

    // 依目前圖表資料點的時間戳記，比對該股票的歷史買賣紀錄（state.ledger），
    // 找出每筆交易最接近的資料點索引並標記；超出目前圖表涵蓋時間範圍的交易則略過不標記。
    function buildTradeMarkerDatasets(data) {
        chartTradeMarkerInfo = {};
        if (!showTradeMarkersOnChart || !data.timestamps || data.timestamps.length === 0) return [];

        const records = state.ledger.filter(r => r.ticker === currentTicker && r.timestamp);
        if (records.length === 0) return [];

        const ts = data.timestamps;
        const avgGap = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : 86400000;
        const tolerance = Math.max(avgGap * 1.5, 3600000); // 至少 1 小時容許誤差

        const buyData = new Array(ts.length).fill(null);
        const sellData = new Array(ts.length).fill(null);
        let hasBuy = false, hasSell = false;

        records.forEach(r => {
            let bestIdx = -1, bestDiff = Infinity;
            for (let i = 0; i < ts.length; i++) {
                const diff = Math.abs(ts[i] - r.timestamp);
                if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
            }
            if (bestIdx === -1 || bestDiff > tolerance) return; // 超出目前圖表涵蓋範圍，略過

            const info = chartTradeMarkerInfo[bestIdx] || (chartTradeMarkerInfo[bestIdx] = { buys: [], sells: [] });
            if (r.action === 'BUY') { info.buys.push(r); buyData[bestIdx] = data.prices[bestIdx]; hasBuy = true; }
            else { info.sells.push(r); sellData[bestIdx] = data.prices[bestIdx]; hasSell = true; }
        });

        const rootStyle = getComputedStyle(document.documentElement);
        const buyColor = rootStyle.getPropertyValue('--color-buy').trim() || '#00ffaa';
        const sellColor = rootStyle.getPropertyValue('--color-sell').trim() || '#ff4560';

        // 🩹 修復 K 線模式下三角形買賣點標記被 K 線棒蓋住的問題：
        // 根據 Chart.js 官方文件（mixed.html）："the higher the number, the sooner that dataset is drawn on
        // the canvas and thus other datasets with a lower order number will get drawn over it." ——
        // 也就是說 order 數字越大，反而越早畫、越容易被後畫的（order 數字越小的）蓋過去，跟直覺相反！
        // getStockDatasets() 的 K 線 Body/Wick 分別是 order:2 / order:1。
        // 標記要蓋在兩者之上，就必須給比 Wick 的 1 更小的數字，才會最晚畫、疊在最上層。
        const markerDatasets = [];
        if (hasBuy) {
            markerDatasets.push({
                label: 'BuyMarker', type: 'line', data: buyData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 0, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: buyColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        if (hasSell) {
            markerDatasets.push({
                label: 'SellMarker', type: 'line', data: sellData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 180, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: sellColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        return markerDatasets;
    }

    // 📊 基準指數對標：將任一組價格序列換算成「相對起點的報酬率(%)」，並依時間戳與基準指數資料做最近鄰比對，
    // 供組合總淨值走勢／個股走勢（含手機版下單櫃檯走勢圖）共用同一套疊圖比較邏輯
    function computeBenchmarkOverlay(prices, timestamps) {
        if (!prices || prices.length < 2 || !benchmarkHistData.prices || benchmarkHistData.prices.length < 2) return null;
        const navBase = prices[0];
        const navPctData = prices.map(v => navBase ? ((v / navBase - 1) * 100) : 0);
        const bTimestamps = benchmarkHistData.timestamps, bPrices = benchmarkHistData.prices;
        const matchedBPrices = (timestamps || []).map(ts => {
            let best = 0, bestDiff = Infinity;
            for (let i = 0; i < bTimestamps.length; i++) {
                const diff = Math.abs(bTimestamps[i] - ts);
                if (diff < bestDiff) { bestDiff = diff; best = i; }
            }
            return bPrices[best];
        });
        const bBase = matchedBPrices[0];
        const benchPctData = matchedBPrices.map(v => bBase ? ((v / bBase - 1) * 100) : 0);
        return { navBase, navPctData, benchPctData };
    }

    // 🩹 修復：對標模式開啟後 👁️ 買賣點標記開關失效的問題——原本對標模式下圖表只畫 NAV_PCT/BENCH_PCT 兩條線，
    // 完全略過了買賣點標記資料集。這裡把標記價格也換算成同一套報酬率(%)座標，疊加在對標圖上，讓開關恢復作用。
    function pctifyMarkerDatasets(markerDatasets, base) {
        return markerDatasets.map(ds => Object.assign({}, ds, { data: ds.data.map(v => v === null ? null : (base ? ((v / base - 1) * 100) : 0)) }));
    }

    function renderAllCharts(animate = true) {
        const showNodes = document.getElementById("cfg-node-show").checked, rawVal = document.getElementById("cfg-node-val").value, densityVal = (rawVal === 'All') ? 'All' : parseInt(rawVal) || 20;
        const chartType = document.getElementById("cfg-chart-type") ? document.getElementById("cfg-chart-type").value : 'KLINE';
        
        const showNav = desktopChartMode === 'NAV';
        const isMobile = window.innerWidth <= 768;

        // 動態根據狀態調整 Padding、位移與坐標軸外觀 (還原 NAV 參考版樣貌與手機版需求)
        navChart.options.layout.padding = showNav ? 0 : { top: 15, bottom: 15, left: 10, right: 10 };
        navChart.options.scales.x.offset = !showNav;
        const timeAxisShowEl = document.getElementById("cfg-timeaxis-show");
        const timeAxisShow = timeAxisShowEl ? timeAxisShowEl.checked : true;
        navChart.options.scales.x.display = !isMobile && timeAxisShow;
        if (!navChart.options.scales.x.ticks) navChart.options.scales.x.ticks = {};
        const timeAxisValEl = document.getElementById("cfg-timeaxis-val");
        const timeAxisRaw = timeAxisValEl ? timeAxisValEl.value : '8';
        if (timeAxisRaw === 'All') {
            delete navChart.options.scales.x.ticks.maxTicksLimit;
        } else {
            navChart.options.scales.x.ticks.maxTicksLimit = parseInt(timeAxisRaw) || 8;
        }
        
        if (!navChart.options.scales.y.ticks) navChart.options.scales.y.ticks = {};
        navChart.options.scales.y.ticks.font = { size: isMobile ? 9 : 12 };
        navChart.options.scales.y.ticks.callback = isMobile ? function(value) {
            if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
            return Math.round(value);
        } : function(value) { return value.toLocaleString(); };
        // 📏 圖表數值軸開關（僅隱藏文字標籤，灰色水平格線 grid 依然顯示）與顯示數量上限
        const valueAxisShowEl = document.getElementById("cfg-valueaxis-show");
        navChart.options.scales.y.ticks.display = valueAxisShowEl ? valueAxisShowEl.checked : true;
        const valueAxisValEl = document.getElementById("cfg-valueaxis-val");
        const valueAxisRaw = valueAxisValEl ? valueAxisValEl.value : '7';
        if (valueAxisRaw === 'All') {
            delete navChart.options.scales.y.ticks.maxTicksLimit;
        } else {
            navChart.options.scales.y.ticks.maxTicksLimit = parseInt(valueAxisRaw) || 7;
        }

        // 👁️ 歷史買賣點標記開關：僅個股走勢模式下顯示（組合總淨值走勢無個股買賣點可標），位置在對標按鈕下方
        // 🩹 切換模式（NAV↔個股）時不要直接 display 切換憑空出現/消失，改成果凍滑入碰撞動畫
        const tradeMarkerBtn = document.getElementById('chart-trade-marker-toggle');
        animateEyeToggleVisibility(tradeMarkerBtn, !showNav);

        // 📊 基準指數對標開關：組合總淨值 / 個股走勢模式皆可使用，按鈕固定在小眼睛上方
        const benchmarkBtn = document.getElementById('benchmark-toggle-btn');
        if (benchmarkBtn) benchmarkBtn.style.display = 'flex';
        const benchmarkBar = document.getElementById('benchmark-summary-bar');
        if (benchmarkBar) benchmarkBar.style.display = 'none'; // 預設隱藏，僅在已選對標基準且資料就緒時顯示
        const benchmarkMeta = BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark);
        // 📊 個股走勢對標是否可用（組合總淨值圖表、桌面個股圖表、手機下單櫃檯圖表共用同一個判斷條件）
        const stockBenchmarkActive = !!selectedBenchmark && benchmarkHistData.prices.length > 1 && stockHistData.prices && stockHistData.prices.length > 1;
        let stockOverlay = null; // 個股走勢對標疊圖資料（在 STOCK 分支計算，於下方手機版走勢圖共用）

        if (showNav) {
            document.getElementById("main-chart-title").innerHTML = '';
            let cutoff = 0; const now = Date.now();
            if (currentRange === '1D') cutoff = now - 86400000; 
            else if (currentRange === '1W') cutoff = now - 86400000 * 7; 
            else if (currentRange === '1M') cutoff = now - 86400000 * 30; 
            else if (currentRange === '3M') cutoff = now - 86400000 * 90; 
            else if (currentRange === '1Y') cutoff = now - 86400000 * 365;

            let fLabels = [], fData = [], fTimestamps = [];
            if (state.navHistory && state.navHistory.timestamps) {
                for (let i = 0; i < state.navHistory.timestamps.length; i++) {
                    if (state.navHistory.timestamps[i] >= cutoff) { 
                        let d = new Date(state.navHistory.timestamps[i]);
                        // NAV圖表也同步1D只顯示時間，其餘yy/mm/dd的格式
                        let label = currentRange === '1D' 
                            ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
                            : `${String(d.getFullYear()).slice(-2)}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`;
                        fLabels.push(label); 
                        fData.push(state.navHistory.data[i]); 
                        fTimestamps.push(state.navHistory.timestamps[i]); // 📊 保留對應時間戳，供比對基準指數資料使用
                    }
                }
            }
            if (fData.length === 0 && state.navHistory && state.navHistory.data && state.navHistory.data.length > 0) {
                let lastVal = state.navHistory.data[state.navHistory.data.length - 1]; 
                let lastTs = (state.navHistory.timestamps && state.navHistory.timestamps.length > 0) ? state.navHistory.timestamps[state.navHistory.timestamps.length - 1] : now;
                fLabels = [currentRange === '1D' ? '00:00' : 'Start', 'Now']; 
                fData = [lastVal, lastVal];
                fTimestamps = [lastTs, now];
            } else if (fData.length === 1) { 
                fLabels.push('Now'); fData.push(fData[0]); fTimestamps.push(now);
            }

            navChart.data.labels = fLabels; 

            // 📊 基準指數對標：若使用者已選擇對標標的且已有資料，將投組與指數皆換算為「相對起點的報酬率(%)」疊圖比較，
            // 讓使用者一眼看出投資組合是否擊敗大盤；未選擇對標標的時維持原本以美金淨值顯示的行為。
            const navOverlay = (!!selectedBenchmark && fData.length > 1) ? computeBenchmarkOverlay(fData, fTimestamps) : null;
            const benchmarkActive = !!navOverlay;

            if (benchmarkActive) {
                const navPctData = navOverlay.navPctData, benchPctData = navOverlay.benchPctData;

                navChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
                applyChartDatasets(navChart, [
                    { label: 'NAV_PCT', type: 'line', data: navPctData, borderColor: '#00d4ff', backgroundColor: 'rgba(0, 212, 255, 0.05)', borderWidth: 2, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(navPctData.length, showNodes, densityVal) },
                    { label: 'BENCH_PCT', type: 'line', data: benchPctData, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
                ]);

                if (benchmarkBar) {
                    const navFinal = navPctData[navPctData.length - 1], benchFinal = benchPctData[benchPctData.length - 1];
                    const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                    benchmarkBar.style.display = 'flex';
                    benchmarkBar.innerHTML = `<span style="color:#888;">投組 <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                        <span style="color:#888;">${benchmarkMeta ? benchmarkMeta.name : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                        <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
                }
            } else {
                applyChartDatasets(navChart, [{ label: 'NAV', type: 'line', data: fData, borderColor: '#00d4ff', backgroundColor: 'rgba(0, 212, 255, 0.05)', borderWidth: 2, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(fData.length, showNodes, densityVal) }]);
            }
        } else {
            let titlePrefix = '個股走勢';
            if (chartType === 'KLINE') {
                const intv = document.getElementById("cfg-kline-interval").value;
                const intvName = document.querySelector(`#cfg-kline-interval option[value="${intv}"]`).innerText;
                titlePrefix = `${intvName} 走勢`;
            }

            // 📊 個股走勢模式下的基準指數對標：與組合總淨值模式共用同一套邏輯，
            // 選擇對標標的後會「暫時強制」改用一般折線圖疊圖比較（K線/OHLC無法直接疊加百分比報酬率線），
            // 取消對標後會自動還原成使用者原本設定的圖表類型（K線或折線）。
            stockOverlay = stockBenchmarkActive ? computeBenchmarkOverlay(stockHistData.prices, stockHistData.timestamps) : null;

            if (stockOverlay) {
                document.getElementById("main-chart-title").innerHTML = `<span class="hide-on-mobile">${currentTicker}</span> <span class="hide-on-mobile">對標比較中</span>`;
                navChart.data.labels = stockHistData.labels;

                const navPctData = stockOverlay.navPctData, benchPctData = stockOverlay.benchPctData;
                // 🩹 修復：對標模式下把買賣點標記換算成同一套報酬率(%)座標疊上去，讓 👁️ 開關恢復作用
                const tradeMarkerDatasets = pctifyMarkerDatasets(buildTradeMarkerDatasets(stockHistData), stockOverlay.navBase);

                navChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
                applyChartDatasets(navChart, [
                    { label: 'NAV_PCT', type: 'line', data: navPctData, borderColor: '#00ffaa', backgroundColor: 'rgba(0, 255, 170, 0.05)', borderWidth: 1.5, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(navPctData.length, showNodes, densityVal) },
                    { label: 'BENCH_PCT', type: 'line', data: benchPctData, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
                ].concat(tradeMarkerDatasets));

                if (benchmarkBar) {
                    const navFinal = navPctData[navPctData.length - 1], benchFinal = benchPctData[benchPctData.length - 1];
                    const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                    benchmarkBar.style.display = 'flex';
                    benchmarkBar.innerHTML = `<span style="color:#888;">${currentTicker} <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                        <span style="color:#888;">${benchmarkMeta ? benchmarkMeta.name : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                        <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
                }
            } else {
                document.getElementById("main-chart-title").innerHTML = `<span class="hide-on-mobile">${currentTicker}</span> <span class="hide-on-mobile">${titlePrefix}</span>`;
                navChart.data.labels = stockHistData.labels;
                const tradeMarkerDatasets = buildTradeMarkerDatasets(stockHistData);
                applyChartDatasets(navChart, getStockDatasets(stockHistData, showNodes, densityVal, 'navChart').concat(tradeMarkerDatasets));
            }
        }
        
        navChart.update(); 

        document.getElementById("m-main-chart-title").innerHTML = `<i class="fa-solid fa-chart-line" style="color:${getMarketStateColor()}" title="${getMarketStateLabel()}"></i>`;
        mobileChart.data.labels = stockHistData.labels; 
        const mDensity = (densityVal === 'All') ? 'All' : Math.floor(densityVal / 2);

        // 📊 手機版下單櫃檯走勢圖：與桌面版共用同一套對標判斷與資料（stockOverlay 可能因 showNav 為 true 而尚未計算，這裡獨立算一次）
        const mOverlay = (showNav || !stockOverlay) ? (stockBenchmarkActive ? computeBenchmarkOverlay(stockHistData.prices, stockHistData.timestamps) : null) : stockOverlay;
        // 🩹 修復手機版下單櫃檯圖表小眼睛按鈕點了沒作用（三角形買賣點標記完全不出現）的問題：
        // m-main-chart-title 上面那行看得出來，手機版走勢圖「永遠」顯示的是個股走勢（${currentTicker}），不會有 NAV 模式。
        // 但這裡原本卻用 showNav（桌面版主圖表另一顆「NAV／個股」切換鈕的狀態，跟手機版走勢圖完全無關）來決定
        // 要不要計算標記資料，而 desktopChartMode 預設值就是 'NAV'，也就是說只要使用者從沒點過桌面版那顆切換鈕，
        // showNav 就會一直是 true，導致手機版的買賣點標記永遠被強制清空——不管小眼睛按鈕本身按下去切成什麼狀態都一樣。
        // 已移除這個誤用的 showNav 判斷，手機版標記現在只單純依照 showTradeMarkersOnChart（小眼睛開關本身的狀態，
        // 已經內建在 buildTradeMarkerDatasets 開頭做判斷）決定要不要顯示。
        if (mOverlay) {
            const mNavPctData = mOverlay.navPctData, mBenchPctData = mOverlay.benchPctData;
            const mTradeMarkerDatasets = pctifyMarkerDatasets(buildTradeMarkerDatasets(stockHistData), mOverlay.navBase);
            mobileChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
            applyChartDatasets(mobileChart, [
                { label: 'NAV_PCT', type: 'line', data: mNavPctData, borderColor: '#00ffaa', backgroundColor: 'rgba(0, 255, 170, 0.05)', borderWidth: 1.5, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(mNavPctData.length, showNodes, mDensity) },
                { label: 'BENCH_PCT', type: 'line', data: mBenchPctData, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 1.5, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
            ].concat(mTradeMarkerDatasets));
        } else {
            mobileChart.options.scales.y.ticks.callback = function(value) {
                if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
                return Math.round(value);
            };
            const mTradeMarkerDatasets = buildTradeMarkerDatasets(stockHistData);
            applyChartDatasets(mobileChart, getStockDatasets(stockHistData, showNodes, mDensity, 'mobileStockChart').concat(mTradeMarkerDatasets));
        }
        

        mobileChart.update();

        if (typeof window.renderCardHistoryDayChart === 'function') {
            const chDayView = document.getElementById('view-card-history-day');
            if (chDayView && chDayView.classList.contains('active')) {
                window.renderCardHistoryDayChart(animate);
            }
        }
    }
