// AcornTrade｜自選監控看板卡片：拖曳、標籤、渲染
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    let cIsDragging = false, cDragCardClone = null, cRealCard = null;
    let cStartX = 0, cStartY = 0, cPointerStartX = 0, cPointerStartY = 0;
    let dragTimeout = null;

    function attachCardDragEvents() {
        const cards = document.querySelectorAll('.draggable-card');
        cards.forEach(card => {
            card.removeEventListener('touchstart', handlePointerDown);
            card.removeEventListener('mousedown', handlePointerDown);
            card.addEventListener('touchstart', handlePointerDown, { passive: true });
            card.addEventListener('mousedown', handlePointerDown);
        });
    }

    function handlePointerDown(e) {
        if (!isCardEditMode) return;
        if (e.target.closest('.delete-btn')) return; 

        const isTouch = e.type === 'touchstart';
        if (!isTouch && e.button !== 0) return; 

        cRealCard = e.currentTarget;
        cPointerStartX = isTouch ? e.touches[0].clientX : e.clientX;
        cPointerStartY = isTouch ? e.touches[0].clientY : e.clientY;

        if (isTouch) {
            dragTimeout = setTimeout(() => {
                startDrag(cRealCard, cPointerStartX, cPointerStartY);
            }, 300);
            document.addEventListener('touchmove', checkCancelDrag, { passive: true });
            document.addEventListener('touchend', cancelDragStart);
        } else {
            document.addEventListener('mousemove', checkStartDragDesktop);
            document.addEventListener('mouseup', cancelDragStart);
        }
    }

    function checkCancelDrag(e) {
        const cx = e.touches ? e.touches[0].clientX : e.clientX;
        const cy = e.touches ? e.touches[0].clientY : e.clientY;
        if (Math.abs(cx - cPointerStartX) > 10 || Math.abs(cy - cPointerStartY) > 10) {
            cancelDragStart();
        }
    }

    function checkStartDragDesktop(e) {
        const cx = e.clientX;
        const cy = e.clientY;
        if (Math.abs(cx - cPointerStartX) > 3 || Math.abs(cy - cPointerStartY) > 3) {
            cancelDragStart(); 
            startDrag(cRealCard, cx, cy);
        }
    }

    function cancelDragStart() {
        clearTimeout(dragTimeout);
        document.removeEventListener('touchmove', checkCancelDrag);
        document.removeEventListener('touchend', cancelDragStart);
        document.removeEventListener('mousemove', checkStartDragDesktop);
        document.removeEventListener('mouseup', cancelDragStart);
    }

    function startDrag(card, px, py) {
        cIsDragging = true;
        cancelDragStart(); 

        if (navigator.vibrate) navigator.vibrate(50); 

        const rect = card.getBoundingClientRect();
        cStartX = rect.left;
        cStartY = rect.top;

        cDragCardClone = card.cloneNode(true);
        cDragCardClone.style.position = 'fixed';
        cDragCardClone.style.left = rect.left + 'px';
        cDragCardClone.style.top = rect.top + 'px';
        cDragCardClone.style.width = rect.width + 'px';
        cDragCardClone.style.height = rect.height + 'px';
        cDragCardClone.style.zIndex = '100000';
        cDragCardClone.style.margin = '0';
        cDragCardClone.style.boxShadow = '0 20px 40px rgba(0,0,0,0.8), 0 0 0 2px var(--color-acc)';
        cDragCardClone.style.transform = 'scale(1.05)';
        cDragCardClone.style.transition = 'transform 0.2s';
        cDragCardClone.style.pointerEvents = 'none';

        document.body.appendChild(cDragCardClone);

        card.style.opacity = '0';
        card.classList.add('is-dragging-placeholder');

        document.addEventListener('touchmove', handleDragMove, { passive: false });
        document.addEventListener('mousemove', handleDragMove);
        document.addEventListener('touchend', handleDragEnd);
        document.addEventListener('mouseup', handleDragEnd);
    }

    function handleDragMove(e) {
        if (!cIsDragging) return;
        e.preventDefault(); 

        const px = e.touches ? e.touches[0].clientX : e.clientX;
        const py = e.touches ? e.touches[0].clientY : e.clientY;

        const deltaX = px - cPointerStartX;
        const deltaY = py - cPointerStartY;

        cDragCardClone.style.left = (cStartX + deltaX) + 'px';
        cDragCardClone.style.top = (cStartY + deltaY) + 'px';

        const cloneRect = cDragCardClone.getBoundingClientRect();
        const cloneCenterX = cloneRect.left + cloneRect.width / 2;
        const cloneCenterY = cloneRect.top + cloneRect.height / 2;

        const grid = document.getElementById('cards-grid');
        const cards = Array.from(grid.querySelectorAll('.draggable-card:not(.is-dragging-placeholder)'));
        let targetCard = null;

        for (let t of cards) {
            const tRect = t.getBoundingClientRect();
            if (cloneCenterX >= tRect.left && cloneCenterX <= tRect.right &&
                cloneCenterY >= tRect.top && cloneCenterY <= tRect.bottom) {
                targetCard = t;
                break;
            }
        }

        if (targetCard) {
            const allCards = Array.from(grid.querySelectorAll('.draggable-card'));
            const draggedIdx = allCards.indexOf(cRealCard);
            const targetIdx = allCards.indexOf(targetCard);

            if (draggedIdx < targetIdx) {
                grid.insertBefore(cRealCard, targetCard.nextSibling);
            } else {
                grid.insertBefore(cRealCard, targetCard);
            }
        }
    }

    function handleDragEnd() {
        if (!cIsDragging) return;
        cIsDragging = false;

        document.removeEventListener('touchmove', handleDragMove);
        document.removeEventListener('mousemove', handleDragMove);
        document.removeEventListener('touchend', handleDragEnd);
        document.removeEventListener('mouseup', handleDragEnd);

        const finalRect = cRealCard.getBoundingClientRect();
        cDragCardClone.style.transition = 'all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)';
        cDragCardClone.style.left = finalRect.left + 'px';
        cDragCardClone.style.top = finalRect.top + 'px';
        cDragCardClone.style.transform = 'scale(1)';

        setTimeout(() => {
            if (cDragCardClone) cDragCardClone.remove(); 
            if (cRealCard) {
                cRealCard.style.opacity = '1'; 
                cRealCard.classList.remove('is-dragging-placeholder');
            }

            const newOrder = [];
            document.querySelectorAll('.draggable-card').forEach(el => {
                const ticker = el.getAttribute('data-ticker');
                if (ticker) newOrder.push(ticker);
            });
            
            state.cardTickers = [...new Set(newOrder)];
            saveData();
            renderPinnedTickers();
        }, 300);
    }

    function toggleCardEditMode() { isCardEditMode = !isCardEditMode; const btn = document.getElementById('edit-cards-btn'); btn.innerText = isCardEditMode ? '完成' : '編輯'; btn.style.background = isCardEditMode ? 'var(--color-sell)' : 'transparent'; btn.style.borderColor = isCardEditMode ? 'var(--color-sell)' : 'rgba(255,255,255,0.2)'; renderCards(true); }
    
    function removeCard(ticker) { 
        state.cardTickers = state.cardTickers.filter(t => t !== ticker); 
        state.cardTickers = [...new Set(state.cardTickers)];
        delete state.cardTags[ticker]; // 🏷️ 從看板移除卡片時，一併清掉該代號掛的分類標籤，避免留下孤兒資料
        saveData(); 
        renderPinnedTickers();
    }

    // 🏷️ 分類標籤：目前用「單一使用中的篩選標籤」（null = 不篩選、顯示全部）
    let activeCardTagFilter = null;

    function toggleCardTagFilter(tag) {
        activeCardTagFilter = (activeCardTagFilter === tag) ? null : tag;
        renderCards(true);
    }
    window.toggleCardTagFilter = toggleCardTagFilter;

    // 依目前所有卡片實際掛有的標籤，動態產生頂部篩選列；完全沒有任何標籤時整列隱藏
    function renderCardTagFilterBar() {
        const bar = document.getElementById('card-tag-filter-bar');
        if (!bar) return;
        const allTags = new Set();
        state.cardTickers.forEach(t => (state.cardTags[t] || []).forEach(tag => allTags.add(tag)));

        if (allTags.size === 0) { bar.style.display = 'none'; bar.innerHTML = ''; activeCardTagFilter = null; return; }
        // 若目前篩選中的標籤已經不存在（例如該標籤最後一張卡片被移除或改標籤），自動重置篩選
        if (activeCardTagFilter && !allTags.has(activeCardTagFilter)) activeCardTagFilter = null;

        bar.style.display = 'flex';
        const sortedTags = Array.from(allTags).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
        // 用 data-tag 屬性存放標籤原文、透過 this.dataset.tag 讀取，而不是直接把標籤字串拼進 onclick 的 JS 原始碼裡，
        // 避免標籤內容剛好包含單引號／雙引號時破壞 HTML 屬性或 JS 字串邊界
        bar.innerHTML = `<button class="card-tag-filter-pill ${activeCardTagFilter === null ? 'active' : ''}" onclick="toggleCardTagFilter(null)">全部</button>` +
            sortedTags.map(tag => `<button class="card-tag-filter-pill ${activeCardTagFilter === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}" onclick="toggleCardTagFilter(this.dataset.tag)">${escapeHtml(tag)}</button>`).join('');
    }

    // 編輯模式下點擊卡片左上角的標籤按鈕：用逗號分隔的文字輸入框編輯該代號的分類標籤（沿用 App 既有的 prompt() 簡易輸入慣例）
    function editCardTags(ticker) {
        const current = (state.cardTags[ticker] || []).join(', ');
        const input = prompt(`為「${ticker}」設定分類標籤（多個標籤請用逗號分隔，例如：科技股, 半導體）`, current);
        if (input === null) return; // 使用者按取消
        const tags = [...new Set(input.split(/[,，]/).map(s => s.trim()).filter(Boolean))];
        if (tags.length > 0) state.cardTags[ticker] = tags; else delete state.cardTags[ticker];
        saveData();
        renderCards(true);
    }
    window.editCardTags = editCardTags;
    
    // ============================================================
    // 🎨 共用迷你圖表 SVG 漸層、漲跌%／精確漲跌值全域同步切換、開收正反白三角形、4:3 獨立上色迷你圖與日K棒
    // （由「自選資產卡片」與「歷史」分頁共用同一套尺寸與繪製邏輯）
    // ============================================================
    (function ensureSharedCardSvgDefs() {
        const existing = document.getElementById('ch-shared-svg-defs');
        if (existing) existing.remove();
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
        if (document.body) {
            document.body.appendChild(wrap.firstElementChild);
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                if (!document.getElementById('ch-shared-svg-defs')) {
                    document.body.appendChild(wrap.firstElementChild);
                }
            }, { once: true });
        }
    })();

    // ============================================================
    // ✨ 盤中價格逐字元變色（0.5 秒紅／綠過渡）與變動字元平滑過渡特效
    // 規則：如 123.45 -> 124.56，自第一個變動字元起（"4"、"."、"5"、"6"）皆平滑變為綠／紅色 0.5 秒後過渡回白色；
    // 其中字元本身真的改變的位置（"4"、"5"、"6"）額外播放新舊字元滑動淡入淡出過渡，未改變字元（如 "."）僅平滑變色不跳動。
    // 舊字元透過 CSS ::before 讀取 data-old 繪製，確保元素的 .textContent 始終為純淨的新價格字串。
    // ============================================================
    function renderPriceTickHtml(priceStr) {
        const str = String(priceStr == null ? '' : priceStr);
        if (!str || str === '----' || str === '--') return escapeHtml(str || '----');
        let inner = '';
        for (let i = 0; i < str.length; i++) {
            const ch = escapeHtml(str[i]);
            inner += `<span class="ptick-ch"><span class="ptick-cur">${ch}</span></span>`;
        }
        return `<span class="ptick-wrap">${inner}</span>`;
    }
    window.renderPriceTickHtml = renderPriceTickHtml;

    function applyAnimatedPriceTick(el, newPriceNum, animateNow = true) {
        if (!el) return;
        const hasValidNew = typeof newPriceNum === 'number' && isFinite(newPriceNum) && newPriceNum > 0;
        const newStr = hasValidNew ? newPriceNum.toFixed(2) : '----';
        const prevAttr = el.getAttribute('data-price-num');
        const oldNum = (prevAttr !== null && prevAttr !== '') ? parseFloat(prevAttr) : NaN;
        const hasValidOld = typeof oldNum === 'number' && isFinite(oldNum) && oldNum > 0;
        const oldStr = hasValidOld ? oldNum.toFixed(2) : '';

        el.setAttribute('data-price-num', hasValidNew ? String(newPriceNum) : '');

        if (!hasValidNew) {
            el.textContent = '----';
            return;
        }

        // 首次寫入、無須動畫、元素隱藏中、或顯示字串至小數點 2 位並未改變時：僅確保結構同步，不觸發變色
        if (!animateNow || !hasValidOld || oldStr === newStr || el.offsetParent === null) {
            const wrapExisting = el.querySelector('.ptick-wrap');
            if (!wrapExisting || el.textContent !== newStr) {
                el.innerHTML = renderPriceTickHtml(newStr);
            }
            return;
        }

        const dir = newPriceNum >= oldNum ? 'up' : 'down';
        const colorCls = dir === 'up' ? 'ptick-color-up' : 'ptick-color-down';
        const oppColorCls = dir === 'up' ? 'ptick-color-down' : 'ptick-color-up';
        const morphCls = dir === 'up' ? 'ptick-morph-up' : 'ptick-morph-down';

        // 找出由左至右第一個變動的字元位置（若位數改變則整串自 index 0 起皆變色，並靠右對齊比對哪些字元需要文字過渡）
        let firstDiffIdx = 0;
        const lenDiff = newStr.length - oldStr.length;
        if (lenDiff === 0) {
            firstDiffIdx = newStr.length;
            for (let i = 0; i < newStr.length; i++) {
                if (oldStr[i] !== newStr[i]) {
                    firstDiffIdx = i;
                    break;
                }
            }
            if (firstDiffIdx >= newStr.length) return;
        } else {
            firstDiffIdx = 0;
        }

        let wrap = el.querySelector('.ptick-wrap');
        if (!wrap) {
            el.innerHTML = renderPriceTickHtml(oldStr);
            wrap = el.querySelector('.ptick-wrap');
        }
        if (!wrap) {
            el.innerHTML = renderPriceTickHtml(newStr);
            return;
        }

        // 同步 .ptick-ch 子節點數量（由左側增減，保留右側既有小數點與小數位 DOM 節點以維持 CSS transition 連續性）
        while (wrap.children.length < newStr.length) {
            const sp = document.createElement('span');
            sp.className = 'ptick-ch';
            sp.innerHTML = '<span class="ptick-cur"></span>';
            wrap.insertBefore(sp, wrap.firstChild);
        }
        while (wrap.children.length > newStr.length) {
            if (wrap.firstChild._ptickColorTimer) clearTimeout(wrap.firstChild._ptickColorTimer);
            if (wrap.firstChild._ptickMorphTimer) clearTimeout(wrap.firstChild._ptickMorphTimer);
            wrap.removeChild(wrap.firstChild);
        }

        // 若剛新增了前導位數節點，先強制一次 reflow 讓初始白色狀態生效，確保後續加上 colorCls 時一樣有顏色過渡
        if (lenDiff > 0) {
            void wrap.offsetWidth;
        }

        const chNodes = wrap.children;
        for (let i = 0; i < newStr.length; i++) {
            const chEl = chNodes[i];
            let curEl = chEl.querySelector('.ptick-cur');
            if (!curEl) {
                curEl = document.createElement('span');
                curEl.className = 'ptick-cur';
                chEl.textContent = '';
                chEl.appendChild(curEl);
            }
            const newCh = newStr[i];
            const oldIdx = i - lenDiff;
            const oldCh = (oldIdx >= 0 && oldIdx < oldStr.length) ? oldStr[oldIdx] : '';

            if (i < firstDiffIdx) {
                if (curEl.textContent !== newCh) curEl.textContent = newCh;
                continue;
            }

            // 1. 僅「字元本身真的改變」的位置（例如 123.45 -> 124.56 中的 "4"、"5"、"6"，不含 "."）套用文字過渡動畫
            if (oldCh !== newCh) {
                if (chEl._ptickMorphTimer) {
                    clearTimeout(chEl._ptickMorphTimer);
                    chEl._ptickMorphTimer = null;
                }
                chEl.classList.remove('ptick-morph-up', 'ptick-morph-down');
                if (oldCh) {
                    chEl.setAttribute('data-old', oldCh);
                } else {
                    chEl.removeAttribute('data-old');
                }
                curEl.textContent = newCh;
                void chEl.offsetWidth;
                chEl.classList.add(morphCls);
                chEl._ptickMorphTimer = setTimeout(() => {
                    chEl.classList.remove('ptick-morph-up', 'ptick-morph-down');
                    chEl.removeAttribute('data-old');
                    chEl._ptickMorphTimer = null;
                }, 270);
            } else if (curEl.textContent !== newCh) {
                curEl.textContent = newCh;
            }

            // 2. 自第一個變動位置起的所有字元（例如 "4"、"."、"5"、"6"）皆平滑過渡為綠／紅色，維持 0.5 秒後平滑過渡回白色
            if (chEl._ptickColorTimer) {
                clearTimeout(chEl._ptickColorTimer);
                chEl._ptickColorTimer = null;
            }
            chEl.classList.remove(oppColorCls);
            chEl.classList.add(colorCls);
            chEl._ptickColorTimer = setTimeout(() => {
                chEl.classList.remove('ptick-color-up', 'ptick-color-down');
                chEl._ptickColorTimer = null;
            }, 500);
        }
    }
    window.applyAnimatedPriceTick = applyAnimatedPriceTick;

    // 點按百分比的紅綠圓角矩形：全域同步切換「±X.XX%」↔「精確漲跌數值（如 +12.34）」
    window.pctPillShowExact = false;

    function formatPctAndDiffStrings(changePct, changeDiff, isUp) {
        const pctR = Math.round((Number(changePct) || 0) * 100) / 100;
        const diffR = Math.round((Number(changeDiff) || 0) * 100) / 100;
        const pctSign = pctR > 0 ? '+' : (pctR < 0 ? '' : (isUp ? '+' : '-'));
        const diffSign = diffR > 0 ? '+' : (diffR < 0 ? '' : (isUp ? '+' : '-'));
        return {
            pctStr: `${pctSign}${pctR === 0 ? '0.00' : pctR.toFixed(2)}%`,
            diffStr: `${diffSign}${diffR === 0 ? '0.00' : diffR.toFixed(2)}`
        };
    }
    window.formatPctAndDiffStrings = formatPctAndDiffStrings;

    function togglePctPillDisplayMode(e) {
        if (e) {
            e.stopPropagation();
        }
        window.pctPillShowExact = !window.pctPillShowExact;
        document.querySelectorAll('.ch-pct-pill[data-pct][data-diff], .ohlc-delta[data-pct][data-diff]').forEach(el => {
            el.textContent = window.pctPillShowExact ? el.getAttribute('data-diff') : el.getAttribute('data-pct');
        });
        if (window.cardHistoryDayChart && window.cardHistoryDayChart._isPointerHolding) {
            window.cardHistoryDayChart.update('none');
        }
    }
    window.togglePctPillDisplayMode = togglePctPillDisplayMode;

    function buildPctPillHtml(changePct, changeDiff, isUp, hasData = true) {
        if (!hasData) {
            return `<div class="ch-pct-pill flat" onclick="event.stopPropagation()" ondblclick="event.stopPropagation()">--</div>`;
        }
        const { pctStr, diffStr } = formatPctAndDiffStrings(changePct, changeDiff, isUp);
        const pillClass = isUp ? 'up' : 'down';
        const displayStr = window.pctPillShowExact ? diffStr : pctStr;
        return `<div class="ch-pct-pill ${pillClass}" data-pct="${pctStr}" data-diff="${diffStr}" onclick="togglePctPillDisplayMode(event)" ondblclick="event.stopPropagation()" title="點擊切換百分比／漲跌數值">${displayStr}</div>`;
    }
    window.buildPctPillHtml = buildPctPillHtml;

    // 「開」（對比昨收價）、「收」（對比開盤價）的漲跌百分比／精確數值（受紅綠圓角矩形全域同步切換影響）
    function computeOhlcDeltaStrings(val, refVal) {
        if (!(typeof val === 'number' && isFinite(val) && val > 0 && typeof refVal === 'number' && isFinite(refVal) && refVal > 0)) {
            return { valid: false, dirCls: 'flat', pctStr: '--', diffStr: '--' };
        }
        const diff = val - refVal;
        if (Math.abs(diff) <= 1e-6) {
            return { valid: true, dirCls: 'flat', pctStr: '0.00%', diffStr: '0.00' };
        }
        const isUp = diff > 0;
        const pct = (diff / refVal) * 100;
        const { pctStr, diffStr } = formatPctAndDiffStrings(pct, diff, isUp);
        return { valid: true, dirCls: isUp ? 'up' : 'down', pctStr, diffStr };
    }
    window.computeOhlcDeltaStrings = computeOhlcDeltaStrings;

    function buildOhlcDeltaHtml(val, refVal, extraCls = '') {
        const { valid, dirCls, pctStr, diffStr } = computeOhlcDeltaStrings(val, refVal);
        const cls = `ohlc-delta ${dirCls}${extraCls ? ' ' + extraCls : ''}`;
        if (!valid) {
            return `<span class="${cls}">--</span>`;
        }
        const displayStr = window.pctPillShowExact ? diffStr : pctStr;
        return `<span class="${cls}" data-pct="${pctStr}" data-diff="${diffStr}">${displayStr}</span>`;
    }
    window.buildOhlcDeltaHtml = buildOhlcDeltaHtml;

    function patchOhlcDeltaEl(el, val, refVal, extraCls = '') {
        if (!el) return;
        const { valid, dirCls, pctStr, diffStr } = computeOhlcDeltaStrings(val, refVal);
        el.className = `ohlc-delta ${dirCls}${extraCls ? ' ' + extraCls : ''}`;
        if (!valid) {
            el.removeAttribute('data-pct');
            el.removeAttribute('data-diff');
            el.textContent = '--';
        } else {
            el.setAttribute('data-pct', pctStr);
            el.setAttribute('data-diff', diffStr);
            el.textContent = window.pctPillShowExact ? diffStr : pctStr;
        }
    }
    window.patchOhlcDeltaEl = patchOhlcDeltaEl;

    // 「開」右側對比昨收價、「收」右側對比開盤價的白色正反三角形
    function buildOhlcTriHtml(val, refVal) {
        if (!(typeof val === 'number' && isFinite(val) && val > 0 && typeof refVal === 'number' && isFinite(refVal) && refVal > 0)) {
            return `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
        }
        const diff = val - refVal;
        if (diff > 1e-6) {
            return `<span class="ohlc-tri-slot" aria-hidden="true"><svg class="ohlc-tri" viewBox="0 0 8 7"><polygon points="4,0.6 7.6,6.6 0.4,6.6" fill="#ffffff"></polygon></svg></span>`;
        }
        if (diff < -1e-6) {
            return `<span class="ohlc-tri-slot" aria-hidden="true"><svg class="ohlc-tri" viewBox="0 0 8 7"><polygon points="0.4,0.6 7.6,0.6 4,6.6" fill="#ffffff"></polygon></svg></span>`;
        }
        return `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
    }
    window.buildOhlcTriHtml = buildOhlcTriHtml;

    function downsampleMiniBars(bars, finalClose) {
        const safeClose = (typeof finalClose === 'number' && isFinite(finalClose)) ? finalClose : 0;
        if (!bars || bars.length === 0) return [{ tSec: null, c: safeClose }, { tSec: null, c: safeClose }];
        if (bars.length === 1) {
            const b0 = bars[0];
            const t0 = typeof b0.tSec === 'number' ? b0.tSec : null;
            return [
                { tSec: t0, c: b0.o ?? safeClose },
                { tSec: t0 !== null ? t0 + 60 : null, c: safeClose }
            ];
        }
        const MAX_PTS = 56;
        if (bars.length <= MAX_PTS) {
            const arr = bars.map(b => ({ tSec: typeof b.tSec === 'number' ? b.tSec : null, c: b.c }));
            arr[arr.length - 1] = { tSec: arr[arr.length - 1].tSec, c: safeClose };
            return arr;
        }
        const out = [{ tSec: typeof bars[0].tSec === 'number' ? bars[0].tSec : null, c: bars[0].c }];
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
                out.push({ tSec: typeof bars[minIdx].tSec === 'number' ? bars[minIdx].tSec : null, c: bars[minIdx].c });
            } else if (minIdx < maxIdx) {
                out.push(
                    { tSec: typeof bars[minIdx].tSec === 'number' ? bars[minIdx].tSec : null, c: bars[minIdx].c },
                    { tSec: typeof bars[maxIdx].tSec === 'number' ? bars[maxIdx].tSec : null, c: bars[maxIdx].c }
                );
            } else {
                out.push(
                    { tSec: typeof bars[maxIdx].tSec === 'number' ? bars[maxIdx].tSec : null, c: bars[maxIdx].c },
                    { tSec: typeof bars[minIdx].tSec === 'number' ? bars[minIdx].tSec : null, c: bars[minIdx].c }
                );
            }
        }
        const lastT = typeof bars[bars.length - 1].tSec === 'number' ? bars[bars.length - 1].tSec : null;
        out.push({ tSec: lastT, c: safeClose });
        return out;
    }
    window.downsampleMiniBars = downsampleMiniBars;
    function downsampleMiniPrices(bars, finalClose) {
        return downsampleMiniBars(bars, finalClose).map(b => b.c);
    }
    window.downsampleMiniPrices = downsampleMiniPrices;

    // 4:3 迷你折線圖：
    // 1. 含灰白色昨收虛線（全程高於昨收置於最底部、全程低於昨收置於最頂部，橫跨完整當日寬度）
    // 2. 高於昨收與低於昨收的區段獨立上綠色（--color-up）與紅色（--color-down），半透明填色朝向灰白色昨收虛線覆蓋（虛線到實體線之間填滿）
    // 3. 當日盤中按實際已開盤分鐘比例（例如 60/390）繪製於左側，右側未開盤時段預留空白不硬拉伸
    function buildSharedMiniLineSvg(day) {
        if (!day || !(day.close > 0)) {
            return `<svg viewBox="0 0 64 48" preserveAspectRatio="none" aria-hidden="true">
                <line x1="1" y1="24" x2="63" y2="24" stroke="rgba(235,238,245,0.35)" stroke-width="1" stroke-dasharray="2.4 2.2"></line>
            </svg>`;
        }
        const sampledBars = downsampleMiniBars(day.bars, day.close);
        const pts = sampledBars.map(b => b.c);
        const W = 64, H = 48, PAD_Y = 4, DRAW_H = H - PAD_Y * 2;
        const prev = (typeof day.prevClose === 'number' && isFinite(day.prevClose) && day.prevClose > 0)
            ? day.prevClose
            : (day.open > 0 ? day.open : pts[0]);

        const n = pts.length;
        const xFracs = (day.granularity !== '1d' && window.IntradaySessionUtils && typeof window.IntradaySessionUtils.computeMiniChartXFractions === 'function')
            ? window.IntradaySessionUtils.computeMiniChartXFractions(sampledBars, day.symbol, day.tz, day.dateStr, day.meta)
            : sampledBars.map((_, i) => (n > 1 ? i / (n - 1) : 0.5));

        const xs = new Array(n);
        for (let i = 0; i < n; i++) {
            xs[i] = 1 + xFracs[i] * (W - 2);
        }
        // 開盤第一分鐘極窄時確保至少有 0.9px 水平跨度，使線條與端點清晰可見
        if (n >= 2 && (xs[n - 1] - xs[0]) < 0.9) {
            const x0 = xs[0];
            for (let i = 0; i < n; i++) {
                xs[i] = Math.min(W - 1, x0 + (i / (n - 1)) * 0.9);
            }
        }

        let minP = Infinity, maxP = -Infinity;
        for (let i = 0; i < n; i++) {
            if (pts[i] < minP) minP = pts[i];
            if (pts[i] > maxP) maxP = pts[i];
        }
        const span = maxP - minP;
        const ys = new Array(n);

        let yPrev;
        let allAbove = false;
        let allBelow = false;

        if (span > 1e-9) {
            if (minP >= prev - 1e-9) {
                yPrev = PAD_Y + DRAW_H; // 全程高於（或觸及）昨收 → 昨收虛線置於最底部
                allAbove = true;
                const gapPad = (minP > prev + 1e-9) ? 2.5 : 0;
                const usableH = DRAW_H - gapPad;
                for (let i = 0; i < n; i++) {
                    ys[i] = PAD_Y + ((maxP - pts[i]) / span) * usableH;
                }
            } else if (maxP <= prev + 1e-9) {
                yPrev = PAD_Y;          // 全程低於（或觸及）昨收 → 昨收虛線置於最頂部
                allBelow = true;
                const gapPad = (maxP < prev - 1e-9) ? 2.5 : 0;
                const usableH = DRAW_H - gapPad;
                for (let i = 0; i < n; i++) {
                    ys[i] = (PAD_Y + gapPad) + ((maxP - pts[i]) / span) * usableH;
                }
            } else {
                for (let i = 0; i < n; i++) {
                    ys[i] = PAD_Y + ((maxP - pts[i]) / span) * DRAW_H;
                }
                yPrev = PAD_Y + ((maxP - prev) / span) * DRAW_H;
            }
        } else {
            const p0 = pts[0];
            let yFixed = H / 2;
            if (p0 > prev + 1e-9) {
                yFixed = PAD_Y;
                yPrev = PAD_Y + DRAW_H;
                allAbove = true;
            } else if (p0 < prev - 1e-9) {
                yFixed = PAD_Y + DRAW_H;
                yPrev = PAD_Y;
                allBelow = true;
            } else {
                yFixed = H / 2;
                yPrev = H / 2;
                if (day.isUp !== false) allAbove = true; else allBelow = true;
            }
            for (let i = 0; i < n; i++) {
                ys[i] = yFixed;
            }
        }

        const runs = [];
        if (allAbove || allBelow) {
            const side = allAbove ? 'up' : 'down';
            const rPts = [];
            for (let i = 0; i < n; i++) rPts.push({ x: xs[i], y: ys[i] });
            runs.push({ side, points: rPts });
        } else {
            let curSide = pts[0] >= prev ? 'up' : 'down';
            let curPts = [{ x: xs[0], y: ys[0] }];
            let decided = Math.abs(pts[0] - prev) > 1e-9;

            for (let i = 0; i < n - 1; i++) {
                const d0 = pts[i] - prev;
                const d1 = pts[i + 1] - prev;
                if (!decided && Math.abs(d1) > 1e-9) {
                    curSide = d1 > 0 ? 'up' : 'down';
                    decided = true;
                }
                if ((d0 > 1e-9 && d1 < -1e-9) || (d0 < -1e-9 && d1 > 1e-9)) {
                    const ratio = (prev - pts[i]) / (pts[i + 1] - pts[i]);
                    const xCross = xs[i] + ratio * (xs[i + 1] - xs[i]);
                    const crossPt = { x: xCross, y: yPrev };
                    curPts.push(crossPt);
                    runs.push({ side: curSide, points: curPts });
                    curSide = d1 > 0 ? 'up' : 'down';
                    curPts = [crossPt, { x: xs[i + 1], y: ys[i + 1] }];
                    decided = true;
                } else if (Math.abs(d1) <= 1e-9) {
                    curPts.push({ x: xs[i + 1], y: yPrev });
                } else {
                    const nextSide = d1 > 0 ? 'up' : 'down';
                    if (nextSide !== curSide) {
                        runs.push({ side: curSide, points: curPts });
                        curSide = nextSide;
                        curPts = [{ x: xs[i], y: yPrev }, { x: xs[i + 1], y: ys[i + 1] }];
                    } else {
                        curPts.push({ x: xs[i + 1], y: ys[i + 1] });
                    }
                    decided = true;
                }
            }
            if (curPts.length >= 2) runs.push({ side: curSide, points: curPts });
        }

        const yBase = yPrev.toFixed(1);
        let upLineD = '', downLineD = '', upAreaD = '', downAreaD = '';
        for (let r = 0; r < runs.length; r++) {
            const { side, points } = runs[r];
            if (points.length < 2) continue;
            let seg = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
            for (let k = 1; k < points.length; k++) {
                seg += `L${points[k].x.toFixed(1)},${points[k].y.toFixed(1)}`;
            }
            const firstX = points[0].x.toFixed(1);
            const lastX = points[points.length - 1].x.toFixed(1);
            // 半透明填色直接閉合至灰白色昨收虛線 yBase（白色虛線與紅綠實體線之間填滿）
            const area = `${seg}L${lastX},${yBase}L${firstX},${yBase}Z`;
            if (side === 'up') {
                upLineD += seg;
                upAreaD += area;
            } else {
                downLineD += seg;
                downAreaD += area;
            }
        }

        return `<svg viewBox="0 0 64 48" preserveAspectRatio="none" aria-hidden="true">` +
            (upAreaD ? `<path d="${upAreaD}" fill="url(#ch-mini-grad-up)"></path>` : '') +
            (downAreaD ? `<path d="${downAreaD}" fill="url(#ch-mini-grad-down)"></path>` : '') +
            `<line x1="1" y1="${yBase}" x2="${(W - 1).toFixed(1)}" y2="${yBase}" stroke="rgba(235,238,245,0.58)" stroke-width="1.05" stroke-dasharray="2.5 2.2"></line>` +
            (upLineD ? `<path d="${upLineD}" fill="none" style="stroke:var(--color-up);" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` : '') +
            (downLineD ? `<path d="${downLineD}" fill="none" style="stroke:var(--color-down);" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>` : '') +
            `</svg>`;
    }
    window.buildSharedMiniLineSvg = buildSharedMiniLineSvg;

    function buildSharedDailyKBarSvg(day) {
        if (!day || !(day.close > 0)) {
            return `<svg viewBox="0 0 16 48" aria-hidden="true">
                <rect x="3" y="23" width="10" height="2" rx="1" fill="rgba(255,255,255,0.18)"></rect>
            </svg>`;
        }
        const H = 48, PAD_Y = 4, DRAW_H = H - PAD_Y * 2;
        const isCandleUp = typeof day.isCandleUp === 'boolean'
            ? day.isCandleUp
            : (Math.abs(day.close - day.open) > 1e-9 ? day.close > day.open : day.isUp !== false);
        const colorVar = isCandleUp ? 'var(--color-up)' : 'var(--color-down)';
        const span = day.high - day.low;

        if (!(span > 1e-9)) {
            return `<svg viewBox="0 0 16 48" aria-hidden="true">
                <rect x="3" y="23" width="10" height="2" rx="1" style="fill:${colorVar};"></rect>
            </svg>`;
        }

        const topVal = Math.max(day.open, day.close);
        const botVal = Math.min(day.open, day.close);
        let yTop = PAD_Y + ((day.high - topVal) / span) * DRAW_H;
        const yBot = PAD_Y + ((day.high - botVal) / span) * DRAW_H;
        const bodyH = Math.max(2.2, yBot - yTop);
        if (yTop + bodyH > PAD_Y + DRAW_H) yTop = PAD_Y + DRAW_H - bodyH;

        return `<svg viewBox="0 0 16 48" aria-hidden="true">
            <line x1="8" y1="${PAD_Y}" x2="8" y2="${PAD_Y + DRAW_H}" stroke-width="1.6" stroke-linecap="round" style="stroke:${colorVar};"></line>
            <rect x="3" y="${yTop.toFixed(1)}" width="10" height="${bodyH.toFixed(1)}" rx="1.2" style="fill:${colorVar};"></rect>
        </svg>`;
    }
    window.buildSharedDailyKBarSvg = buildSharedDailyKBarSvg;

    function addCardPrompt() {
        const grid = document.getElementById('cards-grid'), box = document.createElement('div');
        box.style = "border: 2px dashed var(--color-acc); border-radius: 12px; background: rgba(0,212,255,0.05); display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 124px; padding: 14px;";
        box.innerHTML = `<input type="text" id="new-card-input" placeholder="代號 (如 AAPL)" autocomplete="off" style="width:82%; padding:8px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(0,0,0,0.6); color:#fff; text-align:center; font-weight:bold; font-size:14px; outline:none; text-transform:uppercase; margin-bottom:10px;"> <div style="display:flex; gap:10px;"><button onclick="confirmAddCard()" style="background:var(--color-acc); color:#000; border:none; padding:5px 15px; border-radius:6px; font-weight:bold; cursor:pointer;">新增</button><button onclick="renderCards(true)" style="background:rgba(255,255,255,0.1); color:#fff; border:none; padding:5px 15px; border-radius:6px; cursor:pointer;">取消</button></div>`;
        grid.replaceChild(box, grid.lastElementChild); document.getElementById('new-card-input').focus();
    }
    function confirmAddCard() { const val = document.getElementById('new-card-input').value.trim().toUpperCase(); if(val && !state.cardTickers.includes(val)) { state.cardTickers.push(val); saveData(); renderPinnedTickers(); fetchAllCardsData(); } else { renderCards(true); } }

    function cardDayKeyInTz(utcSec, tz) {
        try {
            const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
            return fmt.format(new Date(utcSec * 1000));
        } catch (e) {
            return new Date(utcSec * 1000).toISOString().slice(0, 10);
        }
    }

    async function fetchAllCardsData() {
        if (state.cardTickers.length === 0) return;
        const nowMs = Date.now();

        const promises = state.cardTickers.map(async (t) => {
            try {
                const prevCached = cardsDataCache[t] || null;
                const needDaily = !prevCached || !prevCached._dailyLoadedAt || (nowMs - prevCached._dailyLoadedAt > 45000);

                const [dailyJson, intra1mJson] = await Promise.all([
                    needDaily
                        ? fetch(`${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=1mo&interval=1d`)}`, { cache: "no-store" })
                            .then(r => r.ok ? r.json() : null).catch(() => null)
                        : Promise.resolve(null),
                    fetch(`${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=1d&interval=1m`)}`, { cache: "no-store" })
                        .then(r => r.ok ? r.json() : null).catch(() => null)
                ]);

                const dRes = dailyJson && dailyJson.chart && dailyJson.chart.result ? dailyJson.chart.result[0] : null;
                let iRes = intra1mJson && intra1mJson.chart && intra1mJson.chart.result ? intra1mJson.chart.result[0] : null;
                let intraGran = '1m';
                if (!iRes || !Array.isArray(iRes.timestamp) || iRes.timestamp.length === 0) {
                    const intra5mJson = await fetch(`${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=5d&interval=5m`)}`, { cache: "no-store" })
                        .then(r => r.ok ? r.json() : null).catch(() => null);
                    const iRes5 = intra5mJson && intra5mJson.chart && intra5mJson.chart.result ? intra5mJson.chart.result[0] : null;
                    if (iRes5 && Array.isArray(iRes5.timestamp) && iRes5.timestamp.length > 0) {
                        iRes = iRes5;
                        intraGran = '5m';
                    }
                }
                if (!dRes && !iRes && !prevCached) return;

                const meta = (iRes && iRes.meta) || (dRes && dRes.meta) || {};
                const dMeta = (dRes && dRes.meta) || {};
                const tz = meta.exchangeTimezoneName || dMeta.exchangeTimezoneName || (window.IntradaySessionUtils ? window.IntradaySessionUtils.guessExchangeTz(t, meta) : (/\.TW(O)?$/i.test(t) ? 'Asia/Taipei' : 'America/New_York'));

                let rsi = prevCached ? prevCached.rsi : null;
                let dailyBars = (prevCached && prevCached._dailyBars) ? prevCached._dailyBars : [];
                let dailyLoadedAt = prevCached ? prevCached._dailyLoadedAt : 0;

                if (dRes) {
                    const dq = (dRes.indicators && dRes.indicators.quote && dRes.indicators.quote[0]) || {};
                    const dTs = dRes.timestamp || [];
                    const parsedDaily = [];
                    for (let i = 0; i < dTs.length; i++) {
                        const c = dq.close ? dq.close[i] : null;
                        if (c == null || !isFinite(c)) continue;
                        const o = (dq.open && dq.open[i] != null && isFinite(dq.open[i])) ? dq.open[i] : c;
                        const h = (dq.high && dq.high[i] != null && isFinite(dq.high[i])) ? dq.high[i] : Math.max(o, c);
                        const l = (dq.low && dq.low[i] != null && isFinite(dq.low[i])) ? dq.low[i] : Math.min(o, c);
                        parsedDaily.push({ dateStr: cardDayKeyInTz(dTs[i], tz), o, h, l, c });
                    }
                    if (parsedDaily.length > 0) {
                        dailyBars = parsedDaily;
                        dailyLoadedAt = nowMs;
                        rsi = calculateRSI(parsedDaily.map(b => b.c), 14);
                    }
                }

                let latestIntraDate = null;
                let intraDayBars = [];
                if (iRes && iRes.timestamp && iRes.timestamp.length > 0) {
                    const iq = (iRes.indicators && iRes.indicators.quote && iRes.indicators.quote[0]) || {};
                    const iTs = iRes.timestamp;
                    const byDay = new Map();
                    for (let i = 0; i < iTs.length; i++) {
                        const c = iq.close ? iq.close[i] : null;
                        if (c == null || !isFinite(c)) continue;
                        const o = (iq.open && iq.open[i] != null && isFinite(iq.open[i])) ? iq.open[i] : c;
                        const h = (iq.high && iq.high[i] != null && isFinite(iq.high[i])) ? iq.high[i] : Math.max(o, c);
                        const l = (iq.low && iq.low[i] != null && isFinite(iq.low[i])) ? iq.low[i] : Math.min(o, c);
                        const dk = cardDayKeyInTz(iTs[i], tz);
                        let arr = byDay.get(dk);
                        if (!arr) { arr = []; byDay.set(dk, arr); }
                        arr.push({ tSec: iTs[i], o, h, l, c });
                    }
                    const sortedDays = [...byDay.keys()].sort();
                    if (sortedDays.length > 0) {
                        latestIntraDate = sortedDays[sortedDays.length - 1];
                        intraDayBars = byDay.get(latestIntraDate) || [];
                    }
                }

                const lastDaily = dailyBars.length > 0 ? dailyBars[dailyBars.length - 1] : null;
                let open, high, low, close, prevClose;

                if (intraDayBars.length > 0 && (!lastDaily || latestIntraDate >= lastDaily.dateStr)) {
                    let iHigh = -Infinity, iLow = Infinity;
                    for (let k = 0; k < intraDayBars.length; k++) {
                        if (intraDayBars[k].h > iHigh) iHigh = intraDayBars[k].h;
                        if (intraDayBars[k].l < iLow) iLow = intraDayBars[k].l;
                    }
                    const sameDayDaily = (lastDaily && lastDaily.dateStr === latestIntraDate) ? lastDaily : null;
                    open = sameDayDaily ? sameDayDaily.o : intraDayBars[0].o;
                    close = (typeof meta.regularMarketPrice === 'number' && isFinite(meta.regularMarketPrice))
                        ? meta.regularMarketPrice
                        : intraDayBars[intraDayBars.length - 1].c;
                    high = Math.max(iHigh, sameDayDaily ? sameDayDaily.h : -Infinity, (typeof meta.regularMarketDayHigh === 'number' && isFinite(meta.regularMarketDayHigh)) ? meta.regularMarketDayHigh : -Infinity, close);
                    low = Math.min(iLow, (sameDayDaily && sameDayDaily.l > 0) ? sameDayDaily.l : Infinity, (typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0) ? meta.regularMarketDayLow : Infinity, close);

                    if (sameDayDaily && dailyBars.length >= 2) {
                        prevClose = dailyBars[dailyBars.length - 2].c;
                    } else if (!sameDayDaily && lastDaily) {
                        prevClose = lastDaily.c;
                    } else {
                        prevClose = meta.previousClose ?? dMeta.previousClose ?? open;
                    }
                } else if (lastDaily) {
                    open = lastDaily.o;
                    close = (typeof dMeta.regularMarketPrice === 'number' && isFinite(dMeta.regularMarketPrice)) ? dMeta.regularMarketPrice : lastDaily.c;
                    high = Math.max(lastDaily.h, close);
                    low = Math.min(lastDaily.l, close);
                    prevClose = dailyBars.length >= 2 ? dailyBars[dailyBars.length - 2].c : (dMeta.previousClose ?? open);
                    intraGran = '1d';
                } else if (prevCached) {
                    return;
                } else {
                    const p = meta.regularMarketPrice || dMeta.regularMarketPrice || 0;
                    open = p; high = p; low = p; close = p; prevClose = meta.previousClose || p;
                    intraGran = '1d';
                }

                if (!(intraDayBars.length > 0) && close > 0) {
                    intraDayBars = [{ o: open, h: high, l: low, c: open }, { o: open, h: high, l: low, c: close }];
                    intraGran = '1d';
                }

                const changeDiff = (prevClose && prevClose > 0) ? (close - prevClose) : 0;
                const changePct = (prevClose && prevClose > 0) ? ((changeDiff / prevClose) * 100) : 0;
                const isUp = (prevClose && prevClose > 0) ? (close >= prevClose) : (close >= open);
                const isCandleUp = Math.abs(close - open) > 1e-9 ? (close > open) : isUp;

                if (close > 0) globalPriceCache[t] = close;
                cardsDataCache[t] = {
                    symbol: t,
                    tz,
                    dateStr: latestIntraDate || (lastDaily && lastDaily.dateStr) || null,
                    granularity: intraGran,
                    meta,
                    price: close,
                    open,
                    high,
                    low,
                    close,
                    prevClose,
                    changeDiff,
                    changePct,
                    isUp,
                    isCandleUp,
                    bars: intraDayBars,
                    rsi,
                    fiftyTwoWeekHigh: dMeta.fiftyTwoWeekHigh ?? meta.fiftyTwoWeekHigh ?? (prevCached && prevCached.fiftyTwoWeekHigh) ?? null,
                    fiftyTwoWeekLow: dMeta.fiftyTwoWeekLow ?? meta.fiftyTwoWeekLow ?? (prevCached && prevCached.fiftyTwoWeekLow) ?? null,
                    volume: meta.regularMarketVolume ?? dMeta.regularMarketVolume ?? (prevCached && prevCached.volume) ?? null,
                    _dailyBars: dailyBars,
                    _dailyLoadedAt: dailyLoadedAt
                };
            } catch (e) {}
        });

        await Promise.all(promises);

        if (!isCardEditMode) {
            const cardsView = document.getElementById('view-cards');
            const paneList = document.getElementById('cards-pane-list');
            const listVisible = !!(cardsView && cardsView.classList.contains('active') && (!paneList || paneList.style.display !== 'none'));
            renderCards({ animateTick: listVisible });
        }
    }

    function patchWatchlistCardDom(cardEl, cData, animateTick) {
        const hasPrice = cData.price > 0;
        const hasPrev = hasPrice && cData.prevClose > 0;
        const priceEl = cardEl.querySelector('.wc-price-num');
        if (priceEl) {
            applyAnimatedPriceTick(priceEl, hasPrice ? cData.price : 0, animateTick);
        }

        const pillEl = cardEl.querySelector('.ch-pct-pill');
        if (pillEl) {
            if (!hasPrev) {
                pillEl.className = 'ch-pct-pill flat';
                pillEl.removeAttribute('data-pct');
                pillEl.removeAttribute('data-diff');
                pillEl.textContent = '--';
            } else {
                const { pctStr, diffStr } = formatPctAndDiffStrings(cData.changePct, cData.changeDiff, cData.isUp);
                pillEl.className = `ch-pct-pill ${cData.isUp ? 'up' : 'down'}`;
                pillEl.setAttribute('data-pct', pctStr);
                pillEl.setAttribute('data-diff', diffStr);
                pillEl.setAttribute('title', '點擊切換百分比／漲跌數值');
                pillEl.onclick = togglePctPillDisplayMode;
                pillEl.textContent = window.pctPillShowExact ? diffStr : pctStr;
            }
        }

        const fmtVal = (v) => (hasPrice && typeof v === 'number' && isFinite(v) && v > 0) ? v.toFixed(2) : '--';
        const openTri = hasPrice ? buildOhlcTriHtml(cData.open, cData.prevClose) : `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
        const closeTri = hasPrice ? buildOhlcTriHtml(cData.close, cData.open) : `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
        const ohlcItems = cardEl.querySelectorAll('.wc-ohlc-item');
        if (ohlcItems.length === 4) {
            const lbl0 = ohlcItems[0].querySelector('.wc-ohlc-lbl');
            const val0 = ohlcItems[0].querySelector('.wc-ohlc-val');
            const dlt0 = ohlcItems[0].querySelector('.ohlc-delta');
            if (lbl0) lbl0.innerHTML = `開${openTri}`;
            if (val0) val0.textContent = fmtVal(cData.open);
            patchOhlcDeltaEl(dlt0, hasPrice ? cData.open : 0, hasPrev ? cData.prevClose : 0);

            const lbl1 = ohlcItems[1].querySelector('.wc-ohlc-lbl');
            const val1 = ohlcItems[1].querySelector('.wc-ohlc-val');
            const dlt1 = ohlcItems[1].querySelector('.ohlc-delta');
            if (lbl1) lbl1.innerHTML = `收${closeTri}`;
            if (val1) val1.textContent = fmtVal(cData.close);
            patchOhlcDeltaEl(dlt1, hasPrice ? cData.close : 0, hasPrice ? cData.open : 0);

            const val2 = ohlcItems[2].querySelector('.wc-ohlc-val');
            if (val2) val2.textContent = fmtVal(cData.high);

            const val3 = ohlcItems[3].querySelector('.wc-ohlc-val');
            if (val3) val3.textContent = fmtVal(cData.low);
        }

        const miniBox = cardEl.querySelector('.ch-mini-chart-box');
        if (miniBox) miniBox.innerHTML = buildSharedMiniLineSvg(cData);
        const kbarBox = cardEl.querySelector('.ch-kbar-box');
        if (kbarBox) kbarBox.innerHTML = buildSharedDailyKBarSvg(cData);
    }

    function renderCards(opts) {
        const forceRebuild = (opts === true) || !!(opts && opts.forceRebuild);
        const animateTick = !!(opts && typeof opts === 'object' && opts.animateTick);

        renderCardTagFilterBar();
        const grid = document.getElementById('cards-grid');
        if (!grid) return;

        // ⚠️ 編輯模式（可拖曳排序／刪除）一律顯示完整清單、不套用標籤篩選：
        // 拖曳排序完成後是直接讀取畫面上目前所有 .draggable-card 的順序寫回 state.cardTickers（見 handleDragEnd），
        // 如果編輯時畫面因篩選而只顯示部分卡片，排序結果會把「篩選掉、沒顯示出來」的代號直接弄丟。
        const visibleTickers = (activeCardTagFilter === null || isCardEditMode) ? state.cardTickers : state.cardTickers.filter(t => (state.cardTags[t] || []).includes(activeCardTagFilter));

        // 非編輯模式下，若卡片順序與清單未變動，採原地 DOM 修補以保留價格字元變色與文字過渡動畫不閃爍
        if (!forceRebuild && !isCardEditMode && visibleTickers.length > 0 && grid.children.length === visibleTickers.length) {
            const existingCards = Array.from(grid.children);
            const sameOrder = existingCards.every((el, idx) =>
                el.classList.contains('wc-card') &&
                el.classList.contains('clickable-card') &&
                el.getAttribute('data-ticker') === visibleTickers[idx]
            );
            if (sameOrder) {
                for (let i = 0; i < visibleTickers.length; i++) {
                    const t = visibleTickers[i];
                    const cData = cardsDataCache[t] || { symbol: t, price: 0, open: 0, high: 0, low: 0, close: 0, prevClose: 0, changeDiff: 0, changePct: 0, isUp: true, isCandleUp: true, bars: [], rsi: null };
                    patchWatchlistCardDom(existingCards[i], cData, animateTick);
                }
                return;
            }
        }

        let html = '';
        visibleTickers.forEach(t => {
            const cData = cardsDataCache[t] || { symbol: t, price: 0, open: 0, high: 0, low: 0, close: 0, prevClose: 0, changeDiff: 0, changePct: 0, isUp: true, isCandleUp: true, bars: [], rsi: null };
            const hasPrice = cData.price > 0;
            const hasPrev = hasPrice && cData.prevClose > 0;
            const deleteBtn = isCardEditMode ? `<div class="delete-btn" onclick="event.stopPropagation(); removeCard('${t}')" style="position:absolute; top:-8px; right:-8px; background:var(--color-sell); color:#fff; width:26px; height:26px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:10; box-shadow:0 0 10px rgba(0,0,0,0.5);"><i class="fa-solid fa-minus"></i></div>` : '';
            // 🏷️ 編輯模式下卡片左上角顯示標籤編輯按鈕；非編輯模式下若這張卡片有掛標籤，就在代號旁顯示標籤徽章
            const tagEditBtn = isCardEditMode ? `<div class="card-tag-edit-btn" onclick="event.stopPropagation(); editCardTags('${t}')" title="編輯分類標籤"><i class="fa-solid fa-tag"></i></div>` : '';
            const cardTags = state.cardTags[t] || [];
            const tagBadges = (!isCardEditMode && cardTags.length > 0) ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:-2px;">${cardTags.map(tag => `<span class="card-tag-badge">${escapeHtml(tag)}</span>`).join('')}</div>` : '';

            const openTri = hasPrice ? buildOhlcTriHtml(cData.open, cData.prevClose) : `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
            const closeTri = hasPrice ? buildOhlcTriHtml(cData.close, cData.open) : `<span class="ohlc-tri-slot" aria-hidden="true"></span>`;
            const openDelta = buildOhlcDeltaHtml(hasPrice ? cData.open : 0, hasPrev ? cData.prevClose : 0);
            const closeDelta = buildOhlcDeltaHtml(hasPrice ? cData.close : 0, hasPrice ? cData.open : 0);
            const fmtVal = (v) => (hasPrice && typeof v === 'number' && isFinite(v) && v > 0) ? v.toFixed(2) : '--';
            const priceInnerHtml = hasPrice ? renderPriceTickHtml(cData.price.toFixed(2)) : '----';
            const priceAttr = hasPrice ? String(cData.price) : '';

            html += `
            <div class="glass-panel draggable-card wc-card ${isCardEditMode ? '' : 'clickable-card'}" data-ticker="${t}" onclick="handleCardClick(event, '${t}')" ondblclick="handleCardDblClick(event, '${t}')" title="${isCardEditMode ? '' : '點擊查看詳情；Ctrl+點擊（手機雙擊）直接前往下單'}" style="cursor:${isCardEditMode ? 'grab' : 'pointer'}; position:relative;">
                ${deleteBtn}
                ${tagEditBtn}
                <div class="wc-top-row">
                    <span class="wc-ticker">${t}</span>
                    <div class="wc-price-group">
                        <span class="wc-price-num" data-price-num="${priceAttr}">${priceInnerHtml}</span>
                        ${buildPctPillHtml(cData.changePct, cData.changeDiff, cData.isUp, hasPrev)}
                    </div>
                </div>
                ${tagBadges}
                <div class="wc-bottom-row">
                    <div class="wc-ohlc-grid">
                        <div class="wc-ohlc-item">
                            <span class="wc-ohlc-lbl">開${openTri}</span>
                            <span class="wc-ohlc-val">${fmtVal(cData.open)}</span>
                            ${openDelta}
                        </div>
                        <div class="wc-ohlc-item">
                            <span class="wc-ohlc-lbl">收${closeTri}</span>
                            <span class="wc-ohlc-val">${fmtVal(cData.close)}</span>
                            ${closeDelta}
                        </div>
                        <div class="wc-ohlc-item">
                            <span class="wc-ohlc-lbl">高</span>
                            <span class="wc-ohlc-val">${fmtVal(cData.high)}</span>
                        </div>
                        <div class="wc-ohlc-item">
                            <span class="wc-ohlc-lbl">低</span>
                            <span class="wc-ohlc-val">${fmtVal(cData.low)}</span>
                        </div>
                    </div>
                    <div class="wc-charts-right">
                        <div class="ch-mini-chart-box">${buildSharedMiniLineSvg(cData)}</div>
                        <div class="ch-kbar-box">${buildSharedDailyKBarSvg(cData)}</div>
                    </div>
                </div>
            </div>`;
        });
        if (isCardEditMode) html += `<div onclick="addCardPrompt()" style="border: 2px dashed rgba(255,255,255,0.15); border-radius: 12px; background: rgba(0,0,0,0.2); display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; min-height: 124px; color: #888; transition: all 0.2s;"><i class="fa-solid fa-plus" style="font-size:26px; margin-bottom:8px; color:var(--color-acc);"></i><span style="font-weight:bold; font-size:13px; letter-spacing:1px;">新增自選資產</span></div>`;
        grid.innerHTML = html || (!isCardEditMode ? `<div style="color:#666; font-size:14px; grid-column:1/-1; text-align:center; padding:50px;">${activeCardTagFilter !== null ? `此標籤「${activeCardTagFilter}」目前沒有卡片` : '目前無監控卡片，請點擊右上角「編輯」進行新增'}</div>` : '');
        attachCardDragEvents();
    }

    // ============================================================
    // 🔍 自選資產卡片 → 個股詳情頁
    // 單純點擊卡片：進入詳情頁（更詳細資訊／走勢圖／新聞）。
    // Ctrl+點擊（Mac 為 Cmd+點擊）或手機雙擊：略過詳情頁，直接跳去下單頁面並選定該代號。
    // 單擊動作延遲觸發，若短時間內偵測到第二次點擊（=雙擊）則取消單擊、改走跳轉下單的邏輯，
    // 避免「雙擊下單」誤觸發一次「單擊看詳情」的畫面閃爍。
    // ============================================================
    let cardClickTimer = null;
    function handleCardClick(e, ticker) {
        if (isCardEditMode) return; // 編輯模式（拖曳排序）時，點擊卡片不做導覽
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); clearTimeout(cardClickTimer); goToTradeWithTicker(ticker); return; }
        clearTimeout(cardClickTimer);
        cardClickTimer = setTimeout(() => { openTickerDetail(ticker); }, 220);
    }
    function handleCardDblClick(e, ticker) {
        if (isCardEditMode) return;
        e.preventDefault(); clearTimeout(cardClickTimer);
        goToTradeWithTicker(ticker);
    }

    // 🚀 跳轉到下單頁面並選定代號：電腦版是「指揮操盤中心」(view-dashboard)，手機版是「下單櫃檯」(view-mobile-trade)
    function goToTradeWithTicker(ticker) {
        if (!ticker) return;
        const isMobile = window.innerWidth <= 768;
        if (isMobile) {
            switchView('view-mobile-trade', document.querySelector('.menu-item[data-view="view-mobile-trade"]'));
        } else {
            switchView('view-dashboard', document.getElementById('menu-item-dashboard'));
        }
        selectTicker(ticker);
    }
    window.goToTradeWithTicker = goToTradeWithTicker;
