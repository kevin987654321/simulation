// AcornTrade｜新版小山豬圖表物理互動引擎（100% 移植自「新版畫面設計.html」6.2 節）
// 支援：
// 1. 切換圖表（個人資產曲線 NAV ↔ 個股走勢）與切換圖表類型（折線 ↔ K線）：
//    小山豬自即時前蹄射出虛線繩 → 甩飛舊圖表卡（含疊卡底層浮升）→ 折線以精準三次貝茲弧線（de Casteljau 細分，全程無直線折角與形變位移）織出並帶延遲均線，或跳頂迷你 K 線盒震落精準對位 K 線棒。
// 2. 切換時間區間（1D / 1W / 1M / 3M / 1Y / All）：
//    放大區間：繩套最右節點往左推縮現有走勢，再向右精準續畫貝茲弧線（或彈入新 K 線棒）；
//    縮小區間：繩套截斷節點邊擦除右段邊向右拉展填滿圖表。
// 3. 同步擷取未縮放真實畫布座標與 Y/X 數值軸刻度標籤，確保轉場過程與結束瞬間 0px 位移、0 形變。
// 4. 同步驅動場景小山豬（BoarScene）與頂端小山豬（MobileHeaderBoar）的肢體動作覆寫。

(function initBoarChartFX() {
    'use strict';

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const invLerp = (a, b, t) => clamp01((t - a) / (b - a));
    const lerp = (a, b, u) => a + (b - a) * u;
    const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2) : '0');

    const easeOutCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
    const easeInQuad = (u) => clamp01(u) * clamp01(u);
    const easeOutQuad = (u) => 1 - (1 - clamp01(u)) * (1 - clamp01(u));
    const easeInOutCubic = (u) => {
        u = clamp01(u);
        return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    };
    const easeOutBack = (u, s = 1.6) => {
        u = clamp01(u);
        return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
    };
    const easeOutExpo = (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(u)));
    const bell = (u) => Math.sin(Math.PI * clamp01(u));

    const RANGE_ORDER = ['1D', '5D', '1W', '1M', '3M', '6M', '1Y', '2Y', '5Y', 'All'];
    const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

    let overlaySvg = null;
    let activeTrans = null;
    let rafId = null;
    let lastTs = 0;

    function ensureOverlaySvg() {
        if (overlaySvg && overlaySvg.isConnected) return overlaySvg;
        let el = document.getElementById('boar-chart-fx-overlay');
        if (!el) {
            el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            el.id = 'boar-chart-fx-overlay';
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9500;overflow:visible;display:none;';
            document.body.appendChild(el);
        }
        overlaySvg = el;
        return el;
    }

    function getThemeColors() {
        const rs = getComputedStyle(document.documentElement);
        return {
            ink: '#FFFFFF',
            cardBg: '#0A0A0C',
            hairline: 'rgba(255, 255, 255, 0.14)',
            up: rs.getPropertyValue('--color-up').trim() || '#34D399',
            down: rs.getPropertyValue('--color-down').trim() || '#F87171'
        };
    }

    // 同步讀取未受 scale transform 影響的真實 1:1 螢幕像素框（避免轉場中途 onNavChartUpdated 量到 0.968 倍縮小座標）
    function getUntransformedRects() {
        const container = document.getElementById('chart-container');
        const canvas = document.getElementById('navChart');
        if (!container && !canvas) return { cardRect: null, canvasRect: null };
        const prevTransform = container ? container.style.transform : '';
        if (container && prevTransform) container.style.transform = 'none';
        const cRect = container ? container.getBoundingClientRect() : null;
        const cvRect = canvas ? canvas.getBoundingClientRect() : null;
        if (container && prevTransform) container.style.transform = prevTransform;
        return { cardRect: cRect, canvasRect: cvRect };
    }

    function getChartContainerRect() {
        const { cardRect: r } = getUntransformedRects();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        return {
            x: r.left,
            y: r.top,
            w: r.width,
            h: r.height,
            cx: r.left + r.width * 0.5,
            cy: r.top + r.height * 0.5,
            rx: 18
        };
    }

    function getPlotViewportRect() {
        if (typeof navChart === 'undefined' || !navChart) return null;
        const { canvasRect: r } = getUntransformedRects();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        const area = navChart.chartArea;
        if (area && area.right > area.left && area.bottom > area.top) {
            return {
                x0: r.left + area.left,
                x1: r.left + area.right,
                w: area.right - area.left,
                y0: r.top + area.top,
                y1: r.top + area.bottom,
                baseY: Math.round(r.top + area.bottom) + 0.5,
                canvasLeft: r.left,
                canvasTop: r.top,
                canvasW: r.width,
                canvasH: r.height
            };
        }
        return {
            x0: r.left + 8,
            x1: r.right - 8,
            w: Math.max(20, r.width - 16),
            y0: r.top + 12,
            y1: r.bottom - 12,
            baseY: Math.round(r.bottom - 12) + 0.5,
            canvasLeft: r.left,
            canvasTop: r.top,
            canvasW: r.width,
            canvasH: r.height
        };
    }

    // 精準鎖定即時小山豬前蹄座標（優先互動場景，其次手機頂端列，若皆隱藏則退回圖表卡右上角）
    function getLiveBoarRopeAnchor() {
        if (window.BoarScene && typeof window.BoarScene.getFrontFootViewport === 'function') {
            const sf = window.BoarScene.getFrontFootViewport();
            if (sf) return sf;
        }
        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.getFrontFootViewport === 'function') {
            const hf = window.MobileHeaderBoar.getFrontFootViewport();
            if (hf) return hf;
        }
        const cr = getChartContainerRect();
        const fx = cr ? (cr.x + cr.w - 36) : window.innerWidth - 40;
        const fy = cr ? Math.max(28, cr.y - 38) : 90;
        return { zone: 'none', boarX: fx, boarY: fy, facing: 1, sx: fx - 4, sy: fy, scale: 1 };
    }

    // -------------------------------------------------------------------------
    // 精準三次貝茲曲線擷取與 de Casteljau 細分引擎（100% 吻合 Chart.js 實繪弧線）
    // -------------------------------------------------------------------------
    function computeChartJsSplineControlPoints(nodes, tension, plot) {
        const n = nodes.length;
        if (n < 2) return;
        const t = typeof tension === 'number' && tension > 0 ? tension : 0;
        for (let i = 0; i < n; i++) {
            const curr = nodes[i];
            if (t <= 0 || i === 0 || i === n - 1) {
                curr.cp1x = curr.x;
                curr.cp1y = curr.y;
                curr.cp2x = curr.x;
                curr.cp2y = curr.y;
                continue;
            }
            const prev = nodes[i - 1];
            const next = nodes[i + 1];
            const d01 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
            const d12 = Math.hypot(next.x - curr.x, next.y - curr.y);
            const denom = d01 + d12;
            const s01 = denom > 0 ? d01 / denom : 0;
            const s12 = denom > 0 ? d12 / denom : 0;
            const fa = t * s01;
            const fb = t * s12;
            curr.cp1x = clamp(curr.x - fa * (next.x - prev.x), plot.x0, plot.x1);
            curr.cp1y = clamp(curr.y - fa * (next.y - prev.y), plot.y0, plot.y1);
            curr.cp2x = clamp(curr.x + fb * (next.x - prev.x), plot.x0, plot.x1);
            curr.cp2y = clamp(curr.y + fb * (next.y - prev.y), plot.y0, plot.y1);
        }
    }

    function buildCurveFromNodes(nodes) {
        if (!nodes || nodes.length < 2) return null;
        const firstX = nodes[0].x;
        const lastX = nodes[nodes.length - 1].x;
        const spanX = lastX - firstX;
        const segCount = nodes.length - 1;
        const segments = [];
        for (let i = 0; i < segCount; i++) {
            const a = nodes[i];
            const b = nodes[i + 1];
            const u0 = spanX > 0.001 ? clamp01((a.x - firstX) / spanX) : (i / segCount);
            const u1 = spanX > 0.001 ? clamp01((b.x - firstX) / spanX) : ((i + 1) / segCount);
            segments.push({
                x0: a.x, y0: a.y,
                x1: Number.isFinite(a.cp2x) ? a.cp2x : a.x,
                y1: Number.isFinite(a.cp2y) ? a.cp2y : a.y,
                x2: Number.isFinite(b.cp1x) ? b.cp1x : b.x,
                y2: Number.isFinite(b.cp1y) ? b.cp1y : b.y,
                x3: b.x, y3: b.y,
                v0: a.v, v1: b.v,
                u0, u1
            });
        }
        return {
            nodes,
            segments,
            startX: firstX,
            endX: lastX,
            startY: nodes[0].y,
            endY: nodes[nodes.length - 1].y
        };
    }

    function extractLineDatasetCurve(ds, dsIdx, xScale, yScale, plot) {
        if (!ds || !Array.isArray(ds.data) || !xScale || !yScale) return null;
        const meta = navChart.getDatasetMeta(dsIdx);
        if (meta && meta.dataset && typeof meta.dataset.updateControlPoints === 'function' && navChart.chartArea) {
            try { meta.dataset.updateControlPoints(navChart.chartArea); } catch (e) {}
        }

        const rawData = ds.data;
        const visibleMin = typeof xScale.min === 'number' ? Math.max(0, Math.floor(xScale.min)) : 0;
        const visibleMax = typeof xScale.max === 'number' ? Math.min(rawData.length - 1, Math.ceil(xScale.max)) : rawData.length - 1;
        const nodes = [];
        let allHaveExactCps = true;

        for (let i = visibleMin; i <= visibleMax; i++) {
            const v = rawData[i];
            if (v === null || v === undefined || !isFinite(v)) continue;
            const px = plot.canvasLeft + xScale.getPixelForValue(i);
            const py = plot.canvasTop + yScale.getPixelForValue(v);
            if (!isFinite(px) || !isFinite(py)) continue;

            const el = meta && meta.data && meta.data[i];
            let cp1x = NaN, cp1y = NaN, cp2x = NaN, cp2y = NaN;
            if (el && isFinite(el.x) && isFinite(el.y) &&
                Math.abs((plot.canvasLeft + el.x) - px) < 1.5 &&
                Math.abs((plot.canvasTop + el.y) - py) < 1.5 &&
                isFinite(el.cp1x) && isFinite(el.cp1y) && isFinite(el.cp2x) && isFinite(el.cp2y)) {
                cp1x = plot.canvasLeft + el.cp1x;
                cp1y = plot.canvasTop + el.cp1y;
                cp2x = plot.canvasLeft + el.cp2x;
                cp2y = plot.canvasTop + el.cp2y;
            } else {
                allHaveExactCps = false;
            }
            nodes.push({ i, x: px, y: py, v, cp1x, cp1y, cp2x, cp2y });
        }

        if (nodes.length < 2) return null;
        if (!allHaveExactCps) {
            const tension = typeof ds.tension === 'number' ? ds.tension : (typeof ds.lineTension === 'number' ? ds.lineTension : 0);
            computeChartJsSplineControlPoints(nodes, tension, plot);
        }
        return buildCurveFromNodes(nodes);
    }

    function evalCubicSeg(seg, s) {
        const omt = 1 - s;
        const omt2 = omt * omt;
        const s2 = s * s;
        return {
            x: omt2 * omt * seg.x0 + 3 * omt2 * s * seg.x1 + 3 * omt * s2 * seg.x2 + s2 * s * seg.x3,
            y: omt2 * omt * seg.y0 + 3 * omt2 * s * seg.y1 + 3 * omt * s2 * seg.y2 + s2 * s * seg.y3,
            v: lerp(seg.v0, seg.v1, s)
        };
    }

    function splitCubicAt(seg, s) {
        const x01 = lerp(seg.x0, seg.x1, s), y01 = lerp(seg.y0, seg.y1, s);
        const x12 = lerp(seg.x1, seg.x2, s), y12 = lerp(seg.y1, seg.y2, s);
        const x23 = lerp(seg.x2, seg.x3, s), y23 = lerp(seg.y2, seg.y3, s);
        const x012 = lerp(x01, x12, s), y012 = lerp(y01, y12, s);
        const x123 = lerp(x12, x23, s), y123 = lerp(y12, y23, s);
        const x0123 = lerp(x012, x123, s), y0123 = lerp(y012, y123, s);
        return {
            left:  { x0: seg.x0, y0: seg.y0, x1: x01, y1: y01, x2: x012, y2: y012, x3: x0123, y3: y0123 },
            right: { x0: x0123, y0: y0123, x1: x123, y1: y123, x2: x23, y2: y23, x3: seg.x3, y3: seg.y3 },
            pt:    { x: x0123, y: y0123 }
        };
    }

    function sampleCurveAtU(curve, rawU) {
        if (!curve || !curve.segments || !curve.segments.length) return { x: 0, y: 0, v: 0 };
        const u = clamp01(rawU);
        const segs = curve.segments;
        if (u <= 0) return { x: segs[0].x0, y: segs[0].y0, v: segs[0].v0 };
        if (u >= 1) {
            const last = segs[segs.length - 1];
            return { x: last.x3, y: last.y3, v: last.v1 };
        }
        // 二分搜尋對應線段
        let lo = 0, hi = segs.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (segs[mid].u1 < u) lo = mid + 1;
            else hi = mid;
        }
        const seg = segs[lo];
        const span = seg.u1 - seg.u0;
        const s = span > 1e-6 ? clamp01((u - seg.u0) / span) : 0;
        return evalCubicSeg(seg, s);
    }

    // 使用精準 de Casteljau 三次貝茲細分輸出任意子區段 [uStart, uEnd] 之純 SVG 弧線路徑（零折線近似）
    function buildSubBezierPath(curve, rawStart, rawEnd) {
        if (!curve || !curve.segments || !curve.segments.length) return null;
        const uStart = clamp01(Math.min(rawStart, rawEnd));
        const uEnd = clamp01(Math.max(rawStart, rawEnd));
        if (uEnd - uStart < 1e-5) return null;

        const outSegs = [];
        for (let i = 0; i < curve.segments.length; i++) {
            const seg = curve.segments[i];
            if (seg.u1 <= uStart) continue;
            if (seg.u0 >= uEnd) break;

            const span = seg.u1 - seg.u0;
            const s0 = span > 1e-6 ? clamp01((uStart - seg.u0) / span) : 0;
            const s1 = span > 1e-6 ? clamp01((uEnd - seg.u0) / span) : 1;
            if (s1 - s0 < 1e-5) continue;

            let sub = seg;
            if (s0 > 1e-5) {
                sub = splitCubicAt(sub, s0).right;
                const remS1 = clamp01((s1 - s0) / Math.max(1e-6, 1 - s0));
                if (remS1 < 1 - 1e-5) sub = splitCubicAt(sub, remS1).left;
            } else if (s1 < 1 - 1e-5) {
                sub = splitCubicAt(sub, s1).left;
            }
            outSegs.push(sub);
        }

        if (!outSegs.length) return null;
        let d = `M ${fmt(outSegs[0].x0)} ${fmt(outSegs[0].y0)}`;
        for (let i = 0; i < outSegs.length; i++) {
            const sg = outSegs[i];
            d += ` C ${fmt(sg.x1)} ${fmt(sg.y1)}, ${fmt(sg.x2)} ${fmt(sg.y2)}, ${fmt(sg.x3)} ${fmt(sg.y3)}`;
        }
        const first = outSegs[0];
        const last = outSegs[outSegs.length - 1];
        return {
            d,
            startPt: { x: first.x0, y: first.y0 },
            endPt: { x: last.x3, y: last.y3 }
        };
    }

    function pointsToPath(pts) {
        if (!pts || pts.length === 0) return '';
        if (pts.length === 1) return `M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`;
        return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`).join(' ');
    }

    // 從目前真實 navChart 擷取精準三次貝茲曲線、均線曲線、對標曲線、K 線棒陣列、數值軸/時間軸刻度與畫布快照
    function captureLiveNavPlotGeometry() {
        const plot = getPlotViewportRect();
        const theme = getThemeColors();
        if (!plot || typeof navChart === 'undefined' || !navChart) return null;

        const datasets = (navChart.data && navChart.data.datasets) || [];
        const xScale = navChart.scales && navChart.scales.x;
        const yScale = navChart.scales && navChart.scales.y;
        const bodyIdx = datasets.findIndex((d) => d && d.label === 'Body');
        const bodyDs = bodyIdx >= 0 ? datasets[bodyIdx] : null;
        const wickDs = datasets.find((d) => d && d.label === 'Wick');
        const maIdx = datasets.findIndex((d) => d && d.label === 'MA');
        const maDs = maIdx >= 0 ? datasets[maIdx] : null;
        const benchIdx = datasets.findIndex((d) => d && d.label === 'BENCH_PCT');
        const benchDs = benchIdx >= 0 ? datasets[benchIdx] : null;
        const lineIdx = datasets.findIndex((d) => d && (d.label === 'NAV' || d.label === 'Stock' || d.label === 'NAV_PCT'));
        const lineDs = lineIdx >= 0 ? datasets[lineIdx] : null;

        let curve = null;
        let refCurve = null;
        let benchCurve = null;
        let candles = null;
        let view = 'line';
        let trendCol = theme.up;
        let isUp = true;
        let areaTopAlpha = 0.22;

        if (bodyDs && Array.isArray(bodyDs.data) && xScale && yScale) {
            view = 'kline';
            candles = [];
            const meta = navChart.getDatasetMeta(bodyIdx);
            const total = bodyDs.data.length;
            const visibleMin = typeof xScale.min === 'number' ? Math.max(0, Math.floor(xScale.min)) : 0;
            const visibleMax = typeof xScale.max === 'number' ? Math.min(total - 1, Math.ceil(xScale.max)) : total - 1;
            const spanCount = Math.max(1, visibleMax - visibleMin + 1);
            const fallbackBarW = clamp((plot.w / spanCount) * 0.62, 2.6, 10.5);
            const wickW = total > 180 ? 1 : 1.5;
            const closeNodes = [];

            for (let i = visibleMin; i <= visibleMax; i++) {
                const pair = bodyDs.data[i];
                if (!Array.isArray(pair) || pair[0] == null || pair[1] == null) continue;
                const o = pair[0], c = pair[1];
                const wp = wickDs && Array.isArray(wickDs.data) ? wickDs.data[i] : null;
                const l = (Array.isArray(wp) && wp[0] != null) ? wp[0] : Math.min(o, c);
                const h = (Array.isArray(wp) && wp[1] != null) ? wp[1] : Math.max(o, c);

                // 一律使用 xScale.getPixelForValue(i) 取得最終精準座標，絕不讀取 Chart.js 過渡殘影 el.x
                const cx = plot.canvasLeft + xScale.getPixelForValue(i);
                if (!isFinite(cx) || cx < plot.x0 - 8 || cx > plot.x1 + 8) continue;

                const oY = plot.canvasTop + yScale.getPixelForValue(o);
                const cY = plot.canvasTop + yScale.getPixelForValue(c);
                const hY = plot.canvasTop + yScale.getPixelForValue(h);
                const lY = plot.canvasTop + yScale.getPixelForValue(l);
                if (!isFinite(oY) || !isFinite(cY) || !isFinite(hY) || !isFinite(lY)) continue;

                const el = meta && meta.data && meta.data[i];
                const barW = (el && isFinite(el.width) && el.width > 0.5) ? el.width : fallbackBarW;
                const upBar = c >= o;
                candles.push({ i, cx, oY, cY, hY, lY, isUp: upBar, barW, wickW });
                closeNodes.push({ i, x: cx, y: cY, v: c, cp1x: cx, cp1y: cY, cp2x: cx, cp2y: cY });
            }
            if (closeNodes.length >= 2) {
                isUp = closeNodes[closeNodes.length - 1].v >= closeNodes[0].v;
                trendCol = isUp ? theme.up : theme.down;
                curve = buildCurveFromNodes(closeNodes);
            }
        } else if (lineDs && Array.isArray(lineDs.data) && xScale && yScale) {
            view = 'line';
            curve = extractLineDatasetCurve(lineDs, lineIdx, xScale, yScale, plot);
            if (curve && curve.nodes.length >= 2) {
                isUp = curve.nodes[curve.nodes.length - 1].v >= curve.nodes[0].v;
            }
            trendCol = typeof lineDs.borderColor === 'string' ? lineDs.borderColor : (isUp ? theme.up : theme.down);
            areaTopAlpha = lineDs.label === 'NAV_PCT' ? 0.18 : 0.22;

            if (maDs) {
                refCurve = extractLineDatasetCurve(maDs, maIdx, xScale, yScale, plot);
            }
            if (benchDs) {
                benchCurve = extractLineDatasetCurve(benchDs, benchIdx, xScale, yScale, plot);
            }
        }

        if (!curve) {
            const midY = (plot.y0 + plot.y1) * 0.5;
            curve = buildCurveFromNodes([
                { i: 0, x: plot.x0, y: midY, v: 100, cp1x: plot.x0, cp1y: midY, cp2x: plot.x0, cp2y: midY },
                { i: 1, x: plot.x1, y: midY, v: 100, cp1x: plot.x1, cp1y: midY, cp2x: plot.x1, cp2y: midY }
            ]);
        }

        // 擷取精準 Y 數值軸與 X 時間軸刻度（優先直接截取 Chart.js 原畫布挖空繪圖區後的真實像素圖層，確保 0.00px 位移）
        const yTicks = [];
        const yOpt = navChart.options && navChart.options.scales && navChart.options.scales.y;
        const showYTicks = !yOpt || (yOpt.display !== false && (!yOpt.ticks || yOpt.ticks.display !== false));
        if (yScale && showYTicks) {
            const items = Array.isArray(yScale._labelItems) && yScale._labelItems.length ? yScale._labelItems : null;
            if (items) {
                for (const it of items) {
                    const txt = Array.isArray(it.label) ? it.label.join(' ') : String(it.label ?? '');
                    if (!txt || !it.translation) continue;
                    const align = it.options && it.options.textAlign === 'right' ? 'end' : (it.options && it.options.textAlign === 'center' ? 'middle' : 'start');
                    const fontSize = (it.font && it.font.size) || 10;
                    const tx = plot.canvasLeft + it.translation[0];
                    const ty = plot.canvasTop + it.translation[1] + (typeof it.textOffset === 'number' ? it.textOffset : 0);
                    if (isFinite(tx) && isFinite(ty)) yTicks.push({ x: tx, y: ty, text: txt, align, fontSize });
                }
            } else if (Array.isArray(yScale.ticks)) {
                const isRight = yScale.position === 'right';
                const tickLen = (yScale.options && yScale.options.grid && yScale.options.grid.drawTicks !== false) ? (yScale.options.grid.tickLength ?? 8) : 0;
                const pad = (yScale.options && yScale.options.ticks && typeof yScale.options.ticks.padding === 'number') ? yScale.options.ticks.padding : 6;
                const fontSize = (yScale.options && yScale.options.ticks && yScale.options.ticks.font && yScale.options.ticks.font.size) || 10;
                const tx = plot.canvasLeft + (isRight ? (yScale.left + tickLen + pad) : (yScale.right - tickLen - pad));
                const align = isRight ? 'start' : 'end';
                for (let i = 0; i < yScale.ticks.length; i++) {
                    const tk = yScale.ticks[i];
                    if (!tk || tk.label === undefined || tk.label === null || tk.label === '') continue;
                    const ty = plot.canvasTop + yScale.getPixelForTick(i);
                    if (isFinite(ty)) yTicks.push({ x: tx, y: ty, text: String(tk.label), align, fontSize });
                }
            }
        }

        const xTicks = [];
        const xOpt = navChart.options && navChart.options.scales && navChart.options.scales.x;
        const showXTicks = xOpt && xOpt.display !== false && (!xOpt.ticks || xOpt.ticks.display !== false);
        if (xScale && showXTicks) {
            const items = Array.isArray(xScale._labelItems) && xScale._labelItems.length ? xScale._labelItems : null;
            if (items) {
                for (const it of items) {
                    const txt = Array.isArray(it.label) ? it.label.join(' ') : String(it.label ?? '');
                    if (!txt || !it.translation) continue;
                    const fontSize = (it.font && it.font.size) || 10;
                    const tx = plot.canvasLeft + it.translation[0];
                    const ty = plot.canvasTop + it.translation[1] + (typeof it.textOffset === 'number' ? it.textOffset : 0);
                    if (isFinite(tx) && isFinite(ty)) xTicks.push({ x: tx, y: ty, text: txt, fontSize });
                }
            } else if (Array.isArray(xScale.ticks)) {
                const fontSize = (xScale.options && xScale.options.ticks && xScale.options.ticks.font && xScale.options.ticks.font.size) || 10;
                const ty = plot.canvasTop + xScale.top + Math.min(13, Math.max(9, xScale.height * 0.52));
                for (let i = 0; i < xScale.ticks.length; i++) {
                    const tk = xScale.ticks[i];
                    if (!tk || tk.label === undefined || tk.label === null || tk.label === '') continue;
                    const tx = plot.canvasLeft + xScale.getPixelForTick(i);
                    if (isFinite(tx)) xTicks.push({ x: tx, y: ty, text: String(tk.label), fontSize });
                }
            }
        }

        let snapshotUrl = '';
        let axesSnapshotUrl = '';
        try {
            const canvas = document.getElementById('navChart');
            if (canvas && canvas.width > 0 && canvas.height > 0) {
                snapshotUrl = canvas.toDataURL('image/png');
                const area = navChart.chartArea;
                if (area && area.right > area.left && area.bottom > area.top && plot.canvasW > 0 && plot.canvasH > 0) {
                    const off = document.createElement('canvas');
                    off.width = canvas.width;
                    off.height = canvas.height;
                    const octx = off.getContext('2d');
                    if (octx) {
                        octx.drawImage(canvas, 0, 0);
                        const dprX = canvas.width / plot.canvasW;
                        const dprY = canvas.height / plot.canvasH;
                        const clearL = Math.max(0, (area.left - 3) * dprX);
                        const clearR = Math.min(canvas.width, (area.right + 3) * dprX);
                        const clearB = Math.min(canvas.height, (area.bottom + 5.5) * dprY);
                        octx.clearRect(clearL, 0, Math.max(0, clearR - clearL), clearB);
                        axesSnapshotUrl = off.toDataURL('image/png');
                    }
                }
            }
        } catch (e) {}

        const titleEl = document.getElementById('main-chart-title');
        const titleMain = titleEl ? ((titleEl.querySelector('.chart-card-title-main') && titleEl.querySelector('.chart-card-title-main').textContent) || titleEl.textContent || '') : '';
        const titleSub = titleEl ? ((titleEl.querySelector('.chart-card-title-sub') && titleEl.querySelector('.chart-card-title-sub').textContent) || '') : '';

        return {
            view,
            plot,
            curve,
            refCurve,
            benchCurve,
            candles,
            yTicks,
            xTicks,
            axesSnapshotUrl,
            isUp,
            trendCol,
            areaTopAlpha,
            snapshotUrl,
            titleMain: titleMain.trim(),
            titleSub: titleSub.trim()
        };
    }

    function escapeXml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function vfxImpactBurst(cx, cy, u, ink, rays = 5, baseR = 3, maxR = 13) {
        if (u <= 0 || u >= 1) return '';
        const op = u < 0.15 ? u / 0.15 : 1 - easeOutQuad((u - 0.15) / 0.85);
        const r1 = lerp(baseR, maxR, easeOutCubic(u));
        const r2 = lerp(baseR + 3, maxR + 6, easeOutExpo(u));
        if (op <= 0.01) return '';
        let out = `<g stroke="${ink}" stroke-linecap="round" opacity="${fmt(op * 0.92)}">`;
        for (let i = 0; i < rays; i++) {
            const angle = (i / rays) * Math.PI * 2 - 0.45;
            const alt = i % 2 === 0 ? 1 : 0.72;
            const sw = i % 2 === 0 ? 1.5 : 1.05;
            out += `<line stroke-width="${sw}" x1="${fmt(cx + Math.cos(angle) * r1 * alt)}" y1="${fmt(cy + Math.sin(angle) * r1 * alt)}" x2="${fmt(cx + Math.cos(angle) * r2 * alt)}" y2="${fmt(cy + Math.sin(angle) * r2 * alt)}" />`;
        }
        return out + '</g>';
    }

    function getCardWorldPoint(card, cardRect, localX, localY) {
        const dx = localX - cardRect.cx;
        const dy = localY - cardRect.cy;
        const rad = (card.rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return {
            x: card.cx + dx * cos - dy * sin,
            y: card.cy + dx * sin + dy * cos
        };
    }

    function getActiveBoarZone() {
        if (window.BoarScene && typeof window.BoarScene.isInScene === 'function' && window.BoarScene.isInScene() && !document.body.classList.contains('hide-boar-scene')) {
            const svgEl = document.getElementById('boar-scene-svg');
            if (svgEl) {
                const r = svgEl.getBoundingClientRect();
                if (r && r.width > 0 && r.height > 0) return 'scene';
            }
        }
        const headerBtn = document.getElementById('mobile-header-logo-btn');
        if (headerBtn && !headerBtn.classList.contains('boar-away') && !headerBtn.classList.contains('notif-takeover')) {
            const r = headerBtn.getBoundingClientRect();
            if (r && r.width > 0 && r.height > 0) return 'header';
        }
        return 'none';
    }

    // -------------------------------------------------------------------------
    // 小山豬肢體動作覆寫（100% 對應「新版畫面設計.html」getChartBoarMotionOverride）
    // -------------------------------------------------------------------------
    function getBoarMotionOverride(zone) {
        const tr = activeTrans;
        if (!tr) return null;
        if (getActiveBoarZone() !== zone) return null;

        const t = tr.age;
        const out = {
            dx: 0, dy: 0, rot: 0,
            scaleX: 1, scaleY: 1,
            headPitch: 0, snoutWiggle: 0,
            frontLegX: 0, frontLegY: 0,
            backLegX: 0, backLegY: 0,
            backArch: 0, eyeLookY: 0,
            eyeMode: null
        };

        if (tr.kind === 'tf') {
            if (t < 0.18) {
                const u = t / 0.18;
                const a = Math.sin(Math.PI * u);
                out.headPitch = -8 * a;
                out.frontLegX = -5.4 * a;
                out.frontLegY = -5.6 * a;
                out.eyeLookY = 2.4 * a;
            } else if (tr.dir === 'larger') {
                if (t < 0.58) {
                    const u = (t - 0.18) / 0.40;
                    const env = Math.sin(Math.PI * u);
                    out.dx = -4.8 * env;
                    out.rot = -8.2 * env;
                    out.scaleX = 1 + 0.07 * env;
                    out.scaleY = 1 - 0.08 * env;
                    out.frontLegX = -6.8 * env;
                    out.frontLegY = -3.4 * env;
                    out.backArch = 2.6 * env;
                    out.eyeLookY = 2.2;
                    out.eyeMode = 'focused';
                } else if (t < 1.18) {
                    const u = (t - 0.58) / 0.60;
                    const env = Math.sin(Math.PI * u);
                    out.dy = -Math.abs(Math.sin(u * Math.PI * 3)) * 3.8 * (0.4 + 0.6 * env);
                    out.headPitch = Math.sin(u * Math.PI * 6) * 6.4 * env;
                    out.snoutWiggle = Math.sin(u * Math.PI * 10) * 0.9;
                    out.rot = 3.5 * Math.sin(u * Math.PI * 3) * env;
                    out.frontLegX = (-2.6 + Math.cos(u * Math.PI * 6) * 4.4) * env;
                    out.frontLegY = (-4.2 - Math.max(0, Math.sin(u * Math.PI * 6)) * 4.0) * env;
                    out.eyeLookY = 2.2;
                    out.eyeMode = 'happy';
                } else {
                    const u = (t - 1.18) / 0.22;
                    out.headPitch = -5 * Math.sin(Math.PI * u);
                    out.frontLegY = -2.2 * Math.sin(Math.PI * u);
                    out.eyeMode = 'happy';
                }
            } else {
                if (t < 0.98) {
                    const u = (t - 0.18) / 0.80;
                    const env = Math.sin(Math.PI * u);
                    const tug = Math.sin(u * Math.PI * 4) * 1.6 * env;
                    out.dx = 4.6 * env + tug * 0.4;
                    out.rot = 9.0 * env + tug;
                    out.scaleX = 1 + 0.06 * env;
                    out.scaleY = 1 - 0.07 * env;
                    out.frontLegX = -5.6 * env - tug * 0.6;
                    out.frontLegY = -3.4 * env;
                    out.backLegX = 2.8 * env;
                    out.backArch = 2.8 * env;
                    out.eyeLookY = 2.2;
                    out.eyeMode = 'focused';
                } else {
                    const u = (t - 0.98) / 0.26;
                    out.headPitch = -5 * Math.sin(Math.PI * u);
                    out.frontLegY = -2.2 * Math.sin(Math.PI * u);
                    out.eyeMode = 'happy';
                }
            }
            return out;
        }

        // kind === 'swap'
        const dir = tr.flingDir;
        if (t < 0.19) {
            const u = t / 0.19;
            const a = Math.sin(Math.PI * u);
            out.headPitch = -8.5 * a;
            out.frontLegX = -5.6 * a;
            out.frontLegY = -5.8 * a;
            out.eyeLookY = 2.4 * a;
        } else if (t < 0.32) {
            const u = easeOutQuad((t - 0.19) / 0.13);
            out.dx = -dir * 3.8 * u;
            out.rot = -dir * 6.5 * u;
            out.scaleX = 1 + 0.08 * u;
            out.scaleY = 1 - 0.10 * u;
            out.backArch = 3.2 * u;
            out.frontLegX = -6.0 * u;
            out.frontLegY = -2.6 * u;
            out.eyeLookY = 2.0;
            out.eyeMode = 'focused';
        } else if (t < 0.48) {
            const u = (t - 0.32) / 0.16;
            const arc = Math.sin(Math.PI * u);
            out.dx = dir * 4.5 * arc;
            out.dy = -8.5 * arc;
            out.rot = dir * 13 * arc;
            out.scaleX = 1 - 0.07 * arc;
            out.scaleY = 1 + 0.10 * arc;
            out.headPitch = 15 * arc;
            out.frontLegX = -6.8 * arc;
            out.frontLegY = -7.6 * arc;
            out.backLegY = -3.8 * arc;
            out.eyeMode = u > 0.55 ? 'happy' : 'focused';
        } else if (tr.targetView === 'kline') {
            if (t >= 0.54 && t < 0.66) {
                const u = easeOutQuad((t - 0.54) / 0.12);
                out.scaleX = 1 + 0.14 * u;
                out.scaleY = 1 - 0.18 * u;
                out.headPitch = -10 * u;
                out.backArch = 3.5 * u;
                out.eyeMode = 'focused';
            } else if (t >= 0.66 && t < 0.80) {
                const u = (t - 0.66) / 0.14;
                const rise = Math.sin(u * Math.PI * 0.5);
                out.dy = -19.5 * rise;
                out.scaleX = 1 - 0.09 * rise;
                out.scaleY = 1 + 0.13 * rise;
                out.headPitch = 18 * rise;
                out.frontLegY = -6.5 * rise;
                out.backLegY = -7.5 * rise;
                out.eyeLookY = -2.2;
                out.eyeMode = 'focused';
            } else if (t >= 0.80 && t < 0.96) {
                const u = (t - 0.80) / 0.16;
                const fall = Math.cos(u * Math.PI * 0.5);
                out.dy = -19.5 * fall;
                const landSq = u > 0.72 ? Math.sin(((u - 0.72) / 0.28) * Math.PI) : 0;
                out.scaleX = 1 + 0.11 * landSq;
                out.scaleY = 1 - 0.12 * landSq;
                out.headPitch = 10 * fall - 5 * landSq;
                out.frontLegY = -5 * fall;
                out.backLegY = -6 * fall;
                out.eyeMode = 'happy';
            } else if (t >= 0.96 && t < 1.52) {
                const w = Math.sin((t - 0.96) * 14);
                out.headPitch = -4 + w * 2.5;
                out.eyeLookY = 2.4;
                out.eyeMode = 'happy';
            }
        } else {
            if (t >= 0.48 && t < 0.68) {
                const u = (t - 0.48) / 0.20;
                const sw = Math.sin(Math.PI * u);
                out.headPitch = -6.5 * sw;
                out.rot = -dir * 4.5 * sw;
                out.frontLegX = -4.2 * sw;
                out.frontLegY = -4.8 * sw;
                out.eyeLookY = 2.0 * sw;
                out.eyeMode = 'happy';
            } else if (t >= 0.68 && t < 1.32) {
                const u = (t - 0.68) / 0.64;
                const env = Math.sin(Math.PI * u);
                out.dy = -Math.abs(Math.sin(u * Math.PI * 3.5)) * 4.2 * (0.45 + 0.55 * env);
                out.headPitch = Math.sin(u * Math.PI * 7) * 7.2 * (0.4 + 0.6 * env);
                out.snoutWiggle = Math.sin(u * Math.PI * 11) * 0.9;
                out.rot = Math.sin(u * Math.PI * 3.5) * 4.2 * env;
                out.frontLegX = (-2.8 + Math.cos(u * Math.PI * 7) * 4.8) * (0.4 + 0.6 * env);
                out.frontLegY = (-4.5 - Math.max(0, Math.sin(u * Math.PI * 7)) * 4.8) * (0.4 + 0.6 * env);
                out.eyeLookY = 2.2;
                out.eyeMode = 'happy';
            } else if (t >= 1.32 && t < 1.56) {
                const u = (t - 1.32) / 0.24;
                const nod = Math.sin(Math.PI * u);
                out.headPitch = -5.5 * nod;
                out.frontLegY = -2.0 * nod;
                out.scaleX = 1 + 0.04 * nod;
                out.scaleY = 1 - 0.04 * nod;
                out.eyeMode = 'happy';
            }
        }
        return out;
    }

    function restoreLiveChartDOM() {
        const container = document.getElementById('chart-container');
        const canvas = document.getElementById('navChart');
        if (container) {
            container.style.transform = '';
            container.style.opacity = '';
        }
        if (canvas) {
            canvas.style.opacity = '';
        }
        if (overlaySvg) {
            overlaySvg.innerHTML = '';
            overlaySvg.style.display = 'none';
        }
    }

    function cancel() {
        activeTrans = null;
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        restoreLiveChartDOM();
    }

    function onNavChartUpdated() {
        if (!activeTrans) return;
        const fresh = captureLiveNavPlotGeometry();
        if (fresh) {
            activeTrans.targetGeom = fresh;
            if (activeTrans.kind === 'swap') {
                activeTrans.targetView = fresh.view;
            }
        }
    }

    // -------------------------------------------------------------------------
    // 轉場 A：切換圖表（NAV ↔ STOCK）或切換圖表類型（LINE ↔ KLINE）
    // -------------------------------------------------------------------------
    function startSwapTransition(opts = {}) {
        const dashEl = document.getElementById('view-dashboard');
        if (!dashEl || !dashEl.classList.contains('active')) return false;
        const cardRect = getChartContainerRect();
        const oldGeom = captureLiveNavPlotGeometry();
        if (!cardRect || !oldGeom) return false;

        cancel();

        const targetView = (opts.targetView || 'line').toLowerCase() === 'kline' ? 'kline' : 'line';
        const anchor = getLiveBoarRopeAnchor();
        if (window.BoarScene && typeof window.BoarScene.wakeForChartAction === 'function') {
            window.BoarScene.wakeForChartAction();
        }

        const dxFromCenter = anchor.boarX - cardRect.cx;
        const flingDir = Math.abs(dxFromCenter) > 10
            ? (dxFromCenter < 0 ? -1 : 1)
            : (anchor.facing >= 0 ? 1 : -1);

        const leverMin = Math.min(54, cardRect.w * 0.16);
        const rawAx = clamp(anchor.boarX, cardRect.x + 26, cardRect.x + cardRect.w - 26);
        const localAx = flingDir < 0
            ? clamp(Math.min(rawAx, cardRect.cx - leverMin), cardRect.x + 24, cardRect.cx - leverMin)
            : clamp(Math.max(rawAx, cardRect.cx + leverMin), cardRect.cx + leverMin, cardRect.x + cardRect.w - 24);
        const edgeProx = Math.abs(localAx - cardRect.cx) / (cardRect.w * 0.5);
        const localAy = cardRect.y + 3 + Math.pow(clamp01(edgeProx), 2) * 8;
        const weaveDir = anchor.boarX < cardRect.cx ? -1 : 1;

        const kBoxX = clamp(anchor.boarX - 2 * anchor.facing, 36, window.innerWidth - 36);
        const kBoxBaseY = anchor.zone === 'header'
            ? Math.max(24, anchor.boarY - 46)
            : clamp(anchor.boarY - 52 * (anchor.scale || 1), 24, Math.max(30, cardRect.y - 34));

        activeTrans = {
            kind: 'swap',
            age: 0,
            dur: targetView === 'kline' ? 1.66 : 1.56,
            targetView,
            cardRect,
            oldGeom,
            targetGeom: oldGeom,
            flingDir,
            weaveDir,
            localAx,
            localAy,
            underScale: 0.968,
            underOp: 0.84,
            card: {
                cx: cardRect.cx,
                cy: cardRect.cy,
                vx: 0,
                vy: 0,
                rot: 0,
                omega: 0,
                released: false,
                releaseX: localAx,
                releaseY: localAy
            },
            kBox: { x: kBoxX, baseY: kBoxBaseY, bonked: false }
        };

        const canvas = document.getElementById('navChart');
        if (canvas) canvas.style.opacity = '0';

        ensureOverlaySvg().style.display = 'block';
        lastTs = 0;
        rafId = requestAnimationFrame(stepLoop);
        return true;
    }

    // -------------------------------------------------------------------------
    // 轉場 B：切換時間區間（放大：推左壓縮＋續畫右段；縮小：截斷擦除＋拉右展開）
    // -------------------------------------------------------------------------
    function startTimeframeTransition(oldRange, newRange) {
        if (!oldRange || !newRange || oldRange === newRange) return false;
        const dashEl = document.getElementById('view-dashboard');
        if (!dashEl || !dashEl.classList.contains('active')) return false;
        const cardRect = getChartContainerRect();
        const oldGeom = captureLiveNavPlotGeometry();
        if (!cardRect || !oldGeom) return false;

        cancel();

        const parseDays = (lbl) => {
            if (window.ChartRangeConfig && typeof window.ChartRangeConfig.getRangeApproxDays === 'function') {
                return window.ChartRangeConfig.getRangeApproxDays(lbl);
            }
            const s = String(lbl || '').trim();
            if (/^all$/i.test(s)) return Infinity;
            const m = s.match(/^(\d{1,2})\s*([DWMY])$/i);
            if (!m) return 30;
            const v = parseInt(m[1], 10) || 1;
            const u = m[2].toUpperCase();
            return u === 'D' ? v : (u === 'W' ? v * 7 : (u === 'M' ? v * 30 : v * 365));
        };
        const oldDays = parseDays(oldRange);
        const newDays = parseDays(newRange);
        const dir = newDays >= oldDays ? 'larger' : 'smaller';
        const finiteOld = Number.isFinite(oldDays) ? Math.max(1, oldDays) : 3650;
        const finiteNew = Number.isFinite(newDays) ? Math.max(1, newDays) : 3650;
        const ratio = Math.max(finiteOld, finiteNew) / Math.min(finiteOld, finiteNew);
        const stepDiff = ratio >= 30 ? 4 : (ratio >= 8 ? 3 : (ratio >= 2.5 ? 2 : 1));
        const splitU = [0.56, 0.42, 0.32, 0.24][clamp(stepDiff - 1, 0, 3)];
        const startX = oldGeom.curve.startX;
        const endX = oldGeom.curve.endX;
        const splitX = lerp(startX, endX, splitU);

        if (window.BoarScene && typeof window.BoarScene.wakeForChartAction === 'function') {
            window.BoarScene.wakeForChartAction();
        }

        const initPt = sampleCurveAtU(oldGeom.curve, dir === 'larger' ? 1.0 : splitU);
        activeTrans = {
            kind: 'tf',
            dir,
            age: 0,
            dur: dir === 'larger' ? 1.40 : 1.24,
            cardRect,
            oldGeom,
            targetGeom: oldGeom,
            splitU,
            splitX,
            activeNodeX: dir === 'larger' ? endX : splitX,
            activeNodeY: initPt.y
        };

        const canvas = document.getElementById('navChart');
        if (canvas) canvas.style.opacity = '0';

        ensureOverlaySvg().style.display = 'block';
        lastTs = 0;
        rafId = requestAnimationFrame(stepLoop);
        return true;
    }

    // -------------------------------------------------------------------------
    // 主步進與 SVG 合成繪製
    // -------------------------------------------------------------------------
    function stepTransition(dt) {
        const tr = activeTrans;
        if (!tr) return;

        tr.age += dt;
        const t = tr.age;

        if (tr.kind === 'tf') {
            const targetCurve = tr.targetGeom.curve;
            const oldCurve = tr.oldGeom.curve;
            const tStartX = targetCurve.startX;
            const tEndX = targetCurve.endX;
            const oEndX = oldCurve.endX;
            tr.splitX = lerp(tStartX, tEndX, tr.splitU);

            if (tr.dir === 'larger') {
                if (t < 0.18) {
                    const rPt = sampleCurveAtU(oldCurve, 1.0);
                    tr.activeNodeX = oEndX;
                    tr.activeNodeY = rPt.y;
                } else if (t < 0.58) {
                    const p = easeInOutCubic((t - 0.18) / 0.40);
                    tr.activeNodeX = lerp(oEndX, tr.splitX, p);
                    const oldR = sampleCurveAtU(oldCurve, 1.0).y;
                    const newCut = sampleCurveAtU(targetCurve, tr.splitU).y;
                    tr.activeNodeY = lerp(oldR, newCut, p);
                } else if (t < 1.18) {
                    const p = easeInOutCubic((t - 0.58) / 0.60);
                    const u = lerp(tr.splitU, 1.0, p);
                    const pt = sampleCurveAtU(targetCurve, u);
                    tr.activeNodeX = pt.x;
                    tr.activeNodeY = pt.y;
                } else {
                    const endPt = sampleCurveAtU(targetCurve, 1.0);
                    tr.activeNodeX = endPt.x;
                    tr.activeNodeY = endPt.y;
                }
            } else {
                if (t < 0.18) {
                    const cutPt = sampleCurveAtU(oldCurve, tr.splitU);
                    tr.activeNodeX = lerp(oldCurve.startX, oEndX, tr.splitU);
                    tr.activeNodeY = cutPt.y;
                } else if (t < 0.98) {
                    const p = easeInOutCubic((t - 0.18) / 0.80);
                    const oSplitX = lerp(oldCurve.startX, oEndX, tr.splitU);
                    tr.activeNodeX = lerp(oSplitX, tEndX, p);
                    const oldCutY = sampleCurveAtU(oldCurve, tr.splitU).y;
                    const newEndY = sampleCurveAtU(targetCurve, 1.0).y;
                    tr.activeNodeY = lerp(oldCutY, newEndY, p);
                } else {
                    const endPt = sampleCurveAtU(targetCurve, 1.0);
                    tr.activeNodeX = endPt.x;
                    tr.activeNodeY = endPt.y;
                }
            }
            if (t >= tr.dur) {
                cancel();
            }
            return;
        }

        // kind === 'swap'
        const c = tr.card;
        const cr = tr.cardRect;
        const dir = tr.flingDir;

        if (tr.targetView === 'kline' && t < 0.80) {
            const a = getLiveBoarRopeAnchor();
            tr.kBox.x = lerp(tr.kBox.x, clamp(a.boarX - 2 * a.facing, 36, window.innerWidth - 36), Math.min(1, dt * 10));
            const desiredY = a.zone === 'header'
                ? Math.max(24, a.boarY - 46)
                : clamp(a.boarY - 52 * (a.scale || 1), 24, Math.max(30, cr.y - 34));
            tr.kBox.baseY = lerp(tr.kBox.baseY, desiredY, Math.min(1, dt * 10));
        }

        // 疊卡底層浮升動畫（#chart-container 與 overlaySvg 底層內容完全同頻縮放）
        const riseU = easeOutBack(invLerp(0.30, 0.56, t), 0.75);
        tr.underScale = lerp(0.968, 1.0, riseU);
        tr.underOp = lerp(0.84, 1.0, invLerp(0.24, 0.48, t));
        const container = document.getElementById('chart-container');
        if (container) {
            container.style.transform = `scale(${tr.underScale.toFixed(4)})`;
            container.style.opacity = tr.underOp.toFixed(3);
        }

        if (t < 0.19) {
            c.cx = cr.cx;
            c.cy = cr.cy;
            c.rot = 0;
        } else if (t < 0.32) {
            const u = easeOutQuad((t - 0.19) / 0.13);
            c.cx = cr.cx + dir * 7.5 * u;
            c.cy = cr.cy - 6.5 * u;
            c.rot = dir * 5.2 * u;
            c.vx = dir * 95 * u;
            c.vy = -70 * u;
            c.omega = dir * 55 * u;
        } else {
            if (t < 0.46) {
                const whipAccelX = dir * 7900;
                const whipAccelY = -1450;
                const leverRx = tr.localAx - cr.cx;
                const leverRy = tr.localAy - cr.cy;
                const torqueSign = (leverRx * whipAccelY - leverRy * whipAccelX) >= 0 ? 1 : -1;
                c.vx += whipAccelX * dt;
                c.vy += whipAccelY * dt;
                c.omega += torqueSign * 1450 * dt;
            } else {
                if (!c.released) {
                    c.released = true;
                    const wp = getCardWorldPoint(c, cr, tr.localAx, tr.localAy);
                    c.releaseX = wp.x;
                    c.releaseY = wp.y;
                }
                c.vy += 860 * dt;
            }
            c.cx += c.vx * dt;
            c.cy += c.vy * dt;
            c.rot += c.omega * dt;
        }

        if (tr.targetView === 'kline' && !tr.kBox.bonked && t >= 0.80) {
            tr.kBox.bonked = true;
        }

        if (t >= tr.dur) {
            cancel();
        }
    }

    function renderStaticCandles(candles, theme) {
        if (!candles || !candles.length) return '';
        return candles.map((cd) => {
            const col = cd.isUp ? theme.up : theme.down;
            const top = Math.min(cd.oY, cd.cY);
            const h = Math.max(1.5, Math.abs(cd.cY - cd.oY));
            const rx = Math.min(2, h * 0.5, cd.barW * 0.5);
            return `<g>
                <line x1="${fmt(cd.cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cd.cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="${fmt(cd.wickW || 1.5)}" />
                <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${col}" fill-opacity="0.92" stroke="${col}" stroke-width="0.7" />
            </g>`;
        }).join('');
    }

    function renderChartGridBackground(plot, ink) {
        const h = plot.y1 - plot.y0;
        const w = plot.w;
        const baseY = plot.baseY;
        let out = `<g stroke="${ink}" stroke-linecap="round">`;
        for (const frac of [0.20, 0.50, 0.80]) {
            const gy = Math.round(plot.y0 + h * frac) + 0.5;
            out += `<line x1="${fmt(plot.x0)}" y1="${fmt(gy)}" x2="${fmt(plot.x1)}" y2="${fmt(gy)}" stroke-width="0.75" stroke-dasharray="2 5" opacity="0.11" />`;
            out += `<line x1="${fmt(Math.max(plot.x0, plot.x1 - 8))}" y1="${fmt(gy)}" x2="${fmt(plot.x1)}" y2="${fmt(gy)}" stroke-width="1" opacity="0.22" />`;
        }
        out += `</g><line x1="${fmt(plot.x0)}" y1="${fmt(baseY)}" x2="${fmt(plot.x1)}" y2="${fmt(baseY)}" stroke="${ink}" stroke-width="0.85" opacity="0.18" />`;
        out += `<g stroke="${ink}" stroke-width="0.95" stroke-linecap="round" opacity="0.24">`;
        for (let i = 0; i < 5; i++) {
            const tx = plot.x0 + w * (0.08 + i * 0.21);
            out += `<line x1="${fmt(tx)}" y1="${fmt(baseY)}" x2="${fmt(tx)}" y2="${fmt(baseY + 4.5)}" />`;
        }
        return out + '</g>';
    }

    function renderChartAxesSVG(geom) {
        if (!geom) return '';
        if (geom.axesSnapshotUrl && geom.plot) {
            return `<image href="${geom.axesSnapshotUrl}" x="${fmt(geom.plot.canvasLeft)}" y="${fmt(geom.plot.canvasTop)}" width="${fmt(geom.plot.canvasW)}" height="${fmt(geom.plot.canvasH)}" preserveAspectRatio="none" />`;
        }
        let out = `<g fill="rgba(255, 255, 255, 0.34)" font-family="${MONO_FONT}" dominant-baseline="central">`;
        if (geom.yTicks && geom.yTicks.length) {
            for (const tk of geom.yTicks) {
                out += `<text x="${fmt(tk.x)}" y="${fmt(tk.y)}" text-anchor="${tk.align}" font-size="${fmt(tk.fontSize)}">${escapeXml(tk.text)}</text>`;
            }
        }
        if (geom.xTicks && geom.xTicks.length) {
            for (const tk of geom.xTicks) {
                out += `<text x="${fmt(tk.x)}" y="${fmt(tk.y)}" text-anchor="middle" font-size="${fmt(tk.fontSize)}">${escapeXml(tk.text)}</text>`;
            }
        }
        return out + '</g>';
    }

    function renderExactCurveBundle(geom, uStart, uEnd, plot, gradId, col, ink, lineOp = 1, refOp = 0.22, refUStart = uStart, refUEnd = uEnd) {
        let out = '';
        const mainSub = buildSubBezierPath(geom.curve, uStart, uEnd);
        if (mainSub) {
            const areaD = `${mainSub.d} L ${fmt(mainSub.endPt.x)} ${fmt(plot.y1)} L ${fmt(mainSub.startPt.x)} ${fmt(plot.y1)} Z`;
            out += `<path d="${areaD}" fill="url(#${gradId})" opacity="${fmt(lineOp)}" />`;
        }
        if (geom.refCurve && refOp > 0.004) {
            const refSub = buildSubBezierPath(geom.refCurve, refUStart, refUEnd);
            if (refSub) {
                out += `<path d="${refSub.d}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" stroke-linecap="round" opacity="${fmt(refOp)}" />`;
            }
        }
        if (geom.benchCurve) {
            const benchSub = buildSubBezierPath(geom.benchCurve, uStart, uEnd);
            if (benchSub) {
                out += `<path d="${benchSub.d}" fill="none" stroke="#feb019" stroke-width="1.8" stroke-dasharray="4 3" stroke-linecap="round" opacity="${fmt(lineOp)}" />`;
            }
        }
        if (mainSub) {
            out += `<path d="${mainSub.d}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(lineOp)}" />`;
        }
        return { svg: out, mainSub };
    }

    function renderOverlay() {
        const tr = activeTrans;
        if (!tr || !overlaySvg) return;

        const theme = getThemeColors();
        const { ink, cardBg, hairline, up, down } = theme;
        const t = tr.age;
        const anchor = getLiveBoarRopeAnchor();
        const sx = anchor.sx;
        const sy = anchor.sy;
        const cr = tr.cardRect;
        const targetGeom = tr.targetGeom || tr.oldGeom;
        const plot = targetGeom.plot || tr.oldGeom.plot;
        const oldPlot = tr.oldGeom.plot || plot;
        const targetCol = targetGeom.trendCol || (targetGeom.isUp ? up : down);
        const oldCol = tr.oldGeom.trendCol || (tr.oldGeom.isUp ? up : down);

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        overlaySvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

        const defs = `
            <defs>
                <linearGradient id="bcfx-grad-target" gradientUnits="userSpaceOnUse" x1="0" y1="${fmt(plot.y0)}" x2="0" y2="${fmt(plot.y1)}">
                    <stop offset="0%" stop-color="${targetCol}" stop-opacity="${fmt(targetGeom.areaTopAlpha || 0.22)}" />
                    <stop offset="100%" stop-color="${targetCol}" stop-opacity="0" />
                </linearGradient>
                <linearGradient id="bcfx-grad-old" gradientUnits="userSpaceOnUse" x1="0" y1="${fmt(oldPlot.y0)}" x2="0" y2="${fmt(oldPlot.y1)}">
                    <stop offset="0%" stop-color="${oldCol}" stop-opacity="${fmt(tr.oldGeom.areaTopAlpha || 0.22)}" />
                    <stop offset="100%" stop-color="${oldCol}" stop-opacity="0" />
                </linearGradient>
                <clipPath id="bcfx-card-clip">
                    <rect x="${fmt(cr.x + 1)}" y="${fmt(cr.y + 1)}" width="${fmt(cr.w - 2)}" height="${fmt(cr.h - 2)}" rx="${cr.rx - 1}" />
                </clipPath>
                <clipPath id="bcfx-plot-clip">
                    <rect x="${fmt(plot.x0 - 2)}" y="${fmt(plot.y0 - 2)}" width="${fmt(plot.w + 4)}" height="${fmt((plot.y1 - plot.y0) + 4)}" />
                </clipPath>
            </defs>
        `;

        // =====================================================================
        // A. 時間區間切換（放大：推縮左移＋精準貝茲續畫右段；縮小：截斷擦除＋拉右展開）
        // =====================================================================
        if (tr.kind === 'tf') {
            const nx = tr.activeNodeX;
            const ny = tr.activeNodeY;
            const isKline = targetGeom.view === 'kline' && targetGeom.candles && targetGeom.candles.length > 0;
            const axesSVG = renderChartAxesSVG(t < 0.18 ? tr.oldGeom : targetGeom);
            const gridSVG = renderChartGridBackground(plot, ink);
            let plotSVG = '';
            let ropeSVG = '';
            let vfxSVG = '';

            if (tr.dir === 'larger') {
                if (t < 0.18) {
                    if (isKline && tr.oldGeom.candles) {
                        plotSVG += renderStaticCandles(tr.oldGeom.candles, theme);
                    } else {
                        plotSVG += renderExactCurveBundle(tr.oldGeom, 0, 1, oldPlot, 'bcfx-grad-old', oldCol, ink, 1, 0.22).svg;
                    }
                    const u = easeOutCubic(t / 0.18);
                    const ex = lerp(sx, nx, u);
                    const ey = lerp(sy, ny, u);
                    const mx = (sx + ex) * 0.5 - 16 * Math.sin(Math.PI * u);
                    const my = (sy + ey) * 0.5 + 20 * (1 - 0.5 * u);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 42)}" opacity="0.92" />
                        <circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="2.7" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />`;
                } else if (t < 0.58) {
                    const pushP = easeInOutCubic((t - 0.18) / 0.40);
                    const activeCol = pushP > 0.5 ? targetCol : oldCol;
                    const activeGrad = pushP > 0.5 ? 'bcfx-grad-target' : 'bcfx-grad-old';

                    if (isKline && tr.oldGeom.candles && tr.oldGeom.candles.length) {
                        const oldC = tr.oldGeom.candles;
                        const newC = targetGeom.candles;
                        const kKeep = Math.max(3, Math.round(newC.length * tr.splitU));
                        plotSVG += oldC.map((oc, idx) => {
                            const frac = oldC.length > 1 ? idx / (oldC.length - 1) : 0;
                            const tIdx = Math.min(kKeep - 1, Math.round(frac * (kKeep - 1)));
                            const nc = newC[tIdx] || oc;
                            const cx = lerp(plot.x0 + 6, nx - 4, frac);
                            const oY = lerp(oc.oY, nc.oY, pushP);
                            const cY = lerp(oc.cY, nc.cY, pushP);
                            const hY = lerp(oc.hY, nc.hY, pushP);
                            const lY = lerp(oc.lY, nc.lY, pushP);
                            const col = (pushP > 0.55 ? nc.isUp : oc.isUp) ? up : down;
                            const dynW = clamp(((nx - plot.x0) / Math.max(1, oldC.length)) * 0.58, 2.2, oc.barW);
                            const keepOp = idx < kKeep ? 1 : (1 - easeInQuad(invLerp(0.55, 1.0, pushP)));
                            const top = Math.min(oY, cY);
                            const bh = Math.max(1.5, Math.abs(cY - oY));
                            return `<g opacity="${fmt(keepOp)}">
                                <line x1="${fmt(cx)}" y1="${fmt(hY)}" x2="${fmt(cx)}" y2="${fmt(lY)}" stroke="${col}" stroke-width="${fmt(oc.wickW || 1.25)}" />
                                <rect x="${fmt(cx - dynW * 0.5)}" y="${fmt(top)}" width="${fmt(dynW)}" height="${fmt(bh)}" rx="1.6" fill="${col}" fill-opacity="0.92" stroke="${col}" stroke-width="0.7" />
                            </g>`;
                        }).join('');
                    } else {
                        const segs = 120;
                        const pts = [];
                        const refPts = [];
                        const startX = lerp(tr.oldGeom.curve.startX, targetGeom.curve.startX, pushP);
                        const hasRef = !!(tr.oldGeom.refCurve || targetGeom.refCurve);
                        for (let k = 0; k <= segs; k++) {
                            const frac = k / segs;
                            const x = lerp(startX, nx, frac);
                            const y = lerp(sampleCurveAtU(tr.oldGeom.curve, frac).y, sampleCurveAtU(targetGeom.curve, frac * tr.splitU).y, pushP);
                            pts.push({ x, y });
                            if (hasRef) {
                                const oRy = tr.oldGeom.refCurve ? sampleCurveAtU(tr.oldGeom.refCurve, frac).y : sampleCurveAtU(tr.oldGeom.curve, frac).y;
                                const tRy = targetGeom.refCurve ? sampleCurveAtU(targetGeom.refCurve, frac * tr.splitU).y : sampleCurveAtU(targetGeom.curve, frac * tr.splitU).y;
                                refPts.push({ x, y: lerp(oRy, tRy, pushP) });
                            }
                        }
                        const ld = pointsToPath(pts);
                        const ad = `${ld} L ${fmt(nx)} ${fmt(plot.y1)} L ${fmt(startX)} ${fmt(plot.y1)} Z`;
                        plotSVG += `<path d="${ad}" fill="url(#${activeGrad})" />
                            ${hasRef ? `<path d="${pointsToPath(refPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.22" />` : ''}
                            <path d="${ld}" fill="none" stroke="${activeCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                            <line x1="${fmt(nx)}" y1="${fmt(plot.y0)}" x2="${fmt(nx)}" y2="${fmt(plot.y1)}" stroke="${activeCol}" stroke-width="0.9" stroke-dasharray="2 3" opacity="0.34" />`;
                    }

                    const u = (t - 0.18) / 0.40;
                    const bow = 18 * Math.sin(Math.PI * u);
                    const mx = (sx + nx) * 0.5 + bow;
                    const my = (sy + ny) * 0.5 + 8 * (1 - 0.5 * u);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(nx)} ${fmt(ny)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 24)}" opacity="0.94" />
                        <circle cx="${fmt(nx)}" cy="${fmt(ny)}" r="3.4" fill="${cardBg}" stroke="${ink}" stroke-width="1.55" />`;
                    if (t < 0.30) vfxSVG += vfxImpactBurst(nx, ny, (t - 0.18) / 0.12, ink, 4, 3, 11);
                } else {
                    const drawP = easeInOutCubic(clamp01((t - 0.58) / 0.60));
                    if (isKline) {
                        const newC = targetGeom.candles;
                        const kKeep = Math.max(3, Math.round(newC.length * tr.splitU));
                        plotSVG += newC.map((cd, idx) => {
                            let syS = 1, op = 1, dy = 0, popSpark = '';
                            if (idx >= kKeep) {
                                const passU = (cd.cx - tr.splitX) / Math.max(1, plot.x1 - tr.splitX);
                                const localU = clamp01((drawP - passU * 0.82) / 0.22);
                                if (localU <= 0) return '';
                                const sp = easeOutBack(localU, 1.3);
                                syS = sp;
                                op = clamp01(localU * 3);
                                dy = (1 - sp) * 8;
                                if (localU < 0.7) {
                                    popSpark = `<circle cx="${fmt(cd.cx)}" cy="${fmt(cd.hY - 3)}" r="${fmt(lerp(1.5, 4.5, localU))}" fill="none" stroke="${cd.isUp ? up : down}" stroke-width="0.95" opacity="${fmt((1 - localU) * 0.6)}" />`;
                                }
                            }
                            const col = cd.isUp ? up : down;
                            const top = Math.min(cd.oY, cd.cY);
                            const bh = Math.max(1.5, Math.abs(cd.cY - cd.oY));
                            const rx = Math.min(2, bh * 0.5, cd.barW * 0.5);
                            const midY = top + bh * 0.5;
                            return `<g transform="translate(${fmt(cd.cx)}, ${fmt(midY + dy)}) scale(1, ${fmt(syS)}) translate(${fmt(-cd.cx)}, ${fmt(-midY)})" opacity="${fmt(op)}">
                                <line x1="${fmt(cd.cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cd.cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="${fmt(cd.wickW || 1.5)}" />
                                <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="${fmt(rx)}" fill="${col}" fill-opacity="0.92" stroke="${col}" stroke-width="0.7" />
                            </g>${popSpark}`;
                        }).join('');
                    } else {
                        const curU = lerp(tr.splitU, 1.0, drawP);
                        const refDrawP = easeInOutCubic(clamp01((t - 0.66) / 0.64));
                        const refCurU = lerp(tr.splitU, 1.0, refDrawP);
                        // 全程直接以真實三次貝茲弧線繪製，零折線、零形變、零位移
                        plotSVG += renderExactCurveBundle(targetGeom, 0, curU, plot, 'bcfx-grad-target', targetCol, ink, 1, 0.22, 0, refCurU).svg;
                        if (drawP < 0.98) {
                            const leadSub = buildSubBezierPath(targetGeom.curve, Math.max(tr.splitU, curU - 0.16), curU);
                            if (leadSub) {
                                plotSVG += `<path d="${leadSub.d}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 32)}" opacity="${fmt(0.88 * (1 - invLerp(0.86, 1.0, drawP)))}" />`;
                            }
                        }
                    }

                    if (t < 1.18) {
                        const p = easeInOutCubic((t - 0.58) / 0.60);
                        const segs = 20;
                        const pts = [];
                        const dx = nx - sx, dy = ny - sy;
                        const dist = Math.hypot(dx, dy) || 1;
                        const unx = -dy / dist, uny = dx / dist;
                        const amp = 12.5 * (0.25 + 0.75 * Math.sin(Math.PI * p));
                        for (let k = 0; k <= segs; k++) {
                            const f = k / segs;
                            const sag = Math.sin(Math.PI * f) * 14;
                            const w = Math.sin(f * 7.5 - t * 22) * amp * Math.sin(Math.PI * f);
                            pts.push(`${k === 0 ? 'M' : 'L'} ${fmt(lerp(sx, nx, f) + unx * w)} ${fmt(lerp(sy, ny, f) + uny * w + sag)}`);
                        }
                        ropeSVG = `<path d="${pts.join(' ')}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 36)}" opacity="0.92" />
                            <circle cx="${fmt(nx)}" cy="${fmt(ny)}" r="3.2" fill="${cardBg}" stroke="${targetCol}" stroke-width="1.65" />`;
                    } else {
                        const ru = easeInOutCubic((t - 1.18) / 0.22);
                        const ex = lerp(nx, sx, ru);
                        const ey = lerp(ny, sy, ru);
                        const mx = (sx + ex) * 0.5 + 10 * Math.sin(Math.PI * ru);
                        const my = (sy + ey) * 0.5 + 8 * (1 - ru);
                        ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="4.5 3.5" opacity="${fmt(1 - ru)}" />`;
                        if (ru < 0.75) vfxSVG += vfxImpactBurst(nx, ny, ru / 0.75, targetCol, 4, 3, 12);
                    }
                }
            } else {
                // dir === 'smaller'
                if (t < 0.18) {
                    const cutAlpha = invLerp(0.10, 0.18, t);
                    if (isKline && tr.oldGeom.candles) {
                        plotSVG += renderStaticCandles(tr.oldGeom.candles, theme);
                    } else {
                        plotSVG += renderExactCurveBundle(tr.oldGeom, 0, 1, oldPlot, 'bcfx-grad-old', oldCol, ink, 1, 0.22).svg;
                    }
                    if (cutAlpha > 0) {
                        plotSVG += `<line x1="${fmt(nx)}" y1="${fmt(plot.y0)}" x2="${fmt(nx)}" y2="${fmt(plot.y1)}" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 3" opacity="${fmt(cutAlpha * 0.55)}" />`;
                    }
                    const u = easeOutCubic(t / 0.18);
                    const ex = lerp(sx, nx, u);
                    const ey = lerp(sy, ny, u);
                    const mx = (sx + ex) * 0.5 + 16 * Math.sin(Math.PI * u);
                    const my = (sy + ey) * 0.5 + 20 * (1 - 0.5 * u);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 42)}" opacity="0.92" />
                        <circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="2.7" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />`;
                } else if (t < 0.98) {
                    const pullP = easeInOutCubic((t - 0.18) / 0.80);
                    if (isKline) {
                        const newC = targetGeom.candles;
                        plotSVG += newC.map((cd, idx) => {
                            const frac = newC.length > 1 ? idx / (newC.length - 1) : 0;
                            const cx = lerp(plot.x0 + 6, nx - 4, frac);
                            const col = cd.isUp ? up : down;
                            const top = Math.min(cd.oY, cd.cY);
                            const bh = Math.max(1.5, Math.abs(cd.cY - cd.oY));
                            const rx = Math.min(2, bh * 0.5, cd.barW * 0.5);
                            return `<g>
                                <line x1="${fmt(cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="${fmt(cd.wickW || 1.5)}" />
                                <rect x="${fmt(cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="${fmt(rx)}" fill="${col}" fill-opacity="0.92" stroke="${col}" stroke-width="0.7" />
                            </g>`;
                        }).join('');
                    } else {
                        const segs = 120;
                        const keptPts = [];
                        const keptRefPts = [];
                        const startX = lerp(tr.oldGeom.curve.startX, targetGeom.curve.startX, pullP);
                        const hasRef = !!(tr.oldGeom.refCurve || targetGeom.refCurve);
                        for (let k = 0; k <= segs; k++) {
                            const frac = k / segs;
                            const x = lerp(startX, nx, frac);
                            const y = lerp(sampleCurveAtU(tr.oldGeom.curve, frac * tr.splitU).y, sampleCurveAtU(targetGeom.curve, frac).y, pullP);
                            keptPts.push({ x, y });
                            if (hasRef) {
                                const oRy = tr.oldGeom.refCurve ? sampleCurveAtU(tr.oldGeom.refCurve, frac * tr.splitU).y : sampleCurveAtU(tr.oldGeom.curve, frac * tr.splitU).y;
                                const tRy = targetGeom.refCurve ? sampleCurveAtU(targetGeom.refCurve, frac).y : sampleCurveAtU(targetGeom.curve, frac).y;
                                keptRefPts.push({ x, y: lerp(oRy, tRy, pullP) });
                            }
                        }
                        const ld = pointsToPath(keptPts);
                        const ad = `${ld} L ${fmt(nx)} ${fmt(plot.y1)} L ${fmt(startX)} ${fmt(plot.y1)} Z`;
                        const activeCol = pullP > 0.35 ? targetCol : oldCol;
                        const activeGrad = pullP > 0.35 ? 'bcfx-grad-target' : 'bcfx-grad-old';
                        plotSVG += `<path d="${ad}" fill="url(#${activeGrad})" />
                            ${hasRef ? `<path d="${pointsToPath(keptRefPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.22" />` : ''}
                            <path d="${ld}" fill="none" stroke="${activeCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                            <line x1="${fmt(nx)}" y1="${fmt(plot.y0)}" x2="${fmt(nx)}" y2="${fmt(plot.y1)}" stroke="${ink}" stroke-width="1.1" stroke-dasharray="2.5 3.5" opacity="0.45" />`;
                    }
                    const u = (t - 0.18) / 0.80;
                    const pluck = Math.sin(t * 72) * 1.4 * Math.sin(Math.PI * u);
                    const mx = (sx + nx) * 0.5 + pluck;
                    const my = (sy + ny) * 0.5 + 4 * (1 - u);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(nx)} ${fmt(ny)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(t * 28)}" opacity="0.94" />
                        <circle cx="${fmt(nx)}" cy="${fmt(ny)}" r="3.4" fill="${cardBg}" stroke="${targetCol}" stroke-width="1.6" />`;
                    if (t < 0.31) vfxSVG += vfxImpactBurst(nx, ny, (t - 0.18) / 0.13, ink, 5, 3, 12);
                } else {
                    if (isKline) {
                        plotSVG += renderStaticCandles(targetGeom.candles, theme);
                    } else {
                        plotSVG += renderExactCurveBundle(targetGeom, 0, 1, plot, 'bcfx-grad-target', targetCol, ink, 1, 0.22).svg;
                    }
                    const ru = easeInOutCubic((t - 0.98) / 0.26);
                    const ex = lerp(nx, sx, ru);
                    const ey = lerp(ny, sy, ru);
                    const mx = (sx + ex) * 0.5 + 10 * Math.sin(Math.PI * ru);
                    const my = (sy + ey) * 0.5 + 8 * (1 - ru);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="4.5 3.5" opacity="${fmt(1 - ru)}" />`;
                    if (ru < 0.75) vfxSVG += vfxImpactBurst(nx, ny, ru / 0.75, targetCol, 4, 3, 12);
                }
            }

            overlaySvg.innerHTML = `${defs}<g clip-path="url(#bcfx-card-clip)">${gridSVG}${axesSVG}<g clip-path="url(#bcfx-plot-clip)">${plotSVG}</g></g>${ropeSVG}${vfxSVG}`;
            return;
        }

        // =====================================================================
        // B. 模式／類型切換（甩飛舊圖表卡 ＋ 精準貝茲弧線織出 或 跳頂方塊震落精準 K 線棒）
        // =====================================================================
        const c = tr.card;
        const gridSVG = renderChartGridBackground(plot, ink);
        const axesSVG = renderChartAxesSVG(targetGeom);
        let underPlotSVG = '';
        let flyingCardSVG = '';
        let ropeSVG = '';
        let kBoxSVG = '';
        let vfxSVG = '';

        // 1. 底層新圖表揭示（精準三次貝茲弧線織出 / 精準座標 K 線交錯震落）
        if (tr.targetView === 'kline' && targetGeom.candles && targetGeom.candles.length) {
            if (t >= 0.80) {
                const dropAge = t - 0.80;
                const candles = targetGeom.candles;
                const stepGap = clamp(0.42 / Math.max(1, candles.length), 0.012, 0.028);
                underPlotSVG += candles.map((cd, idx) => {
                    const localT = dropAge - idx * stepGap;
                    if (localT <= 0) return '';
                    const dropDur = 0.24;
                    const bounceDur = 0.14;
                    const top = Math.min(cd.oY, cd.cY);
                    const bh = Math.max(1.5, Math.abs(cd.cY - cd.oY));
                    const rx = Math.min(2, bh * 0.5, cd.barW * 0.5);
                    const midY = top + bh * 0.5;
                    const fallDist = Math.max(26, top - (cr.y - 10));
                    let dy = 0, scX = 1, scY = 1, op = 1, wickS = 1, landSpark = '';
                    if (localT < dropDur) {
                        const u = localT / dropDur;
                        dy = -fallDist * (1 - u * u);
                        scX = lerp(0.84, 0.94, u);
                        scY = lerp(1.18, 1.06, u);
                        op = clamp01(u * 4.5);
                        wickS = 0.55 + 0.45 * u;
                    } else if (localT < dropDur + bounceDur) {
                        const bu = (localT - dropDur) / bounceDur;
                        const sq = Math.sin(Math.PI * bu);
                        dy = 3.2 * sq * (1 - bu * 0.5);
                        scX = 1 + 0.14 * sq * (1 - bu * 0.4);
                        scY = 1 - 0.14 * sq * (1 - bu * 0.4);
                        landSpark = `<line x1="${fmt(cd.cx - 4.5)}" y1="${fmt(cd.lY + 3)}" x2="${fmt(cd.cx + 4.5)}" y2="${fmt(cd.lY + 3)}" stroke="${cd.isUp ? up : down}" stroke-width="1" stroke-linecap="round" opacity="${fmt((1 - bu) * 0.55)}" />`;
                    }
                    const col = cd.isUp ? up : down;
                    const hY = midY - (midY - cd.hY) * wickS;
                    const lY = midY + (cd.lY - midY) * wickS;
                    return `<g transform="translate(${fmt(cd.cx)}, ${fmt(midY + dy)}) scale(${fmt(scX)}, ${fmt(scY)}) translate(${fmt(-cd.cx)}, ${fmt(-midY)})" opacity="${fmt(op)}">
                        <line x1="${fmt(cd.cx)}" y1="${fmt(hY)}" x2="${fmt(cd.cx)}" y2="${fmt(lY)}" stroke="${col}" stroke-width="${fmt(cd.wickW || 1.5)}" />
                        <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="${fmt(rx)}" fill="${col}" fill-opacity="0.92" stroke="${col}" stroke-width="0.7" />
                    </g>${landSpark}`;
                }).join('');
            }
        } else if (t >= 0.68) {
            const p = easeInOutCubic(clamp01((t - 0.68) / 0.64));
            const refReveal = clamp01((t - 0.86) / 0.64);
            if (p > 0.002) {
                const u0 = tr.weaveDir > 0 ? 0 : (1 - p);
                const u1 = tr.weaveDir > 0 ? p : 1;
                const refP = easeOutCubic(refReveal);
                const refU0 = tr.weaveDir > 0 ? 0 : (1 - refP);
                const refU1 = tr.weaveDir > 0 ? refP : 1;
                const refOp = refReveal > 0.004 ? easeInOutCubic(clamp01(refReveal * 1.18)) * 0.22 : 0;
                const solidOp = easeOutQuad(invLerp(0.04, 0.36, p));

                // 全程使用 Chart.js 真實三次貝茲弧線（de Casteljau 精準裁切），起筆即為最終弧線、零形變、零位移
                underPlotSVG += renderExactCurveBundle(targetGeom, u0, u1, plot, 'bcfx-grad-target', targetCol, ink, solidOp, refOp, refU0, refU1).svg;

                if (p < 0.99) {
                    const leadU0 = tr.weaveDir > 0 ? Math.max(0, p - 0.22) : (1 - p);
                    const leadU1 = tr.weaveDir > 0 ? p : Math.min(1, (1 - p) + 0.22);
                    const leadSub = buildSubBezierPath(targetGeom.curve, leadU0, leadU1);
                    if (leadSub) {
                        underPlotSVG += `<path d="${leadSub.d}" fill="none" stroke="${ink}" stroke-width="1.55" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 28)}" opacity="${fmt(0.90 * (1 - invLerp(0.88, 1.0, p)))}" />`;
                    }
                }
            }
        }

        // 2. 甩飛中的舊圖表卡（含真實舊畫布快照＋氣流風線）
        const offDist = Math.abs(c.cx - cr.cx);
        if (offDist < Math.max(540, vw * 0.85)) {
            const edgeFade = 1 - easeInQuad(invLerp(cr.w * 0.85, cr.w * 1.55, offDist));
            const liftScale = t < 0.32 ? lerp(1.0, 1.015, invLerp(0.19, 0.32, t)) : 1.015;
            const imgMarkup = tr.oldGeom.snapshotUrl
                ? `<image href="${tr.oldGeom.snapshotUrl}" x="${fmt(tr.oldGeom.plot.canvasLeft)}" y="${fmt(tr.oldGeom.plot.canvasTop)}" width="${fmt(tr.oldGeom.plot.canvasW)}" height="${fmt(tr.oldGeom.plot.canvasH)}" preserveAspectRatio="none" />`
                : renderExactCurveBundle(tr.oldGeom, 0, 1, oldPlot, 'bcfx-grad-old', oldCol, ink, 1, 0.22).svg;
            flyingCardSVG = `<g opacity="${fmt(edgeFade)}" transform="translate(${fmt(c.cx)}, ${fmt(c.cy)}) rotate(${fmt(c.rot)}) scale(${fmt(liftScale)}) translate(${fmt(-cr.cx)}, ${fmt(-cr.cy)})">
                <rect x="${fmt(cr.x)}" y="${fmt(cr.y)}" width="${fmt(cr.w)}" height="${fmt(cr.h)}" rx="${cr.rx}" fill="${cardBg}" stroke="${hairline}" stroke-width="1.2" />
                ${tr.oldGeom.titleMain ? `<text x="${fmt(cr.x + 14)}" y="${fmt(cr.y + 22)}" fill="rgba(255,255,255,0.88)" font-size="11.5" font-weight="600">${escapeXml(tr.oldGeom.titleMain)}</text>` : ''}
                ${tr.oldGeom.titleSub ? `<text x="${fmt(cr.x + 14)}" y="${fmt(cr.y + 34)}" fill="rgba(255,255,255,0.42)" font-size="9.5">${escapeXml(tr.oldGeom.titleSub)}</text>` : ''}
                ${imgMarkup}
            </g>`;

            if (t >= 0.33 && t < 0.72) {
                const wu = invLerp(0.33, 0.72, t);
                const wOp = bell(wu) * 0.42;
                const tailX = c.cx - tr.flingDir * (cr.w * 0.42);
                const tailY = c.cy + 12;
                vfxSVG += `<g fill="none" stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(wOp)}">
                    <path d="M ${fmt(tailX)} ${fmt(tailY - 34)} Q ${fmt(tailX - tr.flingDir * 24)} ${fmt(tailY - 20)}, ${fmt(tailX - tr.flingDir * 44)} ${fmt(tailY - 8)}" />
                    <path d="M ${fmt(tailX - tr.flingDir * 10)} ${fmt(tailY + 6)} Q ${fmt(tailX - tr.flingDir * 32)} ${fmt(tailY + 18)}, ${fmt(tailX - tr.flingDir * 52)} ${fmt(tailY + 26)}" />
                </g>`;
            }
        }

        // 3. 虛線繩索 & K-Bonk 迷你方塊
        const worldLatch = getCardWorldPoint(c, cr, tr.localAx, tr.localAy);
        if (t < 0.19) {
            const u = easeOutCubic(t / 0.19);
            const ex = lerp(sx, tr.localAx, u);
            const ey = lerp(sy, tr.localAy, u);
            const mx = (sx + ex) * 0.5 - tr.flingDir * 18 * Math.sin(Math.PI * u);
            const my = (sy + ey) * 0.5 + 22 * (1 - 0.55 * u);
            ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 42)}" opacity="0.92" />
                <circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="2.6" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />`;
        } else if (t < 0.46) {
            const ex = worldLatch.x;
            const ey = worldLatch.y;
            const tautU = clamp01((t - 0.19) / 0.10);
            const sag = lerp(16, 0, easeOutCubic(tautU));
            const pluck = t < 0.32
                ? Math.sin(t * 95) * 1.6 * invLerp(0.19, 0.32, t)
                : -tr.flingDir * 16 * Math.sin(((t - 0.32) / 0.14) * Math.PI);
            const mx = (sx + ex) * 0.5 + pluck;
            const my = (sy + ey) * 0.5 + sag;
            ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" opacity="0.94" />
                <circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="3.1" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />`;
            if (t < 0.31) vfxSVG += vfxImpactBurst(ex, ey, (t - 0.19) / 0.12, ink, 4, 3, 11);
        } else if (tr.targetView === 'kline') {
            if (t < 0.58) {
                const ru = easeInOutCubic((t - 0.46) / 0.12);
                const ex = lerp(c.releaseX, sx, ru);
                const ey = lerp(c.releaseY, sy, ru);
                const mx = (sx + ex) * 0.5 + tr.flingDir * 14 * Math.sin(Math.PI * ru);
                const my = (sy + ey) * 0.5 + 10 * (1 - ru);
                ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="4.5 3.5" opacity="${fmt(1 - ru * 0.85)}" />`;
                vfxSVG += vfxImpactBurst(c.releaseX, c.releaseY, (t - 0.46) / 0.12, ink, 4, 2, 10);
            }
            if (t >= 0.50 && t < 1.24) {
                const appear = easeOutBack(clamp01((t - 0.50) / 0.16), 1.2);
                const fade = t > 0.96 ? 1 - easeInQuad(clamp01((t - 0.96) / 0.28)) : 1;
                let joltY = 0, bsx = 1, bsy = 1;
                if (t >= 0.80) {
                    const bu = clamp01((t - 0.80) / 0.22);
                    const bounce = Math.sin(Math.PI * bu) * Math.exp(-bu * 1.4);
                    joltY = -10.5 * bounce;
                    bsx = 1 + 0.18 * bounce;
                    bsy = 1 - 0.18 * bounce;
                }
                const bx = tr.kBox.x;
                const by = tr.kBox.baseY + joltY;
                kBoxSVG = `<g transform="translate(${fmt(bx)}, ${fmt(by)}) scale(${fmt(appear * bsx)}, ${fmt(appear * bsy)})" opacity="${fmt(fade)}">
                    <rect x="-15" y="-9.5" width="30" height="19" rx="5" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" />
                    <line x1="-7.5" y1="-5.2" x2="-7.5" y2="5.2" stroke="${up}" stroke-width="1.05" stroke-linecap="round" />
                    <rect x="-9.3" y="-2.8" width="3.6" height="5.2" rx="0.8" fill="${up}" />
                    <line x1="0" y1="-4.5" x2="0" y2="5.5" stroke="${down}" stroke-width="1.05" stroke-linecap="round" />
                    <rect x="-1.8" y="-2.0" width="3.6" height="4.8" rx="0.8" fill="${down}" />
                    <line x1="7.5" y1="-5.5" x2="7.5" y2="4.8" stroke="${up}" stroke-width="1.05" stroke-linecap="round" />
                    <rect x="5.7" y="-3.2" width="3.6" height="5.5" rx="0.8" fill="${up}" />
                </g>`;
                if (t >= 0.80 && t < 1.04) {
                    const iu = (t - 0.80) / 0.24;
                    vfxSVG += vfxImpactBurst(bx, by + 8, iu, ink, 6, 4, 18);
                    const dropY1 = lerp(by + 14, cr.y - 6, easeInQuad(iu));
                    const dropOp = bell(iu) * 0.55;
                    vfxSVG += `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" stroke-dasharray="3 4" opacity="${fmt(dropOp)}">
                        <line x1="${fmt(bx - 6)}" y1="${fmt(dropY1)}" x2="${fmt(bx - 6)}" y2="${fmt(dropY1 + 12)}" />
                        <line x1="${fmt(bx + 6)}" y1="${fmt(dropY1 - 6)}" x2="${fmt(bx + 6)}" y2="${fmt(dropY1 + 8)}" />
                    </g>`;
                }
            }
        } else {
            if (t < 0.58) vfxSVG += vfxImpactBurst(c.releaseX, c.releaseY, (t - 0.46) / 0.12, ink, 4, 2, 9);
            const startCurveU = tr.weaveDir > 0 ? 0 : 1;
            const startPt = sampleCurveAtU(targetGeom.curve, startCurveU);
            const endPt = sampleCurveAtU(targetGeom.curve, 1 - startCurveU);

            if (t < 0.68) {
                const su = easeInOutCubic((t - 0.46) / 0.22);
                const tipX = lerp(c.releaseX, startPt.x, su);
                const tipY = lerp(c.releaseY, startPt.y, su) - Math.sin(Math.PI * su) * 34;
                const pts = [];
                for (let k = 0; k <= 18; k++) {
                    const f = k / 18;
                    const bx = lerp(sx, tipX, f);
                    const by = lerp(sy, tipY, f);
                    const wave = Math.sin(f * Math.PI * 2.2 - t * 18) * 14 * Math.sin(f * Math.PI);
                    pts.push(`${k === 0 ? 'M' : 'L'} ${fmt(bx + wave * 0.7)} ${fmt(by + wave * 0.45)}`);
                }
                ropeSVG = `<path d="${pts.join(' ')}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 36)}" opacity="0.92" />
                    <circle cx="${fmt(tipX)}" cy="${fmt(tipY)}" r="2.7" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />`;
            } else if (t < 1.32) {
                const p = easeInOutCubic((t - 0.68) / 0.64);
                const curveU = tr.weaveDir > 0 ? p : 1 - p;
                const tip = sampleCurveAtU(targetGeom.curve, curveU);
                const pts = [];
                const dx = tip.x - sx, dy = tip.y - sy;
                const dist = Math.hypot(dx, dy) || 1;
                const nxV = -dy / dist, nyV = dx / dist;
                const waveAmp = 14 * (0.28 + 0.72 * Math.sin(Math.PI * p));
                for (let k = 0; k <= 22; k++) {
                    const f = k / 22;
                    const sag = Math.sin(Math.PI * f) * 16;
                    const w = Math.sin(f * 7.8 - t * 22) * waveAmp * Math.sin(Math.PI * f);
                    pts.push(`${k === 0 ? 'M' : 'L'} ${fmt(lerp(sx, tip.x, f) + nxV * w)} ${fmt(lerp(sy, tip.y, f) + nyV * w + sag)}`);
                }
                ropeSVG = `<path d="${pts.join(' ')}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 38)}" opacity="0.92" />
                    <circle cx="${fmt(tip.x)}" cy="${fmt(tip.y)}" r="3.2" fill="${cardBg}" stroke="${targetCol}" stroke-width="1.65" />`;
            } else {
                const ru = easeInOutCubic((t - 1.32) / 0.24);
                const ex = lerp(endPt.x, sx, ru);
                const ey = lerp(endPt.y, sy, ru);
                const mx = (sx + ex) * 0.5 + tr.weaveDir * 12 * Math.sin(Math.PI * ru);
                const my = (sy + ey) * 0.5 + 10 * (1 - ru);
                ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="4.5 3.5" opacity="${fmt(1 - ru)}" />`;
                if (ru < 0.72) vfxSVG += vfxImpactBurst(endPt.x, endPt.y, ru / 0.72, targetCol, 4, 3, 12);
            }
        }

        const underTransform = Math.abs(tr.underScale - 1) > 0.0005
            ? `transform="translate(${fmt(cr.cx)}, ${fmt(cr.cy)}) scale(${tr.underScale.toFixed(4)}) translate(${fmt(-cr.cx)}, ${fmt(-cr.cy)})"`
            : '';

        overlaySvg.innerHTML = `${defs}<g ${underTransform} opacity="${tr.underOp.toFixed(3)}"><g clip-path="url(#bcfx-card-clip)">${gridSVG}${axesSVG}<g clip-path="url(#bcfx-plot-clip)">${underPlotSVG}</g></g></g>${flyingCardSVG}${ropeSVG}${kBoxSVG}${vfxSVG}`;
    }

    function stepLoop(ts) {
        if (!activeTrans) {
            rafId = null;
            return;
        }
        try {
            const dt = lastTs ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 0.016;
            lastTs = ts;
            stepTransition(dt);
            if (activeTrans) {
                renderOverlay();
                rafId = requestAnimationFrame(stepLoop);
            } else {
                rafId = null;
            }
        } catch (err) {
            console.error('[BoarChartFX] animation error:', err);
            cancel();
        }
    }

    window.BoarChartFX = {
        startSwapTransition,
        startTimeframeTransition,
        onNavChartUpdated,
        getBoarMotionOverride,
        cancel,
        isActive: () => !!activeTrans,
        getDebugState: () => activeTrans ? { kind: activeTrans.kind, dir: activeTrans.dir || activeTrans.flingDir, targetView: activeTrans.targetView || null, age: Number(activeTrans.age.toFixed(2)), dur: activeTrans.dur } : null
    };
})();
