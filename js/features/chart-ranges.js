// AcornTrade｜主頁圖表時間區間自訂管理與獨立設定頁（個人圖表／個股圖表獨立設定，支援 5 或 6 格、1–99 D/W/M/Y 與 All）
// 自 index.html 載入之傳統 <script>，須位於 app-data.js 之前以便啟動時即套用自訂區間。
(function () {
    'use strict';

    const STORAGE_KEY = 'SETTING_DASH_CHART_RANGES_V1';
    const UNITS = ['D', 'W', 'M', 'Y', 'All'];

    const DEFAULT_SLOTS_5 = [
        { value: 1, unit: 'D' },
        { value: 1, unit: 'W' },
        { value: 1, unit: 'M' },
        { value: 3, unit: 'M' },
        { value: 1, unit: 'All' }
    ];

    function clampInt(n, lo, hi, fallback) {
        const v = parseInt(n, 10);
        if (!Number.isFinite(v)) return fallback;
        return Math.max(lo, Math.min(hi, v));
    }

    function cloneSlots(arr) {
        return arr.map((s) => ({ value: clampInt(s.value, 1, 99, 1), unit: UNITS.includes(s.unit) ? s.unit : 'M' }));
    }

    function normalizeSlot(raw, fallback) {
        const fb = fallback || { value: 1, unit: 'M' };
        if (typeof raw === 'string') {
            const parsed = parseRangeLabel(raw);
            return parsed ? { value: parsed.value, unit: parsed.unit } : { value: fb.value, unit: fb.unit };
        }
        if (!raw || typeof raw !== 'object') return { value: fb.value, unit: fb.unit };
        const unit = UNITS.includes(raw.unit) ? raw.unit : fb.unit;
        const value = clampInt(raw.value, 1, 99, fb.value);
        return { value, unit };
    }

    function formatSlotLabel(slot) {
        if (!slot) return '1M';
        if (slot.unit === 'All') return 'All';
        const u = UNITS.includes(slot.unit) ? slot.unit : 'M';
        const v = clampInt(slot.value, 1, 99, 1);
        return `${v}${u}`;
    }

    function parseRangeLabel(label) {
        const s = String(label || '').trim();
        if (!s) return null;
        if (/^all$/i.test(s) || /^max$/i.test(s)) {
            return { value: 1, unit: 'All', label: 'All' };
        }
        // 相容舊版 Yahoo range 代碼（例如 '1mo', '3mo', '1d', '5d', '1y', '5y'）
        const legacyMo = s.match(/^(\d{1,2})mo$/i);
        if (legacyMo) {
            const v = clampInt(legacyMo[1], 1, 99, 1);
            return { value: v, unit: 'M', label: `${v}M` };
        }
        const m = s.match(/^(\d{1,2})\s*([DWMY])$/i);
        if (!m) return null;
        const v = clampInt(m[1], 1, 99, 1);
        const u = m[2].toUpperCase();
        return { value: v, unit: u, label: `${v}${u}` };
    }

    function getRangeApproxDays(specOrLabel) {
        const p = (typeof specOrLabel === 'string') ? parseRangeLabel(specOrLabel) : specOrLabel;
        if (!p) return 30;
        if (p.unit === 'All') return Infinity;
        const v = clampInt(p.value, 1, 99, 1);
        if (p.unit === 'D') return v;
        if (p.unit === 'W') return v * 7;
        if (p.unit === 'M') return v * 30;
        if (p.unit === 'Y') return v * 365;
        return 30;
    }

    function isIntradayRange(specOrLabel) {
        const p = (typeof specOrLabel === 'string') ? parseRangeLabel(specOrLabel) : specOrLabel;
        return !!(p && p.unit === 'D' && clampInt(p.value, 1, 99, 1) === 1);
    }

    function getRangeCutoffMs(specOrLabel, nowMs) {
        const now = Number.isFinite(nowMs) ? nowMs : Date.now();
        const p = (typeof specOrLabel === 'string') ? parseRangeLabel(specOrLabel) : specOrLabel;
        if (!p || p.unit === 'All') return 0;
        const v = clampInt(p.value, 1, 99, 1);
        if (p.unit === 'D') return now - v * 86400000;
        if (p.unit === 'W') return now - v * 7 * 86400000;
        if (p.unit === 'M') {
            const d = new Date(now);
            d.setMonth(d.getMonth() - v);
            return d.getTime();
        }
        if (p.unit === 'Y') {
            const d = new Date(now);
            d.setFullYear(d.getFullYear() - v);
            return d.getTime();
        }
        return now - 30 * 86400000;
    }

    function buildYahooRangeQuery(specOrLabel, nowMs) {
        const now = Number.isFinite(nowMs) ? nowMs : Date.now();
        const p = (typeof specOrLabel === 'string') ? parseRangeLabel(specOrLabel) : normalizeSlot(specOrLabel);
        const safe = p || { value: 1, unit: 'M', label: '1M' };
        const label = formatSlotLabel(safe);
        const approxDays = getRangeApproxDays(safe);

        if (safe.unit === 'D' && safe.value === 1) {
            return {
                label,
                queryParams: 'range=1d',
                isIntraday: true,
                trimToTradingDays: 0,
                approxDays: 1,
                yahooRangeKey: '1d'
            };
        }
        if (safe.unit === 'All') {
            return {
                label,
                queryParams: 'range=max',
                isIntraday: false,
                trimToTradingDays: 0,
                approxDays: Infinity,
                yahooRangeKey: 'max'
            };
        }

        const period2 = Math.floor(now / 1000);
        let period1;
        let trimToTradingDays = 0;

        // 2D–6D 多日短區間：加寬抓取緩衝避免週末／連假造成空窗，抓回後精準裁切至最近 N 個交易日
        if (safe.unit === 'D' && safe.value >= 2 && safe.value <= 6) {
            const bufDays = Math.ceil(safe.value * 1.65) + 4;
            period1 = Math.floor((now - bufDays * 86400000) / 1000);
            trimToTradingDays = safe.value;
        } else {
            let startMs = getRangeCutoffMs(safe, now);
            // 避免跨時區開盤邊界少抓頭一天
            if (safe.unit === 'D' || safe.unit === 'W') {
                startMs -= 86400000;
            }
            period1 = Math.max(0, Math.floor(startMs / 1000));
        }

        return {
            label,
            queryParams: `period1=${period1}&period2=${period2}`,
            isIntraday: false,
            trimToTradingDays,
            approxDays,
            yahooRangeKey: label
        };
    }

    function getLineIntervalChain(specOrLabel) {
        const days = getRangeApproxDays(specOrLabel);
        if (days === 1) return ['1m', '2m', '5m'];
        if (days <= 7) return ['1m', '2m', '5m', '15m', '60m', '1d'];
        if (days <= 35) return ['5m', '15m', '30m', '60m', '1d'];
        if (days <= 58) return ['15m', '30m', '60m', '1d'];
        if (days <= 180) return ['30m', '60m', '1d'];
        if (days <= 700) return ['60m', '1d'];
        if (days <= 2200) return ['1d', '1wk'];
        return ['1wk', '1d', '1mo'];
    }

    function getKlineIntervalChain(preferredInterval, specOrLabel) {
        const pref = String(preferredInterval || '1d');
        const days = getRangeApproxDays(specOrLabel);
        let chain;
        if (days === 1) {
            chain = (pref === '5m' || pref === '15m') ? [pref, '5m', '15m', '1m'] : ['5m', '15m', '1m'];
        } else if (days <= 6) {
            if (pref === '5m' || pref === '15m') chain = [pref, '15m', '60m', '1d'];
            else if (pref === '1d') chain = ['1d', '60m', '15m'];
            else chain = ['60m', '15m', '1d'];
        } else if (days <= 58) {
            if (pref === '5m' || pref === '15m') chain = [pref, '30m', '60m', '1d'];
            else if (pref === '1d') chain = ['1d', '60m'];
            else if (pref === '1wk' && days >= 21) chain = ['1wk', '1d'];
            else chain = ['1d', '60m'];
        } else if (days <= 700) {
            if (pref === '5m' || pref === '15m') chain = ['60m', '1d'];
            else if (pref === '1d') chain = ['1d', '1wk'];
            else if (pref === '1wk') chain = ['1wk', '1d'];
            else if (pref === '1mo' && days >= 120) chain = ['1mo', '1wk', '1d'];
            else chain = ['1wk', '1d'];
        } else {
            if (pref === '1wk') chain = ['1wk', '1d', '1mo'];
            else if (pref === '1mo') chain = ['1mo', '1wk', '1d'];
            else chain = ['1d', '1wk', '1mo'];
        }
        return Array.from(new Set(chain));
    }

    function getBenchmarkInterval(specOrLabel, preferredKlineInterval, isLineOrNav) {
        if (!isLineOrNav) {
            return getKlineIntervalChain(preferredKlineInterval, specOrLabel)[0] || '1d';
        }
        const days = getRangeApproxDays(specOrLabel);
        if (days === 1) return '5m';
        if (days <= 7) return '15m';
        if (days <= 58) return '60m';
        if (days <= 1800) return '1d';
        return '1wk';
    }

    function createDefaultTargetConfig() {
        return {
            count: 5,
            slots: cloneSlots(DEFAULT_SLOTS_5),
            savedExtra: null
        };
    }

    function normalizeTargetConfig(raw) {
        const def = createDefaultTargetConfig();
        if (!raw || typeof raw !== 'object') return def;
        const count = raw.count === 6 ? 6 : 5;
        const rawSlots = Array.isArray(raw.slots) ? raw.slots : def.slots;
        const slots = [];
        for (let i = 0; i < count; i++) {
            const fb = DEFAULT_SLOTS_5[Math.min(i, DEFAULT_SLOTS_5.length - 1)];
            slots.push(normalizeSlot(rawSlots[i], fb));
        }
        let savedExtra = null;
        if (raw.savedExtra && typeof raw.savedExtra === 'object' && raw.savedExtra.slot) {
            savedExtra = {
                index: clampInt(raw.savedExtra.index, 0, 5, 4),
                slot: normalizeSlot(raw.savedExtra.slot, { value: 1, unit: 'Y' })
            };
        }
        return { count, slots, savedExtra };
    }

    function loadConfig() {
        let parsed = null;
        try {
            parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        } catch (e) {
            parsed = null;
        }
        return {
            nav: normalizeTargetConfig(parsed && parsed.nav),
            stock: normalizeTargetConfig(parsed && parsed.stock)
        };
    }

    let config = loadConfig();

    function saveConfig() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
        } catch (e) {}
    }

    function getTargetKey(mode) {
        return String(mode || 'NAV').toUpperCase() === 'STOCK' ? 'stock' : 'nav';
    }

    function getActiveSlots(mode) {
        const key = getTargetKey(mode);
        const t = config[key] || createDefaultTargetConfig();
        return t.slots.slice(0, t.count).map((s, idx) => {
            const label = formatSlotLabel(s);
            return {
                slotIdx: idx,
                value: s.value,
                unit: s.unit,
                label,
                approxDays: getRangeApproxDays(s),
                isIntraday: isIntradayRange(s)
            };
        });
    }

    function setTargetCount(mode, nextCount) {
        const key = getTargetKey(mode);
        const t = config[key];
        const count = nextCount === 6 ? 6 : 5;
        if (t.count === count && t.slots.length === count) return;

        if (count === 6 && t.slots.length === 5) {
            if (t.savedExtra && t.savedExtra.slot) {
                const idx = clampInt(t.savedExtra.index, 0, 5, 5);
                t.slots.splice(idx, 0, normalizeSlot(t.savedExtra.slot, { value: 1, unit: 'Y' }));
                t.savedExtra = null;
            } else if (t.slots[4] && t.slots[4].unit === 'All') {
                // 預設 5 格尾端為 All：在 All 前自然補入 1Y（1D / 1W / 1M / 3M / 1Y / All）
                t.slots.splice(4, 0, { value: 1, unit: 'Y' });
            } else {
                const hasAll = t.slots.some((s) => s.unit === 'All');
                t.slots.push(hasAll ? { value: 1, unit: 'Y' } : { value: 1, unit: 'All' });
            }
        } else if (count === 5 && t.slots.length === 6) {
            if (t.slots[5] && t.slots[5].unit === 'All' && t.slots[4] && t.slots[4].unit !== 'All') {
                const removed = t.slots.splice(4, 1)[0];
                t.savedExtra = { index: 4, slot: removed };
            } else {
                const removed = t.slots.pop();
                t.savedExtra = { index: 5, slot: removed };
            }
        }
        t.count = count;
        saveConfig();
        applyConfigChange();
    }

    function updateSlot(mode, slotIdx, patch) {
        const key = getTargetKey(mode);
        const t = config[key];
        if (!t || slotIdx < 0 || slotIdx >= t.slots.length) return;
        const cur = t.slots[slotIdx];
        if (patch.unit && UNITS.includes(patch.unit)) {
            cur.unit = patch.unit;
        }
        if (patch.value !== undefined) {
            cur.value = clampInt(patch.value, 1, 99, cur.value || 1);
        }
        saveConfig();
        applyConfigChange();
    }

    function resetTarget(mode) {
        const key = getTargetKey(mode);
        config[key] = createDefaultTargetConfig();
        saveConfig();
        applyConfigChange();
    }

    function applyConfigChange() {
        updateSettingsSummary();
        if (typeof updateTimeframeButtons === 'function') {
            updateTimeframeButtons();
        }
        if (typeof renderAllCharts === 'function') {
            renderAllCharts(false);
        }
    }

    function updateSettingsSummary() {
        const el = document.getElementById('chart-ranges-summary-line');
        if (!el) return;
        const navStr = getActiveSlots('NAV').map((s) => s.label).join(' · ');
        const stockStr = getActiveSlots('STOCK').map((s) => s.label).join(' · ');
        el.textContent = `個人：${navStr} ｜ 個股：${stockStr}`;
    }

    // =========================================================================
    // 獨立設定頁 UI (#view-chart-ranges)
    // =========================================================================
    let activeTab = 'NAV'; // 'NAV' | 'STOCK'
    let previewSelectedIdx = 2;
    let uiBound = false;

    function repositionPreviewBg(animate) {
        const bar = document.getElementById('cr-preview-bar');
        const bg = document.getElementById('cr-preview-active-bg');
        if (!bar || !bg) return;
        const activeBtn = bar.querySelector('.tf-btn.active');
        if (!activeBtn || activeBtn.offsetWidth <= 0) return;
        bg.style.transition = animate
            ? 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), width 0.28s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none';
        bg.style.width = `${activeBtn.offsetWidth}px`;
        bg.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    }

    function renderPreviewBar() {
        const bar = document.getElementById('cr-preview-bar');
        if (!bar) return;
        const slots = getActiveSlots(activeTab);
        if (previewSelectedIdx >= slots.length) previewSelectedIdx = slots.length - 1;
        if (previewSelectedIdx < 0) previewSelectedIdx = 0;

        bar.innerHTML = `<div class="tf-active-bg" id="cr-preview-active-bg"></div>` +
            slots.map((s, idx) => `<button type="button" class="tf-btn ${idx === previewSelectedIdx ? 'active' : ''}" data-preview-idx="${idx}">${s.label}</button>`).join('');

        bar.querySelectorAll('.tf-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                previewSelectedIdx = parseInt(btn.dataset.previewIdx, 10) || 0;
                bar.querySelectorAll('.tf-btn').forEach((b, i) => b.classList.toggle('active', i === previewSelectedIdx));
                repositionPreviewBg(true);
            });
        });

        requestAnimationFrame(() => repositionPreviewBg(false));
        setTimeout(() => repositionPreviewBg(false), 60);
    }

    function renderEditorPage() {
        const key = getTargetKey(activeTab);
        const t = config[key];

        const pill = document.getElementById('cr-header-pill');
        if (pill) {
            pill.textContent = `${activeTab === 'NAV' ? '個人圖表' : '個股圖表'} · ${t.count} 個`;
        }

        document.querySelectorAll('.cr-target-tab').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.target === activeTab);
        });
        document.querySelectorAll('.cr-count-btn').forEach((btn) => {
            btn.classList.toggle('active', parseInt(btn.dataset.count, 10) === t.count);
        });

        const listEl = document.getElementById('cr-slots-list');
        if (listEl) {
            listEl.innerHTML = t.slots.map((slot, idx) => {
                const isAll = slot.unit === 'All';
                const numLabel = String(idx + 1).padStart(2, '0');
                const unitBtns = UNITS.map((u) => `
                    <button type="button" class="cr-unit-btn ${slot.unit === u ? 'active' : ''}" data-slot="${idx}" data-unit="${u}">${u}</button>
                `).join('');
                return `
                    <div class="cr-slot-row ${isAll ? 'is-all' : ''}" data-slot-row="${idx}">
                        <span class="cr-slot-idx">${numLabel}</span>
                        <div class="cr-val-wrap">
                            <input
                                type="text"
                                inputmode="numeric"
                                maxlength="2"
                                autocomplete="off"
                                class="cr-val-input mobile-num"
                                data-decimal="false"
                                data-slot="${idx}"
                                value="${slot.value}"
                                aria-label="區間 ${idx + 1} 數值"
                                ${isAll ? 'tabindex="-1"' : ''}
                            >
                        </div>
                        <div class="cr-unit-group" role="group" aria-label="區間 ${idx + 1} 單位">
                            ${unitBtns}
                        </div>
                    </div>
                `;
            }).join('');

            listEl.querySelectorAll('.cr-val-input').forEach((input) => {
                if (typeof window.setupMobileNumInput === 'function') {
                    window.setupMobileNumInput(input);
                }
                const slotIdx = parseInt(input.dataset.slot, 10);
                input.addEventListener('input', () => {
                    const digits = input.value.replace(/\D/g, '').slice(0, 2);
                    if (input.value !== digits) input.value = digits;
                    if (digits === '') return;
                    const num = parseInt(digits, 10);
                    if (num >= 1 && num <= 99) {
                        updateSlot(activeTab, slotIdx, { value: num });
                        renderPreviewBar();
                    }
                });
                const commit = () => {
                    const digits = input.value.replace(/\D/g, '').slice(0, 2);
                    const curVal = (config[getTargetKey(activeTab)].slots[slotIdx] || {}).value || 1;
                    const clamped = digits === '' ? curVal : clampInt(digits, 1, 99, curVal);
                    input.value = String(clamped);
                    updateSlot(activeTab, slotIdx, { value: clamped });
                    renderPreviewBar();
                };
                input.addEventListener('change', commit);
                input.addEventListener('blur', commit);
            });

            listEl.querySelectorAll('.cr-unit-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const slotIdx = parseInt(btn.dataset.slot, 10);
                    const unit = btn.dataset.unit;
                    updateSlot(activeTab, slotIdx, { unit });
                    renderEditorPage();
                });
            });
        }

        renderPreviewBar();
    }

    function bindStaticControlsOnce() {
        if (uiBound) return;
        const page = document.getElementById('view-chart-ranges');
        if (!page) return;
        uiBound = true;

        page.querySelectorAll('.cr-target-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeTab = btn.dataset.target === 'STOCK' ? 'STOCK' : 'NAV';
                previewSelectedIdx = 2;
                renderEditorPage();
            });
        });

        page.querySelectorAll('.cr-count-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextCount = parseInt(btn.dataset.count, 10) === 6 ? 6 : 5;
                setTargetCount(activeTab, nextCount);
                renderEditorPage();
            });
        });

        const resetBtn = document.getElementById('cr-btn-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                resetTarget(activeTab);
                previewSelectedIdx = 2;
                renderEditorPage();
            });
        }
    }

    function onEnterView() {
        bindStaticControlsOnce();
        // 進入設定頁時預設對齊使用者目前在主頁檢視的模式（個人或個股）
        if (typeof desktopChartMode !== 'undefined') {
            activeTab = desktopChartMode === 'STOCK' ? 'STOCK' : 'NAV';
        }
        renderEditorPage();
    }

    function onLeaveView() {
        const numpad = document.getElementById('glass-numpad');
        if (numpad) numpad.style.display = 'none';
    }

    window.addEventListener('resize', () => {
        const sec = document.getElementById('view-chart-ranges');
        if (sec && sec.classList.contains('active')) {
            repositionPreviewBg(false);
        }
    });

    window.ChartRangeConfig = {
        getConfig: () => ({
            nav: { count: config.nav.count, slots: cloneSlots(config.nav.slots) },
            stock: { count: config.stock.count, slots: cloneSlots(config.stock.slots) }
        }),
        getActiveSlots,
        setTargetCount,
        updateSlot,
        resetTarget,
        formatSlotLabel,
        parseRangeLabel,
        getRangeApproxDays,
        getRangeCutoffMs,
        isIntradayRange,
        buildYahooRangeQuery,
        getLineIntervalChain,
        getKlineIntervalChain,
        getBenchmarkInterval,
        updateSettingsSummary,
        onEnterView,
        onLeaveView
    };
})();
