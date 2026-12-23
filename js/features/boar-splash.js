// AcornTrade｜手機版專屬啟動動畫（01~08 正式款式、大小與色號自訂、進退場與頁面浮現過渡、獨立設定預覽頁）
// 電腦版（>768px）完全不啟用啟動遮罩、不套用頁面隱藏過渡、不顯示設定入口與選擇頁。

(function () {
    const STORAGE_KEY = 'acorn_mobile_splash_cfg';
    const WAIT_CLOUD_SETTING_KEY = 'SETTING_MOBILE_SPLASH_WAIT_CLOUD';
    const BOOT_ANIM_DELAY_MS = 150;
    const DEFAULT_CFG = {
        code: '01',
        size: 85,
        fg: '#FFFFFF',
        bg: '#000000'
    };
    const SIZE_MIN = 24;
    const SIZE_MAX = 120;
    const FG_PRESETS = ['#FFFFFF', '#00D4FF', '#00FFAA', '#FFD166', '#FF4560', '#C4B5FD'];

    const HEAD_D = 'M 12.0 41.4 C 15.2 25.5, 25.8 18.2, 39.5 18.2 C 51.5 18.2, 60.2 25.5, 62.2 36.2';
    const BODY_D = 'M 26.6 54.8 C 27.8 49.0, 23.8 43.5, 18.2 43.5 C 13.6 43.5, 10.6 46.4, 10.6 50.8 C 10.6 61.5, 20.8 67.6, 33.0 67.6 C 42.5 67.6, 48.0 63.8, 51.2 58.8 C 53.12 55.8, 54.6 53.5, 56.6 53.5 C 58.6 53.5, 59.8 55.0, 59.4 56.8 C 57.7 64.4, 40.5 72.0, 38.5 82.8 C 45.8 82.5, 51.5 69.8, 62.5 69.8 C 71.5 69.8, 73.0 82.8, 78.0 82.8 C 83.2 82.8, 90.0 71.0, 90.0 56.5 C 90.0 36.0, 75.5 24.2, 57.0 24.2 C 52.0 24.2, 47.5 24.8, 44.0 25.6';

    const STYLES = [
        {
            id: 0,
            code: '01',
            short: '山嵐呼吸',
            title: '山嵐晨霧呼吸',
            introMs: 1250,
            desc: '由中段雙向對稱舒展線條；尚未載入完成時無縫轉入胸腔微幅呼吸、柔光漣漪擴散與自然慢眨眼。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="山嵐晨霧呼吸">
                    <circle class="s1-intro-ring" cx="50.3" cy="51" r="42" fill="none" stroke="${c.gray}" stroke-width="1.1" />
                    <circle class="s1-wait-ring" cx="50.3" cy="51" r="42" fill="none" stroke="${c.gray}" stroke-width="0.95" />
                    <g class="s1-wait-breath">
                        <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                            <path class="s1-head" d="${HEAD_D}" />
                            <path class="s1-body" d="${BODY_D}" />
                        </g>
                        <g class="s1-eye-wait">
                            <circle class="s1-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 1,
            code: '02',
            short: '靈動踏步',
            title: '靈動踏步',
            introMs: 1420,
            desc: '起跳前眼神先向左上凝視，滯空與落地時頭頂弧線具 35ms 柔軟跟隨緩衝；等待載入時「輕踏兩小跳 → 留白停頓眨眼」，靈動而不躁動。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="靈動踏步">
                    <g class="s2-sh-wait">
                        <ellipse class="s2-sh-in" cx="58" cy="87.8" rx="22" ry="2.4" fill="${c.gray}" />
                    </g>
                    <g class="s2-rig-wait">
                        <g class="s2-rig-in">
                            <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                                <g class="s2-head-wait"><g class="s2-head-follow"><path class="s2-head" d="${HEAD_D}" /></g></g>
                                <path class="s2-body" d="${BODY_D}" />
                            </g>
                            <g class="s2-eye-wait">
                                <circle class="s2-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                            </g>
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 2,
            code: '03',
            short: '幾何圓章',
            title: '幾何圓章',
            introMs: 1280,
            desc: '完整留白比例搭配極細製圖輔助弧線，豬鼻與雙蹄全程完整無缺；等待載入時外環浮現指針圓弧平順巡航。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="幾何圓章">
                    <circle class="s3-outer-ring" cx="50.3" cy="50.5" r="54" fill="none" stroke="${c.gray}" stroke-width="0.95" />
                    <circle class="s3-guide-arc" cx="57.5" cy="56" r="32" fill="none" stroke="${c.gray}" stroke-width="0.8" stroke-dasharray="3 3" />
                    <circle class="s3-orbit-bezel" cx="50.3" cy="50.5" r="54" fill="none" stroke="${c.hiGray}" stroke-width="1.5" stroke-linecap="round" />
                    <g class="s3-boar-scale">
                        <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                            <path class="s3-head" d="${HEAD_D}" />
                            <path class="s3-body" d="${BODY_D}" />
                        </g>
                        <g class="s3-eye-wait">
                            <circle class="s3-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 3,
            code: '04',
            short: '浮島懸浮',
            title: '浮島無重力懸浮',
            introMs: 1200,
            desc: '筆觸描繪同時輕盈上浮，底部凝聚柔和投影；等待載入時無重力上下緩慢漂浮，投影隨高度反向呼吸。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="浮島無重力懸浮">
                    <g class="s4-sh-wait">
                        <ellipse class="s4-sh-in" cx="56" cy="91" rx="20" ry="2.4" fill="${c.gray}" />
                    </g>
                    <g class="s4-hover-wait">
                        <g class="s4-rise-in">
                            <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                                <path class="s4-head" d="${HEAD_D}" />
                                <path class="s4-body" d="${BODY_D}" />
                            </g>
                            <g class="s4-eye-wait">
                                <circle class="s4-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                            </g>
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 4,
            code: '05',
            short: '好奇探頭',
            title: '好奇探頭微嗅',
            introMs: 1220,
            desc: '以後蹄為軸輕巧前傾探頭成形；等待載入時小山豬微微抬鼻嗅聞兩下，鼻端浮現極簡雙弧氣息並伴隨眨眼。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="好奇探頭微嗅">
                    <g fill="none" stroke="${c.gray}" stroke-width="2.0" stroke-linecap="round">
                        <path class="s5-puff-1" d="M 4.2 46.8 Q 1.0 50.5 3.8 54.2" />
                        <path class="s5-puff-2" d="M 1.2 48.0 Q -1.5 50.8 1.0 53.6" />
                    </g>
                    <g class="s5-sniff-wait">
                        <g class="s5-peek-in">
                            <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                                <path class="s5-head" d="${HEAD_D}" />
                                <path class="s5-body" d="${BODY_D}" />
                            </g>
                            <g class="s5-eye-wait">
                                <circle class="s5-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                            </g>
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 5,
            code: '06',
            short: '山徑步履',
            title: '山徑步履前行',
            introMs: 1180,
            desc: '進場於雙蹄下延伸極細地平線；等待載入時小山豬朝左穩健小步前行，腳下節點向後流動傳遞進度感。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="山徑步履前行">
                    <line class="s6-trail-base" x1="25" y1="87.2" x2="89" y2="87.2" stroke="${c.gray}" stroke-width="1.4" stroke-linecap="round" />
                    <line class="s6-trail-ticks" x1="27" y1="87.2" x2="87" y2="87.2" stroke="${c.hiGray}" stroke-width="1.6" stroke-linecap="round" />
                    <g class="s6-stride-wait">
                        <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                            <path class="s6-head" d="${HEAD_D}" />
                            <path class="s6-body" d="${BODY_D}" />
                        </g>
                        <g class="s6-eye-wait">
                            <circle class="s6-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                        </g>
                    </g>
                </svg>`
        },
        {
            id: 6,
            code: '07',
            short: '極簡星軌',
            title: '極簡雙弧星軌',
            introMs: 1200,
            desc: '保留充足留白，對稱雙圓弧括號隨主體描繪旋入定位；等待載入時雙弧化為平順星軌環繞旋轉。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="極簡雙弧星軌">
                    <g class="s7-orbit-wait">
                        <circle class="s7-brackets-in" cx="50.3" cy="50.5" r="54" fill="none" stroke="${c.gray}" stroke-width="1.35" stroke-linecap="round" />
                    </g>
                    <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                        <path class="s7-head" d="${HEAD_D}" />
                        <path class="s7-body" d="${BODY_D}" />
                    </g>
                    <g class="s7-eye-wait">
                        <circle class="s7-eye-in" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                    </g>
                </svg>`
        },
        {
            id: 7,
            code: '08',
            short: '層次微光',
            title: '純粹筆觸微光脈動',
            introMs: 1150,
            desc: '零額外裝飾線，純以原始三筆元件微距錯位收合進場；等待載入時依「頭弧→主體→眼睛」順序產生明暗呼吸波。',
            renderSvg: (c) => `
                <svg viewBox="-10 -10 120 120" class="bs-svg" role="img" aria-label="純粹筆觸微光脈動">
                    <g class="s8-stage-wait">
                        <g fill="none" stroke="${c.fg}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                            <g class="s8-head-wait"><path class="s8-head" d="${HEAD_D}" /></g>
                            <g class="s8-body-wait"><path class="s8-body" d="${BODY_D}" /></g>
                        </g>
                        <g class="s8-eye-wait">
                            <circle class="s8-eye" cx="36.5" cy="43.0" r="3.2" fill="${c.fg}" />
                        </g>
                    </g>
                </svg>`
        }
    ];

    function normalizeHex(raw, fallback) {
        if (typeof raw !== 'string') return fallback;
        const clean = raw.trim().replace(/^#/, '');
        if (/^[0-9a-fA-F]{3}$/.test(clean)) {
            return ('#' + clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]).toUpperCase();
        }
        if (/^[0-9a-fA-F]{6}$/.test(clean)) {
            return ('#' + clean).toUpperCase();
        }
        return fallback;
    }

    function hexToRgb(hex) {
        const clean = hex.replace('#', '');
        const n = parseInt(clean, 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    function mixRgbToHex(a, b, t) {
        const r = Math.round(a.r * t + b.r * (1 - t));
        const g = Math.round(a.g * t + b.g * (1 - t));
        const bl = Math.round(a.b * t + b.b * (1 - t));
        return '#' + [r, g, bl].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
    }

    function buildPalette(fgHex, bgHex) {
        const fg = normalizeHex(fgHex, DEFAULT_CFG.fg);
        const bg = normalizeHex(bgHex, DEFAULT_CFG.bg);
        const fgRgb = hexToRgb(fg);
        const bgRgb = hexToRgb(bg);
        return {
            fg,
            bg,
            gray: mixRgbToHex(fgRgb, bgRgb, 0.604),
            hiGray: mixRgbToHex(fgRgb, bgRgb, 0.831),
            card: `rgba(${fgRgb.r},${fgRgb.g},${fgRgb.b},0.08)`
        };
    }

    function clampSize(val) {
        const n = Math.round(Number(val));
        if (!isFinite(n)) return DEFAULT_CFG.size;
        return Math.max(SIZE_MIN, Math.min(SIZE_MAX, n));
    }

    function getStyleByCode(code) {
        return STYLES.find((s) => s.code === code) || STYLES[0];
    }

    function getConfig() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return { ...DEFAULT_CFG };
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CFG };
            const style = getStyleByCode(parsed.code);
            return {
                code: style.code,
                size: clampSize(parsed.size !== undefined ? parsed.size : DEFAULT_CFG.size),
                fg: normalizeHex(parsed.fg, DEFAULT_CFG.fg),
                bg: normalizeHex(parsed.bg, DEFAULT_CFG.bg)
            };
        } catch (e) {
            return { ...DEFAULT_CFG };
        }
    }

    function saveConfig(nextPartial) {
        const merged = { ...getConfig(), ...(nextPartial || {}) };
        merged.code = getStyleByCode(merged.code).code;
        merged.size = clampSize(merged.size);
        merged.fg = normalizeHex(merged.fg, DEFAULT_CFG.fg);
        merged.bg = normalizeHex(merged.bg, DEFAULT_CFG.bg);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch (e) {}
        refreshSettingsSummary(merged);
        return merged;
    }

    /* ============================================================
       📱 1. 手機版開機啟動動畫（於 <body> 開頭同步掛載，電腦版完全跳過）
       ============================================================ */
    let bootActive = false;
    let bootFinishing = false;
    let bootStartedAt = 0;
    let bootIntroMs = STYLES[0].introMs;
    let bootAnimDelayTimer = null;
    let bootFailsafeTimer = null;

    function cleanupBootSplashImmediate() {
        bootActive = false;
        bootFinishing = false;
        if (bootAnimDelayTimer) {
            clearTimeout(bootAnimDelayTimer);
            bootAnimDelayTimer = null;
        }
        if (bootFailsafeTimer) {
            clearTimeout(bootFailsafeTimer);
            bootFailsafeTimer = null;
        }
        if (document.body) {
            document.body.classList.remove('mobile-splash-active', 'mobile-splash-hold', 'mobile-splash-reveal');
        }
        const splashEl = document.getElementById('mobile-boot-splash');
        const logoEl = document.getElementById('mobile-boot-splash-logo');
        if (splashEl) {
            splashEl.classList.remove('is-active', 'is-loaded');
            splashEl.style.display = 'none';
        }
        if (logoEl) {
            logoEl.innerHTML = '';
        }
    }

    function mountBootSplashNow() {
        // 電腦版（>768px）完全無啟動動畫與過渡
        if (window.innerWidth > 768) return;
        const splashEl = document.getElementById('mobile-boot-splash');
        const logoEl = document.getElementById('mobile-boot-splash-logo');
        if (!splashEl || !logoEl || !document.body) return;

        const cfg = getConfig();
        const style = getStyleByCode(cfg.code);
        const palette = buildPalette(cfg.fg, cfg.bg);

        splashEl.style.background = palette.bg;
        splashEl.style.display = '';
        logoEl.style.width = `${cfg.size}px`;
        logoEl.style.height = `${cfg.size}px`;
        logoEl.innerHTML = '';

        document.body.classList.add('mobile-splash-active', 'mobile-splash-hold');
        splashEl.classList.add('is-active');

        bootActive = true;
        bootFinishing = false;
        bootStartedAt = performance.now();
        bootIntroMs = style.introMs + BOOT_ANIM_DELAY_MS;

        // 延遲 0.15 秒再出現載入動畫，先呈現純淨啟動底色待視窗穩定後再開始繪製
        bootAnimDelayTimer = setTimeout(() => {
            bootAnimDelayTimer = null;
            if (!bootActive) return;
            const liveLogoEl = document.getElementById('mobile-boot-splash-logo');
            if (liveLogoEl) {
                liveLogoEl.innerHTML = style.renderSvg(palette);
            }
        }, BOOT_ANIM_DELAY_MS);

        // 安全保護：即使外部報價或網路請求長時間逾時，最多 8.5 秒後必定放行顯示主畫面
        bootFailsafeTimer = setTimeout(() => {
            if (bootActive && !bootFinishing) finishBootSplash();
        }, 8500);
    }

    function finishBootSplash() {
        if (!bootActive || bootFinishing) return;
        if (window.innerWidth > 768) {
            cleanupBootSplashImmediate();
            return;
        }
        bootFinishing = true;
        if (bootFailsafeTimer) {
            clearTimeout(bootFailsafeTimer);
            bootFailsafeTimer = null;
        }

        const elapsed = performance.now() - bootStartedAt;
        const waitMs = Math.max(0, bootIntroMs - elapsed);

        setTimeout(() => {
            if (!bootActive) return;
            if (window.innerWidth > 768) {
                cleanupBootSplashImmediate();
                return;
            }
            // 雙重 rAF + 強制 reflow，確保頁面已先穩定停在 hold 起始狀態，再平滑啟動約 1.5 倍時長的退場與浮現過渡
            requestAnimationFrame(() => requestAnimationFrame(() => {
                if (!bootActive) return;
                const splashEl = document.getElementById('mobile-boot-splash');
                const contentEl = document.getElementById('content-area');
                if (contentEl) void contentEl.offsetHeight;
                if (splashEl) void splashEl.offsetHeight;

                // 過渡動作耗時約為原速 1.5 倍：啟動遮罩 0.63s 柔和放大淡出（scale 1.055），主畫面延遲 0.08s 後以 0.75s 柔順上浮顯現
                if (document.body) {
                    document.body.classList.add('mobile-splash-reveal');
                    document.body.classList.remove('mobile-splash-hold');
                }
                if (splashEl) {
                    splashEl.classList.add('is-loaded');
                }

                setTimeout(() => {
                    cleanupBootSplashImmediate();
                }, 920);
            }));
        }, waitMs);
    }

    function isWaitCloudEnabled() {
        try {
            return localStorage.getItem(WAIT_CLOUD_SETTING_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    // 立即於 <body> 解析開頭同步啟動（手機版）
    mountBootSplashNow();

    /* ============================================================
       🎨 2. 設定頁摘要與獨立「啟動動畫」選擇／調整頁（#view-boar-splash）
       ============================================================ */
    let studioReady = false;
    let activeIdx = 0;
    let isGrid = false;
    let isSlow = false;
    let autoCycle = false;
    let phase = 'intro';
    let phaseTimer = null;
    let cycleTimer = null;
    let introStartAt = 0;

    function clearStudioTimers() {
        if (phaseTimer) { clearTimeout(phaseTimer); phaseTimer = null; }
        if (cycleTimer) { clearTimeout(cycleTimer); cycleTimer = null; }
    }

    // 📱 依使用者實際手機視窗尺寸（window.innerWidth × window.innerHeight）與預覽手機螢幕尺寸的比例等比縮小，
    // 讓預覽手機中的啟動動畫呈現與實際開機畫面一致的視覺佔比
    function getPreviewPhoneMetrics() {
        const realW = Math.max(1, window.innerWidth || 390);
        const realH = Math.max(1, window.innerHeight || 844);
        const stageWrap = document.getElementById('bs-stage-wrap');
        const wrapH = (stageWrap && stageWrap.clientHeight > 0) ? stageWrap.clientHeight : 298;
        const pad = 10; // .bs-phone-frame 左右／上下 padding 各 5px
        const stageH = Math.max(180, wrapH - pad);
        const idealStageW = stageH * (realW / realH);
        const frameW = Math.max(126, Math.min(154, Math.round(idealStageW + pad)));
        const stageW = frameW - pad;
        const scale = Math.min(stageW / realW, stageH / realH);
        return { realW, realH, frameW, stageW, stageH, scale };
    }

    function previewSizePx(realSize) {
        const { scale } = getPreviewPhoneMetrics();
        return Math.max(6, Number((clampSize(realSize) * scale).toFixed(2)));
    }

    function gridPreviewSizePx(realSize) {
        const realW = Math.max(1, window.innerWidth || 390);
        const realH = Math.max(1, window.innerHeight || 844);
        const stageWrap = document.getElementById('bs-stage-wrap');
        const cardEl = stageWrap ? stageWrap.querySelector('.bs-grid-card') : null;
        const wrapW = (stageWrap && stageWrap.clientWidth > 0) ? stageWrap.clientWidth : Math.max(280, realW - 24);
        const wrapH = (stageWrap && stageWrap.clientHeight > 0) ? stageWrap.clientHeight : 298;
        const cardW = (cardEl && cardEl.clientWidth > 0) ? cardEl.clientWidth : (wrapW - 24) / 4;
        const cardH = (cardEl && cardEl.clientHeight > 0) ? cardEl.clientHeight : (wrapH - 8) / 2;
        const scale = Math.min(cardW / realW, cardH / realH);
        return Math.max(8, Number((clampSize(realSize) * scale).toFixed(2)));
    }

    function syncPreviewSizes() {
        const cfg = getConfig();
        const metrics = getPreviewPhoneMetrics();
        const phoneFrame = document.getElementById('bs-phone-frame');
        if (phoneFrame) {
            phoneFrame.style.width = `${metrics.frameW}px`;
        }
        const pLogo = document.getElementById('bs-preview-logo');
        if (pLogo) {
            const pSize = Math.max(6, Number((clampSize(cfg.size) * metrics.scale).toFixed(2)));
            pLogo.style.width = `${pSize}px`;
            pLogo.style.height = `${pSize}px`;
        }
        const stageWrap = document.getElementById('bs-stage-wrap');
        if (stageWrap && isGrid) {
            const gSize = gridPreviewSizePx(cfg.size);
            stageWrap.querySelectorAll('.bs-grid-logo').forEach((el) => {
                el.style.width = `${gSize}px`;
                el.style.height = `${gSize}px`;
            });
        }
    }

    function refreshSettingsSummary(cfgArg) {
        const cfg = cfgArg || getConfig();
        const style = getStyleByCode(cfg.code);
        const summaryEl = document.getElementById('mobile-splash-summary-line');
        if (summaryEl) {
            summaryEl.textContent = `${style.code} ${style.title} · ${cfg.size}px · ${cfg.fg}`;
        }
        const headerPill = document.getElementById('bs-header-pill');
        if (headerPill) {
            headerPill.textContent = `${style.code} ${style.title}`;
        }
    }

    function renderTabs() {
        const tabsEl = document.getElementById('bs-tabs');
        const gridBtn = document.getElementById('bs-grid-btn');
        if (!tabsEl || !gridBtn) return;

        tabsEl.innerHTML = STYLES.map((s, idx) => {
            const active = !isGrid && idx === activeIdx;
            return `<button type="button" data-bs-idx="${idx}" class="bs-tab-btn${active ? ' active' : ''}">${s.code} ${s.short}</button>`;
        }).join('');

        tabsEl.querySelectorAll('[data-bs-idx]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeIdx = Number(btn.dataset.bsIdx) || 0;
                isGrid = false;
                saveConfig({ code: STYLES[activeIdx].code });
                startFreshPlayback();
            });
        });

        gridBtn.textContent = isGrid ? '單機檢視' : '八款並排';
        gridBtn.classList.toggle('active', isGrid);
    }

    function updatePhaseBadge() {
        const el = document.getElementById('bs-phase-badge');
        if (el) {
            if (phase === 'intro') {
                el.innerHTML = '<span class="bs-dot bs-dot-pulse"></span><span>1. 進場播放中</span>';
            } else if (phase === 'waiting') {
                el.innerHTML = '<span class="bs-dot bs-dot-ping"></span><span>2. 等待循環</span>';
            } else {
                el.innerHTML = '<span class="bs-dot bs-dot-muted"></span><span>3. 載入完成 · 已退場</span>';
            }
        }
        const finishBtn = document.getElementById('bs-btn-finish');
        if (finishBtn) {
            finishBtn.textContent = phase === 'loaded' ? '↻ 重新載入預覽' : '✓ 模擬載入完成';
        }
    }

    function scheduleLifecycle() {
        clearStudioTimers();
        if (isGrid) return;
        const viewEl = document.getElementById('view-boar-splash');
        if (viewEl && !viewEl.classList.contains('active')) return;

        const spd = isSlow ? 2 : 1;
        const s = STYLES[activeIdx];
        phase = 'intro';
        introStartAt = performance.now();
        updatePhaseBadge();

        phaseTimer = setTimeout(() => {
            if (phase === 'intro') {
                phase = 'waiting';
                updatePhaseBadge();
                if (autoCycle) {
                    cycleTimer = setTimeout(() => {
                        triggerFinishLoading(true);
                    }, 2600 * spd);
                }
            }
        }, s.introMs * spd);
    }

    function triggerFinishLoading(fromAuto) {
        if (phase === 'loaded') {
            startFreshPlayback();
            return;
        }
        const spd = isSlow ? 2 : 1;
        const s = STYLES[activeIdx];
        const elapsed = performance.now() - introStartAt;
        const remainingIntro = Math.max(0, s.introMs * spd - elapsed);

        clearStudioTimers();
        phaseTimer = setTimeout(() => {
            phase = 'loaded';
            const splashLayer = document.getElementById('bs-splash-layer');
            const skeletonLayer = document.getElementById('bs-skeleton-layer');
            if (splashLayer) {
                splashLayer.style.opacity = '0';
                splashLayer.style.transform = 'scale(1.055)';
                splashLayer.style.pointerEvents = 'none';
            }
            if (skeletonLayer) {
                skeletonLayer.style.opacity = '1';
                skeletonLayer.style.transform = 'translateY(0) scale(1)';
            }
            updatePhaseBadge();

            if (fromAuto || autoCycle) {
                cycleTimer = setTimeout(() => {
                    startFreshPlayback();
                }, 1650 * spd);
            }
        }, remainingIntro);
    }

    function buildPhoneInnerHtml(s, c, pSize) {
        return `
            <div class="bs-phone-notch">
                <div class="bs-phone-notch-pill" style="background:${c.fg}"></div>
            </div>
            <div id="bs-skeleton-layer" class="bs-skeleton-layer" style="opacity:0; transform:translateY(10px) scale(0.992);">
                <div class="bs-skel-stack">
                    <div class="bs-skel-top">
                        <div class="bs-skel-mini-boar">
                            <svg viewBox="-10 -10 120 120" class="bs-svg">
                                <g fill="none" stroke="${c.fg}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="${HEAD_D}" /><path d="${BODY_D}" />
                                </g>
                                <circle cx="36.5" cy="43.0" r="3.8" fill="${c.fg}" />
                            </svg>
                        </div>
                        <div class="bs-skel-dot" style="background:${c.gray}"></div>
                    </div>
                    <div class="bs-skel-hero" style="background:${c.card}"></div>
                    <div class="bs-skel-grid2">
                        <div class="bs-skel-box" style="background:${c.card}"></div>
                        <div class="bs-skel-box" style="background:${c.card}"></div>
                    </div>
                    <div class="bs-skel-bar" style="background:${c.card}"></div>
                </div>
            </div>
            <div id="bs-splash-layer" class="bs-splash-layer" style="background:${c.bg}; opacity:1; transform:scale(1);">
                <div id="bs-preview-logo" class="bs-preview-logo" style="width:${pSize}px; height:${pSize}px;">
                    ${s.renderSvg(c)}
                </div>
            </div>
            <div class="bs-phone-homebar" style="background:${c.fg}"></div>
        `;
    }

    function buildRightControlsHtml(s) {
        return `
            <div class="bs-meta-block">
                <div class="bs-badge-row">
                    <span class="bs-code-pill">${s.code}</span>
                    <span id="bs-phase-badge" class="bs-phase-pill"></span>
                </div>
                <h2 class="bs-style-title">${s.title}</h2>
                <p class="bs-style-desc">${s.desc}</p>
            </div>
            <div class="bs-playback-grid">
                <button id="bs-btn-replay" type="button" class="bs-ctrl-btn">↻ 重播進場</button>
                <button id="bs-btn-finish" type="button" class="bs-ctrl-btn">${phase === 'loaded' ? '↻ 重新載入預覽' : '✓ 模擬載入完成'}</button>
                <button id="bs-btn-slow" type="button" class="bs-ctrl-btn${isSlow ? ' active' : ''}">${isSlow ? '0.5× 慢放中' : '0.5× 慢動作'}</button>
                <button id="bs-btn-cycle" type="button" class="bs-ctrl-btn${autoCycle ? ' active' : ''}">${autoCycle ? '全流程循環' : '停留等待態'}</button>
            </div>
        `;
    }

    function bindRightControlEvents() {
        const btnReplay = document.getElementById('bs-btn-replay');
        const btnFinish = document.getElementById('bs-btn-finish');
        const btnSlow = document.getElementById('bs-btn-slow');
        const btnCycle = document.getElementById('bs-btn-cycle');

        if (btnReplay) btnReplay.onclick = () => startFreshPlayback();
        if (btnFinish) btnFinish.onclick = () => triggerFinishLoading(false);
        if (btnSlow) btnSlow.onclick = () => { isSlow = !isSlow; startFreshPlayback(); };
        if (btnCycle) btnCycle.onclick = () => { autoCycle = !autoCycle; startFreshPlayback(); };
    }

    function renderStage() {
        const stageWrap = document.getElementById('bs-stage-wrap');
        if (!stageWrap) return;

        stageWrap.style.setProperty('--spd', isSlow ? '2' : '1');
        const cfg = getConfig();
        const c = buildPalette(cfg.fg, cfg.bg);

        if (isGrid) {
            clearStudioTimers();
            const gSize = gridPreviewSizePx(cfg.size);
            stageWrap.innerHTML = `
                <div class="bs-grid8">
                    ${STYLES.map((s, idx) => `
                        <button type="button" data-bs-card="${idx}" title="${s.code} ${s.title}" aria-label="${s.code} ${s.title}" class="bs-grid-card${idx === activeIdx ? ' active' : ''}" style="background:${c.bg}">
                            <div class="bs-grid-logo" style="width:${gSize}px; height:${gSize}px;">
                                ${s.renderSvg(c)}
                            </div>
                            <span class="bs-grid-code" style="color:${c.gray}">${s.code}</span>
                        </button>
                    `).join('')}
                </div>
            `;
            stageWrap.querySelectorAll('[data-bs-card]').forEach((card) => {
                card.addEventListener('click', () => {
                    activeIdx = Number(card.dataset.bsCard) || 0;
                    isGrid = false;
                    saveConfig({ code: STYLES[activeIdx].code });
                    startFreshPlayback();
                });
            });
            requestAnimationFrame(syncPreviewSizes);
        } else {
            const s = STYLES[activeIdx];
            const metrics = getPreviewPhoneMetrics();
            const pSize = Math.max(6, Number((clampSize(cfg.size) * metrics.scale).toFixed(2)));
            stageWrap.innerHTML = `
                <div class="bs-single-stage">
                    <div id="bs-phone-frame" class="bs-phone-frame" style="width:${metrics.frameW}px;" title="點擊畫面：測試載入完成退場／重播">
                        <div id="bs-phone-stage" class="bs-phone-stage" style="background:${c.bg}">
                            ${buildPhoneInnerHtml(s, c, pSize)}
                        </div>
                    </div>
                    <div id="bs-ctrl-box" class="bs-ctrl-box">
                        ${buildRightControlsHtml(s)}
                    </div>
                </div>
            `;
            const phoneFrame = document.getElementById('bs-phone-frame');
            if (phoneFrame) {
                phoneFrame.addEventListener('click', () => {
                    if (phase === 'loaded') startFreshPlayback();
                    else triggerFinishLoading(false);
                });
            }
            scheduleLifecycle();
            updatePhaseBadge();
            bindRightControlEvents();
        }
    }

    function syncCustomControlsUI(cfgArg) {
        const cfg = cfgArg || getConfig();
        const sizeSlider = document.getElementById('bs-size-slider');
        const sizeNum = document.getElementById('bs-size-num');
        const fgPicker = document.getElementById('bs-fg-picker');
        const fgSwatch = document.getElementById('bs-fg-swatch');
        const fgHex = document.getElementById('bs-fg-hex');
        const bgPicker = document.getElementById('bs-bg-picker');
        const bgSwatch = document.getElementById('bs-bg-swatch');
        const bgHex = document.getElementById('bs-bg-hex');
        const chipsWrap = document.getElementById('bs-fg-presets');

        if (sizeSlider) sizeSlider.value = String(cfg.size);
        if (sizeNum && document.activeElement !== sizeNum) sizeNum.value = String(cfg.size);
        if (fgPicker) fgPicker.value = cfg.fg.toLowerCase();
        if (fgSwatch) fgSwatch.style.background = cfg.fg;
        if (fgHex && document.activeElement !== fgHex) fgHex.value = cfg.fg;
        if (bgPicker) bgPicker.value = cfg.bg.toLowerCase();
        if (bgSwatch) bgSwatch.style.background = cfg.bg;
        if (bgHex && document.activeElement !== bgHex) bgHex.value = cfg.bg;

        if (chipsWrap) {
            chipsWrap.querySelectorAll('[data-bs-preset]').forEach((chip) => {
                chip.classList.toggle('active', chip.dataset.bsPreset === cfg.fg);
            });
        }
    }

    function applyLiveSizeWithoutRestart(newSize) {
        const clamped = clampSize(newSize);
        const cfg = saveConfig({ size: clamped });
        syncCustomControlsUI(cfg);
        const pLogo = document.getElementById('bs-preview-logo');
        if (pLogo) {
            const pSize = previewSizePx(cfg.size);
            pLogo.style.width = `${pSize}px`;
            pLogo.style.height = `${pSize}px`;
        }
        const stageWrap = document.getElementById('bs-stage-wrap');
        if (stageWrap && isGrid) {
            const gSize = gridPreviewSizePx(cfg.size);
            stageWrap.querySelectorAll('.bs-grid-logo').forEach((el) => {
                el.style.width = `${gSize}px`;
                el.style.height = `${gSize}px`;
            });
        }
    }

    function applyColorChange(partial) {
        const cfg = saveConfig(partial);
        syncCustomControlsUI(cfg);
        renderStage();
    }

    function startFreshPlayback() {
        phase = 'intro';
        renderTabs();
        renderStage();
    }

    function initStudio() {
        if (studioReady) return;
        const viewEl = document.getElementById('view-boar-splash');
        if (!viewEl) return;
        studioReady = true;

        const cfg = getConfig();
        activeIdx = getStyleByCode(cfg.code).id;
        refreshSettingsSummary(cfg);

        const gridBtn = document.getElementById('bs-grid-btn');
        if (gridBtn) {
            gridBtn.addEventListener('click', () => {
                isGrid = !isGrid;
                renderTabs();
                renderStage();
            });
        }

        const presetsEl = document.getElementById('bs-fg-presets');
        if (presetsEl) {
            presetsEl.innerHTML = FG_PRESETS.map((hex) =>
                `<button type="button" class="bs-preset-chip" data-bs-preset="${hex}" style="background:${hex}" title="${hex}" aria-label="套用色號 ${hex}"></button>`
            ).join('');
            presetsEl.querySelectorAll('[data-bs-preset]').forEach((chip) => {
                chip.addEventListener('click', () => {
                    applyColorChange({ fg: chip.dataset.bsPreset });
                });
            });
        }

        const sizeSlider = document.getElementById('bs-size-slider');
        const sizeNum = document.getElementById('bs-size-num');
        if (sizeSlider) {
            sizeSlider.addEventListener('input', (e) => {
                const v = clampSize(e.target.value);
                if (sizeNum) sizeNum.value = String(v);
                applyLiveSizeWithoutRestart(v);
            });
        }
        if (sizeNum) {
            sizeNum.addEventListener('input', (e) => {
                const raw = e.target.value.trim();
                const parsed = parseInt(raw, 10);
                if (!isNaN(parsed) && parsed >= SIZE_MIN && parsed <= SIZE_MAX) {
                    applyLiveSizeWithoutRestart(parsed);
                }
            });
            sizeNum.addEventListener('change', (e) => {
                const v = clampSize(e.target.value);
                e.target.value = String(v);
                applyLiveSizeWithoutRestart(v);
            });
            sizeNum.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') e.target.blur();
            });
        }

        const fgPicker = document.getElementById('bs-fg-picker');
        const fgHex = document.getElementById('bs-fg-hex');
        if (fgPicker) {
            fgPicker.addEventListener('input', (e) => {
                applyColorChange({ fg: e.target.value });
            });
        }
        if (fgHex) {
            fgHex.addEventListener('input', (e) => {
                const val = e.target.value.trim();
                if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
                    applyColorChange({ fg: val });
                }
            });
            fgHex.addEventListener('change', (e) => {
                const norm = normalizeHex(e.target.value, getConfig().fg);
                e.target.value = norm;
                applyColorChange({ fg: norm });
            });
            fgHex.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') e.target.blur();
            });
        }

        const bgPicker = document.getElementById('bs-bg-picker');
        const bgHex = document.getElementById('bs-bg-hex');
        if (bgPicker) {
            bgPicker.addEventListener('input', (e) => {
                applyColorChange({ bg: e.target.value });
            });
        }
        if (bgHex) {
            bgHex.addEventListener('input', (e) => {
                const val = e.target.value.trim();
                if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
                    applyColorChange({ bg: val });
                }
            });
            bgHex.addEventListener('change', (e) => {
                const norm = normalizeHex(e.target.value, getConfig().bg);
                e.target.value = norm;
                applyColorChange({ bg: norm });
            });
            bgHex.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') e.target.blur();
            });
        }

        const btnSwap = document.getElementById('bs-btn-swap-colors');
        if (btnSwap) {
            btnSwap.addEventListener('click', () => {
                const cur = getConfig();
                applyColorChange({ fg: cur.bg, bg: cur.fg });
            });
        }

        const btnReset = document.getElementById('bs-btn-reset-custom');
        if (btnReset) {
            btnReset.addEventListener('click', () => {
                const next = saveConfig({
                    size: DEFAULT_CFG.size,
                    fg: DEFAULT_CFG.fg,
                    bg: DEFAULT_CFG.bg
                });
                syncCustomControlsUI(next);
                startFreshPlayback();
            });
        }

        syncCustomControlsUI(cfg);
        renderTabs();
        renderStage();

        // 若視窗從手機寬度拉寬至電腦版（>768px），電腦版無此功能頁，立即退回系統設定頁；手機尺寸變動時重算預覽等比縮放
        window.addEventListener('resize', () => {
            if (window.innerWidth > 768) {
                if (bootActive) cleanupBootSplashImmediate();
                const sec = document.getElementById('view-boar-splash');
                if (sec && sec.classList.contains('active') && typeof window.switchView === 'function') {
                    clearStudioTimers();
                    window.switchView('view-settings', document.getElementById('menu-item-settings'), true);
                }
            } else {
                syncPreviewSizes();
            }
        });
    }

    function onEnterView() {
        initStudio();
        const cfg = getConfig();
        activeIdx = getStyleByCode(cfg.code).id;
        syncCustomControlsUI(cfg);
        refreshSettingsSummary(cfg);
        startFreshPlayback();
        // 自動將目前選中分頁捲動到可視區域，並同步以實際手機尺寸重新校準預覽縮放比例
        requestAnimationFrame(() => {
            syncPreviewSizes();
            const activeTab = document.querySelector('#bs-tabs .bs-tab-btn.active');
            if (activeTab && typeof activeTab.scrollIntoView === 'function') {
                activeTab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
            }
        });
    }

    function onLeaveView() {
        clearStudioTimers();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initStudio();
            refreshSettingsSummary();
        });
    } else {
        initStudio();
        refreshSettingsSummary();
    }

    window.BoarSplash = {
        STYLES,
        getConfig,
        saveConfig,
        buildPalette,
        finishBootSplash,
        isWaitCloudEnabled,
        getPreviewPhoneMetrics,
        onEnterView,
        onLeaveView,
        refreshSettingsSummary
    };
})();
