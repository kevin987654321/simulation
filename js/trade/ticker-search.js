// AcornTrade｜代號搜尋下拉選單（下單、時光機、定期定額、AI）
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 🩹 「最近選過」上限固定為 5 筆，最新選取的代號會排到最前面，超過上限則自動移除最舊的
    function addToRecentlySelected(t) { state.recentTickers = [t, ...state.recentTickers.filter(item => item !== t)].slice(0, 5); saveData(); renderRecentTickers(); }
    function renderRecentTickers() { document.getElementById("recent-tickers-list").innerHTML = state.recentTickers.map(t => `<div class="dropdown-item" onclick="selectTicker('${t}')"><span style="font-weight:bold; color:var(--color-buy)">${t}</span><span style="color:#888; font-size:11px;">最近選取</span></div>`).join(""); renderPinnedTickers(); }

    // 📌 「已釘選」顯示自選資產卡片（cardTickers）內釘選的股票代號，不限數量
    function renderPinnedTickers() {
        const titleEl = document.getElementById("pinned-group-title"), listEl = document.getElementById("pinned-tickers-list");
        if (!titleEl || !listEl) return;
        const pinned = state.cardTickers || [];
        if (pinned.length === 0) { titleEl.style.display = 'none'; listEl.style.display = 'none'; listEl.innerHTML = ''; return; }
        titleEl.style.display = 'block'; listEl.style.display = 'block';
        listEl.innerHTML = pinned.map(t => `<div class="dropdown-item" onclick="selectTicker('${t}')"><span style="font-weight:bold; color:var(--color-acc)">${t}</span><span style="color:#888; font-size:11px;">已釘選</span></div>`).join("");
    }

    const tickerInput = document.getElementById("trade-ticker");
    tickerInput.addEventListener("input", (e) => {
        const query = e.target.value.trim().toUpperCase(); document.getElementById("ticker-dropdown").classList.add("show");
        document.getElementById("recent-group-title").style.display = 'none'; document.getElementById("recent-tickers-list").style.display = 'none';
        document.getElementById("pinned-group-title").style.display = 'none'; document.getElementById("pinned-tickers-list").style.display = 'none';
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(async () => {
            if(!query) { document.getElementById("live-search-list").innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#666;">輸入代號以搜尋全球市場...</div>`; return; }
            document.getElementById("live-search-list").innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${query}...</div>`;
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
                if(json.quotes && json.quotes.length > 0) { document.getElementById("live-search-list").innerHTML = json.quotes.map(q => `<div class="dropdown-item" onclick="selectTicker('${q.symbol}')"><div><strong style="color:#fff">${q.symbol}</strong> <span style="color:#888; font-size:11px">${q.shortname || ''}</span></div><span style="color:var(--color-acc); font-size:11px">${q.exchDisp || ''}</span></div>`).join(""); } else document.getElementById("live-search-list").innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>`;
            } catch(err) { document.getElementById("live-search-list").innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`; }
        }, 300);
    });

    const tmTickerInput = document.getElementById("tm-ticker");
    let tmSearchDebounceTimer = null;
    tmTickerInput.addEventListener("input", (e) => {
        const query = e.target.value.trim().toUpperCase(); 
        const dropdown = document.getElementById("tm-ticker-dropdown");
        const list = document.getElementById("tm-live-search-list");
        
        if(!query) { dropdown.classList.remove("show"); return; }
        dropdown.classList.add("show");
        list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${query}...</div>`;
        
        clearTimeout(tmSearchDebounceTimer);
        tmSearchDebounceTimer = setTimeout(async () => {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
                if(json.quotes && json.quotes.length > 0) { 
                    list.innerHTML = json.quotes.map(q => `<div class="dropdown-item" onclick="selectTmTicker('${q.symbol}')"><div><strong style="color:#fff">${q.symbol}</strong> <span style="color:#888; font-size:11px">${q.shortname || ''}</span></div><span style="color:var(--color-acc); font-size:11px">${q.exchDisp || ''}</span></div>`).join(""); 
                } else list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>`;
            } catch(err) { list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`; }
        }, 300);
    });

    function selectTmTicker(t) {
        document.getElementById("tm-ticker").value = t;
        document.getElementById("tm-ticker-dropdown").classList.remove("show");
        autoFetchHistoricalPrice();
    }

    // 📅 定期定額標的搜尋（與「即時報價與下單」櫃檯的代號搜尋系統相同做法：輸入即時查詢 Yahoo Finance，點選後帶入代號即可）
    const dcaTickerInput = document.getElementById("dca-ticker-input");
    let dcaSearchDebounceTimer = null;
    dcaTickerInput.addEventListener("input", (e) => {
        const query = e.target.value.trim().toUpperCase();
        const dropdown = document.getElementById("dca-ticker-dropdown");
        const list = document.getElementById("dca-ticker-search-list");

        if (!query) { dropdown.classList.remove("show"); return; }
        dropdown.classList.add("show");
        list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${query}...</div>`;

        clearTimeout(dcaSearchDebounceTimer);
        dcaSearchDebounceTimer = setTimeout(async () => {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
                if (json.quotes && json.quotes.length > 0) {
                    list.innerHTML = json.quotes.map(q => `<div class="dropdown-item" onclick="selectDcaTicker('${q.symbol}')"><div><strong style="color:#fff">${q.symbol}</strong> <span style="color:#888; font-size:11px">${q.shortname || ''}</span></div><span style="color:var(--color-acc); font-size:11px">${q.exchDisp || ''}</span></div>`).join("");
                } else list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>`;
            } catch (err) { list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`; }
        }, 300);
    });

    function selectDcaTicker(t) {
        dcaTickerInput.value = t;
        document.getElementById("dca-ticker-dropdown").classList.remove("show");
    }
    window.selectDcaTicker = selectDcaTicker;

    // AI 迷你搜尋器的邏輯
    function positionAiTickerDropdown() {
        const dropdown = document.getElementById("ai-ticker-dropdown");
        const wrapper = document.getElementById("ai-ticker-wrapper");
        if (!dropdown || !wrapper) return;
        // 🩹 修復：避免下拉選單受父容器裁切，開啟時搬到 <body> 下並以 fixed 定位，依左側代號膠囊靠左對齊。
        if (dropdown.parentElement !== document.body) document.body.appendChild(dropdown);
        const rect = wrapper.getBoundingClientRect();
        const ddWidth = Math.max(152, Math.round(rect.width));
        const gap = 6;
        const vv = window.visualViewport;
        const layoutH = document.documentElement.clientHeight || window.innerHeight;
        const visibleTop = vv ? vv.offsetTop : 0;
        const visibleHeight = vv ? vv.height : layoutH;
        const visibleBottom = visibleTop + visibleHeight;
        const spaceBelow = visibleBottom - rect.bottom - gap;
        const spaceAbove = rect.top - visibleTop - gap;
        const openUpward = spaceBelow < 110 && spaceAbove > spaceBelow;
        const leftPx = Math.max(8, Math.min(rect.left, window.innerWidth - ddWidth - 8));
        dropdown.style.position = 'fixed';
        dropdown.style.width = ddWidth + 'px';
        dropdown.style.left = leftPx + 'px';
        dropdown.style.right = 'auto';
        if (openUpward) {
            dropdown.style.top = 'auto';
            dropdown.style.bottom = (layoutH - rect.top + gap) + 'px';
            dropdown.style.maxHeight = Math.max(80, Math.min(240, spaceAbove - 6)) + 'px';
        } else {
            dropdown.style.bottom = 'auto';
            dropdown.style.top = (rect.bottom + gap) + 'px';
            dropdown.style.maxHeight = Math.max(80, Math.min(240, spaceBelow - 6)) + 'px';
        }
    }
    window.repositionAiTickerDropdown = positionAiTickerDropdown;

    function renderAiTickerDefaultList() {
        const pinned = state.cardTickers || [];
        document.getElementById("ai-live-search-list").innerHTML =
            `<div class="dropdown-group-title" style="color:var(--color-buy)">★ 最近選取</div>` +
            state.recentTickers.map(t => `<div class="dropdown-item" onclick="selectTicker('${t}')"><span style="font-weight:bold; color:var(--color-buy)">${t}</span><span style="color:#888; font-size:11px;">最近</span></div>`).join("") +
            (pinned.length ? `<div class="dropdown-group-title" style="color:var(--color-acc); border-top:1px solid rgba(255,255,255,0.05);">📌 已釘選</div>` +
                pinned.map(t => `<div class="dropdown-item" onclick="selectTicker('${t}')"><span style="font-weight:bold; color:var(--color-acc)">${t}</span><span style="color:#888; font-size:11px;">已釘選</span></div>`).join("") : "");
    }
    function toggleAiTickerDropdown() { 
        const dropdown = document.getElementById("ai-ticker-dropdown");
        if (!dropdown.classList.contains("show")) {
            positionAiTickerDropdown();
            dropdown.classList.add("show");
            renderAiTickerDefaultList();
        } else {
            dropdown.classList.remove("show");
        }
    }
    
    const aiTickerInput = document.getElementById("ai-mini-ticker-input");
    const aiTickerBox = document.querySelector("#ai-ticker-wrapper .select-input-box");
    let aiSearchDebounceTimer = null;

    // 🎯 精準量測點擊座標是否「直接落在迷你代號選擇器的文字本體上」：
    //    只要沒有直接點到文字（包含文字右側留白、上下邊緣、箭頭與緩衝區），一律判定為展開／收合清單而非叫出鍵盤。
    let miniTickerMeasureCtx = null;
    function isPointDirectlyOnMiniTickerText(clientX, clientY) {
        if (!aiTickerInput) return false;
        const rect = aiTickerInput.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const rawText = (aiTickerInput.value || '').trim();
        const text = (rawText || aiTickerInput.placeholder || '').toUpperCase();
        if (!text) return false;

        const cs = window.getComputedStyle(aiTickerInput);
        const fontSize = parseFloat(cs.fontSize) || 12;
        const letterSpacing = parseFloat(cs.letterSpacing) || 0;
        let textW = 0;
        try {
            if (!miniTickerMeasureCtx) {
                const c = document.createElement('canvas');
                miniTickerMeasureCtx = c.getContext('2d');
            }
            if (miniTickerMeasureCtx) {
                miniTickerMeasureCtx.font = `${cs.fontWeight || '600'} ${fontSize}px ${cs.fontFamily || 'monospace'}`;
                textW = miniTickerMeasureCtx.measureText(text).width + Math.max(0, text.length - 1) * letterSpacing;
            }
        } catch (err) {}
        if (!textW) textW = text.length * (fontSize * 0.62 + letterSpacing);

        const padLeft = parseFloat(cs.paddingLeft) || 0;
        const textLeft = rect.left + padLeft - (aiTickerInput.scrollLeft || 0);
        const textRight = Math.min(rect.right, textLeft + textW);
        const centerY = rect.top + rect.height * 0.5;
        const halfTextH = fontSize * 0.65;
        return clientX >= textLeft && clientX <= textRight &&
            clientY >= (centerY - halfTextH) && clientY <= (centerY + halfTextH);
    }
    window.isPointDirectlyOnMiniTickerText = isPointDirectlyOnMiniTickerText;

    if (aiTickerBox && aiTickerInput) {
        let lastMiniTouchTs = 0;
        let miniTouchState = null;

        function shouldTreatAsTextEdit(e, clientX, clientY) {
            if (e.target && typeof e.target.closest === 'function' && e.target.closest('.select-dropdown-btn')) {
                return false;
            }
            // 若使用者已經聚焦在輸入框內打字，點輸入框內部維持正常的文字編輯／游標定位
            if (document.activeElement === aiTickerInput && e.target === aiTickerInput) {
                return true;
            }
            return isPointDirectlyOnMiniTickerText(clientX, clientY);
        }

        aiTickerBox.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) { miniTouchState = null; return; }
            lastMiniTouchTs = Date.now();
            const t = e.touches[0];
            miniTouchState = {
                startX: t.clientX,
                startY: t.clientY,
                isTextEdit: shouldTreatAsTextEdit(e, t.clientX, t.clientY),
                moved: false
            };
        }, { passive: true });

        aiTickerBox.addEventListener('touchmove', (e) => {
            if (!miniTouchState || !e.touches.length) return;
            const t = e.touches[0];
            if (Math.hypot(t.clientX - miniTouchState.startX, t.clientY - miniTouchState.startY) > 8) {
                miniTouchState.moved = true;
            }
        }, { passive: true });

        aiTickerBox.addEventListener('touchend', (e) => {
            lastMiniTouchTs = Date.now();
            const st = miniTouchState;
            miniTouchState = null;
            if (!st || st.moved || st.isTextEdit) return;
            const sb = document.getElementById('sidebar');
            if (sb && sb.classList.contains('dragging')) return;
            // 非直接點擊文字：攔截預設聚焦（不彈出手機鍵盤），直接展開／收合代號選單
            if (e.cancelable) e.preventDefault();
            if (document.activeElement === aiTickerInput) {
                try { aiTickerInput.blur(); } catch (err) {}
            }
            toggleAiTickerDropdown();
        }, { passive: false });

        aiTickerBox.addEventListener('touchcancel', () => {
            miniTouchState = null;
        }, { passive: true });

        aiTickerBox.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || Date.now() - lastMiniTouchTs < 650) return;
            if (!shouldTreatAsTextEdit(e, e.clientX, e.clientY)) {
                e.preventDefault();
            }
        });

        aiTickerBox.addEventListener('click', (e) => {
            if (Date.now() - lastMiniTouchTs < 650) return;
            const isBtnKeyboardClick = e.detail === 0 && e.target && typeof e.target.closest === 'function' && !!e.target.closest('.select-dropdown-btn');
            if (isBtnKeyboardClick || !shouldTreatAsTextEdit(e, e.clientX, e.clientY)) {
                if (document.activeElement === aiTickerInput) {
                    try { aiTickerInput.blur(); } catch (err) {}
                }
                toggleAiTickerDropdown();
            }
        });

        aiTickerBox.addEventListener('mousemove', (e) => {
            aiTickerInput.style.cursor = isPointDirectlyOnMiniTickerText(e.clientX, e.clientY) ? 'text' : 'pointer';
        });
    }

    aiTickerInput.addEventListener("focus", () => { try { aiTickerInput.select(); } catch (e) {} });
    aiTickerInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            const val = aiTickerInput.value.trim().toUpperCase();
            if (val) {
                aiTickerInput.blur();
                selectTicker(val);
            }
        }
    });
    aiTickerInput.addEventListener("input", (e) => {
        const query = e.target.value.trim().toUpperCase(); 
        const dropdown = document.getElementById("ai-ticker-dropdown");
        const list = document.getElementById("ai-live-search-list");
        
        if(!query) { dropdown.classList.remove("show"); return; }
        positionAiTickerDropdown();
        dropdown.classList.add("show");
        list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${query}...</div>`;
        
        clearTimeout(aiSearchDebounceTimer);
        aiSearchDebounceTimer = setTimeout(async () => {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
                if(json.quotes && json.quotes.length > 0) { 
                    list.innerHTML = json.quotes.map(q => `<div class="dropdown-item" onclick="selectTicker('${q.symbol}')"><div><strong style="color:#fff">${q.symbol}</strong></div><span style="color:var(--color-acc); font-size:11px">${q.exchDisp || ''}</span></div>`).join(""); 
                } else list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無結果</div>`;
            } catch(err) { list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`; }
        }, 300);
    });

    function toggleTickerDropdown() { document.getElementById("ticker-dropdown").classList.toggle("show"); }
    document.addEventListener("click", (e) => { 
        if(!document.getElementById("ticker-select-wrapper").contains(e.target)) document.getElementById("ticker-dropdown").classList.remove("show"); 
        if(!document.getElementById("tm-ticker-wrapper").contains(e.target)) document.getElementById("tm-ticker-dropdown").classList.remove("show"); 
        if(!document.getElementById("ai-ticker-wrapper").contains(e.target) && !document.getElementById("ai-ticker-dropdown").contains(e.target)) document.getElementById("ai-ticker-dropdown").classList.remove("show"); 
        if(!document.getElementById("dca-ticker-wrapper").contains(e.target)) document.getElementById("dca-ticker-dropdown").classList.remove("show"); 
        // 📊 基準指數對標下拉選單：點擊按鈕與選單以外的地方時自動收合（主頁圖表 / 手機下單櫃檯圖表分開判斷）
        if(!document.getElementById("benchmark-toggle-btn").contains(e.target) && !document.getElementById("benchmark-dropdown").contains(e.target)) document.getElementById("benchmark-dropdown").classList.remove("show"); 
        if(!document.getElementById("benchmark-mobile-wrapper").contains(e.target)) document.getElementById("benchmark-dropdown-mobile").classList.remove("show"); 
    });

    function selectTicker(t) {
        currentTicker = t; localStorage.setItem('LAST_SELECTED_TICKER', t);
        document.getElementById("trade-ticker").value = t; 
        document.getElementById("ai-mini-ticker-input").value = t; 
        document.getElementById("ticker-dropdown").classList.remove("show");
        document.getElementById("ai-ticker-dropdown").classList.remove("show");
        document.getElementById("recent-group-title").style.display = 'block'; document.getElementById("recent-tickers-list").style.display = 'block';
        addToRecentlySelected(t); 
        
        isPriceLoading = true; currentRealPrice = null; priceFetchFailCount = 0; currentMarketState = null;
        lastFlashedPrice = null; // 💹 切換代號視為全新報價序列的開端，不應與上一檔標的的價格比較後觸發閃爍
        document.getElementById("trade-price-display").innerHTML = `<span style="font-size:14px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 報價連線中...</span>`;
        document.getElementById("exec-trade-btn").disabled = true;
        // ⏰ 切換代號時保留使用者選擇的委託類型（限價／觸價／市價），清除前一代號手動填入的限價與觸發價
        const stopInp = document.getElementById("stop-trigger-price-input");
        if (stopInp) stopInp.value = '';
        const limitInp = document.getElementById("limit-price-input");
        if (limitInp) limitInp.value = '';
        if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
        
        const pPrice = fetchRealPrice(t); 
        const pHist = fetchStockHistoryData(t, true); 
        return Promise.allSettled([pPrice, pHist]);
    }
