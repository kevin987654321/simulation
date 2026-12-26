// AcornTrade｜新版小山豬圖表物理互動引擎（100% 移植自「新版畫面設計.html」6.2 節）
// 支援：
// 1. 切換圖表（個人資產曲線 NAV ↔ 個股走勢）與切換圖表類型（折線 ↔ K線）：
//    小山豬自即時前蹄射出虛線繩 → 甩飛舊圖表卡（含疊卡底層浮升）→ 折線以絲滑虛線繩織出（含延遲均線）或跳頂迷你 K 線盒震落 K 線棒。
// 2. 切換時間區間（1D / 1W / 1M / 3M / 1Y / All）：
//    放大區間：繩套最右節點往左推縮現有走勢，再向右絲滑續畫新增區段（或彈入新 K 線棒）；
//    縮小區間：繩套截斷節點邊擦除右段邊向右拉展填滿圖表。
// 3. 同步驅動場景小山豬（BoarScene）與頂端小山豬（MobileHeaderBoar）的肢體動作覆寫。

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

    function getChartContainerRect() {
        const el = document.getElementById('chart-container');
        if (!el) return null;
        const r = el.getBoundingClientRect();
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
        const canvas = document.getElementById('navChart');
        if (!canvas || typeof navChart === 'undefined' || !navChart) return null;
        const r = canvas.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        const area = navChart.chartArea;
        if (area && area.right > area.left && area.bottom > area.top) {
            return {
                x0: r.left + area.left,
                x1: r.left + area.right,
                w: area.right - area.left,
                y0: r.top + area.top,
                y1: r.top + area.bottom,
                baseY: r.top + area.bottom,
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
            baseY: r.bottom - 12,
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

    // 從目前真實 navChart 擷取折線座標、均線座標、K 線棒陣列與畫布快照
    function captureLiveNavPlotGeometry() {
        const plot = getPlotViewportRect();
        const theme = getThemeColors();
        if (!plot || typeof navChart === 'undefined' || !navChart) return null;

        const datasets = (navChart.data && navChart.data.datasets) || [];
        const xScale = navChart.scales && navChart.scales.x;
        const yScale = navChart.scales && navChart.scales.y;
        const bodyDs = datasets.find((d) => d && d.label === 'Body');
        const wickDs = datasets.find((d) => d && d.label === 'Wick');
        const maDs = datasets.find((d) => d && d.label === 'MA');
        const lineDs = datasets.find((d) => d && (d.label === 'NAV' || d.label === 'Stock' || d.label === 'NAV_PCT'));

        const points = [];
        const refPoints = [];
        let candles = null;
        let view = 'line';
        let trendCol = theme.up;
        let isUp = true;

        if (bodyDs && Array.isArray(bodyDs.data) && xScale && yScale) {
            view = 'kline';
            candles = [];
            const meta = navChart.getDatasetMeta(datasets.indexOf(bodyDs));
            const total = bodyDs.data.length;
            const visibleMin = typeof xScale.min === 'number' ? Math.max(0, Math.floor(xScale.min)) : 0;
            const visibleMax = typeof xScale.max === 'number' ? Math.min(total - 1, Math.ceil(xScale.max)) : total - 1;
            const spanCount = Math.max(1, visibleMax - visibleMin + 1);
            const barW = clamp((plot.w / spanCount) * 0.62, 2.6, 10.5);

            for (let i = visibleMin; i <= visibleMax; i++) {
                const pair = bodyDs.data[i];
                if (!Array.isArray(pair) || pair[0] == null || pair[1] == null) continue;
                const o = pair[0], c = pair[1];
                const wp = wickDs && Array.isArray(wickDs.data) ? wickDs.data[i] : null;
                const l = (Array.isArray(wp) && wp[0] != null) ? wp[0] : Math.min(o, c);
                const h = (Array.isArray(wp) && wp[1] != null) ? wp[1] : Math.max(o, c);
                const el = meta && meta.data && meta.data[i];
                const cx = plot.canvasLeft + (el && isFinite(el.x) ? el.x : xScale.getPixelForValue(i));
                if (cx < plot.x0 - 4 || cx > plot.x1 + 4) continue;
                const oY = clamp(plot.canvasTop + yScale.getPixelForValue(o), plot.y0, plot.y1);
                const cY = clamp(plot.canvasTop + yScale.getPixelForValue(c), plot.y0, plot.y1);
                const hY = clamp(plot.canvasTop + yScale.getPixelForValue(h), plot.y0, plot.y1);
                const lY = clamp(plot.canvasTop + yScale.getPixelForValue(l), plot.y0, plot.y1);
                const upBar = c >= o;
                candles.push({ i, cx, oY, cY, hY, lY, isUp: upBar, barW });
                points.push({ x: cx, y: cY, v: c });
            }
            if (candles.length >= 2) {
                isUp = points[points.length - 1].v >= points[0].v;
                trendCol = isUp ? theme.up : theme.down;
            }
        } else if (lineDs && Array.isArray(lineDs.data) && xScale && yScale) {
            view = 'line';
            const rawData = lineDs.data;
            const visibleMin = typeof xScale.min === 'number' ? Math.max(0, Math.floor(xScale.min)) : 0;
            const visibleMax = typeof xScale.max === 'number' ? Math.min(rawData.length - 1, Math.ceil(xScale.max)) : rawData.length - 1;
            const rawPts = [];
            for (let i = visibleMin; i <= visibleMax; i++) {
                const v = rawData[i];
                if (v === null || v === undefined || !isFinite(v)) continue;
                const px = plot.canvasLeft + xScale.getPixelForValue(i);
                const py = clamp(plot.canvasTop + yScale.getPixelForValue(v), plot.y0, plot.y1);
                if (isFinite(px) && isFinite(py)) rawPts.push({ x: px, y: py, v });
            }
            // 下採樣至最多 48 點，保持曲線極致滑順且每幀 SVG 運算輕快
            const maxPts = 48;
            if (rawPts.length > maxPts) {
                for (let k = 0; k < maxPts; k++) {
                    const idx = Math.round((k / (maxPts - 1)) * (rawPts.length - 1));
                    points.push(rawPts[idx]);
                }
            } else {
                points.push(...rawPts);
            }
            if (points.length >= 2) {
                isUp = points[points.length - 1].v >= points[0].v;
            }
            trendCol = typeof lineDs.borderColor === 'string' ? lineDs.borderColor : (isUp ? theme.up : theme.down);

            if (maDs && Array.isArray(maDs.data)) {
                const rawMa = [];
                for (let i = visibleMin; i <= visibleMax; i++) {
                    const v = maDs.data[i];
                    if (v === null || v === undefined || !isFinite(v)) continue;
                    const px = plot.canvasLeft + xScale.getPixelForValue(i);
                    const py = clamp(plot.canvasTop + yScale.getPixelForValue(v), plot.y0, plot.y1);
                    if (isFinite(px) && isFinite(py)) rawMa.push({ x: px, y: py, v });
                }
                if (rawMa.length > maxPts) {
                    for (let k = 0; k < maxPts; k++) {
                        const idx = Math.round((k / (maxPts - 1)) * (rawMa.length - 1));
                        refPoints.push(rawMa[idx]);
                    }
                } else {
                    refPoints.push(...rawMa);
                }
            }
        }

        if (points.length < 2) {
            const midY = (plot.y0 + plot.y1) * 0.5;
            points.length = 0;
            points.push({ x: plot.x0, y: midY, v: 100 }, { x: plot.x1, y: midY, v: 100 });
        }
        if (refPoints.length < 2) {
            refPoints.length = 0;
            points.forEach((pt) => refPoints.push({ x: pt.x, y: pt.y, v: pt.v }));
        }

        let snapshotUrl = '';
        try {
            const canvas = document.getElementById('navChart');
            if (canvas && canvas.width > 0 && canvas.height > 0) {
                snapshotUrl = canvas.toDataURL('image/png');
            }
        } catch (e) {}

        const titleEl = document.getElementById('main-chart-title');
        const titleMain = titleEl ? ((titleEl.querySelector('.chart-card-title-main') && titleEl.querySelector('.chart-card-title-main').textContent) || titleEl.textContent || '') : '';
        const titleSub = titleEl ? ((titleEl.querySelector('.chart-card-title-sub') && titleEl.querySelector('.chart-card-title-sub').textContent) || '') : '';

        return {
            view,
            plot,
            points,
            refPoints,
            candles,
            isUp,
            trendCol,
            snapshotUrl,
            titleMain: titleMain.trim(),
            titleSub: titleSub.trim()
        };
    }

    function samplePointsAtU(pts, rawU) {
        if (!pts || pts.length === 0) return { x: 0, y: 0, v: 0 };
        if (pts.length === 1) return pts[0];
        const u = clamp01(rawU);
        const segF = u * (pts.length - 1);
        const i = Math.min(pts.length - 2, Math.floor(segF));
        const t = segF - i;
        return {
            x: lerp(pts[i].x, pts[i + 1].x, t),
            y: lerp(pts[i].y, pts[i + 1].y, t),
            v: lerp(pts[i].v, pts[i + 1].v, t)
        };
    }

    function pointsToPath(pts) {
        if (!pts || pts.length === 0) return '';
        if (pts.length === 1) return `M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`;
        return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`).join(' ');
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
            targetGeom: oldGeom, // 資料更新後由 onNavChartUpdated() 即時換上新幾何
            flingDir,
            weaveDir,
            localAx,
            localAy,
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

        const oldIdx = RANGE_ORDER.indexOf(oldRange);
        const newIdx = RANGE_ORDER.indexOf(newRange);
        const dir = (newIdx >= 0 && oldIdx >= 0) ? (newIdx > oldIdx ? 'larger' : 'smaller') : 'larger';
        const stepDiff = (newIdx >= 0 && oldIdx >= 0) ? Math.abs(newIdx - oldIdx) : 1;
        const splitU = [0.56, 0.42, 0.32, 0.24][clamp(stepDiff - 1, 0, 3)];
        const plot = oldGeom.plot;
        const splitX = plot.x0 + plot.w * splitU;

        if (window.BoarScene && typeof window.BoarScene.wakeForChartAction === 'function') {
            window.BoarScene.wakeForChartAction();
        }

        const initPt = samplePointsAtU(oldGeom.points, dir === 'larger' ? 1.0 : splitU);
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
            activeNodeX: dir === 'larger' ? plot.x1 : splitX,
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
            const plot = tr.targetGeom.plot || tr.oldGeom.plot;
            tr.splitX = plot.x0 + plot.w * tr.splitU;
            if (tr.dir === 'larger') {
                if (t < 0.18) {
                    const rPt = samplePointsAtU(tr.oldGeom.points, 1.0);
                    tr.activeNodeX = plot.x1;
                    tr.activeNodeY = rPt.y;
                } else if (t < 0.58) {
                    const p = easeInOutCubic((t - 0.18) / 0.40);
                    tr.activeNodeX = lerp(plot.x1, tr.splitX, p);
                    const oldR = samplePointsAtU(tr.oldGeom.points, 1.0).y;
                    const newCut = samplePointsAtU(tr.targetGeom.points, tr.splitU).y;
                    tr.activeNodeY = lerp(oldR, newCut, p);
                } else if (t < 1.18) {
                    const p = easeInOutCubic((t - 0.58) / 0.60);
                    const u = lerp(tr.splitU, 1.0, p);
                    const pt = samplePointsAtU(tr.targetGeom.points, u);
                    tr.activeNodeX = pt.x;
                    tr.activeNodeY = pt.y;
                } else {
                    const endPt = samplePointsAtU(tr.targetGeom.points, 1.0);
                    tr.activeNodeX = endPt.x;
                    tr.activeNodeY = endPt.y;
                }
            } else {
                if (t < 0.18) {
                    const cutPt = samplePointsAtU(tr.oldGeom.points, tr.splitU);
                    tr.activeNodeX = tr.splitX;
                    tr.activeNodeY = cutPt.y;
                } else if (t < 0.98) {
                    const p = easeInOutCubic((t - 0.18) / 0.80);
                    tr.activeNodeX = lerp(tr.splitX, plot.x1, p);
                    const oldCutY = samplePointsAtU(tr.oldGeom.points, tr.splitU).y;
                    const newEndY = samplePointsAtU(tr.targetGeom.points, 1.0).y;
                    tr.activeNodeY = lerp(oldCutY, newEndY, p);
                } else {
                    const endPt = samplePointsAtU(tr.targetGeom.points, 1.0);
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

        // 疊卡底層浮升動畫（#chart-container）
        const container = document.getElementById('chart-container');
        if (container) {
            const riseU = easeOutBack(invLerp(0.30, 0.56, t), 0.75);
            const underScale = lerp(0.968, 1.0, riseU);
            const underOp = lerp(0.84, 1.0, invLerp(0.24, 0.48, t));
            container.style.transform = `scale(${underScale.toFixed(4)})`;
            container.style.opacity = underOp.toFixed(3);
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
            const h = Math.max(3, Math.abs(cd.cY - cd.oY));
            return `<g>
                <line x1="${fmt(cd.cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cd.cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="1.25" stroke-linecap="round" />
                <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(h)}" rx="1.6" fill="${col}" fill-opacity="0.92" />
            </g>`;
        }).join('');
    }

    function renderChartGridBackground(plot, ink) {
        const h = plot.y1 - plot.y0;
        const w = plot.w;
        let out = `<g stroke="${ink}" stroke-linecap="round">`;
        for (const frac of [0.20, 0.50, 0.80]) {
            const gy = plot.y0 + h * frac;
            out += `<line x1="${fmt(plot.x0)}" y1="${fmt(gy)}" x2="${fmt(plot.x1)}" y2="${fmt(gy)}" stroke-width="0.75" stroke-dasharray="2 5" opacity="0.11" />`;
            out += `<line x1="${fmt(plot.x1 - 8)}" y1="${fmt(gy)}" x2="${fmt(plot.x1)}" y2="${fmt(gy)}" stroke-width="1" opacity="0.22" />`;
        }
        out += `</g><line x1="${fmt(plot.x0)}" y1="${fmt(plot.baseY)}" x2="${fmt(plot.x1)}" y2="${fmt(plot.baseY)}" stroke="${ink}" stroke-width="0.85" opacity="0.18" />`;
        out += `<g stroke="${ink}" stroke-width="0.95" stroke-linecap="round" opacity="0.24">`;
        for (let i = 0; i < 5; i++) {
            const tx = plot.x0 + w * (0.08 + i * 0.21);
            out += `<line x1="${fmt(tx)}" y1="${fmt(plot.baseY)}" x2="${fmt(tx)}" y2="${fmt(plot.baseY + 4.5)}" />`;
        }
        return out + '</g>';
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
        const targetCol = targetGeom.trendCol || (targetGeom.isUp ? up : down);
        const oldCol = tr.oldGeom.trendCol || (tr.oldGeom.isUp ? up : down);

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        overlaySvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

        const defs = `
            <defs>
                <linearGradient id="bcfx-grad-target" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="${targetCol}" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="${targetCol}" stop-opacity="0" />
                </linearGradient>
                <linearGradient id="bcfx-grad-old" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="${oldCol}" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="${oldCol}" stop-opacity="0" />
                </linearGradient>
                <clipPath id="bcfx-plot-clip">
                    <rect x="${fmt(cr.x + 2)}" y="${fmt(cr.y + 2)}" width="${fmt(cr.w - 4)}" height="${fmt(cr.h - 4)}" rx="16" />
                </clipPath>
            </defs>
        `;

        // =====================================================================
        // A. 時間區間切換（放大：推縮左移＋續畫右段；縮小：截斷擦除＋拉右展開）
        // =====================================================================
        if (tr.kind === 'tf') {
            const nx = tr.activeNodeX;
            const ny = tr.activeNodeY;
            const isKline = targetGeom.view === 'kline' && targetGeom.candles && targetGeom.candles.length > 0;
            let plotSVG = renderChartGridBackground(plot, ink);
            let ropeSVG = '';
            let vfxSVG = '';

            if (tr.dir === 'larger') {
                if (t < 0.18) {
                    if (isKline && tr.oldGeom.candles) {
                        plotSVG += renderStaticCandles(tr.oldGeom.candles, theme);
                    } else {
                        const ld = pointsToPath(tr.oldGeom.points);
                        const ad = `${ld} L ${fmt(tr.oldGeom.points[tr.oldGeom.points.length - 1].x)} ${fmt(plot.baseY)} L ${fmt(tr.oldGeom.points[0].x)} ${fmt(plot.baseY)} Z`;
                        plotSVG += `<path d="${ad}" fill="url(#bcfx-grad-old)" />
                            <path d="${pointsToPath(tr.oldGeom.refPoints)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${ld}" fill="none" stroke="${oldCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />`;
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
                            const dynW = clamp(((nx - plot.x0) / Math.max(1, oldC.length)) * 0.58, 2.4, oc.barW);
                            const keepOp = idx < kKeep ? 1 : (1 - easeInQuad(invLerp(0.55, 1.0, pushP)));
                            const top = Math.min(oY, cY);
                            const bh = Math.max(3, Math.abs(cY - oY));
                            return `<g opacity="${fmt(keepOp)}">
                                <line x1="${fmt(cx)}" y1="${fmt(hY)}" x2="${fmt(cx)}" y2="${fmt(lY)}" stroke="${col}" stroke-width="1.15" stroke-linecap="round" />
                                <rect x="${fmt(cx - dynW * 0.5)}" y="${fmt(top)}" width="${fmt(dynW)}" height="${fmt(bh)}" rx="1.4" fill="${col}" fill-opacity="0.90" />
                            </g>`;
                        }).join('');
                    } else {
                        const segs = 36;
                        const pts = [];
                        const refPts = [];
                        for (let k = 0; k <= segs; k++) {
                            const frac = k / segs;
                            const x = lerp(plot.x0, nx, frac);
                            const y = lerp(samplePointsAtU(tr.oldGeom.points, frac).y, samplePointsAtU(targetGeom.points, frac * tr.splitU).y, pushP);
                            pts.push({ x, y });
                            const ry = lerp(samplePointsAtU(tr.oldGeom.refPoints, frac).y, samplePointsAtU(targetGeom.refPoints, frac * tr.splitU).y, pushP);
                            refPts.push({ x, y: ry });
                        }
                        const ld = pointsToPath(pts);
                        const ad = `${ld} L ${fmt(nx)} ${fmt(plot.baseY)} L ${fmt(plot.x0)} ${fmt(plot.baseY)} Z`;
                        plotSVG += `<path d="${ad}" fill="url(#${activeGrad})" />
                            <path d="${pointsToPath(refPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${ld}" fill="none" stroke="${activeCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />
                            <line x1="${fmt(nx)}" y1="${fmt(plot.y0)}" x2="${fmt(nx)}" y2="${fmt(plot.baseY)}" stroke="${activeCol}" stroke-width="0.9" stroke-dasharray="2 3" opacity="0.34" />`;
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
                            const bh = Math.max(3, Math.abs(cd.cY - cd.oY));
                            const midY = top + bh * 0.5;
                            return `<g transform="translate(${fmt(cd.cx)}, ${fmt(midY + dy)}) scale(1, ${fmt(syS)}) translate(${fmt(-cd.cx)}, ${fmt(-midY)})" opacity="${fmt(op)}">
                                <line x1="${fmt(cd.cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cd.cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="1.25" stroke-linecap="round" />
                                <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="1.6" fill="${col}" fill-opacity="0.92" />
                            </g>${popSpark}`;
                        }).join('');
                    } else {
                        const curU = lerp(tr.splitU, 1.0, drawP);
                        const steps = 48;
                        const allPts = [];
                        const leadPts = [];
                        const leadStartU = Math.max(tr.splitU, curU - 0.18);
                        for (let k = 0; k <= steps; k++) {
                            const u = (k / steps) * curU;
                            const base = samplePointsAtU(targetGeom.points, u);
                            let y = base.y;
                            if (u > tr.splitU) {
                                const lag = curU - u;
                                const silk = Math.sin(lag * 34 - t * 18) * Math.exp(-lag * 11) * 6.5 * (1 - Math.pow(drawP, 5));
                                y = clamp(base.y + silk, plot.y0 - 6, plot.baseY - 2);
                            }
                            const pt = { x: base.x, y };
                            allPts.push(pt);
                            if (u >= leadStartU) leadPts.push(pt);
                        }
                        const refDrawP = easeInOutCubic(clamp01((t - 0.66) / 0.64));
                        const refCurU = lerp(tr.splitU, 1.0, refDrawP);
                        const refPts = [];
                        for (let k = 0; k <= steps; k++) {
                            const u = (k / steps) * refCurU;
                            const base = samplePointsAtU(targetGeom.refPoints, u);
                            refPts.push({ x: base.x, y: base.y });
                        }
                        const fullD = pointsToPath(allPts);
                        const areaD = `${fullD} L ${fmt(allPts[allPts.length - 1].x)} ${fmt(plot.baseY)} L ${fmt(allPts[0].x)} ${fmt(plot.baseY)} Z`;
                        const leadD = leadPts.length >= 2 ? pointsToPath(leadPts) : '';
                        plotSVG += `<path d="${areaD}" fill="url(#bcfx-grad-target)" />
                            <path d="${pointsToPath(refPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${fullD}" fill="none" stroke="${targetCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />
                            ${leadD && drawP < 0.98 ? `<path d="${leadD}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 32)}" opacity="${fmt(0.9 * (1 - invLerp(0.86, 1.0, drawP)))}" />` : ''}`;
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
                        const ld = pointsToPath(tr.oldGeom.points);
                        const ad = `${ld} L ${fmt(tr.oldGeom.points[tr.oldGeom.points.length - 1].x)} ${fmt(plot.baseY)} L ${fmt(tr.oldGeom.points[0].x)} ${fmt(plot.baseY)} Z`;
                        plotSVG += `<path d="${ad}" fill="url(#bcfx-grad-old)" />
                            <path d="${pointsToPath(tr.oldGeom.refPoints)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${ld}" fill="none" stroke="${oldCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />`;
                    }
                    if (cutAlpha > 0) {
                        plotSVG += `<line x1="${fmt(tr.splitX)}" y1="${fmt(plot.y0)}" x2="${fmt(tr.splitX)}" y2="${fmt(plot.baseY)}" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 3" opacity="${fmt(cutAlpha * 0.55)}" />`;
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
                            const bh = Math.max(3, Math.abs(cd.cY - cd.oY));
                            return `<g>
                                <line x1="${fmt(cx)}" y1="${fmt(cd.hY)}" x2="${fmt(cx)}" y2="${fmt(cd.lY)}" stroke="${col}" stroke-width="1.2" stroke-linecap="round" />
                                <rect x="${fmt(cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="1.6" fill="${col}" fill-opacity="0.90" />
                            </g>`;
                        }).join('');
                    } else {
                        const segs = 36;
                        const keptPts = [];
                        const keptRefPts = [];
                        for (let k = 0; k <= segs; k++) {
                            const frac = k / segs;
                            const x = lerp(plot.x0, nx, frac);
                            const y = lerp(samplePointsAtU(tr.oldGeom.points, frac * tr.splitU).y, samplePointsAtU(targetGeom.points, frac).y, pullP);
                            keptPts.push({ x, y });
                            const ry = lerp(samplePointsAtU(tr.oldGeom.refPoints, frac * tr.splitU).y, samplePointsAtU(targetGeom.refPoints, frac).y, pullP);
                            keptRefPts.push({ x, y: ry });
                        }
                        const ld = pointsToPath(keptPts);
                        const ad = `${ld} L ${fmt(nx)} ${fmt(plot.baseY)} L ${fmt(plot.x0)} ${fmt(plot.baseY)} Z`;
                        const activeCol = pullP > 0.35 ? targetCol : oldCol;
                        const activeGrad = pullP > 0.35 ? 'bcfx-grad-target' : 'bcfx-grad-old';
                        plotSVG += `<path d="${ad}" fill="url(#${activeGrad})" />
                            <path d="${pointsToPath(keptRefPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${ld}" fill="none" stroke="${activeCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />
                            <line x1="${fmt(nx)}" y1="${fmt(plot.y0)}" x2="${fmt(nx)}" y2="${fmt(plot.baseY)}" stroke="${ink}" stroke-width="1.1" stroke-dasharray="2.5 3.5" opacity="0.45" />`;
                    }
                    const u = (t - 0.18) / 0.80;
                    const pluck = Math.sin(t * 72) * 1.4 * Math.sin(Math.PI * u);
                    const mx = (sx + nx) * 0.5 + pluck;
                    const my = (sy + ny) * 0.5 + 4 * (1 - u);
                    ropeSVG = `<path d="M ${fmt(sx)} ${fmt(sy)} Q ${fmt(mx)} ${fmt(my)}, ${fmt(nx)} ${fmt(ny)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(t * 28)}" opacity="0.94" />
                        <circle cx="${fmt(nx)}" cy="${fmt(ny)}" r="3.4" fill="${cardBg}" stroke="${targetCol}" stroke-width="1.6" />`;
                    if (t < 0.31) vfxSVG += vfxImpactBurst(tr.splitX, ny, (t - 0.18) / 0.13, ink, 5, 3, 12);
                } else {
                    if (isKline) {
                        plotSVG += renderStaticCandles(targetGeom.candles, theme);
                    } else {
                        const ld = pointsToPath(targetGeom.points);
                        const ad = `${ld} L ${fmt(targetGeom.points[targetGeom.points.length - 1].x)} ${fmt(plot.baseY)} L ${fmt(targetGeom.points[0].x)} ${fmt(plot.baseY)} Z`;
                        plotSVG += `<path d="${ad}" fill="url(#bcfx-grad-target)" />
                            <path d="${pointsToPath(targetGeom.refPoints)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" opacity="0.20" />
                            <path d="${ld}" fill="none" stroke="${targetCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.96" />`;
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

            overlaySvg.innerHTML = `${defs}<g clip-path="url(#bcfx-plot-clip)">${plotSVG}</g>${ropeSVG}${vfxSVG}`;
            return;
        }

        // =====================================================================
        // B. 模式／類型切換（甩飛舊圖表卡 ＋ 折線虛線繩織線 或 跳頂方塊震落 K 線棒）
        // =====================================================================
        const c = tr.card;
        let underPlotSVG = renderChartGridBackground(plot, ink);
        let flyingCardSVG = '';
        let ropeSVG = '';
        let kBoxSVG = '';
        let vfxSVG = '';

        // 1. 底層新圖表揭示（折線絲滑織線 / K線交錯震落）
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
                    const bh = Math.max(3, Math.abs(cd.cY - cd.oY));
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
                        <line x1="${fmt(cd.cx)}" y1="${fmt(hY)}" x2="${fmt(cd.cx)}" y2="${fmt(lY)}" stroke="${col}" stroke-width="1.25" stroke-linecap="round" />
                        <rect x="${fmt(cd.cx - cd.barW * 0.5)}" y="${fmt(top)}" width="${fmt(cd.barW)}" height="${fmt(bh)}" rx="1.6" fill="${col}" fill-opacity="0.92" />
                    </g>${landSpark}`;
                }).join('');
            }
        } else if (t >= 0.68) {
            const p = easeInOutCubic(clamp01((t - 0.68) / 0.64));
            const refReveal = clamp01((t - 0.86) / 0.64);
            if (p > 0.002) {
                const steps = Math.max(12, Math.round(52 * p));
                const settledPts = [];
                const leadingPts = [];
                const leadStart = Math.max(0, p - 0.24);
                for (let k = 0; k <= steps; k++) {
                    const frac = (k / steps) * p;
                    const curveU = tr.weaveDir > 0 ? frac : 1 - frac;
                    const base = samplePointsAtU(targetGeom.points, curveU);
                    const lag = p - frac;
                    const silkWave = Math.sin(lag * 32 - t * 16) * Math.exp(-lag * 10.5) * 7.2 * (1 - Math.pow(p, 5));
                    const pt = { x: base.x, y: clamp(base.y + silkWave, plot.y0 - 8, plot.baseY - 2) };
                    settledPts.push(pt);
                    if (frac >= leadStart) leadingPts.push(pt);
                }
                const fullD = pointsToPath(settledPts);
                const areaD = `${fullD} L ${fmt(settledPts[settledPts.length - 1].x)} ${fmt(plot.baseY)} L ${fmt(settledPts[0].x)} ${fmt(plot.baseY)} Z`;
                const leadD = leadingPts.length >= 2 ? pointsToPath(leadingPts) : '';
                const solidOp = easeOutQuad(invLerp(0.06, 0.42, p));

                let refMarkup = '';
                if (refReveal > 0.004) {
                    const refP = easeOutCubic(refReveal);
                    const refOp = easeInOutCubic(clamp01(refReveal * 1.18)) * 0.22;
                    const refSteps = Math.max(10, Math.round(40 * refP));
                    const refPts = [];
                    for (let k = 0; k <= refSteps; k++) {
                        const frac = (k / refSteps) * refP;
                        const curveU = tr.weaveDir > 0 ? frac : 1 - frac;
                        const base = samplePointsAtU(targetGeom.refPoints, curveU);
                        const lag = refP - frac;
                        const drift = Math.sin(lag * 22 - t * 9) * Math.exp(-lag * 13) * 2.2 * (1 - Math.pow(refP, 4));
                        refPts.push({ x: base.x, y: clamp(base.y + drift, plot.y0 + 4, plot.baseY - 4) });
                    }
                    refMarkup = `<path d="${pointsToPath(refPts)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3 4" stroke-linecap="round" opacity="${fmt(refOp)}" />`;
                }

                underPlotSVG += `<path d="${areaD}" fill="url(#bcfx-grad-target)" opacity="${fmt(solidOp * 0.95)}" />
                    ${refMarkup}
                    <path d="${fullD}" fill="none" stroke="${targetCol}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(solidOp * 0.96)}" />
                    ${leadD ? `<path d="${leadD}" fill="none" stroke="${ink}" stroke-width="1.55" stroke-linecap="round" stroke-dasharray="4.5 3.5" stroke-dashoffset="${fmt(-t * 28)}" opacity="${fmt(0.92 * (1 - invLerp(0.90, 1.0, p)))}" />` : ''}`;
            }
        }

        // 2. 甩飛中的舊圖表卡（含真實舊畫布快照＋氣流風線）
        const offDist = Math.abs(c.cx - cr.cx);
        if (offDist < Math.max(540, vw * 0.85)) {
            const edgeFade = 1 - easeInQuad(invLerp(cr.w * 0.85, cr.w * 1.55, offDist));
            const liftScale = t < 0.32 ? lerp(1.0, 1.015, invLerp(0.19, 0.32, t)) : 1.015;
            const imgMarkup = tr.oldGeom.snapshotUrl
                ? `<image href="${tr.oldGeom.snapshotUrl}" x="${fmt(tr.oldGeom.plot.canvasLeft)}" y="${fmt(tr.oldGeom.plot.canvasTop)}" width="${fmt(tr.oldGeom.plot.canvasW)}" height="${fmt(tr.oldGeom.plot.canvasH)}" preserveAspectRatio="none" />`
                : `<path d="${pointsToPath(tr.oldGeom.points)}" fill="none" stroke="${oldCol}" stroke-width="2" />`;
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
            const startPt = samplePointsAtU(targetGeom.points, startCurveU);
            const endPt = samplePointsAtU(targetGeom.points, 1 - startCurveU);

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
                const tip = samplePointsAtU(targetGeom.points, curveU);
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

        overlaySvg.innerHTML = `${defs}<g clip-path="url(#bcfx-plot-clip)">${underPlotSVG}</g>${flyingCardSVG}${ropeSVG}${kBoxSVG}${vfxSVG}`;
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
