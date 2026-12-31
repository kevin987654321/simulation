// AcornTrade｜手機版專屬小山豬極簡線條彈出通知引擎＋客製設定頁（電腦版不啟用）
// 完整替換移植自「boar_notification_art_(1).html」全部 9 款原創逐幀分鏡美術（01–05 基礎款＋06–09 四大情境專屬款），
// 並結合單隻小山豬跨區接力（互動場景 ↔ 頂端列）與快速連發零瞬移銜接狀態機（同類聚合／雙層頂推／無縫接替）。

(function () {
    'use strict';

    const STORAGE_KEY = 'acorn_mobile_notif_cfg';
    const BOAR_RENDER_SCALE = 0.44;
    const HEADER_HOME_X = 336;
    const HEADER_LEDGE_Y = 96;
    const HEADER_BOAR_Y = 95.1;

    const CORE_STYLE_IDS = ['folded-note', 'meteor-boop', 'dewdrop-pounce', 'pendulum-flick', 'rolling-pebble'];

    const DEFAULT_CFG = {
        enabled: true,
        defaultStyle: 'folded-note',
        policy: 'combo', // 'combo' | 'cascade' | 'swap'
        holdSec: 3.0,
        speed: 1.0,
        autoReturnToScene: true,
        ink: '#FFFFFF',
        cardBg: '#0B0B0D'
    };

    const INK_PRESETS = ['#FFFFFF', '#E5E7EB', '#00D4FF', '#34D399', '#FBBF24', '#F87171'];

    const POLICIES = [
        { id: 'combo',   name: '同類聚合 + 頂推', desc: '同事件連發自動合併 ×N 並補滿倒數；不同事件平滑頂推至次層。' },
        { id: 'cascade', name: '頂推擠出（雙層）', desc: '每則獨立進場，舊卡縮放 0.94 淡退滑降至次層，上限 2 格。' },
        { id: 'swap',    name: '無縫接替（單格）', desc: '始終保持 1 格極簡版面，新通知到達瞬間舊卡加速收離讓位。' }
    ];

    // =========================================================================
    // 1. MATH, EASING & KINEMATICS TOOLKIT（100% 對齊原檔）
    // =========================================================================
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const invLerp = (a, b, t) => clamp01((t - a) / (b - a));
    const lerp = (a, b, u) => a + (b - a) * u;
    const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2) : '0');

    const easeOutCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
    const easeInCubic = (u) => Math.pow(clamp01(u), 3);
    const easeInOutCubic = (u) => {
        u = clamp01(u);
        return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    };
    const easeOutQuart = (u) => 1 - Math.pow(1 - clamp01(u), 4);
    const easeOutQuad = (u) => 1 - (1 - clamp01(u)) * (1 - clamp01(u));
    const easeInQuad = (u) => clamp01(u) * clamp01(u);
    const easeOutBack = (u, s = 1.6) => {
        u = clamp01(u);
        return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
    };
    const easeInBack = (u, s = 1.5) => {
        u = clamp01(u);
        return (s + 1) * u * u * u - s * u * u;
    };
    const easeOutExpo = (u) => {
        u = clamp01(u);
        return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
    };
    const bell = (u) => Math.sin(Math.PI * clamp01(u));
    const dampedWave = (u, freq = 2.2, damp = 4.6) => {
        u = clamp01(u);
        return Math.sin(u * Math.PI * 2 * freq) * Math.exp(-damp * u) * (1 - u);
    };

    function computeTrot(u, steps = 3, stride = 7.5, lift = 9.5) {
        u = clamp01(u);
        const env = Math.sin(Math.PI * u);
        const phase = u * steps * Math.PI * 2;
        return {
            frontLegX: -Math.cos(phase) * stride * env,
            frontLegY: -Math.max(0, Math.sin(phase)) * lift * env,
            backLegX: Math.cos(phase) * stride * env,
            backLegY: -Math.max(0, -Math.sin(phase)) * lift * env,
            hopY: -Math.abs(Math.sin(phase)) * 3.0 * env,
            rot: Math.sin(phase) * 3.4 * env,
            bellyLift: -Math.abs(Math.sin(phase)) * 1.8 * env
        };
    }

    function computeHopTurn(u, fromDir, toDir, hopH = 7.5) {
        u = clamp01(u);
        const half = u < 0.5 ? (u * 2) : ((1 - u) * 2);
        const dir = u < 0.5 ? fromDir : toDir;
        const mag = lerp(1.0, 0.34, Math.pow(half, 1.5));
        return {
            flipX: dir * mag,
            hopY: -Math.sin(Math.PI * u) * hopH,
            scaleY: 1 + 0.10 * Math.sin(Math.PI * u)
        };
    }

    function idleBlinkAt(t, blinkT, dur = 0.19) {
        if (t < blinkT || t > blinkT + dur) return 0;
        const u = (t - blinkT) / dur;
        return Math.pow(Math.sin(Math.PI * u), 1.4);
    }

    function escapeXml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function truncateDisplayText(str, maxWeightedLen) {
        const s = String(str || '').trim();
        let w = 0;
        let out = '';
        for (const ch of s) {
            const cw = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 1.85 : 1;
            if (w + cw > maxWeightedLen) return out + '…';
            w += cw;
            out += ch;
        }
        return out;
    }

    function normalizeHex(val, fallback) {
        if (typeof val !== 'string') return fallback;
        let v = val.trim().toUpperCase();
        if (!v.startsWith('#')) v = '#' + v;
        if (/^#[0-9A-F]{3}$/.test(v)) {
            v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
        }
        return /^#[0-9A-F]{6}$/.test(v) ? v : fallback;
    }

    function hexToRgbaStr(hex, alpha) {
        const h = normalizeHex(hex, '#FFFFFF').slice(1);
        const r = parseInt(h.slice(0, 2), 16);
        const g = parseInt(h.slice(2, 4), 16);
        const b = parseInt(h.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    // ---------- Settings Storage ----------
    let cfg = loadCfg();

    function loadCfg() {
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
        } catch (e) {
            saved = {};
        }
        const styleId = CORE_STYLE_IDS.includes(saved.defaultStyle) ? saved.defaultStyle : DEFAULT_CFG.defaultStyle;
        const policy = ['combo', 'cascade', 'swap'].includes(saved.policy) ? saved.policy : DEFAULT_CFG.policy;
        const holdSec = clamp(Number(saved.holdSec) || DEFAULT_CFG.holdSec, 1.5, 6.0);
        const speed = clamp(Number(saved.speed) || DEFAULT_CFG.speed, 0.5, 1.5);
        return {
            enabled: saved.enabled !== false,
            defaultStyle: styleId,
            policy,
            holdSec: Math.round(holdSec * 10) / 10,
            speed: Math.round(speed * 4) / 4,
            autoReturnToScene: saved.autoReturnToScene !== false,
            ink: normalizeHex(saved.ink, DEFAULT_CFG.ink),
            cardBg: normalizeHex(saved.cardBg, DEFAULT_CFG.cardBg)
        };
    }

    function saveCfg() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
        } catch (e) {}
    }

    function getTheme() {
        return {
            ink: cfg.ink || '#FFFFFF',
            inkSub: hexToRgbaStr(cfg.ink || '#FFFFFF', 0.54),
            cardBg: cfg.cardBg || '#0B0B0D'
        };
    }

    // =========================================================================
    // 2. EXACT ORIGINAL LITTLE BOAR SVG — PARAMETRIC BEZIER SKELETAL RIG
    // =========================================================================
    const HEAD_PIVOT_X = 53.0;
    const HEAD_PIVOT_Y = 47.0;

    function deformPt(x, y, rig, wHead = 0, wSnoutX = 0, wSnoutY = 0, wFLX = 0, wFLY = 0, wBLX = 0, wBLY = 0, wBelly = 0, wArch = 0, wRump = 0) {
        let px = x;
        let py = y;
        if (rig.snoutWiggle) {
            px += wSnoutX * rig.snoutWiggle;
            py += wSnoutY * rig.snoutWiggle;
        }
        if (rig.frontLegX || rig.frontLegY) {
            px += wFLX * (rig.frontLegX || 0);
            py += wFLY * (rig.frontLegY || 0);
        }
        if (rig.backLegX || rig.backLegY) {
            px += wBLX * (rig.backLegX || 0);
            py += wBLY * (rig.backLegY || 0);
        }
        if (rig.bellyLift) py += wBelly * rig.bellyLift;
        if (rig.backArch) py -= wArch * rig.backArch;
        if (rig.rumpShift) px += wRump * rig.rumpShift;
        if (rig.headPitch && wHead > 0) {
            const rad = (rig.headPitch * wHead * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const dx = px - HEAD_PIVOT_X;
            const dy = py - HEAD_PIVOT_Y;
            px = HEAD_PIVOT_X + dx * cos - dy * sin;
            py = HEAD_PIVOT_Y + dx * sin + dy * cos;
        }
        return [px, py];
    }

    function buildBoarSVG(pose, rig, inkColor, opacity = 1) {
        const p = (x, y, ...w) => {
            const [nx, ny] = deformPt(x, y, rig, ...w);
            return `${fmt(nx)} ${fmt(ny)}`;
        };
        const headD = [
            `M ${p(12.0, 41.4, 1.00, -0.5, -1.5)}`,
            `C ${p(15.2, 25.5, 0.94, 0, -0.8)}, ${p(25.8, 18.2, 0.86)}, ${p(39.5, 18.2, 0.76, 0, 0, 0, 0, 0, 0, 0, 0.35)}`,
            `C ${p(51.5, 18.2, 0.60, 0, 0, 0, 0, 0, 0, 0, 0.45)}, ${p(60.2, 25.5, 0.42, 0, 0, 0, 0, 0, 0, 0, 0.32)}, ${p(62.2, 36.2, 0.28)}`
        ].join(' ');
        const bodyD = [
            `M ${p(26.6, 54.8, 1.00, -0.8, -1.9)}`,
            `C ${p(27.8, 49.0, 1.00, -0.6, -2.0)}, ${p(23.8, 43.5, 1.00, -1.0, -2.2)}, ${p(18.2, 43.5, 1.00, -1.2, -2.4)}`,
            `C ${p(13.6, 43.5, 1.00, -1.4, -2.4)}, ${p(10.6, 46.4, 1.00, -1.5, -2.2)}, ${p(10.6, 50.8, 1.00, -1.5, -1.8)}`,
            `C ${p(10.6, 61.5, 0.92, -0.8, -0.9)}, ${p(20.8, 67.6, 0.80)}, ${p(33.0, 67.6, 0.66)}`,
            `C ${p(42.5, 67.6, 0.46)}, ${p(48.0, 63.8, 0.26)}, ${p(51.2, 58.8, 0.14)}`,
            `C ${p(53.12, 55.8, 0.06)}, ${p(54.6, 53.5, 0)}, ${p(56.6, 53.5, 0)}`,
            `C ${p(58.6, 53.5, 0)}, ${p(59.8, 55.0, 0)}, ${p(59.4, 56.8, 0)}`,
            `C ${p(57.7, 64.4, 0, 0, 0, 0.25, 0.20)}, ${p(40.5, 72.0, 0, 0, 0, 0.78, 0.65)}, ${p(38.5, 82.8, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(45.8, 82.5, 0, 0, 0, 0.80, 0.72, 0, 0, 0.20)}, ${p(51.5, 69.8, 0, 0, 0, 0.15, 0.15, 0, 0, 0.85)}, ${p(62.5, 69.8, 0, 0, 0, 0, 0, 0, 0, 1.00)}`,
            `C ${p(71.5, 69.8, 0, 0, 0, 0, 0, 0.20, 0.15, 0.80)}, ${p(73.0, 82.8, 0, 0, 0, 0, 0, 0.80, 0.75)}, ${p(78.0, 82.8, 0, 0, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(83.2, 82.8, 0, 0, 0, 0, 0, 0.78, 0.70, 0, 0, 0.35)}, ${p(90.0, 71.0, 0, 0, 0, 0, 0, 0.22, 0.18, 0, 0.25, 0.85)}, ${p(90.0, 56.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.45, 1.00)}`,
            `C ${p(90.0, 36.0, 0, 0, 0, 0, 0, 0, 0, 0, 0.80, 0.65)}, ${p(75.5, 24.2, 0, 0, 0, 0, 0, 0, 0, 0, 1.00, 0.20)}, ${p(57.0, 24.2, 0.14, 0, 0, 0, 0, 0, 0, 0, 0.85)}`,
            `C ${p(52.0, 24.2, 0.24, 0, 0, 0, 0, 0, 0, 0, 0.60)}, ${p(47.5, 24.8, 0.32, 0, 0, 0, 0, 0, 0, 0, 0.40)}, ${p(44.0, 25.6, 0.38, 0, 0, 0, 0, 0, 0, 0, 0.25)}`
        ].join(' ');

        const [exBase, eyBase] = deformPt(36.5, 43.0, rig, 0.90);
        const ex = exBase + (rig.eyeLookX || 0);
        const ey = eyBase + (rig.eyeLookY || 0);
        const eyeMode = rig.eyeMode || 'normal';
        const blink = clamp01(rig.blinkAmt || 0);
        const eScale = rig.eyeScale || 1;

        let eyeMarkup = '';
        if (eyeMode === 'happy') {
            eyeMarkup = `<path d="M ${fmt(ex - 4.2)} ${fmt(ey + 1.4)} Q ${fmt(ex)} ${fmt(ey - 4.0)} ${fmt(ex + 4.2)} ${fmt(ey + 1.4)}" fill="none" stroke="${inkColor}" stroke-width="3.9" stroke-linecap="round" />`;
        } else if (eyeMode === 'focused') {
            eyeMarkup = `<path d="M ${fmt(ex - 3.8)} ${fmt(ey - 0.8)} L ${fmt(ex + 3.2)} ${fmt(ey + 1.1)}" fill="none" stroke="${inkColor}" stroke-width="4.2" stroke-linecap="round" />`;
        } else if (blink > 0.02) {
            const rx = 3.2 * eScale * (1 + blink * 0.22);
            const ry = Math.max(0.45, 3.2 * eScale * (1 - blink * 0.88));
            eyeMarkup = `<ellipse cx="${fmt(ex)}" cy="${fmt(ey)}" rx="${fmt(rx)}" ry="${fmt(ry)}" fill="${inkColor}" />`;
        } else {
            eyeMarkup = `<circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="${fmt(3.2 * eScale)}" fill="${inkColor}" />`;
        }

        const sx = (pose.scaleX ?? 1) * (pose.flipX ?? 1) * BOAR_RENDER_SCALE;
        const sy = (pose.scaleY ?? 1) * BOAR_RENDER_SCALE;
        const rot = pose.rot ?? 0;
        const x = pose.x ?? HEADER_HOME_X;
        const y = pose.y ?? HEADER_BOAR_Y;

        return `<g transform="translate(${fmt(x)}, ${fmt(y)}) rotate(${fmt(rot)}) scale(${fmt(sx)}, ${fmt(sy)}) translate(-50, -82.8)" opacity="${fmt(opacity)}">
            <g fill="none" stroke="${inkColor}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                <path d="${headD}" />
                <path d="${bodyD}" />
            </g>
            ${eyeMarkup}
        </g>`;
    }

    // =========================================================================
    // 3. MINIMALIST LINE-ART VFX PRIMITIVES（100% 對應原檔 9 組純線條特效）
    // =========================================================================
    function vfxAlertTicks(cx, cy, u, ink, count = 3, spread = 52) {
        if (u <= 0 || u >= 1) return '';
        const rIn = lerp(3, 12, easeOutQuad(u));
        const rOut = lerp(8, 17, easeOutCubic(u));
        const op = u < 0.2 ? u / 0.2 : 1 - easeInQuad((u - 0.2) / 0.8);
        if (rOut <= rIn + 0.5 || op <= 0.01) return '';
        let out = `<g stroke="${ink}" stroke-width="1.35" stroke-linecap="round" opacity="${fmt(op * 0.88)}">`;
        for (let i = 0; i < count; i++) {
            const frac = count === 1 ? 0 : (i / (count - 1) - 0.5);
            const rad = ((-98 + frac * spread) * Math.PI) / 180;
            out += `<line x1="${fmt(cx + Math.cos(rad) * rIn)}" y1="${fmt(cy + Math.sin(rad) * rIn)}" x2="${fmt(cx + Math.cos(rad) * rOut)}" y2="${fmt(cy + Math.sin(rad) * rOut)}" />`;
        }
        return out + '</g>';
    }

    function vfxImpactBurst(cx, cy, u, ink, rays = 6, baseR = 6, maxR = 20) {
        if (u <= 0 || u >= 1) return '';
        const op = u < 0.15 ? u / 0.15 : 1 - easeOutQuad((u - 0.15) / 0.85);
        const r1 = lerp(baseR, maxR, easeOutCubic(u));
        const r2 = lerp(baseR + 4, maxR + 8, easeOutExpo(u));
        if (op <= 0.01) return '';
        let out = `<g stroke="${ink}" stroke-linecap="round" opacity="${fmt(op * 0.92)}">`;
        for (let i = 0; i < rays; i++) {
            const angle = (i / rays) * Math.PI * 2 - 0.45;
            const alt = i % 2 === 0 ? 1 : 0.72;
            const sw = i % 2 === 0 ? 1.55 : 1.1;
            out += `<line stroke-width="${sw}" x1="${fmt(cx + Math.cos(angle) * r1 * alt)}" y1="${fmt(cy + Math.sin(angle) * r1 * alt)}" x2="${fmt(cx + Math.cos(angle) * r2 * alt)}" y2="${fmt(cy + Math.sin(angle) * r2 * alt)}" />`;
        }
        return out + '</g>';
    }

    function vfxLedgeRipples(cx, y, u, ink, maxSpan = 28) {
        if (u <= 0 || u >= 1) return '';
        const op = (1 - easeOutQuad(u)) * 0.65;
        const d1 = lerp(4, maxSpan, easeOutCubic(u));
        const d2 = lerp(8, maxSpan + 10, easeOutExpo(u));
        return `<g stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(op)}">
            <line x1="${fmt(cx - d2)}" y1="${fmt(y)}" x2="${fmt(cx - d1)}" y2="${fmt(y)}" />
            <line x1="${fmt(cx + d1)}" y1="${fmt(y)}" x2="${fmt(cx + d2)}" y2="${fmt(y)}" />
        </g>`;
    }

    function vfxEllipticalWaterRipple(cx, y, u, ink) {
        if (u <= 0 || u >= 1) return '';
        let out = '';
        [0, 0.18].forEach((delay, idx) => {
            const lu = invLerp(delay, 1, u);
            if (lu <= 0 || lu >= 1) return;
            const rx = lerp(5, idx === 0 ? 40 : 26, easeOutCubic(lu));
            const ry = lerp(1.2, idx === 0 ? 5.5 : 3.6, easeOutCubic(lu));
            const op = (1 - easeOutQuad(lu)) * (idx === 0 ? 0.62 : 0.42);
            out += `<ellipse cx="${fmt(cx)}" cy="${fmt(y)}" rx="${fmt(rx)}" ry="${fmt(ry)}" fill="none" stroke="${ink}" stroke-width="${idx === 0 ? '1.2' : '0.95'}" opacity="${fmt(op)}" />`;
        });
        return out;
    }

    function vfxDustCurl(x, y, u, ink, dir = 1) {
        if (u <= 0 || u >= 1) return '';
        const dx = dir * lerp(0, 14, easeOutCubic(u));
        const dy = -lerp(0, 6, easeOutQuad(u));
        const op = bell(u) * 0.62;
        const s = lerp(0.6, 1.15, u);
        return `<path d="M ${fmt(x + dx)} ${fmt(y + dy)} q ${fmt(dir * 4 * s)} ${fmt(-3.5 * s)} ${fmt(dir * 7 * s)} ${fmt(0.5 * s)}" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(op)}" />`;
    }

    function vfxSpeedLines(x, y, u, ink, dir = 1) {
        if (u <= 0 || u >= 1) return '';
        const op = bell(u) * 0.6;
        const lines = [
            { dy: -16, len: 24, ox: 4 },
            { dy: -9, len: 32, ox: 0 },
            { dy: -2, len: 18, ox: 8 }
        ];
        return `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(op)}">` +
            lines.map((l, i) => {
                const shift = lerp(0, 12, u) * dir;
                const x1 = x + dir * l.ox + shift;
                const x2 = x1 + dir * l.len * (1 - 0.35 * u);
                return `<line x1="${fmt(x1)}" y1="${fmt(y + l.dy)}" x2="${fmt(x2)}" y2="${fmt(y + l.dy)}" opacity="${fmt(1 - i * 0.16)}" />`;
            }).join('') + '</g>';
    }

    function vfxSparkleCross(cx, cy, u, ink, r = 4.2) {
        if (u <= 0 || u >= 1) return '';
        const sc = Math.sin(Math.PI * u);
        const len = r * sc;
        if (len < 0.4) return '';
        return `<g stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(sc * 0.85)}">
            <line x1="${fmt(cx - len)}" y1="${fmt(cy)}" x2="${fmt(cx + len)}" y2="${fmt(cy)}" />
            <line x1="${fmt(cx)}" y1="${fmt(cy - len)}" x2="${fmt(cx)}" y2="${fmt(cy + len)}" />
        </g>`;
    }

    function vfxInwardChargeTicks(cx, cy, u, ink) {
        if (u <= 0 || u >= 1) return '';
        const op = Math.sin(Math.PI * u) * 0.72;
        const rOuter = lerp(34, 21, easeInQuad(u));
        const rInner = lerp(27, 17, easeInQuad(u));
        const angles = [-145, -45, 35, 145];
        let out = `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(op)}">`;
        for (const deg of angles) {
            const rad = (deg * Math.PI) / 180;
            out += `<line x1="${fmt(cx + Math.cos(rad) * rOuter)}" y1="${fmt(cy + Math.sin(rad) * rOuter)}" x2="${fmt(cx + Math.cos(rad) * rInner)}" y2="${fmt(cy + Math.sin(rad) * rInner)}" />`;
        }
        return out + '</g>';
    }

    function vfxDiagonalShear(cx, cy, u, ink) {
        if (u <= 0 || u >= 1) return '';
        const op = (1 - easeOutQuad(u)) * 0.88;
        const shift = lerp(-8, 12, easeOutCubic(u));
        const len = lerp(18, 9, u);
        return `<g stroke="${ink}" stroke-linecap="round" opacity="${fmt(op)}">
            <line stroke-width="1.5" x1="${fmt(cx + shift - len * 0.5)}" y1="${fmt(cy - len * 0.7)}" x2="${fmt(cx + shift + len * 0.5)}" y2="${fmt(cy + len * 0.7)}" />
            <line stroke-width="1.05" opacity="0.6" x1="${fmt(cx + shift + 6 - len * 0.42)}" y1="${fmt(cy - len * 0.55)}" x2="${fmt(cx + shift + 6 + len * 0.42)}" y2="${fmt(cy + len * 0.55)}" />
        </g>`;
    }

    function drawCloudSVG(cx, cy, sx, sy, fill, stroke, op = 1, sw = 1.5) {
        if (op <= 0.01) return '';
        return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) scale(${fmt(sx)}, ${fmt(sy)})" opacity="${fmt(op)}">
            <path d="M -13 6 C -17.5 6, -19.5 0.5, -14.5 -1.8 C -14 -8.8, -5.5 -12, -0.5 -7.8 C 3.5 -11.5, 11.5 -9, 12 -2.2 C 17.5 -1.2, 18 6, 12.5 6 Z" fill="${fill}" stroke="${stroke}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round" />
        </g>`;
    }

    function notifIconSVG(type, cx, cy, ink, op = 1, scale = 1) {
        let inner = '';
        if (type === 'mail') {
            inner = `<rect x="-8.5" y="-6" width="17" height="12" rx="2.2" /><path d="M -7.5 -4.8 L 0 1.2 L 7.5 -4.8" />`;
        } else if (type === 'spark') {
            inner = `<path d="M 0 -8.5 L 2.2 -2.2 L 8.5 0 L 2.2 2.2 L 0 8.5 L -2.2 2.2 L -8.5 0 L -2.2 -2.2 Z" />`;
        } else if (type === 'drop') {
            inner = `<path d="M 0 -8.5 C 4.8 -2.8, 6.4 1.2, 6.4 3.6 A 6.4 6.4 0 1 1 -6.4 3.6 C -6.4 1.2, -4.8 -2.8, 0 -8.5 Z" />`;
        } else if (type === 'tag') {
            inner = `<path d="M -6 -7.5 L 6 -7.5 L 6 7.5 L 0 3.8 L -6 7.5 Z" />`;
        } else if (type === 'check') {
            inner = `<path d="M -4.8 0.4 L -1.2 4.0 L 5.4 -3.4" />`;
        } else if (type === 'cloud-down') {
            inner = `<path d="M -6.8 3.2 C -9.8 3.2, -10.5 -1, -7.2 -2.2 C -6.8 -6.6, -1.5 -8.4, 1.5 -5.6 C 4.2 -7.6, 8.6 -5.5, 8.2 -1.4 C 10.6 -0.4, 10.4 3.2, 7.2 3.2" /><path d="M 0 -1.5 L 0 7.2 M -3.2 4.2 L 0 7.5 L 3.2 4.2" />`;
        } else if (type === 'cloud-up') {
            inner = `<path d="M -6.8 3.2 C -9.8 3.2, -10.5 -1, -7.2 -2.2 C -6.8 -6.6, -1.5 -8.4, 1.5 -5.6 C 4.2 -7.6, 8.6 -5.5, 8.2 -1.4 C 10.6 -0.4, 10.4 3.2, 7.2 3.2" /><path d="M 0 7.5 L 0 -1.2 M -3.2 1.8 L 0 -1.5 L 3.2 1.8" />`;
        } else if (type === 'buy') {
            inner = `<circle r="9.2" stroke-width="1.25" opacity="0.45" /><path d="M -4.2 3.8 L 4.2 -3.8 M -1.2 -3.8 L 4.2 -3.8 L 4.2 1.4" stroke-width="1.65" />`;
        } else if (type === 'sell') {
            inner = `<circle r="9.2" stroke-width="1.25" opacity="0.45" /><path d="M -4.2 -3.8 L 4.2 3.8 M -1.2 3.8 L 4.2 3.8 L 4.2 -1.4" stroke-width="1.65" />`;
        }
        return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) scale(${fmt(scale)})" fill="none" stroke="${ink}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(op)}">${inner}</g>`;
    }

    function createEmptyRig() {
        return {
            headPitch: 0, snoutWiggle: 0,
            frontLegX: 0, frontLegY: 0,
            backLegX: 0, backLegY: 0,
            bellyLift: 0, backArch: 0, rumpShift: 0,
            eyeLookX: 0, eyeLookY: 0,
            eyeMode: 'normal', blinkAmt: 0, eyeScale: 1
        };
    }

    function sanitizeCopyForVariant(variantId, rawCopy) {
        const c = rawCopy || {};
        const limits = {
            'folded-note':    { title: 19.5, sub: 27.5, pill: 30 },
            'meteor-boop':    { title: 30,   sub: 36,   pill: 30 },
            'dewdrop-pounce': { title: 30,   sub: 36,   pill: 30 },
            'pendulum-flick': { title: 21,   sub: 25.5, pill: 30 },
            'rolling-pebble': { title: 26,   sub: 30,   pill: 30.5 },
            'cloud-pull':     { title: 24,   sub: 28.5, pill: 30 },
            'hold-to-cloud':  { title: 24,   sub: 28.5, pill: 30 },
            'buy-order':      { title: 25,   sub: 29.5, pill: 30 },
            'sell-order':     { title: 25,   sub: 29.5, pill: 30 }
        }[variantId] || { title: 24, sub: 28.5, pill: 30 };

        const titleRaw = String(c.title || '');
        const subRaw = String(c.sub || '');
        const pillRaw = String(c.pill || (subRaw && !/^(狀態已更新|買進作業完成|賣出作業完成)$/.test(subRaw) ? `${titleRaw} · ${subRaw}` : titleRaw));
        return {
            title: escapeXml(truncateDisplayText(titleRaw, limits.title)),
            sub: escapeXml(truncateDisplayText(subRaw, limits.sub)),
            pill: escapeXml(truncateDisplayText(pillRaw, limits.pill)),
            time: escapeXml(c.time || '剛剛')
        };
    }

    // =========================================================================
    // 4. 全部 9 款原創逐幀分鏡美術（100% 完整替換自 boar_notification_art_(1).html）
    // =========================================================================
    const STYLES = [
        // ---------------------------------------------------------------------
        // 01: FOLDED NOTE (輕推摺信)
        // ---------------------------------------------------------------------
        {
            id: 'folded-note',
            num: '01',
            name: '輕推摺信',
            group: 'core',
            badge: 'NOTE',
            icon: 'mail',
            action: 'nudge',
            objX: 250,
            objY: 82,
            desc: '摺疊信箋自上方飄落，小山豬輕跑上前輕碰兩下推落邊緣，順著書法弧線展開右上角浮動卡片並沿中軸摺線退場。',
            sampleTitle: '設定已儲存',
            sampleSub: '目前偏好已同步更新完成',
            samplePill: '設定已儲存 · 偏好同步完成',
            glyphSVG: `<rect x="4" y="6" width="16" height="11" rx="2.5" transform="rotate(-10 12 11)" /><path d="M 6 9 L 12 13 L 18 8" transform="rotate(-10 12 11)" /><path d="M 19 16 C 14 20, 8 20, 4 18" stroke-dasharray="2 2.5" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.85,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.22 && t < 0.65) {
                    const u = invLerp(0.22, 0.45, t);
                    const settle = invLerp(0.45, 0.65, t);
                    rig.headPitch = lerp(0, 12, easeOutCubic(u)) * (1 - 0.55 * settle);
                    rig.eyeLookX = -2.8 * easeOutCubic(u);
                    rig.eyeLookY = lerp(-2.6, 0.2, settle) * easeOutCubic(u);
                    if (t >= 0.36 && t <= 0.52) {
                        const sq = bell(invLerp(0.36, 0.52, t));
                        pose.scaleX = 1 + 0.05 * sq;
                        pose.scaleY = 1 - 0.06 * sq;
                    }
                    vfx += vfxAlertTicks(325, 62, invLerp(0.28, 0.54, t), ink, 2, 34);
                } else if (t >= 0.65 && t < 0.76) {
                    const u = bell(invLerp(0.65, 0.76, t));
                    pose.scaleX = 1 + 0.07 * u;
                    pose.scaleY = 1 - 0.09 * u;
                    rig.headPitch = -5 * u;
                    rig.eyeLookX = -3.0;
                } else if (t >= 0.76 && t < 1.18) {
                    const u = invLerp(0.76, 1.18, t);
                    pose.x = lerp(336, 291, easeInOutCubic(u));
                    const tr = computeTrot(u, 2.5, 7.2, 9.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.headPitch = -3;
                    rig.eyeLookX = -3.0;
                } else if (t >= 1.18 && t < 1.46) {
                    if (t < 1.27) {
                        const u = bell(invLerp(1.18, 1.27, t));
                        pose.x = 291 - 4.5 * u;
                        rig.headPitch = -4 - 4 * u;
                        rig.snoutWiggle = 0.6 * u;
                        rig.eyeLookX = -3.2;
                        vfx += vfxAlertTicks(270, 74, invLerp(1.20, 1.32, t), ink, 2, 26);
                    } else if (t < 1.34) {
                        const u = invLerp(1.27, 1.34, t);
                        pose.x = lerp(291, 295, easeOutQuad(u));
                        pose.scaleX = 1 + 0.08 * u;
                        pose.scaleY = 1 - 0.10 * u;
                        rig.headPitch = lerp(-4, -10, u);
                        rig.eyeLookX = -3.0;
                    } else {
                        const u = easeOutBack(invLerp(1.34, 1.46, t), 1.4);
                        pose.x = lerp(295, 276, u);
                        pose.scaleX = 1 + 0.08 * bell(invLerp(1.34, 1.46, t));
                        pose.scaleY = 1 - 0.06 * bell(invLerp(1.34, 1.46, t));
                        rig.headPitch = lerp(-10, 7, easeOutCubic(invLerp(1.34, 1.46, t)));
                        rig.frontLegX = -5.5 * bell(invLerp(1.34, 1.46, t));
                        rig.eyeMode = 'focused';
                    }
                } else if (t >= 1.46 && t < 1.78) {
                    const u = invLerp(1.46, 1.78, t);
                    const env = Math.sin(Math.PI * Math.min(1, u * 1.15));
                    pose.x = 276;
                    pose.rot = -8.5 * env;
                    rig.headPitch = -11 * env;
                    rig.eyeLookX = -2.6;
                    rig.eyeLookY = 2.9 * env;
                    rig.backLegX = 3 * env;
                    if (t >= 1.66) rig.eyeMode = 'happy';
                } else if (t >= 1.78 && t < 1.94) {
                    const u = invLerp(1.78, 1.94, t);
                    const ht = computeHopTurn(u, 1, -1, 8);
                    pose.x = 276;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(276, 56, u, ink, 4.5);
                } else if (t >= 1.94 && t < 2.26) {
                    const u = invLerp(1.94, 2.26, t);
                    pose.x = lerp(276, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2.5, 7.5, 9.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.26 && t < 2.42) {
                    const u = invLerp(2.26, 2.42, t);
                    const ht = computeHopTurn(u, -1, 1, 6.5);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    if (u < 0.7) rig.eyeMode = 'happy';
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.35), idleBlinkAt(t, 5.45));
                    rig.backArch = Math.sin(t * 2.2) * 0.45;
                }

                vfx += vfxImpactBurst(264, 79, invLerp(1.36, 1.56, t), ink, 5, 4, 15);
                vfx += vfxLedgeRipples(250, 96, invLerp(0.37, 0.64, t), ink, 26);

                if (t < 1.56) {
                    let nx = 250, ny = 82, nrot = -10, op = 1;
                    if (t < 0.40) {
                        const u = invLerp(0.05, 0.39, t);
                        op = clamp01(u * 4.5);
                        ny = lerp(12, 82, easeOutQuad(u));
                        nx = 250 + Math.sin(u * Math.PI * 1.4) * 5;
                        nrot = lerp(-24, -10, easeOutCubic(u));
                        if (u > 0.05 && u < 0.92) {
                            const trailOp = bell(u) * 0.45;
                            vfx += `<g stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="${fmt(trailOp)}">
                                <line x1="${fmt(nx - 9)}" y1="${fmt(ny - 18)}" x2="${fmt(nx - 7)}" y2="${fmt(ny - 34)}" />
                                <line x1="${fmt(nx + 7)}" y1="${fmt(ny - 16)}" x2="${fmt(nx + 9)}" y2="${fmt(ny - 29)}" />
                            </g>`;
                        }
                    } else if (t < 0.56) {
                        const u = invLerp(0.40, 0.56, t);
                        ny = 82 - Math.sin(Math.PI * u) * 3.5;
                        nrot = -10 + Math.sin(Math.PI * u) * 5;
                    } else if (t >= 1.20 && t < 1.34) {
                        const u = invLerp(1.20, 1.34, t);
                        nx = 250 - 6 * Math.sin(Math.PI * u);
                        nrot = -10 - 9 * Math.sin(Math.PI * u);
                    } else if (t >= 1.36) {
                        const u = invLerp(1.36, 1.56, t);
                        nx = lerp(250, 212, easeOutQuad(u)) - Math.sin(Math.PI * u) * 28;
                        ny = lerp(82, 134, easeInOutCubic(u));
                        nrot = lerp(-10, -32, u);
                    }
                    if (t >= 0.05) {
                        objSVG = `<g transform="translate(${fmt(nx)}, ${fmt(ny)}) rotate(${fmt(nrot)})" opacity="${fmt(op)}">
                            <rect x="-17" y="-11" width="34" height="22" rx="3.2" fill="${cardBg}" stroke="${ink}" stroke-width="1.5" />
                            <line x1="-10" y1="-3" x2="10" y2="-3" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.65" />
                            <line x1="-10" y1="3" x2="3" y2="3" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.45" />
                        </g>`;
                    }
                }

                if (t >= 1.36 && t <= 1.88) {
                    const u = invLerp(1.36, 1.88, t);
                    const pathLen = 148;
                    const drawEnd = easeOutCubic(clamp01(u * 1.45)) * pathLen;
                    const drawStart = easeInCubic(invLerp(0.28, 1.0, u)) * pathLen;
                    const dashLen = Math.max(0.1, drawEnd - drawStart);
                    const op = (1 - easeInQuad(invLerp(0.65, 1.0, u))) * 0.72;
                    vfx += `<g fill="none" stroke="${ink}" stroke-linecap="round" opacity="${fmt(op)}">
                        <path d="M 244 84 C 192 94, 166 122, 186 142 C 196 151, 212 149, 224 146" stroke-width="1.35" stroke-dasharray="${fmt(dashLen)} 300" stroke-dashoffset="${fmt(-drawStart)}" />
                        <path d="M 239 89 C 198 98, 177 121, 193 137" stroke-width="0.9" opacity="0.5" stroke-dasharray="${fmt(Math.max(0.1, dashLen * 0.65))} 300" stroke-dashoffset="${fmt(-drawStart * 0.7)}" />
                    </g>`;
                }

                if (t >= 1.56 && t <= 5.56) {
                    let cx = 235, cy = 146, w = 248, h = 68, rx = 14, rot = 0, cardOp = 1, textOp = 0, textDy = 0;
                    if (t < 1.95) {
                        const u = invLerp(1.56, 1.95, t);
                        const e = easeOutBack(u, 1.15);
                        cx = lerp(212, 235, easeOutCubic(u));
                        cy = lerp(134, 146, easeOutCubic(u));
                        w = lerp(34, 248, e);
                        h = lerp(22, 68, easeOutCubic(u));
                        rx = lerp(3.2, 14, u);
                        rot = lerp(-32, 0, easeOutQuart(u));
                        const tu = invLerp(0.55, 1.0, u);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(6, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        textOp = 1;
                    } else {
                        const u = invLerp(4.95, 5.55, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.30, u));
                        textDy = -lerp(0, 4, invLerp(0.0, 0.30, u));
                        const foldU = invLerp(0.18, 0.72, u);
                        h = lerp(68, 1.6, easeInOutCubic(foldU));
                        w = lerp(248, 56, easeInCubic(invLerp(0.35, 0.92, u)));
                        rx = lerp(14, 1, foldU);
                        cy = lerp(146, 98, easeInCubic(invLerp(0.48, 1.0, u)));
                        cardOp = 1 - easeInQuad(invLerp(0.70, 1.0, u));
                    }

                    const x = cx - w / 2;
                    const y = cy - h / 2;
                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const progMaxW = Math.max(0, w - 34);
                    const progW = progMaxW * holdRemain;

                    notifSVG = `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)}) translate(${fmt(-cx)}, ${fmt(-cy)})" opacity="${fmt(cardOp)}">
                        <rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(1, w))}" height="${fmt(Math.max(1.2, h))}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                        ${holdRemain > 0 && t >= 1.88 && t <= 4.96 ? `<line x1="${fmt(x + 17)}" y1="${fmt(y + 0.5)}" x2="${fmt(x + 17 + progW)}" y2="${fmt(y + 0.5)}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" opacity="0.95" />` : ''}
                        ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                            ${notifIconSVG('mail', x + 28, cy, ink, 0.95, 0.92)}
                            <line x1="${fmt(x + 48)}" y1="${fmt(cy - 13)}" x2="${fmt(x + 48)}" y2="${fmt(cy + 13)}" stroke="${ink}" stroke-width="0.8" opacity="0.2" />
                            <text x="${fmt(x + 60)}" y="${fmt(cy - 5)}" fill="${ink}" font-size="13" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                            <text x="${fmt(x + 60)}" y="${fmt(cy + 13)}" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                            <text x="${fmt(x + w - 14)}" y="${fmt(cy - 6)}" fill="${inkSub}" font-size="10" text-anchor="end">${copy.time}</text>
                        </g>` : ''}
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 02: METEOR BOOP (蓄力頭槌)
        // ---------------------------------------------------------------------
        {
            id: 'meteor-boop',
            num: '02',
            name: '蓄力頭槌',
            group: 'core',
            badge: 'PING',
            icon: 'spark',
            action: 'headbutt',
            objX: 228,
            objY: 84,
            desc: '幾何菱星彈落，小山豬驚跳後低頭刨蹄蓄力衝刺一記頭槌頂落觸發彈力弦，中央綻放四角準星橫幅並向心收束。',
            sampleTitle: '即時提醒通知',
            sampleSub: '市場價格波動已達設定條件',
            samplePill: '即時提醒 · 價格達設定條件',
            glyphSVG: `<path d="M 12 4 L 14.5 9.5 L 20 12 L 14.5 14.5 L 12 20 L 9.5 14.5 L 4 12 L 9.5 9.5 Z" /><path d="M 4 5 L 7 5 M 17 19 L 20 19" stroke-width="1.3" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.24 && t < 0.62) {
                    const u = invLerp(0.24, 0.56, t);
                    const hop = Math.sin(Math.PI * clamp01(u * 1.25));
                    pose.y = 95.1 - hop * 9.5;
                    pose.scaleX = 1 - 0.06 * hop;
                    pose.scaleY = 1 + 0.09 * hop;
                    rig.headPitch = 10 * hop;
                    rig.eyeLookX = -3.2;
                    rig.eyeLookY = -1.2;
                    rig.eyeScale = 1 + 0.24 * bell(u);
                    vfx += vfxAlertTicks(330, 56, invLerp(0.25, 0.52, t), ink, 3, 54);
                } else if (t >= 0.62 && t < 1.02) {
                    const u = invLerp(0.62, 1.02, t);
                    const crouch = easeOutCubic(clamp01(u * 3.5));
                    pose.scaleX = 1 + 0.13 * crouch;
                    pose.scaleY = 1 - 0.15 * crouch;
                    rig.headPitch = -14 * crouch;
                    rig.backArch = 3.5 * crouch;
                    rig.eyeMode = 'focused';

                    const s1 = invLerp(0.68, 0.84, t);
                    const s2 = invLerp(0.84, 0.99, t);
                    const sc = s2 > 0 ? s2 : s1;
                    if (sc > 0 && sc < 1) {
                        rig.frontLegX = -Math.sin(sc * Math.PI * 2) * 5.5 + 3 * bell(sc);
                        rig.frontLegY = -Math.max(0, Math.sin(sc * Math.PI * 2)) * 7.5;
                    }
                    vfx += vfxDustCurl(336, 94, invLerp(0.73, 0.91, t), ink, 1);
                    vfx += vfxDustCurl(338, 93, invLerp(0.88, 1.06, t), ink, 1);
                } else if (t >= 1.02 && t < 1.30) {
                    const u = invLerp(1.02, 1.26, t);
                    pose.x = lerp(336, 250, easeInCubic(u));
                    const stretch = Math.sin(Math.PI * Math.min(1, u * 1.1));
                    pose.scaleX = 1 + 0.19 * stretch;
                    pose.scaleY = 1 - 0.13 * stretch;
                    pose.y = 95.1 - 3.5 * stretch;
                    rig.frontLegX = -9.5 * stretch;
                    rig.frontLegY = -5 * stretch;
                    rig.backLegX = 10 * stretch;
                    rig.backLegY = -6 * stretch;
                    rig.headPitch = -11 * (1 - u * 0.5);
                    rig.eyeMode = 'focused';
                    vfx += vfxSpeedLines(pose.x + 20, 86, invLerp(1.06, 1.28, t), ink, 1);

                    if (t >= 1.24) {
                        const imp = bell(invLerp(1.24, 1.32, t));
                        pose.scaleX = 1 - 0.12 * imp;
                        pose.scaleY = 1 + 0.14 * imp;
                    }
                } else if (t >= 1.30 && t < 1.56) {
                    const u = invLerp(1.30, 1.56, t);
                    pose.x = lerp(250, 240, easeOutQuart(u));
                    const skid = 1 - easeOutCubic(u);
                    pose.rot = 11 * skid;
                    pose.scaleX = 1 - 0.08 * skid;
                    pose.scaleY = 1 + 0.08 * skid;
                    rig.frontLegX = -7.5 * skid;
                    rig.backLegX = 4 * skid;
                    rig.headPitch = 8 * skid;
                    rig.eyeLookX = -3.0;
                    rig.eyeLookY = 2.0;
                    vfx += vfxDustCurl(231, 94, invLerp(1.31, 1.52, t), ink, -1);
                } else if (t >= 1.56 && t < 1.82) {
                    const u = invLerp(1.56, 1.82, t);
                    const hop = Math.sin(Math.PI * u);
                    pose.x = 240;
                    pose.y = 95.1 - hop * 15;
                    pose.scaleX = 1 - 0.08 * hop;
                    pose.scaleY = 1 + 0.12 * hop;
                    rig.headPitch = 12 * hop;
                    rig.frontLegY = -7 * hop;
                    rig.backLegY = -7 * hop;
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(227, 54, u, ink, 4.5);
                    vfx += vfxSparkleCross(254, 58, invLerp(0.18, 1.0, u), ink, 3.6);
                } else if (t >= 1.82 && t < 1.96) {
                    const u = invLerp(1.82, 1.96, t);
                    const ht = computeHopTurn(u, 1, -1, 7);
                    pose.x = 240;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.96 && t < 2.34) {
                    const u = invLerp(1.96, 2.34, t);
                    pose.x = lerp(240, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 3.5, 8.2, 10.0);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.34 && t < 2.48) {
                    const u = invLerp(2.34, 2.48, t);
                    const ht = computeHopTurn(u, -1, 1, 6.5);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.45), idleBlinkAt(t, 5.52));
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                vfx += vfxImpactBurst(231, 82, invLerp(1.23, 1.48, t), ink, 6, 5, 23);
                vfx += vfxLedgeRipples(226, 96, invLerp(0.26, 0.50, t), ink, 28);

                if (t >= 0.04 && t < 1.56) {
                    let dx = 226, dy = 83, drot = 0, dscale = 1, dop = 1;
                    if (t < 0.27) {
                        const u = invLerp(0.04, 0.27, t);
                        dy = lerp(-8, 84, easeInCubic(u));
                        drot = lerp(0, 45, u);
                        dop = clamp01(u * 4);
                        vfx += `<line x1="226" y1="${fmt(dy - 14)}" x2="226" y2="${fmt(dy - 54 * u)}" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="${fmt(0.65 * (1 - u * 0.3))}" />`;
                    } else if (t < 0.48) {
                        const u = invLerp(0.27, 0.48, t);
                        if (u < 0.62) {
                            const b = u / 0.62;
                            dy = 84 - Math.sin(Math.PI * b) * 19;
                            drot = lerp(45, 90, b);
                        } else {
                            const b = (u - 0.62) / 0.38;
                            dy = 84 - Math.sin(Math.PI * b) * 7;
                            drot = 90;
                        }
                    } else if (t >= 1.25) {
                        const u = invLerp(1.25, 1.52, t);
                        dx = lerp(226, 187.5, easeOutQuad(u));
                        dy = lerp(84, 145, easeInQuad(u));
                        drot = lerp(90, 225, u);
                        dscale = lerp(1, 0.75, u);
                        const trailOp = bell(u) * 0.7;
                        vfx += `<path d="M 226 84 Q 204 102, ${fmt(dx)} ${fmt(dy)}" fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="14 6" opacity="${fmt(trailOp)}" />`;
                    }
                    if (t < 1.52) {
                        objSVG = `<g transform="translate(${fmt(dx)}, ${fmt(dy)}) rotate(${fmt(drot)}) scale(${fmt(dscale)})" opacity="${fmt(dop)}">
                            <path d="M 0 -11 L 3.4 -3.4 L 11 0 L 3.4 3.4 L 0 11 L -3.4 3.4 L -11 0 L -3.4 -3.4 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round" />
                        </g>`;
                    }
                }

                if (t >= 1.48 && t <= 1.72) {
                    const u = invLerp(1.48, 1.72, t);
                    const sag = Math.sin(u * Math.PI * 2.5) * Math.exp(-3.8 * u) * 18;
                    const halfSpan = lerp(44, 165, easeOutCubic(u));
                    const op = (1 - easeInQuad(u)) * 0.78;
                    vfx += `<path d="M ${fmt(187.5 - halfSpan)} 145 Q 187.5 ${fmt(145 + sag)} ${fmt(187.5 + halfSpan)} 145" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" opacity="${fmt(op)}" />`;
                }

                if (t >= 1.54 && t <= 5.58) {
                    const cx = 187.5, cy = 145;
                    let w = 343, h = 66, rx = 15, cardOp = 1, textOp = 0, textDy = 0, bracketAmt = 1;

                    if (t < 1.95) {
                        const u = invLerp(1.54, 1.95, t);
                        w = lerp(24, 343, easeOutBack(u, 1.15));
                        h = lerp(4, 66, easeOutCubic(invLerp(0.12, 0.85, u)));
                        rx = lerp(2, 15, u);
                        bracketAmt = easeOutCubic(invLerp(0.45, 1.0, u));
                        const tu = invLerp(0.54, 1.0, u);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(5, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        textOp = 1;
                    } else {
                        const u = invLerp(4.95, 5.56, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.28, u));
                        bracketAmt = 1 - easeOutQuad(invLerp(0.0, 0.35, u));
                        const snapU = invLerp(0.16, 0.68, u);
                        w = lerp(343, 14, easeInBack(snapU, 1.2));
                        h = lerp(66, 2.2, easeInCubic(snapU));
                        rx = lerp(15, 1, snapU);
                        cardOp = 1 - easeInQuad(invLerp(0.58, 0.78, u));

                        const pu = invLerp(0.56, 1.0, u);
                        if (pu > 0 && pu < 1) {
                            const pr = lerp(4, 26, easeOutCubic(pu));
                            vfx += `<circle cx="${cx}" cy="${cy}" r="${fmt(pr)}" fill="none" stroke="${ink}" stroke-width="1.2" opacity="${fmt((1 - pu) * 0.72)}" />`;
                        }
                    }

                    const x = cx - Math.max(1, w) / 2;
                    const y = cy - Math.max(1.2, h) / 2;
                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const progHalf = Math.max(0, (w - 42) * 0.5 * holdRemain);

                    const bLen = 8 * bracketAmt;
                    const bOff = 4;
                    const brackets = bracketAmt > 0.05 ? `<g fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" opacity="${fmt(bracketAmt * 0.85)}">
                        <path d="M ${fmt(x - bOff)} ${fmt(y - bOff + bLen)} L ${fmt(x - bOff)} ${fmt(y - bOff)} L ${fmt(x - bOff + bLen)} ${fmt(y - bOff)}" />
                        <path d="M ${fmt(x + w + bOff - bLen)} ${fmt(y - bOff)} L ${fmt(x + w + bOff)} ${fmt(y - bOff)} L ${fmt(x + w + bOff)} ${fmt(y - bOff + bLen)}" />
                        <path d="M ${fmt(x - bOff)} ${fmt(y + h + bOff - bLen)} L ${fmt(x - bOff)} ${fmt(y + h + bOff)} L ${fmt(x - bOff + bLen)} ${fmt(y + h + bOff)}" />
                        <path d="M ${fmt(x + w + bOff - bLen)} ${fmt(y + h + bOff)} L ${fmt(x + w + bOff)} ${fmt(y + h + bOff)} L ${fmt(x + w + bOff)} ${fmt(y + h + bOff - bLen)}" />
                    </g>` : '';

                    notifSVG = `<g opacity="${fmt(cardOp)}">
                        ${brackets}
                        <rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(1, w))}" height="${fmt(Math.max(1.2, h))}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.3" />
                        ${holdRemain > 0 && t >= 1.88 && t <= 4.96 ? `<line x1="${fmt(cx - progHalf)}" y1="${fmt(y + h - 0.5)}" x2="${fmt(cx + progHalf)}" y2="${fmt(y + h - 0.5)}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" />` : ''}
                        ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                            ${notifIconSVG('spark', x + 28, cy, ink, 0.95, 0.9)}
                            <text x="${fmt(x + 52)}" y="${fmt(cy - 5)}" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                            <text x="${fmt(x + 52)}" y="${fmt(cy + 13)}" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                            <text x="${fmt(x + w - 16)}" y="${fmt(cy - 5)}" fill="${inkSub}" font-size="10.5" text-anchor="end">${copy.time}</text>
                        </g>` : ''}
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 03: DEWDROP POUNCE (踩踏水墨)
        // ---------------------------------------------------------------------
        {
            id: 'dewdrop-pounce',
            num: '03',
            name: '踩踏水墨',
            group: 'core',
            badge: 'SYNC',
            icon: 'drop',
            action: 'pounce',
            objX: 256,
            objY: 88,
            desc: '極簡露珠沿細線垂落，小山豬嗅聞後優雅拋物線躍起輕踩，墨絲穿透邊線並以「一筆畫」描繪整張通知卡與逆向收筆。',
            sampleTitle: '資料已自動保存',
            sampleSub: '本機帳本紀錄更新完畢',
            samplePill: '資料已自動保存 · 帳本更新',
            glyphSVG: `<path d="M 12 4 C 15.5 8.5, 17 11.5, 17 14 A 5 5 0 1 1 7 14 C 7 11.5, 8.5 8.5, 12 4 Z" /><ellipse cx="12" cy="19.5" rx="7.5" ry="1.8" opacity="0.6" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.28 && t < 0.72) {
                    const stepU = invLerp(0.28, 0.50, t);
                    pose.x = lerp(336, 316, easeInOutCubic(stepU));
                    const tr = computeTrot(stepU, 1, 5.5, 7.0);
                    pose.y = 95.1 + tr.hopY;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeLookX = -3.0;
                    rig.eyeLookY = 0.6;
                    if (t >= 0.48) {
                        const snU = invLerp(0.48, 0.72, t);
                        rig.headPitch = -5 + Math.sin(snU * Math.PI * 4) * 3.5;
                        rig.snoutWiggle = Math.sin(snU * Math.PI * 4) * 0.95;
                    }
                } else if (t >= 0.72 && t < 0.92) {
                    const u = invLerp(0.72, 0.92, t);
                    const c = easeOutCubic(u);
                    pose.x = 316 + 3 * c;
                    pose.scaleX = 1 + 0.09 * c;
                    pose.scaleY = 1 - 0.14 * c;
                    rig.backArch = 5.0 * c;
                    rig.headPitch = -9 * c;
                    rig.eyeLookX = -3.2;
                    rig.eyeLookY = 1.6;
                } else if (t >= 0.92 && t < 1.29) {
                    const u = invLerp(0.92, 1.29, t);
                    const arc = Math.sin(Math.PI * u);
                    pose.x = lerp(319, 266, u);
                    pose.y = 95.1 - arc * 25;
                    pose.rot = lerp(17, -15, u);
                    pose.scaleX = 1 + 0.12 * arc;
                    pose.scaleY = 1 - 0.07 * arc;
                    rig.frontLegX = lerp(-10, -5, u) * arc;
                    rig.frontLegY = -8 * arc;
                    rig.backLegX = lerp(10, 6, u) * arc;
                    rig.backLegY = -8 * arc;
                    rig.bellyLift = -3.5 * arc;
                    rig.headPitch = lerp(6, -12, u);
                    rig.eyeLookX = -2.5;
                    rig.eyeLookY = 2.8;
                    vfx += `<path d="M 318 82 Q 292 50, 266 82" fill="none" stroke="${ink}" stroke-width="1" stroke-linecap="round" stroke-dasharray="3 4.5" opacity="${fmt(bell(u) * 0.48)}" />`;
                } else if (t >= 1.29 && t < 1.72) {
                    const u = invLerp(1.29, 1.72, t);
                    pose.x = 266;
                    const sq = Math.sin(Math.PI * clamp01(u * 2.2)) * Math.exp(-u * 2.5);
                    pose.scaleX = 1 + 0.14 * sq;
                    pose.scaleY = 1 - 0.15 * sq;
                    rig.headPitch = -10 * bell(invLerp(0.15, 1.0, u));
                    rig.eyeLookX = -1.5;
                    rig.eyeLookY = 3.0;
                    if (u > 0.45) rig.eyeMode = 'happy';
                } else if (t >= 1.72 && t < 1.86) {
                    const u = invLerp(1.72, 1.86, t);
                    const ht = computeHopTurn(u, 1, -1, 6.5);
                    pose.x = 266;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.86 && t < 2.22) {
                    const u = invLerp(1.86, 2.22, t);
                    pose.x = lerp(266, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2.5, 7.0, 8.5);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.22 && t < 2.36) {
                    const u = invLerp(2.22, 2.36, t);
                    const ht = computeHopTurn(u, -1, 1, 5.5);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.48), idleBlinkAt(t, 5.50));
                    rig.backArch = Math.sin(t * 2.0) * 0.42;
                }

                if (t >= 0.04 && t < 1.32) {
                    let dy = 85, sx = 1, sy = 1, op = 1;
                    if (t < 0.42) {
                        const u = invLerp(0.04, 0.42, t);
                        dy = lerp(8, 86, easeOutQuad(u));
                        sx = lerp(0.88, 1.0, u);
                        sy = lerp(1.18, 1.0, u);
                        op = clamp01(u * 4);
                        vfx += `<line x1="258" y1="${fmt(Math.max(40, dy - 38))}" x2="258" y2="${fmt(dy - 11)}" stroke="${ink}" stroke-width="1" stroke-linecap="round" opacity="${fmt(0.45 * (1 - u * 0.5))}" />`;
                    } else if (t < 1.28) {
                        const u = t - 0.42;
                        const wob = Math.sin(u * 14) * Math.exp(-u * 2.4) * 0.16;
                        sx = 1.12 + wob;
                        sy = 0.88 - wob;
                        dy = 88.5;
                    } else {
                        const u = invLerp(1.28, 1.32, t);
                        sx = lerp(1.15, 1.8, u);
                        sy = lerp(0.85, 0.2, u);
                        dy = 94;
                        op = 1 - u;
                    }
                    objSVG = `<g transform="translate(258, ${fmt(dy)}) scale(${fmt(sx)}, ${fmt(sy)})" opacity="${fmt(op)}">
                        <path d="M 0 -10.5 C 5 -3.5, 7 1, 7 4 A 7 7 0 1 1 -7 4 C -7 1, -5 -3.5, 0 -10.5 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" stroke-linejoin="round" />
                    </g>`;
                }

                vfx += vfxEllipticalWaterRipple(258, 96, invLerp(0.40, 0.78, t), ink);
                vfx += vfxEllipticalWaterRipple(258, 96, invLerp(1.28, 1.82, t), ink);

                const cardPathD = 'M 258 114 L 345 114 A 6 6 0 0 1 351 120 L 351 180 A 6 6 0 0 1 345 186 L 30 186 A 6 6 0 0 1 24 180 L 24 120 A 6 6 0 0 1 30 114 Z';
                const PERIM = 788;

                if (t >= 1.29 && t <= 5.56) {
                    let threadY1 = 96, threadY2 = 96, threadOp = 0;
                    let strokeProg = 1, fillOp = 1, textOp = 0, textDy = 0;

                    if (t < 1.95) {
                        const thU = invLerp(1.29, 1.44, t);
                        threadY1 = lerp(96, 114, easeInCubic(invLerp(1.42, 1.60, t)));
                        threadY2 = lerp(96, 114, easeOutQuad(thU));
                        threadOp = thU > 0 && t < 1.62 ? 0.85 : 0;

                        strokeProg = easeInOutCubic(invLerp(1.42, 1.88, t));
                        fillOp = easeOutCubic(invLerp(1.56, 1.88, t));
                        const tu = invLerp(1.66, 1.95, t);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(5, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        strokeProg = 1;
                        fillOp = 1;
                        textOp = 1;
                    } else {
                        textOp = 1 - easeOutQuad(invLerp(4.95, 5.13, t));
                        fillOp = 1 - easeOutQuad(invLerp(5.04, 5.34, t));
                        strokeProg = 1 - easeInOutCubic(invLerp(5.06, 5.44, t));

                        const retU = invLerp(5.38, 5.55, t);
                        if (retU > 0) {
                            threadY1 = lerp(114, 96, easeOutCubic(retU));
                            threadY2 = lerp(114, 96, easeInCubic(retU));
                            threadOp = (1 - retU) * 0.85;
                        }
                        vfx += vfxEllipticalWaterRipple(258, 96, invLerp(5.46, 5.82, t), ink);
                    }

                    if (threadOp > 0.01 && Math.abs(threadY2 - threadY1) > 0.5) {
                        vfx += `<line x1="258" y1="${fmt(threadY1)}" x2="258" y2="${fmt(threadY2)}" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" opacity="${fmt(threadOp)}" />`;
                    }

                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const ringR = 10;
                    const ringC = 2 * Math.PI * ringR;
                    const ringOffset = ringC * (1 - holdRemain);

                    notifSVG = `<g>
                        <path d="${cardPathD}" fill="${cardBg}" stroke="none" opacity="${fmt(fillOp)}" />
                        <path d="${cardPathD}" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${PERIM}" stroke-dashoffset="${fmt(PERIM * (1 - strokeProg))}" opacity="${fmt(strokeProg > 0.01 ? 1 : 0)}" />
                        ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                            <line x1="40" y1="134" x2="40" y2="166" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" />
                            <line x1="45" y1="140" x2="45" y2="160" stroke="${ink}" stroke-width="1" stroke-linecap="round" opacity="0.38" />
                            <text x="58" y="145" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.25">${copy.title}</text>
                            <text x="58" y="164" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                            <g transform="translate(325, 150) rotate(-90)">
                                <circle r="${ringR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.18" />
                                <circle r="${ringR}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="${fmt(ringC)}" stroke-dashoffset="${fmt(ringOffset)}" />
                            </g>
                        </g>` : ''}
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 04: PENDULUM FLICK (懸線輕撥)
        // ---------------------------------------------------------------------
        {
            id: 'pendulum-flick',
            num: '04',
            name: '懸線輕撥',
            group: 'core',
            badge: 'TAG',
            icon: 'tag',
            action: 'scoop_up',
            objX: 244,
            objY: 78,
            desc: '小吊牌懸絲垂掛在鼻尖前輕晃，小山豬歪頭好奇湊近並頑皮一撥，化為雙線懸掛通知搖曳到位，3 秒後如捲簾收回。',
            sampleTitle: '標記狀態更新',
            sampleSub: '自選標的清單與標籤已整理',
            samplePill: '標記更新 · 自選清單已整理',
            glyphSVG: `<line x1="8" y1="3" x2="8" y2="8" /><line x1="16" y1="3" x2="16" y2="8" /><rect x="4" y="8" width="16" height="12" rx="2.5" /><circle cx="8" cy="11" r="0.9" fill="currentColor" /><circle cx="16" cy="11" r="0.9" fill="currentColor" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.25 && t < 0.76) {
                    const u = invLerp(0.25, 0.76, t);
                    rig.headPitch = 10 * Math.sin(u * Math.PI * 1.4) + 4 * bell(u);
                    rig.eyeLookX = -3.0 + Math.sin(u * Math.PI * 3) * 0.9;
                    rig.eyeLookY = -1.6 * (1 - u * 0.4);
                    vfx += vfxAlertTicks(325, 62, invLerp(0.32, 0.58, t), ink, 2, 28);
                } else if (t >= 0.76 && t < 1.08) {
                    const u = invLerp(0.76, 1.08, t);
                    pose.x = lerp(336, 304, easeInOutCubic(u));
                    const tr = computeTrot(u, 2, 6.2, 8.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.headPitch = 4;
                    rig.eyeLookX = -3.0;
                } else if (t >= 1.08 && t < 1.34) {
                    if (t < 1.19) {
                        const u = invLerp(1.08, 1.19, t);
                        pose.x = lerp(304, 306, easeOutQuad(u));
                        rig.headPitch = lerp(4, 13, easeOutQuad(u));
                        rig.eyeLookX = -3.2;
                    } else {
                        const u = invLerp(1.19, 1.34, t);
                        pose.x = lerp(306, 297, easeOutBack(u, 1.2));
                        rig.headPitch = lerp(13, -15, easeOutCubic(u));
                        rig.snoutWiggle = -0.8 * bell(u);
                        pose.scaleX = 1 + 0.06 * bell(u);
                        pose.scaleY = 1 - 0.06 * bell(u);
                        rig.eyeMode = 'focused';
                    }
                } else if (t >= 1.34 && t < 1.76) {
                    const u = invLerp(1.34, 1.76, t);
                    pose.x = 297;
                    rig.headPitch = -6 - Math.sin(u * Math.PI * 4) * 6.5 * (1 - u * 0.25);
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(294, 57, invLerp(0.25, 0.85, u), ink, 3.8);
                } else if (t >= 1.76 && t < 1.90) {
                    const u = invLerp(1.76, 1.90, t);
                    const ht = computeHopTurn(u, 1, -1, 6.5);
                    pose.x = 297;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.90 && t < 2.18) {
                    const u = invLerp(1.90, 2.18, t);
                    pose.x = lerp(297, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2, 6.8, 8.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.18 && t < 2.32) {
                    const u = invLerp(2.18, 2.32, t);
                    const ht = computeHopTurn(u, -1, 1, 5.5);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.38), idleBlinkAt(t, 5.52));
                    rig.backArch = Math.sin(t * 2.2) * 0.4;
                }

                vfx += vfxImpactBurst(278, 79, invLerp(1.22, 1.44, t), ink, 4, 3, 14);

                if (t >= 0.04 && t < 1.28) {
                    const dropU = invLerp(0.04, 0.36, t);
                    const ty = lerp(16, 75, easeOutBack(dropU, 1.1));
                    const swayU = invLerp(0.28, 1.24, t);
                    let angle = swayU > 0 ? Math.sin(swayU * Math.PI * 3.2) * Math.exp(-swayU * 2.2) * 16 : -14 * (1 - dropU);
                    if (t >= 1.20) angle -= invLerp(1.20, 1.28, t) * 26;
                    const op = clamp01(dropU * 4.5);
                    objSVG = `<g transform="translate(274, 40) rotate(${fmt(angle)})" opacity="${fmt(op)}">
                        <line x1="0" y1="0" x2="0" y2="${fmt(Math.max(2, ty - 40 - 11))}" stroke="${ink}" stroke-width="1.1" opacity="0.55" />
                        <rect x="-10" y="${fmt(ty - 40 - 11)}" width="20" height="24" rx="3.2" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />
                        <circle cx="0" cy="${fmt(ty - 40 - 6)}" r="1.6" fill="none" stroke="${ink}" stroke-width="1.15" />
                        <line x1="-5" y1="${fmt(ty - 40 + 2)}" x2="5" y2="${fmt(ty - 40 + 2)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="0.55" />
                        <line x1="-5" y1="${fmt(ty - 40 + 6.5)}" x2="2" y2="${fmt(ty - 40 + 6.5)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="0.4" />
                    </g>`;
                }

                if (t >= 1.25 && t <= 5.58) {
                    const pivotX = 246;
                    const pivotY = 96;
                    let dropDist = 18;
                    let w = 228, h = 76, swing = 0, textOp = 0, cardOp = 1, reelY = 0;

                    if (t < 1.95) {
                        const u = invLerp(1.25, 1.95, t);
                        dropDist = lerp(-18, 18, easeOutBack(invLerp(0.0, 0.58, u), 1.35));
                        w = lerp(24, 228, easeOutCubic(invLerp(0.14, 0.72, u)));
                        h = lerp(26, 76, easeOutCubic(invLerp(0.12, 0.68, u)));
                        swing = dampedWave(invLerp(0.12, 1.0, u), 1.8, 3.2) * 8.5;
                        textOp = easeOutCubic(invLerp(0.58, 1.0, u));
                    } else if (t <= 4.95) {
                        textOp = 1;
                        if (t < 2.40) swing = dampedWave(invLerp(1.95, 2.40, t), 1.0, 4.0) * 1.1;
                    } else {
                        const u = invLerp(4.95, 5.56, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.30, u));
                        reelY = lerp(0, -104, easeInBack(invLerp(0.10, 0.94, u), 1.35));
                        cardOp = 1 - easeInQuad(invLerp(0.76, 1.0, u));
                    }

                    const tagTop = pivotY + dropDist + reelY;
                    const tagLeft = pivotX - w / 2;
                    const holeL = pivotX - Math.min(w * 0.33, 74);
                    const holeR = pivotX + Math.min(w * 0.33, 74);
                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const progH = 44 * holdRemain;

                    notifSVG = `<g clip-path="url(#${clipPrefix}-below-header)" opacity="${fmt(cardOp)}">
                        <g transform="translate(${pivotX}, ${pivotY}) rotate(${fmt(swing)}) translate(${-pivotX}, ${-pivotY})">
                            <line x1="${fmt(holeL)}" y1="${pivotY}" x2="${fmt(holeL)}" y2="${fmt(tagTop + 7)}" stroke="${ink}" stroke-width="1.15" opacity="0.62" />
                            <line x1="${fmt(holeR)}" y1="${pivotY}" x2="${fmt(holeR)}" y2="${fmt(tagTop + 7)}" stroke="${ink}" stroke-width="1.15" opacity="0.62" />
                            <rect x="${fmt(tagLeft)}" y="${fmt(tagTop)}" width="${fmt(w)}" height="${fmt(h)}" rx="10" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                            <circle cx="${fmt(holeL)}" cy="${fmt(tagTop + 9)}" r="2.2" fill="${cardBg}" stroke="${ink}" stroke-width="1.15" />
                            <circle cx="${fmt(holeR)}" cy="${fmt(tagTop + 9)}" r="2.2" fill="${cardBg}" stroke="${ink}" stroke-width="1.15" />
                            ${w > 90 ? `<line x1="${fmt(tagLeft + 14)}" y1="${fmt(tagTop + 19)}" x2="${fmt(tagLeft + w - 14)}" y2="${fmt(tagTop + 19)}" stroke="${ink}" stroke-width="0.85" stroke-dasharray="2.5 3.5" opacity="0.28" />` : ''}
                            ${textOp > 0.01 ? `<g opacity="${fmt(textOp)}">
                                ${notifIconSVG('tag', tagLeft + 24, tagTop + 47, ink, 0.92, 0.85)}
                                <text x="${fmt(tagLeft + 42)}" y="${fmt(tagTop + 42)}" fill="${ink}" font-size="13" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                                <text x="${fmt(tagLeft + 42)}" y="${fmt(tagTop + 60)}" fill="${inkSub}" font-size="11.2">${copy.sub}</text>
                                ${holdRemain > 0 && t <= 4.96 ? `<line x1="${fmt(tagLeft + w - 10)}" y1="${fmt(tagTop + 26 + (44 - progH))}" x2="${fmt(tagLeft + w - 10)}" y2="${fmt(tagTop + 70)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity="0.88" />` : ''}
                            </g>` : ''}
                        </g>
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 05: ROLLING PEBBLE (滾球展開)
        // ---------------------------------------------------------------------
        {
            id: 'rolling-pebble',
            num: '05',
            name: '滾球展開',
            group: 'core',
            badge: 'DONE',
            icon: 'check',
            action: 'nudge',
            objX: 250,
            objY: 85,
            desc: '小圓球滾落面前，小山豬開心連跳後低鼻快步推滾下邊緣，圓球飛落向右抽展為圓弧膠囊條，退場再捲回圓球跳離。',
            sampleTitle: '任務狀態已完成',
            sampleSub: '所有追蹤項目皆已更新完畢',
            samplePill: '所有追蹤項目皆已更新完畢',
            glyphSVG: `<circle cx="7.5" cy="12" r="4" /><path d="M 11.5 8 L 16.5 8 A 4 4 0 0 1 16.5 16 L 11.5 16" /><path d="M 11.5 12 L 17 12" stroke-dasharray="1.8 2" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.30 && t < 0.70) {
                    const u = invLerp(0.30, 0.70, t);
                    const hop = u < 0.52
                        ? Math.sin(Math.PI * (u / 0.52)) * 8.0
                        : Math.sin(Math.PI * ((u - 0.52) / 0.48)) * 5.5;
                    pose.y = 95.1 - hop;
                    pose.scaleX = 1 - 0.05 * (hop / 8);
                    pose.scaleY = 1 + 0.08 * (hop / 8);
                    rig.headPitch = 7 * (hop / 8);
                    rig.eyeLookX = -3.0;
                    rig.frontLegY = -4 * (hop / 8);
                    rig.backLegY = -4 * (hop / 8);
                    vfx += vfxAlertTicks(328, 59, invLerp(0.32, 0.62, t), ink, 3, 46);
                } else if (t >= 0.70 && t < 0.84) {
                    const u = invLerp(0.70, 0.84, t);
                    pose.x = lerp(336, 315, easeOutQuad(u));
                    pose.scaleX = 1 + 0.08 * u;
                    pose.scaleY = 1 - 0.09 * u;
                    rig.headPitch = lerp(0, -16, easeOutCubic(u));
                    rig.eyeLookX = -3.2;
                    rig.eyeLookY = 1.5;
                } else if (t >= 0.84 && t < 1.24) {
                    const u = invLerp(0.84, 1.24, t);
                    pose.x = lerp(315, 218, easeInOutCubic(u));
                    const tr = computeTrot(u, 4, 8.2, 9.8);
                    pose.y = 95.1 + tr.hopY * 0.8;
                    pose.rot = tr.rot * 0.6;
                    pose.scaleX = 1.07;
                    pose.scaleY = 0.93;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.headPitch = -15 + Math.sin(u * Math.PI * 8) * 2.5;
                    rig.eyeMode = 'focused';
                    vfx += vfxDustCurl(pose.x + 18, 94, (u * 3) % 1, ink, 1);
                } else if (t >= 1.24 && t < 1.54) {
                    const u = invLerp(1.24, 1.54, t);
                    if (u < 0.32) {
                        const su = u / 0.32;
                        pose.x = lerp(218, 208, easeOutQuad(su));
                        rig.headPitch = lerp(-15, 8, easeOutCubic(su));
                        pose.scaleX = 1 + 0.08 * su;
                        pose.scaleY = 1 - 0.06 * su;
                        rig.eyeMode = 'focused';
                    } else {
                        const bu = (u - 0.32) / 0.68;
                        const skid = 1 - easeOutCubic(bu);
                        pose.x = lerp(208, 200, easeOutQuart(bu));
                        pose.rot = 12 * skid;
                        rig.frontLegX = -8 * skid;
                        rig.headPitch = 5 * skid - 8 * (1 - skid);
                        rig.eyeLookX = -3.0;
                        rig.eyeLookY = 2.6;
                        vfx += vfxDustCurl(190, 94, invLerp(1.29, 1.52, t), ink, -1);
                    }
                } else if (t >= 1.54 && t < 1.80) {
                    const u = invLerp(1.54, 1.80, t);
                    pose.x = 200;
                    if (u < 0.45) {
                        rig.headPitch = -9 * (1 - u / 0.45);
                        rig.eyeMode = 'happy';
                        vfx += vfxSparkleCross(196, 56, u / 0.45, ink, 4.2);
                    } else {
                        const hu = (u - 0.45) / 0.55;
                        const ht = computeHopTurn(hu, 1, -1, 7.5);
                        pose.flipX = ht.flipX;
                        pose.y = 95.1 + ht.hopY;
                        pose.scaleY = ht.scaleY;
                        rig.eyeMode = 'happy';
                    }
                } else if (t >= 1.80 && t < 2.28) {
                    const u = invLerp(1.80, 2.28, t);
                    pose.x = lerp(200, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 4, 8.2, 9.6);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.28 && t < 2.42) {
                    const u = invLerp(2.28, 2.42, t);
                    const ht = computeHopTurn(u, -1, 1, 6.5);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.50), idleBlinkAt(t, 5.56));
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                vfx += vfxLedgeRipples(258, 96, invLerp(0.28, 0.52, t), ink, 22);
                vfx += vfxImpactBurst(188, 84, invLerp(1.25, 1.46, t), ink, 5, 4, 15);

                const R = 10.2;
                if (t >= 0.04 && t < 1.60) {
                    let bx = 258, by = 85.4, brot = 0, bop = 1;
                    if (t < 0.29) {
                        const u = invLerp(0.04, 0.29, t);
                        by = lerp(6, 85.4, easeInQuad(u));
                        bop = clamp01(u * 4.5);
                        vfx += `<line x1="258" y1="${fmt(by - 14)}" x2="258" y2="${fmt(by - 34 * u)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="${fmt(0.45 * (1 - u * 0.4))}" />`;
                    } else if (t < 0.54) {
                        const u = invLerp(0.29, 0.54, t);
                        bx = lerp(258, 287, easeOutCubic(u));
                        by = 85.4 - Math.sin(Math.PI * clamp01(u * 2.1)) * 9 * (1 - u);
                        brot = ((bx - 258) / R) * (180 / Math.PI);
                    } else if (t < 0.84) {
                        bx = 287;
                        brot = ((287 - 258) / R) * (180 / Math.PI);
                    } else if (t < 1.24) {
                        const u = invLerp(0.84, 1.24, t);
                        bx = lerp(287, 190, easeInOutCubic(u));
                        brot = ((bx - 258) / R) * (180 / Math.PI);
                    } else {
                        const u = invLerp(1.24, 1.60, t);
                        bx = lerp(190, 54, easeOutQuad(u));
                        by = lerp(85.4, 140, easeInOutCubic(u)) - Math.sin(Math.PI * u) * 18;
                        brot = ((190 - 258) / R) * (180 / Math.PI) - u * 420;
                        vfx += `<path d="M 190 85 Q 116 86, 54 140" fill="none" stroke="${ink}" stroke-width="1.15" stroke-linecap="round" stroke-dasharray="3 5" opacity="${fmt(bell(u) * 0.65)}" />`;
                    }

                    objSVG = `<g transform="translate(${fmt(bx)}, ${fmt(by)}) rotate(${fmt(brot)})" opacity="${fmt(bop)}">
                        <circle r="${R}" fill="${cardBg}" stroke="${ink}" stroke-width="1.5" />
                        <path d="M -4.2 -4.2 A 6 6 0 0 1 4.2 -4.2" fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.72" />
                    </g>`;
                }

                if (t >= 1.58 && t <= 5.62) {
                    let x1 = 28, x2 = 347, cy = 140, h = 52, op = 1, textOp = 0, textDx = 0, badgeCx = 54, badgeR = 14.5, hopRot = 0;

                    if (t < 1.95) {
                        const u = invLerp(1.58, 1.95, t);
                        h = lerp(22, 52, easeOutBack(invLerp(0.0, 0.42, u), 1.1));
                        x1 = lerp(43, 28, easeOutCubic(invLerp(0.0, 0.42, u)));
                        x2 = lerp(65, 347, easeOutBack(invLerp(0.10, 0.88, u), 1.05));
                        badgeCx = x1 + h / 2;
                        badgeR = lerp(10.2, 14.5, easeOutCubic(invLerp(0.0, 0.48, u)));
                        const tu = invLerp(0.50, 1.0, u);
                        textOp = easeOutCubic(tu);
                        textDx = lerp(-10, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        textOp = 1;
                    } else if (t < 5.33) {
                        const u = invLerp(4.95, 5.33, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.34, u));
                        const spU = easeInOutCubic(invLerp(0.16, 1.0, u));
                        h = lerp(52, 22, easeInCubic(invLerp(0.55, 1.0, u)));
                        x2 = 347;
                        x1 = lerp(28, x2 - h, spU);
                        badgeCx = x1 + h / 2;
                        badgeR = lerp(14.5, 10.2, spU);
                    } else {
                        const u = invLerp(5.33, 5.62, t);
                        h = 21;
                        const cxHop = lerp(336, 396, easeInQuad(u));
                        cy = 140 - Math.sin(Math.PI * clamp01(u * 1.15)) * 22;
                        x1 = cxHop - h / 2;
                        x2 = cxHop + h / 2;
                        badgeCx = cxHop;
                        badgeR = 10.2;
                        hopRot = u * 260;
                        op = 1 - easeInQuad(invLerp(0.65, 1.0, u));
                        vfx += `<path d="M 336 140 Q 362 114, 386 136" fill="none" stroke="${ink}" stroke-width="1.1" stroke-dasharray="2.5 4.5" opacity="${fmt((1 - u) * 0.55)}" />`;
                    }

                    const w = Math.max(h, x2 - x1);
                    const rx = h / 2;
                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const ringC = 2 * Math.PI * badgeR;
                    const ringOffset = ringC * (1 - holdRemain);

                    notifSVG = `<g opacity="${fmt(op)}">
                        ${t < 5.33 ? `
                            <rect x="${fmt(x1)}" y="${fmt(cy - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                            <g transform="translate(${fmt(badgeCx)}, ${fmt(cy)})">
                                <circle r="${fmt(badgeR)}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.2" />
                                <circle r="${fmt(badgeR)}" fill="none" stroke="${ink}" stroke-width="1.65" stroke-linecap="round" transform="rotate(-90)" stroke-dasharray="${fmt(ringC)}" stroke-dashoffset="${fmt(ringOffset)}" />
                                ${textOp > 0.05 ? notifIconSVG('check', 0, 0, ink, textOp, 0.95) : ''}
                            </g>
                            ${textOp > 0.01 ? `<g transform="translate(${fmt(textDx)}, 0)" opacity="${fmt(textOp)}">
                                <text x="80" y="${fmt(cy + 4.5)}" fill="${ink}" font-size="13" font-weight="600" letter-spacing="0.15">${copy.pill}</text>
                                <path d="M 326 ${fmt(cy - 4)} L 330.5 ${fmt(cy)} L 326 ${fmt(cy + 4)}" fill="none" stroke="${inkSub}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                            </g>` : ''}
                        ` : `
                            <g transform="translate(${fmt(badgeCx)}, ${fmt(cy)}) rotate(${fmt(hopRot)})">
                                <circle r="${fmt(badgeR)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.5" />
                                <path d="M -4.2 -4.2 A 6 6 0 0 1 4.2 -4.2" fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.72" />
                            </g>
                        `}
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 06: CLOUD PULL (雲端擷取 — 接收雲端專屬)
        // ---------------------------------------------------------------------
        {
            id: 'cloud-pull',
            num: '06',
            name: '雲端擷取',
            group: 'scenario',
            badge: 'SYNC ↓',
            icon: 'cloud-down',
            action: 'sky_hop',
            objX: 252,
            objY: 62,
            desc: '接收雲端／掃碼登入自動觸發；單線雲朵飄降灑雨，小山豬躍起輕頂雲底雙翼織框成卡，結束時自然沉入水面蕩開同心微瀾。',
            sampleTitle: '雲端資料已同步',
            sampleSub: '已擷取最新雲端帳號進度',
            samplePill: '雲端資料已同步 · 最新進度',
            glyphSVG: `<path d="M 6.5 14 C 4 14, 3.5 10.5, 6 9.5 C 6.5 6, 11 4.5, 13.5 7 C 15.8 5.2, 19.5 7, 19 10.2 C 21 11, 20.8 14, 18 14 Z" /><path d="M 12 14 L 12 20 M 9.5 17.5 L 12 20 L 14.5 17.5" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 6.00,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.20 && t < 0.62) {
                    const u = invLerp(0.20, 0.44, t);
                    const settle = invLerp(0.44, 0.62, t);
                    rig.headPitch = lerp(0, 15, easeOutCubic(u)) * (1 - 0.35 * settle);
                    rig.eyeLookX = -2.8 * easeOutCubic(u);
                    rig.eyeLookY = -3.0 * easeOutCubic(u);
                    vfx += vfxAlertTicks(324, 59, invLerp(0.26, 0.54, t), ink, 2, 34);
                } else if (t >= 0.62 && t < 1.06) {
                    const u = invLerp(0.62, 1.06, t);
                    pose.x = lerp(336, 278, easeInOutCubic(u));
                    const tr = computeTrot(u, 2.5, 7.4, 9.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.bellyLift = tr.bellyLift;
                    rig.headPitch = 8;
                    rig.eyeLookX = -2.4;
                    rig.eyeLookY = -2.4;
                } else if (t >= 1.06 && t < 1.18) {
                    const u = invLerp(1.06, 1.18, t);
                    pose.x = 278;
                    pose.scaleX = 1 + 0.11 * u;
                    pose.scaleY = 1 - 0.14 * u;
                    rig.headPitch = 10 * u;
                    rig.eyeLookX = -2.0;
                    rig.eyeLookY = -3.0;
                } else if (t >= 1.18 && t < 1.48) {
                    const u = invLerp(1.18, 1.48, t);
                    const arc = Math.sin(Math.PI * u);
                    pose.x = lerp(278, 271, bell(u));
                    pose.y = 95.1 - arc * 21;
                    pose.rot = 16 * arc;
                    pose.scaleX = 1 - 0.08 * arc;
                    pose.scaleY = 1 + 0.12 * arc;
                    rig.headPitch = 16 * arc;
                    rig.frontLegX = -5 * arc;
                    rig.frontLegY = -6 * arc;
                    rig.backLegX = 7 * arc;
                    rig.backLegY = -9 * arc;
                    rig.bellyLift = -3 * arc;
                    rig.eyeMode = u < 0.48 ? 'normal' : 'happy';
                } else if (t >= 1.48 && t < 1.72) {
                    const u = invLerp(1.48, 1.72, t);
                    const sq = Math.sin(Math.PI * clamp01(u * 2.2)) * Math.exp(-u * 2.4);
                    pose.x = 278;
                    pose.scaleX = 1 + 0.10 * sq;
                    pose.scaleY = 1 - 0.10 * sq;
                    rig.headPitch = -8 * bell(invLerp(0.25, 1.0, u));
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(274, 57, invLerp(0.10, 0.85, u), ink, 4.0);
                } else if (t >= 1.72 && t < 1.86) {
                    const u = invLerp(1.72, 1.86, t);
                    const ht = computeHopTurn(u, 1, -1, 7);
                    pose.x = 278;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.86 && t < 2.22) {
                    const u = invLerp(1.86, 2.22, t);
                    pose.x = lerp(278, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2.5, 7.5, 9.2);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.22 && t < 2.36) {
                    const u = invLerp(2.22, 2.36, t);
                    const ht = computeHopTurn(u, -1, 1, 6);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else if (t >= 5.18 && t < 5.86) {
                    const u = invLerp(5.18, 5.86, t);
                    const gaze = bell(u);
                    rig.headPitch = -8 * gaze;
                    rig.eyeLookX = -2.2 * gaze;
                    rig.eyeLookY = 2.6 * gaze;
                    if (u > 0.36 && u < 0.78) rig.eyeMode = 'happy';
                } else {
                    rig.blinkAmt = idleBlinkAt(t, 3.45);
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                if (t >= 0.04 && t <= 1.76) {
                    let cy = 62, sx = 1, sy = 1, op = 1;
                    if (t < 0.46) {
                        const u = invLerp(0.04, 0.46, t);
                        cy = lerp(12, 62, easeOutBack(u, 0.9));
                        op = clamp01(u * 4);
                    } else if (t < 1.24) {
                        cy = 62 + Math.sin((t - 0.46) * 5.2) * 2.2;
                    } else if (t < 1.56) {
                        const u = invLerp(1.24, 1.56, t);
                        const sq = Math.sin(Math.PI * clamp01(u * 2.2)) * Math.exp(-u * 2.2);
                        cy = 62 - 9 * easeOutCubic(clamp01(u * 1.4));
                        sx = 1 + 0.24 * sq;
                        sy = 1 - 0.22 * sq;
                    } else {
                        const u = invLerp(1.56, 1.76, t);
                        cy = lerp(53, 40, easeOutQuad(u));
                        sx = lerp(1.02, 1.22, u);
                        sy = lerp(0.98, 0.72, u);
                        op = 1 - easeInQuad(u);
                    }

                    objSVG = drawCloudSVG(252, cy, sx, sy, cardBg, ink, op, 1.5);

                    if (t >= 0.38 && t < 1.26) {
                        const rainEnv = clamp01(invLerp(0.38, 0.56, t)) * (1 - invLerp(1.18, 1.26, t));
                        [244, 252, 260].forEach((rx, idx) => {
                            const phase = ((t - 0.38) * 2.3 + idx * 0.33) % 1;
                            const y1 = cy + 9 + phase * 16;
                            const len = 5.5 * Math.sin(Math.PI * phase);
                            if (len > 0.6) {
                                vfx += `<line x1="${rx}" y1="${fmt(y1)}" x2="${rx}" y2="${fmt(y1 + len)}" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(rainEnv * 0.62)}" />`;
                            }
                        });
                    }
                }

                vfx += vfxImpactBurst(256, 68, invLerp(1.25, 1.48, t), ink, 5, 4, 17);

                if (t >= 1.28 && t <= 1.74) {
                    const u = invLerp(1.28, 1.74, t);
                    [
                        { x: 242, delay: 0.06, endY: 112 },
                        { x: 252, delay: 0.00, endY: 112 },
                        { x: 262, delay: 0.10, endY: 112 }
                    ].forEach((st) => {
                        const lu = invLerp(st.delay, 1.0, u);
                        if (lu <= 0 || lu >= 1) return;
                        const yHead = lerp(68, st.endY, easeOutCubic(clamp01(lu * 1.45)));
                        const yTail = lerp(68, st.endY, easeInCubic(invLerp(0.28, 1.0, lu)));
                        if (yHead - yTail > 0.8) {
                            vfx += `<line x1="${st.x}" y1="${fmt(yTail)}" x2="${st.x}" y2="${fmt(yHead)}" stroke="${ink}" stroke-width="${st.x === 252 ? '1.5' : '1.15'}" stroke-linecap="round" opacity="${fmt((1 - lu * 0.4) * 0.85)}" />`;
                        }
                    });
                    vfx += vfxLedgeRipples(252, 96, invLerp(1.34, 1.66, t), ink, 30);
                    vfx += vfxLedgeRipples(252, 112, invLerp(1.38, 1.68, t), ink, 22);
                }

                const rightHalfD = 'M 252 112 L 337 112 A 14 14 0 0 1 351 126 L 351 166 A 14 14 0 0 1 337 180 L 187.5 180';
                const leftHalfD  = 'M 252 112 L 38 112 A 14 14 0 0 0 24 126 L 24 166 A 14 14 0 0 0 38 180 L 187.5 180';
                const R_LEN = 324;
                const L_LEN = 452;

                if (t >= 1.38 && t <= 5.96) {
                    let loomProg = 1, fillOp = 1, textOp = 0, textDy = 0, iconRingProg = 1, scanY = -1, scanOp = 0;
                    let sinkDy = 0, sinkSx = 1, cardOp = 1;

                    if (t < 1.95) {
                        loomProg = easeInOutCubic(invLerp(1.38, 1.84, t));
                        fillOp = easeOutCubic(invLerp(1.52, 1.86, t));
                        iconRingProg = easeOutCubic(invLerp(1.56, 1.92, t));
                        const tu = invLerp(1.62, 1.95, t);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(6, 0, easeOutCubic(tu));
                        const scU = invLerp(1.48, 1.86, t);
                        if (scU > 0 && scU < 1) {
                            scanY = lerp(114, 178, easeOutCubic(scU));
                            scanOp = bell(scU) * 0.42;
                        }
                        vfx += vfxSparkleCross(187.5, 180, invLerp(1.80, 2.02, t), ink, 3.8);
                    } else if (t <= 4.95) {
                        loomProg = 1;
                        fillOp = 1;
                        textOp = 1;
                    } else {
                        const tu = invLerp(4.95, 5.18, t);
                        textOp = 1 - easeOutQuad(tu);
                        textDy = lerp(0, 10, easeInCubic(tu));

                        const sinkU = invLerp(5.02, 5.46, t);
                        sinkDy = lerp(0, 74, easeInCubic(sinkU));
                        sinkSx = lerp(1.0, 0.94, easeInOutCubic(sinkU));
                        cardOp = 1 - easeInQuad(invLerp(5.36, 5.48, t));

                        const surfAppear = easeOutCubic(invLerp(4.96, 5.16, t));
                        const surfRetract = easeInOutCubic(invLerp(5.48, 5.90, t));
                        const surfHalfW = 158 * surfAppear * (1 - surfRetract);
                        const surfOp = (1 - surfRetract) * 0.65;
                        if (surfHalfW > 1) {
                            vfx += `<line x1="${fmt(187.5 - surfHalfW)}" y1="181" x2="${fmt(187.5 + surfHalfW)}" y2="181" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(surfOp)}" />`;
                        }

                        if (t >= 5.20 && t <= 5.56) {
                            const du = invLerp(5.20, 5.56, t);
                            [
                                { x: 126, d: 0.08 },
                                { x: 187.5, d: 0.00 },
                                { x: 249, d: 0.14 }
                            ].forEach((dr) => {
                                const ldu = invLerp(dr.d, Math.min(1, dr.d + 0.55), du);
                                if (ldu <= 0 || ldu >= 1) return;
                                const dyDrop = lerp(152, 181, easeInQuad(ldu));
                                const dropLen = 6 * (1 - ldu * 0.4);
                                vfx += `<line x1="${dr.x}" y1="${fmt(dyDrop - dropLen)}" x2="${dr.x}" y2="${fmt(dyDrop)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="${fmt(bell(ldu) * 0.68)}" />`;
                            });
                        }

                        const ripU = invLerp(5.32, 5.94, t);
                        if (ripU > 0 && ripU < 1) {
                            [
                                { delay: 0.00, maxRx: 128, maxRy: 11.5, sw: 1.3, op: 0.72 },
                                { delay: 0.16, maxRx: 86,  maxRy: 7.5,  sw: 1.05, op: 0.52 },
                                { delay: 0.30, maxRx: 44,  maxRy: 4.0,  sw: 0.9,  op: 0.38 }
                            ].forEach((rp) => {
                                const lu = invLerp(rp.delay, 1.0, ripU);
                                if (lu <= 0 || lu >= 1) return;
                                const rRx = lerp(12, rp.maxRx, easeOutCubic(lu));
                                const rRy = lerp(1.5, rp.maxRy, easeOutCubic(lu));
                                const rOp = (1 - easeOutQuad(lu)) * rp.op;
                                vfx += `<ellipse cx="187.5" cy="181" rx="${fmt(rRx)}" ry="${fmt(rRy)}" fill="none" stroke="${ink}" stroke-width="${rp.sw}" opacity="${fmt(rOp)}" />`;
                            });
                        }
                    }

                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const progW = 295 * holdRemain;
                    const icR = 14, icC = 2 * Math.PI * icR;

                    if (cardOp > 0.01) {
                        const clipAttr = t > 4.95 ? `clip-path="url(#${clipPrefix}-above-surface)"` : '';
                        notifSVG = `<g ${clipAttr} opacity="${fmt(cardOp)}">
                            <g transform="translate(187.5, ${fmt(180 + sinkDy)}) scale(${fmt(sinkSx)}, 1) translate(-187.5, -180)">
                                <rect x="24" y="112" width="327" height="68" rx="14" fill="${cardBg}" stroke="none" opacity="${fmt(fillOp)}" />
                                ${scanOp > 0.01 ? `<line x1="34" y1="${fmt(scanY)}" x2="341" y2="${fmt(scanY)}" stroke="${ink}" stroke-width="1" opacity="${fmt(scanOp)}" />` : ''}
                                ${loomProg > 0.01 ? `<g fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="${rightHalfD}" stroke-dasharray="${R_LEN}" stroke-dashoffset="${fmt(R_LEN * (1 - loomProg))}" />
                                    <path d="${leftHalfD}" stroke-dasharray="${L_LEN}" stroke-dashoffset="${fmt(L_LEN * (1 - loomProg))}" />
                                </g>` : ''}
                                ${holdRemain > 0 && t >= 1.88 && t <= 4.96 ? `<line x1="40" y1="112.5" x2="${fmt(40 + progW)}" y2="112.5" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" />` : ''}
                                ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                                    <g transform="translate(54, 146)">
                                        <circle r="${icR}" fill="none" stroke="${ink}" stroke-width="0.95" opacity="0.22" transform="rotate(-90)" stroke-dasharray="${fmt(icC)}" stroke-dashoffset="${fmt(icC * (1 - iconRingProg))}" />
                                        ${notifIconSVG('cloud-down', 0, 0, ink, 0.96, 0.88)}
                                    </g>
                                    <text x="80" y="141" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                                    <text x="80" y="159" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                                    <rect x="285" y="135" width="52" height="22" rx="6" fill="none" stroke="${ink}" stroke-width="1" opacity="0.35" />
                                    <text x="311" y="149.5" fill="${ink}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" opacity="0.88">SYNC ↓</text>
                                </g>` : ''}
                            </g>
                        </g>`;
                    }
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 07: HOLD TO CLOUD (長按上傳 — 同步雲端專屬)
        // ---------------------------------------------------------------------
        {
            id: 'hold-to-cloud',
            num: '07',
            name: '長按上傳',
            group: 'scenario',
            badge: 'SYNC ↑',
            icon: 'cloud-up',
            action: 'hold_launch',
            objX: 240,
            objY: 62,
            desc: '手動儲存／上傳雲端自動觸發；蓄能圓環彈射箭頭入雲並由四角導軌鎖框，結束時雙軌夾收成菱形封包氣動穿線歸雲。',
            sampleTitle: '已上傳備份至雲端',
            sampleSub: '本機進度與設定已完成備份',
            samplePill: '已上傳備份至雲端 · 同步完成',
            glyphSVG: `<circle cx="12" cy="12" r="8.5" stroke-dasharray="36 18" /><path d="M 12 15.5 L 12 8.5 M 9.2 11.3 L 12 8.5 L 14.8 11.3" />`,
            holdStart: 2.00,
            holdEnd: 5.00,
            duration: 6.05,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.04 && t < 0.91) {
                    const charge = invLerp(0.06, 0.90, t);
                    const sq = easeOutQuad(charge);
                    const vibAmt = invLerp(0.50, 0.90, t);
                    const vibX = vibAmt > 0 ? Math.sin(t * 74) * 0.95 * vibAmt : 0;

                    pose.x = 336 + vibX;
                    pose.scaleX = 1 + 0.16 * sq;
                    pose.scaleY = 1 - 0.21 * sq;
                    rig.headPitch = -11 * sq;
                    rig.backArch = 4.2 * sq;
                    rig.eyeMode = charge > 0.22 ? 'focused' : 'normal';

                    const ringR = 22;
                    const ringC = 2 * Math.PI * ringR;
                    const dashOff = ringC * (1 - charge);
                    const ringOp = clamp01(invLerp(0.04, 0.14, t));
                    vfx += `<g opacity="${fmt(ringOp)}">
                        <circle cx="336" cy="81" r="26" fill="none" stroke="${ink}" stroke-width="0.9" stroke-dasharray="2.5 4" opacity="0.28" />
                        <circle cx="336" cy="81" r="${ringR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.16" />
                        <circle cx="336" cy="81" r="${ringR}" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" transform="rotate(-90 336 81)" stroke-dasharray="${fmt(ringC)}" stroke-dashoffset="${fmt(dashOff)}" />
                    </g>`;

                    const tapU = invLerp(0.05, 0.34, t);
                    if (tapU > 0 && tapU < 1) {
                        vfx += `<circle cx="336" cy="79" r="${fmt(lerp(5, 22, easeOutCubic(tapU)))}" fill="none" stroke="${ink}" stroke-width="1.1" opacity="${fmt((1 - tapU) * 0.52)}" />`;
                    }
                    vfx += vfxInwardChargeTicks(336, 81, invLerp(0.42, 0.89, t), ink);
                } else if (t >= 0.91 && t < 1.28) {
                    const u = invLerp(0.91, 1.28, t);
                    const arc = Math.sin(Math.PI * u);
                    pose.x = 336 - 4 * arc;
                    pose.y = 95.1 - arc * 22;
                    pose.scaleX = 1 - 0.11 * arc;
                    pose.scaleY = 1 + 0.16 * arc;
                    pose.rot = 12 * arc;
                    rig.headPitch = 18 * arc;
                    rig.frontLegY = -8 * arc;
                    rig.backLegY = -9 * arc;
                    rig.eyeMode = 'happy';

                    const spOp = bell(invLerp(0.0, 0.58, u)) * 0.65;
                    vfx += `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(spOp)}">
                        <line x1="322" y1="88" x2="322" y2="74" />
                        <line x1="350" y1="86" x2="350" y2="73" />
                    </g>`;
                } else if (t >= 1.28 && t < 1.60) {
                    const u = invLerp(1.28, 1.60, t);
                    pose.x = lerp(336, 284, easeInOutCubic(u));
                    const tr = computeTrot(u, 2, 7.2, 8.8);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.headPitch = 10;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.60 && t < 1.82) {
                    const u = invLerp(1.60, 1.82, t);
                    pose.x = 284;
                    rig.headPitch = lerp(10, -8, bell(u));
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(280, 56, u, ink, 4.0);
                } else if (t >= 1.82 && t < 1.96) {
                    const u = invLerp(1.82, 1.96, t);
                    const ht = computeHopTurn(u, 1, -1, 6.5);
                    pose.x = 284;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.96 && t < 2.28) {
                    const u = invLerp(1.96, 2.28, t);
                    pose.x = lerp(284, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2, 7.2, 8.8);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.28 && t < 2.42) {
                    const u = invLerp(2.28, 2.42, t);
                    const ht = computeHopTurn(u, -1, 1, 6);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else if (t >= 5.52 && t < 5.98) {
                    const u = invLerp(5.52, 5.98, t);
                    const gaze = bell(u);
                    rig.headPitch = 11 * gaze;
                    rig.eyeLookX = -2.6 * gaze;
                    rig.eyeLookY = -3.0 * gaze;
                    if (u > 0.45 && u < 0.85) rig.eyeMode = 'happy';
                } else {
                    rig.blinkAmt = idleBlinkAt(t, 3.55);
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                const relU = invLerp(0.90, 1.24, t);
                if (relU > 0 && relU < 1) {
                    vfx += `<circle cx="336" cy="81" r="${fmt(lerp(22, 42, easeOutCubic(relU)))}" fill="none" stroke="${ink}" stroke-width="1.25" opacity="${fmt((1 - relU) * 0.72)}" />`;
                }

                if (t >= 0.91 && t <= 1.28) {
                    const u = invLerp(0.91, 1.26, t);
                    const px = lerp(322, 240, easeOutCubic(u));
                    const py = lerp(70, 62, u) - Math.sin(Math.PI * u) * 24;
                    const rot = lerp(-36, -68, u);
                    const op = u < 0.85 ? 1 : (1 - (u - 0.85) / 0.15);

                    vfx += `<path d="M 322 70 Q 282 36, 240 62" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="3 4.5" opacity="${fmt(bell(u) * 0.72)}" />`;
                    objSVG += `<g transform="translate(${fmt(px)}, ${fmt(py)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                        <path d="M 0 6 L 0 -6 M -4.2 -1.8 L 0 -6 L 4.2 -1.8" fill="none" stroke="${ink}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />
                    </g>`;
                }

                if (t >= 0.98 && t <= 1.82) {
                    let sc = 1, op = 1, sx = 1, sy = 1;
                    if (t < 1.22) {
                        const u = invLerp(0.98, 1.22, t);
                        sc = lerp(0.55, 1.0, easeOutBack(u, 1.2));
                        op = easeOutQuad(u);
                    } else if (t < 1.54) {
                        const u = invLerp(1.22, 1.54, t);
                        const pop = Math.sin(Math.PI * clamp01(u * 2)) * Math.exp(-u * 2.5);
                        sx = 1 + 0.20 * pop;
                        sy = 1 + 0.16 * pop;
                    } else {
                        const u = invLerp(1.54, 1.82, t);
                        op = 1 - easeInQuad(u);
                        sc = lerp(1.0, 0.85, u);
                    }
                    objSVG += drawCloudSVG(240, 62, sc * sx, sc * sy, cardBg, ink, op, 1.5);
                    if (t >= 1.26 && t <= 1.78) {
                        const ckOp = clamp01(invLerp(1.26, 1.38, t)) * (1 - invLerp(1.56, 1.78, t));
                        objSVG += `<path d="M 235.5 61.5 L 238.8 64.6 L 245 58.2" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(ckOp)}" />`;
                    }
                }

                vfx += vfxImpactBurst(240, 62, invLerp(1.23, 1.48, t), ink, 6, 12, 24);

                if (t >= 1.34 && t <= 1.74) {
                    const u = invLerp(1.34, 1.74, t);
                    const y2 = lerp(70, 114, easeOutCubic(clamp01(u * 1.4)));
                    const y1 = lerp(70, 114, easeInCubic(invLerp(0.32, 1.0, u)));
                    if (y2 - y1 > 0.6) {
                        vfx += `<g stroke="${ink}" stroke-linecap="round" opacity="${fmt((1 - u * 0.35) * 0.88)}">
                            <line x1="237" y1="${fmt(y1)}" x2="237" y2="${fmt(y2)}" stroke-width="1.45" />
                            <line x1="243" y1="${fmt(y1 + 2)}" x2="243" y2="${fmt(Math.min(114, y2))}" stroke-width="1.0" opacity="0.5" />
                        </g>`;
                    }
                    vfx += vfxLedgeRipples(240, 96, invLerp(1.40, 1.70, t), ink, 26);
                }

                const rightTelD = 'M 240 114 L 339 114 A 12 12 0 0 1 351 126 L 351 170 A 12 12 0 0 1 339 182 L 187.5 182';
                const leftTelD  = 'M 240 114 L 36 114 A 12 12 0 0 0 24 126 L 24 170 A 12 12 0 0 0 36 182 L 187.5 182';
                const TR_LEN = 336;
                const TL_LEN = 438;

                if (t >= 1.38 && t <= 6.02) {
                    if (t < 5.00) {
                        let brSpread = 1, brOp = 0.48, traceProg = 1, fillOp = 1, textOp = 0, textDy = 0;

                        if (t < 2.00) {
                            const brU = invLerp(1.38, 1.68, t);
                            brSpread = easeOutBack(brU, 1.35);
                            brOp = lerp(0.92, 0.48, invLerp(1.62, 2.00, t)) * clamp01(brU * 4);
                            traceProg = easeInOutCubic(invLerp(1.46, 1.88, t));
                            fillOp = easeOutCubic(invLerp(1.58, 1.90, t));
                            const tu = invLerp(1.66, 2.00, t);
                            textOp = easeOutCubic(tu);
                            textDy = lerp(7, 0, easeOutCubic(tu));

                            const chU = invLerp(1.52, 1.92, t);
                            if (chU > 0 && chU < 1) {
                                [0, 0.16, 0.32].forEach((delay) => {
                                    const lu = invLerp(delay, Math.min(1, delay + 0.62), chU);
                                    if (lu <= 0 || lu >= 1) return;
                                    const cyCh = lerp(164, 134, easeOutCubic(lu));
                                    vfx += `<path d="M 48 ${fmt(cyCh + 3)} L 54 ${fmt(cyCh - 2)} L 60 ${fmt(cyCh + 3)}" fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(bell(lu) * 0.78)}" />`;
                                });
                            }
                        } else {
                            textOp = 1;
                        }

                        const bx1 = lerp(218, 19, brSpread);
                        const bx2 = lerp(262, 356, brSpread);
                        const by1 = lerp(136, 109, brSpread);
                        const by2 = lerp(160, 187, brSpread);
                        const bl = 9;

                        const holdRemain = typeof holdRemainOverride === 'number'
                            ? clamp01(holdRemainOverride)
                            : (t < 2.00 ? 1 : clamp01(1 - (t - 2.00) / 3.0));
                        const progW = 295 * holdRemain;

                        notifSVG = `<g>
                            <g fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" opacity="${fmt(brOp)}">
                                <path d="M ${fmt(bx1)} ${fmt(by1 + bl)} L ${fmt(bx1)} ${fmt(by1)} L ${fmt(bx1 + bl)} ${fmt(by1)}" />
                                <path d="M ${fmt(bx2 - bl)} ${fmt(by1)} L ${fmt(bx2)} ${fmt(by1)} L ${fmt(bx2)} ${fmt(by1 + bl)}" />
                                <path d="M ${fmt(bx1)} ${fmt(by2 - bl)} L ${fmt(bx1)} ${fmt(by2)} L ${fmt(bx1 + bl)} ${fmt(by2)}" />
                                <path d="M ${fmt(bx2 - bl)} ${fmt(by2)} L ${fmt(bx2)} ${fmt(by2)} L ${fmt(bx2)} ${fmt(by2 - bl)}" />
                            </g>
                            <rect x="24" y="114" width="327" height="68" rx="12" fill="${cardBg}" stroke="none" opacity="${fmt(fillOp)}" />
                            ${traceProg > 0.01 ? `<g fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
                                <path d="${rightTelD}" stroke-dasharray="${TR_LEN}" stroke-dashoffset="${fmt(TR_LEN * (1 - traceProg))}" />
                                <path d="${leftTelD}" stroke-dasharray="${TL_LEN}" stroke-dashoffset="${fmt(TL_LEN * (1 - traceProg))}" />
                            </g>` : ''}
                            ${holdRemain > 0 && t >= 1.92 ? `<line x1="40" y1="181.5" x2="${fmt(40 + progW)}" y2="181.5" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" />` : ''}
                            ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                                ${notifIconSVG('cloud-up', 54, 148, ink, 0.96, 0.96)}
                                <text x="80" y="143" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                                <text x="80" y="161" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                                <rect x="285" y="137" width="52" height="22" rx="6" fill="none" stroke="${ink}" stroke-width="1" opacity="0.35" />
                                <text x="311" y="151.5" fill="${ink}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" opacity="0.88">SYNC ↑</text>
                            </g>` : ''}
                        </g>`;
                    } else {
                        const cx = 187.5;
                        const skyTargetY = 54;
                        if (t < 5.42) {
                            const u = invLerp(5.00, 5.42, t);
                            const textOp = 1 - easeOutQuad(invLerp(0.0, 0.34, u));
                            const foldU = easeInOutCubic(invLerp(0.14, 1.0, u));
                            const w = lerp(327, 20, foldU);
                            const h = lerp(68, 20, foldU);
                            const rx = lerp(12, 3, foldU);
                            const rot = lerp(0, 45, easeInOutCubic(invLerp(0.45, 1.0, u)));
                            const x = cx - w / 2;

                            const railOp = bell(invLerp(0.04, 0.85, u)) * 0.72;
                            const rxL = x - 5, rxR = x + w + 5;
                            if (railOp > 0.02) {
                                vfx += `<g stroke="${ink}" stroke-width="1.3" stroke-linecap="round" opacity="${fmt(railOp)}">
                                    <line x1="${fmt(rxL)}" y1="${fmt(148 - h * 0.55)}" x2="${fmt(rxL)}" y2="${fmt(148 + h * 0.55)}" />
                                    <line x1="${fmt(rxR)}" y1="${fmt(148 - h * 0.55)}" x2="${fmt(rxR)}" y2="${fmt(148 + h * 0.55)}" />
                                </g>`;
                            }

                            const arrOp = easeOutCubic(invLerp(0.62, 1.0, u));
                            notifSVG = `<g>
                                <g transform="translate(${cx}, 148) rotate(${fmt(rot)})">
                                    <rect x="${fmt(-w / 2)}" y="${fmt(-h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" />
                                </g>
                                ${arrOp > 0.02 ? `<path d="M ${cx} 153 L ${cx} 143 M ${cx - 3.6} 146.4 L ${cx} 142.8 L ${cx + 3.6} 146.4" fill="none" stroke="${ink}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(arrOp)}" />` : ''}
                                ${textOp > 0.01 ? `<g opacity="${fmt(textOp)}">
                                    ${notifIconSVG('cloud-up', 54, 148, ink, 0.96, 0.96)}
                                    <text x="80" y="143" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                                    <text x="80" y="161" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                                </g>` : ''}
                            </g>`;
                        } else {
                            let py = 148, sx = 1, sy = 1, op = 1;
                            if (t < 5.52) {
                                const cu = invLerp(5.42, 5.52, t);
                                py = lerp(148, 156, easeOutQuad(cu));
                                sx = lerp(1.0, 1.18, cu);
                                sy = lerp(1.0, 0.80, cu);
                                vfx += `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(bell(cu) * 0.72)}">
                                    <line x1="${cx - 10}" y1="168" x2="${cx - 4}" y2="171" />
                                    <line x1="${cx + 10}" y1="168" x2="${cx + 4}" y2="171" />
                                </g>`;
                            } else if (t < 5.84) {
                                const lu = invLerp(5.52, 5.84, t);
                                py = lerp(156, skyTargetY, easeInCubic(lu));
                                sx = lerp(0.84, 0.72, lu);
                                sy = lerp(1.22, 1.38, lu);
                                op = 1 - easeInQuad(invLerp(0.82, 1.0, lu));

                                const exOp = bell(lu) * 0.8;
                                vfx += `<g stroke="${ink}" stroke-linecap="round" opacity="${fmt(exOp)}">
                                    <line x1="${cx - 8}" y1="${fmt(py + 14)}" x2="${cx - 8}" y2="${fmt(py + 34)}" stroke-width="1.05" opacity="0.65" />
                                    <line x1="${cx}" y1="${fmt(py + 16)}" x2="${cx}" y2="${fmt(py + 52)}" stroke-width="1.45" />
                                    <line x1="${cx + 8}" y1="${fmt(py + 14)}" x2="${cx + 8}" y2="${fmt(py + 34)}" stroke-width="1.05" opacity="0.65" />
                                </g>`;
                            } else {
                                op = 0;
                            }

                            vfx += vfxEllipticalWaterRipple(cx, 96, invLerp(5.63, 5.98, t), ink);
                            vfx += vfxImpactBurst(cx, skyTargetY, invLerp(5.78, 6.02, t), ink, 6, 4, 16);
                            const popU = invLerp(5.78, 6.02, t);
                            if (popU > 0 && popU < 1) {
                                vfx += `<circle cx="${cx}" cy="${skyTargetY}" r="${fmt(lerp(5, 18, easeOutCubic(popU)))}" fill="none" stroke="${ink}" stroke-width="1.15" opacity="${fmt((1 - popU) * 0.65)}" />`;
                            }

                            if (op > 0.01) {
                                notifSVG = `<g transform="translate(${cx}, ${fmt(py)}) scale(${fmt(sx)}, ${fmt(sy)})" opacity="${fmt(op)}">
                                    <rect x="-10" y="-10" width="20" height="20" rx="3" transform="rotate(45)" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />
                                    <path d="M 0 5 L 0 -5 M -3.6 -1.6 L 0 -5.2 L 3.6 -1.6" fill="none" stroke="${ink}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
                                </g>`;
                            }
                        }
                    }
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 08: BUY ORDER (買進成交 — 買進專屬)
        // ---------------------------------------------------------------------
        {
            id: 'buy-order',
            num: '08',
            name: '買進成交',
            group: 'scenario',
            badge: 'BUY ↗',
            icon: 'buy',
            action: 'scoop_up',
            objX: 246,
            objY: 85,
            desc: '買進成交／送出買單自動觸發；極簡幣徽彈落，小山豬俯身探底一挑頂升，展開描繪揚升走勢折線與高點星芒並化為斜箭退場。',
            sampleTitle: '買進委託已成交',
            sampleSub: 'NVDA · 10 股 · 限價成交',
            samplePill: '買進成交 · NVDA 10 股',
            glyphSVG: `<circle cx="7" cy="17" r="2.2" /><path d="M 9 15.5 L 13 11.5 L 15.5 13.5 L 20 6.5" /><path d="M 16 6.5 L 20 6.5 L 20 10.5" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.22 && t < 0.58) {
                    const u = invLerp(0.22, 0.44, t);
                    rig.headPitch = 11 * easeOutCubic(u);
                    rig.eyeLookX = -2.9 * easeOutCubic(u);
                    rig.eyeLookY = -1.8 * (1 - invLerp(0.40, 0.58, t));
                    vfx += vfxAlertTicks(325, 61, invLerp(0.25, 0.52, t), ink, 2, 32);
                } else if (t >= 0.58 && t < 0.98) {
                    const u = invLerp(0.58, 0.98, t);
                    pose.x = lerp(336, 276, easeInOutCubic(u));
                    const tr = computeTrot(u, 2.5, 7.6, 9.4);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.headPitch = -6 * easeOutQuad(u);
                    rig.eyeLookX = -3.0;
                } else if (t >= 0.98 && t < 1.15) {
                    const u = invLerp(0.98, 1.15, t);
                    pose.x = lerp(276, 271, easeOutQuad(u));
                    pose.scaleX = 1 + 0.12 * u;
                    pose.scaleY = 1 - 0.14 * u;
                    rig.headPitch = lerp(-6, -17, easeOutCubic(u));
                    rig.backArch = 3.5 * u;
                    rig.eyeMode = 'focused';
                } else if (t >= 1.15 && t < 1.42) {
                    const u = invLerp(1.15, 1.42, t);
                    const hop = Math.sin(Math.PI * clamp01(u * 1.15));
                    pose.x = lerp(271, 266, easeOutCubic(u));
                    pose.y = 95.1 - hop * 12;
                    pose.rot = 13 * hop;
                    pose.scaleX = 1 - 0.08 * hop;
                    pose.scaleY = 1 + 0.13 * hop;
                    rig.headPitch = lerp(-17, 19, easeOutBack(clamp01(u * 1.25), 1.3));
                    rig.frontLegY = -6 * hop;
                    rig.backLegY = -6 * hop;
                    rig.eyeMode = u > 0.45 ? 'happy' : 'focused';
                } else if (t >= 1.42 && t < 1.72) {
                    const u = invLerp(1.42, 1.72, t);
                    pose.x = 266;
                    rig.headPitch = lerp(12, -8, easeOutCubic(u)) * (1 - 0.4 * invLerp(0.65, 1.0, u));
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(262, 56, invLerp(0.15, 0.85, u), ink, 4.2);
                } else if (t >= 1.72 && t < 1.86) {
                    const u = invLerp(1.72, 1.86, t);
                    const ht = computeHopTurn(u, 1, -1, 7);
                    pose.x = 266;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.86 && t < 2.24) {
                    const u = invLerp(1.86, 2.24, t);
                    pose.x = lerp(266, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 3, 7.8, 9.4);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.24 && t < 2.38) {
                    const u = invLerp(2.24, 2.38, t);
                    const ht = computeHopTurn(u, -1, 1, 6);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.45), idleBlinkAt(t, 5.52));
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                vfx += vfxLedgeRipples(246, 96, invLerp(0.26, 0.50, t), ink, 24);
                vfx += vfxImpactBurst(250, 81, invLerp(1.18, 1.44, t), ink, 6, 4, 19);

                if (t >= 0.04 && t < 1.58) {
                    let cxCoin = 246, cyCoin = 85, rot = 0, op = 1;
                    if (t < 0.27) {
                        const u = invLerp(0.04, 0.27, t);
                        cyCoin = lerp(6, 85, easeInQuad(u));
                        op = clamp01(u * 4);
                        vfx += `<line x1="246" y1="${fmt(cyCoin - 13)}" x2="246" y2="${fmt(cyCoin - 34 * u)}" stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="0.48" />`;
                    } else if (t < 0.48) {
                        const u = invLerp(0.27, 0.48, t);
                        if (u < 0.62) cyCoin = 85 - Math.sin(Math.PI * (u / 0.62)) * 13;
                        else cyCoin = 85 - Math.sin(Math.PI * ((u - 0.62) / 0.38)) * 4.5;
                    } else if (t >= 1.18) {
                        const u = invLerp(1.18, 1.58, t);
                        cxCoin = lerp(246, 46, easeOutQuad(u));
                        cyCoin = lerp(85, 162, easeInCubic(u)) - Math.sin(Math.PI * u) * 34;
                        rot = u * 360;
                        vfx += `<path d="M 246 85 Q 158 34, 46 162" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="4 4.5" opacity="${fmt(bell(u) * 0.65)}" />`;
                    }

                    objSVG = `<g transform="translate(${fmt(cxCoin)}, ${fmt(cyCoin)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                        <circle r="10.2" fill="${cardBg}" stroke="${ink}" stroke-width="1.5" />
                        <path d="M -3.8 1.5 L 0 -2.8 L 3.8 1.5" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                    </g>`;
                }

                if (t >= 1.54 && t <= 5.60) {
                    let x = 20, y = 112, w = 335, h = 72, rx = 12, cardOp = 1, textOp = 0, textDy = 0, trendProg = 1;

                    if (t < 1.95) {
                        const u = invLerp(1.54, 1.95, t);
                        const e = easeOutBack(u, 1.06);
                        w = lerp(28, 335, e);
                        h = lerp(22, 72, easeOutCubic(invLerp(0.05, 0.78, u)));
                        x = lerp(32, 20, easeOutCubic(u));
                        y = lerp(152, 112, easeOutCubic(u));
                        rx = lerp(11, 12, u);
                        trendProg = easeOutCubic(invLerp(0.22, 0.96, u));
                        const tu = invLerp(0.48, 1.0, u);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(6, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        textOp = 1;
                        trendProg = 1;
                    } else {
                        const u = invLerp(4.95, 5.58, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.26, u));
                        const exU = easeInCubic(invLerp(0.14, 0.78, u));
                        w = lerp(335, 36, exU);
                        h = lerp(72, 2.2, exU);
                        x = lerp(20, 326, exU);
                        y = lerp(112, 108, exU);
                        cardOp = 1 - easeInQuad(invLerp(0.62, 0.88, u));

                        const dartU = invLerp(0.50, 1.0, u);
                        if (dartU > 0 && dartU < 1) {
                            const dx = lerp(318, 362, easeOutCubic(dartU));
                            const dy = lerp(136, 98, easeOutCubic(dartU));
                            vfx += `<g stroke="${ink}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt((1 - dartU) * 0.8)}">
                                <path d="M ${fmt(dx - 16)} ${fmt(dy + 13)} L ${fmt(dx)} ${fmt(dy)}" />
                                <path d="M ${fmt(dx - 6)} ${fmt(dy)} L ${fmt(dx)} ${fmt(dy)} L ${fmt(dx)} ${fmt(dy + 6)}" fill="none" />
                            </g>`;
                        }
                    }

                    const trendPath = 'M 232 168 L 258 155 L 274 161 L 304 137 L 336 124';
                    const TREND_LEN = 132;
                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const progW = Math.max(0, (w - 28) * holdRemain);

                    vfx += vfxSparkleCross(336, 124, invLerp(1.82, 2.18, t), ink, 5.2);

                    notifSVG = `<g opacity="${fmt(cardOp)}">
                        <rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(1, w))}" height="${fmt(Math.max(1.2, h))}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                        ${t >= 1.62 && t < 5.15 ? `<path d="${trendPath}" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" opacity="${fmt(t < 1.95 ? 0.52 : 0.18 * (1 - invLerp(4.95, 5.15, t)))}" stroke-dasharray="${TREND_LEN}" stroke-dashoffset="${fmt(TREND_LEN * (1 - trendProg))}" />` : ''}
                        ${holdRemain > 0 && t >= 1.88 && t <= 4.96 ? `<line x1="${fmt(x + 14)}" y1="${fmt(y + h - 0.5)}" x2="${fmt(x + 14 + progW)}" y2="${fmt(y + h - 0.5)}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" />` : ''}
                        ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                            ${notifIconSVG('buy', x + 30, y + h / 2, ink, 0.98, 1.0)}
                            <text x="${fmt(x + 56)}" y="${fmt(y + 31)}" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                            <text x="${fmt(x + 56)}" y="${fmt(y + 50)}" fill="${inkSub}" font-size="11.5">${copy.sub}</text>
                            <rect x="${fmt(x + w - 62)}" y="${fmt(y + 15)}" width="48" height="20" rx="5.5" fill="none" stroke="${ink}" stroke-width="1.15" opacity="0.6" />
                            <text x="${fmt(x + w - 38)}" y="${fmt(y + 28.5)}" fill="${ink}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle">BUY ↗</text>
                        </g>` : ''}
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        },

        // ---------------------------------------------------------------------
        // 09: SELL ORDER (賣出落袋 — 賣出專屬)
        // ---------------------------------------------------------------------
        {
            id: 'sell-order',
            num: '09',
            name: '賣出落袋',
            group: 'scenario',
            badge: 'SELL ↘',
            icon: 'sell',
            action: 'shove',
            objX: 254,
            objY: 84,
            desc: '賣出成交／送出賣單自動觸發；切角憑證降落並由小山豬雙斜線俐落推出，滑入帳冊基準線展開撕票收據，結束沿虛線裁離退場。',
            sampleTitle: '賣出委託已成交',
            sampleSub: 'NVDA · 10 股 · 已入帳',
            samplePill: '賣出成交 · NVDA 已入帳',
            glyphSVG: `<path d="M 4 7 L 20 7 L 20 17 L 4 17 Z" /><line x1="15" y1="7" x2="15" y2="17" stroke-dasharray="2 2" /><path d="M 7.5 10.2 L 11.5 14.2 M 8.8 14.2 L 11.5 14.2 L 11.5 11.5" />`,
            holdStart: 1.95,
            holdEnd: 4.95,
            duration: 5.90,
            evaluate(t, copy, theme, clipPrefix, holdRemainOverride) {
                const { ink, inkSub, cardBg } = theme;
                const pose = { x: 336, y: 95.1, scaleX: 1, scaleY: 1, flipX: 1, rot: 0 };
                const rig = createEmptyRig();
                let vfx = '';
                let objSVG = '';
                let notifSVG = '';

                if (t >= 0.22 && t < 0.58) {
                    const u = invLerp(0.22, 0.44, t);
                    rig.headPitch = 10 * easeOutCubic(u);
                    rig.eyeLookX = -2.8 * easeOutCubic(u);
                    rig.eyeLookY = -1.6 * (1 - invLerp(0.40, 0.58, t));
                    vfx += vfxAlertTicks(325, 61, invLerp(0.26, 0.52, t), ink, 2, 30);
                } else if (t >= 0.58 && t < 0.96) {
                    const u = invLerp(0.58, 0.96, t);
                    pose.x = lerp(336, 292, easeInOutCubic(u));
                    const tr = computeTrot(u, 2, 7.2, 8.8);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeLookX = -3.0;
                } else if (t >= 0.96 && t < 1.12) {
                    const u = invLerp(0.96, 1.12, t);
                    pose.x = lerp(292, 296, easeOutQuad(u));
                    pose.scaleX = 1 + 0.09 * u;
                    pose.scaleY = 1 - 0.11 * u;
                    rig.headPitch = -9 * u;
                    rig.eyeMode = 'focused';
                } else if (t >= 1.12 && t < 1.36) {
                    const u = invLerp(1.12, 1.36, t);
                    pose.x = lerp(296, 273, easeOutBack(u, 1.25));
                    pose.scaleX = 1 + 0.10 * bell(u);
                    pose.scaleY = 1 - 0.07 * bell(u);
                    rig.headPitch = lerp(-9, 4, easeOutCubic(u));
                    rig.frontLegX = -7 * bell(u);
                    rig.eyeMode = 'focused';
                } else if (t >= 1.36 && t < 1.72) {
                    const u = invLerp(1.36, 1.72, t);
                    pose.x = 273;
                    rig.headPitch = -4 - Math.sin(u * Math.PI * 4) * 5.5 * (1 - u * 0.25);
                    rig.eyeMode = 'happy';
                    vfx += vfxSparkleCross(270, 56, invLerp(0.2, 0.85, u), ink, 4.0);
                } else if (t >= 1.72 && t < 1.86) {
                    const u = invLerp(1.72, 1.86, t);
                    const ht = computeHopTurn(u, 1, -1, 6.5);
                    pose.x = 273;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                    rig.eyeMode = 'happy';
                } else if (t >= 1.86 && t < 2.22) {
                    const u = invLerp(1.86, 2.22, t);
                    pose.x = lerp(273, 336, easeInOutCubic(u));
                    pose.flipX = -1;
                    const tr = computeTrot(u, 2.5, 7.5, 9.0);
                    pose.y = 95.1 + tr.hopY;
                    pose.rot = -tr.rot;
                    rig.frontLegX = tr.frontLegX;
                    rig.frontLegY = tr.frontLegY;
                    rig.backLegX = tr.backLegX;
                    rig.backLegY = tr.backLegY;
                    rig.eyeMode = 'happy';
                } else if (t >= 2.22 && t < 2.36) {
                    const u = invLerp(2.22, 2.36, t);
                    const ht = computeHopTurn(u, -1, 1, 6);
                    pose.x = 336;
                    pose.flipX = ht.flipX;
                    pose.y = 95.1 + ht.hopY;
                    pose.scaleY = ht.scaleY;
                } else {
                    rig.blinkAmt = Math.max(idleBlinkAt(t, 3.48), idleBlinkAt(t, 5.52));
                    rig.backArch = Math.sin(t * 2.1) * 0.45;
                }

                vfx += vfxLedgeRipples(256, 96, invLerp(0.28, 0.52, t), ink, 22);
                vfx += vfxDiagonalShear(258, 82, invLerp(1.16, 1.38, t), ink);
                vfx += vfxImpactBurst(256, 82, invLerp(1.17, 1.38, t), ink, 5, 4, 15);

                if (t >= 0.04 && t < 1.56) {
                    let sx = 256, sy = 84, srot = 0, sop = 1;
                    if (t < 0.30) {
                        const u = invLerp(0.04, 0.30, t);
                        sy = lerp(8, 84, easeOutQuad(u));
                        sop = clamp01(u * 4);
                        vfx += `<line x1="256" y1="${fmt(sy - 13)}" x2="256" y2="${fmt(sy - 30 * u)}" stroke="${ink}" stroke-width="1.1" stroke-linecap="round" opacity="0.45" />`;
                    } else if (t < 0.44) {
                        const u = invLerp(0.30, 0.44, t);
                        sy = 84 - Math.sin(Math.PI * u) * 3.5;
                    } else if (t >= 1.18) {
                        const u = invLerp(1.18, 1.56, t);
                        sx = lerp(256, 198, easeOutQuad(u));
                        sy = lerp(84, 172, easeInCubic(u));
                        srot = lerp(0, -18, u);
                        vfx += `<path d="M 256 84 Q 214 114, 198 172" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="4 4" opacity="${fmt(bell(u) * 0.65)}" />`;
                    }

                    objSVG = `<g transform="translate(${fmt(sx)}, ${fmt(sy)}) rotate(${fmt(srot)})" opacity="${fmt(sop)}">
                        <path d="M -10 -9 L 10 -9 L 13 -6 L 13 6 L 10 9 L -10 9 L -13 6 L -13 -6 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" stroke-linejoin="round" />
                        <path d="M -3.5 -3 L 3.5 3 M 0 3 L 3.5 3 L 3.5 -0.5" fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
                    </g>`;
                }

                if (t >= 1.36 && t <= 1.66) {
                    const u = invLerp(1.36, 1.66, t);
                    const halfW = lerp(18, 168, easeOutCubic(u));
                    const dip = t >= 1.50 ? Math.sin(invLerp(1.50, 1.66, t) * Math.PI) * 5.5 : 0;
                    vfx += `<path d="M ${fmt(187.5 - halfW)} 184 Q 187.5 ${fmt(184 + dip)} ${fmt(187.5 + halfW)} 184" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" opacity="${fmt(0.85 * (1 - invLerp(0.75, 1.0, u)))}" />`;
                }

                if (t >= 1.52 && t <= 5.62) {
                    const leftX = 20, rightX = 355, seamX = 276, bottomY = 184;
                    let topY = 112, cardOp = 1, textOp = 0, textDy = 0;
                    let stubDx = 0, stubRot = 0, stubOp = 1, mainDx = 0, mainScaleY = 1;

                    if (t < 1.95) {
                        const u = invLerp(1.52, 1.95, t);
                        topY = lerp(178, 112, easeOutBack(u, 1.05));
                        const tu = invLerp(0.46, 1.0, u);
                        textOp = easeOutCubic(tu);
                        textDy = lerp(6, 0, easeOutCubic(tu));
                    } else if (t <= 4.95) {
                        textOp = 1;
                    } else {
                        const u = invLerp(4.95, 5.60, t);
                        textOp = 1 - easeOutQuad(invLerp(0.0, 0.24, u));

                        const cutU = invLerp(0.10, 0.44, u);
                        if (cutU > 0 && cutU < 1) {
                            const cy1 = lerp(106, 188, easeInCubic(cutU));
                            const cy2 = lerp(106, 192, easeOutCubic(cutU));
                            vfx += `<line x1="${seamX}" y1="${fmt(cy1)}" x2="${seamX}" y2="${fmt(cy2)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity="${fmt(bell(cutU) * 0.95)}" />`;
                        }

                        const detU = invLerp(0.24, 0.78, u);
                        stubDx = lerp(0, 22, easeOutCubic(detU));
                        stubRot = lerp(0, 6, easeOutCubic(detU));
                        stubOp = 1 - easeInQuad(invLerp(0.32, 0.78, u));

                        const foldU = invLerp(0.36, 0.84, u);
                        mainScaleY = lerp(1, 0.03, easeInOutCubic(foldU));
                        mainDx = lerp(0, 88, easeInCubic(invLerp(0.56, 1.0, u)));
                        cardOp = 1 - easeInQuad(invLerp(0.72, 1.0, u));
                    }

                    const h = Math.max(4, bottomY - topY);
                    const r = Math.min(10, h * 0.45);
                    const nr = Math.min(4.5, h * 0.12);

                    const mainPath = `M ${leftX + r} ${fmt(topY)} L ${seamX - nr} ${fmt(topY)} A ${fmt(nr)} ${fmt(nr)} 0 0 0 ${seamX} ${fmt(topY + nr)} L ${seamX} ${fmt(bottomY - nr)} A ${fmt(nr)} ${fmt(nr)} 0 0 0 ${seamX - nr} ${fmt(bottomY)} L ${leftX + r} ${fmt(bottomY)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${leftX} ${fmt(bottomY - r)} L ${leftX} ${fmt(topY + r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${leftX + r} ${fmt(topY)} Z`;
                    const stubPath = `M ${seamX} ${fmt(topY + nr)} A ${fmt(nr)} ${fmt(nr)} 0 0 0 ${seamX + nr} ${fmt(topY)} L ${rightX - r} ${fmt(topY)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${rightX} ${fmt(topY + r)} L ${rightX} ${fmt(bottomY - r)} A ${fmt(r)} ${fmt(r)} 0 0 1 ${rightX - r} ${fmt(bottomY)} L ${seamX + nr} ${fmt(bottomY)} A ${fmt(nr)} ${fmt(nr)} 0 0 0 ${seamX} ${fmt(bottomY - nr)} Z`;

                    const holdRemain = typeof holdRemainOverride === 'number'
                        ? clamp01(holdRemainOverride)
                        : (t < 1.95 ? 1 : (t <= 4.95 ? 1 - (t - 1.95) / 3.0 : 0));
                    const sealR = 11;
                    const sealC = 2 * Math.PI * sealR;
                    const sealOff = sealC * (1 - holdRemain);
                    const midY = topY + h / 2;

                    notifSVG = `<g>
                        <g transform="translate(${fmt(mainDx)}, ${bottomY}) scale(1, ${fmt(mainScaleY)}) translate(0, ${-bottomY})" opacity="${fmt(cardOp)}">
                            <path d="${mainPath}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" stroke-linejoin="round" />
                            ${textOp > 0.01 ? `<g transform="translate(0, ${fmt(textDy)})" opacity="${fmt(textOp)}">
                                ${notifIconSVG('sell', leftX + 28, midY, ink, 0.98, 1.0)}
                                <text x="${leftX + 52}" y="${fmt(midY - 5)}" fill="${ink}" font-size="13.5" font-weight="600" letter-spacing="0.2">${copy.title}</text>
                                <text x="${leftX + 52}" y="${fmt(midY + 13)}" fill="${inkSub}" font-size="11.2">${copy.sub}</text>
                            </g>` : ''}
                        </g>
                        <g transform="translate(${fmt(stubDx)}, 0) rotate(${fmt(stubRot)} ${seamX} ${fmt(midY)})" opacity="${fmt(stubOp * cardOp)}">
                            <path d="${stubPath}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" stroke-linejoin="round" />
                            <line x1="${seamX}" y1="${fmt(topY + nr + 2)}" x2="${seamX}" y2="${fmt(bottomY - nr - 2)}" stroke="${cardBg}" stroke-width="2" />
                            <line x1="${seamX}" y1="${fmt(topY + nr + 2)}" x2="${seamX}" y2="${fmt(bottomY - nr - 2)}" stroke="${ink}" stroke-width="1.05" stroke-dasharray="2.5 3.5" opacity="0.55" />
                            ${textOp > 0.01 ? `<g opacity="${fmt(textOp)}">
                                <g transform="translate(316, ${fmt(midY - 8)}) rotate(-90)">
                                    <circle r="${sealR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.2" />
                                    <circle r="${sealR}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="${fmt(sealC)}" stroke-dashoffset="${fmt(sealOff)}" />
                                </g>
                                <path d="M 312.5 ${fmt(midY - 11.5)} L 319.5 ${fmt(midY - 4.5)} M 315.5 ${fmt(midY - 4.5)} L 319.5 ${fmt(midY - 4.5)} L 319.5 ${fmt(midY - 8.5)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                                <text x="316" y="${fmt(midY + 19)}" fill="${ink}" font-size="9.5" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" letter-spacing="0.8">SELL</text>
                            </g>` : ''}
                        </g>
                    </g>`;
                }

                return { pose, rig, vfx, objSVG, notifSVG };
            }
        }
    ];

    const STYLE_MAP = {};
    STYLES.forEach((s) => { STYLE_MAP[s.id] = s; });

    // =========================================================================
    // 5. RAPID-FIRE BURST MODE RENDERERS（連發時 9 款專屬物件與專屬退場卡片）
    // =========================================================================
    function renderObjectGlyph(variantId, cx, cy, rot, op, theme) {
        const { ink, cardBg } = theme;
        if (variantId === 'cloud-pull') return drawCloudSVG(cx, cy, 0.92, 0.92, cardBg, ink, op, 1.45);
        if (variantId === 'hold-to-cloud') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <path d="M 0 6 L 0 -6 M -4 -1.8 L 0 -6 L 4 -1.8" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </g>`;
        }
        if (variantId === 'buy-order') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <circle r="9.8" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />
                <path d="M -3.6 1.4 L 0 -2.6 L 3.6 1.4" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
            </g>`;
        }
        if (variantId === 'sell-order') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <path d="M -9 -8 L 9 -8 L 12 -5 L 12 5 L 9 8 L -9 8 L -12 5 L -12 -5 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round" />
                <path d="M -3 -2.5 L 3 2.5 M 0 2.5 L 3 2.5 L 3 -0.5" fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />
            </g>`;
        }
        if (variantId === 'meteor-boop') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <path d="M 0 -10 L 3 -3 L 10 0 L 3 3 L 0 10 L -3 3 L -10 0 L -3 -3 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round" />
            </g>`;
        }
        if (variantId === 'dewdrop-pounce') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)})" opacity="${fmt(op)}">
                <path d="M 0 -9.5 C 4.5 -3, 6.4 1, 6.4 3.5 A 6.4 6.4 0 1 1 -6.4 3.5 C -6.4 1, -4.5 -3, 0 -9.5 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" />
            </g>`;
        }
        if (variantId === 'pendulum-flick') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <line x1="0" y1="-26" x2="0" y2="-9" stroke="${ink}" stroke-width="1.05" stroke-dasharray="2.5 2.5" opacity="0.55" />
                <path d="M -7 -9 L 7 -9 L 7 9 L 0 4.5 L -7 9 Z" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round" />
            </g>`;
        }
        if (variantId === 'rolling-pebble') {
            return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)})" opacity="${fmt(op)}">
                <circle r="9.5" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />
                <path d="M -3.8 -3.8 A 5.4 5.4 0 0 1 3.8 -3.8" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="0.72" />
            </g>`;
        }
        return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot - 10)})" opacity="${fmt(op)}">
            <rect x="-14" y="-9" width="28" height="18" rx="3" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" />
            <line x1="-8" y1="-2" x2="8" y2="-2" stroke="${ink}" stroke-width="1.15" opacity="0.6" />
            <line x1="-8" y1="3" x2="2" y2="3" stroke="${ink}" stroke-width="1.15" opacity="0.4" />
        </g>`;
    }

    function renderBurstCardSVG(c, theme, idPrefix) {
        const { ink, inkSub, cardBg } = theme;
        const cx = 187.5;
        const h = c.variantId === 'rolling-pebble' ? 54 : 68;
        const w = 331;
        const x = cx - w / 2;
        const y = c.y;
        const cy = y + h / 2;

        const enterU = c.phase === 'enter' ? easeOutBack(clamp01(c.enterAge / c.enterDur), 1.05) : 1;
        const enterOp = c.phase === 'enter' ? easeOutCubic(clamp01(c.enterAge / (c.enterDur * 0.65))) : 1;
        const textOp = c.phase === 'enter'
            ? easeOutCubic(invLerp(0.35, 1.0, c.enterAge / c.enterDur))
            : (c.phase === 'exit' ? 1 - easeOutQuad(invLerp(0.0, 0.28, c.exitAge / c.exitDur)) : 1);

        const pulseS = c.pulseAge < 1 ? 1 + 0.042 * Math.sin(Math.PI * c.pulseAge) * Math.exp(-2.0 * c.pulseAge) : 1;
        const holdRemain = c.phase === 'enter' ? 1 : (c.phase === 'hold' ? clamp01(1 - c.holdElapsed / Math.max(0.1, c.holdLimit)) : 0);

        if (c.phase === 'exit') {
            const u = clamp01(c.exitAge / c.exitDur);
            if (c.variantId === 'cloud-pull') {
                const surfY = y + h + 1;
                const sinkU = invLerp(0.04, 0.56, u);
                const sinkDy = lerp(0, h + 6, easeInCubic(sinkU));
                const sinkSx = lerp(1.0, 0.94, easeInOutCubic(sinkU));
                const cardOp = (1 - easeInQuad(invLerp(0.46, 0.58, u))) * c.opacity;
                const surfAppear = easeOutCubic(invLerp(0.0, 0.22, u));
                const surfRetract = easeInOutCubic(invLerp(0.56, 0.98, u));
                const surfHalfW = 158 * surfAppear * (1 - surfRetract);
                const surfOp = (1 - surfRetract) * 0.65 * c.opacity;
                let ripples = '';
                const ripU = invLerp(0.38, 1.0, u);
                if (ripU > 0 && ripU < 1) {
                    [{ delay: 0.0, maxRx: 120, maxRy: 10.5, sw: 1.25, op: 0.72 }, { delay: 0.18, maxRx: 78, maxRy: 6.8, sw: 1.0, op: 0.50 }].forEach((rp) => {
                        const lu = invLerp(rp.delay, 1.0, ripU);
                        if (lu <= 0 || lu >= 1) return;
                        ripples += `<ellipse cx="${cx}" cy="${fmt(surfY)}" rx="${fmt(lerp(12, rp.maxRx, easeOutCubic(lu)))}" ry="${fmt(lerp(1.5, rp.maxRy, easeOutCubic(lu)))}" fill="none" stroke="${ink}" stroke-width="${rp.sw}" opacity="${fmt((1 - easeOutQuad(lu)) * rp.op * c.opacity)}" />`;
                    });
                }
                const clipId = `${idPrefix}-surf-${c.id}`;
                return `<g transform="translate(${cx}, ${fmt(cy)}) scale(${fmt(c.scale)}) translate(${-cx}, ${fmt(-cy)})">
                    <defs><clipPath id="${clipId}"><rect x="0" y="0" width="375" height="${fmt(surfY)}" /></clipPath></defs>
                    ${cardOp > 0.01 ? `<g clip-path="url(#${clipId})" opacity="${fmt(cardOp)}">
                        <g transform="translate(${cx}, ${fmt(surfY + sinkDy)}) scale(${fmt(sinkSx)}, 1) translate(${-cx}, ${fmt(-surfY)})">
                            <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="14" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                        </g>
                    </g>` : ''}
                    ${surfHalfW > 1 ? `<line x1="${fmt(cx - surfHalfW)}" y1="${fmt(surfY)}" x2="${fmt(cx + surfHalfW)}" y2="${fmt(surfY)}" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(surfOp)}" />` : ''}
                    ${ripples}
                </g>`;
            }
            if (c.variantId === 'hold-to-cloud') {
                if (u < 0.48) {
                    const fu = easeInOutCubic(u / 0.48);
                    const fw = lerp(w, 20, fu);
                    const fh = lerp(h, 20, fu);
                    const frot = lerp(0, 45, invLerp(0.45, 1, fu));
                    return `<g opacity="${fmt(c.opacity)}"><g transform="translate(${cx}, ${fmt(cy)}) scale(${fmt(c.scale)}) rotate(${fmt(frot)})"><rect x="${fmt(-fw / 2)}" y="${fmt(-fh / 2)}" width="${fmt(fw)}" height="${fmt(fh)}" rx="${fmt(lerp(12, 3, fu))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" /></g></g>`;
                }
                const lu = invLerp(0.48, 1.0, u);
                const py = lerp(cy + 6, 52, easeInCubic(lu));
                const pOp = (1 - easeInQuad(invLerp(0.76, 1.0, lu))) * c.opacity;
                return `<g opacity="${fmt(pOp)}">
                    <line x1="${cx}" y1="${fmt(py + 14)}" x2="${cx}" y2="${fmt(py + 44)}" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" opacity="0.72" />
                    <g transform="translate(${cx}, ${fmt(py)}) scale(0.8, 1.28)">
                        <rect x="-10" y="-10" width="20" height="20" rx="3" transform="rotate(45)" fill="${cardBg}" stroke="${ink}" stroke-width="1.45" />
                        <path d="M 0 5 L 0 -5 M -3.5 -1.6 L 0 -5 L 3.5 -1.6" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                    </g>
                </g>`;
            }
            if (c.variantId === 'sell-order') {
                const seamX = 276;
                const stubDx = lerp(0, 22, easeOutCubic(invLerp(0.20, 0.85, u)));
                const stubOp = (1 - easeInQuad(invLerp(0.28, 0.82, u))) * c.opacity;
                const mainSy = lerp(1, 0.04, easeInOutCubic(invLerp(0.32, 0.88, u)));
                const mainDx = lerp(0, 75, easeInCubic(invLerp(0.55, 1.0, u)));
                const mOp = (1 - easeInQuad(invLerp(0.72, 1.0, u))) * c.opacity;
                const cutU = invLerp(0.05, 0.42, u);
                const cutLine = cutU > 0 && cutU < 1 ? `<line x1="${seamX}" y1="${fmt(lerp(y - 4, y + h, easeInCubic(cutU)))}" x2="${seamX}" y2="${fmt(lerp(y - 4, y + h + 4, easeOutCubic(cutU)))}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity="${fmt(bell(cutU))}" />` : '';
                return `<g>
                    ${cutLine}
                    <rect x="${fmt(x + mainDx)}" y="${fmt(y + h * (1 - mainSy))}" width="${seamX - x}" height="${fmt(h * mainSy)}" rx="9" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" opacity="${fmt(mOp)}" />
                    <rect x="${fmt(seamX + stubDx)}" y="${fmt(y)}" width="${x + w - seamX}" height="${h}" rx="9" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" opacity="${fmt(stubOp)}" />
                </g>`;
            }
            if (c.variantId === 'meteor-boop') {
                const exU = easeInCubic(invLerp(0.08, 0.85, u));
                const ew = lerp(w, 16, exU);
                const eh = lerp(h, 2.2, exU);
                const eOp = (1 - easeInQuad(invLerp(0.55, 1.0, u))) * c.opacity;
                const ringR = lerp(6, 28, easeOutCubic(invLerp(0.45, 1.0, u)));
                const ringOp = (1 - easeOutQuad(invLerp(0.45, 1.0, u))) * 0.7 * c.opacity;
                return `<g>
                    <rect x="${fmt(cx - ew / 2)}" y="${fmt(cy - eh / 2)}" width="${fmt(ew)}" height="${fmt(eh)}" rx="${fmt(lerp(13, 1, exU))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" opacity="${fmt(eOp)}" />
                    ${u > 0.45 ? `<circle cx="${cx}" cy="${fmt(cy)}" r="${fmt(ringR)}" fill="none" stroke="${ink}" stroke-width="1.15" opacity="${fmt(ringOp)}" />` : ''}
                </g>`;
            }
            if (c.variantId === 'pendulum-flick') {
                const rollU = easeInBack(invLerp(0.10, 0.96, u), 1.25);
                const py = lerp(y, 96 - h, rollU);
                const pOp = (1 - easeInQuad(invLerp(0.72, 1.0, u))) * c.opacity;
                const px = 128, pw = 228;
                return `<g clip-path="url(#${idPrefix}-below-header)" opacity="${fmt(pOp)}">
                    <line x1="${px + 38}" y1="96" x2="${px + 38}" y2="${fmt(py + 7)}" stroke="${ink}" stroke-width="1.1" opacity="0.55" />
                    <line x1="${px + pw - 38}" y1="96" x2="${px + pw - 38}" y2="${fmt(py + 7)}" stroke="${ink}" stroke-width="1.1" opacity="0.55" />
                    <rect x="${px}" y="${fmt(py)}" width="${pw}" height="${h}" rx="10" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                </g>`;
            }
            if (c.variantId === 'rolling-pebble') {
                const exU = easeInOutCubic(invLerp(0.08, 0.65, u));
                const rollOut = easeInQuad(invLerp(0.58, 1.0, u));
                const ew = lerp(w, 22, exU);
                const eh = lerp(h, 22, exU);
                const exX = lerp(x + w - ew / 2, 396, rollOut);
                const exY = cy - Math.sin(Math.PI * clamp01(rollOut * 1.15)) * 20;
                const eOp = (1 - easeInQuad(invLerp(0.70, 1.0, u))) * c.opacity;
                return `<g transform="translate(${fmt(exX)}, ${fmt(exY)}) rotate(${fmt(rollOut * 240)})" opacity="${fmt(eOp)}">
                    <rect x="${fmt(-ew / 2)}" y="${fmt(-eh / 2)}" width="${fmt(ew)}" height="${fmt(eh)}" rx="${fmt(eh / 2)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.4" />
                </g>`;
            }
            const exU = easeInCubic(invLerp(0.10, 1.0, u));
            const ew = lerp(w, 34, exU);
            const eh = lerp(h, 2, exU);
            const exX = c.variantId === 'buy-order' ? lerp(x, x + w - 34, exU) : cx - ew / 2;
            const exY = c.variantId === 'buy-order' ? lerp(y, y - 10, exU) : cy - eh / 2;
            const eOp = (1 - easeInQuad(invLerp(0.60, 1.0, u))) * c.opacity;
            return `<rect x="${fmt(exX)}" y="${fmt(exY)}" width="${fmt(ew)}" height="${fmt(eh)}" rx="${fmt(lerp(12, 1, exU))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" opacity="${fmt(eOp)}" />`;
        }

        const isPendulum = c.variantId === 'pendulum-flick';
        const isDewdrop = c.variantId === 'dewdrop-pounce';
        const isMeteor = c.variantId === 'meteor-boop';
        const isPill = c.variantId === 'rolling-pebble';
        const cardX = isPendulum ? 128 : x;
        const cardW = isPendulum ? 228 : w;
        const cardCx = cardX + cardW / 2;
        const rx = isPill ? h / 2 : (isDewdrop ? 6 : (c.variantId === 'sell-order' ? 10 : 13));
        const comboPill = c.comboCount > 1
            ? `<g>
                <rect x="${fmt(cardX + (isPendulum ? 154 : 178))}" y="${fmt(cy - 17)}" width="28" height="16" rx="5" fill="${ink}" opacity="0.92" />
                <text x="${fmt(cardX + (isPendulum ? 168 : 192))}" y="${fmt(cy - 5.5)}" fill="${cardBg}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="700" text-anchor="middle">×${c.comboCount}</text>
              </g>`
            : '';
        const progW = (cardW - 32) * holdRemain;
        const progY = (c.variantId === 'cloud-pull' || c.variantId === 'folded-note') ? y + 0.5 : y + h - 0.5;

        let shapeSVG = '';
        if (c.variantId === 'sell-order') {
            const seamX = 276, r = 10, nr = 4.5, bY = y + h;
            const leftP = `M ${x + r} ${fmt(y)} L ${seamX - nr} ${fmt(y)} A ${nr} ${nr} 0 0 0 ${seamX} ${fmt(y + nr)} L ${seamX} ${fmt(bY - nr)} A ${nr} ${nr} 0 0 0 ${seamX - nr} ${fmt(bY)} L ${x + r} ${fmt(bY)} A ${r} ${r} 0 0 1 ${x} ${fmt(bY - r)} L ${x} ${fmt(y + r)} A ${r} ${r} 0 0 1 ${x + r} ${fmt(y)} Z`;
            const rightP = `M ${seamX} ${fmt(y + nr)} A ${nr} ${nr} 0 0 0 ${seamX + nr} ${fmt(y)} L ${x + w - r} ${fmt(y)} A ${r} ${r} 0 0 1 ${x + w} ${fmt(y + r)} L ${x + w} ${fmt(bY - r)} A ${r} ${r} 0 0 1 ${x + w - r} ${fmt(bY)} L ${seamX + nr} ${fmt(bY)} A ${nr} ${nr} 0 0 0 ${seamX} ${fmt(bY - nr)} Z`;
            const sealR = 10.5, sealC = 2 * Math.PI * sealR;
            shapeSVG = `
                <path d="${leftP}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" stroke-linejoin="round" />
                <path d="${rightP}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" stroke-linejoin="round" />
                <line x1="${seamX}" y1="${fmt(y + 6)}" x2="${seamX}" y2="${fmt(bY - 6)}" stroke="${cardBg}" stroke-width="2" />
                <line x1="${seamX}" y1="${fmt(y + 6)}" x2="${seamX}" y2="${fmt(bY - 6)}" stroke="${ink}" stroke-width="1.05" stroke-dasharray="2.5 3.5" opacity="0.55" />
                <g transform="translate(316, ${fmt(cy - 7)}) rotate(-90)">
                    <circle r="${sealR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.2" />
                    <circle r="${sealR}" fill="none" stroke="${ink}" stroke-width="1.55" stroke-linecap="round" stroke-dasharray="${fmt(sealC)}" stroke-dashoffset="${fmt(sealC * (1 - holdRemain))}" />
                </g>
                <path d="M 312.5 ${fmt(cy - 10.5)} L 319.5 ${fmt(cy - 3.5)} M 315.5 ${fmt(cy - 3.5)} L 319.5 ${fmt(cy - 3.5)} L 319.5 ${fmt(cy - 7.5)}" fill="none" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                <text x="316" y="${fmt(cy + 18)}" fill="${ink}" font-size="9.5" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" letter-spacing="0.8">SELL</text>
            `;
        } else if (isDewdrop) {
            const ringR = 10, ringC = 2 * Math.PI * ringR;
            shapeSVG = `
                <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="6" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                <line x1="${fmt(x + 15)}" y1="${fmt(y + 18)}" x2="${fmt(x + 15)}" y2="${fmt(y + h - 18)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" />
                <line x1="${fmt(x + 20)}" y1="${fmt(y + 24)}" x2="${fmt(x + 20)}" y2="${fmt(y + h - 24)}" stroke="${ink}" stroke-width="1" stroke-linecap="round" opacity="0.38" />
                <g transform="translate(${fmt(x + w - 26)}, ${fmt(cy)}) rotate(-90)">
                    <circle r="${ringR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.18" />
                    <circle r="${ringR}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="${fmt(ringC)}" stroke-dashoffset="${fmt(ringC * (1 - holdRemain))}" />
                </g>
            `;
        } else if (isPendulum) {
            const wireTop = c.slot === 0 ? 96 : y - 10;
            const vBarH = (h - 24) * holdRemain;
            shapeSVG = `
                <line x1="${cardX + 36}" y1="${fmt(wireTop)}" x2="${cardX + 36}" y2="${fmt(y + 7)}" stroke="${ink}" stroke-width="1.1" opacity="0.52" />
                <line x1="${cardX + cardW - 36}" y1="${fmt(wireTop)}" x2="${cardX + cardW - 36}" y2="${fmt(y + 7)}" stroke="${ink}" stroke-width="1.1" opacity="0.52" />
                <rect x="${cardX}" y="${fmt(y)}" width="${cardW}" height="${h}" rx="10" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                <circle cx="${cardX + 36}" cy="${fmt(y + 8)}" r="2" fill="${cardBg}" stroke="${ink}" stroke-width="1.1" />
                <circle cx="${cardX + cardW - 36}" cy="${fmt(y + 8)}" r="2" fill="${cardBg}" stroke="${ink}" stroke-width="1.1" />
                <line x1="${cardX + 14}" y1="${fmt(y + 17)}" x2="${cardX + cardW - 14}" y2="${fmt(y + 17)}" stroke="${ink}" stroke-width="0.85" stroke-dasharray="2.5 3.5" opacity="0.28" />
                ${holdRemain > 0 ? `<line x1="${cardX + cardW - 10}" y1="${fmt(y + 22 + (h - 32 - vBarH))}" x2="${cardX + cardW - 10}" y2="${fmt(y + h - 10)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity="0.88" />` : ''}
            `;
        } else if (isPill) {
            const bR = 14.5, bC = 2 * Math.PI * bR;
            shapeSVG = `
                <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                <g transform="translate(${fmt(x + h / 2)}, ${fmt(cy)})">
                    <circle r="${bR}" fill="none" stroke="${ink}" stroke-width="1" opacity="0.2" />
                    <circle r="${bR}" fill="none" stroke="${ink}" stroke-width="1.65" stroke-linecap="round" transform="rotate(-90)" stroke-dasharray="${fmt(bC)}" stroke-dashoffset="${fmt(bC * (1 - holdRemain))}" />
                    ${notifIconSVG('check', 0, 0, ink, 0.96, 0.92)}
                </g>
                <path d="M ${fmt(x + w - 22)} ${fmt(cy - 4)} L ${fmt(x + w - 17.5)} ${fmt(cy)} L ${fmt(x + w - 22)} ${fmt(cy + 4)}" fill="none" stroke="${inkSub}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            `;
        } else if (isMeteor) {
            const halfProg = ((w - 40) * holdRemain) * 0.5;
            shapeSVG = `
                <g fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" opacity="0.72">
                    <path d="M ${fmt(x - 4)} ${fmt(y + 6)} L ${fmt(x - 4)} ${fmt(y - 4)} L ${fmt(x + 6)} ${fmt(y - 4)}" />
                    <path d="M ${fmt(x + w - 6)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y + 6)}" />
                    <path d="M ${fmt(x - 4)} ${fmt(y + h - 6)} L ${fmt(x - 4)} ${fmt(y + h + 4)} L ${fmt(x + 6)} ${fmt(y + h + 4)}" />
                    <path d="M ${fmt(x + w - 6)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h - 6)}" />
                </g>
                <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="14" fill="${cardBg}" stroke="${ink}" stroke-width="1.3" />
                ${holdRemain > 0 ? `<line x1="${fmt(cx - halfProg)}" y1="${fmt(y + h - 0.5)}" x2="${fmt(cx + halfProg)}" y2="${fmt(y + h - 0.5)}" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" />` : ''}
                <rect x="${fmt(x + w - 64)}" y="${fmt(cy - 10.5)}" width="50" height="21" rx="5" fill="none" stroke="${ink}" stroke-width="1" opacity="0.45" />
                <text x="${fmt(x + w - 39)}" y="${fmt(cy + 3.5)}" fill="${ink}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" opacity="0.92">${escapeXml(c.badge)}</text>
            `;
        } else {
            const extraDeco = c.variantId === 'buy-order'
                ? `<path d="M ${fmt(x + 214)} ${fmt(y + 54)} L ${fmt(x + 238)} ${fmt(y + 42)} L ${fmt(x + 254)} ${fmt(y + 48)} L ${fmt(x + 284)} ${fmt(y + 24)} L ${fmt(x + 314)} ${fmt(y + 12)}" fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" opacity="0.2" />`
                : (c.variantId === 'hold-to-cloud'
                    ? `<g fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.45">
                        <path d="M ${fmt(x - 4)} ${fmt(y + 5)} L ${fmt(x - 4)} ${fmt(y - 4)} L ${fmt(x + 5)} ${fmt(y - 4)}" />
                        <path d="M ${fmt(x + w - 5)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y + 5)}" />
                        <path d="M ${fmt(x - 4)} ${fmt(y + h - 5)} L ${fmt(x - 4)} ${fmt(y + h + 4)} L ${fmt(x + 5)} ${fmt(y + h + 4)}" />
                        <path d="M ${fmt(x + w - 5)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h - 5)}" />
                      </g>` : '');
            shapeSVG = `
                ${extraDeco}
                <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="${rx}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                ${holdRemain > 0 ? `<line x1="${fmt(x + 16)}" y1="${fmt(progY)}" x2="${fmt(x + 16 + progW)}" y2="${fmt(progY)}" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" />` : ''}
                <rect x="${fmt(x + w - 66)}" y="${fmt(cy - 11)}" width="52" height="22" rx="6" fill="none" stroke="${ink}" stroke-width="1" opacity="0.4" />
                <text x="${fmt(x + w - 40)}" y="${fmt(cy + 3.5)}" fill="${ink}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600" text-anchor="middle" opacity="0.9">${escapeXml(c.badge)}</text>
            `;
        }

        const slotConnector = c.slot === 1
            ? `<line x1="${cardCx}" y1="${fmt(y - 10)}" x2="${cardCx}" y2="${fmt(y - 2)}" stroke="${ink}" stroke-width="1.1" stroke-dasharray="2 2.5" opacity="${fmt(c.opacity * 0.75)}" />`
            : '';

        const scTotal = c.scale * pulseS * lerp(0.90, 1.0, enterU);
        const dyEnter = c.phase === 'enter' ? lerp(-14, 0, easeOutCubic(c.enterAge / c.enterDur)) : 0;
        const dragDy = c.dragDy || 0;
        const dragPull = clamp01(-dragDy / 36);
        const dragRot = dragDy < 0 ? -dragPull * 2.6 : 0;
        const dragSx = 1 - dragPull * 0.04;
        const dragSy = 1 + dragPull * 0.025;
        const launchCueOp = invLerp(12, 26, -dragDy) * 0.62 * c.opacity;
        const launchCueSVG = launchCueOp > 0.02
            ? `<g stroke="${ink}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="${fmt(launchCueOp)}">
                <path d="M ${fmt(cardCx - 7)} ${fmt(y + h + dragDy + 9)} L ${fmt(cardCx)} ${fmt(y + h + dragDy + 4)} L ${fmt(cardCx + 7)} ${fmt(y + h + dragDy + 9)}" />
                <line x1="${fmt(cardCx - 20)}" y1="${fmt(y + h + dragDy + 10)}" x2="${fmt(cardCx - 16)}" y2="${fmt(y + h + dragDy + 4)}" opacity="0.55" />
                <line x1="${fmt(cardCx + 20)}" y1="${fmt(y + h + dragDy + 10)}" x2="${fmt(cardCx + 16)}" y2="${fmt(y + h + dragDy + 4)}" opacity="0.55" />
              </g>`
            : '';

        if (isPill) {
            const pillTxt = escapeXml(truncateDisplayText(c.pill || `${c.title}${c.sub ? ' · ' + c.sub : ''}`, c.comboCount > 1 ? 24 : 30));
            return `${slotConnector}${launchCueSVG}
                <g transform="translate(${cardCx}, ${fmt(cy + dyEnter + dragDy)}) rotate(${fmt(dragRot)}) scale(${fmt(scTotal * dragSx)}, ${fmt(scTotal * dragSy)}) translate(${-cardCx}, ${fmt(-cy)})" opacity="${fmt(c.opacity * enterOp)}">
                    ${shapeSVG}
                    <g opacity="${fmt(textOp)}">
                        <text x="${fmt(x + 56)}" y="${fmt(cy + 4.5)}" fill="${ink}" font-size="12.8" font-weight="600" letter-spacing="0.15">${pillTxt}</text>
                        ${comboPill}
                    </g>
                </g>`;
        }

        const maxTitleW = c.comboCount > 1 ? 18.5 : (isPendulum ? 19.5 : (c.variantId === 'sell-order' ? 24 : 25));
        const maxSubW = isPendulum ? 24.5 : (c.variantId === 'sell-order' ? 28.5 : 29.5);
        const titleSafe = escapeXml(truncateDisplayText(c.title, maxTitleW));
        const subSafe = escapeXml(truncateDisplayText(c.sub, maxSubW));
        const textLeft = isDewdrop ? (x + 34) : (isPendulum ? (cardX + 42) : (cardX + 56));
        const iconMarkup = isDewdrop ? '' : notifIconSVG(c.icon, cardX + (isPendulum ? 24 : 30), cy + (isPendulum ? 5 : 0), ink, isPendulum ? 0.90 : 0.96, 0.94);

        return `${slotConnector}${launchCueSVG}
            <g transform="translate(${cardCx}, ${fmt(cy + dyEnter + dragDy)}) rotate(${fmt(dragRot)}) scale(${fmt(scTotal * dragSx)}, ${fmt(scTotal * dragSy)}) translate(${-cardCx}, ${fmt(-cy)})" opacity="${fmt(c.opacity * enterOp)}">
                ${shapeSVG}
                <g opacity="${fmt(textOp)}">
                    ${iconMarkup}
                    <text x="${fmt(textLeft)}" y="${fmt(cy - 5 + (isPendulum ? 6 : 0))}" fill="${ink}" font-size="${isPendulum ? '12.6' : '13.5'}" font-weight="600" letter-spacing="0.2">${titleSafe}</text>
                    ${comboPill}
                    <text x="${fmt(textLeft)}" y="${fmt(cy + 13 + (isPendulum ? 5 : 0))}" fill="${inkSub}" font-size="${isPendulum ? '10.8' : '11.4'}">${subSafe}</text>
                </g>
            </g>`;
    }

    // =========================================================================
    // 5.5 SWIPE-UP DISMISS: 包裹形變、牛頓拋物線、小山豬接手與頂端二爪夾取
    // =========================================================================
    const PARCEL_W = 18;
    const PARCEL_H = 12;
    const PARCEL_STACK_STEP = 11.2;
    const CATCH_BOAR_X = 334;
    const CATCH_CLAW_BOAR_X = 337;
    const CATCH_PARCEL_X = 312;
    const CATCH_PARCEL_BASE_Y = 79.2;

    function getSinglePlayCardRect(variantId) {
        switch (variantId) {
            case 'folded-note':    return { x: 111, y: 112, w: 248, h: 68, rx: 14 };
            case 'meteor-boop':    return { x: 16,  y: 112, w: 343, h: 66, rx: 15 };
            case 'dewdrop-pounce': return { x: 24,  y: 114, w: 327, h: 72, rx: 6 };
            case 'pendulum-flick': return { x: 128, y: 114, w: 228, h: 76, rx: 10 };
            case 'rolling-pebble': return { x: 28,  y: 113, w: 319, h: 54, rx: 27 };
            case 'cloud-pull':     return { x: 24,  y: 112, w: 327, h: 68, rx: 14 };
            case 'hold-to-cloud':  return { x: 24,  y: 114, w: 327, h: 68, rx: 12 };
            case 'buy-order':      return { x: 20,  y: 112, w: 335, h: 72, rx: 12 };
            case 'sell-order':     return { x: 20,  y: 112, w: 335, h: 72, rx: 10 };
            default:               return { x: 22,  y: 112, w: 331, h: 68, rx: 13 };
        }
    }

    function getBurstCardRect(c) {
        const isPendulum = c.variantId === 'pendulum-flick';
        const isPill = c.variantId === 'rolling-pebble';
        const h = isPill ? 54 : 68;
        const w = isPendulum ? 228 : 331;
        const x = isPendulum ? 128 : (187.5 - w / 2);
        const y = c.y + (c.dragDy || 0);
        const rx = isPill ? h / 2 : (c.variantId === 'dewdrop-pounce' ? 6 : (c.variantId === 'sell-order' ? 10 : 13));
        const sc = c.scale || 1;
        const cx = x + w / 2;
        const cy = y + h / 2;
        return {
            x: cx - (w * sc) / 2,
            y: cy - (h * sc) / 2,
            w: w * sc,
            h: h * sc,
            rx
        };
    }

    // 繪製極簡線條包裹（從卡片折疊收束而來：十字綁帶＋頂端小蝴蝶結＋連續堆疊計數角標）
    function drawWrappedParcelSVG(cx, cy, w, h, rx, rot, ribbonOp, bowScale, scaleX, scaleY, theme, bundleCount = 1, foldCreaseOp = 0) {
        const { ink, cardBg } = theme;
        const hw = w * 0.5;
        const hh = h * 0.5;
        const rOp = clamp01(ribbonOp);
        const bSc = Math.max(0, bowScale);
        const fOp = clamp01(foldCreaseOp);

        const foldCreases = fOp > 0.02
            ? `<g stroke="${ink}" stroke-width="0.95" stroke-linecap="round" opacity="${fmt(fOp * 0.52)}">
                <line x1="${fmt(-hw + 2)}" y1="${fmt(-hh + 2)}" x2="0" y2="0" />
                <line x1="${fmt(hw - 2)}" y1="${fmt(-hh + 2)}" x2="0" y2="0" />
                <line x1="${fmt(-hw + 2)}" y1="${fmt(hh - 2)}" x2="0" y2="0" />
                <line x1="${fmt(hw - 2)}" y1="${fmt(hh - 2)}" x2="0" y2="0" />
              </g>`
            : '';

        const ribbonSVG = rOp > 0.02
            ? `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" opacity="${fmt(rOp * 0.88)}">
                <line x1="0" y1="${fmt(-hh + 0.6)}" x2="0" y2="${fmt(hh - 0.6)}" />
                <line x1="${fmt(-hw + 0.6)}" y1="0" x2="${fmt(hw - 0.6)}" y2="0" />
              </g>`
            : '';

        const bowSVG = bSc > 0.03
            ? `<g transform="translate(0, ${fmt(-hh)}) scale(${fmt(bSc)})" fill="none" stroke="${ink}" stroke-width="1.18" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -0.4 0 C -3.8 -4.8, -7.2 -1.6, -0.8 0" />
                <path d="M 0.4 0 C 3.8 -4.8, 7.2 -1.6, 0.8 0" />
                <circle cx="0" cy="-0.2" r="1.15" fill="${ink}" stroke="none" />
              </g>`
            : '';

        const badgeSVG = bundleCount > 1
            ? `<g transform="translate(${fmt(hw + 2)}, ${fmt(-hh - 1)})">
                <rect x="-7" y="-5.5" width="14" height="10" rx="3.5" fill="${ink}" />
                <text x="0" y="2.2" fill="${cardBg}" font-size="7.5" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="700" text-anchor="middle">×${bundleCount}</text>
              </g>`
            : '';

        return `<g transform="translate(${fmt(cx)}, ${fmt(cy)}) rotate(${fmt(rot)}) scale(${fmt(scaleX)}, ${fmt(scaleY)})">
            <rect x="${fmt(-hw)}" y="${fmt(-hh)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${cardBg}" stroke="${ink}" stroke-width="1.38" stroke-linejoin="round" />
            ${foldCreases}
            ${ribbonSVG}
            ${bowSVG}
            ${badgeSVG}
        </g>`;
    }

    // 繪製自頁面頂端垂降的極簡機械二爪爪子（openAmt: 0=緊夾包裹兩側 ±9.1px, 1=張開預備夾取）
    function drawTwoProngClawSVG(cx, wristY, openAmt, jawExtraH, theme, op = 1, cableTopY = -80) {
        if (op <= 0.01) return '';
        const { ink, cardBg } = theme;
        const o = clamp01(openAmt);
        const extra = Math.max(0, jawExtraH || 0);
        const shoulderX = 2.6;
        const shoulderY = 0.8;
        const elbowX = lerp(12.4, 17.6, o);
        const elbowY = lerp(7.6, 5.4, o);
        const tipX = lerp(9.1, 15.4, o);
        const tipY = lerp(16.2 + extra, 13.8 + extra, o);
        const padDy = 2.4;
        const cTop = Math.min(cableTopY, wristY - 12);

        const buildProng = (side) => `
            <path d="M ${fmt(side * shoulderX)} ${fmt(shoulderY)} L ${fmt(side * elbowX)} ${fmt(elbowY)} Q ${fmt(side * (elbowX + 0.6))} ${fmt(elbowY + 5.2)}, ${fmt(side * tipX)} ${fmt(tipY)}" fill="none" stroke="${ink}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
            <line x1="${fmt(side * tipX)}" y1="${fmt(tipY - padDy * 0.45)}" x2="${fmt(side * tipX)}" y2="${fmt(tipY + padDy * 0.55)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" />
            <circle cx="${fmt(side * elbowX)}" cy="${fmt(elbowY)}" r="1.25" fill="${cardBg}" stroke="${ink}" stroke-width="1.1" />
        `;

        return `<g opacity="${fmt(op)}">
            <line x1="${fmt(cx)}" y1="${fmt(cTop)}" x2="${fmt(cx)}" y2="${fmt(wristY - 4.5)}" stroke="${ink}" stroke-width="1.35" stroke-linecap="round" />
            <g transform="translate(${fmt(cx)}, ${fmt(wristY)})">
                <rect x="-4.5" y="-5.2" width="9" height="3.8" rx="1.4" fill="${cardBg}" stroke="${ink}" stroke-width="1.25" />
                ${buildProng(-1)}
                ${buildProng(1)}
                <circle cx="0" cy="0" r="2.7" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                <circle cx="0" cy="0" r="0.85" fill="${ink}" />
            </g>
        </g>`;
    }

    function renderTossParcelSVG(p, theme) {
        const { ink, inkSub } = theme;
        const t = clamp(p.age, 0, p.dur);
        const u = clamp01(t / p.dur);

        // 真實等重力牛頓拋物線：x(t) = x0 + vx0*t, y(t) = y0 + vy0*t + 0.5*g*t^2
        const x = p.x0 + p.vx0 * t;
        const y = p.y0 + p.vy0 * t + 0.5 * p.g * t * t;
        const vy = p.vy0 + p.g * t;

        // 卡片向上拋起並折疊形變成極簡包裹
        const morphU = easeInOutCubic(invLerp(0.04, 0.46, u));
        const w = lerp(p.startW, PARCEL_W, morphU);
        const h = lerp(p.startH, PARCEL_H, morphU);
        const rx = lerp(p.startRx, 2.6, morphU);
        const foldCreaseOp = bell(invLerp(0.12, 0.44, u));
        const ribbonOp = easeOutCubic(invLerp(0.24, 0.52, u));
        const bowScale = easeOutBack(invLerp(0.36, 0.62, u), 1.65);

        // 旋轉：初期隨拋出方向微傾，折成包裹後流暢翻轉一圈並平穩對齊落至小山豬手上
        const spinU = easeInOutCubic(invLerp(0.14, 0.96, u));
        const velTilt = clamp((vy / 380) * 14, -16, 16) * (1 - invLerp(0.82, 1.0, u));
        const rot = spinU * 360 + velTilt * (1 - morphU * 0.5);

        // 細膩虛線拋物線尾跡（呈現流暢物理軌跡）
        let trailPts = '';
        const trailStart = Math.max(0, t - 0.22);
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
            const st = lerp(trailStart, t, i / steps);
            const tx = p.x0 + p.vx0 * st;
            const ty = p.y0 + p.vy0 * st + 0.5 * p.g * st * st;
            trailPts += `${i === 0 ? 'M' : ' L'} ${fmt(tx)} ${fmt(ty)}`;
        }
        const trailOp = bell(u) * 0.52;
        const trailSVG = trailOp > 0.02
            ? `<path d="${trailPts}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="2.8 4.2" stroke-linecap="round" opacity="${fmt(trailOp)}" />`
            : '';

        // 初始離手瞬間卡片殘影文字淡出
        const ghostOp = (1 - easeOutQuad(invLerp(0.0, 0.16, u))) * 0.85;
        const ghostTextSVG = ghostOp > 0.02
            ? `<g transform="translate(${fmt(x)}, ${fmt(y)}) rotate(${fmt(rot * 0.25)})" opacity="${fmt(ghostOp)}">
                <text x="${fmt(-w * 0.28)}" y="-3" fill="${ink}" font-size="11.5" font-weight="600">${escapeXml(truncateDisplayText(p.title || '', 18))}</text>
                <text x="${fmt(-w * 0.28)}" y="11" fill="${inkSub}" font-size="9.5">${escapeXml(truncateDisplayText(p.sub || '', 22))}</text>
              </g>`
            : '';

        // 微微的飛行速度擠壓伸縮
        const speedStretch = clamp(Math.abs(vy) / 520, 0, 0.12) * morphU;
        const sx = 1 - speedStretch * 0.55;
        const sy = 1 + speedStretch * 0.65;

        return `${trailSVG}${drawWrappedParcelSVG(x, y, w, h, rx, rot, ribbonOp, bowScale, sx, sy, theme, 1, foldCreaseOp)}${ghostTextSVG}`;
    }

    // =========================================================================
    // 6. HYBRID ENGINE: 單發完整演繹 9 款逐幀美術 ＋ 連發無縫零瞬移升階接力
    // =========================================================================
    function computeSinglePlayEvalState(sp) {
        const v = sp.variant;
        const hs = v.holdStart;
        const he = v.holdEnd;
        const holdSec = sp.holdSec;
        const t = sp.elapsed;
        if (t < hs) {
            return { evalT: t, holdRemain: 1 };
        }
        if (t <= hs + holdSec) {
            const holdElapsed = t - hs;
            const evalT = holdElapsed <= 2.95
                ? hs + holdElapsed
                : (hs + 1.05 + ((holdElapsed - 1.05) % 1.85));
            const holdRemain = clamp01(1 - holdElapsed / Math.max(0.1, holdSec));
            return { evalT, holdRemain };
        }
        const exitElapsed = t - (hs + holdSec);
        return { evalT: Math.min(v.duration, he + exitElapsed), holdRemain: 0 };
    }

    function createEngine(isLive) {
        const eng = {
            isLive: !!isLive,
            stageTopY: isLive ? 44 : 36,
            clock: 0,
            nextId: 1,
            comboStreak: 0,
            comboDecayTimer: 0,
            pendingSingle: null, // { variantId, title, sub, pill } 供跨區衝刺完畢後進入單發完整美術
            singlePlay: null,    // { id, variant, variantId, rawCopy, safeCopy, elapsed, holdSec, totalDur, dragDy, isDragging }
            queue: [],
            vfxList: [],
            flyers: [],
            cards: [],
            // 📦 提前上滑消除：拋物線飛行包裹、小山豬手上堆疊包裹、頂端二爪爪子與離場中的爪子群（支援連續快速滑走多則）
            stackGeneration: 0,
            tossParcels: [],
            caughtParcels: [],
            claw: {
                phase: 'idle', // 'idle' | 'waiting' | 'descend' | 'yield_up' | 'clamp'
                x: CATCH_PARCEL_X,
                wristY: 14,
                startY: 14,
                targetY: 14,
                openAmt: 0.25,
                jawExtraH: 0,
                timer: 0,
                dur: 0.24,
                waitTimer: 0,
                clampSparked: false,
                carried: []
            },
            departingClaws: [],
            relayState: isLive ? 'inactive' : 'header', // 'inactive' | 'waiting_scene_exit' | 'entering_header' | 'header' | 'exiting_header'
            relayTimer: 0,
            relayDur: 0.28,
            cameFromScene: false,
            idleReturnTimer: 0,
            boar: {
                mode: 'idle',
                x: HEADER_HOME_X,
                y: HEADER_BOAR_Y,
                flipX: 1,
                scaleX: 1,
                scaleY: 1,
                rot: 0,
                rig: createEmptyRig(),
                stateAge: 0,
                stateDur: 0.3,
                startX: HEADER_HOME_X,
                targetX: HEADER_HOME_X,
                activeJob: null,
                catchBounceAge: 1,
                catchMoveAge: 1,
                catchMoveDur: 0.18,
                catchStartX: HEADER_HOME_X,
                catchStartFlip: 1
            }
        };

        function setStageTopY(topSvgY) {
            if (isFinite(topSvgY)) {
                eng.stageTopY = clamp(topSvgY, -80, eng.isLive ? 44 : 36);
            }
        }

        function getClawHiddenY() {
            return eng.stageTopY - 22;
        }

        function addVfx(type, x, y, dur = 0.28, extra = {}) {
            eng.vfxList.push({ type, x, y, age: 0, dur, extra });
        }

        function hasSameGenInFlight() {
            return eng.tossParcels.some((p) => p.generation === eng.stackGeneration);
        }

        function hasAnyParcelOrClawActivity() {
            return eng.tossParcels.length > 0 ||
                eng.caughtParcels.length > 0 ||
                eng.claw.phase !== 'idle' ||
                eng.departingClaws.length > 0;
        }

        function enterBoarParcelCatchMode() {
            const b = eng.boar;
            if (b.activeJob && !b.activeJob.hit) {
                eng.queue.unshift(b.activeJob);
                b.activeJob = null;
            } else {
                b.activeJob = null;
            }
            if (b.mode !== 'parcel_catch') {
                b.catchStartX = b.x;
                b.catchStartFlip = b.flipX >= 0 ? 1 : -1;
                const dist = Math.abs(CATCH_BOAR_X - b.x);
                b.catchMoveDur = clamp(dist / 260, 0.12, 0.26);
                b.catchMoveAge = dist < 3 ? b.catchMoveDur : 0;
                b.mode = 'parcel_catch';
                b.stateAge = 0;
                addVfx('alert', b.x - 4, 62, 0.24, { count: 2 });
            }
        }

        function launchDismissParcel(startRect, meta, flickVelY) {
            const x0 = startRect.x + startRect.w * 0.5;
            const y0 = startRect.y + startRect.h * 0.5;
            const gen = eng.stackGeneration;
            const sameGenInFlight = eng.tossParcels.filter((p) => p.generation === gen).length;
            const rawSlot = eng.caughtParcels.length + sameGenInFlight;
            const visualSlot = Math.min(2, rawSlot);
            const tx = CATCH_PARCEL_X;
            const ty = CATCH_PARCEL_BASE_Y - visualSlot * PARCEL_STACK_STEP;

            // 依上滑甩動速度微調拋物線頂點高度與飛行時間（嚴格等重力牛頓拋物線，精準無折角落於小山豬手上）
            const speedUp = clamp(-(Number(flickVelY) || 0), 60, 680);
            const flickBoost = clamp01((speedUp - 120) / 460) * 7.5;
            const minClear = visualSlot >= 2 ? 8.5 : (visualSlot === 1 ? 10.5 : 12.5);
            const maxApex = Math.min(y0, ty) - minClear;
            const prefMinApex = visualSlot >= 2 ? 46.5 : (visualSlot === 1 ? 50.0 : 52.5);
            const safeMinApex = Math.min(prefMinApex, maxApex);
            const yApex = clamp(Math.min(y0, ty) - 18 - flickBoost, safeMinApex, maxApex);

            const h1 = Math.max(0.01, y0 - yApex);
            const h2 = Math.max(0.01, ty - yApex);
            const dur = clamp(0.49 + Math.sqrt(h1) * 0.011 - flickBoost * 0.004, 0.48, 0.64);
            const rootSum = Math.sqrt(h1) + Math.sqrt(h2);
            const g = (2 * rootSum * rootSum) / (dur * dur);
            const vy0 = -(2 * rootSum * Math.sqrt(h1)) / dur;
            const vx0 = (tx - x0) / dur;
            const apexT = (dur * Math.sqrt(h1)) / rootSum;

            eng.tossParcels.push({
                id: eng.nextId++,
                generation: gen,
                visualSlot,
                x0,
                y0,
                tx,
                ty,
                yApex,
                vx0,
                vy0,
                g,
                dur,
                apexT,
                age: 0,
                apexSparked: false,
                startW: startRect.w,
                startH: startRect.h,
                startRx: startRect.rx || 13,
                title: meta.title || '',
                sub: meta.sub || ''
            });

            addVfx('whoosh', x0, y0 + startRect.h * 0.25, 0.26, { w: Math.min(120, startRect.w * 0.42) });

            // 若爪子正在下降準備夾同一批堆疊且尚未夾緊，禮貌先微退回頂端，待新包裹落定後一次夾走！
            if (eng.claw.phase === 'descend') {
                eng.claw.startY = eng.claw.wristY;
                eng.claw.targetY = getClawHiddenY();
                eng.claw.timer = 0;
                eng.claw.dur = 0.16;
                eng.claw.phase = 'yield_up';
            } else if (eng.claw.phase === 'waiting') {
                eng.claw.waitTimer = 0;
            }

            eng.idleReturnTimer = 0;
            enterBoarParcelCatchMode();
        }

        function promoteRemainingBurstSlots() {
            const promotable = eng.cards
                .filter((c) => c.phase !== 'exit' || (c.slot === 1 && c.exitAge < c.exitDur * 0.45))
                .sort((a, b) => a.slot - b.slot);
            promotable.forEach((c, idx) => {
                const prevSlot = c.slot;
                c.slot = idx;
                if (c.phase === 'exit') {
                    c.phase = 'hold';
                    c.exitAge = 0;
                    c.holdElapsed = 0;
                    c.holdLimit = Math.max(2.2, cfg.holdSec * 0.78);
                } else if (idx === 0 && prevSlot > 0) {
                    // 次層補位成主卡時給予充足檢視與連續上滑時間
                    c.holdLimit = Math.max(c.holdLimit, c.holdElapsed + Math.max(2.2, cfg.holdSec * 0.78));
                }
            });
        }

        function getDismissibleCards() {
            const list = [];
            if (eng.relayState !== 'header') return list;

            if (eng.singlePlay) {
                const sp = eng.singlePlay;
                const { evalT } = computeSinglePlayEvalState(sp);
                const inExit = sp.elapsed > sp.variant.holdStart + sp.holdSec;
                const cardVisible = evalT >= sp.variant.holdStart - 0.55;
                if (cardVisible && !inExit) {
                    const base = getSinglePlayCardRect(sp.variantId);
                    const dy = sp.dragDy || 0;
                    list.push({
                        kind: 'single',
                        id: sp.id,
                        rect: { x: base.x, y: base.y + dy, w: base.w, h: base.h, rx: base.rx }
                    });
                }
                return list;
            }

            const activeCards = eng.cards
                .filter((c) => c.phase !== 'exit')
                .sort((a, b) => a.slot - b.slot);
            for (const c of activeCards) {
                list.push({
                    kind: 'burst',
                    id: c.id,
                    rect: getBurstCardRect(c)
                });
            }
            return list;
        }

        function setCardDragState(kind, id, dySvg, isDragging) {
            if (kind === 'single' && eng.singlePlay && eng.singlePlay.id === id) {
                eng.singlePlay.dragDy = dySvg;
                eng.singlePlay.isDragging = !!isDragging;
                return true;
            }
            // 若拖曳途中單發通知被升階為連發卡片，沿用同一 id 無縫接管拖曳狀態
            const card = eng.cards.find((c) => c.id === id && c.phase !== 'exit');
            if (card) {
                card.dragDy = dySvg;
                card.isDragging = !!isDragging;
                return true;
            }
            return false;
        }

        function dismissCardWithToss(kind, id, flickVelY = -260) {
            if (kind === 'single' && eng.singlePlay && eng.singlePlay.id === id) {
                const sp = eng.singlePlay;
                const { evalT, holdRemain } = computeSinglePlayEvalState(sp);
                const snap = sp.variant.evaluate(evalT, sp.safeCopy, getTheme(), 'toss', holdRemain);
                const b = eng.boar;
                b.x = clamp(snap.pose.x ?? HEADER_HOME_X, 180, HEADER_HOME_X);
                b.y = HEADER_BOAR_Y;
                b.flipX = (snap.pose.flipX ?? 1) >= 0 ? 1 : -1;
                b.scaleX = 1;
                b.scaleY = 1;
                b.rot = 0;
                b.mode = 'idle';
                const base = getSinglePlayCardRect(sp.variantId);
                const rect = { x: base.x, y: base.y + (sp.dragDy || 0), w: base.w, h: base.h, rx: base.rx };
                const meta = { title: sp.rawCopy.title, sub: sp.rawCopy.sub };
                eng.singlePlay = null;
                launchDismissParcel(rect, meta, flickVelY);
                return true;
            }
            const idx = eng.cards.findIndex((c) => c.id === id && c.phase !== 'exit');
            if (idx !== -1) {
                const card = eng.cards[idx];
                const rect = getBurstCardRect(card);
                const meta = { title: card.title, sub: card.sub };
                eng.cards.splice(idx, 1);
                promoteRemainingBurstSlots();
                launchDismissParcel(rect, meta, flickVelY);
                return true;
            }
            return false;
        }

        function releaseCardDrag(kind, id, dySvg, velYSvgPerSec) {
            const shouldDismiss = (dySvg <= -22) || (dySvg <= -10 && velYSvgPerSec < -110);
            if (shouldDismiss) {
                return dismissCardWithToss(kind, id, velYSvgPerSec);
            }
            setCardDragState(kind, id, dySvg, false);
            return false;
        }

        function startSinglePlay(payload) {
            const variant = STYLE_MAP[payload.variantId] || STYLE_MAP['folded-note'];
            const holdSec = cfg.holdSec;
            const exitDur = Math.max(0.6, variant.duration - variant.holdEnd);
            const rawCopy = {
                title: payload.title || variant.sampleTitle,
                sub: payload.sub || variant.sampleSub,
                pill: payload.pill || variant.samplePill || payload.title || variant.sampleTitle,
                time: '剛剛'
            };
            eng.singlePlay = {
                id: eng.nextId++,
                variant,
                variantId: variant.id,
                rawCopy,
                safeCopy: sanitizeCopyForVariant(variant.id, rawCopy),
                elapsed: 0,
                holdSec,
                totalDur: variant.holdStart + holdSec + exitDur,
                dragDy: 0,
                isDragging: false
            };
            eng.comboStreak = 1;
            eng.comboDecayTimer = 2.6;
            eng.idleReturnTimer = 0;
        }

        function buildJob(variantId, title, sub, pill) {
            const style = STYLE_MAP[variantId] || STYLE_MAP['folded-note'];
            const id = eng.nextId++;
            const waitingCount = eng.queue.length + (eng.boar.activeJob ? 1 : 0);
            const offsetX = -Math.min(waitingCount, 3) * 18;
            const objX = clamp(style.objX + offsetX, 176, 260);
            const targetX = variantId === 'hold-to-cloud' ? clamp(eng.boar.x, 264, HEADER_HOME_X) : clamp(objX + 26, 204, 294);
            return {
                id,
                variantId: style.id,
                style,
                title: title || style.sampleTitle,
                sub: sub || style.sampleSub,
                pill: pill || style.samplePill || title || style.sampleTitle,
                objX,
                objY: style.objY,
                targetX,
                dropAge: 0,
                dropDur: variantId === 'hold-to-cloud' ? 0.01 : 0.24,
                hit: false
            };
        }

        function promoteSinglePlayToBurst() {
            const sp = eng.singlePlay;
            if (!sp) return;
            const { evalT, holdRemain } = computeSinglePlayEvalState(sp);
            const snap = sp.variant.evaluate(evalT, sp.safeCopy, getTheme(), 'promo', holdRemain);
            const b = eng.boar;
            b.x = clamp(snap.pose.x ?? HEADER_HOME_X, 180, HEADER_HOME_X);
            b.y = HEADER_BOAR_Y;
            b.flipX = (snap.pose.flipX ?? 1) >= 0 ? 1 : -1;
            b.scaleX = 1;
            b.scaleY = 1;
            b.rot = 0;
            b.activeJob = null;

            const isReturning = evalT >= sp.variant.holdStart - 0.15 && Math.abs(b.x - HEADER_HOME_X) > 6 && b.flipX < 0;
            b.mode = isReturning ? 'return_home' : (Math.abs(b.x - HEADER_HOME_X) > 6 ? 'follow' : 'idle');
            b.stateAge = 0;
            b.stateDur = 0.20;
            b.startX = b.x;
            b.targetX = HEADER_HOME_X;

            const inExit = sp.elapsed > sp.variant.holdStart + sp.holdSec;
            const cardVisible = evalT >= sp.variant.holdStart - 0.45;
            const style = sp.variant;
            const baseCard = {
                id: sp.id,
                variantId: sp.variantId,
                icon: style.icon,
                badge: style.badge,
                title: sp.rawCopy.title,
                sub: sp.rawCopy.sub,
                pill: sp.rawCopy.pill,
                comboCount: 1,
                slot: 0,
                phase: inExit ? 'exit' : (cardVisible ? 'hold' : 'enter'),
                enterAge: cardVisible ? 0.42 : 0.06,
                enterDur: 0.42,
                holdElapsed: cardVisible ? Math.max(0, sp.elapsed - sp.variant.holdStart) : 0,
                holdLimit: sp.holdSec,
                exitAge: inExit ? Math.min(0.4, sp.elapsed - (sp.variant.holdStart + sp.holdSec)) : 0,
                exitDur: sp.variantId === 'cloud-pull' ? 0.88 : (sp.variantId === 'hold-to-cloud' ? 0.92 : 0.62),
                exitSpeed: inExit ? 1.85 : 1.0,
                y: 112,
                scale: 1.0,
                opacity: 1.0,
                pulseAge: 1.0,
                dragDy: sp.dragDy || 0,
                isDragging: !!sp.isDragging
            };
            eng.cards.push(baseCard);
            eng.singlePlay = null;
        }

        function startNextJob() {
            const b = eng.boar;
            if (eng.tossParcels.length > 0 || eng.caughtParcels.length > 0 || eng.claw.phase !== 'idle') {
                enterBoarParcelCatchMode();
                return;
            }
            if (eng.queue.length === 0) {
                b.activeJob = null;
                if (Math.abs(b.x - HEADER_HOME_X) > 4) {
                    b.mode = 'turn_home';
                    b.stateAge = 0;
                    b.stateDur = 0.14;
                } else {
                    b.mode = 'idle';
                    b.x = HEADER_HOME_X;
                    b.flipX = 1;
                    b.stateAge = 0;
                }
                return;
            }
            const job = eng.queue.shift();
            b.activeJob = job;
            if (job.variantId === 'hold-to-cloud') {
                b.mode = 'hold_charge';
                b.stateAge = 0;
                b.stateDur = 0.42;
                b.flipX = 1;
                return;
            }
            const dist = Math.abs(job.targetX - b.x);
            if (dist < 16) {
                b.mode = 'action';
                b.stateAge = 0;
                b.stateDur = 0.24;
                b.flipX = 1;
                b.startX = b.x;
                b.targetX = job.targetX;
            } else {
                b.mode = 'approach';
                b.stateAge = 0;
                const speedPx = eng.queue.length > 0 ? 310 : 220;
                b.stateDur = clamp(dist / speedPx, 0.14, 0.34);
                b.startX = b.x;
                b.targetX = job.targetX;
                b.flipX = job.targetX <= b.x ? 1 : -1;
            }
        }

        function spawnOrMergeCard(job) {
            const { variantId, style, title, sub, pill } = job;
            const policy = cfg.policy;

            if (policy === 'swap') {
                for (const c of eng.cards) {
                    if (c.phase !== 'exit') {
                        c.phase = 'exit';
                        c.exitAge = 0;
                        c.exitDur = 0.30;
                        c.exitSpeed = 1.65;
                    }
                }
            }

            if (policy === 'combo') {
                const match = eng.cards.find((c) => c.slot === 0 && c.phase !== 'exit' && c.variantId === variantId);
                if (match) {
                    match.comboCount++;
                    match.holdElapsed = 0;
                    match.holdLimit = cfg.holdSec;
                    match.pulseAge = 0;
                    match.title = title;
                    match.sub = sub || `已連續觸發 ${match.comboCount} 次`;
                    match.pill = pill || title;
                    addVfx('card_ripple', 187.5, match.y + 34, 0.38, {});
                    return;
                }
            }

            if (policy === 'cascade' || policy === 'combo') {
                const activeCards = eng.cards.filter((c) => c.phase !== 'exit');
                activeCards.sort((a, b) => a.slot - b.slot);
                for (const c of activeCards) {
                    c.slot += 1;
                    if (c.slot === 1) {
                        c.holdLimit = Math.min(c.holdLimit, c.holdElapsed + Math.max(2.4, cfg.holdSec * 0.82));
                    } else if (c.slot >= 2) {
                        c.phase = 'exit';
                        c.exitAge = 0;
                        c.exitDur = 0.42;
                        c.exitSpeed = 1.6;
                    }
                }
            }

            eng.cards.push({
                id: job.id,
                variantId,
                icon: style.icon,
                badge: style.badge,
                title,
                sub,
                pill,
                comboCount: 1,
                slot: 0,
                phase: 'enter',
                enterAge: 0,
                enterDur: 0.42,
                holdElapsed: 0,
                holdLimit: cfg.holdSec,
                exitAge: 0,
                exitDur: variantId === 'cloud-pull' ? 0.88 : (variantId === 'hold-to-cloud' ? 0.92 : 0.62),
                exitSpeed: 1.0,
                y: 112,
                scale: 1.0,
                opacity: 1.0,
                pulseAge: 1.0,
                dragDy: 0,
                isDragging: false
            });
        }

        function launchJobObject(job) {
            const b = eng.boar;
            if (cfg.policy === 'swap') {
                for (const c of eng.cards) {
                    if (c.phase !== 'exit') {
                        c.phase = 'exit';
                        c.exitAge = 0;
                        c.exitDur = 0.30;
                        c.exitSpeed = 1.65;
                    }
                }
            }
            if (job.variantId === 'sell-order') addVfx('shear', job.objX, job.objY, 0.28);
            addVfx('impact', job.objX, job.objY, 0.28, { rays: job.variantId === 'buy-order' ? 6 : 5 });
            addVfx('ledge', job.objX, HEADER_LEDGE_Y, 0.34);
            eng.flyers.push({
                job,
                age: 0,
                dur: 0.25,
                startX: job.variantId === 'hold-to-cloud' ? b.x - 10 : job.objX,
                startY: job.variantId === 'hold-to-cloud' ? 66 : job.objY,
                endX: job.variantId === 'buy-order' ? 54 : (job.variantId === 'cloud-pull' ? 252 : 187.5),
                endY: 136
            });
        }

        function hasAnyBurstActivity() {
            return eng.queue.length > 0 ||
                eng.flyers.length > 0 ||
                eng.cards.length > 0 ||
                eng.vfxList.length > 0 ||
                eng.boar.activeJob !== null ||
                hasAnyParcelOrClawActivity();
        }

        function trigger(variantId, title, sub, pill) {
            const style = STYLE_MAP[variantId] || STYLE_MAP['folded-note'];
            const payload = {
                variantId: style.id,
                title: title || style.sampleTitle,
                sub: sub || style.sampleSub,
                pill: pill || style.samplePill || title || style.sampleTitle
            };
            eng.idleReturnTimer = 0;

            if (eng.isLive) {
                if (eng.relayState === 'inactive') {
                    const dashEl = document.getElementById('view-dashboard');
                    const onDashWithScene = !!(dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene'));
                    const sceneActive = onDashWithScene && !!(window.BoarScene && typeof window.BoarScene.isInScene === 'function' && window.BoarScene.isInScene());
                    if (sceneActive && typeof window.BoarScene.dashOutForNotification === 'function') {
                        eng.cameFromScene = true;
                        eng.relayState = 'waiting_scene_exit';
                        eng.relayTimer = 0;
                        eng.pendingSingle = payload;
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(true);
                        }
                        window.BoarScene.dashOutForNotification(() => {
                            if (eng.relayState === 'waiting_scene_exit') {
                                eng.relayState = 'entering_header';
                                eng.relayTimer = 0;
                                eng.relayDur = 0.26;
                                eng.boar.x = 408;
                                eng.boar.flipX = 1;
                                eng.boar.mode = 'idle';
                            }
                        });
                        return;
                    } else {
                        // 小山豬已在頂端列待機（非主頁，或在主頁被召回於頂端列）：直接原地無縫接棒並播完整單發分鏡
                        eng.cameFromScene = false;
                        eng.relayState = 'header';
                        eng.boar.x = HEADER_HOME_X;
                        eng.boar.y = HEADER_BOAR_Y;
                        eng.boar.flipX = 1;
                        eng.boar.mode = 'idle';
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(true);
                        }
                        startSinglePlay(payload);
                        return;
                    }
                } else if (eng.relayState === 'exiting_header') {
                    // 返航途中收到新通知：急煞折返接力
                    eng.relayState = 'entering_header';
                    eng.relayTimer = 0;
                    eng.relayDur = 0.20;
                    eng.boar.flipX = 1;
                    if (!eng.pendingSingle && !hasAnyBurstActivity()) {
                        eng.pendingSingle = payload;
                    } else {
                        if (eng.pendingSingle) {
                            const ps = eng.pendingSingle;
                            eng.pendingSingle = null;
                            eng.queue.push(buildJob(ps.variantId, ps.title, ps.sub, ps.pill));
                        }
                        eng.queue.push(buildJob(payload.variantId, payload.title, payload.sub, payload.pill));
                    }
                    return;
                } else if (eng.relayState === 'waiting_scene_exit' || eng.relayState === 'entering_header') {
                    // 衝刺入列途中又有第 2 則以上通知：升階為連發佇列
                    if (eng.pendingSingle) {
                        const ps = eng.pendingSingle;
                        eng.pendingSingle = null;
                        eng.queue.push(buildJob(ps.variantId, ps.title, ps.sub, ps.pill));
                    }
                    eng.queue.push(buildJob(payload.variantId, payload.title, payload.sub, payload.pill));
                    eng.comboStreak++;
                    eng.comboDecayTimer = 2.6;
                    return;
                }
            }

            // 已在頂端舞台 ('header')：若目前完全空閒則走「完整 9 款原創單發分鏡」，若已有通知進行中則無縫零瞬移升階連發！
            if (!eng.singlePlay && !hasAnyBurstActivity() && eng.boar.mode === 'idle') {
                startSinglePlay(payload);
                return;
            }

            if (eng.singlePlay) {
                promoteSinglePlayToBurst();
            }

            const job = buildJob(payload.variantId, payload.title, payload.sub, payload.pill);
            eng.queue.push(job);
            eng.comboStreak++;
            eng.comboDecayTimer = 2.6;

            for (const c of eng.cards) {
                if (c.phase === 'exit') c.exitSpeed = Math.max(c.exitSpeed, 1.85);
            }

            const b = eng.boar;
            if (b.mode === 'idle' || b.mode === 'turn_idle') {
                startNextJob();
            } else if (b.mode === 'return_home' || b.mode === 'turn_home') {
                b.mode = 'brake_turn';
                b.stateAge = 0;
                b.stateDur = 0.14;
                b.startX = b.x;
                addVfx('dust', b.x - 10, 94, 0.24, { dir: -1 });
                addVfx('alert', b.x, 60, 0.26, { count: 2 });
            } else if (b.mode === 'follow') {
                startNextJob();
            } else {
                addVfx('alert', b.x, 58, 0.22, { count: 2 });
            }
        }

        function stepParcelsAndClaws(sDt) {
            const b = eng.boar;

            // 1. 拋物線飛行包裹推進與落地接手
            const remainToss = [];
            for (const p of eng.tossParcels) {
                p.age += sDt;
                if (!p.apexSparked && p.age >= p.apexT) {
                    p.apexSparked = true;
                    const ax = p.x0 + p.vx0 * p.apexT;
                    addVfx('sparkle', ax, p.yApex - 7, 0.34, { r: 4.8 });
                }
                if (p.age >= p.dur) {
                    // 落至小山豬手上：最多視覺疊 3 層，第 4 層起併入頂層計數 ×N 避免頂出視口
                    if (eng.caughtParcels.length >= 3) {
                        const top = eng.caughtParcels[eng.caughtParcels.length - 1];
                        top.bundleCount = (top.bundleCount || 1) + 1;
                        top.bounceAge = 0;
                        top.swayAmp = (eng.caughtParcels.length % 2 === 0 ? 1 : -1) * 5.2;
                        top.swayAge = 0;
                        addVfx('sparkle', CATCH_PARCEL_X, top.y - 8, 0.36, { r: 5.5 });
                    } else {
                        const stackIdx = eng.caughtParcels.length;
                        const py = CATCH_PARCEL_BASE_Y - stackIdx * PARCEL_STACK_STEP;
                        eng.caughtParcels.push({
                            id: p.id,
                            stackIdx,
                            y: py,
                            bounceAge: 0,
                            swayAmp: (stackIdx % 2 === 0 ? 1 : -1) * (2.6 + stackIdx * 1.4),
                            swayAge: 0,
                            bundleCount: 1
                        });
                        // 下層包裹也微幅連動彈一下，呈現堆疊真實彈性
                        for (let i = 0; i < eng.caughtParcels.length - 1; i++) {
                            eng.caughtParcels[i].bounceAge = Math.min(eng.caughtParcels[i].bounceAge, 0.35);
                            eng.caughtParcels[i].swayAge = 0;
                            eng.caughtParcels[i].swayAmp = (i % 2 === 0 ? -1 : 1) * 1.8;
                        }
                        addVfx('impact', CATCH_PARCEL_X, py + 4, 0.24, { rays: 4 });
                    }
                    b.catchBounceAge = 0;
                    addVfx('dust', CATCH_BOAR_X - 8, 94, 0.22, { dir: -1 });
                    if (eng.claw.phase === 'idle') {
                        eng.claw.phase = 'waiting';
                        eng.claw.waitTimer = 0;
                    } else if (eng.claw.phase === 'waiting') {
                        eng.claw.waitTimer = 0;
                    }
                } else {
                    remainToss.push(p);
                }
            }
            eng.tossParcels = remainToss;

            // 2. 小山豬手上包裹彈性與平衡微晃
            for (const cp of eng.caughtParcels) {
                cp.bounceAge = Math.min(1, cp.bounceAge + sDt / 0.26);
                cp.swayAge = Math.min(1, cp.swayAge + sDt / 0.55);
            }

            // 3. 頂端二爪爪子狀態機（idle -> waiting -> descend -> [yield_up] -> clamp -> departingClaws）
            const cl = eng.claw;
            if (cl.phase === 'idle') {
                if (eng.caughtParcels.length > 0 && !hasSameGenInFlight()) {
                    cl.phase = 'waiting';
                    cl.waitTimer = 0;
                }
            } else if (cl.phase === 'waiting') {
                if (eng.caughtParcels.length === 0) {
                    cl.phase = 'idle';
                } else if (hasSameGenInFlight()) {
                    // 還有同批次拋來的包裹在空中，先稍候全部落定再一次夾取
                    cl.waitTimer = 0;
                } else {
                    const anyCardDragging = eng.cards.some((c) => c.isDragging);
                    const hasMoreCards = eng.cards.some((c) => c.phase !== 'exit');
                    if (anyCardDragging) {
                        cl.waitTimer = Math.min(cl.waitTimer, 0.12);
                    } else {
                        cl.waitTimer += sDt;
                    }
                    const waitDur = eng.queue.length > 0 ? 0.06 : (hasMoreCards ? 0.45 : 0.16);
                    if (cl.waitTimer >= waitDur) {
                        const botY = eng.caughtParcels[0].y;
                        const topY = eng.caughtParcels[eng.caughtParcels.length - 1].y;
                        const gripCenterY = eng.caughtParcels.length === 1 ? botY : lerp(topY, botY, 0.44);
                        cl.jawExtraH = eng.caughtParcels.length >= 2 ? Math.min(7.5, (eng.caughtParcels.length - 1) * 3.8) : 0;
                        cl.x = CATCH_PARCEL_X;
                        cl.startY = getClawHiddenY();
                        cl.wristY = cl.startY;
                        cl.targetY = gripCenterY - (16.2 + cl.jawExtraH);
                        cl.openAmt = 0.25;
                        cl.timer = 0;
                        cl.dur = 0.25;
                        cl.clampSparked = false;
                        cl.phase = 'descend';
                    }
                }
            } else if (cl.phase === 'descend') {
                if (hasSameGenInFlight()) {
                    // 下降中途又有新通知被連續滑走：平滑退回頂端避讓，等新包裹疊好後整疊一次夾走
                    cl.startY = cl.wristY;
                    cl.targetY = getClawHiddenY();
                    cl.timer = 0;
                    cl.dur = 0.15;
                    cl.phase = 'yield_up';
                } else {
                    cl.timer += sDt;
                    const u = clamp01(cl.timer / cl.dur);
                    cl.wristY = lerp(cl.startY, cl.targetY, easeOutCubic(u));
                    cl.openAmt = lerp(0.25, 1.0, easeOutBack(clamp01(u * 1.15), 1.05));
                    if (u >= 1) {
                        eng.stackGeneration++;
                        cl.carried = eng.caughtParcels.map((cp) => ({
                            id: cp.id,
                            relY: cp.y - cl.wristY,
                            bundleCount: cp.bundleCount || 1
                        }));
                        eng.caughtParcels = [];
                        cl.timer = 0;
                        cl.dur = 0.15;
                        cl.clampSparked = false;
                        cl.phase = 'clamp';
                    }
                }
            } else if (cl.phase === 'yield_up') {
                cl.timer += sDt;
                const u = clamp01(cl.timer / cl.dur);
                cl.wristY = lerp(cl.startY, cl.targetY, easeInOutCubic(u));
                cl.openAmt = lerp(cl.openAmt, 0.28, clamp01(u * 1.4));
                if (u >= 1) {
                    cl.phase = eng.caughtParcels.length > 0 ? 'waiting' : 'idle';
                    cl.waitTimer = 0;
                }
            } else if (cl.phase === 'clamp') {
                cl.timer += sDt;
                const u = clamp01(cl.timer / cl.dur);
                cl.openAmt = lerp(1.0, 0.0, easeInOutCubic(u));
                if (!cl.clampSparked && u >= 0.72) {
                    cl.clampSparked = true;
                    const gripY = cl.wristY + 16.2 + cl.jawExtraH;
                    addVfx('sparkle', cl.x - 10.5, gripY, 0.26, { r: 3.6 });
                    addVfx('sparkle', cl.x + 10.5, gripY, 0.26, { r: 3.6 });
                }
                if (u >= 1) {
                    // 夾緊後獨立移交至 departingClaws 向上拉離頂端，讓後續連續滑走的包裹可立刻無縫接軌
                    eng.departingClaws.push({
                        x: cl.x,
                        startY: cl.wristY,
                        endY: Math.min(cl.wristY - 84, eng.stageTopY - 52),
                        wristY: cl.wristY,
                        jawExtraH: cl.jawExtraH,
                        carried: cl.carried,
                        timer: 0,
                        dur: 0.38
                    });
                    cl.carried = [];
                    cl.phase = 'idle';
                    cl.wristY = getClawHiddenY();
                    cl.openAmt = 0.25;
                    cl.timer = 0;
                    cl.waitTimer = 0;

                    if (eng.tossParcels.length === 0 && eng.caughtParcels.length === 0 && b.mode === 'parcel_catch') {
                        b.mode = 'parcel_relax';
                        b.stateAge = 0;
                        b.stateDur = eng.queue.length > 0 ? 0.14 : 0.26;
                        b.startX = b.x;
                        addVfx('sparkle', b.x - 8, 63, 0.32, { r: 4.2 });
                    }
                }
            }

            // 4. 正在向上拉離畫面頂端的二爪群
            const remainDeparting = [];
            for (const dc of eng.departingClaws) {
                dc.timer += sDt;
                const u = clamp01(dc.timer / dc.dur);
                if (u < 0.14) {
                    // 起吊瞬間微幅受重下沉的真實拉線預備感
                    const tugU = invLerp(0, 0.14, u);
                    dc.wristY = dc.startY + 2.2 * Math.sin(Math.PI * tugU);
                } else {
                    const liftU = invLerp(0.14, 1.0, u);
                    dc.wristY = lerp(dc.startY, dc.endY, easeInCubic(liftU));
                }
                if (dc.timer < dc.dur) remainDeparting.push(dc);
            }
            eng.departingClaws = remainDeparting;
        }

        function step(dtRaw) {
            const sDt = dtRaw * cfg.speed;
            eng.clock += sDt;

            const b = eng.boar;
            b.rig = createEmptyRig();

            if (eng.relayState === 'waiting_scene_exit') {
                eng.relayTimer += dtRaw;
                const stillExiting = !!(window.BoarScene && typeof window.BoarScene.isExiting === 'function' && window.BoarScene.isExiting());
                const stillVisibleInScene = !!(window.BoarScene && typeof window.BoarScene.isInScene === 'function' && window.BoarScene.isInScene());
                if ((!stillExiting && !stillVisibleInScene) || eng.relayTimer > 2.4) {
                    eng.relayState = 'entering_header';
                    eng.relayTimer = 0;
                    eng.relayDur = 0.24;
                    b.x = 408;
                    b.flipX = 1;
                    b.mode = 'idle';
                }
                return;
            }

            if (eng.relayState === 'entering_header') {
                eng.relayTimer += sDt;
                const u = clamp01(eng.relayTimer / eng.relayDur);
                b.x = lerp(408, HEADER_HOME_X, easeOutCubic(u));
                b.flipX = 1;
                const tr = computeTrot(u, 2.2, 8.2, 9.6);
                b.y = HEADER_BOAR_Y + tr.hopY;
                b.rot = tr.rot;
                b.scaleX = 1;
                b.scaleY = 1;
                b.rig.frontLegX = tr.frontLegX;
                b.rig.frontLegY = tr.frontLegY;
                b.rig.backLegX = tr.backLegX;
                b.rig.backLegY = tr.backLegY;
                if (u >= 1) {
                    b.x = HEADER_HOME_X;
                    b.y = HEADER_BOAR_Y;
                    b.rot = 0;
                    eng.relayState = 'header';
                    if (eng.pendingSingle && eng.queue.length === 0) {
                        const ps = eng.pendingSingle;
                        eng.pendingSingle = null;
                        startSinglePlay(ps);
                    } else {
                        if (eng.pendingSingle) {
                            const ps = eng.pendingSingle;
                            eng.pendingSingle = null;
                            eng.queue.unshift(buildJob(ps.variantId, ps.title, ps.sub, ps.pill));
                        }
                        startNextJob();
                    }
                }
                return;
            }

            if (eng.relayState === 'exiting_header') {
                eng.relayTimer += sDt;
                const u = clamp01(eng.relayTimer / eng.relayDur);
                b.x = lerp(HEADER_HOME_X, 415, easeInCubic(u));
                b.flipX = -1;
                const tr = computeTrot(u, 2.2, 8.2, 9.6);
                b.y = HEADER_BOAR_Y + tr.hopY;
                b.rot = -tr.rot;
                b.scaleX = 1;
                b.scaleY = 1;
                b.rig.frontLegX = tr.frontLegX;
                b.rig.frontLegY = tr.frontLegY;
                b.rig.backLegX = tr.backLegX;
                b.rig.backLegY = tr.backLegY;
                if (u >= 1) {
                    const shouldReturnToScene = eng.cameFromScene;
                    eng.relayState = 'inactive';
                    eng.cameFromScene = false;
                    const dashEl = document.getElementById('view-dashboard');
                    const onDash = !!(dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene'));
                    if (shouldReturnToScene && onDash) {
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.hideOffscreen === 'function') {
                            window.MobileHeaderBoar.hideOffscreen();
                        }
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(false);
                        }
                        if (window.BoarScene && typeof window.BoarScene.returnFromNotification === 'function') {
                            window.BoarScene.returnFromNotification();
                        }
                    } else {
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(false);
                        }
                    }
                }
                return;
            }

            if (eng.relayState !== 'header') return;

            // --- A. 單發完整 9 款原創逐幀演繹 ---
            if (eng.singlePlay) {
                const sp = eng.singlePlay;
                if (!sp.isDragging) {
                    if (Math.abs(sp.dragDy || 0) > 0.15) {
                        sp.dragDy = lerp(sp.dragDy, 0, 1 - Math.exp(-18 * dtRaw));
                    } else {
                        sp.dragDy = 0;
                    }
                    sp.elapsed += sDt;
                }
                if (sp.elapsed >= sp.totalDur) {
                    eng.singlePlay = null;
                    b.mode = 'idle';
                    b.x = HEADER_HOME_X;
                    b.y = HEADER_BOAR_Y;
                    b.flipX = 1;
                    b.rot = 0;
                    eng.idleReturnTimer = 0;
                    if (eng.isLive && !hasAnyBurstActivity()) {
                        const dashEl = document.getElementById('view-dashboard');
                        const onDashWithScene = !!(dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene'));
                        if (!(eng.cameFromScene && onDashWithScene && cfg.autoReturnToScene)) {
                            if (eng.cameFromScene && onDashWithScene && !cfg.autoReturnToScene) {
                                if (window.BoarScene && typeof window.BoarScene.setAwayInHeader === 'function') {
                                    window.BoarScene.setAwayInHeader();
                                }
                                if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.showPerchedIdle === 'function') {
                                    window.MobileHeaderBoar.showPerchedIdle();
                                }
                            }
                            eng.relayState = 'inactive';
                            eng.cameFromScene = false;
                            if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                                window.MobileHeaderBoar.setNotifTakingOver(false);
                            }
                        }
                    }
                }
                return;
            }

            // --- B. 快速連發＋包裹接手＋二爪夾取狀態機 ---
            if (eng.comboDecayTimer > 0) {
                eng.comboDecayTimer -= sDt;
                if (eng.comboDecayTimer <= 0) eng.comboStreak = 0;
            }

            for (const q of eng.queue) q.dropAge = Math.min(q.dropDur, q.dropAge + sDt);
            if (b.activeJob && !b.activeJob.hit) {
                b.activeJob.dropAge = Math.min(b.activeJob.dropDur, b.activeJob.dropAge + sDt);
            }

            for (const fx of eng.vfxList) fx.age += sDt;
            eng.vfxList = eng.vfxList.filter((fx) => fx.age < fx.dur);

            const remainFlyers = [];
            for (const fl of eng.flyers) {
                fl.age += sDt;
                if (fl.age >= fl.dur) spawnOrMergeCard(fl.job);
                else remainFlyers.push(fl);
            }
            eng.flyers = remainFlyers;

            const anyCardDragging = eng.cards.some((card) => card.isDragging);
            const remainCards = [];
            for (const c of eng.cards) {
                const targetY = c.slot === 0 ? 112 : 196;
                const targetScale = c.slot === 0 ? 1.0 : 0.94;
                const targetOp = c.slot === 0 ? 1.0 : 0.50;
                const k = 1 - Math.exp((c.slot === 0 && c.y > targetY + 1 ? -16 : -13) * sDt);
                c.y = lerp(c.y, targetY, k);
                c.scale = lerp(c.scale, targetScale, k);
                c.opacity = lerp(c.opacity, targetOp, k);
                if (!c.isDragging) {
                    if (Math.abs(c.dragDy || 0) > 0.15) {
                        c.dragDy = lerp(c.dragDy, 0, 1 - Math.exp(-18 * dtRaw));
                    } else {
                        c.dragDy = 0;
                    }
                }
                if (c.pulseAge < 1) c.pulseAge = Math.min(1, c.pulseAge + sDt / 0.34);

                if (c.phase === 'enter') {
                    c.enterAge += sDt;
                    if (c.enterAge >= c.enterDur) c.phase = 'hold';
                    remainCards.push(c);
                } else if (c.phase === 'hold') {
                    if (!anyCardDragging) c.holdElapsed += sDt;
                    if (c.holdElapsed >= c.holdLimit) {
                        c.phase = 'exit';
                        c.exitAge = 0;
                    }
                    remainCards.push(c);
                } else {
                    c.exitAge += sDt * c.exitSpeed;
                    if (c.exitAge < c.exitDur) remainCards.push(c);
                }
            }
            eng.cards = remainCards;

            // 更新飛行中包裹、接住堆疊包裹與二爪爪子
            stepParcelsAndClaws(sDt);

            b.stateAge += sDt;
            b.y = HEADER_BOAR_Y;
            b.scaleX = 1;
            b.scaleY = 1;
            b.rot = 0;

            if (b.mode === 'parcel_catch') {
                b.catchBounceAge = Math.min(1, b.catchBounceAge + sDt / 0.28);
                b.catchMoveAge = Math.min(b.catchMoveDur, b.catchMoveAge + sDt);
                const moveU = clamp01(b.catchMoveAge / Math.max(0.01, b.catchMoveDur));

                const clawNear = eng.claw.phase === 'descend' || eng.claw.phase === 'clamp';
                const desiredX = clawNear ? CATCH_CLAW_BOAR_X : CATCH_BOAR_X;
                if (moveU < 1) {
                    b.x = lerp(b.catchStartX, desiredX, easeOutCubic(moveU));
                    b.flipX = (desiredX - b.catchStartX > 14 && moveU < 0.72) ? -1 : 1;
                    const tr = computeTrot(moveU, 1.5, 6.2, 7.6);
                    b.y = HEADER_BOAR_Y + tr.hopY;
                    b.rot = b.flipX >= 0 ? tr.rot : -tr.rot;
                    b.rig.frontLegX = tr.frontLegX;
                    b.rig.frontLegY = tr.frontLegY;
                    b.rig.backLegX = tr.backLegX;
                    b.rig.backLegY = tr.backLegY;
                } else {
                    b.x = lerp(b.x, desiredX, 1 - Math.exp(-14 * sDt));
                    b.flipX = 1;
                    const bounce = b.catchBounceAge < 1 ? bell(b.catchBounceAge) * Math.exp(-2.2 * b.catchBounceAge) : 0;
                    const holdEase = easeOutCubic(clamp01(b.stateAge / 0.16));
                    const clawLean = clawNear ? 1 : 0;
                    const breath = Math.sin(eng.clock * 4.2) * 0.55;

                    b.y = HEADER_BOAR_Y - 1.8 * holdEase + bounce * 2.2;
                    b.rot = lerp(10.5, 5.5, clawLean) * holdEase - bounce * 4.2;
                    b.scaleX = 1 + bounce * 0.085;
                    b.scaleY = 1 - bounce * 0.105;
                    b.rig.frontLegX = lerp(-22, -16, clawLean) * holdEase;
                    b.rig.frontLegY = (-17.5 + bounce * 4.5 + breath) * holdEase;
                    b.rig.headPitch = lerp(17, 13, clawLean) * holdEase - bounce * 4;
                    b.rig.backArch = 1.4 * holdEase + bounce * 2.0;

                    if (eng.tossParcels.length > 0) {
                        const lead = eng.tossParcels[0];
                        const lx = lead.x0 + lead.vx0 * lead.age;
                        const ly = lead.y0 + lead.vy0 * lead.age + 0.5 * lead.g * lead.age * lead.age;
                        b.rig.eyeLookX = clamp((lx - b.x) / 48, -3.4, 0.8);
                        b.rig.eyeLookY = clamp((ly - 78) / 28, -3.2, 1.5);
                        b.rig.eyeMode = 'normal';
                    } else if (clawNear) {
                        b.rig.eyeLookX = -2.2;
                        b.rig.eyeLookY = -2.8;
                        b.rig.eyeMode = eng.claw.phase === 'clamp' ? 'happy' : 'normal';
                    } else {
                        b.rig.eyeMode = 'happy';
                    }
                }

                // 若手上與空中都沒有包裹且爪子已空閒，自動進入放鬆收手
                if (eng.tossParcels.length === 0 && eng.caughtParcels.length === 0 && eng.claw.phase === 'idle') {
                    b.mode = 'parcel_relax';
                    b.stateAge = 0;
                    b.stateDur = eng.queue.length > 0 ? 0.14 : 0.26;
                    b.startX = b.x;
                }
            } else if (b.mode === 'parcel_relax') {
                const u = clamp01(b.stateAge / b.stateDur);
                const settle = 1 - easeOutCubic(u);
                const hop = Math.sin(Math.PI * clamp01(u * 1.1)) * 4.5;
                b.x = lerp(b.startX, HEADER_HOME_X, easeOutCubic(u));
                b.flipX = 1;
                b.y = HEADER_BOAR_Y - hop;
                b.rot = 5.5 * settle;
                b.rig.frontLegX = -14 * settle;
                b.rig.frontLegY = -14 * settle;
                b.rig.headPitch = 10 * settle;
                b.rig.eyeMode = 'happy';
                if (u >= 1) {
                    if (eng.tossParcels.length > 0 || eng.caughtParcels.length > 0) {
                        enterBoarParcelCatchMode();
                    } else if (eng.queue.length > 0) {
                        startNextJob();
                    } else {
                        b.mode = 'idle';
                        b.x = HEADER_HOME_X;
                        b.y = HEADER_BOAR_Y;
                        b.flipX = 1;
                        b.rot = 0;
                    }
                }
            } else if (b.mode === 'idle') {
                b.x = HEADER_HOME_X;
                b.flipX = 1;
                b.rig.backArch = Math.sin(eng.clock * 2.1) * 0.45;
                b.rig.blinkAmt = idleBlinkAt(eng.clock % 3.6, 2.2, 0.18);

                if (eng.isLive && !eng.singlePlay && !hasAnyBurstActivity()) {
                    const dashEl = document.getElementById('view-dashboard');
                    const onDashWithScene = !!(dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene'));
                    if (eng.cameFromScene && onDashWithScene && cfg.autoReturnToScene) {
                        eng.idleReturnTimer += sDt;
                        if (eng.idleReturnTimer >= 0.35) {
                            eng.idleReturnTimer = 0;
                            eng.relayState = 'exiting_header';
                            eng.relayTimer = 0;
                            eng.relayDur = 0.28;
                        }
                    } else if (eng.cameFromScene && onDashWithScene && !cfg.autoReturnToScene) {
                        eng.relayState = 'inactive';
                        eng.cameFromScene = false;
                        if (window.BoarScene && typeof window.BoarScene.setAwayInHeader === 'function') {
                            window.BoarScene.setAwayInHeader();
                        }
                        if (window.MobileHeaderBoar) {
                            if (typeof window.MobileHeaderBoar.showPerchedIdle === 'function') {
                                window.MobileHeaderBoar.showPerchedIdle();
                            }
                            if (typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                                window.MobileHeaderBoar.setNotifTakingOver(false);
                            }
                        }
                    } else {
                        // 原本停駐在頂端列（含主頁頂端長按儲存或非主頁通知）→ 結束後原地留在頂端列，不返回互動區、無雙小山豬
                        eng.relayState = 'inactive';
                        eng.cameFromScene = false;
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(false);
                        }
                    }
                }
            } else if (b.mode === 'brake_turn') {
                const u = clamp01(b.stateAge / b.stateDur);
                const ht = computeHopTurn(u, -1, 1, 7.5);
                b.x = b.startX + 4 * (1 - easeOutCubic(u));
                b.flipX = ht.flipX;
                b.y = HEADER_BOAR_Y + ht.hopY;
                b.scaleY = ht.scaleY;
                b.rig.eyeMode = 'focused';
                if (u >= 1) startNextJob();
            } else if (b.mode === 'approach') {
                const u = clamp01(b.stateAge / b.stateDur);
                b.x = lerp(b.startX, b.targetX, easeInOutCubic(u));
                const steps = Math.max(1.5, Math.abs(b.targetX - b.startX) / 24);
                const tr = computeTrot(u, steps, 7.8, 9.4);
                b.y = HEADER_BOAR_Y + tr.hopY;
                b.rot = b.flipX >= 0 ? tr.rot : -tr.rot;
                b.rig.frontLegX = tr.frontLegX;
                b.rig.frontLegY = tr.frontLegY;
                b.rig.backLegX = tr.backLegX;
                b.rig.backLegY = tr.backLegY;
                b.rig.bellyLift = tr.bellyLift;
                b.rig.eyeLookX = -2.8;
                if (u >= 1) {
                    b.flipX = 1;
                    b.mode = 'action';
                    b.stateAge = 0;
                    b.stateDur = 0.25;
                    b.startX = b.x;
                }
            } else if (b.mode === 'hold_charge') {
                const u = clamp01(b.stateAge / b.stateDur);
                const sq = easeOutQuad(u);
                const vib = u > 0.45 ? Math.sin(eng.clock * 78) * 0.9 * invLerp(0.45, 1, u) : 0;
                b.scaleX = 1 + 0.16 * sq;
                b.scaleY = 1 - 0.21 * sq;
                b.rig.headPitch = -11 * sq;
                b.rig.backArch = 4.2 * sq;
                b.rig.eyeMode = 'focused';
                b.x = clamp(b.x, 260, HEADER_HOME_X) + vib * 0.08;
                if (u >= 1) {
                    b.mode = 'action';
                    b.stateAge = 0;
                    b.stateDur = 0.28;
                    b.startX = b.x;
                }
            } else if (b.mode === 'action') {
                const u = clamp01(b.stateAge / b.stateDur);
                const job = b.activeJob;
                const act = job ? job.style.action : 'nudge';
                if (job && !job.hit && u >= 0.42) {
                    job.hit = true;
                    launchJobObject(job);
                }
                if (act === 'sky_hop' || act === 'hold_launch') {
                    const arc = Math.sin(Math.PI * u);
                    b.y = HEADER_BOAR_Y - arc * 21;
                    b.rot = 14 * arc;
                    b.scaleX = 1 - 0.09 * arc;
                    b.scaleY = 1 + 0.14 * arc;
                    b.rig.headPitch = 17 * arc;
                    b.rig.frontLegY = -7 * arc;
                    b.rig.backLegY = -8 * arc;
                    b.rig.eyeMode = u > 0.42 ? 'happy' : 'focused';
                } else if (act === 'scoop_up') {
                    const arc = Math.sin(Math.PI * u);
                    b.y = HEADER_BOAR_Y - arc * 12;
                    b.rot = 12 * arc;
                    b.rig.headPitch = lerp(-16, 18, easeOutBack(u, 1.2));
                    b.rig.eyeMode = u > 0.45 ? 'happy' : 'focused';
                } else if (act === 'pounce') {
                    const arc = Math.sin(Math.PI * u);
                    b.y = HEADER_BOAR_Y - arc * 19;
                    b.rot = lerp(14, -12, u);
                    b.rig.frontLegX = -7 * arc;
                    b.rig.backLegX = 7 * arc;
                    b.rig.eyeMode = 'focused';
                } else {
                    const push = bell(u);
                    b.x = b.startX - 11 * easeOutBack(clamp01(u * 1.4), 1.1) * (1 - 0.35 * invLerp(0.65, 1, u));
                    b.scaleX = 1 + 0.11 * push;
                    b.scaleY = 1 - 0.09 * push;
                    b.rig.headPitch = lerp(-10, 6, u);
                    b.rig.frontLegX = -6 * push;
                    b.rig.eyeMode = 'focused';
                }
                if (u >= 1) {
                    b.activeJob = null;
                    if (eng.queue.length > 0) {
                        startNextJob();
                    } else {
                        b.mode = 'follow';
                        b.stateAge = 0;
                        b.stateDur = 0.24;
                    }
                }
            } else if (b.mode === 'follow') {
                const u = clamp01(b.stateAge / b.stateDur);
                b.rig.headPitch = -7 * bell(u);
                b.rig.eyeMode = 'happy';
                if (u >= 1) {
                    if (eng.queue.length > 0) startNextJob();
                    else if (Math.abs(b.x - HEADER_HOME_X) > 5) {
                        b.mode = 'turn_home';
                        b.stateAge = 0;
                        b.stateDur = 0.14;
                    } else {
                        b.mode = 'idle';
                        b.x = HEADER_HOME_X;
                    }
                }
            } else if (b.mode === 'turn_home') {
                const u = clamp01(b.stateAge / b.stateDur);
                const ht = computeHopTurn(u, 1, -1, 6.5);
                b.flipX = ht.flipX;
                b.y = HEADER_BOAR_Y + ht.hopY;
                b.scaleY = ht.scaleY;
                b.rig.eyeMode = 'happy';
                if (u >= 1) {
                    b.mode = 'return_home';
                    b.stateAge = 0;
                    b.startX = b.x;
                    b.targetX = HEADER_HOME_X;
                    b.stateDur = clamp(Math.abs(HEADER_HOME_X - b.x) / 175, 0.16, 0.44);
                }
            } else if (b.mode === 'return_home') {
                const u = clamp01(b.stateAge / b.stateDur);
                b.x = lerp(b.startX, HEADER_HOME_X, easeInOutCubic(u));
                b.flipX = -1;
                const steps = Math.max(1.5, Math.abs(HEADER_HOME_X - b.startX) / 24);
                const tr = computeTrot(u, steps, 7.4, 9.0);
                b.y = HEADER_BOAR_Y + tr.hopY;
                b.rot = -tr.rot;
                b.rig.frontLegX = tr.frontLegX;
                b.rig.frontLegY = tr.frontLegY;
                b.rig.backLegX = tr.backLegX;
                b.rig.backLegY = tr.backLegY;
                b.rig.eyeMode = 'happy';
                if (u >= 1) {
                    b.mode = 'turn_idle';
                    b.stateAge = 0;
                    b.stateDur = 0.14;
                }
            } else if (b.mode === 'turn_idle') {
                const u = clamp01(b.stateAge / b.stateDur);
                const ht = computeHopTurn(u, -1, 1, 6);
                b.x = HEADER_HOME_X;
                b.flipX = ht.flipX;
                b.y = HEADER_BOAR_Y + ht.hopY;
                b.scaleY = ht.scaleY;
                if (u >= 1) {
                    b.mode = 'idle';
                    b.flipX = 1;
                }
            }
        }

        function renderSVGInner(theme, idPrefix, includePreviewChrome) {
            const { ink } = theme;
            const stageTopY = includePreviewChrome ? 36 : eng.stageTopY;
            const defs = `<defs>
                <clipPath id="${idPrefix}-below-header"><rect x="0" y="96" width="375" height="500" /></clipPath>
                <clipPath id="${idPrefix}-above-surface"><rect x="0" y="0" width="375" height="181" /></clipPath>
                <clipPath id="${idPrefix}-stage-top"><rect x="-20" y="${fmt(stageTopY)}" width="415" height="420" /></clipPath>
            </defs>`;

            let chrome = '';
            if (includePreviewChrome) {
                chrome = `
                    <rect x="0" y="36" width="375" height="240" fill="#040406" />
                    <g stroke="${ink}" stroke-width="1.9" stroke-linecap="round" opacity="0.88">
                        <line x1="22" y1="62" x2="40" y2="62" />
                        <line x1="22" y1="69" x2="40" y2="69" />
                        <line x1="22" y1="76" x2="35" y2="76" />
                    </g>
                    <line x1="0" y1="96" x2="375" y2="96" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
                    <rect x="20" y="112" width="335" height="128" rx="18" fill="#0A0A0C" stroke="rgba(255,255,255,0.08)" stroke-width="0.9" opacity="0.65" />
                    <text x="38" y="134" fill="rgba(255,255,255,0.34)" font-size="9.5">總資產</text>
                    <text x="38" y="164" fill="rgba(255,255,255,0.42)" font-size="22" font-weight="600">$ 1,284,680</text>
                    <line x1="38" y1="184" x2="337" y2="184" stroke="rgba(255,255,255,0.07)" stroke-width="0.8" />
                    <text x="38" y="204" fill="rgba(255,255,255,0.28)" font-size="9.5">可用現金</text>
                    <text x="38" y="222" fill="rgba(255,255,255,0.36)" font-size="13">342,600</text>
                    <text x="205" y="204" fill="rgba(255,255,255,0.28)" font-size="9.5">庫存總值</text>
                    <text x="205" y="222" fill="rgba(255,255,255,0.36)" font-size="13">942,080</text>
                `;
            }

            // A. 單發完整 9 款原創逐幀渲染（支援向上拖動即時跟手微傾＋啟動拋出提示線）
            if (eng.relayState === 'header' && eng.singlePlay) {
                const sp = eng.singlePlay;
                const { evalT, holdRemain } = computeSinglePlayEvalState(sp);
                const res = sp.variant.evaluate(evalT, sp.safeCopy, theme, idPrefix, holdRemain);
                const boarMarkup = buildBoarSVG(res.pose, res.rig, ink, 1);
                let notifMarkup = res.notifSVG;
                const dy = sp.dragDy || 0;
                if (Math.abs(dy) > 0.1 && notifMarkup) {
                    const rect = getSinglePlayCardRect(sp.variantId);
                    const rcx = rect.x + rect.w * 0.5;
                    const rcy = rect.y + rect.h * 0.5;
                    const pull = clamp01(-dy / 36);
                    const rot = dy < 0 ? -pull * 2.6 : 0;
                    const sx = 1 - pull * 0.04;
                    const sy = 1 + pull * 0.025;
                    const cueOp = invLerp(12, 26, -dy) * 0.62;
                    const cueSVG = cueOp > 0.02
                        ? `<g stroke="${ink}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="${fmt(cueOp)}">
                            <path d="M ${fmt(rcx - 7)} ${fmt(rect.y + rect.h + dy + 9)} L ${fmt(rcx)} ${fmt(rect.y + rect.h + dy + 4)} L ${fmt(rcx + 7)} ${fmt(rect.y + rect.h + dy + 9)}" />
                            <line x1="${fmt(rcx - 20)}" y1="${fmt(rect.y + rect.h + dy + 10)}" x2="${fmt(rcx - 16)}" y2="${fmt(rect.y + rect.h + dy + 4)}" opacity="0.55" />
                            <line x1="${fmt(rcx + 20)}" y1="${fmt(rect.y + rect.h + dy + 10)}" x2="${fmt(rcx + 16)}" y2="${fmt(rect.y + rect.h + dy + 4)}" opacity="0.55" />
                          </g>`
                        : '';
                    notifMarkup = `${cueSVG}<g transform="translate(${fmt(rcx)}, ${fmt(rcy + dy)}) rotate(${fmt(rot)}) scale(${fmt(sx)}, ${fmt(sy)}) translate(${fmt(-rcx)}, ${fmt(-rcy)})">${notifMarkup}</g>`;
                }
                return `${defs}${chrome}${res.vfx}${res.objSVG}${notifMarkup}${boarMarkup}`;
            }

            // B. 跨區進出、快速連發與包裹拋接／二爪夾取渲染
            const b = eng.boar;
            const showBoar = eng.relayState === 'header' || eng.relayState === 'entering_header' || eng.relayState === 'exiting_header';

            let vfx = '';
            if (showBoar && b.mode === 'hold_charge') {
                const chargeU = clamp01(b.stateAge / b.stateDur);
                const r = 22, c = 2 * Math.PI * r;
                vfx += `<g>
                    <circle cx="${fmt(b.x)}" cy="81" r="26" fill="none" stroke="${ink}" stroke-width="0.9" stroke-dasharray="2.5 4" opacity="0.28" />
                    <circle cx="${fmt(b.x)}" cy="81" r="${r}" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" transform="rotate(-90 ${fmt(b.x)} 81)" stroke-dasharray="${fmt(c)}" stroke-dashoffset="${fmt(c * (1 - chargeU))}" />
                </g>`;
                vfx += vfxInwardChargeTicks(b.x, 81, chargeU, ink);
            }

            if (eng.relayState === 'entering_header' || eng.relayState === 'exiting_header') {
                const dir = eng.relayState === 'exiting_header' ? -1 : 1;
                const sx = b.x + dir * 20;
                vfx += `<g stroke="${ink}" stroke-width="1.05" stroke-linecap="round" opacity="0.45">
                    <line x1="${fmt(sx)}" y1="76" x2="${fmt(sx + dir * 16)}" y2="76" />
                    <line x1="${fmt(sx + dir * 3)}" y1="82" x2="${fmt(sx + dir * 22)}" y2="82" />
                    <line x1="${fmt(sx + dir * 1)}" y1="88" x2="${fmt(sx + dir * 12)}" y2="88" />
                </g>`;
            }

            if (showBoar && eng.comboStreak >= 2 && b.mode !== 'idle' && b.mode !== 'parcel_catch' && b.mode !== 'parcel_relax') {
                const op = clamp01(eng.comboDecayTimer / 0.8) * 0.85;
                vfx += `<g opacity="${fmt(op)}">
                    <rect x="${fmt(b.x - 15)}" y="46" width="30" height="15" rx="5" fill="${theme.cardBg}" stroke="${ink}" stroke-width="1" />
                    <text x="${fmt(b.x)}" y="57" fill="${ink}" font-size="9.5" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="700" text-anchor="middle">×${eng.comboStreak}</text>
                </g>`;
            }

            for (const fx of eng.vfxList) {
                const u = clamp01(fx.age / fx.dur);
                if (fx.type === 'impact') vfx += vfxImpactBurst(fx.x, fx.y, u, ink, fx.extra.rays || 5, 4, 18);
                else if (fx.type === 'shear') vfx += vfxDiagonalShear(fx.x, fx.y, u, ink);
                else if (fx.type === 'ledge') vfx += vfxLedgeRipples(fx.x, fx.y, u, ink, 26);
                else if (fx.type === 'dust') vfx += vfxDustCurl(fx.x, fx.y, u, ink, fx.extra.dir || 1);
                else if (fx.type === 'alert') vfx += vfxAlertTicks(fx.x, fx.y, u, ink, fx.extra.count || 2, 34);
                else if (fx.type === 'sparkle') vfx += vfxSparkleCross(fx.x, fx.y, u, ink, fx.extra.r || 4.2);
                else if (fx.type === 'whoosh') {
                    const wu = easeOutCubic(u);
                    const wOp = (1 - easeOutQuad(u)) * 0.58;
                    const halfSpan = (fx.extra.w || 72) * 0.5;
                    const yShift = lerp(0, -18, wu);
                    vfx += `<g stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(wOp)}">
                        <line x1="${fmt(fx.x - halfSpan * 0.55)}" y1="${fmt(fx.y + yShift + 8)}" x2="${fmt(fx.x - halfSpan * 0.35)}" y2="${fmt(fx.y + yShift - 5)}" />
                        <line x1="${fmt(fx.x)}" y1="${fmt(fx.y + yShift + 6)}" x2="${fmt(fx.x + 2)}" y2="${fmt(fx.y + yShift - 9)}" />
                        <line x1="${fmt(fx.x + halfSpan * 0.55)}" y1="${fmt(fx.y + yShift + 8)}" x2="${fmt(fx.x + halfSpan * 0.42)}" y2="${fmt(fx.y + yShift - 5)}" />
                    </g>`;
                } else if (fx.type === 'card_ripple') {
                    const pad = lerp(0, 12, easeOutCubic(u));
                    const rop = (1 - easeOutQuad(u)) * 0.62;
                    vfx += `<rect x="${fmt(22 - pad)}" y="${fmt(112 - pad * 0.55)}" width="${fmt(331 + pad * 2)}" height="${fmt(68 + pad * 1.1)}" rx="${fmt(14 + pad * 0.4)}" fill="none" stroke="${ink}" stroke-width="1.2" opacity="${fmt(rop)}" />`;
                }
            }

            let objs = '';
            const allWaiting = [...eng.queue];
            if (b.activeJob && !b.activeJob.hit) allWaiting.push(b.activeJob);
            for (const j of allWaiting) {
                if (j.variantId === 'hold-to-cloud') continue;
                const du = clamp01(j.dropAge / j.dropDur);
                const curY = lerp(42, j.objY, easeOutBack(du, 0.8));
                objs += renderObjectGlyph(j.variantId, j.objX, curY, 0, clamp01(du * 4), theme);
            }

            for (const fl of eng.flyers) {
                const u = clamp01(fl.age / fl.dur);
                const fx = lerp(fl.startX, fl.endX, easeOutQuad(u));
                const fy = lerp(fl.startY, fl.endY, easeInOutCubic(u)) - Math.sin(Math.PI * u) * 20;
                vfx += `<path d="M ${fmt(fl.startX)} ${fmt(fl.startY)} Q ${fmt((fl.startX + fl.endX) / 2)} ${fmt(Math.min(fl.startY, fl.endY) - 18)}, ${fmt(fl.endX)} ${fmt(fl.endY)}" fill="none" stroke="${ink}" stroke-width="1.15" stroke-dasharray="3.5 4.5" opacity="${fmt(bell(u) * 0.65)}" />`;
                objs += renderObjectGlyph(fl.job.variantId, fx, fy, u * 240, 1 - invLerp(0.82, 1.0, u), theme);
            }

            const sortedCards = [...eng.cards].sort((a, c2) => c2.slot - a.slot);
            const cardsMarkup = sortedCards.map((c) => renderBurstCardSVG(c, theme, idPrefix)).join('');
            const boarMarkup = showBoar ? buildBoarSVG(b, b.rig, ink, 1) : '';

            // 小山豬手上接住的堆疊包裹
            let caughtMarkup = '';
            const boarBreathY = b.mode === 'parcel_catch' ? Math.sin(eng.clock * 4.2) * 0.45 : 0;
            const catchDipY = b.catchBounceAge < 1 ? bell(b.catchBounceAge) * Math.exp(-2.2 * b.catchBounceAge) * 1.8 : 0;
            for (const cp of eng.caughtParcels) {
                const sq = cp.bounceAge < 1 ? bell(cp.bounceAge) * Math.exp(-2.4 * cp.bounceAge) : 0;
                const sway = cp.swayAge < 1 ? dampedWave(cp.swayAge, 1.8, 3.8) * (cp.swayAmp || 0) : 0;
                const sx = 1 + sq * 0.16;
                const sy = 1 - sq * 0.18;
                const px = CATCH_PARCEL_X + sway * 0.25;
                const py = cp.y + boarBreathY + catchDipY + sq * 1.1;
                caughtMarkup += drawWrappedParcelSVG(px, py, PARCEL_W, PARCEL_H, 2.6, sway, 1, 1, sx, sy, theme, cp.bundleCount || 1, 0);
            }

            // 空中牛頓拋物線飛行的卡片→包裹
            const tossMarkup = eng.tossParcels.map((p) => renderTossParcelSVG(p, theme)).join('');

            // 頁面頂端垂降與拉離的二爪爪子（含夾在爪內的包裹群）
            const cableTopY = stageTopY - 16;
            let clawsInner = '';
            for (const dc of eng.departingClaws) {
                const liftU = clamp01(dc.timer / dc.dur);
                const op = 1 - easeInQuad(invLerp(0.76, 1.0, liftU));
                let carriedMarkup = '';
                for (const item of dc.carried) {
                    const py = dc.wristY + item.relY;
                    carriedMarkup += drawWrappedParcelSVG(dc.x, py, PARCEL_W, PARCEL_H, 2.6, 0, 1, 1, 0.94, 1.04, theme, item.bundleCount || 1, 0);
                }
                clawsInner += `<g opacity="${fmt(op)}">${carriedMarkup}${drawTwoProngClawSVG(dc.x, dc.wristY, 0, dc.jawExtraH, theme, 1, cableTopY)}</g>`;
            }
            const cl = eng.claw;
            if (cl.phase === 'descend' || cl.phase === 'yield_up' || cl.phase === 'clamp') {
                let carriedMarkup = '';
                if (cl.phase === 'clamp' && cl.carried.length > 0) {
                    const cu = clamp01(cl.timer / cl.dur);
                    const sq = bell(invLerp(0.45, 1.0, cu));
                    for (const item of cl.carried) {
                        const py = cl.wristY + item.relY;
                        carriedMarkup += drawWrappedParcelSVG(cl.x, py, PARCEL_W, PARCEL_H, 2.6, 0, 1, 1, 1 - sq * 0.08, 1 + sq * 0.06, theme, item.bundleCount || 1, 0);
                    }
                }
                clawsInner += `${carriedMarkup}${drawTwoProngClawSVG(cl.x, cl.wristY, cl.openAmt, cl.jawExtraH, theme, 1, cableTopY)}`;
            }
            const clawsMarkup = clawsInner ? `<g clip-path="url(#${idPrefix}-stage-top)">${clawsInner}</g>` : '';

            return `${defs}${chrome}${objs}${cardsMarkup}${boarMarkup}${caughtMarkup}${tossMarkup}${clawsMarkup}${vfx}`;
        }

        function isIdleAndEmpty() {
            return eng.relayState === 'inactive' && !eng.singlePlay && !eng.pendingSingle && !hasAnyBurstActivity();
        }

        function reset() {
            eng.pendingSingle = null;
            eng.singlePlay = null;
            eng.queue = [];
            eng.vfxList = [];
            eng.flyers = [];
            eng.cards = [];
            eng.stackGeneration = 0;
            eng.tossParcels = [];
            eng.caughtParcels = [];
            const hiddenY = getClawHiddenY();
            eng.claw = {
                phase: 'idle',
                x: CATCH_PARCEL_X,
                wristY: hiddenY,
                startY: hiddenY,
                targetY: hiddenY,
                openAmt: 0.25,
                jawExtraH: 0,
                timer: 0,
                dur: 0.24,
                waitTimer: 0,
                clampSparked: false,
                carried: []
            };
            eng.departingClaws = [];
            eng.comboStreak = 0;
            eng.comboDecayTimer = 0;
            eng.boar.mode = 'idle';
            eng.boar.x = HEADER_HOME_X;
            eng.boar.y = HEADER_BOAR_Y;
            eng.boar.flipX = 1;
            eng.boar.rot = 0;
            eng.boar.scaleX = 1;
            eng.boar.scaleY = 1;
            eng.boar.activeJob = null;
            eng.boar.catchBounceAge = 1;
            eng.boar.catchMoveAge = 1;
            eng.relayState = eng.isLive ? 'inactive' : 'header';
            eng.cameFromScene = false;
            eng.idleReturnTimer = 0;
        }

        return {
            eng,
            trigger,
            step,
            renderSVGInner,
            isIdleAndEmpty,
            reset,
            setStageTopY,
            getDismissibleCards,
            setCardDragState,
            releaseCardDrag,
            dismissCardWithToss
        };
    }

    // =========================================================================
    // 7. LIVE MOBILE HEADER OVERLAY CONTROLLER
    // =========================================================================
    const liveOverlay = document.getElementById('mobile-boar-notif-overlay');
    const liveEngine = createEngine(true);
    let liveRafId = null;
    let liveLastTs = 0;

    function syncLiveOverlayGeometry() {
        if (!liveOverlay) return;
        const header = document.getElementById('mobile-header');
        if (!header || window.innerWidth > 768) return;
        const rect = header.getBoundingClientRect();
        const scale = Math.max(0.5, window.innerWidth / 375);
        // 使 SVG y=96（導覽列底線）與實際 #mobile-header 底邊完全對齊（0px 誤差）
        const topPx = rect.bottom - 52 * scale;
        liveOverlay.style.top = `${topPx.toFixed(2)}px`;
        liveOverlay.style.height = `${(240 * scale).toFixed(2)}px`;
        // 同步計算頁面真實最頂端（clientY=0）對應的 SVG Y，確保二爪爪子永遠從螢幕正上緣垂降並完全收離
        liveEngine.setStageTopY(44 - topPx / scale);
    }

    function stepLive(ts) {
        const dt = liveLastTs ? Math.min(0.05, Math.max(0, (ts - liveLastTs) / 1000)) : 0.016;
        liveLastTs = ts;
        liveEngine.step(dt);

        if (liveOverlay) {
            if (liveEngine.isIdleAndEmpty()) {
                liveOverlay.innerHTML = '';
                liveOverlay.classList.remove('active');
                liveRafId = null;
                liveLastTs = 0;
                return;
            }
            liveOverlay.classList.add('active');
            syncLiveOverlayGeometry();
            liveOverlay.innerHTML = liveEngine.renderSVGInner(getTheme(), 'mbln', false);
        }
        liveRafId = requestAnimationFrame(stepLive);
    }

    function ensureLiveLoop() {
        if (liveRafId === null) {
            liveLastTs = 0;
            liveRafId = requestAnimationFrame(stepLive);
        }
    }

    // 依四大固定情境（買進／賣出／同步雲端／接收雲端）自動對應專屬樣式；其餘一律套用使用者自選之五選一樣式
    function resolveVariantAndCopy(msg, type, valueText, opts) {
        const text = String(msg || '').trim();
        let variantId = (opts && opts.variant && STYLE_MAP[opts.variant]) ? opts.variant : null;

        if (!variantId) {
            if (/已從雲端|掃碼登入|自動同步雲端最新|雲端擷取/.test(text)) {
                variantId = 'cloud-pull';
            } else if (/已同步至雲端|已儲存本機進度|已儲存進度|備份至雲端|已上傳/.test(text)) {
                variantId = 'hold-to-cloud';
            } else if (type === 'buy' && /成功買進|買進成交|已送出限價買單|已送出觸價買單|限價單自動成交：買進|觸價買單自動成交|自動買進/.test(text)) {
                variantId = 'buy-order';
            } else if (type === 'sell' && /成功賣出|賣出成交|已送出限價賣單|已送出觸價賣單|限價單自動成交：賣出|自動成交：賣出/.test(text)) {
                variantId = 'sell-order';
            }
        }
        if (!variantId) {
            variantId = CORE_STYLE_IDS.includes(cfg.defaultStyle) ? cfg.defaultStyle : DEFAULT_CFG.defaultStyle;
        }

        const style = STYLE_MAP[variantId] || STYLE_MAP['folded-note'];
        let title = '';
        let sub = '';

        const colonIdx = text.indexOf('：');
        if (colonIdx > 0 && colonIdx < text.length - 1) {
            title = text.slice(0, colonIdx).trim();
            sub = text.slice(colonIdx + 1).trim();
        } else {
            const parenMatch = text.match(/^(.+?)（(.+)）$/);
            if (parenMatch) {
                title = parenMatch[1].trim();
                sub = parenMatch[2].trim();
            } else if (valueText) {
                title = text;
                sub = String(valueText).trim();
            } else if (text.length > 14) {
                title = style.name;
                sub = text;
            } else {
                title = text || style.sampleTitle;
                sub = style.badge === 'BUY ↗' ? '買進作業完成' : (style.badge === 'SELL ↘' ? '賣出作業完成' : '狀態已更新');
            }
        }
        const pill = (sub && !/^(狀態已更新|買進作業完成|賣出作業完成)$/.test(sub)) ? `${title} · ${sub}` : title;
        return { variantId, title, sub, pill };
    }

    function notify(msg, type, valueText, opts) {
        if (window.innerWidth > 768 || !cfg.enabled || !liveOverlay) return false;
        const { variantId, title, sub, pill } = resolveVariantAndCopy(msg, type, valueText, opts);
        syncLiveOverlayGeometry();
        liveEngine.trigger(variantId, title, sub, pill);
        if (liveEngine.eng.relayState === 'header') {
            liveOverlay.classList.add('active');
            liveOverlay.innerHTML = liveEngine.renderSVGInner(getTheme(), 'mbln', false);
        }
        ensureLiveLoop();
        return true;
    }

    // =========================================================================
    // 8. MOBILE SETTINGS CUSTOMIZATION PAGE (#view-boar-notif)
    // =========================================================================
    const previewEngine = createEngine(false);
    let previewRafId = null;
    let previewLastTs = 0;
    let previewVisible = false;
    let previewSelectedId = cfg.defaultStyle;
    let settingsUiBound = false;

    function renderPreviewLoop(ts) {
        if (!previewVisible) {
            previewRafId = null;
            previewLastTs = 0;
            return;
        }
        const dt = previewLastTs ? Math.min(0.05, Math.max(0, (ts - previewLastTs) / 1000)) : 0.016;
        previewLastTs = ts;
        previewEngine.step(dt);
        const svgEl = document.getElementById('bn-preview-svg');
        if (svgEl) {
            svgEl.innerHTML = previewEngine.renderSVGInner(getTheme(), 'bnprev', true);
        }
        previewRafId = requestAnimationFrame(renderPreviewLoop);
    }

    function ensurePreviewLoop() {
        if (previewVisible && previewRafId === null) {
            previewLastTs = 0;
            previewRafId = requestAnimationFrame(renderPreviewLoop);
        }
    }

    function triggerPreviewSample(styleId, freshSingle = false) {
        const s = STYLE_MAP[styleId] || STYLE_MAP[cfg.defaultStyle];
        previewSelectedId = s.id;
        if (freshSingle) previewEngine.reset();
        previewEngine.trigger(s.id, s.sampleTitle, s.sampleSub, s.samplePill);
        ensurePreviewLoop();
        updateSettingsPageMeta();
    }

    function updateSettingsPageMeta() {
        const curDefault = STYLE_MAP[cfg.defaultStyle] || STYLES[0];
        const pill = document.getElementById('bn-header-pill');
        if (pill) pill.textContent = `${curDefault.num} ${curDefault.name}`;

        const activePreview = STYLE_MAP[previewSelectedId] || curDefault;
        const descEl = document.getElementById('bn-style-desc');
        if (descEl) descEl.textContent = `${activePreview.num} ${activePreview.name} — ${activePreview.desc}`;

        document.querySelectorAll('.bn-style-chip.core-chip').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.styleId === cfg.defaultStyle);
        });
        document.querySelectorAll('.bn-style-chip.scenario-chip').forEach((btn) => {
            btn.classList.toggle('previewing', btn.dataset.styleId === previewSelectedId);
        });
        document.querySelectorAll('.bn-policy-card').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.policyId === cfg.policy);
        });
        document.querySelectorAll('.bn-speed-btn').forEach((btn) => {
            btn.classList.toggle('active', Math.abs(parseFloat(btn.dataset.speed) - cfg.speed) < 0.01);
        });
        document.querySelectorAll('.bn-ink-swatch').forEach((btn) => {
            btn.classList.toggle('active', normalizeHex(btn.dataset.hex, '') === cfg.ink);
        });

        const enEl = document.getElementById('bn-cfg-enabled');
        if (enEl) enEl.checked = cfg.enabled;
        const autoRetEl = document.getElementById('bn-cfg-auto-return');
        if (autoRetEl) autoRetEl.checked = cfg.autoReturnToScene;
        const holdSlider = document.getElementById('bn-hold-slider');
        if (holdSlider) holdSlider.value = String(cfg.holdSec);
        const holdVal = document.getElementById('bn-hold-val');
        if (holdVal) holdVal.textContent = `${cfg.holdSec.toFixed(1)}s`;
        const inkPicker = document.getElementById('bn-ink-picker');
        if (inkPicker) inkPicker.value = cfg.ink.toLowerCase();
        const inkSwatch = document.getElementById('bn-ink-swatch-fill');
        if (inkSwatch) inkSwatch.style.background = cfg.ink;
        const inkHex = document.getElementById('bn-ink-hex');
        if (inkHex && document.activeElement !== inkHex) inkHex.value = cfg.ink;
        const bgPicker = document.getElementById('bn-bg-picker');
        if (bgPicker) bgPicker.value = cfg.cardBg.toLowerCase();
        const bgSwatch = document.getElementById('bn-bg-swatch-fill');
        if (bgSwatch) bgSwatch.style.background = cfg.cardBg;
        const bgHex = document.getElementById('bn-bg-hex');
        if (bgHex && document.activeElement !== bgHex) bgHex.value = cfg.cardBg;
    }

    function buildSettingsPageOnce() {
        if (settingsUiBound) return;
        const coreGrid = document.getElementById('bn-styles-core');
        const scenarioGrid = document.getElementById('bn-styles-scenario');
        const policyGrid = document.getElementById('bn-policy-grid');
        const inkPresetsEl = document.getElementById('bn-ink-presets');
        if (!coreGrid || !scenarioGrid || !policyGrid) return;
        settingsUiBound = true;

        coreGrid.innerHTML = STYLES.filter((s) => s.group === 'core').map((s) => `
            <button type="button" class="bn-style-chip core-chip" data-style-id="${s.id}">
                <span class="bn-chip-head">
                    <span class="bn-chip-num">${s.num}</span>
                    <svg viewBox="0 0 24 24" class="bn-chip-glyph" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s.glyphSVG}</svg>
                </span>
                <span class="bn-chip-name">${s.name}</span>
            </button>
        `).join('');

        scenarioGrid.innerHTML = STYLES.filter((s) => s.group === 'scenario').map((s) => `
            <button type="button" class="bn-style-chip scenario-chip" data-style-id="${s.id}">
                <span class="bn-chip-head">
                    <span class="bn-chip-num">${s.num} · ${s.badge}</span>
                    <svg viewBox="0 0 24 24" class="bn-chip-glyph" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s.glyphSVG}</svg>
                </span>
                <span class="bn-chip-name">${s.name}</span>
            </button>
        `).join('');

        policyGrid.innerHTML = POLICIES.map((p) => `
            <button type="button" class="bn-policy-card" data-policy-id="${p.id}">
                <div class="bn-policy-title">${p.name}</div>
                <div class="bn-policy-desc">${p.desc}</div>
            </button>
        `).join('');

        if (inkPresetsEl) {
            inkPresetsEl.innerHTML = INK_PRESETS.map((hex) => `
                <button type="button" class="bn-ink-swatch" data-hex="${hex}" style="background:${hex};" title="${hex}" aria-label="${hex}"></button>
            `).join('');
            inkPresetsEl.querySelectorAll('.bn-ink-swatch').forEach((btn) => {
                btn.addEventListener('click', () => {
                    cfg.ink = btn.dataset.hex;
                    saveCfg();
                    updateSettingsPageMeta();
                });
            });
        }

        coreGrid.querySelectorAll('.bn-style-chip.core-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                const sid = btn.dataset.styleId;
                if (!CORE_STYLE_IDS.includes(sid)) return;
                cfg.defaultStyle = sid;
                saveCfg();
                triggerPreviewSample(cfg.defaultStyle, true);
            });
        });

        scenarioGrid.querySelectorAll('.bn-style-chip.scenario-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                // 四大情境為固定事件自動觸發，點擊僅預覽完整逐幀分鏡，不覆蓋一般通知的五選一設定
                triggerPreviewSample(btn.dataset.styleId, true);
            });
        });

        document.querySelectorAll('.bn-policy-card').forEach((btn) => {
            btn.addEventListener('click', () => {
                cfg.policy = btn.dataset.policyId;
                saveCfg();
                updateSettingsPageMeta();
                triggerPreviewSample(previewSelectedId || cfg.defaultStyle, true);
            });
        });

        document.querySelectorAll('.bn-speed-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                cfg.speed = clamp(parseFloat(btn.dataset.speed) || 1.0, 0.5, 1.5);
                saveCfg();
                updateSettingsPageMeta();
                triggerPreviewSample(previewSelectedId || cfg.defaultStyle, true);
            });
        });

        const enEl = document.getElementById('bn-cfg-enabled');
        if (enEl) enEl.addEventListener('change', (e) => { cfg.enabled = e.target.checked; saveCfg(); });
        const autoRetEl = document.getElementById('bn-cfg-auto-return');
        if (autoRetEl) autoRetEl.addEventListener('change', (e) => { cfg.autoReturnToScene = e.target.checked; saveCfg(); });

        const holdSlider = document.getElementById('bn-hold-slider');
        if (holdSlider) {
            holdSlider.addEventListener('input', (e) => {
                cfg.holdSec = clamp(parseFloat(e.target.value) || 3.0, 1.5, 6.0);
                saveCfg();
                updateSettingsPageMeta();
            });
        }

        const inkPicker = document.getElementById('bn-ink-picker');
        if (inkPicker) {
            inkPicker.addEventListener('input', (e) => {
                cfg.ink = normalizeHex(e.target.value, DEFAULT_CFG.ink);
                saveCfg();
                updateSettingsPageMeta();
            });
        }
        const inkHex = document.getElementById('bn-ink-hex');
        if (inkHex) {
            inkHex.addEventListener('change', (e) => {
                cfg.ink = normalizeHex(e.target.value, cfg.ink);
                saveCfg();
                updateSettingsPageMeta();
            });
        }

        const bgPicker = document.getElementById('bn-bg-picker');
        if (bgPicker) {
            bgPicker.addEventListener('input', (e) => {
                cfg.cardBg = normalizeHex(e.target.value, DEFAULT_CFG.cardBg);
                saveCfg();
                updateSettingsPageMeta();
            });
        }
        const bgHex = document.getElementById('bn-bg-hex');
        if (bgHex) {
            bgHex.addEventListener('change', (e) => {
                cfg.cardBg = normalizeHex(e.target.value, cfg.cardBg);
                saveCfg();
                updateSettingsPageMeta();
            });
        }

        const testPreviewBtn = document.getElementById('bn-btn-preview-fire');
        if (testPreviewBtn) {
            testPreviewBtn.addEventListener('click', () => triggerPreviewSample(previewSelectedId || cfg.defaultStyle, true));
        }

        const testBurstBtn = document.getElementById('bn-btn-preview-burst');
        if (testBurstBtn) {
            testBurstBtn.addEventListener('click', () => {
                previewEngine.reset();
                triggerPreviewSample('buy-order', false);
                setTimeout(() => { if (previewVisible) triggerPreviewSample('buy-order', false); }, 520);
                setTimeout(() => { if (previewVisible) triggerPreviewSample('sell-order', false); }, 1080);
            });
        }

        const liveTestBtn = document.getElementById('bn-btn-live-test');
        if (liveTestBtn) {
            liveTestBtn.addEventListener('click', () => {
                const s = STYLE_MAP[previewSelectedId] || STYLE_MAP[cfg.defaultStyle];
                notify(`${s.sampleTitle}：${s.sampleSub}`, 'buy', null, { variant: s.id });
            });
        }

        const resetBtn = document.getElementById('bn-btn-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                cfg = Object.assign({}, DEFAULT_CFG);
                previewSelectedId = cfg.defaultStyle;
                saveCfg();
                updateSettingsPageMeta();
                triggerPreviewSample(cfg.defaultStyle, true);
            });
        }

        const previewSvgEl = document.getElementById('bn-preview-svg');
        if (previewSvgEl) {
            bindSwipeUpDismiss(previewSvgEl, () => previewSvgEl, previewEngine, {
                isLive: false,
                viewBox: { x: 0, y: 36, w: 375, h: 236 },
                ensureLoop: ensurePreviewLoop,
                isActive: () => previewVisible,
                shouldYield: (cx, cy) => liveOverlayHasCardAt(cx, cy)
            });
        }
    }

    // =========================================================================
    // 8.5 SWIPE-UP DISMISS GESTURE CONTROLLER (LIVE OVERLAY + PREVIEW STAGE)
    // =========================================================================
    const LIVE_VIEWBOX = { x: 0, y: 44, w: 375, h: 240 };
    let activeCardDragCount = 0;
    let suppressClickUntil = 0;
    let lastNotifTouchEndTs = 0;

    document.addEventListener('click', (e) => {
        if (Date.now() < suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    function clientToSvg(svgEl, viewBox, clientX, clientY) {
        if (!svgEl) return null;
        const rect = svgEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const scale = Math.min(rect.width / viewBox.w, rect.height / viewBox.h);
        if (!scale) return null;
        const offsetX = rect.left + (rect.width - viewBox.w * scale) * 0.5;
        const offsetY = rect.top;
        return {
            x: viewBox.x + (clientX - offsetX) / scale,
            y: viewBox.y + (clientY - offsetY) / scale,
            scale
        };
    }

    function hitTestDismissibleCard(engine, svgX, svgY) {
        const cards = engine.getDismissibleCards();
        for (let i = 0; i < cards.length; i++) {
            const item = cards[i];
            const r = item.rect;
            if (svgX >= r.x - 8 && svgX <= r.x + r.w + 8 && svgY >= r.y - 10 && svgY <= r.y + r.h + 10) {
                return item;
            }
        }
        return null;
    }

    function liveOverlayHasCardAt(clientX, clientY) {
        if (!liveOverlay || !liveOverlay.classList.contains('active') || window.innerWidth > 768) return false;
        const pt = clientToSvg(liveOverlay, LIVE_VIEWBOX, clientX, clientY);
        if (!pt) return false;
        return !!hitTestDismissibleCard(liveEngine, pt.x, pt.y);
    }

    function bindSwipeUpDismiss(startTarget, getSvgEl, engine, opts) {
        if (!startTarget) return;
        let state = null;

        function finishState(cancelled) {
            if (!state) return;
            const s = state;
            state = null;
            if (s.locked) {
                activeCardDragCount = Math.max(0, activeCardDragCount - 1);
                suppressClickUntil = Date.now() + 260;
                if (cancelled) {
                    engine.setCardDragState(s.kind, s.id, 0, false);
                } else {
                    engine.releaseCardDrag(s.kind, s.id, s.lastDySvg, s.velYSvg);
                }
                opts.ensureLoop();
            }
        }

        function tryStart(clientX, clientY, mode, touchId) {
            if (state) finishState(true);
            if (!opts.isActive()) return false;
            if (opts.shouldYield && opts.shouldYield(clientX, clientY)) return false;
            const svgEl = getSvgEl();
            if (!svgEl) return false;
            const pt = clientToSvg(svgEl, opts.viewBox, clientX, clientY);
            if (!pt) return false;
            const hit = hitTestDismissibleCard(engine, pt.x, pt.y);
            if (!hit) return false;
            state = {
                kind: hit.kind,
                id: hit.id,
                mode,
                touchId,
                startX: clientX,
                startY: clientY,
                lastY: clientY,
                lastTs: performance.now(),
                velYSvg: 0,
                hasVelSample: false,
                lastDySvg: 0,
                scale: pt.scale,
                locked: false
            };
            return true;
        }

        function handleMove(clientX, clientY, e) {
            if (!state) return;
            const dx = clientX - state.startX;
            const dy = clientY - state.startY;
            const absX = Math.abs(dx);
            const absY = Math.abs(dy);

            if (!state.locked) {
                if (absX > 6 && absX > absY * 1.15) {
                    // 水平滑動讓渡給側邊選單或原生橫捲
                    state = null;
                    return;
                }
                if (dy > 8 && dy > absX * 1.15) {
                    // 向下滑動讓渡給頁面捲動或下拉重整
                    state = null;
                    return;
                }
                if (dy < -1.5 && absY >= absX && e && e.cancelable) {
                    e.preventDefault();
                }
                if (dy <= -4 && absY >= absX * 1.1) {
                    state.locked = true;
                    activeCardDragCount++;
                    if (e && e.cancelable) e.preventDefault();
                    opts.ensureLoop();
                } else {
                    return;
                }
            }

            if (e && e.cancelable) e.preventDefault();
            const now = performance.now();
            const dtSec = Math.max(0.008, (now - state.lastTs) / 1000);
            const instVel = ((clientY - state.lastY) / state.scale) / dtSec;
            state.velYSvg = state.hasVelSample ? (state.velYSvg * 0.45 + instVel * 0.55) : instVel;
            state.hasVelSample = true;
            state.lastY = clientY;
            state.lastTs = now;

            const rawDySvg = dy / state.scale;
            const dySvg = rawDySvg >= 0 ? rawDySvg * 0.22 : clamp(rawDySvg, -74, 0);
            state.lastDySvg = dySvg;

            const ok = engine.setCardDragState(state.kind, state.id, dySvg, true);
            if (!ok) {
                finishState(true);
            }
        }

        function findTouch(touchList, id) {
            for (let i = 0; i < touchList.length; i++) {
                if (touchList[i].identifier === id) return touchList[i];
            }
            return null;
        }

        startTarget.addEventListener('touchstart', (e) => {
            if (!e.touches || e.touches.length !== 1) {
                if (state && state.mode === 'touch') finishState(true);
                return;
            }
            const t = e.touches[0];
            tryStart(t.clientX, t.clientY, 'touch', t.identifier);
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!state || state.mode !== 'touch') return;
            if (!e.touches || e.touches.length !== 1) {
                finishState(true);
                return;
            }
            const t = findTouch(e.touches, state.touchId);
            if (!t) {
                finishState(true);
                return;
            }
            handleMove(t.clientX, t.clientY, e);
        }, { passive: false });

        document.addEventListener('touchend', (e) => {
            lastNotifTouchEndTs = Date.now();
            if (!state || state.mode !== 'touch') return;
            const t = findTouch(e.changedTouches || [], state.touchId);
            if (t || !findTouch(e.touches || [], state.touchId)) {
                finishState(false);
            }
        }, { passive: true });

        document.addEventListener('touchcancel', () => {
            lastNotifTouchEndTs = Date.now();
            if (state && state.mode === 'touch') finishState(true);
        }, { passive: true });

        startTarget.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (Date.now() - lastNotifTouchEndTs < 650) return;
            if (tryStart(e.clientX, e.clientY, 'mouse', null) && !opts.isLive) {
                e.preventDefault();
            }
        });

        document.addEventListener('mousemove', (e) => {
            if (!state || state.mode !== 'mouse') return;
            handleMove(e.clientX, e.clientY, e);
        });

        document.addEventListener('mouseup', () => {
            if (state && state.mode === 'mouse') finishState(false);
        });

        window.addEventListener('blur', () => {
            if (state) finishState(true);
        });
    }

    if (liveOverlay) {
        bindSwipeUpDismiss(document, () => liveOverlay, liveEngine, {
            isLive: true,
            viewBox: LIVE_VIEWBOX,
            ensureLoop: ensureLiveLoop,
            isActive: () => !!(liveOverlay && liveOverlay.classList.contains('active') && window.innerWidth <= 768)
        });
    }

    function onEnterView() {
        buildSettingsPageOnce();
        previewVisible = true;
        previewEngine.reset();
        updateSettingsPageMeta();
        ensurePreviewLoop();
        setTimeout(() => {
            if (previewVisible) triggerPreviewSample(cfg.defaultStyle, true);
        }, 160);
    }

    function onLeaveView() {
        previewVisible = false;
        if (previewRafId !== null) {
            cancelAnimationFrame(previewRafId);
            previewRafId = null;
        }
    }

    function dismissTopCard(target = 'live', flickVelY = -280) {
        const engine = target === 'preview' ? previewEngine : liveEngine;
        const cards = engine.getDismissibleCards();
        if (!cards.length) return false;
        const ok = engine.dismissCardWithToss(cards[0].kind, cards[0].id, flickVelY);
        if (ok) {
            if (target === 'preview') ensurePreviewLoop();
            else ensureLiveLoop();
        }
        return ok;
    }

    function snapshotEngineDebug(engine) {
        return {
            mode: engine.eng.singlePlay ? 'single' : 'burst',
            activeVariant: engine.eng.singlePlay ? engine.eng.singlePlay.variantId : (engine.eng.cards[0] ? engine.eng.cards[0].variantId : null),
            relayState: engine.eng.relayState,
            boarMode: engine.eng.boar.mode,
            cardsCount: engine.eng.cards.length,
            queueLen: engine.eng.queue.length,
            tossCount: engine.eng.tossParcels.length,
            caughtCount: engine.eng.caughtParcels.length,
            caughtBundleTotal: engine.eng.caughtParcels.reduce((sum, p) => sum + (p.bundleCount || 1), 0),
            clawPhase: engine.eng.claw.phase,
            departingClawsCount: engine.eng.departingClaws.length,
            dismissibleCount: engine.getDismissibleCards().length
        };
    }

    window.addEventListener('resize', syncLiveOverlayGeometry);

    window.BoarNotif = {
        notify,
        isEnabled: () => cfg.enabled,
        isDraggingCard: () => activeCardDragCount > 0,
        dismissTopCard,
        getConfig: () => Object.assign({}, cfg),
        onEnterView,
        onLeaveView,
        getDebugState: () => Object.assign(snapshotEngineDebug(liveEngine), {
            isDraggingCard: activeCardDragCount > 0,
            preview: snapshotEngineDebug(previewEngine),
            cfg: Object.assign({}, cfg)
        })
    };
})();
