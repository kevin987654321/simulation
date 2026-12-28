// AcornTrade｜區間比較工具、買賣點標記、renderAllCharts
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 🔍📏 圖表區間比較工具：桌機在圖表上按住游標時按空白鍵、在游標處建立一個「分身」（放開消失），
    // 分身與游標本體之間形成一個區間；手機則是兩指同時按住原地不動一陣子後啟用，改用兩指位置決定區間。
    // 顯示區間漲跌金額與百分比，區間外的圖表壓暗；折線圖的區間內另外依區間自己的漲跌獨立判色，
    // K 線圖的區間內維持每根K棒原本自己的紅綠（不重新判色），僅套用「區間外壓暗」與顯示漲跌幅度。
    let chartIntervalSel = { active: false, canvasId: null, i1: null, i2: null };

    function findLastValidPriceIndex(prices) {
        if (!Array.isArray(prices)) return -1;
        for (let i = prices.length - 1; i >= 0; i--) {
            if (prices[i] !== null && prices[i] !== undefined && !isNaN(prices[i])) return i;
        }
        return -1;
    }

    function findFirstValidPriceIndex(prices) {
        if (!Array.isArray(prices)) return -1;
        for (let i = 0; i < prices.length; i++) {
            if (prices[i] !== null && prices[i] !== undefined && !isNaN(prices[i])) return i;
        }
        return -1;
    }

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
        let maxIdx = totalLen - 1;
        // 盤中預留空白區間：區間選取工具限制在最後一筆有效價格之內，不落入尚未發生的 null 槽位
        const ds0 = chart.data.datasets && chart.data.datasets[0];
        if (ds0 && Array.isArray(ds0.data) && ds0.data.length === totalLen) {
            for (let k = totalLen - 1; k >= 0; k--) {
                const entry = ds0.data[k];
                const ok = Array.isArray(entry)
                    ? (entry[0] !== null && entry[1] !== null && !isNaN(entry[0]) && !isNaN(entry[1]))
                    : (entry !== null && entry !== undefined && !isNaN(entry));
                if (ok) { maxIdx = k; break; }
            }
        }
        return Math.max(0, Math.min(maxIdx, Math.round(idx)));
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

    // 依目前區間兩端的索引，算出漲跌金額／百分比，更新對應圖表的浮動標籤位置與內容
    // （navChart 與 mobileStockChart 已改由 minimalistChartChromePlugin 繪製新版極簡浮動方框，此處保留供歷史單日圖表使用）
    function updateChartIntervalLabel() {
        if (!chartIntervalSel.active) return;
        const isChDayChart = chartIntervalSel.canvasId === 'cardHistoryDayChart';
        if (!isChDayChart) {
            hideChartIntervalLabel();
            return;
        }
        const chart = window.cardHistoryDayChart;
        const canvas = document.getElementById(chartIntervalSel.canvasId);
        const labelEl = document.getElementById('ch-day-interval-label');
        if (!chart || !canvas || !labelEl) return;
        const prices = (window.chDayChartData && window.chDayChartData.prices) || [];
        const i1 = chartIntervalSel.i1, i2 = chartIntervalSel.i2;
        if (i1 === null || i2 === null || !prices.length || i1 >= prices.length || i2 >= prices.length) { labelEl.style.display = 'none'; return; }
        const loIdx = Math.min(i1, i2), hiIdx = Math.max(i1, i2);
        let startPrice = prices[loIdx], endPrice = prices[hiIdx];
        if (startPrice == null) {
            for (let k = loIdx; k <= hiIdx; k++) { if (prices[k] != null) { startPrice = prices[k]; break; } }
        }
        if (endPrice == null) {
            for (let k = hiIdx; k >= loIdx; k--) { if (prices[k] != null) { endPrice = prices[k]; break; } }
        }
        if (startPrice == null || endPrice == null) { labelEl.style.display = 'none'; return; }
        const delta = endPrice - startPrice;
        const pct = startPrice !== 0 ? (delta / startPrice) * 100 : 0;
        labelEl.innerText = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}\n${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
        const rootStyle = getComputedStyle(document.documentElement);
        labelEl.style.color = delta >= 0 ? (rootStyle.getPropertyValue('--color-up').trim() || '#34D399') : (rootStyle.getPropertyValue('--color-down').trim() || '#F87171');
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

    // 📈 計算柔順移動均線（虛線參考均線，對應「新版畫面設計.html」之 refLinePath，保留盤中 null 槽位）
    function computeMovingAverageSeries(values) {
        if (!Array.isArray(values) || values.length < 3) return null;
        let validCount = 0;
        for (let i = 0; i < values.length; i++) {
            if (values[i] !== null && values[i] !== undefined && isFinite(values[i])) validCount++;
        }
        if (validCount < 3) return null;
        const win = Math.max(3, Math.min(9, Math.round(validCount * 0.16)));
        const half = Math.floor(win / 2);
        return values.map((v, idx) => {
            if (v === null || v === undefined || !isFinite(v)) return null;
            let sum = 0, cnt = 0;
            const lo = Math.max(0, idx - half);
            const hi = Math.min(values.length - 1, idx + half);
            for (let k = lo; k <= hi; k++) {
                const vk = values[k];
                if (vk !== null && vk !== undefined && isFinite(vk)) { sum += vk; cnt++; }
            }
            return cnt > 0 ? sum / cnt : v;
        });
    }

    function getStockDatasets(data, showNodes, densityVal, canvasId) {
        const chartType = document.getElementById("cfg-chart-type") ? document.getElementById("cfg-chart-type").value : 'KLINE';
        // 顏色改讀取即時的 --color-up / --color-down（僅代表漲跌方向的專用變數），
        // 讓「紅綠反轉」設定能連動走勢圖配色，但不影響其他用途的紅／綠色
        const rootStyle = getComputedStyle(document.documentElement);
        const upHex = rootStyle.getPropertyValue('--color-up').trim() || '#34D399';
        const downHex = rootStyle.getPropertyValue('--color-down').trim() || '#F87171';

        // 🔍 是否有作用中的區間比較，且正是這張圖表
        const sel = (chartIntervalSel.active && canvasId && chartIntervalSel.canvasId === canvasId && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) ? chartIntervalSel : null;
        const selMin = sel ? Math.min(sel.i1, sel.i2) : null;
        const selMax = sel ? Math.max(sel.i1, sel.i2) : null;
        const MUTED_OUT_RANGE = 'rgba(255, 255, 255, 0.25)';

        if (chartType === 'KLINE') {
            const upSolid = hexToRgba(upHex, 0.92);
            const downSolid = hexToRgba(downHex, 0.92);

            // K 線圖：區間內維持每根K棒原本自己的紅綠（不套用區間自己的漲跌判色），區間外壓暗為 mutedPlot；預留但未開盤的 null 槽位不繪製
            const colors = data.ohlc.map((d, i) => {
                if (!d) return 'transparent';
                const inRange = !sel || (i >= selMin && i <= selMax);
                return inRange ? (d.c >= d.o ? upSolid : downSolid) : 'rgba(255, 255, 255, 0.16)';
            });
            const borderColors = data.ohlc.map((d, i) => {
                if (!d) return 'transparent';
                const inRange = !sel || (i >= selMin && i <= selMax);
                const hex = d.c >= d.o ? upHex : downHex;
                return inRange ? hex : MUTED_OUT_RANGE;
            });
            const dataBody = data.ohlc.map(d => {
                if (!d) return [null, null];
                let o = d.o, c = d.c;
                if(Math.abs(o - c) < 0.0001) c = o + 0.01; 
                return [o, c];
            });
            const dataWick = data.ohlc.map(d => d ? [d.l, d.h] : [null, null]);

            return [
                { label: 'Body', type: 'bar', data: dataBody, backgroundColor: colors, borderColor: borderColors, borderWidth: 0.7, borderRadius: 2, borderSkipped: false, barPercentage: 0.74, categoryPercentage: 0.82, grouped: false, order: 2 },
                { label: 'Wick', type: 'bar', data: dataWick, backgroundColor: borderColors, barThickness: data.ohlc.length > 180 ? 1 : 1.5, grouped: false, order: 1 } 
            ];
        } else {
            // 折線圖：整條線先依「這次選定時間範圍」頭尾有效價格的漲跌決定主色（盤中尾部 null 預留槽位不影響判色），
            // 若有作用中的區間比較，區間內的線段改成依「區間自己」的漲跌獨立判色，區間外壓暗為 mutedPlot。
            const firstIdx = findFirstValidPriceIndex(data.prices);
            const lastIdx = findLastValidPriceIndex(data.prices);
            const overallUp = (firstIdx >= 0 && lastIdx > firstIdx) ? (data.prices[lastIdx] >= data.prices[firstIdx]) : true;
            const mainColor = overallUp ? upHex : downHex;
            const mainFill = makeVerticalAreaGradient(mainColor, 0.22);

            let segmentStyle, hoverColor = mainColor;
            let pointBorderColorVal = mainColor, pointBgColorVal = hexToRgba(mainColor, 0.14);
            if (sel) {
                let intervalColor;
                if (selMax > selMin) {
                    let pStart = data.prices[selMin], pEnd = data.prices[selMax];
                    if (pStart == null) { for (let k = selMin; k <= selMax; k++) { if (data.prices[k] != null) { pStart = data.prices[k]; break; } } }
                    if (pEnd == null) { for (let k = selMax; k >= selMin; k--) { if (data.prices[k] != null) { pEnd = data.prices[k]; break; } } }
                    const intervalUp = (pStart != null && pEnd != null) ? (pEnd >= pStart) : overallUp;
                    intervalColor = intervalUp ? upHex : downHex;
                    sel._lastIntervalColor = intervalColor;
                } else {
                    intervalColor = sel._lastIntervalColor || mainColor;
                }
                const dimColor = MUTED_OUT_RANGE;
                const dimFill = 'rgba(255, 255, 255, 0.02)';
                segmentStyle = {
                    borderColor: (ctx) => (ctx.p0DataIndex >= selMin && ctx.p1DataIndex <= selMax) ? intervalColor : dimColor,
                    backgroundColor: (ctx) => (ctx.p0DataIndex >= selMin && ctx.p1DataIndex <= selMax) ? hexToRgba(intervalColor, 0.14) : dimFill,
                };
                hoverColor = intervalColor;
                pointBorderColorVal = (ctx) => (ctx.dataIndex >= selMin && ctx.dataIndex <= selMax) ? intervalColor : dimColor;
                pointBgColorVal = (ctx) => (ctx.dataIndex >= selMin && ctx.dataIndex <= selMax) ? hexToRgba(intervalColor, 0.1) : dimFill;
            }

            const datasets = [{
                label: 'Stock', type: 'line', data: data.prices,
                spanGaps: true,
                borderColor: mainColor, backgroundColor: mainFill,
                borderWidth: 2, tension: 0.32, fill: true,
                pointRadius: computePointRadiusArray(data.prices, showNodes, densityVal),
                pointBackgroundColor: pointBgColorVal,
                pointBorderColor: pointBorderColorVal,
                pointHoverBackgroundColor: hexToRgba(hoverColor, 0.12),
                pointHoverBorderColor: hoverColor,
                pointHoverBorderWidth: 1.5,
                segment: segmentStyle,
                order: 2
            }];
            const maSeries = computeMovingAverageSeries(data.prices);
            if (maSeries) {
                datasets.push({
                    label: 'MA', type: 'line', data: maSeries,
                    spanGaps: true,
                    borderColor: sel ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.22)',
                    borderWidth: 1.15, borderDash: [3, 4], tension: 0.34, fill: false,
                    pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0,
                    order: 4
                });
            }
            return datasets;
        }
    }

    // 🎨 新版極簡圖表垂直漸層填充（上 22% → 下 0% 透明）
    function makeVerticalAreaGradient(hex, topAlpha = 0.22) {
        return function (context) {
            const chart = context && context.chart;
            if (!chart || !chart.chartArea) return hexToRgba(hex, topAlpha * 0.4);
            const { top, bottom } = chart.chartArea;
            if (!isFinite(top) || !isFinite(bottom) || bottom <= top) return hexToRgba(hex, topAlpha * 0.4);
            const grad = chart.ctx.createLinearGradient(0, top, 0, bottom);
            grad.addColorStop(0, hexToRgba(hex, topAlpha));
            grad.addColorStop(1, hexToRgba(hex, 0));
            return grad;
        };
    }

    // 👁️ 個股走勢圖：歷史買賣點標記
    // chartTradeMarkerInfo[dataIndex] = { buys: [...ledger紀錄], sells: [...ledger紀錄] }，供 tooltip 顯示明細用
    let chartTradeMarkerInfo = {};

    // 👁️✨ 新版右側膠囊動態收合：個人模式（NAV）平順收合小眼睛讓其餘兩鍵靠右對齊，個股模式展開小眼睛
    function animateEyeToggleVisibility(btn, show) {
        if (!btn) return;
        const capsule = document.getElementById('dash-chart-capsule');
        if (btn.id === 'chart-trade-marker-toggle' && capsule) {
            capsule.classList.toggle('eye-visible', !!show);
            return;
        }
        if (btn._eyeHideTimer) { clearTimeout(btn._eyeHideTimer); btn._eyeHideTimer = null; }
        const currentlyVisible = btn.style.display !== 'none';
        if (show) {
            if (currentlyVisible && !btn.classList.contains('eye-anim-out')) return;
            btn.style.display = 'flex';
            btn.classList.remove('eye-anim-out');
            void btn.offsetWidth;
            btn.classList.add('eye-anim-in');
        } else {
            if (!currentlyVisible) return;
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
        if (icon && icon.tagName && icon.tagName.toLowerCase() !== 'svg') icon.className = iconClass;
        if (btnM) btnM.classList.toggle('active', showTradeMarkersOnChart);
        if (iconM) iconM.className = iconClass;
    }

    function toggleTradeMarkersOnChart() {
        showTradeMarkersOnChart = !showTradeMarkersOnChart;
        localStorage.setItem(TRADE_MARKERS_KEY, showTradeMarkersOnChart); // 記住選擇，重新整理後維持
        updateTradeMarkerToggleUI();
        renderAllCharts(false);
    }

    // 👁️ 小眼睛按鈕：短按切換「標記歷史買賣點」，長按（500ms）快速切換「K線圖／折線圖」（帶圓形蓄力環）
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
                btn.classList.remove('eye-holding');
                if (pressTimer !== null) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            }

            function fireLongPress() {
                pressTimer = null;
                btn.classList.remove('eye-holding');
                btn._eyeLongPressTriggered = true;
                if (navigator.vibrate) navigator.vibrate(14);
                const iconEl = btn.querySelector('#chart-trade-marker-icon, i');
                if (iconEl && typeof iconEl.animate === 'function') {
                    iconEl.animate(
                        [{ transform: 'scale(1)' }, { transform: 'scale(1.32)' }, { transform: 'scale(1)' }],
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
                btn.classList.add('eye-holding');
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
                btn.classList.add('eye-holding');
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
                if (data.prices[i] === null || data.prices[i] === undefined) continue;
                const diff = Math.abs(ts[i] - r.timestamp);
                if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
            }
            if (bestIdx === -1 || bestDiff > tolerance) return; // 超出目前圖表涵蓋範圍，略過

            const info = chartTradeMarkerInfo[bestIdx] || (chartTradeMarkerInfo[bestIdx] = { buys: [], sells: [] });
            if (r.action === 'BUY') { info.buys.push(r); buyData[bestIdx] = data.prices[bestIdx]; hasBuy = true; }
            else { info.sells.push(r); sellData[bestIdx] = data.prices[bestIdx]; hasSell = true; }
        });

        const rootStyle = getComputedStyle(document.documentElement);
        const buyColor = rootStyle.getPropertyValue('--color-up').trim() || '#34D399';
        const sellColor = rootStyle.getPropertyValue('--color-down').trim() || '#F87171';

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
                pointStyle: 'triangle', rotation: 0, pointRadius: 5.5, pointHoverRadius: 7.5,
                pointBackgroundColor: buyColor, pointBorderColor: buyColor, pointBorderWidth: 0.8, order: -1
            });
        }
        if (hasSell) {
            markerDatasets.push({
                label: 'SellMarker', type: 'line', data: sellData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 180, pointRadius: 5.5, pointHoverRadius: 7.5,
                pointBackgroundColor: sellColor, pointBorderColor: sellColor, pointBorderWidth: 0.8, order: -1
            });
        }
        return markerDatasets;
    }

    // 📊 基準指數對標：將任一組價格序列換算成「相對起點的報酬率(%)」，並依時間戳與基準指數資料做最近鄰比對，
    // 供組合總淨值走勢／個股走勢（含手機版下單櫃檯走勢圖）共用同一套疊圖比較邏輯
    function computeBenchmarkOverlay(prices, timestamps) {
        if (!prices || prices.length < 2 || !benchmarkHistData.prices || benchmarkHistData.prices.length < 2) return null;
        const firstValidIdx = findFirstValidPriceIndex(prices);
        const lastValidIdx = findLastValidPriceIndex(prices);
        if (firstValidIdx < 0 || lastValidIdx <= firstValidIdx) return null;
        const navBase = prices[firstValidIdx];
        const navPctData = prices.map(v => (v === null || v === undefined || isNaN(v)) ? null : (navBase ? ((v / navBase - 1) * 100) : 0));
        const bTimestamps = benchmarkHistData.timestamps, bPrices = benchmarkHistData.prices;
        const matchedBPrices = (timestamps || []).map((ts, idx) => {
            if (idx > lastValidIdx || prices[idx] === null || prices[idx] === undefined) return null;
            let best = 0, bestDiff = Infinity;
            for (let i = 0; i < bTimestamps.length; i++) {
                const diff = Math.abs(bTimestamps[i] - ts);
                if (diff < bestDiff) { bestDiff = diff; best = i; }
            }
            return bPrices[best];
        });
        const bBase = matchedBPrices[firstValidIdx];
        const benchPctData = matchedBPrices.map(v => (v === null || v === undefined || isNaN(v)) ? null : (bBase ? ((v / bBase - 1) * 100) : 0));
        return { navBase, navPctData, benchPctData, lastValidIdx };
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

        // 動態根據狀態調整 Padding、位移與坐標軸外觀（對齊新版畫面設計極簡圖表卡，保留底部 5 刻度空間）
        navChart.options.layout.padding = showNav
            ? { top: 8, bottom: 8, left: 2, right: 4 }
            : { top: 10, bottom: 8, left: 4, right: 6 };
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
        navChart.options.scales.y.position = isMobile ? 'right' : 'left';
        navChart.options.scales.y.ticks.color = 'rgba(255, 255, 255, 0.34)';
        navChart.options.scales.y.ticks.font = {
            size: isMobile ? 9.5 : 10.5,
            family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
        };
        navChart.options.scales.y.ticks.callback = isMobile ? function(value) {
            const span = Math.abs((this && typeof this.max === 'number' && typeof this.min === 'number') ? (this.max - this.min) : 0);
            if (Math.abs(value) >= 1000000 && span >= 100000) return (value / 1000000).toFixed(2) + 'M';
            if (Math.abs(value) >= 10000 && span >= 4000) return (value / 1000).toFixed(1) + 'k';
            if (span > 0 && span < 5) return Number(value).toFixed(2);
            return Math.round(value).toLocaleString();
        } : function(value) { return value.toLocaleString(); };
        // 📏 圖表數值軸開關（僅隱藏文字標籤，極簡虛線水平參考線依然顯示）與顯示數量上限
        const valueAxisShowEl = document.getElementById("cfg-valueaxis-show");
        navChart.options.scales.y.ticks.display = valueAxisShowEl ? valueAxisShowEl.checked : true;
        const valueAxisValEl = document.getElementById("cfg-valueaxis-val");
        const valueAxisRaw = valueAxisValEl ? valueAxisValEl.value : '7';
        if (valueAxisRaw === 'All') {
            delete navChart.options.scales.y.ticks.maxTicksLimit;
        } else {
            navChart.options.scales.y.ticks.maxTicksLimit = Math.min(isMobile ? 4 : 20, parseInt(valueAxisRaw) || 7);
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
            const titleEl = document.getElementById("main-chart-title");
            let cutoff = 0; const now = Date.now();
            const isIntradayNav = (window.ChartRangeConfig && typeof window.ChartRangeConfig.isIntradayRange === 'function')
                ? window.ChartRangeConfig.isIntradayRange(currentRange)
                : (currentRange === '1D');
            if (window.ChartRangeConfig && typeof window.ChartRangeConfig.getRangeCutoffMs === 'function') {
                cutoff = window.ChartRangeConfig.getRangeCutoffMs(currentRange, now);
            } else {
                if (currentRange === '1D') cutoff = now - 86400000;
                else if (currentRange === '1W') cutoff = now - 86400000 * 7;
                else if (currentRange === '1M') cutoff = now - 86400000 * 30;
                else if (currentRange === '3M') cutoff = now - 86400000 * 90;
                else if (currentRange === '1Y') cutoff = now - 86400000 * 365;
            }

            let fLabels = [], fData = [], fTimestamps = [];
            if (state.navHistory && state.navHistory.timestamps) {
                for (let i = 0; i < state.navHistory.timestamps.length; i++) {
                    if (state.navHistory.timestamps[i] >= cutoff) { 
                        let d = new Date(state.navHistory.timestamps[i]);
                        // NAV圖表也同步1D只顯示時間，其餘yy/mm/dd的格式
                        let label = isIntradayNav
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
                fLabels = [isIntradayNav ? '00:00' : 'Start', 'Now']; 
                fData = [lastVal, lastVal];
                fTimestamps = [lastTs, now];
            } else if (fData.length === 1) { 
                fLabels.push('Now'); fData.push(fData[0]); fTimestamps.push(now);
            }

            navChart.data.labels = fLabels; 

            const rootStyleNav = getComputedStyle(document.documentElement);
            const upHexNav = rootStyleNav.getPropertyValue('--color-up').trim() || '#34D399';
            const downHexNav = rootStyleNav.getPropertyValue('--color-down').trim() || '#F87171';
            const navUp = fData.length > 1 ? (fData[fData.length - 1] >= fData[0]) : true;
            const navLineHex = navUp ? upHexNav : downHexNav;

            // 📊 基準指數對標：若使用者已選擇對標標的且已有資料，將投組與指數皆換算為「相對起點的報酬率(%)」疊圖比較
            const navOverlay = (!!selectedBenchmark && fData.length > 1) ? computeBenchmarkOverlay(fData, fTimestamps) : null;
            const benchmarkActive = !!navOverlay;

            if (benchmarkActive) {
                if (titleEl) titleEl.innerHTML = `<span class="chart-card-title-main">投資組合對標</span><span class="chart-card-title-sub">vs ${benchmarkMeta ? benchmarkMeta.name : selectedBenchmark} · ${currentRange}</span>`;
                const navPctData = navOverlay.navPctData, benchPctData = navOverlay.benchPctData;

                navChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
                applyChartDatasets(navChart, [
                    { label: 'NAV_PCT', type: 'line', data: navPctData, spanGaps: true, borderColor: navLineHex, backgroundColor: makeVerticalAreaGradient(navLineHex, 0.18), borderWidth: 2, tension: 0.32, fill: true, pointRadius: computePointRadiusArray(navPctData, showNodes, densityVal), order: 2 },
                    { label: 'BENCH_PCT', type: 'line', data: benchPctData, spanGaps: true, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 1.8, borderDash: [4, 3], tension: 0.32, fill: false, pointRadius: 0, order: 3 }
                ]);

                if (benchmarkBar) {
                    const fIdx = navOverlay.lastValidIdx;
                    const navFinal = navPctData[fIdx] || 0, benchFinal = benchPctData[fIdx] || 0;
                    const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                    benchmarkBar.style.display = 'flex';
                    benchmarkBar.innerHTML = `<span style="color:#888;">投組 <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                        <span style="color:#888;">${benchmarkMeta ? benchmarkMeta.name : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                        <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
                }
            } else {
                if (titleEl) titleEl.innerHTML = `<span class="chart-card-title-main">個人資產曲線</span><span class="chart-card-title-sub">NAV · ${currentRange}</span>`;
                const navDatasets = [
                    { label: 'NAV', type: 'line', data: fData, borderColor: navLineHex, backgroundColor: makeVerticalAreaGradient(navLineHex, 0.22), borderWidth: 2, tension: 0.32, fill: true, pointRadius: computePointRadiusArray(fData, showNodes, densityVal), order: 2 }
                ];
                const navMa = computeMovingAverageSeries(fData);
                if (navMa) {
                    navDatasets.push({
                        label: 'MA', type: 'line', data: navMa, spanGaps: true,
                        borderColor: 'rgba(255, 255, 255, 0.22)', borderWidth: 1.15, borderDash: [3, 4],
                        tension: 0.34, fill: false, pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, order: 4
                    });
                }
                applyChartDatasets(navChart, navDatasets);
            }
        } else {
            const titleEl = document.getElementById("main-chart-title");
            let titlePrefix = '折線走勢';
            if (chartType === 'KLINE') {
                const intv = document.getElementById("cfg-kline-interval").value;
                const intvName = document.querySelector(`#cfg-kline-interval option[value="${intv}"]`).innerText;
                titlePrefix = `${intvName} K線`;
            }

            // 📊 個股走勢模式下的基準指數對標：與組合總淨值模式共用同一套邏輯，
            // 選擇對標標的後會「暫時強制」改用一般折線圖疊圖比較（K線/OHLC無法直接疊加百分比報酬率線），
            // 取消對標後會自動還原成使用者原本設定的圖表類型（K線或折線）。
            stockOverlay = stockBenchmarkActive ? computeBenchmarkOverlay(stockHistData.prices, stockHistData.timestamps) : null;

            if (stockOverlay) {
                if (titleEl) titleEl.innerHTML = `<span class="chart-card-title-main">${currentTicker}</span><span class="chart-card-title-sub">vs ${benchmarkMeta ? benchmarkMeta.name : selectedBenchmark} · ${currentRange}</span>`;
                navChart.data.labels = stockHistData.labels;

                const navPctData = stockOverlay.navPctData, benchPctData = stockOverlay.benchPctData;
                const rootStyleStk = getComputedStyle(document.documentElement);
                const upHexStk = rootStyleStk.getPropertyValue('--color-up').trim() || '#34D399';
                const downHexStk = rootStyleStk.getPropertyValue('--color-down').trim() || '#F87171';
                const fIdxStk = stockOverlay.lastValidIdx;
                const stkLineHex = (navPctData[fIdxStk] || 0) >= 0 ? upHexStk : downHexStk;
                // 🩹 修復：對標模式下把買賣點標記換算成同一套報酬率(%)座標疊上去，讓 👁️ 開關恢復作用
                const tradeMarkerDatasets = pctifyMarkerDatasets(buildTradeMarkerDatasets(stockHistData), stockOverlay.navBase);

                navChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
                applyChartDatasets(navChart, [
                    { label: 'NAV_PCT', type: 'line', data: navPctData, spanGaps: true, borderColor: stkLineHex, backgroundColor: makeVerticalAreaGradient(stkLineHex, 0.18), borderWidth: 2, tension: 0.22, fill: true, pointRadius: computePointRadiusArray(navPctData, showNodes, densityVal) },
                    { label: 'BENCH_PCT', type: 'line', data: benchPctData, spanGaps: true, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 1.8, borderDash: [4, 3], tension: 0.22, fill: false, pointRadius: 0 }
                ].concat(tradeMarkerDatasets));

                if (benchmarkBar) {
                    const fIdx = stockOverlay.lastValidIdx;
                    const navFinal = navPctData[fIdx] || 0, benchFinal = benchPctData[fIdx] || 0;
                    const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                    benchmarkBar.style.display = 'flex';
                    benchmarkBar.innerHTML = `<span style="color:#888;">${currentTicker} <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                        <span style="color:#888;">${benchmarkMeta ? benchmarkMeta.name : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                        <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
                }
            } else {
                if (titleEl) titleEl.innerHTML = `<span class="chart-card-title-main">${currentTicker}</span><span class="chart-card-title-sub">${titlePrefix} · ${currentRange}</span>`;
                navChart.data.labels = stockHistData.labels;
                const tradeMarkerDatasets = buildTradeMarkerDatasets(stockHistData);
                applyChartDatasets(navChart, getStockDatasets(stockHistData, showNodes, densityVal, 'navChart').concat(tradeMarkerDatasets));
            }
        }
        
        const suppressNavAnim = !animate || (window.BoarChartFX && typeof window.BoarChartFX.isActive === 'function' && window.BoarChartFX.isActive());
        navChart.update(suppressNavAnim ? 'none' : undefined);
        if (window.BoarChartFX && typeof window.BoarChartFX.onNavChartUpdated === 'function') {
            window.BoarChartFX.onNavChartUpdated();
        }

        const mChartTitleEl = document.getElementById("m-main-chart-title");
        if (mChartTitleEl) mChartTitleEl.innerHTML = `<i class="fa-solid fa-chart-line" style="color:${getMarketStateColor()}" title="${getMarketStateLabel()}"></i>`;
        mobileChart.data.labels = stockHistData.labels; 
        const mDensity = (densityVal === 'All') ? 'All' : Math.floor(densityVal / 2);

        // 📊 手機版下單櫃檯走勢圖：與桌面版共用同一套對標判斷與資料（stockOverlay 可能因 showNav 為 true 而尚未計算，這裡獨立算一次）
        const mOverlay = (showNav || !stockOverlay) ? (stockBenchmarkActive ? computeBenchmarkOverlay(stockHistData.prices, stockHistData.timestamps) : null) : stockOverlay;
        if (mOverlay) {
            const mNavPctData = mOverlay.navPctData, mBenchPctData = mOverlay.benchPctData;
            const mTradeMarkerDatasets = pctifyMarkerDatasets(buildTradeMarkerDatasets(stockHistData), mOverlay.navBase);
            mobileChart.options.scales.y.ticks.callback = function(value) { return (value >= 0 ? '+' : '') + value.toFixed(1) + '%'; };
            applyChartDatasets(mobileChart, [
                { label: 'NAV_PCT', type: 'line', data: mNavPctData, spanGaps: true, borderColor: '#00ffaa', backgroundColor: 'rgba(0, 255, 170, 0.05)', borderWidth: 1.5, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(mNavPctData, showNodes, mDensity) },
                { label: 'BENCH_PCT', type: 'line', data: mBenchPctData, spanGaps: true, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 1.5, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
            ].concat(mTradeMarkerDatasets));
        } else {
            mobileChart.options.scales.y.ticks.callback = function(value) {
                if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
                return Math.round(value);
            };
            const mTradeMarkerDatasets = buildTradeMarkerDatasets(stockHistData);
            applyChartDatasets(mobileChart, getStockDatasets(stockHistData, showNodes, mDensity, 'mobileStockChart').concat(mTradeMarkerDatasets));
        }
        

        mobileChart.update(animate ? undefined : 'none');

        if (typeof window.renderCardHistoryDayChart === 'function') {
            const chDayView = document.getElementById('view-card-history-day');
            if (chDayView && chDayView.classList.contains('active')) {
                window.renderCardHistoryDayChart(animate);
            }
        }
    }
