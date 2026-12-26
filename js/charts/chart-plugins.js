// AcornTrade｜Chart.js 外掛：按住預覽、新版極簡圖表網格與單雙指垂直線／雙圈節點／極簡浮動方框、平滑十字線
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    const holdToPreviewPlugin = {
        id: 'holdToPreviewPlugin',
        beforeEvent(chart, args) {
            const e = args.event; const type = e.type;
            if (type === 'mousedown' || type === 'touchstart') chart._isPointerHolding = true;
            else if (type === 'mouseup' || type === 'touchend' || type === 'touchcancel' || type === 'mouseout' || type === 'mouseleave') { 
                chart._isPointerHolding = false; chart.setActiveElements([]); chart.tooltip.setActiveElements([], {x: 0, y: 0}); chart.update('none'); return false; 
            }
            if (type === 'mousemove' || type === 'touchmove') { 
                if (!chart._isPointerHolding) { chart.setActiveElements([]); chart.tooltip.setActiveElements([], {x: 0, y: 0}); return false; }
            }
        }
    };
    Chart.register(holdToPreviewPlugin);

    // 🎨 新版主頁圖表極簡網格、底線五刻度、以及單指／雙指虛線垂線＋雙圈節點＋極簡浮動方框（100% 對齊「新版畫面設計.html」）
    function drawRoundedRectPath(ctx, x, y, w, h, r) {
        const rr = Math.min(r, w * 0.5, h * 0.5);
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
    }

    function drawDoubleRingDot(ctx, x, y, col) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.26;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0B0B0D';
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }

    function getPrimaryDataset(chart) {
        const dss = (chart && chart.data && chart.data.datasets) || [];
        return dss.find(ds => ds && ds.label !== 'MA' && ds.label !== 'Wick' && ds.label !== 'BuyMarker' && ds.label !== 'SellMarker' && ds.label !== 'BENCH_PCT') || dss[0] || null;
    }

    function snapNearestValidIndex(chart, clientX) {
        const canvas = chart && chart.canvas;
        const xScale = chart && chart.scales && chart.scales.x;
        const ds = getPrimaryDataset(chart);
        if (!canvas || !xScale || !ds || !Array.isArray(ds.data) || !ds.data.length) return null;
        const rect = canvas.getBoundingClientRect();
        if (!rect || rect.width <= 0) return null;
        const localX = clientX - rect.left;
        let raw = null;
        try { raw = xScale.getValueForPixel(localX); } catch (e) {}
        if (typeof raw !== 'number' || !isFinite(raw)) return null;

        const len = ds.data.length;
        const visMin = typeof xScale.min === 'number' ? Math.max(0, Math.floor(xScale.min)) : 0;
        const visMax = typeof xScale.max === 'number' ? Math.min(len - 1, Math.ceil(xScale.max)) : len - 1;
        let idx = Math.max(visMin, Math.min(visMax, Math.round(raw)));

        const isValid = (i) => {
            const v = ds.data[i];
            if (Array.isArray(v)) return v[0] !== null && v[1] !== null && isFinite(v[0]) && isFinite(v[1]);
            return v !== null && v !== undefined && isFinite(v);
        };
        if (isValid(idx)) return idx;
        for (let d = 1; d < len; d++) {
            if (idx - d >= visMin && isValid(idx - d)) return idx - d;
            if (idx + d <= visMax && isValid(idx + d)) return idx + d;
        }
        return null;
    }

    function bindMinimalistInspectEvents(chart) {
        if (!chart || !chart.canvas || chart._minimalistInspectBound) return;
        const id = chart.canvas.id;
        if (id !== 'navChart' && id !== 'mobileStockChart') return;
        chart._minimalistInspectBound = true;
        const canvas = chart.canvas;

        let shiftDragging = false;

        function clearInspect() {
            const wasActive = chart._isPointerHolding || chart._inspectIdx !== null;
            chart._isPointerHolding = false;
            chart._inspectIdx = null;
            if (wasActive) chart.draw();
        }

        canvas.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) {
                clearInspect();
                return;
            }
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === id) {
                clearInspect();
                return;
            }
            const idx = snapNearestValidIndex(chart, e.touches[0].clientX);
            if (idx !== null) {
                chart._isPointerHolding = true;
                chart._inspectIdx = idx;
                chart.draw();
            }
        }, { passive: true });

        canvas.addEventListener('touchmove', (e) => {
            if (e.touches.length !== 1) {
                clearInspect();
                return;
            }
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === id) {
                clearInspect();
                return;
            }
            if (!chart._isPointerHolding) return;
            const idx = snapNearestValidIndex(chart, e.touches[0].clientX);
            if (idx !== null && idx !== chart._inspectIdx) {
                chart._inspectIdx = idx;
                chart.draw();
            }
        }, { passive: true });

        canvas.addEventListener('touchend', (e) => {
            if (e.touches.length === 0) clearInspect();
        }, { passive: true });

        canvas.addEventListener('touchcancel', clearInspect, { passive: true });

        canvas.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || e.ctrlKey) return;
            const idx = snapNearestValidIndex(chart, e.clientX);
            if (idx === null) return;
            if (e.shiftKey && typeof startChartIntervalSelection === 'function') {
                shiftDragging = true;
                clearInspect();
                startChartIntervalSelection(id, idx);
                return;
            }
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === id) return;
            chart._isPointerHolding = true;
            chart._inspectIdx = idx;
            chart.draw();
        });

        window.addEventListener('mousemove', (e) => {
            if (shiftDragging && typeof updateChartIntervalSelection === 'function') {
                const idx = snapNearestValidIndex(chart, e.clientX);
                if (idx !== null) updateChartIntervalSelection(id, idx);
                return;
            }
            if (!chart._isPointerHolding) return;
            const idx = snapNearestValidIndex(chart, e.clientX);
            if (idx !== null && idx !== chart._inspectIdx) {
                chart._inspectIdx = idx;
                chart.draw();
            }
        });

        window.addEventListener('mouseup', () => {
            if (shiftDragging) {
                shiftDragging = false;
                if (typeof endChartIntervalSelection === 'function') endChartIntervalSelection();
            }
            if (chart._isPointerHolding) clearInspect();
        });

        canvas.addEventListener('mouseleave', () => {
            if (!shiftDragging && chart._isPointerHolding) clearInspect();
        });
    }

    function drawSingleInspectPill(ctx, area, px, anchorTopY, primaryText, subText, col, extraLine) {
        ctx.save();
        const fontMain = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        const fontSub = '500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.font = fontMain;
        const wMain = ctx.measureText(primaryText).width;
        ctx.font = fontSub;
        const wSub = subText ? ctx.measureText(subText).width : 0;
        const wExtra = extraLine ? ctx.measureText(extraLine).width : 0;

        const padX = 10;
        const gap = subText ? 8 : 0;
        const dotW = 9;
        const row1W = dotW + wMain + gap + wSub;
        const pillW = Math.ceil(Math.max(row1W, wExtra) + padX * 2);
        const pillH = extraLine ? 38 : 24;

        const pillX = Math.max(area.left, Math.min(area.right - pillW, px - pillW * 0.5));
        const pillY = Math.max(area.top + 2, Math.min(area.bottom - pillH - 6, anchorTopY - pillH - 14));

        // 卡片本體（完全對齊新版設計 #0B0B0D + 1px hairline + rx=7.5）
        drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 7.5);
        ctx.fillStyle = '#0B0B0D';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const row1Cy = extraLine ? (pillY + 12.5) : (pillY + pillH * 0.5 + 0.5);
        // 色彩微點
        ctx.beginPath();
        ctx.arc(pillX + padX + 2.5, row1Cy - 0.5, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();

        // 主數值（高對比極簡白）
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.font = fontMain;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fillText(primaryText, pillX + padX + dotW, row1Cy);

        // 次時間標籤（柔和灰）
        if (subText) {
            ctx.font = fontSub;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
            ctx.fillText(subText, pillX + padX + dotW + wMain + gap, row1Cy);
        }

        if (extraLine) {
            ctx.font = fontSub;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
            ctx.fillText(extraLine, pillX + padX, pillY + 27.5);
        }
        ctx.restore();
    }

    function drawRangeIntervalPill(ctx, area, midX, topY, isUp, pctText, deltaText, col) {
        ctx.save();
        const fontMain = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        const fontSub = '500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.font = fontMain;
        const wPct = ctx.measureText(pctText).width;
        ctx.font = fontSub;
        const wDelta = deltaText ? ctx.measureText(deltaText).width : 0;

        const padX = 10;
        const arrowW = 11;
        const gap = deltaText ? 7 : 0;
        const pillW = Math.ceil(padX * 2 + arrowW + wPct + gap + wDelta);
        const pillH = 24;

        const pillX = Math.max(area.left, Math.min(area.right - pillW, midX - pillW * 0.5));
        const pillY = Math.max(area.top + 2, Math.min(area.bottom - pillH - 6, topY - pillH - 14));
        const midY = pillY + pillH * 0.5;

        drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 7.5);
        ctx.fillStyle = '#0B0B0D';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 極簡斜角方向箭頭（100% 對齊新版畫面設計.html 6647-6649）
        ctx.beginPath();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const ax = pillX + padX;
        if (isUp) {
            ctx.moveTo(ax, midY + 2.4);
            ctx.lineTo(ax + 5, midY - 2.4);
            ctx.moveTo(ax + 1.7, midY - 2.4);
            ctx.lineTo(ax + 5, midY - 2.4);
            ctx.lineTo(ax + 5, midY + 0.9);
        } else {
            ctx.moveTo(ax, midY - 2.4);
            ctx.lineTo(ax + 5, midY + 2.4);
            ctx.moveTo(ax + 1.7, midY + 2.4);
            ctx.lineTo(ax + 5, midY + 2.4);
            ctx.lineTo(ax + 5, midY - 0.9);
        }
        ctx.stroke();

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.font = fontMain;
        ctx.fillStyle = col;
        ctx.fillText(pctText, pillX + padX + arrowW, midY + 0.5);

        if (deltaText) {
            ctx.font = fontSub;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
            ctx.fillText(deltaText, pillX + padX + arrowW + wPct + gap, midY + 0.5);
        }
        ctx.restore();
    }

    const minimalistChartChromePlugin = {
        id: 'minimalistChartChromePlugin',
        afterInit(chart) {
            bindMinimalistInspectEvents(chart);
        },
        beforeDatasetsDraw(chart) {
            bindMinimalistInspectEvents(chart);
            if (!chart || !chart.canvas) return;
            const id = chart.canvas.id;
            if (id !== 'navChart' && id !== 'mobileStockChart') return;
            const area = chart.chartArea;
            if (!area || area.right <= area.left || area.bottom <= area.top) return;
            const ctx = chart.ctx;
            const h = area.bottom - area.top;
            const w = area.right - area.left;

            ctx.save();
            // 1. 三條極簡虛線水平參考線 + 右緣 8px 銳利短刻度（僅主圖表）
            if (id === 'navChart') {
                const yFracs = [0.20, 0.50, 0.80];
                ctx.lineCap = 'round';
                for (const frac of yFracs) {
                    const gy = Math.round(area.top + h * frac) + 0.5;
                    ctx.beginPath();
                    ctx.setLineDash([2, 5]);
                    ctx.moveTo(area.left, gy);
                    ctx.lineTo(area.right, gy);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
                    ctx.lineWidth = 0.75;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.setLineDash([]);
                    ctx.moveTo(Math.max(area.left, area.right - 8), gy);
                    ctx.lineTo(area.right, gy);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }

                // 2. 底部基準線 + 五個均分向下 4.5px 短刻度
                const baseY = Math.round(area.bottom) + 0.5;
                ctx.beginPath();
                ctx.setLineDash([]);
                ctx.moveTo(area.left, baseY);
                ctx.lineTo(area.right, baseY);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
                ctx.lineWidth = 0.85;
                ctx.stroke();

                ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
                ctx.lineWidth = 0.95;
                for (let i = 0; i < 5; i++) {
                    const tx = area.left + w * (0.08 + i * 0.21);
                    ctx.beginPath();
                    ctx.moveTo(tx, baseY);
                    ctx.lineTo(tx, baseY + 4.5);
                    ctx.stroke();
                }
            }

            // 3. 雙指／區間選取時之極淡染色區間底帶（opacity 0.055）
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === id && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) {
                const xScale = chart.scales && chart.scales.x;
                if (xScale) {
                    const p1 = xScale.getPixelForValue(chartIntervalSel.i1);
                    const p2 = xScale.getPixelForValue(chartIntervalSel.i2);
                    if (isFinite(p1) && isFinite(p2)) {
                        const xL = Math.max(area.left, Math.min(p1, p2));
                        const xR = Math.min(area.right, Math.max(p1, p2));
                        const slabCol = chartIntervalSel._lastIntervalColor || '#34D399';
                        ctx.fillStyle = slabCol;
                        ctx.globalAlpha = 0.055;
                        ctx.fillRect(xL, area.top, Math.max(2, xR - xL), h);
                    }
                }
            }
            ctx.restore();
        },
        afterDatasetsDraw(chart) {
            if (!chart || !chart.canvas) return;
            const id = chart.canvas.id;
            if (id !== 'navChart' && id !== 'mobileStockChart') return;
            const area = chart.chartArea;
            if (!area || area.right <= area.left || area.bottom <= area.top) return;
            const ctx = chart.ctx;
            const xScale = chart.scales && chart.scales.x;
            const yScale = chart.scales && chart.scales.y;
            const primaryDs = getPrimaryDataset(chart);
            if (!xScale || !yScale || !primaryDs || !Array.isArray(primaryDs.data)) return;

            const rootStyle = getComputedStyle(document.documentElement);
            const upHex = rootStyle.getPropertyValue('--color-up').trim() || '#34D399';
            const downHex = rootStyle.getPropertyValue('--color-down').trim() || '#F87171';

            // A. 雙指／空白鍵／Shift+拖曳 區間選取：兩條極簡虛線垂線 + 兩顆雙圈節點 + 頂部極簡浮動方框
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === id && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) {
                const loIdx = Math.min(chartIntervalSel.i1, chartIntervalSel.i2);
                const hiIdx = Math.max(chartIntervalSel.i1, chartIntervalSel.i2);
                const raw1 = primaryDs.data[loIdx];
                const raw2 = primaryDs.data[hiIdx];
                const v1 = Array.isArray(raw1) ? raw1[0] : raw1;
                const v2 = Array.isArray(raw2) ? raw2[1] : raw2;
                if (v1 === null || v1 === undefined || !isFinite(v1) || v2 === null || v2 === undefined || !isFinite(v2)) return;

                const px1 = xScale.getPixelForValue(loIdx);
                const py1 = yScale.getPixelForValue(Array.isArray(raw1) ? raw1[1] : v1);
                const px2 = xScale.getPixelForValue(hiIdx);
                const py2 = yScale.getPixelForValue(v2);
                if (!isFinite(px1) || !isFinite(py1) || !isFinite(px2) || !isFinite(py2)) return;

                const delta = v2 - v1;
                const pct = v1 !== 0 ? (delta / Math.abs(v1)) * 100 : 0;
                const isUp = delta >= 0;
                const col = isUp ? upHex : downHex;
                chartIntervalSel._lastIntervalColor = col;

                ctx.save();
                for (const [px, py] of [[px1, py1], [px2, py2]]) {
                    ctx.beginPath();
                    ctx.setLineDash([2.5, 3.5]);
                    ctx.moveTo(px, Math.min(area.bottom, py + 4));
                    ctx.lineTo(px, area.bottom);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.setLineDash([]);
                    drawDoubleRingDot(ctx, px, py, col);
                }
                ctx.restore();

                const isNavMode = id === 'navChart' && typeof desktopChartMode !== 'undefined' && desktopChartMode === 'NAV';
                const pctText = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
                const deltaText = isNavMode
                    ? `${delta >= 0 ? '+' : '-'}$${Math.abs(Math.round(delta)).toLocaleString()}`
                    : `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`;
                drawRangeIntervalPill(ctx, area, (px1 + px2) * 0.5, Math.min(py1, py2), isUp, pctText, deltaText, col);
                return;
            }

            // B. 單指／滑鼠按住檢視（待機 100% 乾淨；按住立即顯示虛線垂線＋雙圈節點＋極簡浮動方框）
            if (!chart._isPointerHolding) return;
            const idx = (typeof chart._inspectIdx === 'number' && chart._inspectIdx >= 0 && chart._inspectIdx < primaryDs.data.length)
                ? chart._inspectIdx
                : null;
            if (idx === null) return;

            const raw = primaryDs.data[idx];
            const isCandle = primaryDs.label === 'Body' && Array.isArray(raw);
            const val = isCandle ? raw[1] : raw;
            if (val === null || val === undefined || !isFinite(val)) return;

            const px = xScale.getPixelForValue(idx);
            const py = yScale.getPixelForValue(val);
            if (!isFinite(px) || !isFinite(py)) return;

            let col = upHex;
            let anchorTopY = py;
            let primaryText = '';
            let subText = (chart.data.labels && chart.data.labels[idx]) ? String(chart.data.labels[idx]) : '';
            let extraLine = '';

            if (isCandle) {
                const ohlc = (typeof stockHistData !== 'undefined' && stockHistData && stockHistData.ohlc) ? stockHistData.ohlc[idx] : null;
                const isUpBar = ohlc ? (ohlc.c >= ohlc.o) : (raw[1] >= raw[0]);
                col = isUpBar ? upHex : downHex;
                if (ohlc) {
                    const hPix = yScale.getPixelForValue(ohlc.h);
                    if (isFinite(hPix)) anchorTopY = Math.min(py, hPix);
                    primaryText = `$${ohlc.c.toFixed(2)}`;
                    extraLine = `開 ${ohlc.o.toFixed(2)}  高 ${ohlc.h.toFixed(2)}  低 ${ohlc.l.toFixed(2)}`;
                } else {
                    primaryText = `$${val.toFixed(2)}`;
                }
            } else if (primaryDs.label === 'NAV_PCT') {
                col = typeof primaryDs.borderColor === 'string' ? primaryDs.borderColor : (val >= 0 ? upHex : downHex);
                primaryText = `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
                const benchDs = (chart.data.datasets || []).find(d => d && d.label === 'BENCH_PCT');
                const bv = benchDs && Array.isArray(benchDs.data) ? benchDs.data[idx] : null;
                if (bv !== null && bv !== undefined && isFinite(bv)) {
                    extraLine = `基準 ${bv >= 0 ? '+' : ''}${bv.toFixed(2)}%`;
                }
            } else if (id === 'navChart' && typeof desktopChartMode !== 'undefined' && desktopChartMode === 'NAV') {
                col = typeof primaryDs.borderColor === 'string' ? primaryDs.borderColor : upHex;
                primaryText = `$${Math.floor(val).toLocaleString()}`;
            } else {
                col = typeof primaryDs.borderColor === 'string' ? primaryDs.borderColor : upHex;
                primaryText = `$${val.toFixed(2)}`;
            }

            // 若該節點有歷史買賣點標記，於副列補充買賣明細
            if (!extraLine && typeof chartTradeMarkerInfo !== 'undefined' && chartTradeMarkerInfo && chartTradeMarkerInfo[idx]) {
                const info = chartTradeMarkerInfo[idx];
                if (info.buys && info.buys.length) {
                    const r = info.buys[0];
                    extraLine = `▲ 買 $${r.price.toFixed(2)} × ${r.shares}`;
                } else if (info.sells && info.sells.length) {
                    const r = info.sells[0];
                    extraLine = `▼ 賣 $${r.price.toFixed(2)} × ${r.shares}`;
                }
            }

            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([2.5, 3.5]);
            ctx.moveTo(px, Math.min(area.bottom, py + 4));
            ctx.lineTo(px, area.bottom);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.setLineDash([]);
            drawDoubleRingDot(ctx, px, py, col);
            ctx.restore();

            drawSingleInspectPill(ctx, area, px, anchorTopY, primaryText, subText, col, extraLine);
        }
    };
    Chart.register(minimalistChartChromePlugin);

    const smoothCrosshairPlugin = {
        id: 'smoothCrosshairPlugin',
        afterDraw(chart) {
            if (chart && chart.canvas && (chart.canvas.id === 'navChart' || chart.canvas.id === 'mobileStockChart')) return;
            const toggle = document.getElementById("cfg-crosshair-show"); if (!toggle || !toggle.checked) return;
            const activeElements = chart.getActiveElements(); let targetX = null; let activeColor = null;
            if (activeElements.length > 0 && chart._isPointerHolding) { 
                const el0 = activeElements[0].element;
                if (el0 && !el0.skip && typeof el0.x === 'number' && !isNaN(el0.x) && typeof el0.y === 'number' && !isNaN(el0.y)) {
                    targetX = el0.x; 
                    let cObj = chart.data.datasets[activeElements[0].datasetIndex].borderColor; 
                    activeColor = Array.isArray(cObj) ? (cObj[activeElements[0].index] || cObj[0]) : cObj;
                    chart._crosshairTargetOpacity = 1; 
                } else {
                    chart._crosshairTargetOpacity = 0;
                }
            } else { chart._crosshairTargetOpacity = 0; }
            if (chart._crosshairX === undefined) chart._crosshairX = targetX; if (chart._crosshairOpacity === undefined) chart._crosshairOpacity = 0;
            if (targetX !== null && chart._crosshairX === null) chart._crosshairX = targetX; else if (targetX !== null) chart._crosshairX += (targetX - chart._crosshairX) * 0.25;
            chart._crosshairOpacity += (chart._crosshairTargetOpacity - chart._crosshairOpacity) * 0.2;
            if (chart._crosshairOpacity > 0.01 && chart._crosshairX !== null) {
                const ctx = chart.ctx; ctx.save(); ctx.beginPath(); ctx.moveTo(chart._crosshairX, chart.chartArea.top); ctx.lineTo(chart._crosshairX, chart.chartArea.bottom); ctx.lineWidth = 1; ctx.strokeStyle = activeColor || '#fff'; ctx.globalAlpha = chart._crosshairOpacity * 0.8; ctx.stroke(); ctx.restore();
                if (Math.abs(chart._crosshairX - targetX) > 0.5 || Math.abs(chart._crosshairOpacity - chart._crosshairTargetOpacity) > 0.05) { requestAnimationFrame(() => chart.draw()); }
            }
        }
    };
    Chart.register(smoothCrosshairPlugin);
