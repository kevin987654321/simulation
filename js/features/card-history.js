// AcornTrade｜自選資產卡片「歷史」分頁：整頁暫存（盤中僅更新當日）、K棒影線/實體佔比篩選、條狀清單、當日大頁面圖表
// 與其他檔案共用全域作用域；載入順序見 index.html（位於 charts-render.js 之後）。

(function initCardHistoryFeature() {
    let cardsCurrentSubTab = 'cards'; // 'cards' | 'history'
    let chCurrentTicker = '';
    let chLoadToken = 0;
    let chSearchDebounceTimer = null;
    let chRenderedTicker = ''; // 追蹤目前 DOM 清單已渲染的代號，避免切頁回來無謂重繪重置捲軸

    // 整頁連線期暫存（重開網頁前不重新讀取歷史資料；僅在當下處於交易時段時單獨更新「今天」那一筆）
    // ticker -> { loadedAt, symbol, exchangeTz, marketState, days: [...], earliestSec, _refreshingToday, _lastTodayRefreshAt }
    const chDataCache = new Map();

    // 當日大頁面狀態
    let chDayState = {
        ticker: '',
        dateStr: '',
        dayIndex: -1,
        granularity: '1m',
        benchPrices: [],
        benchTimestamps: [],
        benchToken: 0
    };
    window.chDayChartData = { labels: [], prices: [], ohlc: [], timestamps: [], _seriesKey: '' };
    let chDayTradeMarkerInfo = {};

    // 注入共用 SVG 漸層定義（供所有列的 4:3 迷你折線圖填色共用，自動連動 --color-up / --color-down 與紅綠反轉）
    (function injectSharedSvgDefs() {
        if (document.getElementById('ch-shared-svg-defs')) return;
        const wrap = document.createElement('div');
        wrap.innerHTML = `<svg id="ch-shared-svg-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;" aria-hidden="true">
            <defs>
                <linearGradient id="ch-mini-grad-up" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style="stop-color:var(--color-up);stop-opacity:0.34" />
                    <stop offset="100%" style="stop-color:var(--color-up);stop-opacity:0.08" />
                </linearGradient>
                <linearGradient id="ch-mini-grad-down" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style="stop-color:var(--color-down);stop-opacity:0.08" />
                    <stop offset="100%" style="stop-color:var(--color-down);stop-opacity:0.34" />
                </linearGradient>
            </defs>
        </svg>`;
        document.body.appendChild(wrap.firstElementChild);
    })();

    let chGeminiOpen = false;

    // ============================================================
    // 1. 頂端「卡片｜歷史」分頁切換 ＆ 右側匯出／gemini.png 開關
    // ============================================================
    function switchCardsSubTab(tab) {
        if (tab !== 'history') tab = 'cards';
        cardsCurrentSubTab = tab;

        // 切到「歷史」時：若原本處於卡片編輯模式，先自動結束編輯，並將「編輯」鈕位置切換為匯出＋gemini.png
        if (tab === 'history' && typeof isCardEditMode !== 'undefined' && isCardEditMode) {
            toggleCardEditMode();
        }

        const viewEl = document.getElementById('view-cards');
        const btnCards = document.getElementById('cards-sub-tab-cards');
        const btnHist = document.getElementById('cards-sub-tab-history');
        const ind = document.getElementById('cards-sub-ind');
        const editBtn = document.getElementById('edit-cards-btn');
        const topActions = document.getElementById('ch-top-actions');
        const paneList = document.getElementById('cards-pane-list');
        const paneHist = document.getElementById('cards-pane-history');

        if (btnCards) btnCards.classList.toggle('on', tab === 'cards');
        if (btnHist) btnHist.classList.toggle('on', tab === 'history');
        if (ind) ind.style.transform = tab === 'history' ? 'translateX(100%)' : 'translateX(0%)';
        if (editBtn) editBtn.style.display = tab === 'history' ? 'none' : '';
        if (topActions) topActions.style.display = tab === 'history' ? 'inline-flex' : 'none';

        if (viewEl) viewEl.classList.toggle('history-mode', tab === 'history');
        if (paneList) paneList.style.display = tab === 'history' ? 'none' : 'flex';
        if (paneHist) paneHist.classList.toggle('on', tab === 'history');

        if (tab === 'history') {
            ensureChInitializedAndLoaded();
        } else {
            toggleChFilterPanel(false);
            renderCards();
        }
    }
    window.switchCardsSubTab = switchCardsSubTab;

    window.onEnterCardsView = function () {
        if (cardsCurrentSubTab === 'history') {
            const editBtn = document.getElementById('edit-cards-btn');
            const topActions = document.getElementById('ch-top-actions');
            if (editBtn) editBtn.style.display = 'none';
            if (topActions) topActions.style.display = 'inline-flex';
            ensureChInitializedAndLoaded();
        }
    };

    function chDisplayWidth(str) {
        let w = 0;
        for (const ch of String(str)) {
            w += ch.charCodeAt(0) > 0x7f ? 2 : 1;
        }
        return w;
    }

    function chPadLeft(str, width) {
        const s = String(str);
        return ' '.repeat(Math.max(0, width - chDisplayWidth(s))) + s;
    }

    function chPadRight(str, width) {
        const s = String(str);
        return s + ' '.repeat(Math.max(0, width - chDisplayWidth(s)));
    }

    const CH_PATTERN_LABELS = { hh: '開高走高', hl: '開高走低', ll: '開低走低', lh: '開低走高' };

    function formatActiveFilterBrief(cfg) {
        if (!cfg || cfg.activeCount === 0) return '';
        const parts = [];
        if (cfg.geminiRule) parts.push(cfg.geminiRule.label);
        if (cfg.patternRules && cfg.patternRules.length > 0) {
            parts.push(cfg.patternRules.map(k => CH_PATTERN_LABELS[k] || k).join('/'));
        }
        if (cfg.upRule) parts.push(`上漲${cfg.upRule.val !== null ? (cfg.upRule.op === 'lt' ? ' < ' : ' > ') + cfg.upRule.val + '%' : ''}`);
        if (cfg.downRule) parts.push(`下跌${cfg.downRule.val !== null ? (cfg.downRule.op === 'lt' ? ' < ' : ' > ') + cfg.downRule.val + '%' : ''}`);
        if (cfg.openUpRule) parts.push(`開盤漲${cfg.openUpRule.val !== null ? (cfg.openUpRule.op === 'lt' ? ' < ' : ' > ') + cfg.openUpRule.val + '%' : ''}`);
        if (cfg.openDownRule) parts.push(`開盤跌${cfg.openDownRule.val !== null ? (cfg.openDownRule.op === 'lt' ? ' < ' : ' > ') + cfg.openDownRule.val + '%' : ''}`);
        const ratioNames = { upperShadowPct: '上影線佔比', lowerShadowPct: '下影線佔比', bodyPct: '實體佔比' };
        for (let i = 0; i < cfg.ratioRules.length; i++) {
            const r = cfg.ratioRules[i];
            parts.push(`${ratioNames[r.prop] || r.prop}${r.op === 'lt' ? ' < ' : ' > '}${r.val}%`);
        }
        return parts.join('、');
    }

    function exportCardHistory() {
        const cached = chCurrentTicker ? chDataCache.get(chCurrentTicker) : null;
        if (!cached || !cached.days || cached.days.length === 0) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback('請先選取代號載入歷史資料後再匯出', 'gray', null, null);
            }
            return;
        }
        const cfg = readChFilterConfig();
        const rows = cfg.activeCount > 0 ? cached.days.filter(d => doesDayMatchChFilters(d, cfg)) : cached.days;
        if (rows.length === 0) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback('目前篩選條件下無可匯出的資料', 'gray', null, null);
            }
            return;
        }

        const formatted = rows.map(d => ({
            date: d.dateStr,
            o: d.open.toFixed(2),
            c: d.close.toFixed(2),
            h: d.high.toFixed(2),
            l: d.low.toFixed(2),
            pct: `${d.changePct >= 0 ? '+' : ''}${d.changePct.toFixed(2)}%`
        }));

        let wDate = 10, wO = 6, wC = 6, wH = 6, wL = 6, wPct = 7;
        for (let i = 0; i < formatted.length; i++) {
            const r = formatted[i];
            if (r.o.length > wO) wO = r.o.length;
            if (r.c.length > wC) wC = r.c.length;
            if (r.h.length > wH) wH = r.h.length;
            if (r.l.length > wL) wL = r.l.length;
            if (r.pct.length > wPct) wPct = r.pct.length;
        }

        const filterBrief = formatActiveFilterBrief(cfg);
        const lines = [];
        lines.push(filterBrief ? `${cached.symbol}｜${filterBrief}` : cached.symbol);
        lines.push('');
        lines.push([
            chPadRight('日期', wDate),
            chPadLeft('開', wO),
            chPadLeft('收', wC),
            chPadLeft('高', wH),
            chPadLeft('低', wL),
            chPadLeft('漲跌%', wPct)
        ].join(' | '));

        for (let i = 0; i < formatted.length; i++) {
            const r = formatted[i];
            lines.push([
                chPadRight(r.date, wDate),
                chPadLeft(r.o, wO),
                chPadLeft(r.c, wC),
                chPadLeft(r.h, wH),
                chPadLeft(r.l, wL),
                chPadLeft(r.pct, wPct)
            ].join(' | '));
        }

        const d = new Date();
        const pad2 = n => String(n).padStart(2, '0');
        const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
        const safeSym = cached.symbol.replace(/[^\w.\-]+/g, '');
        const blob = new Blob(['\uFEFF' + lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `acorntrade_history_${safeSym}_${stamp}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);

        if (typeof triggerDynamicFeedback === 'function') {
            triggerDynamicFeedback(`已匯出 ${cached.symbol}（${rows.length} 天）`, 'buy', null, 'EXPORTED');
        }
    }
    window.exportCardHistory = exportCardHistory;

    function renderChEmptyState() {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;
        chRenderedTicker = '';
        listEl.innerHTML = `<div class="ch-empty-prompt">
            <i class="fa-solid fa-magnifying-glass-chart"></i>
            <span>請先於上方選取或輸入代號以載入歷史行情</span>
        </div>`;
    }

    function ensureChInitializedAndLoaded() {
        // 預設在使用者主動選擇某一個代號前不載入任何資料
        if (!chCurrentTicker) {
            const inp = document.getElementById('ch-ticker-input');
            if (inp && !inp.matches(':focus')) inp.value = '';
            const listEl = document.getElementById('ch-list-wrap');
            if (listEl && !listEl.querySelector('.ch-empty-prompt')) {
                renderChEmptyState();
            }
            const cfg = readChFilterConfig();
            syncChFilterBadgeAndSummary(0, 0, cfg.activeCount);
            return;
        }

        const inp = document.getElementById('ch-ticker-input');
        if (inp && !inp.matches(':focus')) inp.value = chCurrentTicker;

        const cached = chDataCache.get(chCurrentTicker);
        if (cached) {
            const listEl = document.getElementById('ch-list-wrap');
            if (chRenderedTicker !== cached.symbol || (listEl && !listEl.children.length)) {
                renderCardHistoryRows(cached);
            }
            if (shouldRefreshTodayOnly(cached)) {
                refreshTodayOnly(cached);
            }
            return;
        }
        loadCardHistoryData(chCurrentTicker, false);
    }

    // 頂端 gemini.png 按鈕：切換底部懸浮玻璃「問問 Gemini」輸入框
    function toggleChGeminiBar(forceOpen) {
        chGeminiOpen = typeof forceOpen === 'boolean' ? forceOpen : !chGeminiOpen;
        const btn = document.getElementById('ch-gemini-btn');
        const wrap = document.getElementById('ch-gemini-float-wrap');
        const paneHist = document.getElementById('cards-pane-history');
        if (btn) btn.classList.toggle('open', chGeminiOpen);
        if (wrap) {
            wrap.classList.toggle('open', chGeminiOpen);
            wrap.setAttribute('aria-hidden', chGeminiOpen ? 'false' : 'true');
        }
        if (paneHist) paneHist.classList.toggle('gemini-bar-open', chGeminiOpen);
        if (chGeminiOpen && window.innerWidth > 768) {
            setTimeout(() => {
                const inp = document.getElementById('ch-gemini-input');
                if (inp) inp.focus();
            }, 60);
        }
    }
    window.toggleChGeminiBar = toggleChGeminiBar;

    // 由 Gemini 回答所提供的特殊篩選結果（僅在該代號下生效）：null | { ticker, label, datesSet, datesList }
    let chGeminiSpecialFilter = null;
    const CH_WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

    function closeChGeminiReply() {
        const card = document.getElementById('ch-gemini-reply-card');
        if (card) card.classList.remove('show');
    }
    window.closeChGeminiReply = closeChGeminiReply;

    function resetManualFilterInputsOnly() {
        ['hh', 'hl', 'll', 'lh'].forEach(k => {
            const chkEl = document.getElementById(`ch-flt-pat-${k}`);
            const wrapEl = document.getElementById(`ch-flt-pat-wrap-${k}`);
            if (chkEl) chkEl.checked = false;
            if (wrapEl) wrapEl.classList.remove('checked');
        });
        ['up', 'down', 'open-up', 'open-down'].forEach(d => {
            const chkEl = document.getElementById(`ch-flt-${d}-chk`);
            const opEl = document.getElementById(`ch-flt-${d}-op`);
            const valEl = document.getElementById(`ch-flt-${d}-val`);
            const itemEl = document.getElementById(`ch-flt-item-${d}`);
            if (chkEl) chkEl.checked = false;
            if (opEl) opEl.value = 'gt';
            if (valEl) valEl.value = '';
            if (itemEl) itemEl.classList.remove('checked');
        });
        ['upper', 'lower', 'body'].forEach(p => {
            const opEl = document.getElementById(`ch-flt-${p}-op`);
            const valEl = document.getElementById(`ch-flt-${p}-val`);
            if (opEl) opEl.value = 'gt';
            if (valEl) valEl.value = '';
        });
    }

    function syncChGeminiFilterRowUI() {
        const rowEl = document.getElementById('ch-flt-gemini-row');
        const chkEl = document.getElementById('ch-flt-gemini-chk');
        const descEl = document.getElementById('ch-flt-gemini-desc');
        const valid = !!(chGeminiSpecialFilter && (!chCurrentTicker || chGeminiSpecialFilter.ticker === chCurrentTicker));
        if (!rowEl) return;
        if (!valid) {
            rowEl.style.display = 'none';
            rowEl.classList.remove('checked');
            if (chkEl) chkEl.checked = false;
            if (descEl) descEl.textContent = '';
            return;
        }
        rowEl.style.display = 'flex';
        if (descEl) {
            descEl.textContent = `｜${chGeminiSpecialFilter.label}（${chGeminiSpecialFilter.datesList.length} 天）`;
            descEl.title = `${chGeminiSpecialFilter.label}（共 ${chGeminiSpecialFilter.datesList.length} 天）`;
        }
        rowEl.classList.toggle('checked', !!(chkEl && chkEl.checked));
    }

    function applyChGeminiSpecialFilter(label, rawDates, replaceManualFilters) {
        const cached = chCurrentTicker ? chDataCache.get(chCurrentTicker) : null;
        if (!cached || !cached.days || cached.days.length === 0) return null;

        const picked = new Set(
            (Array.isArray(rawDates) ? rawDates : [])
                .map(s => String(s || '').trim())
                .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
        );
        const validDates = cached.days.filter(d => picked.has(d.dateStr)).map(d => d.dateStr);
        const cleanLabel = String(label || 'AI 條件篩選').trim().slice(0, 28) || 'AI 條件篩選';

        if (replaceManualFilters !== false) {
            resetManualFilterInputsOnly();
        }

        chGeminiSpecialFilter = {
            ticker: cached.symbol,
            label: cleanLabel,
            datesSet: new Set(validDates),
            datesList: validDates
        };

        const chkEl = document.getElementById('ch-flt-gemini-chk');
        if (chkEl) chkEl.checked = true;
        syncChGeminiFilterRowUI();
        applyChFilters();

        const listEl = document.getElementById('ch-list-wrap');
        if (listEl) listEl.scrollTop = 0;

        return chGeminiSpecialFilter;
    }
    window.applyChGeminiSpecialFilter = applyChGeminiSpecialFilter;

    function clearChGeminiSpecialFilter(skipRender) {
        chGeminiSpecialFilter = null;
        const chkEl = document.getElementById('ch-flt-gemini-chk');
        if (chkEl) chkEl.checked = false;
        syncChGeminiFilterRowUI();
        if (!skipRender) applyChFilters();
    }
    window.clearChGeminiSpecialFilter = clearChGeminiSpecialFilter;

    function extractGeminiFilterDirective(rawReply) {
        const text = String(rawReply || '');
        // 支援可能包在 markdown code block 內的 <GEMINI_FILTER>...</GEMINI_FILTER>
        const tagRegex = /(?:```(?:json)?\s*)?<GEMINI_FILTER>\s*([\s\S]*?)\s*<\/GEMINI_FILTER>(?:\s*```)?/gi;
        let match;
        let lastPayload = null;
        while ((match = tagRegex.exec(text)) !== null) {
            lastPayload = match[1];
        }
        const cleanText = text.replace(tagRegex, '').trim();
        if (lastPayload == null) {
            return { cleanText: text.trim(), directive: null };
        }

        let inner = lastPayload.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        let parsed = null;
        try {
            parsed = JSON.parse(inner);
        } catch (e) {
            // 容錯解析：若 JSON 尾端多逗號或輕微格式偏差，改以正規表示式擷取關鍵欄位與所有 YYYY-MM-DD 日期
            const actMatch = inner.match(/"action"\s*:\s*"([^"]+)"/i);
            const lblMatch = inner.match(/"label"\s*:\s*"([^"]*)"/i);
            const repMatch = inner.match(/"replaceFilters"\s*:\s*(true|false)/i);
            const foundDates = inner.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
            parsed = {
                action: actMatch ? actMatch[1].toLowerCase() : 'apply',
                label: lblMatch ? lblMatch[1] : 'AI 條件篩選',
                replaceFilters: repMatch ? repMatch[1].toLowerCase() === 'true' : true,
                dates: foundDates
            };
        }

        if (!parsed || typeof parsed !== 'object') {
            return { cleanText, directive: null };
        }
        return { cleanText, directive: parsed };
    }

    function buildChHistoryPromptContext() {
        if (!chCurrentTicker) {
            return '目前使用者在「自選資產卡片 → 歷史」頁面尚未選擇任何代號。';
        }
        const cached = chDataCache.get(chCurrentTicker);
        if (!cached || !cached.days || cached.days.length === 0) {
            return `目前選擇代號：${chCurrentTicker}（歷史行情尚未完成載入或無資料）。`;
        }
        const cfg = readChFilterConfig();
        const days = cached.days;
        const matched = cfg.activeCount > 0 ? days.filter(d => doesDayMatchChFilters(d, cfg)) : days;
        let hi = -Infinity, lo = Infinity, upDays = 0;
        for (let i = 0; i < days.length; i++) {
            if (days[i].high > hi) hi = days[i].high;
            if (days[i].low < lo) lo = days[i].low;
            if (days[i].isUp) upDays++;
        }
        const latest = days[0];
        const oldest = days[days.length - 1];

        // 完整輸出「每一個」已載入交易日（無筆數截斷），讓 Gemini 看見全部每一天的單日明細
        const allDaysLines = days.map(d => {
            const wd = CH_WEEKDAY_ZH[new Date(d.dateStr + 'T00:00:00Z').getUTCDay()];
            const gapPct = (d.prevClose && d.prevClose > 0) ? (((d.open - d.prevClose) / d.prevClose) * 100) : 0;
            const ampPct = (d.prevClose && d.prevClose > 0) ? (((d.high - d.low) / d.prevClose) * 100) : 0;
            const kType = Math.abs(d.close - d.open) <= 1e-6 ? '十字' : (d.close > d.open ? '陽(收>開)' : '陰(收<開)');
            return `${d.dateStr}(週${wd}) 開:${d.open.toFixed(2)} 高:${d.high.toFixed(2)} 低:${d.low.toFixed(2)} 收:${d.close.toFixed(2)} 昨收:${d.prevClose.toFixed(2)} 跳空:${gapPct >= 0 ? '+' : ''}${gapPct.toFixed(2)}% 漲跌:${d.changePct >= 0 ? '+' : ''}${d.changePct.toFixed(2)}% 振幅:${ampPct.toFixed(2)}% ${kType} 上影:${d.upperShadowPct.toFixed(1)}% 下影:${d.lowerShadowPct.toFixed(1)}% 實體:${d.bodyPct.toFixed(1)}%`;
        }).join('\n');

        const filterStateDesc = cfg.activeCount > 0
            ? `目前畫面啟用 ${cfg.activeCount} 項篩選條件${cfg.geminiRule ? `（含 Gemini 特殊篩選：「${cfg.geminiRule.label}」）` : ''}，畫面顯示 ${matched.length} / ${days.length} 天；目前畫面顯示日期：[${matched.map(d => d.dateStr).join(', ')}]`
            : `目前畫面未套用任何篩選（顯示全部 ${days.length} 天）`;

        return [
            `【自選資產卡片 → 歷史分頁完整數據】`,
            `標的代號：${cached.symbol}（共 ${days.length} 個交易日完整明細，區間 ${oldest.dateStr} ~ ${latest.dateStr}，無任何省略）`,
            `最新收盤：${latest.close.toFixed(2)}（單日 ${latest.changePct >= 0 ? '+' : ''}${latest.changePct.toFixed(2)}%）｜期間最高：${hi.toFixed(2)}｜期間最低：${lo.toFixed(2)}｜上漲天數佔比：${((upDays / days.length) * 100).toFixed(1)}%`,
            filterStateDesc,
            `【全部 ${days.length} 個交易日逐日明細（由新到舊）】`,
            allDaysLines
        ].join('\n');
    }

    async function askChHistoryGemini() {
        const input = document.getElementById('ch-gemini-input');
        const out = document.getElementById('ch-gemini-output');
        const card = document.getElementById('ch-gemini-reply-card');
        if (!input || !out) return;
        const q = input.value.trim();
        if (!q) return;

        if (card) card.classList.add('show');
        const msgId = 'ch-ai-' + Date.now();
        const safeQ = escapeHtml(q);

        if (q === '使用說明' && typeof USAGE_MANUAL_TEXT === 'string') {
            out.innerHTML += `${out.innerHTML ? '<br>' : ''}<span style="color:#fff">> ${safeQ}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span id="${msgId}-text" style="color:#ddd"></span></div>`;
            input.value = '';
            out.scrollTop = out.scrollHeight;
            if (typeof typewriterRender === 'function') {
                await typewriterRender(document.getElementById(`${msgId}-text`), USAGE_MANUAL_TEXT, 50);
            }
            return;
        }

        let key = localStorage.getItem('MY_GEMINI_KEY') || prompt('請輸入 Gemini API Key：');
        if (!key) return;
        localStorage.setItem('MY_GEMINI_KEY', key);

        out.innerHTML += `${out.innerHTML ? '<br>' : ''}<span style="color:#fff">> ${safeQ}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span style="color:#777">分析全部歷史行情中...</span></div>`;
        input.value = '';
        out.scrollTop = out.scrollHeight;

        const histCtx = buildChHistoryPromptContext();
        const fullPrompt = `你是一位頂尖的量化與技術面金融交易顧問。使用者正在檢視「自選資產卡片 → 歷史」清單，下方已完整提供該標的「每一個交易日」的逐日明細（無任何截斷）。請根據全部數據精準回答使用者的問題（約 150~220 字內，條理分明、直接切入重點）。

【特殊篩選指令規範（重要）】
1. 只有當使用者在提問中明確或隱含要求「篩選／過濾／挑出／只顯示／套用／找出特定條件的日子在清單中顯示」（包含單日條件、跨日連漲連跌、跳空缺口、K線型態、星期幾等任何自訂條件）時，請逐一檢查下方全部交易日找出所有符合的日期，並在你的文字回覆「最末端」換行附上一組 <GEMINI_FILTER> 標籤（請勿包在程式碼區塊內，且正文不要提及標籤語法）：
<GEMINI_FILTER>{"action":"apply","label":"簡短條件名稱(14字內)","replaceFilters":true,"dates":["YYYY-MM-DD","YYYY-MM-DD"]}</GEMINI_FILTER>
   - "dates" 必須填入所有符合條件的完整 "YYYY-MM-DD" 日期陣列（若使用者要求「在目前篩選結果中再進一步篩選…」，請直接從目前畫面顯示日期中計算交集填入 "dates"，並維持 "replaceFilters":true）。
   - 若使用者要求「清除／取消／關閉特殊篩選、恢復顯示全部」，請於最末端附上：
<GEMINI_FILTER>{"action":"clear"}</GEMINI_FILTER>
2. 若使用者只是單純詢問分析、統計或行情看法，並未要求變更或篩選清單顯示，請「不要」輸出 <GEMINI_FILTER> 標籤。

${histCtx}

用戶問題：${q}`;

        if (typeof callGeminiAPI === 'function') {
            await callGeminiAPI(fullPrompt, msgId, out, key, undefined, undefined, q, (rawReply) => {
                const { cleanText, directive } = extractGeminiFilterDirective(rawReply);
                let appliedChipHtml = '';
                let historySuffix = '';

                if (directive && chCurrentTicker && chDataCache.has(chCurrentTicker)) {
                    const act = String(directive.action || 'apply').toLowerCase();
                    if (act === 'clear') {
                        clearChGeminiSpecialFilter(false);
                        appliedChipHtml = `<div class="ch-gemini-applied-chip"><img src="gemini.png" width="11" height="11" alt=""> 已清除 Gemini 特殊篩選</div>`;
                        historySuffix = '\n（系統已依此清除特殊篩選）';
                    } else if (Array.isArray(directive.dates)) {
                        const applied = applyChGeminiSpecialFilter(
                            directive.label,
                            directive.dates,
                            directive.replaceFilters !== false
                        );
                        if (applied) {
                            appliedChipHtml = `<div class="ch-gemini-applied-chip"><img src="gemini.png" width="11" height="11" alt=""> 已套用特殊篩選：<b>${escapeHtml(applied.label)}</b>（共 ${applied.datesList.length} 天）</div>`;
                            historySuffix = `\n（系統已套用特殊篩選「${applied.label}」，共 ${applied.datesList.length} 天：${applied.datesList.join(', ')}）`;
                        }
                    }
                }

                const visibleProse = cleanText || (appliedChipHtml ? '已依您的條件完成歷史交易日篩選並套用至下方清單。' : '');
                return {
                    displayText: visibleProse,
                    historyText: visibleProse + historySuffix,
                    afterRender: appliedChipHtml ? (msgEl) => {
                        if (!msgEl) return;
                        const wrap = document.createElement('div');
                        wrap.innerHTML = appliedChipHtml;
                        msgEl.appendChild(wrap.firstElementChild);
                    } : null
                };
            });
        }
    }
    window.askChHistoryGemini = askChHistoryGemini;

    // ============================================================
    // 2. 與下單區同款的標的選取器（最近選過／已釘選／Yahoo 即時搜尋）
    // ============================================================
    function renderChTickerDefaultLists() {
        const recent = (state && state.recentTickers) || [];
        const pinned = (state && state.cardTickers) || [];
        const recTitle = document.getElementById('ch-recent-group-title');
        const recList = document.getElementById('ch-recent-tickers-list');
        const pinTitle = document.getElementById('ch-pinned-group-title');
        const pinList = document.getElementById('ch-pinned-tickers-list');
        if (recTitle && recList) {
            recTitle.style.display = recent.length ? 'block' : 'none';
            recList.style.display = recent.length ? 'block' : 'none';
            recList.innerHTML = recent.map(t =>
                `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(t)}')"><span style="font-weight:bold; color:var(--color-buy)">${escapeHtml(t)}</span><span style="color:#888; font-size:11px;">最近選取</span></div>`
            ).join('');
        }
        if (pinTitle && pinList) {
            pinTitle.style.display = pinned.length ? 'block' : 'none';
            pinList.style.display = pinned.length ? 'block' : 'none';
            pinList.innerHTML = pinned.map(t =>
                `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(t)}')"><span style="font-weight:bold; color:var(--color-acc)">${escapeHtml(t)}</span><span style="color:#888; font-size:11px;">已釘選</span></div>`
            ).join('');
        }
    }

    function toggleChTickerDropdown() {
        const dd = document.getElementById('ch-ticker-dropdown');
        if (!dd) return;
        if (!dd.classList.contains('show')) {
            renderChTickerDefaultLists();
            dd.classList.add('show');
        } else {
            dd.classList.remove('show');
        }
    }
    window.toggleChTickerDropdown = toggleChTickerDropdown;

    function selectChTicker(rawTicker) {
        const t = String(rawTicker || '').trim().toUpperCase();
        if (!t) return;
        if (chGeminiSpecialFilter && chGeminiSpecialFilter.ticker !== t) {
            clearChGeminiSpecialFilter(true);
        }
        chCurrentTicker = t;
        const inp = document.getElementById('ch-ticker-input');
        if (inp) inp.value = t;
        const dd = document.getElementById('ch-ticker-dropdown');
        if (dd) dd.classList.remove('show');

        renderChTickerDefaultLists();
        if (typeof addToRecentlySelected === 'function') addToRecentlySelected(t);

        const jumpInput = document.getElementById('ch-jump-date');
        if (jumpInput) {
            jumpInput.value = '';
            if (typeof syncDatePickerDisplay === 'function') syncDatePickerDisplay(jumpInput);
        }

        const listEl = document.getElementById('ch-list-wrap');
        if (listEl) listEl.scrollTop = 0;

        // 已載入過的標的直接讀取暫存（若處於盤中交易時間則僅更新今天），不重新讀取整份歷史
        loadCardHistoryData(t, false);
    }
    window.selectChTicker = selectChTicker;

    (function bindChTickerInputEvents() {
        const inp = document.getElementById('ch-ticker-input');
        if (!inp) return;

        inp.addEventListener('focus', () => {
            renderChTickerDefaultLists();
        });

        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const val = inp.value.trim().toUpperCase();
                if (val) {
                    inp.blur();
                    selectChTicker(val);
                }
            }
        });

        inp.addEventListener('input', (e) => {
            const query = e.target.value.trim().toUpperCase();
            const dd = document.getElementById('ch-ticker-dropdown');
            const liveList = document.getElementById('ch-live-search-list');
            if (dd) dd.classList.add('show');

            ['ch-recent-group-title', 'ch-recent-tickers-list', 'ch-pinned-group-title', 'ch-pinned-tickers-list'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });

            clearTimeout(chSearchDebounceTimer);
            if (!query) {
                renderChTickerDefaultLists();
                if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#666;">輸入代號以搜尋全球市場...</div>`;
                return;
            }
            if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${escapeHtml(query)}...</div>`;
            chSearchDebounceTimer = setTimeout(async () => {
                try {
                    const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                    const res = await fetch(proxyUrl, { cache: 'no-store' });
                    const json = await res.json();
                    if (inp.value.trim().toUpperCase() !== query) return;
                    if (json.quotes && json.quotes.length > 0) {
                        liveList.innerHTML = json.quotes.map(q =>
                            `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(q.symbol)}')"><div><strong style="color:#fff">${escapeHtml(q.symbol)}</strong> <span style="color:#888; font-size:11px">${escapeHtml(q.shortname || '')}</span></div><span style="color:var(--color-acc); font-size:11px">${escapeHtml(q.exchDisp || '')}</span></div>`
                        ).join('');
                    } else {
                        liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>`;
                    }
                } catch (err) {
                    if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`;
                }
            }, 300);
        });

        document.addEventListener('click', (e) => {
            const wrapper = document.getElementById('ch-ticker-wrapper');
            const dd = document.getElementById('ch-ticker-dropdown');
            if (wrapper && dd && !wrapper.contains(e.target)) dd.classList.remove('show');

            const fltPanel = document.getElementById('ch-filter-panel');
            const fltBtn = document.getElementById('ch-filter-toggle-btn');
            const numpad = document.getElementById('glass-numpad');
            if (fltPanel && fltPanel.classList.contains('open') &&
                !fltPanel.contains(e.target) &&
                !(fltBtn && fltBtn.contains(e.target)) &&
                !(numpad && numpad.contains(e.target))) {
                toggleChFilterPanel(false);
            }

            const benchBtn = document.getElementById('ch-day-benchmark-btn');
            const benchDd = document.getElementById('ch-day-benchmark-dropdown');
            if (benchBtn && benchDd && !benchBtn.contains(e.target) && !benchDd.contains(e.target)) {
                benchDd.classList.remove('show');
            }
        });
    })();

    // ============================================================
    // 3. 漲跌可勾選篩選（上漲 >/<、下跌 >/<）＆ K 棒影線／實體佔比篩選器
    // ============================================================
    function computeCandleRatios(open, high, low, close) {
        const range = high - low;
        if (!(range > 1e-9)) {
            return { upperShadowPct: 0, lowerShadowPct: 0, bodyPct: 0 };
        }
        const top = Math.max(open, close);
        const bot = Math.min(open, close);
        return {
            upperShadowPct: Math.max(0, ((high - top) / range) * 100),
            lowerShadowPct: Math.max(0, ((bot - low) / range) * 100),
            bodyPct: Math.max(0, ((top - bot) / range) * 100)
        };
    }

    function parseOptionalPctValue(elId) {
        const valEl = document.getElementById(elId);
        const raw = valEl ? valEl.value.replace(/%/g, '').trim() : '';
        if (raw === '') return null;
        const num = parseFloat(raw);
        return Number.isFinite(num) ? Math.abs(num) : null;
    }

    function onChDirRuleInput(dir, fromTextInput) {
        const chkEl = document.getElementById(`ch-flt-${dir}-chk`);
        const val = parseOptionalPctValue(`ch-flt-${dir}-val`);
        if (chkEl && val !== null && !chkEl.checked && fromTextInput) {
            chkEl.checked = true;
        }
        applyChFilters();
    }
    window.onChDirRuleInput = onChDirRuleInput;

    function readChFilterConfig() {
        syncChGeminiFilterRowUI();
        const geminiChkEl = document.getElementById('ch-flt-gemini-chk');
        const hasValidGeminiFilter = !!(chGeminiSpecialFilter && (!chCurrentTicker || chGeminiSpecialFilter.ticker === chCurrentTicker));
        const geminiRule = (hasValidGeminiFilter && geminiChkEl && geminiChkEl.checked) ? chGeminiSpecialFilter : null;

        const patternRules = [];
        ['hh', 'hl', 'll', 'lh'].forEach(k => {
            const chkEl = document.getElementById(`ch-flt-pat-${k}`);
            const wrapEl = document.getElementById(`ch-flt-pat-wrap-${k}`);
            const isChecked = !!(chkEl && chkEl.checked);
            if (wrapEl) wrapEl.classList.toggle('checked', isChecked);
            if (isChecked) patternRules.push(k);
        });

        const readDirRule = (key) => {
            const chkEl = document.getElementById(`ch-flt-${key}-chk`);
            const itemEl = document.getElementById(`ch-flt-item-${key}`);
            const opEl = document.getElementById(`ch-flt-${key}-op`);
            const checked = !!(chkEl && chkEl.checked);
            if (itemEl) itemEl.classList.toggle('checked', checked);
            if (!checked) return null;
            return { op: (opEl && opEl.value === 'lt') ? 'lt' : 'gt', val: parseOptionalPctValue(`ch-flt-${key}-val`) };
        };

        const upRule = readDirRule('up');
        const downRule = readDirRule('down');
        const openUpRule = readDirRule('open-up');
        const openDownRule = readDirRule('open-down');

        const readRatio = (prefix, prop) => {
            const opEl = document.getElementById(`ch-flt-${prefix}-op`);
            const val = parseOptionalPctValue(`ch-flt-${prefix}-val`);
            if (val === null) return null;
            return { prop, op: (opEl && opEl.value === 'lt') ? 'lt' : 'gt', val };
        };
        const ratioRules = [
            readRatio('upper', 'upperShadowPct'),
            readRatio('lower', 'lowerShadowPct'),
            readRatio('body', 'bodyPct')
        ].filter(Boolean);

        const activeCount = (geminiRule ? 1 : 0)
            + patternRules.length
            + (upRule ? 1 : 0)
            + (downRule ? 1 : 0)
            + (openUpRule ? 1 : 0)
            + (openDownRule ? 1 : 0)
            + ratioRules.length;
        return { geminiRule, patternRules, upRule, downRule, openUpRule, openDownRule, ratioRules, activeCount };
    }

    // 開高／開低（開盤價對比昨收價）× 走高／走低（收盤價對比開盤價）
    function getDayOpenWalkPattern(day) {
        if (!day || !(day.prevClose > 0) || !(day.open > 0)) return null;
        const openDiff = day.open - day.prevClose;
        const walkDiff = day.close - day.open;
        if (openDiff > 1e-6 && walkDiff > 1e-6) return 'hh'; // 開高走高
        if (openDiff > 1e-6 && walkDiff < -1e-6) return 'hl'; // 開高走低
        if (openDiff < -1e-6 && walkDiff < -1e-6) return 'll'; // 開低走低
        if (openDiff < -1e-6 && walkDiff > 1e-6) return 'lh'; // 開低走高
        return null;
    }

    function matchesUpRule(day, upRule) {
        if (!day.isUp) return false;
        if (upRule.val === null) return true;
        return upRule.op === 'gt' ? (day.changePct > upRule.val) : (day.changePct < upRule.val);
    }

    function matchesDownRule(day, downRule) {
        if (day.isUp || !(day.changePct < 0)) return false;
        if (downRule.val === null) return true;
        const dropMag = Math.abs(day.changePct);
        return downRule.op === 'gt' ? (dropMag > downRule.val) : (dropMag < downRule.val);
    }

    function matchesOpenUpRule(day, openUpRule) {
        if (!day || !(day.prevClose > 0) || !(day.open > day.prevClose + 1e-6)) return false;
        if (openUpRule.val === null) return true;
        const openPct = ((day.open - day.prevClose) / day.prevClose) * 100;
        return openUpRule.op === 'gt' ? (openPct > openUpRule.val) : (openPct < openUpRule.val);
    }

    function matchesOpenDownRule(day, openDownRule) {
        if (!day || !(day.prevClose > 0) || !(day.open < day.prevClose - 1e-6)) return false;
        if (openDownRule.val === null) return true;
        const openDropMag = Math.abs(((day.open - day.prevClose) / day.prevClose) * 100);
        return openDownRule.op === 'gt' ? (openDropMag > openDownRule.val) : (openDropMag < openDownRule.val);
    }

    function doesDayMatchChFilters(day, cfg) {
        if (!cfg || cfg.activeCount === 0) return true;

        if (cfg.geminiRule && !cfg.geminiRule.datesSet.has(day.dateStr)) {
            return false;
        }

        if (cfg.patternRules && cfg.patternRules.length > 0) {
            const pat = getDayOpenWalkPattern(day);
            if (!pat || !cfg.patternRules.includes(pat)) return false;
        }

        if (cfg.upRule && cfg.downRule) {
            if (!matchesUpRule(day, cfg.upRule) && !matchesDownRule(day, cfg.downRule)) return false;
        } else if (cfg.upRule) {
            if (!matchesUpRule(day, cfg.upRule)) return false;
        } else if (cfg.downRule) {
            if (!matchesDownRule(day, cfg.downRule)) return false;
        }

        if (cfg.openUpRule && cfg.openDownRule) {
            if (!matchesOpenUpRule(day, cfg.openUpRule) && !matchesOpenDownRule(day, cfg.openDownRule)) return false;
        } else if (cfg.openUpRule) {
            if (!matchesOpenUpRule(day, cfg.openUpRule)) return false;
        } else if (cfg.openDownRule) {
            if (!matchesOpenDownRule(day, cfg.openDownRule)) return false;
        }

        for (let i = 0; i < cfg.ratioRules.length; i++) {
            const r = cfg.ratioRules[i];
            const v = day[r.prop] || 0;
            if (r.op === 'gt' && !(v > r.val)) return false;
            if (r.op === 'lt' && !(v < r.val)) return false;
        }
        return true;
    }

    function toggleChFilterPanel(forceOpen) {
        const panel = document.getElementById('ch-filter-panel');
        const btn = document.getElementById('ch-filter-toggle-btn');
        if (!panel) return;
        const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !panel.classList.contains('open');
        panel.classList.toggle('open', willOpen);
        panel.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
        if (btn) btn.classList.toggle('open', willOpen);
    }
    window.toggleChFilterPanel = toggleChFilterPanel;

    function syncChFilterBadgeAndSummary(totalCount, matchedCount, activeRuleCount) {
        const btn = document.getElementById('ch-filter-toggle-btn');
        const txt = document.getElementById('ch-filter-btn-text');
        const sum = document.getElementById('ch-filter-summary');
        if (btn) btn.classList.toggle('active', activeRuleCount > 0);
        if (txt) txt.textContent = activeRuleCount > 0 ? `篩選(${activeRuleCount})` : '篩選';
        if (sum) {
            if (!chCurrentTicker) {
                sum.textContent = activeRuleCount > 0 ? `尚未選擇代號（已設定 ${activeRuleCount} 項）` : '尚未選擇代號';
                sum.style.color = activeRuleCount > 0 ? 'var(--color-acc)' : '#888';
            } else {
                sum.textContent = activeRuleCount > 0
                    ? `符合篩選：${matchedCount} / ${totalCount} 天`
                    : `全部顯示（共 ${totalCount} 天）`;
                sum.style.color = activeRuleCount > 0 ? 'var(--color-acc)' : '#888';
            }
        }
    }

    function applyChFilters() {
        const cached = chCurrentTicker ? chDataCache.get(chCurrentTicker) : null;
        if (!cached) {
            const cfg = readChFilterConfig();
            syncChFilterBadgeAndSummary(0, 0, cfg.activeCount);
            return;
        }
        renderCardHistoryRows(cached);
    }
    window.applyChFilters = applyChFilters;

    function resetChFilters() {
        chGeminiSpecialFilter = null;
        const geminiChkEl = document.getElementById('ch-flt-gemini-chk');
        if (geminiChkEl) geminiChkEl.checked = false;
        resetManualFilterInputsOnly();
        syncChGeminiFilterRowUI();
        applyChFilters();
    }
    window.resetChFilters = resetChFilters;

    // ============================================================
    // 4. 時區轉換快取與「是否處於交易時段」判定
    // ============================================================
    const tzFormatterMap = new Map();
    const tzHourOffsetCache = new Map();

    function getTzFormatter(tz) {
        if (!tzFormatterMap.has(tz)) {
            try {
                tzFormatterMap.set(tz, new Intl.DateTimeFormat('en-US', {
                    timeZone: tz,
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                }));
            } catch (e) {
                tzFormatterMap.set(tz, new Intl.DateTimeFormat('en-US', {
                    timeZone: 'America/New_York',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                }));
            }
        }
        return tzFormatterMap.get(tz);
    }

    function getTzOffsetSec(tz, utcSec) {
        const hourBucket = Math.floor(utcSec / 3600);
        const key = `${tz}|${hourBucket}`;
        if (tzHourOffsetCache.has(key)) return tzHourOffsetCache.get(key);
        const refSec = hourBucket * 3600 + 1800;
        const parts = getTzFormatter(tz).formatToParts(new Date(refSec * 1000));
        const mp = {};
        for (let i = 0; i < parts.length; i++) mp[parts[i].type] = parts[i].value;
        const hr = parseInt(mp.hour, 10) === 24 ? 0 : parseInt(mp.hour, 10);
        const localAsUtcSec = Date.UTC(+mp.year, +mp.month - 1, +mp.day, hr, +mp.minute, +mp.second) / 1000;
        const offsetSec = Math.round((localAsUtcSec - refSec) / 60) * 60;
        if (tzHourOffsetCache.size > 15000) tzHourOffsetCache.clear();
        tzHourOffsetCache.set(key, offsetSec);
        return offsetSec;
    }

    function utcSecToMarketDateParts(utcSec, tz) {
        const localSec = utcSec + getTzOffsetSec(tz, utcSec);
        const d = new Date(localSec * 1000);
        const yyyy = String(d.getUTCFullYear());
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const hh = d.getUTCHours();
        const mi = d.getUTCMinutes();
        return {
            dateStr: `${yyyy}-${mm}-${dd}`,
            year: yyyy,
            mmdd: `${mm}/${dd}`,
            weekday: d.getUTCDay(), // 0=Sun .. 6=Sat
            minuteOfDay: hh * 60 + mi
        };
    }

    function guessDefaultTimezone(symbol) {
        const s = String(symbol || '').toUpperCase();
        if (/\.(TW|TWO)$/.test(s) || s === '^TWII') return 'Asia/Taipei';
        if (/\.T$/.test(s)) return 'Asia/Tokyo';
        if (/\.HK$/.test(s)) return 'Asia/Hong_Kong';
        return 'America/New_York';
    }

    // 判斷目前當下是否處於該標的的正規交易時段（優先依 Yahoo marketState === 'REGULAR'，並搭配交易所當地時鐘判斷開收盤跨界）
    function isExchangeClockInRth(tz, symbol) {
        const s = String(symbol || '').toUpperCase();
        if (/-USD$/i.test(s)) return true; // 加密貨幣全天候交易
        const nowSec = Math.floor(Date.now() / 1000);
        const p = utcSecToMarketDateParts(nowSec, tz);
        if (p.weekday === 0 || p.weekday === 6) return false;
        const m = p.minuteOfDay;
        if (tz === 'Asia/Taipei') return m >= 538 && m <= 816;     // 08:58 ~ 13:36
        if (tz === 'Asia/Tokyo') return m >= 538 && m <= 936;      // 08:58 ~ 15:36
        if (tz === 'Asia/Hong_Kong') return m >= 568 && m <= 972;  // 09:28 ~ 16:12
        if (tz === 'America/New_York') return m >= 568 && m <= 966;// 09:28 ~ 16:06
        return m >= 480 && m <= 1020;
    }

    function shouldRefreshTodayOnly(cached) {
        if (!cached) return false;
        if (cached.marketState === 'REGULAR') return true;
        // 若先前抓到的狀態是假日休市（CLOSED）且已經確認過今天沒開盤，避免在國定假日反覆輪詢
        if (cached._holidayCheckedDate === utcSecToMarketDateParts(Math.floor(Date.now() / 1000), cached.exchangeTz).dateStr) {
            return false;
        }
        return isExchangeClockInRth(cached.exchangeTz, cached.symbol);
    }

    // ============================================================
    // 5. 資料抓取引擎：優先 Alpaca API → 無法使用部分改 Yahoo Finance；優先 1分K 以此類推
    // ============================================================
    function canAttemptAlpacaForSymbol(symbol) {
        if (typeof simShouldUseAlpaca !== 'function' || !simShouldUseAlpaca(symbol)) return false;
        const s = String(symbol || '').trim().toUpperCase();
        if (!s || s.startsWith('^') || s.includes('=') || /\.(TW|TWO|T|HK|L|SS|SZ|KS|AX|TO)$/i.test(s) || /-USD$/i.test(s)) return false;
        return true;
    }

    async function chFetchAlpacaSegment(symbol, p1Sec, p2Sec, timeframe, rthOnly) {
        const cfg = simGetAlpacaConfig();
        const minAlpacaSec = 1451606400; // 2016-01-01T00:00:00Z
        const maxDelayedSec = Math.floor((Date.now() - 16 * 60 * 1000) / 1000);
        const safeP2 = timeframe === '1Day' ? Math.floor(Date.now() / 1000) : Math.min(p2Sec, maxDelayedSec);
        const safeP1 = Math.max(minAlpacaSec, p1Sec);
        if (safeP2 <= safeP1) return [];

        const startIso = new Date(safeP1 * 1000).toISOString();
        const endIso = new Date(safeP2 * 1000).toISOString();
        const cleanSym = String(symbol || '').trim().toUpperCase();

        let feed = 'sip';
        let pageToken = null;
        let pageCount = 0;
        const maxPages = 40;
        const out = [];

        while (pageCount < maxPages) {
            pageCount++;
            const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(cleanSym)}/bars?timeframe=${timeframe}&start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}&limit=10000&adjustment=${encodeURIComponent(cfg.adjustment || 'split')}&feed=${feed}${pageToken ? '&page_token=' + encodeURIComponent(pageToken) : ''}`;
            const res = await fetch(url, {
                cache: 'no-store',
                headers: {
                    'APCA-API-KEY-ID': cfg.keyId,
                    'APCA-API-SECRET-KEY': cfg.secretKey,
                    'Accept': 'application/json'
                }
            });
            if (!res.ok) {
                if ((res.status === 403 || res.status === 422) && feed === 'sip') {
                    feed = 'iex';
                    pageCount--;
                    continue;
                }
                throw new Error(`Alpaca HTTP ${res.status}`);
            }
            const j = await res.json();
            const bars = j.bars || [];
            for (let i = 0; i < bars.length; i++) {
                const b = bars[i];
                if (b.c == null) continue;
                const utcSec = Math.floor(Date.parse(b.t) / 1000);
                if (timeframe !== '1Day' && rthOnly) {
                    const parts = utcSecToMarketDateParts(utcSec, 'America/New_York');
                    if (timeframe === '1Hour') {
                        if (parts.minuteOfDay < 540 || parts.minuteOfDay > 900) continue;
                    } else {
                        if (parts.minuteOfDay < 570 || parts.minuteOfDay >= 960) continue;
                    }
                }
                out.push({
                    tSec: utcSec,
                    o: b.o ?? b.c,
                    h: b.h ?? Math.max(b.o ?? b.c, b.c),
                    l: b.l ?? Math.min(b.o ?? b.c, b.c),
                    c: b.c
                });
            }
            pageToken = j.next_page_token || null;
            if (!pageToken || !bars.length) break;
        }
        return out;
    }

    async function chFetchAlpacaIntradayRange(symbol, startSec, endSec) {
        const cfg = simGetAlpacaConfig();
        const rthOnly = cfg.rthOnly !== false;
        const tfChain = [
            { tf: '1Min', gran: '1m' },
            { tf: '5Min', gran: '5m' },
            { tf: '1Hour', gran: '60m' }
        ];
        for (const item of tfChain) {
            try {
                const span = endSec - startSec;
                const numChunks = (item.gran === '1m' && span > 45 * 86400) ? Math.min(6, Math.ceil(span / (90 * 86400))) : 1;
                const chunkSize = Math.ceil(span / numChunks);
                const promises = [];
                for (let k = 0; k < numChunks; k++) {
                    const c1 = startSec + k * chunkSize;
                    const c2 = Math.min(endSec, c1 + chunkSize);
                    if (c2 > c1) promises.push(chFetchAlpacaSegment(symbol, c1, c2, item.tf, rthOnly));
                }
                const chunks = await Promise.all(promises);
                const merged = [];
                for (let k = 0; k < chunks.length; k++) {
                    const arr = chunks[k];
                    for (let j = 0; j < arr.length; j++) merged.push(arr[j]);
                }
                if (merged.length > 0) {
                    merged.sort((a, b) => a.tSec - b.tSec);
                    return { bars: merged, gran: item.gran, source: 'Alpaca' };
                }
            } catch (e) {
                if (/HTTP (401|403|404|422)/.test(String(e && e.message))) break;
            }
        }
        return null;
    }

    async function chFetchYahooChart(symbol, queryParams) {
        const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?${queryParams}`)}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('Yahoo HTTP ' + res.status);
        const j = await res.json();
        const r = j && j.chart && j.chart.result ? j.chart.result[0] : null;
        if (!r) return null;
        const ts = r.timestamp || [];
        const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
        const opens = q.open || [], highs = q.high || [], lows = q.low || [], closes = q.close || [];
        const bars = [];
        for (let i = 0; i < ts.length; i++) {
            const c = closes[i];
            if (c == null || !isFinite(c)) continue;
            const o = (opens[i] != null && isFinite(opens[i])) ? opens[i] : c;
            const h = (highs[i] != null && isFinite(highs[i])) ? highs[i] : Math.max(o, c);
            const l = (lows[i] != null && isFinite(lows[i])) ? lows[i] : Math.min(o, c);
            bars.push({ tSec: ts[i], o, h, l, c });
        }
        return { meta: r.meta || {}, bars };
    }

    async function chFetchYahoo1mRange(symbol, startSec, endSec) {
        const nowSec = Math.floor(Date.now() / 1000);
        const s1 = Math.max(startSec, nowSec - 29 * 86400);
        const s2 = Math.min(endSec, nowSec + 3600);
        if (s2 <= s1) return [];
        const step = Math.floor(6.5 * 86400);
        const promises = [];
        for (let cur = s1; cur < s2; cur += step) {
            const segEnd = Math.min(s2, cur + step);
            promises.push(chFetchYahooChart(symbol, `period1=${cur}&period2=${segEnd}&interval=1m`).catch(() => null));
        }
        const results = await Promise.all(promises);
        const map = new Map();
        results.forEach(r => {
            if (!r || !r.bars) return;
            for (let i = 0; i < r.bars.length; i++) map.set(r.bars[i].tSec, r.bars[i]);
        });
        return [...map.values()].sort((a, b) => a.tSec - b.tSec);
    }

    async function chFetchYahooIntradayCascade(symbol, startSec, endSec) {
        const nowSec = Math.floor(Date.now() / 1000);
        const p5mStart = Math.max(startSec, nowSec - 59 * 86400);
        const p60mStart = Math.max(startSec, nowSec - 729 * 86400);

        const [bars1m, res5mOrFallback, res60m] = await Promise.all([
            (endSec > nowSec - 29 * 86400) ? chFetchYahoo1mRange(symbol, startSec, endSec).catch(() => []) : Promise.resolve([]),
            (endSec > nowSec - 59 * 86400 && p5mStart < endSec) ? (async () => {
                for (const intv of ['5m', '15m', '30m']) {
                    try {
                        const r = await chFetchYahooChart(symbol, `period1=${p5mStart}&period2=${Math.min(endSec, nowSec + 3600)}&interval=${intv}`);
                        if (r && r.bars && r.bars.length > 0) return { gran: intv, bars: r.bars };
                    } catch (e) {}
                }
                return { gran: '5m', bars: [] };
            })() : Promise.resolve({ gran: '5m', bars: [] }),
            (endSec > nowSec - 729 * 86400 && p60mStart < endSec)
                ? chFetchYahooChart(symbol, `period1=${p60mStart}&period2=${Math.min(endSec, nowSec + 3600)}&interval=60m`).catch(() => null)
                : Promise.resolve(null)
        ]);

        return {
            bars1m: bars1m || [],
            midGran: res5mOrFallback ? res5mOrFallback.gran : '5m',
            barsMid: (res5mOrFallback && res5mOrFallback.bars) || [],
            bars60m: (res60m && res60m.bars) || []
        };
    }

    function buildTickerCandidates(rawSymbol) {
        const s = String(rawSymbol || '').trim().toUpperCase();
        if (/^\d{4,6}[A-Z]?$/.test(s)) return [`${s}.TW`, `${s}.TWO`, s];
        return [s];
    }

    function groupBarsByMarketDay(bars, tz) {
        const dayMap = new Map();
        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            const { dateStr } = utcSecToMarketDateParts(b.tSec, tz);
            let arr = dayMap.get(dateStr);
            if (!arr) { arr = []; dayMap.set(dateStr, arr); }
            arr.push(b);
        }
        return dayMap;
    }

    function buildDayEntry(dStr, open, high, low, close, prevClose, gran, dataSource, intradayBars, symbol, tz, meta) {
        const changeDiff = (prevClose && prevClose > 0) ? (close - prevClose) : 0;
        const changePct = (prevClose && prevClose > 0) ? (changeDiff / prevClose) * 100 : 0;
        const isUp = (prevClose && prevClose > 0) ? (close >= prevClose) : (close >= open);
        const isCandleUp = Math.abs(close - open) > 1e-9 ? (close > open) : isUp;
        const ratios = computeCandleRatios(open, high, low, close);
        return {
            symbol: symbol || '',
            tz: tz || '',
            meta: meta || null,
            dateStr: dStr,
            year: dStr.slice(0, 4),
            mmdd: `${dStr.slice(5, 7)}/${dStr.slice(8, 10)}`,
            open,
            high,
            low,
            close,
            prevClose,
            changeDiff,
            changePct,
            isUp,
            isCandleUp,
            upperShadowPct: ratios.upperShadowPct,
            lowerShadowPct: ratios.lowerShadowPct,
            bodyPct: ratios.bodyPct,
            granularity: gran,
            source: dataSource,
            bars: intradayBars
        };
    }

    async function fetchCardHistoryWindow(rawSymbol, startSec, endSec) {
        const candidates = buildTickerCandidates(rawSymbol);
        let resolvedSymbol = candidates[0];
        let yahooDailyRes = null;

        const dailyLookbackSec = startSec - 20 * 86400;
        for (const cand of candidates) {
            try {
                const r = await chFetchYahooChart(cand, `period1=${dailyLookbackSec}&period2=${endSec + 86400}&interval=1d`);
                if (r && r.bars && r.bars.length > 0) {
                    resolvedSymbol = cand;
                    yahooDailyRes = r;
                    break;
                }
            } catch (e) {}
        }

        const yhMeta = (yahooDailyRes && yahooDailyRes.meta) || {};
        const exchangeTz = yhMeta.exchangeTimezoneName || guessDefaultTimezone(resolvedSymbol);
        const marketState = yhMeta.marketState || '';
        const tryAlpaca = canAttemptAlpacaForSymbol(resolvedSymbol);

        let alpacaDailyBars = [];
        let alpacaIntraday = null;
        let yahooRecent1m = [];
        let yahooCascade = null;

        if (tryAlpaca) {
            const cfg = simGetAlpacaConfig();
            const [alpDaily, alpIntra, yhRecent] = await Promise.all([
                chFetchAlpacaSegment(resolvedSymbol, dailyLookbackSec, endSec, '1Day', cfg.rthOnly !== false).catch(() => []),
                chFetchAlpacaIntradayRange(resolvedSymbol, startSec, endSec).catch(() => null),
                chFetchYahooChart(resolvedSymbol, `range=5d&interval=1m`).catch(() => null)
            ]);
            alpacaDailyBars = alpDaily || [];
            alpacaIntraday = alpIntra;
            yahooRecent1m = (yhRecent && yhRecent.bars) || [];
        }

        if (!alpacaIntraday || !alpacaIntraday.bars || alpacaIntraday.bars.length === 0) {
            yahooCascade = await chFetchYahooIntradayCascade(resolvedSymbol, startSec, endSec);
        }

        const dailyMap = new Map();
        if (yahooDailyRes && yahooDailyRes.bars) {
            for (let i = 0; i < yahooDailyRes.bars.length; i++) {
                const b = yahooDailyRes.bars[i];
                const { dateStr } = utcSecToMarketDateParts(b.tSec, exchangeTz);
                dailyMap.set(dateStr, { o: b.o, h: b.h, l: b.l, c: b.c, source: 'Yahoo' });
            }
        }
        if (alpacaDailyBars.length > 0) {
            for (let i = 0; i < alpacaDailyBars.length; i++) {
                const b = alpacaDailyBars[i];
                const { dateStr } = utcSecToMarketDateParts(b.tSec + 43200, 'America/New_York');
                const existingYh = dailyMap.get(dateStr);
                dailyMap.set(dateStr, { o: b.o, h: b.h, l: b.l, c: b.c, source: 'Alpaca', yhFallback: existingYh || null });
            }
        }

        const alpDayBars = alpacaIntraday ? groupBarsByMarketDay(alpacaIntraday.bars, exchangeTz) : new Map();
        const yhRecent1mDay = yahooRecent1m.length ? groupBarsByMarketDay(yahooRecent1m, exchangeTz) : new Map();

        const cutoffDateStr = utcSecToMarketDateParts(startSec, exchangeTz).dateStr;
        if (alpacaIntraday && !yahooCascade) {
            let missingCount = 0;
            for (const dStr of dailyMap.keys()) {
                if (dStr >= cutoffDateStr && !alpDayBars.has(dStr) && !yhRecent1mDay.has(dStr)) {
                    missingCount++;
                }
            }
            if (missingCount > 0) {
                yahooCascade = await chFetchYahooIntradayCascade(resolvedSymbol, startSec, endSec).catch(() => null);
            }
        }

        const yh1mDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.bars1m, exchangeTz) : new Map();
        const yhMidDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.barsMid, exchangeTz) : new Map();
        const yh60mDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.bars60m, exchangeTz) : new Map();

        for (const m of [alpDayBars, yhRecent1mDay, yh1mDay, yhMidDay, yh60mDay]) {
            for (const [dStr, arr] of m.entries()) {
                if (!dailyMap.has(dStr) && arr.length > 0) {
                    let hi = -Infinity, lo = Infinity;
                    for (let i = 0; i < arr.length; i++) {
                        if (arr[i].h > hi) hi = arr[i].h;
                        if (arr[i].l < lo) lo = arr[i].l;
                    }
                    dailyMap.set(dStr, { o: arr[0].o, h: hi, l: lo, c: arr[arr.length - 1].c, source: 'Intraday' });
                }
            }
        }

        const allSortedDates = [...dailyMap.keys()].sort();
        if (allSortedDates.length === 0) {
            return { symbol: resolvedSymbol, exchangeTz, marketState, days: [], earliestSec: startSec };
        }

        const latestDateStr = allSortedDates[allSortedDates.length - 1];
        const daysAsc = [];

        for (let idx = 0; idx < allSortedDates.length; idx++) {
            const dStr = allSortedDates[idx];
            const dRec = dailyMap.get(dStr);

            let intradayBars = null;
            let gran = '1d';
            let dataSource = dRec.source || 'Yahoo';

            if (alpDayBars.has(dStr) && alpDayBars.get(dStr).length > 0) {
                intradayBars = alpDayBars.get(dStr).slice();
                gran = alpacaIntraday.gran || '1m';
                dataSource = 'Alpaca';
                if (gran === '1m' && yhRecent1mDay.has(dStr)) {
                    const lastAlpSec = intradayBars[intradayBars.length - 1].tSec;
                    const extra = yhRecent1mDay.get(dStr).filter(b => b.tSec > lastAlpSec);
                    if (extra.length > 0) {
                        intradayBars = intradayBars.concat(extra);
                        dataSource = 'Alpaca+Yahoo';
                    }
                }
            } else if (yhRecent1mDay.has(dStr) && yhRecent1mDay.get(dStr).length > 0) {
                intradayBars = yhRecent1mDay.get(dStr);
                gran = '1m';
                dataSource = 'Yahoo';
            } else if (yh1mDay.has(dStr) && yh1mDay.get(dStr).length > 0) {
                intradayBars = yh1mDay.get(dStr);
                gran = '1m';
                dataSource = 'Yahoo';
            } else if (yhMidDay.has(dStr) && yhMidDay.get(dStr).length > 0) {
                intradayBars = yhMidDay.get(dStr);
                gran = (yahooCascade && yahooCascade.midGran) || '5m';
                dataSource = 'Yahoo';
            } else if (yh60mDay.has(dStr) && yh60mDay.get(dStr).length > 0) {
                intradayBars = yh60mDay.get(dStr);
                gran = '60m';
                dataSource = 'Yahoo';
            }

            let open = dRec.o, high = dRec.h, low = dRec.l, close = dRec.c;
            if (dStr === latestDateStr && intradayBars && intradayBars.length > 0) {
                const lastIntra = intradayBars[intradayBars.length - 1];
                let iHigh = -Infinity, iLow = Infinity;
                for (let k = 0; k < intradayBars.length; k++) {
                    if (intradayBars[k].h > iHigh) iHigh = intradayBars[k].h;
                    if (intradayBars[k].l < iLow) iLow = intradayBars[k].l;
                }
                if (iHigh > high) high = iHigh;
                if (iLow < low) low = iLow;
                if (dRec.yhFallback && dataSource === 'Alpaca+Yahoo') {
                    close = lastIntra.c;
                }
                if (typeof yhMeta.regularMarketPrice === 'number' && isFinite(yhMeta.regularMarketPrice) && marketState === 'REGULAR') {
                    const todayInTz = utcSecToMarketDateParts(Math.floor(Date.now() / 1000), exchangeTz).dateStr;
                    if (dStr === todayInTz) {
                        close = yhMeta.regularMarketPrice;
                        if (close > high) high = close;
                        if (close < low) low = close;
                    }
                }
            }

            if (!intradayBars || intradayBars.length === 0) {
                const baseTs = Math.floor(Date.parse(dStr + 'T12:00:00Z') / 1000);
                intradayBars = [
                    { tSec: baseTs - 3600, o: open, h: high, l: low, c: open },
                    { tSec: baseTs + 3600, o: open, h: high, l: low, c: close }
                ];
                gran = '1d';
            }

            const prevClose = idx > 0 ? daysAsc[idx - 1].close : open;
            const dayMeta = (dStr === latestDateStr) ? yhMeta : null;
            daysAsc.push(buildDayEntry(dStr, open, high, low, close, prevClose, gran, dataSource, intradayBars, resolvedSymbol, exchangeTz, dayMeta));
        }

        const visibleDays = daysAsc.filter(d => d.dateStr >= cutoffDateStr).reverse();
        return {
            symbol: resolvedSymbol,
            exchangeTz,
            marketState,
            days: visibleDays,
            earliestSec: startSec
        };
    }

    function patchCardHistoryRowDom(rowEl, escapedSym, day, origIdx, animateTick) {
        if (!rowEl) return;
        rowEl.setAttribute('onclick', `openCardHistoryDayDetail('${escapedSym}', ${origIdx})`);

        const openTri = window.buildOhlcTriHtml(day.open, day.prevClose);
        const closeTri = window.buildOhlcTriHtml(day.close, day.open);
        const ohlcLines = rowEl.querySelectorAll('.ch-ohlc-line');
        if (ohlcLines.length === 4) {
            const lbl0 = ohlcLines[0].querySelector('.ch-ohlc-lbl');
            const val0 = ohlcLines[0].querySelector('.ch-ohlc-val');
            const dlt0 = ohlcLines[0].querySelector('.ohlc-delta');
            if (lbl0) lbl0.innerHTML = `開${openTri}`;
            if (val0) val0.textContent = day.open.toFixed(2);
            if (dlt0 && typeof window.patchOhlcDeltaEl === 'function') window.patchOhlcDeltaEl(dlt0, day.open, day.prevClose);

            const lbl1 = ohlcLines[1].querySelector('.ch-ohlc-lbl');
            const val1 = ohlcLines[1].querySelector('.ch-ohlc-val');
            const dlt1 = ohlcLines[1].querySelector('.ohlc-delta');
            if (lbl1) lbl1.innerHTML = `收${closeTri}`;
            if (val1) val1.textContent = day.close.toFixed(2);
            if (dlt1 && typeof window.patchOhlcDeltaEl === 'function') window.patchOhlcDeltaEl(dlt1, day.close, day.open);

            const val2 = ohlcLines[2].querySelector('.ch-ohlc-val');
            if (val2) val2.textContent = day.high.toFixed(2);

            const val3 = ohlcLines[3].querySelector('.ch-ohlc-val');
            if (val3) val3.textContent = day.low.toFixed(2);
        }

        const miniBox = rowEl.querySelector('.ch-mini-chart-box');
        if (miniBox) miniBox.innerHTML = buildMiniLineSvg(day);

        const kbarBox = rowEl.querySelector('.ch-kbar-box');
        if (kbarBox) kbarBox.innerHTML = buildDailyKBarSvg(day);

        const closeEl = rowEl.querySelector('.ch-close-price');
        if (closeEl && typeof window.applyAnimatedPriceTick === 'function') {
            window.applyAnimatedPriceTick(closeEl, day.close, animateTick);
        } else if (closeEl) {
            closeEl.textContent = day.close.toFixed(2);
        }

        const pillEl = rowEl.querySelector('.ch-pct-pill');
        if (pillEl && typeof window.formatPctAndDiffStrings === 'function') {
            const diffVal = typeof day.changeDiff === 'number' ? day.changeDiff : ((day.prevClose && day.prevClose > 0) ? (day.close - day.prevClose) : 0);
            const { pctStr, diffStr } = window.formatPctAndDiffStrings(day.changePct, diffVal, day.isUp);
            pillEl.className = `ch-pct-pill ${day.isUp ? 'up' : 'down'}`;
            pillEl.setAttribute('data-pct', pctStr);
            pillEl.setAttribute('data-diff', diffStr);
            pillEl.textContent = window.pctPillShowExact ? diffStr : pctStr;
        }
    }

    // 盤中交易時間專用：只抓取並更新「今天」單一交易日，絕不重抓過去一年的歷史天數
    async function refreshTodayOnly(cached) {
        if (!cached || cached._refreshingToday) return;
        const nowMs = Date.now();
        if (cached._lastTodayRefreshAt && (nowMs - cached._lastTodayRefreshAt < 4500)) return;
        cached._refreshingToday = true;
        cached._lastTodayRefreshAt = nowMs;

        try {
            const sym = cached.symbol;
            const tz = cached.exchangeTz;
            const nowSec = Math.floor(nowMs / 1000);
            const todayStr = utcSecToMarketDateParts(nowSec, tz).dateStr;

            const tryAlp = canAttemptAlpacaForSymbol(sym);
            const cfg = tryAlp ? simGetAlpacaConfig() : null;

            const [alpTodayBars, yhTodayRes] = await Promise.all([
                tryAlp
                    ? chFetchAlpacaSegment(sym, nowSec - 36 * 3600, nowSec, '1Min', cfg.rthOnly !== false).catch(() => [])
                    : Promise.resolve([]),
                chFetchYahooChart(sym, `range=1d&interval=1m`).catch(() => null)
            ]);

            let yhRes = yhTodayRes;
            let yhGran = '1m';
            if ((!yhRes || !yhRes.bars || yhRes.bars.length === 0)) {
                yhRes = await chFetchYahooChart(sym, `range=1d&interval=5m`).catch(() => null);
                yhGran = '5m';
            }

            const meta = (yhRes && yhRes.meta) || {};
            if (meta.marketState) cached.marketState = meta.marketState;

            const alpFiltered = (alpTodayBars || []).filter(b => utcSecToMarketDateParts(b.tSec, tz).dateStr === todayStr);
            const yhFiltered = ((yhRes && yhRes.bars) || []).filter(b => utcSecToMarketDateParts(b.tSec, tz).dateStr === todayStr);

            let todayBars = [];
            let gran = '1m';
            let source = 'Yahoo';

            if (alpFiltered.length > 0) {
                todayBars = alpFiltered.slice();
                gran = '1m';
                source = 'Alpaca';
                const lastAlpSec = todayBars[todayBars.length - 1].tSec;
                const extra = yhFiltered.filter(b => b.tSec > lastAlpSec);
                if (extra.length > 0) {
                    todayBars = todayBars.concat(extra);
                    source = 'Alpaca+Yahoo';
                }
            } else if (yhFiltered.length > 0) {
                todayBars = yhFiltered;
                gran = yhGran;
                source = 'Yahoo';
            }

            // 今天並無當日 K 棒（例如國定假日休市或尚未開盤）
            if (todayBars.length === 0) {
                if (cached.marketState && cached.marketState !== 'REGULAR') {
                    cached._holidayCheckedDate = todayStr;
                }
                return;
            }

            let open = todayBars[0].o;
            let close = todayBars[todayBars.length - 1].c;
            let high = -Infinity, low = Infinity;
            for (let i = 0; i < todayBars.length; i++) {
                if (todayBars[i].h > high) high = todayBars[i].h;
                if (todayBars[i].l < low) low = todayBars[i].l;
            }
            if (typeof meta.regularMarketPrice === 'number' && isFinite(meta.regularMarketPrice) && cached.marketState === 'REGULAR') {
                close = meta.regularMarketPrice;
                if (close > high) high = close;
                if (close < low) low = close;
            }
            if (typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > high) high = meta.regularMarketDayHigh;
            if (typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0 && meta.regularMarketDayLow < low) low = meta.regularMarketDayLow;

            const existingIdx = cached.days.findIndex(d => d.dateStr === todayStr);
            let prevClose;
            if (existingIdx >= 0) {
                prevClose = (existingIdx + 1 < cached.days.length) ? cached.days[existingIdx + 1].close : cached.days[existingIdx].prevClose;
            } else {
                prevClose = cached.days.length > 0 ? cached.days[0].close : (meta.chartPreviousClose || open);
            }

            const updatedDay = buildDayEntry(todayStr, open, high, low, close, prevClose, gran, source, todayBars, sym, tz, meta);

            if (existingIdx >= 0) {
                cached.days[existingIdx] = updatedDay;
                if (chCurrentTicker === sym) {
                    const existingRow = document.getElementById(`ch-row-${todayStr}`);
                    const cfg = readChFilterConfig();
                    const matchesNow = doesDayMatchChFilters(updatedDay, cfg);
                    const cardsView = document.getElementById('view-cards');
                    const histListVisible = !!(cardsView && cardsView.classList.contains('active') && cardsCurrentSubTab === 'history');
                    if (existingRow && matchesNow) {
                        // 原地修補今天這一列 DOM，保留價格字元 0.5 秒變色與文字過渡動畫，不動其他歷史列與捲動位置
                        patchCardHistoryRowDom(existingRow, escapeHtml(sym), updatedDay, existingIdx, histListVisible);
                        if (cfg.activeCount > 0) {
                            const matchedCount = cached.days.filter(d => doesDayMatchChFilters(d, cfg)).length;
                            syncChFilterBadgeAndSummary(cached.days.length, matchedCount, cfg.activeCount);
                        }
                    } else {
                        const listEl = document.getElementById('ch-list-wrap');
                        const prevScroll = listEl ? listEl.scrollTop : 0;
                        renderCardHistoryRows(cached);
                        if (listEl) listEl.scrollTop = prevScroll;
                    }
                }
            } else if (!cached.days.length || todayStr > cached.days[0].dateStr) {
                cached.days.unshift(updatedDay);
                if (chDayState.ticker === sym && chDayState.dayIndex >= 0) {
                    chDayState.dayIndex += 1;
                }
                if (chCurrentTicker === sym) {
                    const listEl = document.getElementById('ch-list-wrap');
                    const prevScroll = listEl ? listEl.scrollTop : 0;
                    renderCardHistoryRows(cached);
                    if (listEl) listEl.scrollTop = prevScroll;
                }
            }

            // 若使用者正停留在「今天」的當日大頁面，同步即時更新頂部數值（含逐字元價格過渡動畫）與圖表（保留當下縮放範圍）
            const dayView = document.getElementById('view-card-history-day');
            if (dayView && dayView.classList.contains('active') && chDayState.ticker === sym && chDayState.dateStr === todayStr) {
                const idxNow = cached.days.findIndex(d => d.dateStr === todayStr);
                if (idxNow >= 0) {
                    chDayState.dayIndex = idxNow;
                    updateChDayHeaderDom(cached, updatedDay, idxNow, true);
                    prepareChDaySeriesAndRender(false, true);
                }
            }
        } catch (e) {
            // 單日即時更新失敗時靜默保留既有暫存畫面
        } finally {
            cached._refreshingToday = false;
        }
    }

    // 背景輕量定時檢查：僅在畫面正顯示「歷史」分頁或「當日大頁面」，且該標的當下處於交易時段時，每 8 秒單獨更新今天
    setInterval(() => {
        if (typeof drillActive !== 'undefined' && drillActive) return;
        if (document.hidden) return;
        const cardsView = document.getElementById('view-cards');
        const dayView = document.getElementById('view-card-history-day');
        const inHistoryList = cardsView && cardsView.classList.contains('active') && cardsCurrentSubTab === 'history';
        const inDayDetail = dayView && dayView.classList.contains('active');
        if (!inHistoryList && !inDayDetail) return;

        const targetSym = inDayDetail ? chDayState.ticker : chCurrentTicker;
        const cached = targetSym ? chDataCache.get(targetSym) : null;
        if (cached && shouldRefreshTodayOnly(cached)) {
            refreshTodayOnly(cached);
        }
    }, 8000);

    async function loadCardHistoryData(rawTicker, forceFullReload) {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;

        const cleanTicker = String(rawTicker || '').trim().toUpperCase();
        if (!cleanTicker) return;

        // 若已在暫存中且未強制重抓：直接渲染暫存，不再重抓歷史；若當下是交易時間則背景只更新當天
        if (!forceFullReload && chDataCache.has(cleanTicker)) {
            const cached = chDataCache.get(cleanTicker);
            if (cached.symbol !== cleanTicker) {
                chCurrentTicker = cached.symbol;
                const inp = document.getElementById('ch-ticker-input');
                if (inp && !inp.matches(':focus')) inp.value = cached.symbol;
            }
            renderCardHistoryRows(cached);
            if (shouldRefreshTodayOnly(cached)) {
                refreshTodayOnly(cached);
            }
            return;
        }

        const myToken = ++chLoadToken;
        chRenderedTicker = '';
        listEl.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:60px 20px; color:#888; font-size:12.5px;">
            <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:var(--color-acc);"></i>
            <span>正在一次性載入 <b style="color:#fff;">${escapeHtml(cleanTicker)}</b> 近一年歷史行情...</span>
        </div>`;

        try {
            const nowSec = Math.floor(Date.now() / 1000);
            const oneYearAgoSec = nowSec - 366 * 86400;
            const payload = await fetchCardHistoryWindow(cleanTicker, oneYearAgoSec, nowSec);
            if (myToken !== chLoadToken) return;

            if (!payload.days || payload.days.length === 0) {
                syncChFilterBadgeAndSummary(0, 0, readChFilterConfig().activeCount);
                listEl.innerHTML = `<div style="text-align:center; color:#777; font-size:13px; padding:60px 20px;">
                    查無 <b style="color:#ccc;">${escapeHtml(cleanTicker)}</b> 的歷史資料，請確認代號是否正確
                </div>`;
                return;
            }

            if (payload.symbol !== cleanTicker) {
                chCurrentTicker = payload.symbol;
                const inp = document.getElementById('ch-ticker-input');
                if (inp) inp.value = payload.symbol;
            }

            payload.loadedAt = Date.now();
            payload._lastTodayRefreshAt = Date.now();
            chDataCache.set(payload.symbol, payload);
            if (payload.symbol !== cleanTicker) chDataCache.set(cleanTicker, payload);

            renderCardHistoryRows(payload);
        } catch (err) {
            if (myToken !== chLoadToken) return;
            listEl.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; gap:10px; padding:60px 20px; color:var(--color-sell); font-size:12.5px; text-align:center;">
                <span><i class="fa-solid fa-triangle-exclamation"></i> 歷史資料載入失敗</span>
                <button type="button" onclick="loadCardHistoryData('${escapeHtml(cleanTicker)}', true)" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.2); color:#fff; padding:6px 14px; border-radius:6px; font-size:12px; cursor:pointer; font-weight:bold;"><i class="fa-solid fa-rotate-right"></i> 重試</button>
            </div>`;
        }
    }
    window.loadCardHistoryData = loadCardHistoryData;

    // ============================================================
    // 6. 繪製 4:3 迷你折線圖 SVG ＆ 固定尺寸日K棒 SVG ＆ 條狀清單
    // ============================================================
    function downsampleDayPrices(bars, finalClose) {
        if (!bars || bars.length === 0) return [finalClose, finalClose];
        if (bars.length === 1) return [bars[0].o, finalClose];
        const MAX_PTS = 52;
        if (bars.length <= MAX_PTS) {
            const arr = bars.map(b => b.c);
            arr[arr.length - 1] = finalClose;
            return arr;
        }
        const out = [bars[0].c];
        const buckets = Math.floor((MAX_PTS - 2) / 2);
        const step = (bars.length - 2) / buckets;
        for (let i = 0; i < buckets; i++) {
            const s = 1 + Math.floor(i * step);
            const e = Math.min(bars.length - 2, 1 + Math.floor((i + 1) * step));
            let minIdx = s, maxIdx = s;
            for (let j = s; j <= e; j++) {
                if (bars[j].c < bars[minIdx].c) minIdx = j;
                if (bars[j].c > bars[maxIdx].c) maxIdx = j;
            }
            if (minIdx === maxIdx) {
                out.push(bars[minIdx].c);
            } else if (minIdx < maxIdx) {
                out.push(bars[minIdx].c, bars[maxIdx].c);
            } else {
                out.push(bars[maxIdx].c, bars[minIdx].c);
            }
        }
        out.push(finalClose);
        return out;
    }

    function buildMiniLineSvg(day) {
        return window.buildSharedMiniLineSvg(day);
    }

    function buildDailyKBarSvg(day) {
        return window.buildSharedDailyKBarSvg(day);
    }

    function buildSingleRowHtml(escapedSym, day, origIdx) {
        const openTri = window.buildOhlcTriHtml(day.open, day.prevClose);
        const closeTri = window.buildOhlcTriHtml(day.close, day.open);
        const openDelta = typeof window.buildOhlcDeltaHtml === 'function' ? window.buildOhlcDeltaHtml(day.open, day.prevClose) : '';
        const closeDelta = typeof window.buildOhlcDeltaHtml === 'function' ? window.buildOhlcDeltaHtml(day.close, day.open) : '';
        const diffVal = typeof day.changeDiff === 'number' ? day.changeDiff : ((day.prevClose && day.prevClose > 0) ? (day.close - day.prevClose) : 0);
        const closePriceStr = day.close.toFixed(2);
        const closeInnerHtml = typeof window.renderPriceTickHtml === 'function' ? window.renderPriceTickHtml(closePriceStr) : closePriceStr;

        return `<div class="ch-row" id="ch-row-${day.dateStr}" data-date="${day.dateStr}" onclick="openCardHistoryDayDetail('${escapedSym}', ${origIdx})">
            <div class="ch-row-left">
                <div class="ch-date-col">
                    <span class="ch-date-year">${day.year}</span>
                    <span class="ch-date-md">${day.mmdd}</span>
                </div>
                <div class="ch-ohlc-col">
                    <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">開${openTri}</span><span class="ch-ohlc-val">${day.open.toFixed(2)}</span>${openDelta}</div>
                    <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">收${closeTri}</span><span class="ch-ohlc-val">${day.close.toFixed(2)}</span>${closeDelta}</div>
                    <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">高</span><span class="ch-ohlc-val">${day.high.toFixed(2)}</span></div>
                    <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">低</span><span class="ch-ohlc-val">${day.low.toFixed(2)}</span></div>
                </div>
            </div>
            <div class="ch-row-right">
                <div class="ch-mini-chart-box">${buildMiniLineSvg(day)}</div>
                <div class="ch-kbar-box">${buildDailyKBarSvg(day)}</div>
                <div class="ch-price-col">
                    <div class="ch-close-price" data-price-num="${day.close}">${closeInnerHtml}</div>
                    ${window.buildPctPillHtml(day.changePct, diffVal, day.isUp, true)}
                </div>
            </div>
        </div>`;
    }

    function renderCardHistoryRows(payload) {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;

        // 依該標的最高價位數動態設定電腦版橫向四欄固定欄寬，確保每一行的「開、收、高、低」四個字垂直嚴格對齊且不擠壓
        let maxPriceChars = 6;
        for (let i = 0; i < payload.days.length; i++) {
            const len = payload.days[i].high.toFixed(2).length;
            if (len > maxPriceChars) maxPriceChars = len;
        }
        const colW = Math.round(Math.max(92, 31 + maxPriceChars * 8.2));
        const colWSm = Math.round(Math.max(76, 25 + maxPriceChars * 7.2));
        listEl.style.setProperty('--ch-ohlc-col-w', `${colW}px`);
        listEl.style.setProperty('--ch-ohlc-col-w-sm', `${colWSm}px`);

        const cfg = readChFilterConfig();
        const escapedSym = escapeHtml(payload.symbol);
        const matchedRows = [];

        for (let idx = 0; idx < payload.days.length; idx++) {
            const day = payload.days[idx];
            if (doesDayMatchChFilters(day, cfg)) {
                matchedRows.push(buildSingleRowHtml(escapedSym, day, idx));
            }
        }

        syncChFilterBadgeAndSummary(payload.days.length, matchedRows.length, cfg.activeCount);
        chRenderedTicker = payload.symbol;

        if (matchedRows.length === 0) {
            listEl.innerHTML = `<div style="text-align:center; color:#777; font-size:13px; padding:50px 20px;">
                沒有符合目前篩選條件的交易日
            </div>`;
            return;
        }
        listEl.innerHTML = matchedRows.join('');
    }

    // ============================================================
    // 7. 日期跳轉器（如同「歷史帳本與撤銷管理」：跳轉並捲動高亮指定日期列）
    // ============================================================
    async function jumpCardHistoryToDate(dateStr) {
        if (!dateStr) return;
        if (!chCurrentTicker) {
            const jumpInput = document.getElementById('ch-jump-date');
            if (jumpInput) {
                jumpInput.value = '';
                if (typeof syncDatePickerDisplay === 'function') syncDatePickerDisplay(jumpInput);
            }
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback('請先選擇代號再跳轉日期', 'gray', null, null);
            }
            return;
        }
        const parts = dateStr.split('-').map(Number);
        const [y, m, d] = parts;
        if (parts.length !== 3 || parts.some(n => !Number.isFinite(n)) || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;

        let cached = chDataCache.get(chCurrentTicker);
        if (!cached || !cached.days || cached.days.length === 0) return;

        // 比照歷史帳本：若目前套用的篩選條件隱藏了部分日期，跳轉前先清除篩選以確保目標日期可見
        if (readChFilterConfig().activeCount > 0) {
            resetChFilters();
        }

        const targetDateSec = Math.floor(Date.parse(dateStr + 'T00:00:00Z') / 1000);
        const oldestLoadedStr = cached.days[cached.days.length - 1].dateStr;

        if (dateStr < oldestLoadedStr) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback(`正在載入 ${dateStr} 時期的歷史資料...`, 'gray', null, null);
            }
            try {
                const extendStartSec = Math.max(631152000, targetDateSec - 30 * 86400);
                const extraPayload = await fetchCardHistoryWindow(cached.symbol, extendStartSec, cached.earliestSec + 5 * 86400);
                if (extraPayload && extraPayload.days && extraPayload.days.length > 0) {
                    const existingSet = new Set(cached.days.map(x => x.dateStr));
                    const olderDays = extraPayload.days.filter(x => !existingSet.has(x.dateStr));
                    if (olderDays.length > 0) {
                        cached.days = cached.days.concat(olderDays).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
                        cached.earliestSec = Math.min(cached.earliestSec, extendStartSec);
                        renderCardHistoryRows(cached);
                    }
                }
            } catch (e) {}
        }

        let matchDay = cached.days.find(item => item.dateStr === dateStr);
        let usedFallback = false;
        if (!matchDay) {
            matchDay = cached.days.find(item => item.dateStr < dateStr);
            usedFallback = !!matchDay;
        }
        if (!matchDay) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback('查無此日期（含之前）的歷史交易日資料', 'gray', null, null);
            }
            return;
        }
        if (usedFallback && typeof triggerDynamicFeedback === 'function') {
            triggerDynamicFeedback(`該日休市，已跳轉至最近的交易日 ${matchDay.dateStr.replace(/-/g, '/')}`, 'gray', null, null);
        }

        setTimeout(() => {
            const row = document.getElementById(`ch-row-${matchDay.dateStr}`);
            if (!row) return;
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.classList.remove('ch-row-flash');
            void row.offsetWidth;
            row.classList.add('ch-row-flash');
            setTimeout(() => row.classList.remove('ch-row-flash'), 1800);
        }, 40);
    }
    window.jumpCardHistoryToDate = jumpCardHistoryToDate;

    // ============================================================
    // 8. 點擊進入當日大頁面（圖表與下單區完全一致）
    // ============================================================
    function formatChDayTooltipChange(priceVal) {
        const dayInfo = window.chDayChartData && window.chDayChartData.dayInfo;
        const refBase = (dayInfo && typeof dayInfo.prevClose === 'number' && dayInfo.prevClose > 0)
            ? dayInfo.prevClose
            : ((dayInfo && typeof dayInfo.open === 'number' && dayInfo.open > 0) ? dayInfo.open : null);
        if (!(refBase > 0) || typeof priceVal !== 'number' || !isFinite(priceVal)) return null;
        if (typeof window.computeOhlcDeltaStrings === 'function') {
            const { valid, pctStr, diffStr } = window.computeOhlcDeltaStrings(priceVal, refBase);
            if (!valid) return null;
            return `漲跌: ${window.pctPillShowExact ? diffStr : pctStr}`;
        }
        const diff = priceVal - refBase;
        const pct = (diff / refBase) * 100;
        const sign = diff > 0 ? '+' : '';
        return `漲跌: ${window.pctPillShowExact ? (sign + diff.toFixed(2)) : (sign + pct.toFixed(2) + '%')}`;
    }

    const chDayTooltipConfig = {
        enabled: true,
        mode: 'index',
        intersect: false,
        callbacks: {
            title: function (context) { return context[0] ? context[0].label : ''; },
            label: function (context) {
                if (context.dataset.label === 'NAV_PCT') {
                    const v = context.parsed.y;
                    if (v === null || v === undefined || isNaN(v)) return null;
                    const rawP = (window.chDayChartData && window.chDayChartData.prices) ? window.chDayChartData.prices[context.dataIndex] : null;
                    const chgLine = formatChDayTooltipChange(rawP);
                    const baseLine = `${chDayState.ticker}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
                    return chgLine ? [baseLine, chgLine] : baseLine;
                }
                if (context.dataset.label === 'BENCH_PCT') {
                    const v = context.parsed.y;
                    if (v === null || v === undefined || isNaN(v)) return null;
                    const meta = (typeof BENCHMARK_LIST !== 'undefined') ? BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark) : null;
                    return `${meta ? meta.name : '大盤'}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
                }
                if (context.dataset.label === 'Wick') return null;

                if (context.dataset.label === 'BuyMarker' || context.dataset.label === 'SellMarker') {
                    if (context.parsed.y === null || context.parsed.y === undefined || isNaN(context.parsed.y)) return null;
                    const info = chDayTradeMarkerInfo[context.dataIndex];
                    const recs = info ? (context.dataset.label === 'BuyMarker' ? info.buys : info.sells) : null;
                    if (!recs || recs.length === 0) return null;
                    const tag = context.dataset.label === 'BuyMarker' ? '🟢 買進' : '🔴 賣出';
                    return recs.map(r => `${tag}: $${r.price.toFixed(2)} x ${r.shares}股`);
                }

                const type = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
                if (type === 'KLINE' && context.dataset.label === 'Body') {
                    const ohlc = window.chDayChartData.ohlc[context.dataIndex];
                    if (!ohlc) return null;
                    const lines = [`開: $${ohlc.o.toFixed(2)}`, `高: $${ohlc.h.toFixed(2)}`, `低: $${ohlc.l.toFixed(2)}`, `收: $${ohlc.c.toFixed(2)}`];
                    const chgLine = formatChDayTooltipChange(ohlc.c);
                    if (chgLine) lines.push(chgLine);
                    return lines;
                }

                const val = context.parsed.y !== undefined ? context.parsed.y : context.raw;
                if (!(typeof val === 'number' && isFinite(val))) return null;
                const chgLine = formatChDayTooltipChange(val);
                return chgLine ? [`價: $${val.toFixed(2)}`, chgLine] : `價: $${val.toFixed(2)}`;
            }
        }
    };

    const chDayCanvas = document.getElementById('cardHistoryDayChart');
    if (chDayCanvas && typeof Chart !== 'undefined') {
        window.cardHistoryDayChart = new Chart(chDayCanvas.getContext('2d'), {
            type: 'line',
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                events: ['mousedown', 'mouseup', 'mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'],
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { top: 15, bottom: 15, left: 10, right: 10 } },
                plugins: { legend: { display: false }, tooltip: chDayTooltipConfig },
                scales: {
                    x: { grid: { display: false }, offset: true },
                    y: { beginAtZero: false, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { count: 5 }, grace: '10%' }
                }
            }
        });
        if (typeof attachChartZoomGestures === 'function') {
            attachChartZoomGestures(chDayCanvas, window.cardHistoryDayChart);
        }
    }

    function granToMinutes(g) {
        if (g === '1m') return 1;
        if (g === '5m') return 5;
        if (g === '15m') return 15;
        if (g === '30m') return 30;
        if (g === '60m') return 60;
        return 1440;
    }

    function getAvailableDayGranularities(baseGran) {
        const baseMin = granToMinutes(baseGran);
        if (baseMin >= 1440) return [{ id: '1d', label: '日K' }];
        const all = [
            { id: '1m', label: '1分', min: 1 },
            { id: '5m', label: '5分', min: 5 },
            { id: '15m', label: '15分', min: 15 },
            { id: '60m', label: '60分', min: 60 }
        ];
        const filtered = all.filter(x => x.min >= baseMin);
        if (!filtered.some(x => x.id === baseGran)) {
            filtered.unshift({ id: baseGran, label: baseGran.replace('m', '分'), min: baseMin });
        }
        return filtered;
    }

    function aggregateDayBars(bars, targetGran, baseGran) {
        if (!bars || !bars.length) return [];
        const baseMin = granToMinutes(baseGran);
        const targetMin = granToMinutes(targetGran);
        if (targetMin <= baseMin || targetMin >= 1440) return bars.slice();

        const bucketSec = targetMin * 60;
        const out = [];
        let curBucket = null;
        let curBar = null;

        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            const bKey = Math.floor(b.tSec / bucketSec) * bucketSec;
            if (bKey !== curBucket) {
                if (curBar) out.push(curBar);
                curBucket = bKey;
                curBar = { tSec: b.tSec, o: b.o, h: b.h, l: b.l, c: b.c };
            } else {
                if (b.h > curBar.h) curBar.h = b.h;
                if (b.l < curBar.l) curBar.l = b.l;
                curBar.c = b.c;
            }
        }
        if (curBar) out.push(curBar);
        return out;
    }

    function formatMarketHHMM(tSec, tz, gran) {
        if (gran === '1d') {
            const p = utcSecToMarketDateParts(tSec, tz);
            return p.mmdd;
        }
        const localSec = tSec + getTzOffsetSec(tz, tSec);
        const d = new Date(localSec * 1000);
        return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    }

    function buildChDayTradeMarkers(data, ticker) {
        chDayTradeMarkerInfo = {};
        if (typeof showTradeMarkersOnChart === 'undefined' || !showTradeMarkersOnChart) return [];
        if (!data.timestamps || data.timestamps.length === 0 || !state || !state.ledger) return [];

        const tMin = data.timestamps[0] - 3600000;
        const tMax = data.timestamps[data.timestamps.length - 1] + 3600000;
        const records = state.ledger.filter(r => r.ticker === ticker && r.timestamp >= tMin && r.timestamp <= tMax);
        if (records.length === 0) return [];

        const ts = data.timestamps;
        const avgGap = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : 3600000;
        const tolerance = Math.max(avgGap * 1.5, 3600000);

        const buyData = new Array(ts.length).fill(null);
        const sellData = new Array(ts.length).fill(null);
        let hasBuy = false, hasSell = false;

        records.forEach(r => {
            let bestIdx = -1, bestDiff = Infinity;
            for (let i = 0; i < ts.length; i++) {
                if (data.prices[i] === null || data.prices[i] === undefined) continue;
                const diff = Math.abs(ts[i] - r.timestamp);
                if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
            }
            if (bestIdx === -1 || bestDiff > tolerance) return;
            const info = chDayTradeMarkerInfo[bestIdx] || (chDayTradeMarkerInfo[bestIdx] = { buys: [], sells: [] });
            if (r.action === 'BUY') { info.buys.push(r); buyData[bestIdx] = data.prices[bestIdx]; hasBuy = true; }
            else { info.sells.push(r); sellData[bestIdx] = data.prices[bestIdx]; hasSell = true; }
        });

        const rootStyle = getComputedStyle(document.documentElement);
        const buyColor = rootStyle.getPropertyValue('--color-buy').trim() || '#00ffaa';
        const sellColor = rootStyle.getPropertyValue('--color-sell').trim() || '#ff4560';

        const out = [];
        if (hasBuy) {
            out.push({
                label: 'BuyMarker', type: 'line', data: buyData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 0, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: buyColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        if (hasSell) {
            out.push({
                label: 'SellMarker', type: 'line', data: sellData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 180, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: sellColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        return out;
    }

    async function fetchChDayBenchmarkIfNeeded() {
        chDayState.benchPrices = [];
        chDayState.benchTimestamps = [];
        if (typeof selectedBenchmark === 'undefined' || !selectedBenchmark) return;

        const cached = chDataCache.get(chDayState.ticker);
        const day = cached && cached.days ? cached.days[chDayState.dayIndex] : null;
        if (!day || !day.bars || !day.bars.length) return;

        const myToken = ++chDayState.benchToken;
        const p1 = day.bars[0].tSec - 7200;
        const p2 = day.bars[day.bars.length - 1].tSec + 7200;
        for (const intv of ['1m', '5m', '15m', '60m', '1d']) {
            try {
                const r = await chFetchYahooChart(selectedBenchmark, `period1=${p1}&period2=${p2}&interval=${intv}`);
                if (myToken !== chDayState.benchToken) return;
                if (r && r.bars && r.bars.length > 1) {
                    chDayState.benchPrices = r.bars.map(b => b.c);
                    chDayState.benchTimestamps = r.bars.map(b => b.tSec * 1000);
                    renderCardHistoryDayChart(false);
                    return;
                }
            } catch (e) {}
        }
    }

    function syncChDayToolbarButtons(day) {
        const tfGroup = document.getElementById('ch-day-tf-group');
        if (!tfGroup) return;

        const opts = getAvailableDayGranularities(day.granularity);
        if (!opts.some(o => o.id === chDayState.granularity)) {
            chDayState.granularity = opts[0].id;
        }

        tfGroup.innerHTML = `<div class="tf-active-bg" id="ch-day-tf-active-bg"></div>` +
            opts.map(o => `<button type="button" class="tf-btn ${o.id === chDayState.granularity ? 'active' : ''}" data-gran="${o.id}">${o.label}</button>`).join('');

        const btns = Array.from(tfGroup.querySelectorAll('.tf-btn'));
        const activeBg = document.getElementById('ch-day-tf-active-bg');
        btns.forEach((btn, idx) => {
            btn.addEventListener('click', () => {
                if (activeBg) {
                    activeBg.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), width 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
                    activeBg.style.width = `${btn.offsetWidth}px`;
                    activeBg.style.transform = `translateX(${btn.offsetLeft}px)`;
                }
                btns.forEach((b, i) => b.classList.toggle('active', i === idx));
                chDayState.granularity = btn.dataset.gran;
                prepareChDaySeriesAndRender(true, false);
            });
        });

        setTimeout(() => {
            if (!activeBg) return;
            const activeIdx = btns.findIndex(b => b.classList.contains('active'));
            if (activeIdx >= 0 && btns[activeIdx].offsetWidth > 0) {
                activeBg.style.transition = 'none';
                activeBg.style.width = `${btns[activeIdx].offsetWidth}px`;
                activeBg.style.transform = `translateX(${btns[activeIdx].offsetLeft}px)`;
            }
        }, 40);

        const eyeBtn = document.getElementById('ch-day-trade-marker-btn');
        const eyeIcon = document.getElementById('ch-day-trade-marker-icon');
        if (eyeBtn) eyeBtn.classList.toggle('active', !!showTradeMarkersOnChart);
        if (eyeIcon) eyeIcon.className = showTradeMarkersOnChart ? 'fa-solid fa-eye' : 'fa-regular fa-eye';

        const benchBtn = document.getElementById('ch-day-benchmark-btn');
        if (benchBtn) benchBtn.classList.toggle('active', !!selectedBenchmark);
    }

    function buildChDaySeriesData(cached, day, chartType, gran, keepZoom) {
        const todayInTz = utcSecToMarketDateParts(Math.floor(Date.now() / 1000), cached.exchangeTz).dateStr;
        const isTodayIntraday = day.granularity !== '1d' && gran !== '1d' && day.dateStr >= todayInTz;

        let labels, prices, ohlc, timestamps;
        if (isTodayIntraday && window.IntradaySessionUtils) {
            const effectiveGran = (chartType === 'LINE' && gran === day.granularity) ? day.granularity : gran;
            const stepSec = window.IntradaySessionUtils.intervalToSec(effectiveGran);
            const aligned = window.IntradaySessionUtils.alignBarsToIntradayGrid(
                day.bars,
                stepSec,
                cached.symbol,
                day.meta || { exchangeTimezoneName: cached.exchangeTz }
            );
            labels = aligned.labels;
            prices = aligned.prices;
            ohlc = aligned.ohlc;
            timestamps = aligned.timestamps;
        } else {
            const useFinestForLine = (chartType === 'LINE' && gran === day.granularity);
            const rawBars = useFinestForLine
                ? day.bars.slice()
                : aggregateDayBars(day.bars, gran, day.granularity);

            prices = rawBars.map(b => b.c);
            ohlc = rawBars.map(b => ({ o: b.o, h: b.h, l: b.l, c: b.c }));
            timestamps = rawBars.map(b => b.tSec * 1000);
            labels = timestamps.map(tMs => formatMarketHHMM(Math.floor(tMs / 1000), cached.exchangeTz, day.granularity));
        }

        const seriesKey = `${chDayState.ticker}|${day.dateStr}|${chartType}|${gran}`;
        const isNewSeries = window.chDayChartData._seriesKey !== seriesKey;

        window.chDayChartData = {
            _seriesKey: seriesKey,
            labels,
            prices,
            ohlc,
            timestamps,
            dayInfo: day
        };

        if (isNewSeries && !keepZoom && window.cardHistoryDayChart && typeof resetChartZoom === 'function') {
            resetChartZoom(window.cardHistoryDayChart);
        }
    }

    function prepareChDaySeriesAndRender(animate, keepZoom) {
        const cached = chDataCache.get(chDayState.ticker);
        if (!cached || !cached.days || chDayState.dayIndex < 0 || chDayState.dayIndex >= cached.days.length) return;
        const day = cached.days[chDayState.dayIndex];
        const chartType = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
        buildChDaySeriesData(cached, day, chartType, chDayState.granularity, !!keepZoom);
        renderCardHistoryDayChart(animate);
    }

    function renderCardHistoryDayChart(animate = true) {
        const chart = window.cardHistoryDayChart;
        if (!chart) return;

        const cached = chDataCache.get(chDayState.ticker);
        const day = cached && cached.days ? cached.days[chDayState.dayIndex] : null;
        if (!day) return;

        const showNodesEl = document.getElementById('cfg-node-show');
        const showNodes = showNodesEl ? showNodesEl.checked : false;
        const rawVal = document.getElementById('cfg-node-val') ? document.getElementById('cfg-node-val').value : 'All';
        const densityVal = (rawVal === 'All') ? 'All' : (parseInt(rawVal, 10) || 20);
        const chartType = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
        const isMobile = window.innerWidth <= 768;

        const expectedKey = `${chDayState.ticker}|${day.dateStr}|${chartType}|${chDayState.granularity}`;
        if (window.chDayChartData._seriesKey !== expectedKey) {
            buildChDaySeriesData(cached, day, chartType, chDayState.granularity, false);
        }

        const timeAxisShowEl = document.getElementById('cfg-timeaxis-show');
        const timeAxisShow = timeAxisShowEl ? timeAxisShowEl.checked : true;
        chart.options.scales.x.display = !isMobile && timeAxisShow;
        if (!chart.options.scales.x.ticks) chart.options.scales.x.ticks = {};
        const timeAxisRaw = document.getElementById('cfg-timeaxis-val') ? document.getElementById('cfg-timeaxis-val').value : '8';
        if (timeAxisRaw === 'All') delete chart.options.scales.x.ticks.maxTicksLimit;
        else chart.options.scales.x.ticks.maxTicksLimit = parseInt(timeAxisRaw, 10) || 8;

        if (!chart.options.scales.y.ticks) chart.options.scales.y.ticks = {};
        chart.options.scales.y.ticks.font = { size: isMobile ? 9 : 12 };
        const valueAxisShowEl = document.getElementById('cfg-valueaxis-show');
        chart.options.scales.y.ticks.display = valueAxisShowEl ? valueAxisShowEl.checked : true;
        const valueAxisRaw = document.getElementById('cfg-valueaxis-val') ? document.getElementById('cfg-valueaxis-val').value : '7';
        if (valueAxisRaw === 'All') delete chart.options.scales.y.ticks.maxTicksLimit;
        else chart.options.scales.y.ticks.maxTicksLimit = parseInt(valueAxisRaw, 10) || 7;

        const eyeBtn = document.getElementById('ch-day-trade-marker-btn');
        const eyeIcon = document.getElementById('ch-day-trade-marker-icon');
        if (eyeBtn) eyeBtn.classList.toggle('active', !!showTradeMarkersOnChart);
        if (eyeIcon) eyeIcon.className = showTradeMarkersOnChart ? 'fa-solid fa-eye' : 'fa-regular fa-eye';

        const benchBtn = document.getElementById('ch-day-benchmark-btn');
        if (benchBtn) benchBtn.classList.toggle('active', !!selectedBenchmark);

        const benchBar = document.getElementById('ch-day-benchmark-bar');
        if (benchBar) benchBar.style.display = 'none';

        const data = window.chDayChartData;
        chart.data.labels = data.labels;

        const granText = chDayState.granularity === '1d' ? '日K' : `${chDayState.granularity.replace('m', '分K')}`;
        const titlePrefix = chartType === 'KLINE' ? `${granText} 走勢` : '當日折線走勢';
        const srcBadge = `<span style="font-size:10.5px; color:#777; font-weight:normal; margin-left:6px;">(${escapeHtml(day.source)} · 原始${day.granularity})</span>`;

        const canOverlayBench = !!selectedBenchmark && chDayState.benchPrices.length > 1 && data.prices.length > 1;
        let benchOverlay = null;
        if (canOverlayBench) {
            let firstValid = -1, lastValid = -1;
            for (let i = 0; i < data.prices.length; i++) {
                if (data.prices[i] !== null && data.prices[i] !== undefined && !isNaN(data.prices[i])) {
                    if (firstValid < 0) firstValid = i;
                    lastValid = i;
                }
            }
            if (firstValid >= 0 && lastValid > firstValid) {
                const navBase = data.prices[firstValid];
                const navPctData = data.prices.map(v => (v === null || v === undefined || isNaN(v)) ? null : (navBase ? ((v / navBase - 1) * 100) : 0));
                const bTs = chDayState.benchTimestamps, bPr = chDayState.benchPrices;
                const matchedB = data.timestamps.map((ts, idx) => {
                    if (idx > lastValid || data.prices[idx] === null || data.prices[idx] === undefined) return null;
                    let best = 0, bestDiff = Infinity;
                    for (let i = 0; i < bTs.length; i++) {
                        const diff = Math.abs(bTs[i] - ts);
                        if (diff < bestDiff) { bestDiff = diff; best = i; }
                    }
                    return bPr[best];
                });
                const bBase = matchedB[firstValid];
                const benchPctData = matchedB.map(v => (v === null || v === undefined || isNaN(v)) ? null : (bBase ? ((v / bBase - 1) * 100) : 0));
                benchOverlay = { navBase, navPctData, benchPctData, lastValid };
            }
        }

        const titleEl = document.getElementById('ch-day-chart-title');
        if (benchOverlay) {
            if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-chart-line" style="color:var(--color-acc);"></i> <span style="margin-left:4px;">${escapeHtml(chDayState.ticker)}</span> 對標比較中 ${srcBadge}`;
            chart.options.scales.y.ticks.callback = function (v) { return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };
            const markers = pctifyMarkerDatasets(buildChDayTradeMarkers(data, chDayState.ticker), benchOverlay.navBase);
            applyChartDatasets(chart, [
                { label: 'NAV_PCT', type: 'line', data: benchOverlay.navPctData, spanGaps: true, borderColor: '#00ffaa', backgroundColor: 'rgba(0, 255, 170, 0.05)', borderWidth: 1.5, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(benchOverlay.navPctData, showNodes, densityVal) },
                { label: 'BENCH_PCT', type: 'line', data: benchOverlay.benchPctData, spanGaps: true, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
            ].concat(markers));

            if (benchBar) {
                const benchmarkMeta = (typeof BENCHMARK_LIST !== 'undefined') ? BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark) : null;
                const fIdx = benchOverlay.lastValid;
                const navFinal = benchOverlay.navPctData[fIdx] || 0;
                const benchFinal = benchOverlay.benchPctData[fIdx] || 0;
                const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                benchBar.style.display = 'flex';
                benchBar.innerHTML = `<span style="color:#888;">${escapeHtml(chDayState.ticker)} <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                    <span style="color:#888;">${benchmarkMeta ? escapeHtml(benchmarkMeta.name) : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                    <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
            }
        } else {
            const dotColor = day.isUp ? 'var(--color-up)' : 'var(--color-down)';
            if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-chart-line" style="color:${dotColor};"></i> <span style="margin-left:4px;">${escapeHtml(chDayState.ticker)}</span> <span>${titlePrefix}</span> ${srcBadge}`;
            chart.options.scales.y.ticks.callback = isMobile ? function (value) {
                if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
                return Number(value).toFixed(value % 1 === 0 ? 0 : 2);
            } : function (value) { return value.toLocaleString(); };

            const datasets = getStockDatasets(data, showNodes, densityVal, 'cardHistoryDayChart');
            if (chartType === 'LINE' && datasets.length > 0 && !(chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === 'cardHistoryDayChart')) {
                const rootStyle = getComputedStyle(document.documentElement);
                const upHex = rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa';
                const downHex = rootStyle.getPropertyValue('--color-down').trim() || '#ff4560';
                const mainColor = day.isUp ? upHex : downHex;
                const mainFill = hexToRgba(mainColor, 0.05);
                datasets[0].borderColor = mainColor;
                datasets[0].backgroundColor = mainFill;
                datasets[0].pointBorderColor = mainColor;
                datasets[0].pointBackgroundColor = mainFill;
                datasets[0].pointHoverBorderColor = mainColor;
                datasets[0].pointHoverBackgroundColor = mainFill;
            }
            const markers = buildChDayTradeMarkers(data, chDayState.ticker);
            applyChartDatasets(chart, datasets.concat(markers));
        }

        chart.update(animate ? undefined : 'none');
    }
    window.renderCardHistoryDayChart = renderCardHistoryDayChart;

    function openCardHistoryDayDetail(symbol, dayIndex) {
        const cached = chDataCache.get(symbol) || chDataCache.get(chCurrentTicker);
        if (!cached || !cached.days || !cached.days[dayIndex]) return;

        toggleChFilterPanel(false);
        chDayState.ticker = cached.symbol;
        chDayState.dayIndex = dayIndex;
        const day = cached.days[dayIndex];
        chDayState.dateStr = day.dateStr;
        chDayState.granularity = day.granularity || '1m';

        switchView('view-card-history-day', document.getElementById('menu-item-cards'));
        populateChDayHeaderAndChart(cached, dayIndex);
    }
    window.openCardHistoryDayDetail = openCardHistoryDayDetail;

    function updateChDayHeaderDom(cached, day, dayIndex, animateTick = false) {
        document.getElementById('ch-day-symbol').innerText = cached.symbol;
        document.getElementById('ch-day-date-label').innerText = `${day.year}/${day.mmdd}`;
        const openTri = window.buildOhlcTriHtml ? window.buildOhlcTriHtml(day.open, day.prevClose) : '';
        const closeTri = window.buildOhlcTriHtml ? window.buildOhlcTriHtml(day.close, day.open) : '';
        const openDelta = window.buildOhlcDeltaHtml ? window.buildOhlcDeltaHtml(day.open, day.prevClose) : '';
        const closeDelta = window.buildOhlcDeltaHtml ? window.buildOhlcDeltaHtml(day.close, day.open) : '';
        document.getElementById('ch-day-ohlc-summary').innerHTML =
            `開${openTri} <b style="color:#ddd">${day.open.toFixed(2)}</b> ${openDelta} · 收${closeTri} <b style="color:#ddd">${day.close.toFixed(2)}</b> ${closeDelta} · 高 <b style="color:#ddd">${day.high.toFixed(2)}</b> · 低 <b style="color:#ddd">${day.low.toFixed(2)}</b> · 昨收 <b style="color:#aaa">${day.prevClose.toFixed(2)}</b>`;

        const closeValEl = document.getElementById('ch-day-close-val');
        if (closeValEl && typeof window.applyAnimatedPriceTick === 'function') {
            window.applyAnimatedPriceTick(closeValEl, day.close, animateTick);
        } else if (closeValEl) {
            closeValEl.innerText = day.close.toFixed(2);
        }
        const pctPill = document.getElementById('ch-day-pct-pill');
        const diffVal = typeof day.changeDiff === 'number' ? day.changeDiff : ((day.prevClose && day.prevClose > 0) ? (day.close - day.prevClose) : 0);
        const { pctStr, diffStr } = window.formatPctAndDiffStrings(day.changePct, diffVal, day.isUp);
        pctPill.className = `ch-pct-pill ${day.isUp ? 'up' : 'down'}`;
        pctPill.setAttribute('data-pct', pctStr);
        pctPill.setAttribute('data-diff', diffStr);
        pctPill.innerText = window.pctPillShowExact ? diffStr : pctStr;

        const prevBtn = document.getElementById('ch-day-prev-btn');
        const nextBtn = document.getElementById('ch-day-next-btn');
        if (prevBtn) prevBtn.disabled = (dayIndex >= cached.days.length - 1);
        if (nextBtn) nextBtn.disabled = (dayIndex <= 0);
    }

    function populateChDayHeaderAndChart(cached, dayIndex) {
        const day = cached.days[dayIndex];
        updateChDayHeaderDom(cached, day, dayIndex, false);
        syncChDayToolbarButtons(day);
        prepareChDaySeriesAndRender(true, false);
        if (typeof selectedBenchmark !== 'undefined' && selectedBenchmark) {
            fetchChDayBenchmarkIfNeeded();
        }
    }

    function chStepDay(deltaIdx) {
        const cached = chDataCache.get(chDayState.ticker);
        if (!cached || !cached.days) return;
        const nextIdx = chDayState.dayIndex + deltaIdx;
        if (nextIdx < 0 || nextIdx >= cached.days.length) return;
        chDayState.dayIndex = nextIdx;
        const day = cached.days[nextIdx];
        chDayState.dateStr = day.dateStr;
        populateChDayHeaderAndChart(cached, nextIdx);
    }
    window.chStepDay = chStepDay;

    function backToCardHistoryList() {
        if (typeof endChartIntervalSelection === 'function') endChartIntervalSelection();
        cardsCurrentSubTab = 'history';
        switchView('view-cards', document.getElementById('menu-item-cards'));
        switchCardsSubTab('history');
    }
    window.backToCardHistoryList = backToCardHistoryList;

    function chDayQuickToggleChartType() {
        if (typeof quickToggleChartType === 'function') {
            quickToggleChartType(false);
        }
        prepareChDaySeriesAndRender(true, false);
    }
    window.chDayQuickToggleChartType = chDayQuickToggleChartType;

    function toggleChDayTradeMarkers() {
        if (typeof toggleTradeMarkersOnChart === 'function') {
            toggleTradeMarkersOnChart();
        }
        renderCardHistoryDayChart(false);
    }
    window.toggleChDayTradeMarkers = toggleChDayTradeMarkers;

    function toggleChDayBenchmarkDropdown() {
        const dd = document.getElementById('ch-day-benchmark-dropdown');
        if (!dd || typeof BENCHMARK_LIST === 'undefined') return;
        if (!dd.classList.contains('show')) {
            dd.innerHTML = BENCHMARK_LIST.map(b => {
                const active = b.symbol === selectedBenchmark;
                return `<div class="dropdown-item" onclick="selectChDayBenchmark('${b.symbol}')" style="${active ? 'color:var(--color-acc); font-weight:bold;' : ''}">
                    <span>${b.name}</span>${active ? '<i class="fa-solid fa-check" style="color:var(--color-acc);"></i>' : ''}
                </div>`;
            }).join('');
        }
        dd.classList.toggle('show');
    }
    window.toggleChDayBenchmarkDropdown = toggleChDayBenchmarkDropdown;

    async function selectChDayBenchmark(symbol) {
        const dd = document.getElementById('ch-day-benchmark-dropdown');
        if (dd) dd.classList.remove('show');
        if (typeof selectBenchmark === 'function') {
            await selectBenchmark(symbol);
        }
        if (symbol) {
            await fetchChDayBenchmarkIfNeeded();
        } else {
            chDayState.benchPrices = [];
            chDayState.benchTimestamps = [];
            renderCardHistoryDayChart(true);
        }
    }
    window.selectChDayBenchmark = selectChDayBenchmark;
})();
