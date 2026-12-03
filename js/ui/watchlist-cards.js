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

    function toggleCardEditMode() { isCardEditMode = !isCardEditMode; const btn = document.getElementById('edit-cards-btn'); btn.innerText = isCardEditMode ? '完成' : '編輯'; btn.style.background = isCardEditMode ? 'var(--color-sell)' : 'transparent'; btn.style.borderColor = isCardEditMode ? 'var(--color-sell)' : 'rgba(255,255,255,0.2)'; renderCards(); }
    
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
        renderCards();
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
        renderCards();
    }
    window.editCardTags = editCardTags;
    
    function addCardPrompt() {
        const grid = document.getElementById('cards-grid'), box = document.createElement('div');
        box.style = "border: 2px dashed var(--color-acc); border-radius: 12px; background: rgba(0,212,255,0.05); display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 220px; padding: 20px;";
        box.innerHTML = `<input type="text" id="new-card-input" placeholder="代號 (如 AAPL)" autocomplete="off" style="width:80%; padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.2); background:rgba(0,0,0,0.6); color:#fff; text-align:center; font-weight:bold; font-size:14px; outline:none; text-transform:uppercase; margin-bottom:12px;"> <div style="display:flex; gap:10px;"><button onclick="confirmAddCard()" style="background:var(--color-acc); color:#000; border:none; padding:6px 16px; border-radius:6px; font-weight:bold; cursor:pointer;">新增</button><button onclick="renderCards()" style="background:rgba(255,255,255,0.1); color:#fff; border:none; padding:6px 16px; border-radius:6px; cursor:pointer;">取消</button></div>`;
        grid.replaceChild(box, grid.lastElementChild); document.getElementById('new-card-input').focus();
    }
    function confirmAddCard() { const val = document.getElementById('new-card-input').value.trim().toUpperCase(); if(val && !state.cardTickers.includes(val)) { state.cardTickers.push(val); saveData(); renderPinnedTickers(); fetchAllCardsData(); } else { renderCards(); } }

    async function fetchAllCardsData() {
        if (state.cardTickers.length === 0) return;
        
        const promises = state.cardTickers.map(async (t) => {
            try {
                const res = await fetch(`${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=1mo&interval=1d`)}`, { cache: "no-store" });
                if(res.ok) { 
                    const json = await res.json(), result = json.chart.result[0], price = result.meta.regularMarketPrice, prices = result.indicators.quote[0].close || [], rsi = calculateRSI(prices.filter(p => p !== null), 14);
                    if (price) globalPriceCache[t] = price;
                    cardsDataCache[t] = { price, rsi };
                }
            } catch(e) {}
        });
        
        await Promise.all(promises);
        
        if (document.getElementById('view-cards').classList.contains('active') && !isCardEditMode) {
            renderCards();
        }
    }

    function renderCards() {
        renderCardTagFilterBar();
        const grid = document.getElementById('cards-grid'); let html = '';
        // ⚠️ 編輯模式（可拖曳排序／刪除）一律顯示完整清單、不套用標籤篩選：
        // 拖曳排序完成後是直接讀取畫面上目前所有 .draggable-card 的順序寫回 state.cardTickers（見 handleDragEnd），
        // 如果編輯時畫面因篩選而只顯示部分卡片，排序結果會把「篩選掉、沒顯示出來」的代號直接弄丟。
        const visibleTickers = (activeCardTagFilter === null || isCardEditMode) ? state.cardTickers : state.cardTickers.filter(t => (state.cardTags[t] || []).includes(activeCardTagFilter));
        visibleTickers.forEach(t => {
            const rate = getCurrencyMultiplier(t);
            const cData = cardsDataCache[t] || { price: 0, rsi: null }, h = state.holdings[t] || { shares: 0, avgPrice: 0 };
            const gross = h.shares * cData.price * rate, { feeRate, taxRate } = getMarketFeeConfig(t, h.shares, cData.price);
            const netValue = gross > 0 ? (gross - (gross * feeRate) - (gross * taxRate)) : 0, totalCost = h.shares * h.avgPrice * rate, pnl = netValue - totalCost;
            const pnlColor = pnl >= 0 ? 'var(--color-up)' : 'var(--color-down)';
            const deleteBtn = isCardEditMode ? `<div class="delete-btn" onclick="event.stopPropagation(); removeCard('${t}')" style="position:absolute; top:-8px; right:-8px; background:var(--color-sell); color:#fff; width:26px; height:26px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:10; box-shadow:0 0 10px rgba(0,0,0,0.5);"><i class="fa-solid fa-minus"></i></div>` : '';
            // 🏷️ 編輯模式下卡片左上角顯示標籤編輯按鈕；非編輯模式下若這張卡片有掛標籤，就在代號旁顯示標籤徽章
            const tagEditBtn = isCardEditMode ? `<div class="card-tag-edit-btn" onclick="event.stopPropagation(); editCardTags('${t}')" title="編輯分類標籤"><i class="fa-solid fa-tag"></i></div>` : '';
            const cardTags = state.cardTags[t] || [];
            const tagBadges = (!isCardEditMode && cardTags.length > 0) ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:-4px;">${cardTags.map(tag => `<span class="card-tag-badge">${escapeHtml(tag)}</span>`).join('')}</div>` : '';

            html += `
            <div class="glass-panel draggable-card ${isCardEditMode ? '' : 'clickable-card'}" data-ticker="${t}" onclick="handleCardClick(event, '${t}')" ondblclick="handleCardDblClick(event, '${t}')" title="${isCardEditMode ? '' : '點擊查看詳情；Ctrl+點擊（手機雙擊）直接前往下單'}" style="padding: 18px; display:flex; flex-direction:column; gap:12px; cursor:${isCardEditMode ? 'grab' : 'pointer'}; position:relative;">
                ${deleteBtn}
                ${tagEditBtn}
                <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:10px;">
                    <span style="font-size:18px; font-weight:900; color:var(--color-acc); letter-spacing:0.5px;">${t}</span>
                    <span style="font-size:22px; font-weight:bold; font-family:monospace;">$${cData.price > 0 ? cData.price.toFixed(2) : '----'}</span>
                </div>
                ${tagBadges}
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; font-size:12px;">
                    <div style="display:flex; flex-direction:column; gap:4px;"><span style="color:#777;">14日 RSI</span><span style="font-family:monospace; font-weight:bold; font-size:13px; color:${cData.rsi >= 70 ? 'var(--color-sell)' : cData.rsi <= 30 ? 'var(--color-buy)' : 'var(--color-acc)'}">${cData.rsi !== null ? cData.rsi.toFixed(1) : '--'}</span></div>
                    <div style="display:flex; flex-direction:column; gap:4px; text-align:right;"><span style="color:#777;">持有數量</span><span style="font-family:monospace; font-weight:bold; font-size:13px;">${h.shares} 股</span></div>
                    <div style="display:flex; flex-direction:column; gap:4px;"><span style="color:#777;">買入均價</span><span style="font-family:monospace; font-weight:bold; font-size:13px;">$${h.avgPrice.toFixed(2)}</span></div>
                    <div style="display:flex; flex-direction:column; gap:4px; text-align:right;"><span style="color:#777;">買入總成本(TWD)</span><span style="font-family:monospace; font-weight:bold; font-size:13px;">$${totalCost.toLocaleString(undefined, {minimumFractionDigits:2})}</span></div>
                    <div style="display:flex; flex-direction:column; gap:6px; grid-column: span 2; background:rgba(0,0,0,0.4); padding:10px 12px; border-radius:8px; margin-top:4px;">
                        <div style="display:flex; justify-content:space-between; align-items:center;"><span style="color:#888;">實收總價值 <span style="font-size:10px">(扣稅費)</span></span><span style="font-family:monospace; font-weight:bold; font-size:14px; color:${netValue > 0 ? '#fff' : '#888'};">$${netValue.toLocaleString(undefined, {minimumFractionDigits:2})}</span></div>
                        <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid rgba(255,255,255,0.05); padding-top:6px;"><span style="color:#888;">預估淨損益</span><span style="font-family:monospace; font-weight:bold; font-size:14px; color:${pnlColor};">${pnl >= 0 ? '+' : ''}$${pnl.toLocaleString(undefined, {minimumFractionDigits:2})}</span></div>
                    </div>
                </div>
            </div>`;
        });
        if (isCardEditMode) html += `<div onclick="addCardPrompt()" style="border: 2px dashed rgba(255,255,255,0.15); border-radius: 12px; background: rgba(0,0,0,0.2); display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; min-height: 220px; color: #888; transition: all 0.2s;"><i class="fa-solid fa-plus" style="font-size:35px; margin-bottom:12px; color:var(--color-acc);"></i><span style="font-weight:bold; font-size:14px; letter-spacing:1px;">新增自選資產</span></div>`;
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
