// AcornTrade｜手機版專屬小山豬極簡線條彈出通知引擎＋客製設定頁（電腦版不啟用）
// 移植自「新版畫面設計.html」單隻小山豬跨區接力與連發狀態機，支援 9 款原創動畫分鏡、3 種連發銜接策略與色號／停留／倍速客製。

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

    const STYLES = [
        { id: 'folded-note',    num: '01', name: '輕推摺信', group: 'core',     badge: 'NOTE',   icon: 'mail',       desc: '小山豬小步輕推摺疊紙信滑落展開，最溫和日常的極簡動態。',           action: 'nudge',       objX: 250, objY: 82, sampleTitle: '設定已儲存',     sampleSub: '目前偏好已同步更新完成' },
        { id: 'meteor-boop',    num: '02', name: '蓄力頭槌', group: 'core',     badge: 'PING',   icon: 'spark',      desc: '微蹲蓄力後一記俐落頭槌撞擊星芒，搭配四角瞄準框與中心倒數條。',       action: 'headbutt',    objX: 228, objY: 84, sampleTitle: '即時提醒通知',   sampleSub: '市場價格波動已達設定條件' },
        { id: 'dewdrop-pounce', num: '03', name: '踩踏水墨', group: 'core',     badge: 'SYNC',   icon: 'drop',       desc: '輕巧躍起踩踏水滴濺開微瀾，右側圓形倒數環搭配俐落細框展開。',         action: 'pounce',      objX: 256, objY: 88, sampleTitle: '資料已自動保存', sampleSub: '本機帳本紀錄更新完畢' },
        { id: 'pendulum-flick', num: '04', name: '懸線輕撥', group: 'core',     badge: 'TAG',    icon: 'tag',        desc: '懸垂標籤自頂端擺盪而下，小山豬抬鼻輕撥成雙線懸掛標籤並捲簾收回。',   action: 'scoop_up',    objX: 244, objY: 78, sampleTitle: '標記狀態更新',   sampleSub: '自選標的清單與標籤已整理' },
        { id: 'rolling-pebble', num: '05', name: '滾球展開', group: 'core',     badge: 'DONE',   icon: 'check',      desc: '圓潤鵝卵石滾落邊線，小山豬輕頂翻轉舒展為圓角膠囊卡片。',           action: 'nudge',       objX: 250, objY: 85, sampleTitle: '任務狀態已完成', sampleSub: '所有追蹤項目皆已更新完畢' },
        { id: 'cloud-pull',     num: '06', name: '接收雲端', group: 'scenario', badge: 'SYNC ↓', icon: 'cloud-down', desc: '接收雲端進度／掃碼登入時自動觸發；結束時如靜水微瀾自然下沉收尾。',   action: 'sky_hop',     objX: 252, objY: 62, sampleTitle: '雲端資料已同步', sampleSub: '已擷取最新雲端帳號進度' },
        { id: 'hold-to-cloud',  num: '07', name: '同步雲端', group: 'scenario', badge: 'SYNC ↑', icon: 'cloud-up',   desc: '手動儲存／上傳雲端時自動觸發；蓄力彈射上傳並以菱形封包直衝雲端。',   action: 'hold_launch', objX: 240, objY: 62, sampleTitle: '已上傳備份至雲端', sampleSub: '本機進度與設定已完成備份' },
        { id: 'buy-order',      num: '08', name: '買進成交', group: 'scenario', badge: 'BUY ↗',  icon: 'buy',        desc: '買進成交／送出買單時自動觸發；低頭挑起買進圓章搭配上揚折線。',       action: 'scoop_up',    objX: 246, objY: 85, sampleTitle: '買進委託已成交', sampleSub: 'NVDA · 10 股 · 限價成交' },
        { id: 'sell-order',     num: '09', name: '賣出落袋', group: 'scenario', badge: 'SELL ↘', icon: 'sell',       desc: '賣出成交／送出賣單時自動觸發；雙缺口虛線票據退場俐落撕票落袋。',     action: 'shove',       objX: 254, objY: 84, sampleTitle: '賣出委託已成交', sampleSub: 'NVDA · 10 股 · 已入帳' }
    ];

    const STYLE_MAP = {};
    STYLES.forEach(s => { STYLE_MAP[s.id] = s; });

    const POLICIES = [
        { id: 'combo',   name: '同類聚合 + 頂推', desc: '同事件連發自動合併 ×N 並補滿倒數；不同事件平滑頂推至次層。' },
        { id: 'cascade', name: '頂推擠出（雙層）', desc: '每則獨立進場，舊卡縮放 0.94 淡退滑降至次層，上限 2 格。' },
        { id: 'swap',    name: '無縫接替（單格）', desc: '始終保持 1 格極簡版面，新通知到達瞬間舊卡加速收離讓位。' }
    ];

    // ---------- Math & Easing ----------
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const invLerp = (a, b, t) => clamp01((t - a) / (b - a));
    const lerp = (a, b, u) => a + (b - a) * u;
    const fmt = (n) => Number.isFinite(n) ? n.toFixed(2) : '0';

    const easeOutCubic = (u) => 1 - Math.pow(1 - clamp01(u), 3);
    const easeInCubic = (u) => Math.pow(clamp01(u), 3);
    const easeInOutCubic = (u) => {
        u = clamp01(u);
        return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    };
    const easeOutQuad = (u) => 1 - (1 - clamp01(u)) * (1 - clamp01(u));
    const easeInQuad = (u) => clamp01(u) * clamp01(u);
    const easeOutBack = (u, s = 1.6) => {
        u = clamp01(u);
        return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
    };
    const easeOutExpo = (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(u)));
    const bell = (u) => Math.sin(Math.PI * clamp01(u));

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
            holdSec: Math.round(holdSec * 2) / 2,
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
            inkSub: hexToRgbaStr(cfg.ink || '#FFFFFF', 0.58),
            cardBg: cfg.cardBg || '#0B0B0D'
        };
    }

    // ---------- Exact Parametric Boar SVG Rig ----------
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

        let eyeMarkup = '';
        if (eyeMode === 'happy') {
            eyeMarkup = `<path d="M ${fmt(ex - 4.2)} ${fmt(ey + 1.4)} Q ${fmt(ex)} ${fmt(ey - 4.0)} ${fmt(ex + 4.2)} ${fmt(ey + 1.4)}" fill="none" stroke="${inkColor}" stroke-width="3.9" stroke-linecap="round" />`;
        } else if (eyeMode === 'focused') {
            eyeMarkup = `<path d="M ${fmt(ex - 3.8)} ${fmt(ey - 0.8)} L ${fmt(ex + 3.2)} ${fmt(ey + 1.1)}" fill="none" stroke="${inkColor}" stroke-width="4.2" stroke-linecap="round" />`;
        } else if (blink > 0.02) {
            const rx = 3.2 * (1 + blink * 0.22);
            const ry = Math.max(0.45, 3.2 * (1 - blink * 0.88));
            eyeMarkup = `<ellipse cx="${fmt(ex)}" cy="${fmt(ey)}" rx="${fmt(rx)}" ry="${fmt(ry)}" fill="${inkColor}" />`;
        } else {
            eyeMarkup = `<circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="3.2" fill="${inkColor}" />`;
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

    // ---------- Minimalist Line-Art VFX Primitives ----------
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

    function vfxDustCurl(x, y, u, ink, dir = 1) {
        if (u <= 0 || u >= 1) return '';
        const dx = dir * lerp(0, 14, easeOutCubic(u));
        const dy = -lerp(0, 6, easeOutQuad(u));
        const op = bell(u) * 0.62;
        const s = lerp(0.6, 1.15, u);
        return `<path d="M ${fmt(x + dx)} ${fmt(y + dy)} q ${fmt(dir * 4 * s)} ${fmt(-3.5 * s)} ${fmt(dir * 7 * s)} ${fmt(0.5 * s)}" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" opacity="${fmt(op)}" />`;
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

    function renderCardSVG(c, theme, idPrefix) {
        const { ink, inkSub, cardBg } = theme;
        const cx = 187.5;
        const h = 68;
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
                    [{ delay: 0.0, maxRx: 120, maxRy: 10.5, sw: 1.25, op: 0.72 }, { delay: 0.18, maxRx: 78, maxRy: 6.8, sw: 1.0, op: 0.50 }].forEach(rp => {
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
                const py = lerp(cy + 6, 44, easeInCubic(lu));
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
                const ew = lerp(w, 26, exU);
                const eh = lerp(h, 26, exU);
                const eOp = (1 - easeInQuad(invLerp(0.55, 1.0, u))) * c.opacity;
                const ringR = lerp(8, 34, easeOutCubic(invLerp(0.35, 1.0, u)));
                const ringOp = (1 - easeOutQuad(invLerp(0.35, 1.0, u))) * 0.65 * c.opacity;
                return `<g>
                    <rect x="${fmt(cx - ew / 2)}" y="${fmt(cy - eh / 2)}" width="${fmt(ew)}" height="${fmt(eh)}" rx="${fmt(lerp(11, 13, exU))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" opacity="${fmt(eOp)}" />
                    ${u > 0.35 ? `<circle cx="${cx}" cy="${fmt(cy)}" r="${fmt(ringR)}" fill="none" stroke="${ink}" stroke-width="1.15" opacity="${fmt(ringOp)}" />` : ''}
                </g>`;
            }
            if (c.variantId === 'pendulum-flick') {
                const rollU = easeInCubic(invLerp(0.14, 1.0, u));
                const py = lerp(y, 96, rollU);
                const ph = lerp(h, 4, rollU);
                const pOp = (1 - easeInQuad(invLerp(0.68, 1.0, u))) * c.opacity;
                const px = 117, pw = 236;
                return `<g opacity="${fmt(pOp)}">
                    <line x1="${px + 28}" y1="96" x2="${px + 28}" y2="${fmt(py)}" stroke="${ink}" stroke-width="1.05" opacity="0.55" />
                    <line x1="${px + pw - 28}" y1="96" x2="${px + pw - 28}" y2="${fmt(py)}" stroke="${ink}" stroke-width="1.05" opacity="0.55" />
                    <rect x="${px}" y="${fmt(py)}" width="${pw}" height="${fmt(ph)}" rx="${fmt(lerp(11, 2, rollU))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                </g>`;
            }
            if (c.variantId === 'rolling-pebble') {
                const exU = easeInOutCubic(invLerp(0.08, 0.72, u));
                const rollOut = easeInCubic(invLerp(0.56, 1.0, u));
                const ew = lerp(w, 22, exU);
                const eh = lerp(h, 22, exU);
                const exX = lerp(cx, 398, rollOut);
                const eOp = (1 - easeInQuad(invLerp(0.70, 1.0, u))) * c.opacity;
                return `<g transform="translate(${fmt(exX)}, ${fmt(cy)}) rotate(${fmt(rollOut * 240)})" opacity="${fmt(eOp)}">
                    <rect x="${fmt(-ew / 2)}" y="${fmt(-eh / 2)}" width="${fmt(ew)}" height="${fmt(eh)}" rx="${fmt(lerp(26, 11, exU))}" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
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
        const cardX = isPendulum ? 117 : x;
        const cardW = isPendulum ? 236 : w;
        const cardCx = cardX + cardW / 2;
        const rx = c.variantId === 'rolling-pebble' ? 26 : (isDewdrop ? 6 : (c.variantId === 'sell-order' ? 10 : 13));
        const comboPill = c.comboCount > 1
            ? `<g>
                <rect x="${fmt(cardX + (isPendulum ? 156 : 178))}" y="${fmt(cy - 17)}" width="28" height="16" rx="5" fill="${ink}" opacity="0.92" />
                <text x="${fmt(cardX + (isPendulum ? 170 : 192))}" y="${fmt(cy - 5.5)}" fill="${cardBg}" font-size="10" font-family="ui-monospace, SFMono-Regular, monospace" font-weight="700" text-anchor="middle">×${c.comboCount}</text>
              </g>`
            : '';
        const progW = (cardW - 32) * holdRemain;
        const progY = c.variantId === 'cloud-pull' ? y + 0.5 : y + h - 0.5;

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
                <line x1="${cardX + 28}" y1="${fmt(wireTop)}" x2="${cardX + 28}" y2="${fmt(y + 6)}" stroke="${ink}" stroke-width="1" opacity="0.48" />
                <line x1="${cardX + cardW - 28}" y1="${fmt(wireTop)}" x2="${cardX + cardW - 28}" y2="${fmt(y + 6)}" stroke="${ink}" stroke-width="1" opacity="0.48" />
                <rect x="${cardX}" y="${fmt(y)}" width="${cardW}" height="${h}" rx="11" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                <circle cx="${cardX + 28}" cy="${fmt(y + 8)}" r="2" fill="none" stroke="${ink}" stroke-width="1" opacity="0.55" />
                <circle cx="${cardX + cardW - 28}" cy="${fmt(y + 8)}" r="2" fill="none" stroke="${ink}" stroke-width="1" opacity="0.55" />
                <line x1="${cardX + cardW - 11}" y1="${fmt(y + 12)}" x2="${cardX + cardW - 11}" y2="${fmt(y + h - 12)}" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" opacity="0.16" />
                ${holdRemain > 0 ? `<line x1="${cardX + cardW - 11}" y1="${fmt(y + 12 + (h - 24 - vBarH))}" x2="${cardX + cardW - 11}" y2="${fmt(y + h - 12)}" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" />` : ''}
            `;
        } else if (isMeteor) {
            const halfProg = ((w - 40) * holdRemain) * 0.5;
            shapeSVG = `
                <g fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round" opacity="0.62">
                    <path d="M ${fmt(x - 4)} ${fmt(y + 6)} L ${fmt(x - 4)} ${fmt(y - 4)} L ${fmt(x + 6)} ${fmt(y - 4)}" />
                    <path d="M ${fmt(x + w - 6)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y - 4)} L ${fmt(x + w + 4)} ${fmt(y + 6)}" />
                    <path d="M ${fmt(x - 4)} ${fmt(y + h - 6)} L ${fmt(x - 4)} ${fmt(y + h + 4)} L ${fmt(x + 6)} ${fmt(y + h + 4)}" />
                    <path d="M ${fmt(x + w - 6)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h + 4)} L ${fmt(x + w + 4)} ${fmt(y + h - 6)}" />
                </g>
                <rect x="${fmt(x)}" y="${fmt(y)}" width="${w}" height="${h}" rx="11" fill="${cardBg}" stroke="${ink}" stroke-width="1.35" />
                ${holdRemain > 0 ? `<line x1="${fmt(cx - halfProg)}" y1="${fmt(y + 0.5)}" x2="${fmt(cx + halfProg)}" y2="${fmt(y + 0.5)}" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" />` : ''}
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
        const maxTitleW = c.comboCount > 1 ? 12.5 : (isPendulum ? 13.5 : (c.variantId === 'sell-order' ? 17.5 : 21));
        const maxSubW = isPendulum ? 19 : (c.variantId === 'sell-order' ? 25 : 28);
        const titleSafe = escapeXml(truncateDisplayText(c.title, maxTitleW));
        const subSafe = escapeXml(truncateDisplayText(c.sub, maxSubW));
        const textLeft = isDewdrop ? (x + 34) : (isPendulum ? (cardX + 44) : (cardX + 56));
        const iconMarkup = isDewdrop ? '' : notifIconSVG(c.icon, cardX + (isPendulum ? 24 : 30), cy + (isPendulum ? 2 : 0), ink, isPendulum ? 0.86 : 0.96, 0.94);

        return `${slotConnector}
            <g transform="translate(${cardCx}, ${fmt(cy + dyEnter)}) scale(${fmt(scTotal)}) translate(${-cardCx}, ${fmt(-cy)})" opacity="${fmt(c.opacity * enterOp)}">
                ${shapeSVG}
                <g opacity="${fmt(textOp)}">
                    ${iconMarkup}
                    <text x="${fmt(textLeft)}" y="${fmt(cy - 5 + (isPendulum ? 3 : 0))}" fill="${ink}" font-size="${isPendulum ? '12.8' : '13.5'}" font-weight="600" letter-spacing="0.2">${titleSafe}</text>
                    ${comboPill}
                    <text x="${fmt(textLeft)}" y="${fmt(cy + 13 + (isPendulum ? 2 : 0))}" fill="${inkSub}" font-size="${isPendulum ? '10.8' : '11.4'}">${subSafe}</text>
                </g>
            </g>`;
    }

    // ---------- Reusable Burst Engine Factory (used by BOTH Live Overlay & Settings Studio Preview) ----------
    function createEngine(isLive) {
        const eng = {
            isLive: !!isLive,
            clock: 0,
            nextId: 1,
            comboStreak: 0,
            comboDecayTimer: 0,
            queue: [],
            vfxList: [],
            flyers: [],
            cards: [],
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
                rig: {},
                stateAge: 0,
                stateDur: 0.3,
                startX: HEADER_HOME_X,
                targetX: HEADER_HOME_X,
                activeJob: null
            }
        };

        function addVfx(type, x, y, dur = 0.28, extra = {}) {
            eng.vfxList.push({ type, x, y, age: 0, dur, extra });
        }

        function startNextJob() {
            const b = eng.boar;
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
                b.stateDur = 0.36;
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
            const { variantId, style, title, sub } = job;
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
                const match = eng.cards.find(c => c.slot === 0 && c.phase !== 'exit' && c.variantId === variantId);
                if (match) {
                    match.comboCount++;
                    match.holdElapsed = 0;
                    match.holdLimit = cfg.holdSec;
                    match.pulseAge = 0;
                    match.title = title;
                    match.sub = sub || `已連續觸發 ${match.comboCount} 次`;
                    addVfx('card_ripple', 187.5, match.y + 34, 0.38, {});
                    return;
                }
            }

            if (policy === 'cascade' || policy === 'combo') {
                const activeCards = eng.cards.filter(c => c.phase !== 'exit');
                activeCards.sort((a, b) => a.slot - b.slot);
                for (const c of activeCards) {
                    c.slot += 1;
                    if (c.slot === 1) {
                        c.holdLimit = Math.min(c.holdLimit, c.holdElapsed + 1.15);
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
                pulseAge: 1.0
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

        function trigger(variantId, title, sub) {
            const style = STYLE_MAP[variantId] || STYLE_MAP['folded-note'];
            const id = eng.nextId++;
            const waitingCount = eng.queue.length + (eng.boar.activeJob ? 1 : 0);
            const offsetX = -Math.min(waitingCount, 3) * 18;
            const objX = clamp(style.objX + offsetX, 176, 260);
            const targetX = variantId === 'hold-to-cloud' ? clamp(eng.boar.x, 264, HEADER_HOME_X) : clamp(objX + 26, 204, 294);
            const job = {
                id,
                variantId: style.id,
                style,
                title: title || style.sampleTitle,
                sub: sub || style.sampleSub,
                objX,
                objY: style.objY,
                targetX,
                dropAge: 0,
                dropDur: variantId === 'hold-to-cloud' ? 0.01 : 0.24,
                hit: false
            };

            eng.queue.push(job);
            eng.comboStreak++;
            eng.comboDecayTimer = 2.6;
            eng.idleReturnTimer = 0;

            for (const c of eng.cards) {
                if (c.phase === 'exit') c.exitSpeed = Math.max(c.exitSpeed, 1.85);
            }

            if (eng.isLive) {
                if (eng.relayState === 'inactive') {
                    const dashEl = document.getElementById('view-dashboard');
                    const onDashWithScene = !!(dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene'));
                    const sceneActive = onDashWithScene && !!(window.BoarScene && typeof window.BoarScene.isInScene === 'function' && window.BoarScene.isInScene());
                    if (sceneActive && typeof window.BoarScene.dashOutForNotification === 'function') {
                        eng.cameFromScene = true;
                        eng.relayState = 'waiting_scene_exit';
                        eng.relayTimer = 0;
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
                        // 小山豬已在頂端列待機（非主頁，或在主頁被召回於頂端列）：直接原地無縫接棒，不瞬移、不從畫面外重跑進來
                        eng.cameFromScene = false;
                        eng.relayState = 'header';
                        let liveHomeX = HEADER_HOME_X;
                        const headerSvg = document.getElementById('mobile-header-boar-svg');
                        if (headerSvg && window.innerWidth > 0) {
                            const r = headerSvg.getBoundingClientRect();
                            if (r && r.width > 0) {
                                liveHomeX = clamp(((r.left + r.width * 0.5) / window.innerWidth) * 375, 300, 355);
                            }
                        }
                        eng.boar.x = liveHomeX;
                        eng.boar.y = HEADER_BOAR_Y;
                        eng.boar.flipX = 1;
                        eng.boar.mode = 'idle';
                        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.setNotifTakingOver === 'function') {
                            window.MobileHeaderBoar.setNotifTakingOver(true);
                        }
                    }
                } else if (eng.relayState === 'exiting_header') {
                    // 途中急煞折返接力！
                    eng.relayState = 'entering_header';
                    eng.relayTimer = 0;
                    eng.relayDur = 0.20;
                    eng.boar.flipX = 1;
                    return;
                } else if (eng.relayState === 'waiting_scene_exit' || eng.relayState === 'entering_header') {
                    return;
                }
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

        function step(dtRaw) {
            const sDt = dtRaw * cfg.speed;
            eng.clock += sDt;

            if (eng.comboDecayTimer > 0) {
                eng.comboDecayTimer -= sDt;
                if (eng.comboDecayTimer <= 0) eng.comboStreak = 0;
            }

            for (const q of eng.queue) q.dropAge = Math.min(q.dropDur, q.dropAge + sDt);
            if (eng.boar.activeJob && !eng.boar.activeJob.hit) {
                eng.boar.activeJob.dropAge = Math.min(eng.boar.activeJob.dropDur, eng.boar.activeJob.dropAge + sDt);
            }

            for (const fx of eng.vfxList) fx.age += sDt;
            eng.vfxList = eng.vfxList.filter(fx => fx.age < fx.dur);

            const remainFlyers = [];
            for (const fl of eng.flyers) {
                fl.age += sDt;
                if (fl.age >= fl.dur) spawnOrMergeCard(fl.job);
                else remainFlyers.push(fl);
            }
            eng.flyers = remainFlyers;

            const remainCards = [];
            for (const c of eng.cards) {
                const targetY = c.slot === 0 ? 112 : 196;
                const targetScale = c.slot === 0 ? 1.0 : 0.94;
                const targetOp = c.slot === 0 ? 1.0 : 0.50;
                const k = 1 - Math.exp(-13 * sDt);
                c.y = lerp(c.y, targetY, k);
                c.scale = lerp(c.scale, targetScale, k);
                c.opacity = lerp(c.opacity, targetOp, k);
                if (c.pulseAge < 1) c.pulseAge = Math.min(1, c.pulseAge + sDt / 0.34);

                if (c.phase === 'enter') {
                    c.enterAge += sDt;
                    if (c.enterAge >= c.enterDur) c.phase = 'hold';
                    remainCards.push(c);
                } else if (c.phase === 'hold') {
                    c.holdElapsed += sDt;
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

            const b = eng.boar;
            b.rig = { headPitch: 0, snoutWiggle: 0, frontLegX: 0, frontLegY: 0, backLegX: 0, backLegY: 0, bellyLift: 0, backArch: 0, rumpShift: 0, eyeLookX: 0, eyeLookY: 0, eyeMode: 'normal', blinkAmt: 0 };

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
                    startNextJob();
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

            b.stateAge += sDt;
            b.y = HEADER_BOAR_Y;
            b.scaleX = 1;
            b.scaleY = 1;
            b.rot = 0;

            if (b.mode === 'idle') {
                b.x = HEADER_HOME_X;
                b.flipX = 1;
                b.rig.backArch = Math.sin(eng.clock * 2.1) * 0.45;
                b.rig.blinkAmt = idleBlinkAt(eng.clock % 3.6, 2.2, 0.18);

                if (eng.isLive && eng.queue.length === 0 && eng.flyers.length === 0 && eng.cards.length === 0 && eng.vfxList.length === 0) {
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
                        // 原本從互動區來但關閉自動返回互動區時，讓小山豬平順交棒給頂端列停駐待機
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
                        // 原本就停駐在頂端列（包含在主頁頂端長按儲存或在非主頁觸發通知）→ 結束後原地留在頂端列，不返回互動區也絕不雙重出現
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

            if (showBoar && eng.comboStreak >= 2 && b.mode !== 'idle') {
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
                else if (fx.type === 'card_ripple') {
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
            const cardsMarkup = sortedCards.map(c => renderCardSVG(c, theme, idPrefix)).join('');
            const boarMarkup = showBoar ? buildBoarSVG(b, b.rig, ink, 1) : '';

            let chrome = '';
            if (includePreviewChrome) {
                chrome = `
                    <rect x="0" y="44" width="375" height="240" fill="#040406" />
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

            return `${chrome}${vfx}${objs}${cardsMarkup}${boarMarkup}`;
        }

        function isIdleAndEmpty() {
            return eng.relayState === 'inactive' && eng.queue.length === 0 && eng.flyers.length === 0 && eng.cards.length === 0 && eng.vfxList.length === 0;
        }

        function reset() {
            eng.queue = [];
            eng.vfxList = [];
            eng.flyers = [];
            eng.cards = [];
            eng.comboStreak = 0;
            eng.comboDecayTimer = 0;
            eng.boar.mode = 'idle';
            eng.boar.x = HEADER_HOME_X;
            eng.boar.y = HEADER_BOAR_Y;
            eng.boar.flipX = 1;
            eng.boar.activeJob = null;
            eng.relayState = eng.isLive ? 'inactive' : 'header';
            eng.cameFromScene = false;
            eng.idleReturnTimer = 0;
        }

        return { eng, trigger, step, renderSVGInner, isIdleAndEmpty, reset };
    }

    // ---------- Live Mobile Header Overlay Controller ----------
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
        return { variantId, title, sub };
    }

    function notify(msg, type, valueText, opts) {
        if (window.innerWidth > 768 || !cfg.enabled || !liveOverlay) return false;
        const { variantId, title, sub } = resolveVariantAndCopy(msg, type, valueText, opts);
        syncLiveOverlayGeometry();
        liveEngine.trigger(variantId, title, sub);
        ensureLiveLoop();
        return true;
    }

    // ---------- Mobile Settings Customization Page (#view-boar-notif) ----------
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

    function triggerPreviewSample(styleId) {
        const s = STYLE_MAP[styleId] || STYLE_MAP[cfg.defaultStyle];
        previewSelectedId = s.id;
        previewEngine.trigger(s.id, s.sampleTitle, s.sampleSub);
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

        document.querySelectorAll('.bn-style-chip.core-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.styleId === cfg.defaultStyle);
        });
        document.querySelectorAll('.bn-style-chip.scenario-chip').forEach(btn => {
            btn.classList.toggle('previewing', btn.dataset.styleId === previewSelectedId);
        });
        document.querySelectorAll('.bn-policy-card').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.policyId === cfg.policy);
        });
        document.querySelectorAll('.bn-speed-btn').forEach(btn => {
            btn.classList.toggle('active', Math.abs(parseFloat(btn.dataset.speed) - cfg.speed) < 0.01);
        });
        document.querySelectorAll('.bn-ink-swatch').forEach(btn => {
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

        coreGrid.innerHTML = STYLES.filter(s => s.group === 'core').map(s => `
            <button type="button" class="bn-style-chip core-chip" data-style-id="${s.id}">
                <span class="bn-chip-num">${s.num}</span>
                <span class="bn-chip-name">${s.name}</span>
            </button>
        `).join('');

        scenarioGrid.innerHTML = STYLES.filter(s => s.group === 'scenario').map(s => `
            <button type="button" class="bn-style-chip scenario-chip" data-style-id="${s.id}">
                <span class="bn-chip-num">${s.num} · ${s.badge}</span>
                <span class="bn-chip-name">${s.name}</span>
            </button>
        `).join('');

        policyGrid.innerHTML = POLICIES.map(p => `
            <button type="button" class="bn-policy-card" data-policy-id="${p.id}">
                <div class="bn-policy-title">${p.name}</div>
                <div class="bn-policy-desc">${p.desc}</div>
            </button>
        `).join('');

        if (inkPresetsEl) {
            inkPresetsEl.innerHTML = INK_PRESETS.map(hex => `
                <button type="button" class="bn-ink-swatch" data-hex="${hex}" style="background:${hex};" title="${hex}" aria-label="${hex}"></button>
            `).join('');
            inkPresetsEl.querySelectorAll('.bn-ink-swatch').forEach(btn => {
                btn.addEventListener('click', () => {
                    cfg.ink = btn.dataset.hex;
                    saveCfg();
                    updateSettingsPageMeta();
                });
            });
        }

        coreGrid.querySelectorAll('.bn-style-chip.core-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const sid = btn.dataset.styleId;
                if (!CORE_STYLE_IDS.includes(sid)) return;
                cfg.defaultStyle = sid;
                saveCfg();
                triggerPreviewSample(cfg.defaultStyle);
            });
        });

        scenarioGrid.querySelectorAll('.bn-style-chip.scenario-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                // 四大情境為固定事件自動觸發，點擊僅預覽不覆蓋一般通知的五選一設定
                triggerPreviewSample(btn.dataset.styleId);
            });
        });

        document.querySelectorAll('.bn-policy-card').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.policy = btn.dataset.policyId;
                saveCfg();
                updateSettingsPageMeta();
                triggerPreviewSample(previewSelectedId || cfg.defaultStyle);
            });
        });

        document.querySelectorAll('.bn-speed-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.speed = clamp(parseFloat(btn.dataset.speed) || 1.0, 0.5, 1.5);
                saveCfg();
                updateSettingsPageMeta();
                triggerPreviewSample(previewSelectedId || cfg.defaultStyle);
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
            testPreviewBtn.addEventListener('click', () => triggerPreviewSample(previewSelectedId || cfg.defaultStyle));
        }

        const testBurstBtn = document.getElementById('bn-btn-preview-burst');
        if (testBurstBtn) {
            testBurstBtn.addEventListener('click', () => {
                triggerPreviewSample('buy-order');
                setTimeout(() => { if (previewVisible) triggerPreviewSample('buy-order'); }, 520);
                setTimeout(() => { if (previewVisible) triggerPreviewSample('sell-order'); }, 1080);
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
                triggerPreviewSample(cfg.defaultStyle);
            });
        }
    }

    function onEnterView() {
        buildSettingsPageOnce();
        previewVisible = true;
        previewEngine.reset();
        updateSettingsPageMeta();
        ensurePreviewLoop();
        setTimeout(() => {
            if (previewVisible) triggerPreviewSample(cfg.defaultStyle);
        }, 160);
    }

    function onLeaveView() {
        previewVisible = false;
        if (previewRafId !== null) {
            cancelAnimationFrame(previewRafId);
            previewRafId = null;
        }
    }

    window.addEventListener('resize', syncLiveOverlayGeometry);

    window.BoarNotif = {
        notify,
        isEnabled: () => cfg.enabled,
        getConfig: () => Object.assign({}, cfg),
        onEnterView,
        onLeaveView,
        getDebugState: () => ({
            relayState: liveEngine.eng.relayState,
            cardsCount: liveEngine.eng.cards.length,
            queueLen: liveEngine.eng.queue.length,
            cfg: Object.assign({}, cfg)
        })
    };
})();
