// AcornTrade｜Chart.js 外掛：按住預覽、平滑十字線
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

    const smoothCrosshairPlugin = {
        id: 'smoothCrosshairPlugin',
        afterDraw(chart) {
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
