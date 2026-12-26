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
        const gap = 6, spaceBelow = window.innerHeight - rect.bottom - gap, spaceAbove = rect.top - gap;
        const openUpward = spaceBelow < 150 && spaceAbove > spaceBelow;
        const leftPx = Math.max(8, Math.min(rect.left, window.innerWidth - ddWidth - 8));
        dropdown.style.position = 'fixed';
        dropdown.style.width = ddWidth + 'px';
        dropdown.style.left = leftPx + 'px';
        dropdown.style.right = 'auto';
        if (openUpward) {
            dropdown.style.top = 'auto';
            dropdown.style.bottom = (window.innerHeight - rect.top + gap) + 'px';
            dropdown.style.maxHeight = Math.min(240, spaceAbove) + 'px';
        } else {
            dropdown.style.bottom = 'auto';
            dropdown.style.top = (rect.bottom + gap) + 'px';
            dropdown.style.maxHeight = Math.min(240, spaceBelow) + 'px';
        }
    }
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
    let aiSearchDebounceTimer = null;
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
