// AcornTrade｜圖表實例、縮放手勢、資產配置圖、對標指數
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    const chartTooltipConfig = {
        enabled: true, mode: 'index', intersect: false,
        backgroundColor: '#0B0B0D',
        borderColor: 'rgba(255, 255, 255, 0.14)',
        borderWidth: 1,
        cornerRadius: 9,
        padding: 9,
        displayColors: false,
        titleColor: 'rgba(255, 255, 255, 0.52)',
        titleFont: { size: 10.5, family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', weight: '600' },
        bodyColor: 'rgba(255, 255, 255, 0.94)',
        bodyFont: { size: 12, family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', weight: '600' },
        callbacks: {
            title: function(context) { return context && context[0] ? context[0].label : ''; },
            label: function(context) {
                const py = context.parsed ? context.parsed.y : undefined;
                // 📊 基準指數對標模式：投組與指數皆以相對報酬率(%)顯示，方便直接比較
                if (context.dataset.label === 'NAV_PCT') {
                    if (py === null || py === undefined || isNaN(py)) return null;
                    const nm = (desktopChartMode === 'NAV') ? '投組' : currentTicker;
                    return nm + ': ' + (py >= 0 ? '+' : '') + py.toFixed(2) + '%';
                }
                if (context.dataset.label === 'BENCH_PCT') {
                    if (py === null || py === undefined || isNaN(py)) return null;
                    const meta = BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark);
                    return (meta ? meta.name : '大盤') + ': ' + (py >= 0 ? '+' : '') + py.toFixed(2) + '%';
                }
                if (context.chart.canvas.id === 'navChart' && desktopChartMode === 'NAV') {
                    if (py === null || py === undefined || isNaN(py)) return null;
                    return '淨: $' + Math.floor(py).toLocaleString();
                }
                if (context.dataset.label === 'Wick' || context.dataset.label === 'MA') return null; 

                // 👁️ 歷史買賣點標記：顯示該筆/該時間點所有買進或賣出的明細
                if (context.dataset.label === 'BuyMarker' || context.dataset.label === 'SellMarker') {
                    if (py === null || py === undefined || isNaN(py)) return null;
                    const info = chartTradeMarkerInfo[context.dataIndex];
                    const recs = info ? (context.dataset.label === 'BuyMarker' ? info.buys : info.sells) : null;
                    if (!recs || recs.length === 0) return null;
                    const tag = context.dataset.label === 'BuyMarker' ? '🟢 買進' : '🔴 賣出';
                    return recs.map(r => `${tag}: $${r.price.toFixed(2)} x ${r.shares}股`);
                }
                
                const type = document.getElementById("cfg-chart-type") ? document.getElementById("cfg-chart-type").value : 'KLINE';
                
                if (type === 'KLINE' && context.dataset.label === 'Body') {
                    const ohlc = stockHistData.ohlc[context.dataIndex];
                    if (!ohlc) return null;
                    return [`開: $${ohlc.o.toFixed(2)}`, `高: $${ohlc.h.toFixed(2)}`, `低: $${ohlc.l.toFixed(2)}`, `收: $${ohlc.c.toFixed(2)}`];
                }
                
                let val = py !== undefined ? py : context.raw;
                if (val === null || val === undefined || typeof val !== 'number' || !isFinite(val)) return null;
                return '價: $' + val.toFixed(2);
            }
        }
    };

    const navChart = new Chart(document.getElementById('navChart').getContext('2d'), { 
        type: 'line', data: { labels: [], datasets: [] }, 
        options: { 
            responsive: true, maintainAspectRatio: false, 
            events: ['mousedown', 'mouseup', 'mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'], 
            interaction: { mode: 'index', intersect: false }, 
            layout: { padding: { top: 8, bottom: 8, left: 2, right: 4 } },
            plugins: { legend: { display: false }, tooltip: chartTooltipConfig }, 
            scales: {
                x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: { color: 'rgba(255, 255, 255, 0.34)', font: { size: 10, family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } },
                    offset: true
                },
                y: {
                    beginAtZero: false,
                    border: { display: false },
                    grid: { display: false },
                    ticks: { count: 4, color: 'rgba(255, 255, 255, 0.34)', padding: 6, font: { size: 10, family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } },
                    grace: '10%'
                }
            } 
        } 
    });
    
    const mobileChart = new Chart(document.getElementById('mobileStockChart').getContext('2d'), { 
        type: 'line', data: { labels: [], datasets: [] }, 
        options: { 
            responsive: true, maintainAspectRatio: false, 
            events: ['mousedown', 'mouseup', 'mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'], 
            interaction: { mode: 'index', intersect: false }, 
            layout: { padding: { top: 10, bottom: 10, left: 5, right: 5 } },
            plugins: { legend: { display: false }, tooltip: chartTooltipConfig }, 
            scales: { 
                x: { display: false, offset: true }, 
                y: { 
                    beginAtZero: false, 
                    grid: { color: 'rgba(255,255,255,0.03)' }, 
                    ticks: { 
                        count: 5,
                        font: { size: 9 }, 
                        color: '#666',
                        callback: function(value) {
                            if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
                            return Math.round(value);
                        }
                    }, 
                    grace: '10%' 
                } 
            } 
        } 
    });

    /* =========================================
       🔍 圖表縮放功能（navChart / mobileChart 共用）
       - 電腦：滑鼠滾輪，以游標所在的時間點為中心縮放；放大後按住 Ctrl 可拖曳平移可視範圍
       - 手機：雙指縮放（比照原生 pinch 手感）；縮放期間不顯示節點預覽（tooltip／游標圓點），
         避免手指縮放時畫面同時彈出資料節點造成干擾
       - 手機（單指）：快速點兩下（第二下不放開），改為拖曳平移可視範圍（不再是縮放）——
         放開第二下後直接左右滑動即可平移目前的可視時間範圍。
       實作方式：不依賴任何縮放外掛，直接控制 Chart.js 類別座標軸（category scale）
       的 min/max（資料索引範圍）來裁切可視範圍。只調整 X（時間）軸的可視範圍，
       刻意不去改動 Y（數值）軸的上下限——避免縮放時數值軸的刻度數量、位置跳動，
       或算出帶小數點的刻度。
       兩張圖表原本用來偵測「畫面上實際壓著哪張卡片」的 touch-action:none 已經套用在
       所有 canvas 上（見全域 CSS），這一步已經能攔掉 iOS 原生的雙擊放大鏡與雙指縮放，
       這裡另外在辨識出的縮放手勢上呼叫 preventDefault() 做雙重保險。
       效能：選項數值（options.scales.x.min/max）每次事件都即時更新，讓連續事件永遠讀到
       最新目標範圍；但實際觸發畫面重繪的 chart.update('none') 透過 requestAnimationFrame
       節流，每個影格最多重繪一次，避免滑鼠滾輪滾太快時大量同步重繪塞爆主執行緒而卡住。
       ========================================= */
    const CHART_ZOOM_MIN_POINTS = 5; // 最少可視資料點數，避免縮放到圖表失去意義

    function getChartVisibleRange(chart) {
        const totalLen = (chart.data.labels || []).length;
        const xOpt = chart.options.scales.x;
        let min = (typeof xOpt.min === 'number') ? xOpt.min : 0;
        let max = (typeof xOpt.max === 'number') ? xOpt.max : totalLen - 1;
        min = Math.max(0, Math.min(min, Math.max(0, totalLen - 1)));
        max = Math.max(0, Math.min(max, Math.max(0, totalLen - 1)));
        if (max <= min) max = Math.min(totalLen - 1, min + 1);
        return { min, max, totalLen };
    }

    // 資料來源真正改變時（換代號／改時間區間／改K線週期／切換NAV-個股模式）呼叫，避免縮放範圍對應到錯誤的舊資料
    function resetChartZoom(chart) {
        if (chart._zoomCancelPending) chart._zoomCancelPending();
        delete chart.options.scales.x.min;
        delete chart.options.scales.x.max;
    }

    function touchDist(t1, t2) { return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY); }

    function attachChartZoomGestures(canvas, chart) {
        if (!canvas) return;

        // --- 節流重繪：選項數值同步立即更新，實際 chart.update('none') 每個影格最多跑一次 ---
        let rafId = null, hasPendingUpdate = false;
        chart._zoomCancelPending = function () {
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
            hasPendingUpdate = false;
        };
        function requestVisibleRange(min, max) {
            const totalLen = (chart.data.labels || []).length;
            if (totalLen < 2) return;
            min = Math.round(min); max = Math.round(max);
            if (max - min < CHART_ZOOM_MIN_POINTS) {
                const center = (min + max) / 2;
                min = Math.round(center - CHART_ZOOM_MIN_POINTS / 2);
                max = min + CHART_ZOOM_MIN_POINTS;
            }
            if (min < 0) { max -= min; min = 0; }
            if (max > totalLen - 1) { min -= (max - (totalLen - 1)); max = totalLen - 1; }
            min = Math.max(0, min);
            max = Math.min(totalLen - 1, max);
            // 全程維持明確的 min/max（即使剛好等於完整範圍），不中途改回 auto 模式：
            // 混用 auto／手動兩種模式會讓 Chart.js 在縮放中途以不同邏輯重算座標軸，
            // 造成畫面突然彈回原始大小、下一瞬間又跳回應有大小的閃爍問題
            chart.options.scales.x.min = min;
            chart.options.scales.x.max = max;
            hasPendingUpdate = true;
            if (rafId) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                if (hasPendingUpdate) { chart.update('none'); hasPendingUpdate = false; }
            });
        }

        // 以 centerIdx 為中心、依 scaleRatio（>1 放大／<1 縮小）從 baseRange 算出新的可視範圍並套用
        function applyZoomRatio(baseRange, scaleRatio, centerIdx) {
            if (!baseRange || !scaleRatio || !isFinite(scaleRatio) || scaleRatio <= 0) return;
            const curSpan = baseRange.max - baseRange.min;
            let newSpan = curSpan / scaleRatio;
            newSpan = Math.max(CHART_ZOOM_MIN_POINTS, Math.min(newSpan, Math.max(1, baseRange.totalLen - 1)));
            const ratio = curSpan > 0 ? (centerIdx - baseRange.min) / curSpan : 0.5;
            const newMin = centerIdx - newSpan * ratio;
            const newMax = newMin + newSpan;
            requestVisibleRange(newMin, newMax);
        }

        // --- 電腦：滑鼠滾輪縮放，以游標所在時間點為中心 ---
        canvas.addEventListener('wheel', function (e) {
            e.preventDefault();
            const range = getChartVisibleRange(chart);
            let centerIdx = (range.min + range.max) / 2;
            try {
                const xScale = chart.scales && chart.scales.x;
                if (xScale && typeof xScale.getValueForPixel === 'function') {
                    const rect = canvas.getBoundingClientRect();
                    const v = xScale.getValueForPixel(e.clientX - rect.left);
                    if (typeof v === 'number' && !isNaN(v)) centerIdx = v;
                }
            } catch (err) {}
            // 每次滾動事件都用固定倍率（不疊加滾動速度），避免觸控板/滾輪一次觸發大量、大 deltaY 的事件時
            // 縮放幅度被過度放大，造成畫面跳動或看似「卡住」
            const scaleRatio = e.deltaY < 0 ? 1.15 : (1 / 1.15); // 往上滾＝放大
            applyZoomRatio(range, scaleRatio, centerIdx);
        }, { passive: false });

        // --- 電腦：放大後按住 Ctrl 拖曳平移可視範圍 ---
        let panActive = false, panStartX = 0, panStartRange = null;
        canvas.addEventListener('mousedown', function (e) {
            if (!e.ctrlKey || e.button !== 0) return;
            const range = getChartVisibleRange(chart);
            if (range.min <= 0 && range.max >= range.totalLen - 1) return; // 尚未縮放，沒有可平移的空間
            panActive = true;
            panStartX = e.clientX;
            panStartRange = range;
            canvas.style.cursor = 'grabbing';
            e.preventDefault();
        });
        window.addEventListener('mousemove', function (e) {
            if (!panActive) return;
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            if (rect.width <= 0) return;
            const span = panStartRange.max - panStartRange.min;
            const deltaIdx = (e.clientX - panStartX) / rect.width * span;
            // 滑鼠往右拖＝畫面內容跟著往右移＝顯示更早的資料，故索引往回退
            requestVisibleRange(panStartRange.min - deltaIdx, panStartRange.max - deltaIdx);
        });
        window.addEventListener('mouseup', function () {
            if (panActive) { panActive = false; canvas.style.cursor = ''; }
        });

        // --- 手機：雙指縮放（縮放期間隱藏節點預覽） + 單指「快速二次按壓後按住拖曳」平移
        //     + 兩指同時按住原地不動一陣子 → 改成啟用「區間比較」模式（見 chartIntervalSel） ---
        let pinchActive = false, pinchStartDist = 0, pinchStartRange = null;
        let dragPanActive = false, dragStartX = 0, dragStartRange = null;
        let lastTapTime = 0, lastTapX = 0, lastTapY = 0;
        // 🔍 兩指按住不動偵測：先不馬上判定是縮放還是區間比較，等一小段時間看手指有沒有移動超過容許誤差
        const INTERVAL_HOLD_MS = 220, INTERVAL_HOLD_TOLERANCE_PX = 14;
        let holdTimer = null, holdStartTouches = null;

        // 🩹 縮放（雙指 pinch）時不顯示節點預覽：強制關閉 holdToPreviewPlugin 的持有狀態並清空目前的
        // active elements／tooltip，避免縮放過程中手指移動被誤判成「停在某個資料點上」而彈出節點預覽
        function suppressNodePreview() {
            chart._isPointerHolding = false;
            chart.setActiveElements([]);
            chart.tooltip.setActiveElements([], { x: 0, y: 0 });
            chart.update('none');
        }

        function beginPinchFromCurrentTouches(touches) {
            pinchActive = true;
            pinchStartDist = touchDist(touches[0], touches[1]);
            pinchStartRange = getChartVisibleRange(chart);
            suppressNodePreview();
        }

        canvas.addEventListener('touchstart', function (e) {
            if (e.touches.length === 2) {
                dragPanActive = false; // 雙指優先，中止可能正在進行的單指拖曳平移
                clearTimeout(holdTimer);
                holdStartTouches = [
                    { x: e.touches[0].clientX, y: e.touches[0].clientY },
                    { x: e.touches[1].clientX, y: e.touches[1].clientY },
                ];
                // 先不立刻啟動縮放：等 INTERVAL_HOLD_MS 之後，若手指都還停在原地（容許小誤差），
                // 就改啟用「區間比較」模式；若這段等待期間手指移動過大，會在 touchmove 裡改成一般縮放
                holdTimer = setTimeout(() => {
                    holdTimer = null;
                    if (!holdStartTouches) return; // 已經被 touchend 取消
                    const i1 = pixelXToDataIndex(chart, canvas, holdStartTouches[0].x);
                    const i2 = pixelXToDataIndex(chart, canvas, holdStartTouches[1].x);
                    suppressNodePreview();
                    startChartIntervalSelection(canvas.id, i1);
                    updateChartIntervalSelection(canvas.id, i2);
                }, INTERVAL_HOLD_MS);
                e.preventDefault();
                return;
            }
            if (e.touches.length === 1 && !pinchActive) {
                const t = e.touches[0];
                const now = Date.now();
                const isQuickSecondTap = (now - lastTapTime < 320) &&
                    touchDist({ clientX: lastTapX, clientY: lastTapY }, t) < 40;
                if (isQuickSecondTap) {
                    // 這是快速的第二下按壓（雙擊後按住）：視為拖曳平移手勢的開始，攔截這次事件避免觸發 iOS 原生雙擊放大鏡
                    dragPanActive = true;
                    dragStartX = t.clientX;
                    dragStartRange = getChartVisibleRange(chart);
                    e.preventDefault();
                }
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', function (e) {
            if (e.touches.length === 2) {
                e.preventDefault();
                // 🔍 已經是區間比較模式：用兩指目前位置持續更新區間範圍（不縮放）
                // 🩹 這裡原本只有 i2 走「有改變才重繪＋節流」的正規路徑，i1 卻是直接改變數
                // 兩指的觸控順序（touches[0]/[1]）在整個手勢過程中是固定的（由誰先按下決定，不是誰在左邊），
                // 導致固定被指定為 i1 的那一指移動時完全不會觸發重繪，只有恰好另一指也跟著微幅晃動時才會連帶更新，
                // 造成兩個邊界一邊順暢、一邊卡頓的不對稱現象。改成兩指共用同一個「有任一邊改變就重繪」的函式。
                if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id) {
                    const i1 = pixelXToDataIndex(chart, canvas, e.touches[0].clientX);
                    const i2 = pixelXToDataIndex(chart, canvas, e.touches[1].clientX);
                    updateChartIntervalSelectionBoth(canvas.id, i1, i2);
                    return;
                }
                // 還在等待判斷「是不是按住不動」：手指移動超過容許誤差，判定為一般縮放手勢，改走原本的 pinch 邏輯
                if (holdTimer && holdStartTouches) {
                    const d0 = Math.hypot(e.touches[0].clientX - holdStartTouches[0].x, e.touches[0].clientY - holdStartTouches[0].y);
                    const d1 = Math.hypot(e.touches[1].clientX - holdStartTouches[1].x, e.touches[1].clientY - holdStartTouches[1].y);
                    if (d0 > INTERVAL_HOLD_TOLERANCE_PX || d1 > INTERVAL_HOLD_TOLERANCE_PX) {
                        clearTimeout(holdTimer); holdTimer = null; holdStartTouches = null;
                        beginPinchFromCurrentTouches(e.touches); // 用「現在」這一刻的兩指位置當作縮放起點
                    }
                    return;
                }
                if (pinchActive) {
                    suppressNodePreview(); // 縮放過程中持續保持節點預覽關閉
                    const d = touchDist(e.touches[0], e.touches[1]);
                    if (!d || !pinchStartDist) return;
                    const scaleRatio = d / pinchStartDist; // 手指分開＝放大
                    applyZoomRatio(pinchStartRange, scaleRatio, (pinchStartRange.min + pinchStartRange.max) / 2);
                }
                return;
            }
            if (dragPanActive && e.touches.length === 1) {
                e.preventDefault();
                const t = e.touches[0];
                const rect = canvas.getBoundingClientRect();
                if (rect.width <= 0) return;
                const span = dragStartRange.max - dragStartRange.min;
                const deltaIdx = (t.clientX - dragStartX) / rect.width * span;
                // 手指往右拖＝畫面內容跟著往右移＝顯示更早的資料，故索引往回退（比照電腦版 Ctrl+拖曳平移）
                requestVisibleRange(dragStartRange.min - deltaIdx, dragStartRange.max - deltaIdx);
            }
        }, { passive: false });

        function onTouchEnd(e) {
            if (e.touches.length < 2) {
                pinchActive = false; pinchStartDist = 0; pinchStartRange = null;
                clearTimeout(holdTimer); holdTimer = null; holdStartTouches = null;
                if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id) endChartIntervalSelection();
            }
            if (e.touches.length === 0) {
                if (dragPanActive) {
                    dragPanActive = false;
                    lastTapTime = 0; // 拖曳平移結束後歸零，避免緊接著的放開被誤判為下一次的「快速二次按壓」
                } else if (e.changedTouches && e.changedTouches.length) {
                    const t = e.changedTouches[0];
                    lastTapTime = Date.now();
                    lastTapX = t.clientX;
                    lastTapY = t.clientY;
                }
            }
        }
        canvas.addEventListener('touchend', onTouchEnd, { passive: true });
        canvas.addEventListener('touchcancel', function () {
            pinchActive = false; dragPanActive = false;
            clearTimeout(holdTimer); holdTimer = null; holdStartTouches = null;
            if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id) endChartIntervalSelection();
        }, { passive: true });

        // --- 電腦：游標停在圖表上時按住空白鍵，在游標所在位置建立一個「分身」（放開消失），
        //     分身固定不動、游標本體持續移動，兩者之間形成區間比較 ---
        let isHovering = false, hoverIndex = null;
        canvas.addEventListener('mouseenter', function () { isHovering = true; });
        canvas.addEventListener('mouseleave', function () {
            isHovering = false;
            if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id && !chartIntervalSel._spaceHeld) endChartIntervalSelection();
        });
        canvas.addEventListener('mousemove', function (e) {
            hoverIndex = pixelXToDataIndex(chart, canvas, e.clientX);
            if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id && chartIntervalSel._spaceHeld) {
                updateChartIntervalSelection(canvas.id, hoverIndex);
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.code !== 'Space' || e.repeat) return;
            if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return; // 避免跟表單輸入的空白鍵衝突
            if (!isHovering || hoverIndex === null) return;
            if (chartIntervalSel.active) return; // 已經在其他圖表上啟用中，不重複啟動
            e.preventDefault(); // 避免頁面被空白鍵捲動
            // 🩹 修復：如果先前用滑鼠點過時間區段／圖表切換等按鈕，那個按鈕點擊後會保持「已聚焦」
            // （只是套用 :focus-visible 後平常不會顯示外框）；但只要之後「有任何鍵盤事件」發生，
            // 瀏覽器就會重新判定目前聚焦的元素該不該顯示外框，判定結果通常是「有鍵盤操作了，應該顯示」，
            // 於是這裡按下的空白鍵——即使呼叫了 preventDefault() 阻止它原本「點擊目前聚焦按鈕」的預設行為——
            // 仍會讓那個按鈕冒出白色外框。並不是空白鍵本身的預設行為造成的，是瀏覽器對 :focus-visible
            // 的重新判定，preventDefault 對此無效，唯一辦法是主動把焦點從那個按鈕上移開。
            if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            chartIntervalSel._spaceHeld = true;
            startChartIntervalSelection(canvas.id, hoverIndex);
        });
        document.addEventListener('keyup', function (e) {
            if (e.code !== 'Space') return;
            if (chartIntervalSel.active && chartIntervalSel.canvasId === canvas.id && chartIntervalSel._spaceHeld) {
                chartIntervalSel._spaceHeld = false;
                endChartIntervalSelection();
            }
        });
    }

    attachChartZoomGestures(document.getElementById('navChart'), navChart);
    attachChartZoomGestures(document.getElementById('mobileStockChart'), mobileChart);

    // 🔍 個股詳情頁專用的獨立走勢圖（與主頁 navChart / 手機版 mobileChart 完全分開，不共用資料狀態）
    const detailChart = new Chart(document.getElementById('tickerDetailChart').getContext('2d'), {
        type: 'line', data: { labels: [], datasets: [] },
        options: {
            responsive: true, maintainAspectRatio: false,
            events: ['mousedown', 'mouseup', 'mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'],
            interaction: { mode: 'index', intersect: false },
            layout: { padding: { top: 15, bottom: 10, left: 10, right: 10 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: true, mode: 'index', intersect: false,
                    callbacks: {
                        label: (ctx) => (ctx.parsed && typeof ctx.parsed.y === 'number' && isFinite(ctx.parsed.y)) ? ('價: $' + ctx.parsed.y.toFixed(2)) : null
                    }
                }
            },
            scales: {
                x: { grid: { display: false }, offset: true, ticks: { maxTicksLimit: 6, color: '#666', font: { size: 10 } } },
                y: { beginAtZero: false, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#666', font: { size: 10 } }, grace: '10%' }
            }
        }
    });

    // 🍩 庫存與資產損益：各檔標的資金佔比圓環圖
    const ALLOCATION_CHART_COLORS = ['#00d4ff', '#00ffaa', '#feb019', '#ff4560', '#a18cd1', '#fbc2eb', '#ff9f40', '#4bc0c0', '#c9cbcf', '#9966ff'];
    const holdingsAllocationChart = new Chart(document.getElementById('holdingsAllocationChart').getContext('2d'), {
        type: 'doughnut',
        data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderColor: 'rgba(10,10,10,0.9)', borderWidth: 2 }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '68%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const val = context.parsed, total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = total > 0 ? (val / total * 100).toFixed(1) : '0.0';
                            return ` ${context.label}：$${Math.floor(val).toLocaleString()} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
    function renderHoldingsAllocationChart() {
        const legendEl = document.getElementById('holdings-allocation-legend');
        const totalEl = document.getElementById('holdings-allocation-total');
        const tickers = Object.keys(state.holdings);

        const entries = tickers.map(t => {
            const rate = getCurrencyMultiplier(t), h = state.holdings[t];
            const curP = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : h.avgPrice);
            return { ticker: t, val: h.shares * curP * rate };
        }).filter(e => e.val > 0).sort((a, b) => b.val - a.val);

        const total = entries.reduce((sum, e) => sum + e.val, 0);
        totalEl.innerText = `$${Math.floor(total).toLocaleString()}`;

        holdingsAllocationChart.data.labels = entries.map(e => e.ticker);
        holdingsAllocationChart.data.datasets[0].data = entries.map(e => e.val);
        holdingsAllocationChart.data.datasets[0].backgroundColor = entries.map((e, i) => ALLOCATION_CHART_COLORS[i % ALLOCATION_CHART_COLORS.length]);
        holdingsAllocationChart.update();

        legendEl.innerHTML = entries.length ? entries.map((e, i) => {
            const pct = total > 0 ? (e.val / total * 100).toFixed(1) : '0.0';
            const color = ALLOCATION_CHART_COLORS[i % ALLOCATION_CHART_COLORS.length];
            return `<div style="display:flex; align-items:center; gap:8px; font-size:12px;">
                <span style="width:10px; height:10px; border-radius:3px; background:${color}; flex-shrink:0;"></span>
                <span style="font-weight:bold; color:#fff; min-width:56px;">${e.ticker}</span>
                <span style="color:#888; font-family:monospace; flex:1;">$${Math.floor(e.val).toLocaleString()}</span>
                <span style="font-weight:bold; color:var(--color-acc); font-family:monospace;">${pct}%</span>
            </div>`;
        }).join("") : `<div style="color:#555; font-size:12px;">尚未持有任何證券</div>`;
    }

    let isChartFlipping = false; // 🩹 防止翻轉動畫進行中被連續點擊打斷，造成圖表卡在翻轉一半的角度
    // 📊 圖表切換：按鈕按下後，「將被替換的舊圖表」先翻轉 180 度的前半段（往下貼合、隱沒到現有圖表下方），
    // 資料就緒後「新圖表」再從相同的下方位置翻轉回正面，與切換按鈕的圖示旋轉同步完成整個替換過程
    async function toggleDesktopChartMode() {
        if (isChartFlipping) return;
        // 🎮 演練期間鎖定在「個股」模式：NAV（帳戶淨值）歷史是跟著真實牆上時鐘記錄的，
        // 混進演練的模擬時間軸會對不齊，故停用切換（按鈕本身也已在演練期間隱藏，見 body.drilling CSS）
        if (drillActive) return;
        isChartFlipping = true;

        const wrapper = document.querySelector('#chart-container .chart-wrapper');
        const icon = document.getElementById('mode-icon');
        const FLIP_HALF_MS = 220; // 翻轉動畫單段（轉出／轉入）時間，前後兩段合計 180 度

        desktopChartMode = (desktopChartMode === 'NAV') ? 'STOCK' : 'NAV';
        // 切換按鈕圖示與圖表翻轉動畫同步進行（總時長 = 翻轉前後兩段之和）
        icon.style.transition = `transform ${FLIP_HALF_MS * 2}ms cubic-bezier(0.34, 1.56, 0.64, 1)`;
        icon.style.transform = (desktopChartMode === 'STOCK') ? 'rotate(180deg)' : 'rotate(0deg)';

        if (wrapper) {
            // 第一段：舊圖表以底邊為軸心，向下翻轉 90 度，貼合、隱沒到現有圖表下方
            wrapper.style.transition = `transform ${FLIP_HALF_MS}ms cubic-bezier(0.55, 0.06, 0.68, 0.19)`;
            wrapper.style.transform = 'rotateX(-90deg)';
            await new Promise(resolve => setTimeout(resolve, FLIP_HALF_MS));
        }

        updateTimeframeButtons();
        const fetches = [fetchStockHistoryData(currentTicker, false)];
        // 📊 若使用者已選擇對標基準，切換模式後時間區段設定可能改變，重新抓取一次以確保與主圖表範圍一致
        if (selectedBenchmark) fetches.push(fetchBenchmarkHistoryData());
        await Promise.all(fetches);

        if (wrapper) {
            // 第二段：新圖表資料就緒後，從舊圖表隱沒的下方位置翻轉回正面，完成整個 180 度替換
            wrapper.style.transition = 'none';
            wrapper.style.transform = 'rotateX(90deg)';
            void wrapper.offsetHeight; // 強制 reflow，讓上面的瞬間定位先生效，才能接著套用下方的真正過場動畫
            wrapper.style.transition = `transform ${FLIP_HALF_MS}ms cubic-bezier(0.34, 1.56, 0.64, 1)`;
            wrapper.style.transform = 'rotateX(0deg)';
            await new Promise(resolve => setTimeout(resolve, FLIP_HALF_MS));
            wrapper.style.transition = '';
            wrapper.style.transform = '';
        }

        isChartFlipping = false;
    }

    // 📊 基準指數對標：下拉選單開關 + 選取邏輯（dropdownId 可指定要開關哪一個選單，預設為桌面版主圖表的選單）
    function toggleBenchmarkDropdown(dropdownId = 'benchmark-dropdown') {
        const dd = document.getElementById(dropdownId);
        if (!dd) return;
        if (!dd.classList.contains('show')) renderBenchmarkDropdown(dropdownId);
        dd.classList.toggle('show');
    }

    function renderBenchmarkDropdown(dropdownId = 'benchmark-dropdown') {
        const dd = document.getElementById(dropdownId);
        if (!dd) return;
        dd.innerHTML = BENCHMARK_LIST.map(b => {
            const active = b.symbol === selectedBenchmark;
            return `<div class="dropdown-item" onclick="selectBenchmark('${b.symbol}')" style="${active ? 'color:var(--color-acc); font-weight:bold;' : ''}">
                <span>${b.name}</span>${active ? '<i class="fa-solid fa-check" style="color:var(--color-acc);"></i>' : ''}
            </div>`;
        }).join('');
    }

    async function selectBenchmark(symbol) {
        selectedBenchmark = symbol;
        localStorage.setItem(BENCHMARK_KEY, symbol);
        // 主頁圖表與手機版下單櫃檯圖表共用同一份對標設定，選取後同步關閉/更新兩邊的選單與按鈕外觀
        ['benchmark-dropdown', 'benchmark-dropdown-mobile'].forEach(id => { const dd = document.getElementById(id); if (dd) dd.classList.remove('show'); });
        ['benchmark-toggle-btn', 'benchmark-toggle-btn-mobile'].forEach(id => { const btn = document.getElementById(id); if (btn) btn.classList.toggle('active', !!symbol); });
        renderBenchmarkDropdown('benchmark-dropdown');
        renderBenchmarkDropdown('benchmark-dropdown-mobile');
        if (symbol) {
            await fetchBenchmarkHistoryData();
        } else {
            benchmarkHistData = { timestamps: [], prices: [] };
            renderAllCharts(true);
        }
    }

    // 📊 抓取基準指數歷史收盤價：跟隨主圖表目前實際使用的時間區段設定
    // （組合總淨值走勢固定使用 LINE 區間；個股走勢則依使用者的K線／折線設定），確保兩者涵蓋相同時間範圍才能正確疊圖比較
    async function fetchBenchmarkHistoryData() {
        if (!selectedBenchmark) return;
        const symbolAtStart = selectedBenchmark;
        const myToken = ++benchmarkFetchToken;
        const type = document.getElementById("cfg-chart-type").value;
        const klineInterval = document.getElementById("cfg-kline-interval").value;
        const isNav = desktopChartMode === 'NAV';
        const activeBtns = (isNav || type === 'LINE') ? RANGE_MAP['LINE'] : RANGE_MAP['KLINE'][klineInterval];
        const config = activeBtns.find(b => b.label === currentRange) || activeBtns[0];
        const range = config.range;
        const intervalStr = (activeBtns === RANGE_MAP['LINE']) ? config.interval : klineInterval;
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbolAtStart}?range=${range}&interval=${intervalStr}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" });
            // 🩹 若使用者在等待期間切換了對標標的或時間區段，此回應已過期，不覆寫
            if (myToken !== benchmarkFetchToken || selectedBenchmark !== symbolAtStart) return;
            const json = await res.json(), result = json.chart.result[0];
            const timestamps = result.timestamp || [], closes = (result.indicators.quote[0] && result.indicators.quote[0].close) || [];
            let arrTs = [], arrPrices = [];
            for (let i = 0; i < timestamps.length; i++) {
                if (closes[i] !== null && closes[i] !== undefined) {
                    arrTs.push(timestamps[i] * 1000);
                    arrPrices.push(closes[i]);
                }
            }
            if (myToken !== benchmarkFetchToken || selectedBenchmark !== symbolAtStart) return;
            if (arrPrices.length > 1) benchmarkHistData = { timestamps: arrTs, prices: arrPrices };
        } catch (e) {
            // 靜默失敗：保留既有快取資料（若有），避免圖表整個消失
        } finally {
            if (myToken === benchmarkFetchToken) renderAllCharts(true);
        }
    }

    function computePointRadiusArray(dataOrLen, showNodes, densityVal) {
        const isArr = Array.isArray(dataOrLen);
        const dataLength = isArr ? dataOrLen.length : (Number(dataOrLen) || 0);
        if (!showNodes || dataLength <= 0) return new Array(dataLength).fill(0);
        if (!isArr) {
            if (densityVal === 'All' || densityVal >= 60) return new Array(dataLength).fill(4);
            const step = Math.max(1, Math.ceil(dataLength / densityVal));
            return Array.from({ length: dataLength }, (_, i) => (i % step === 0 || i === dataLength - 1) ? 4 : 0);
        }
        let lastValidIdx = -1;
        let validCount = 0;
        for (let i = 0; i < dataLength; i++) {
            if (dataOrLen[i] !== null && dataOrLen[i] !== undefined && !isNaN(dataOrLen[i])) {
                lastValidIdx = i;
                validCount++;
            }
        }
        if (lastValidIdx < 0) return new Array(dataLength).fill(0);
        if (densityVal === 'All' || densityVal >= 60) {
            return dataOrLen.map(v => (v !== null && v !== undefined && !isNaN(v)) ? 4 : 0);
        }
        const step = Math.max(1, Math.ceil(validCount / densityVal));
        let seenValid = 0;
        return dataOrLen.map((v, i) => {
            if (v === null || v === undefined || isNaN(v)) return 0;
            const show = (seenValid % step === 0 || i === lastValidIdx);
            seenValid++;
            return show ? 4 : 0;
        });
    }

    function applyChartDatasets(chart, newDatasets) {
        let replace = false;
        if (chart.data.datasets.length !== newDatasets.length) replace = true;
        else {
            for (let i = 0; i < newDatasets.length; i++) {
                if (chart.data.datasets[i].type !== newDatasets[i].type || chart.data.datasets[i].label !== newDatasets[i].label) {
                    replace = true; break;
                }
            }
        }
        if (replace) {
            chart.data.datasets = newDatasets;
        } else {
            for (let i = 0; i < newDatasets.length; i++) {
                Object.assign(chart.data.datasets[i], newDatasets[i]);
            }
        }
    }

    function hexToRgba(hex, alpha) {
        const h = hex.replace('#', '');
        const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
        const bigint = parseInt(full, 16);
        const r = (bigint >> 16) & 255, g = (bigint >> 8) & 255, b = bigint & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
