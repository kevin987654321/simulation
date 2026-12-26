// AcornTrade｜Chart.js 外掛：按住預覽、新版極簡圖表網格與單雙指檢視覆蓋層、平滑十字線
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

    // 🎨 新版主頁圖表極簡網格、底線五刻度、以及單指／雙指虛線垂線＋雙圈焦點點（100% 對齊「新版畫面設計.html」）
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

    const minimalistChartChromePlugin = {
        id: 'minimalistChartChromePlugin',
        beforeDatasetsDraw(chart) {
            if (!chart || !chart.canvas || chart.canvas.id !== 'navChart') return;
            const area = chart.chartArea;
            if (!area || area.right <= area.left || area.bottom <= area.top) return;
            const ctx = chart.ctx;
            const h = area.bottom - area.top;
            const w = area.right - area.left;

            ctx.save();
            // 1. 三條極簡虛線水平參考線 + 右緣 8px 銳利短刻度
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

            // 3. 雙指／區間選取時之極淡染色區間底帶（opacity 0.055）
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === 'navChart' && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) {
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
            if (!chart || !chart.canvas || chart.canvas.id !== 'navChart') return;
            const area = chart.chartArea;
            if (!area || area.right <= area.left || area.bottom <= area.top) return;
            const ctx = chart.ctx;

            // A. 雙指／區間選取：兩條極簡虛線垂線 + 兩顆雙圈焦點點
            if (typeof chartIntervalSel !== 'undefined' && chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === 'navChart' && chartIntervalSel.i1 !== null && chartIntervalSel.i2 !== null) {
                const xScale = chart.scales && chart.scales.x;
                const yScale = chart.scales && chart.scales.y;
                const primaryDs = (chart.data.datasets || []).find(ds => ds && ds.label !== 'MA' && ds.label !== 'Wick' && ds.label !== 'BuyMarker' && ds.label !== 'SellMarker');
                if (xScale && yScale && primaryDs && Array.isArray(primaryDs.data)) {
                    const col = chartIntervalSel._lastIntervalColor || (typeof primaryDs.borderColor === 'string' ? primaryDs.borderColor : '#34D399');
                    const indices = [chartIntervalSel.i1, chartIntervalSel.i2];
                    ctx.save();
                    for (const idx of indices) {
                        const raw = primaryDs.data[idx];
                        const val = Array.isArray(raw) ? raw[1] : raw;
                        if (val === null || val === undefined || !isFinite(val)) continue;
                        const px = xScale.getPixelForValue(idx);
                        const py = yScale.getPixelForValue(val);
                        if (!isFinite(px) || !isFinite(py)) continue;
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
                }
                return;
            }

            // B. 單指按住檢視（待機零干擾；僅按住時繪製虛線垂線＋雙圈焦點點）
            if (!chart._isPointerHolding) return;
            const toggle = document.getElementById('cfg-crosshair-show');
            if (toggle && !toggle.checked) return;

            const activeElements = chart.getActiveElements();
            if (!activeElements || !activeElements.length) return;
            const picked = activeElements.find(ae => {
                const ds = chart.data.datasets[ae.datasetIndex];
                return ds && ds.label !== 'MA' && ds.label !== 'Wick' && ds.label !== 'BuyMarker' && ds.label !== 'SellMarker';
            }) || activeElements[0];
            const el = picked && picked.element;
            if (!el || el.skip || typeof el.x !== 'number' || !isFinite(el.x) || typeof el.y !== 'number' || !isFinite(el.y)) return;

            const ds = chart.data.datasets[picked.datasetIndex];
            const cObj = ds && ds.borderColor;
            const col = Array.isArray(cObj) ? (cObj[picked.index] || cObj[0] || '#34D399') : (cObj || '#34D399');

            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([2.5, 3.5]);
            ctx.moveTo(el.x, Math.min(area.bottom, el.y + 4));
            ctx.lineTo(el.x, area.bottom);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.setLineDash([]);
            drawDoubleRingDot(ctx, el.x, el.y, col);
            ctx.restore();
        }
    };
    Chart.register(minimalistChartChromePlugin);

    const smoothCrosshairPlugin = {
        id: 'smoothCrosshairPlugin',
        afterDraw(chart) {
            if (chart && chart.canvas && chart.canvas.id === 'navChart') return; // 主圖表改由 minimalistChartChromePlugin 繪製新版虛線垂線＋雙圈焦點點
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
