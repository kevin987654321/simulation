// AcornTrade｜圖表設定狀態、帳號資料載入／初始化、匯入匯出
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。
    
    // 獨立管理主儀表板與下單櫃檯的範圍狀態，解決互相干擾問題
    let currentRange = '1M', mCurrentRange = '1M';
    let currentRealPrice = null, isPriceLoading = true, searchDebounceTimer = null, desktopChartMode = 'NAV', tradeMode = 'BUY';

    // 🟢🟡⚪ 目前選定代號的市場交易狀態（來自 Yahoo Finance meta.marketState）：
    // REGULAR = 盤中交易、PRE/PREPRE = 盤前、POST/POSTPOST = 盤後、CLOSED = 已收盤休市。
    // 用於下單櫃檯圖表／個股走勢圖表左上角小圖示的顏色顯示，讓使用者一眼判斷現在能否即時交易。
    let currentMarketState = null;
    function getMarketStateColor() {
        if (currentMarketState === 'REGULAR') return 'var(--color-up)'; // 🟢 盤中交易
        if (currentMarketState === 'PRE' || currentMarketState === 'PREPRE' || currentMarketState === 'POST' || currentMarketState === 'POSTPOST') return 'var(--color-warn)'; // 🟡 盤前／盤後
        if (currentMarketState) return '#888'; // ⚪ 已收盤休市（CLOSED 等其他狀態）
        return 'var(--color-buy)'; // 尚未取得市場狀態時，維持原本預設色，避免畫面閃爍
    }
    function getMarketStateLabel() {
        if (currentMarketState === 'REGULAR') return '盤中交易';
        if (currentMarketState === 'PRE' || currentMarketState === 'PREPRE') return '盤前交易';
        if (currentMarketState === 'POST' || currentMarketState === 'POSTPOST') return '盤後交易';
        if (currentMarketState) return '已收盤休市';
        return '狀態未知';
    }
    let stockHistData = { labels: [], prices: [], ohlc: [], timestamps: [] }, cardsDataCache = {}, isCardEditMode = false;
    // 👁️ 個股走勢圖：是否在圖表上標記歷史買入/賣出時間點（記住使用者選擇，重新整理後維持）
    const TRADE_MARKERS_KEY = 'SETTING_CHART_TRADE_MARKERS';
    let showTradeMarkersOnChart = localStorage.getItem(TRADE_MARKERS_KEY) === 'true';

    // 📊 基準指數對標功能：讓使用者可選擇一個大盤指數疊圖比較，一眼看出投資組合（或個股走勢）是否擊敗大盤
    // （組合總淨值、個股走勢兩種模式皆可使用；按鈕固定在小眼睛買賣點標記開關的上方）
    const BENCHMARK_LIST = [
        { symbol: '',      name: '不比較' },
        { symbol: '^TWII', name: '台灣加權指數' },
        { symbol: '^GSPC', name: 'S&P 500' },
        { symbol: '^IXIC', name: '那斯達克指數' },
        { symbol: '^DJI',  name: '道瓊工業指數' },
        { symbol: '^SOX',  name: '費城半導體指數' },
    ];
    const BENCHMARK_KEY = 'SETTING_BENCHMARK_SYMBOL';
    let selectedBenchmark = localStorage.getItem(BENCHMARK_KEY) || '';
    let benchmarkHistData = { timestamps: [], prices: [] };
    let benchmarkFetchToken = 0;

    const RANGE_MAP = {
        'LINE': [
            { label: '1D', range: '1d', interval: '5m' }, { label: '1W', range: '5d', interval: '15m' }, { label: '1M', range: '1mo', interval: '1d' },
            { label: '3M', range: '3mo', interval: '1d' }, { label: '1Y', range: '1y', interval: '1d' }, { label: 'All', range: '5y', interval: '1wk' }
        ],
        'KLINE': {
            '5m': [ {label:'1D', range:'1d'}, {label:'5D', range:'5d'}, {label:'1M', range:'1mo'} ],
            '15m': [ {label:'1D', range:'1d'}, {label:'5D', range:'5d'}, {label:'1M', range:'1mo'} ],
            '1d': [ {label:'1M', range:'1mo'}, {label:'3M', range:'3mo'}, {label:'6M', range:'6mo'}, {label:'1Y', range:'1y'}, {label:'All', range:'5y'} ],
            '1wk': [ {label:'1Y', range:'1y'}, {label:'2Y', range:'2y'}, {label:'All', range:'max'} ],
            '1mo': [ {label:'1Y', range:'1y'}, {label:'5Y', range:'5y'}, {label:'All', range:'max'} ]
        }
    };

    function updateChartSettingsUI() {
        const type = document.getElementById("cfg-chart-type").value;
        const display = type === 'KLINE' ? 'flex' : 'none';
        document.querySelectorAll('.kline-branch-setting').forEach(el => { el.style.display = display; });
    }

    // 🔴🟢 紅綠反轉：預設漲=綠、跌=紅（國際慣例），開啟後改為漲=紅、跌=綠（台股慣例）
    // 僅改寫 --color-up / --color-down 這兩個「專用於漲跌顯示」的變數，
    // 不動 --color-buy / --color-sell（開關、危險操作、警示訊息等通用色維持不變）；
    // 下單區買賣按鈕則由獨立設定「買賣按鈕適配紅綠反轉」決定是否跟著切換 --trade-buy-* / --trade-sell-*。
    function applyTradeBtnColorInvert(colorInvertedOverride, btnAdaptOverride) {
        const colorInverted = (typeof colorInvertedOverride === 'boolean')
            ? colorInvertedOverride
            : (localStorage.getItem('SETTING_COLOR_INVERT') === 'true');
        const btnAdapt = (typeof btnAdaptOverride === 'boolean')
            ? btnAdaptOverride
            : (localStorage.getItem('SETTING_TRADE_BTN_COLOR_INVERT') === 'true');
        const invertBtns = colorInverted && btnAdapt;
        const root = document.documentElement.style;
        root.setProperty('--trade-buy-color', invertBtns ? '#ff4560' : '#00ffaa');
        root.setProperty('--trade-buy-rgb', invertBtns ? '255, 69, 96' : '0, 255, 170');
        root.setProperty('--trade-buy-text', invertBtns ? '#ffffff' : '#000000');
        root.setProperty('--trade-sell-color', invertBtns ? '#00ffaa' : '#ff4560');
        root.setProperty('--trade-sell-rgb', invertBtns ? '0, 255, 170' : '255, 69, 96');
        root.setProperty('--trade-sell-text', invertBtns ? '#000000' : '#ffffff');
    }
    window.applyTradeBtnColorInvert = applyTradeBtnColorInvert;

    function applyColorInvert(inverted) {
        document.documentElement.style.setProperty('--color-up', inverted ? '#F87171' : '#34D399');
        document.documentElement.style.setProperty('--color-down', inverted ? '#34D399' : '#F87171');
        applyTradeBtnColorInvert(!!inverted);
    }

    // 🐗 主頁小山豬互動場景開關（預設開啟；關閉時隱藏容器並暫停動畫迴圈，同步重算圖表高度）
    function applyBoarSceneShow(show) {
        const enabled = !!show;
        document.body.classList.toggle('hide-boar-scene', !enabled);
        if (window.BoarScene && typeof window.BoarScene.setRunning === 'function') {
            window.BoarScene.setRunning(enabled);
        }
        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.syncWithDashboardState === 'function') {
            window.MobileHeaderBoar.syncWithDashboardState();
        }
        if (typeof relockChartHeight === 'function') {
            relockChartHeight();
        }
    }

    let tfGroupResizeObserver = null;
    function repositionTfActiveBg(animate = false) {
        const tfGroup = document.getElementById('tf-group');
        const tfBg = document.getElementById('tf-active-bg');
        if (!tfGroup || !tfBg) return;
        const activeBtn = tfGroup.querySelector('.tf-btn.active');
        if (!activeBtn || activeBtn.offsetWidth <= 0) return;
        tfBg.style.transition = animate
            ? 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), width 0.3s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none';
        tfBg.style.width = `${activeBtn.offsetWidth}px`;
        tfBg.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    }
    window.repositionTfActiveBg = repositionTfActiveBg;

    let navCurrentRange = '1M', stockCurrentRange = '1M';
    let navCurrentSlotIdx = -1, stockCurrentSlotIdx = -1, mCurrentSlotIdx = -1;

    function resolveActiveSlotForMode(slots, preferredLabel, preferredIdx) {
        if (!Array.isArray(slots) || slots.length === 0) return { idx: 0, label: '1M' };
        if (preferredIdx >= 0 && preferredIdx < slots.length && slots[preferredIdx].label === preferredLabel) {
            return { idx: preferredIdx, label: slots[preferredIdx].label };
        }
        const byLabel = slots.findIndex((b) => b.label === preferredLabel);
        if (byLabel >= 0) return { idx: byLabel, label: slots[byLabel].label };
        if (preferredIdx >= 0 && preferredIdx < slots.length) {
            return { idx: preferredIdx, label: slots[preferredIdx].label };
        }
        const fallbackIdx = Math.max(0, Math.min(slots.length - 1, slots.findIndex((b) => b.label === '1M')));
        return { idx: fallbackIdx >= 0 ? fallbackIdx : 0, label: slots[fallbackIdx >= 0 ? fallbackIdx : 0].label };
    }

    function updateTimeframeButtons() {
        const isNav = desktopChartMode === 'NAV';
        const hasCfg = !!(window.ChartRangeConfig && typeof window.ChartRangeConfig.getActiveSlots === 'function');

        // 1. 主頁圖表時間區間（個人圖表 NAV 與個股圖表 STOCK 各自獨立 5 或 6 格自訂區間）
        const deskBtns = hasCfg
            ? window.ChartRangeConfig.getActiveSlots(isNav ? 'NAV' : 'STOCK')
            : RANGE_MAP['LINE'].slice(0, 5);
        const curSavedLabel = isNav ? navCurrentRange : stockCurrentRange;
        const curSavedIdx = isNav ? navCurrentSlotIdx : stockCurrentSlotIdx;
        const resolvedDesk = resolveActiveSlotForMode(deskBtns, curSavedLabel, curSavedIdx);
        currentRange = resolvedDesk.label;
        if (isNav) {
            navCurrentRange = resolvedDesk.label;
            navCurrentSlotIdx = resolvedDesk.idx;
        } else {
            stockCurrentRange = resolvedDesk.label;
            stockCurrentSlotIdx = resolvedDesk.idx;
        }

        const tfGroupEl = document.getElementById('tf-group');
        if (tfGroupEl) {
            tfGroupEl.innerHTML = `<div class="tf-active-bg" id="tf-active-bg"></div>` +
                deskBtns.map((b, idx) => `<button type="button" class="tf-btn ${idx === resolvedDesk.idx ? 'active' : ''}" data-label="${b.label}" data-slot-idx="${idx}">${b.label}</button>`).join('');
        }

        // 2. 手機下單櫃檯走勢圖（個股）：同步套用「個股圖表」自訂區間
        const mobBtns = hasCfg
            ? window.ChartRangeConfig.getActiveSlots('STOCK')
            : RANGE_MAP['LINE'].slice(0, 5);
        const resolvedMob = resolveActiveSlotForMode(mobBtns, mCurrentRange, mCurrentSlotIdx);
        mCurrentRange = resolvedMob.label;
        mCurrentSlotIdx = resolvedMob.idx;

        const mTfGroupEl = document.getElementById('m-tf-group');
        if (mTfGroupEl) {
            mTfGroupEl.innerHTML = mobBtns.map((b, idx) => `<button type="button" class="tf-btn ${idx === resolvedMob.idx ? 'active' : ''}" data-label="${b.label}" data-slot-idx="${idx}" style="padding:3px 6px;">${b.label}</button>`).join('');
        }

        attachTfListeners();
    }

    function attachTfListeners() {
        const tfGroup = document.getElementById('tf-group');
        const tfBtns = Array.from(document.querySelectorAll('#tf-group .tf-btn'));
        
        tfBtns.forEach((btn, index) => {
            btn.addEventListener('click', () => {
                const prevRange = currentRange;
                const nextRange = btn.dataset.label;
                tfBtns.forEach((b, i) => b.classList.toggle('active', i === index));
                repositionTfActiveBg(true);
                if (prevRange !== nextRange && window.BoarChartFX && typeof window.BoarChartFX.startTimeframeTransition === 'function') {
                    window.BoarChartFX.startTimeframeTransition(prevRange, nextRange);
                }
                currentRange = nextRange;
                if (desktopChartMode === 'NAV') {
                    navCurrentRange = nextRange;
                    navCurrentSlotIdx = index;
                    renderAllCharts(false);
                } else {
                    stockCurrentRange = nextRange;
                    stockCurrentSlotIdx = index;
                    fetchStockHistoryData(currentTicker, false);
                }
                // 📊 時間區段變動時，若已選擇對標基準，同步重新抓取對應區間的指數資料（NAV／個股走勢模式皆適用）
                if (selectedBenchmark) fetchBenchmarkHistoryData();
            });
        });
        
        requestAnimationFrame(() => repositionTfActiveBg(false));
        setTimeout(() => repositionTfActiveBg(false), 60);

        if (tfGroup && typeof ResizeObserver !== 'undefined' && !tfGroupResizeObserver) {
            tfGroupResizeObserver = new ResizeObserver(() => repositionTfActiveBg(false));
            tfGroupResizeObserver.observe(tfGroup);
        }

        const mTfBtns = Array.from(document.querySelectorAll('#m-tf-group .tf-btn'));
        mTfBtns.forEach((btn, index) => {
            btn.addEventListener('click', () => {
                mTfBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                mCurrentRange = btn.dataset.label;
                mCurrentSlotIdx = index;
                
                fetchStockHistoryData(currentTicker, true);
            });
        });
    }

    function updateLiveNavNode() {
        if (!state.navHistory || !state.navHistory.timestamps || state.navHistory.timestamps.length === 0) return;
        let holdingsVal = 0;
        for(let t in state.holdings) {
            const rate = getCurrencyMultiplier(t);
            let price = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : state.holdings[t].avgPrice);
            holdingsVal += state.holdings[t].shares * price * rate;
        }
        const now = Date.now();
        const lastIdx = state.navHistory.timestamps.length - 1;
        state.navHistory.timestamps[lastIdx] = now;
        state.navHistory.labels[lastIdx] = getShortFormattedTimeFromDate(now);
        state.navHistory.data[lastIdx] = state.cash + getWalletValueBase() + holdingsVal;
    }

    function rebuildNavHistoryFromLedger() {
        const curBase = getBaseCurrency(state);
        const initCapBase = getInitialCapitalInBase(state);
        let tempCashBase = initCapBase, tempHoldings = {}, newTimestamps = [], newLabels = [], newData = [];
        let reversedLedger = [...(state.ledger || [])].sort((a,b) => a.timestamp - b.timestamp);

        if (reversedLedger.length > 0) {
            let t0 = reversedLedger[0].timestamp - 60000;
            newTimestamps.push(t0); newLabels.push(getShortFormattedTimeFromDate(t0)); newData.push(initCapBase);
        }

        reversedLedger.forEach(r => {
            const rBase = r.baseCurrency || 'TWD';
            const totalInCurBase = convertAmount(r.total || 0, rBase, curBase);
            let rateInRBase = r.rate || getFxRate(getCurrencyForTicker(r.ticker), rBase);

            if (r.action === 'BUY') {
                tempCashBase -= totalInCurBase;
                if (!tempHoldings[r.ticker]) tempHoldings[r.ticker] = { shares: 0, avgPrice: 0 };
                let h = tempHoldings[r.ticker], origTotalSpend = r.origTotalSpend || (rateInRBase > 0 ? ((r.total || 0) / rateInRBase) : (r.shares * r.price));
                h.avgPrice = ((h.shares * h.avgPrice) + origTotalSpend) / (h.shares + r.shares); h.shares += r.shares;
            } else if (r.action === 'SELL') {
                if(tempHoldings[r.ticker]) {
                    tempCashBase += totalInCurBase; tempHoldings[r.ticker].shares -= r.shares;
                    if (tempHoldings[r.ticker].shares <= 0) delete tempHoldings[r.ticker];
                }
            }

            let holdingsVal = 0;
            for(let t in tempHoldings) {
                let rateT = getCurrencyMultiplier(t);
                let priceToUse = (t === r.ticker) ? r.price : tempHoldings[t].avgPrice;
                holdingsVal += tempHoldings[t].shares * priceToUse * rateT;
            }

            newTimestamps.push(r.timestamp); newLabels.push(getShortFormattedTimeFromDate(r.timestamp)); newData.push(tempCashBase + holdingsVal);
        });

        let currentHoldingsVal = 0;
        for(let t in state.holdings) {
            let rateT = getCurrencyMultiplier(t);
            let price = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : state.holdings[t].avgPrice);
            currentHoldingsVal += state.holdings[t].shares * price * rateT;
        }
        let now = Date.now();
        newTimestamps.push(now); newLabels.push(getShortFormattedTimeFromDate(now)); newData.push(state.cash + getWalletValueBase() + currentHoldingsVal);
        state.navHistory = { timestamps: newTimestamps, labels: newLabels, data: newData };
    }

    async function loadAccountState() {
        const acc = getActiveAccount();
        const storageKey = acc.storageKey;
        const fallbackBase = (acc && acc.baseCurrency) || 'TWD';
        const fallbackInitCap = (acc && typeof acc.initialCapital === 'number' && acc.initialCapital > 0) ? acc.initialCapital : DEFAULT_INITIAL_CAPITAL;
        const saved = localStorage.getItem(storageKey);
        if (saved) { 
            try { 
                state = JSON.parse(saved); 
                // 🩹 龐大的歷史交易紀錄已改存 IndexedDB，localStorage 這裡讀到的是不含 ledger 的輕量欄位，
                // 需再從 IndexedDB 非同步讀回 ledger 陣列合併回 state
                state.ledger = await idbGetLedger(storageKey);
                state.baseCurrency = (typeof state.baseCurrency === 'string' && state.baseCurrency.trim()) ? state.baseCurrency.trim().toUpperCase() : fallbackBase;
                state.initialCapital = (typeof state.initialCapital === 'number' && isFinite(state.initialCapital) && state.initialCapital > 0) ? state.initialCapital : fallbackInitCap;
                state.initialCapitalCurrency = (typeof state.initialCapitalCurrency === 'string' && state.initialCapitalCurrency.trim()) ? state.initialCapitalCurrency.trim().toUpperCase() : state.baseCurrency;
                state.cardTickers = [...new Set(state.cardTickers || ["NVDA", "2330.TW"])]; 
                state.recentTickers = state.recentTickers || ["NVDA", "2330.TW"];
                state.holdings = state.holdings || {};
                state.wallet = state.wallet || {};
                // 若錢包裡意外殘留與主要貨幣相同的項目，合併回 state.cash 避免重複顯示
                if (state.wallet[state.baseCurrency]) {
                    state.cash = (Number(state.cash) || 0) + (Number(state.wallet[state.baseCurrency]) || 0);
                    delete state.wallet[state.baseCurrency];
                }
                state.ledger = state.ledger || [];
                state.dividends = state.dividends || [];
                state.lastDividendCheck = state.lastDividendCheck || 0;
                state.splits = state.splits || [];
                state.lastSplitCheck = state.lastSplitCheck || 0;
                state.lastModified = state.lastModified || 0;
                state.stopLoss = state.stopLoss || { enabled: false, percent: 10 };
                state.limitOrders = state.limitOrders || [];
                state.conditionalOrders = state.conditionalOrders || [];
                state.lastActiveAt = state.lastActiveAt || 0;
                state.cardTags = state.cardTags || {};
                state.dcaPlans = state.dcaPlans || [];
                state.dripEnabled = !!state.dripEnabled;
                state.unlockedAchievements = state.unlockedAchievements || [];
                // 👥 好友清單 / 🏆 成就展示櫃改為綁定在「帳號自身的 state」裡，隨帳號資料一起存本機與雲端同步，
                // 而非過去綁定在整台裝置共用的 localStorage 鍵值，確保換帳號、換裝置登入同一帳號時好友清單一致
                state.friends = state.friends || [];
                state.achvShowcase = state.achvShowcase || [];
                state.practiceDrills = state.practiceDrills || [];
                state.ledger.forEach(r => {
                    if (!r.timestamp) {
                        let d = new Date(), parts = r.time ? r.time.split(':') : [];
                        if (parts.length === 2) { d.setHours(parseInt(parts[0]), parseInt(parts[1]), 0, 0); r.timestamp = d.getTime(); } else if (r.time && r.time.includes('/')) { r.timestamp = new Date(r.time).getTime(); } else { r.timestamp = Date.now(); }
                    }
                });
                state.ledger.sort((a, b) => b.timestamp - a.timestamp);
                if (!state.navHistory || !state.navHistory.timestamps || state.navHistory.timestamps.length === 0) { rebuildNavHistoryFromLedger(); }
            } catch(e) {} 
        } else {
            state = createFreshAccountState({ baseCurrency: fallbackBase, initialCapital: fallbackInitCap });
            rebuildNavHistoryFromLedger(); saveData();
        }
        // 將 state 的主要貨幣與初始本金同步回帳號中介資料，供帳號管理清單顯示
        if (acc && (acc.baseCurrency !== state.baseCurrency || acc.initialCapital !== state.initialCapital || acc.initialCapitalCurrency !== state.initialCapitalCurrency)) {
            acc.baseCurrency = state.baseCurrency;
            acc.initialCapital = state.initialCapital;
            acc.initialCapitalCurrency = state.initialCapitalCurrency;
            saveAccountsMeta();
        }
        stopLossAlertShown = false;
        updateLastDividendCheckLabel();
        updateLastSplitCheckLabel();
    }

    async function initData() {
        initFeeSettingsUI();
        await loadAccountState();
        
        const savedChartType = localStorage.getItem('SETTING_CHART_TYPE'); 
        document.getElementById("cfg-chart-type").value = savedChartType ? savedChartType : 'KLINE';
        
        const savedKlineInterval = localStorage.getItem('SETTING_KLINE_INTERVAL'); 
        document.getElementById("cfg-kline-interval").value = savedKlineInterval ? savedKlineInterval : '1d';
        
        updateChartSettingsUI();
        
        const savedShow = localStorage.getItem('SETTING_NODE_SHOW'); if (savedShow !== null) document.getElementById("cfg-node-show").checked = savedShow === 'true'; else document.getElementById("cfg-node-show").checked = false;
        const savedCrosshair = localStorage.getItem('SETTING_CROSSHAIR_SHOW'); if (savedCrosshair !== null) document.getElementById("cfg-crosshair-show").checked = savedCrosshair === 'true'; else document.getElementById("cfg-crosshair-show").checked = false;
        const savedColorInvert = localStorage.getItem('SETTING_COLOR_INVERT');
        const savedTradeBtnInvert = localStorage.getItem('SETTING_TRADE_BTN_COLOR_INVERT');
        document.getElementById("cfg-color-invert").checked = savedColorInvert === 'true';
        const tradeBtnInvertEl = document.getElementById("cfg-trade-btn-color-invert");
        if (tradeBtnInvertEl) tradeBtnInvertEl.checked = savedTradeBtnInvert === 'true';
        applyColorInvert(savedColorInvert === 'true');
        const savedGlowTouchEnable = localStorage.getItem('SETTING_GLOW_TOUCH_ENABLE'); document.getElementById("cfg-glow-touch-enable").checked = savedGlowTouchEnable !== 'false'; // 預設開啟
        const savedBoarSceneShow = localStorage.getItem('SETTING_BOAR_SCENE_SHOW');
        const boarSceneEnabled = savedBoarSceneShow !== 'false'; // 預設開啟
        if (document.getElementById("cfg-boar-scene-show")) document.getElementById("cfg-boar-scene-show").checked = boarSceneEnabled;
        applyBoarSceneShow(boarSceneEnabled);
        const splashWaitCloudEl = document.getElementById("cfg-mobile-splash-wait-cloud");
        if (splashWaitCloudEl) splashWaitCloudEl.checked = localStorage.getItem('SETTING_MOBILE_SPLASH_WAIT_CLOUD') === 'true'; // 預設關閉（僅確認頁面載入）
        const savedSidebarWheelMode = localStorage.getItem('SETTING_SIDEBAR_WHEEL_MODE');
        sidebarWheelMode = (savedSidebarWheelMode === 'fixed') ? 'fixed' : 'dynamic';
        document.getElementById("cfg-sidebar-wheel-mode").value = sidebarWheelMode;
        const savedVal = localStorage.getItem('SETTING_NODE_VAL');
        const effectiveVal = (savedVal !== null) ? savedVal : 'All';
        document.getElementById("cfg-node-slider").value = (effectiveVal === 'All') ? 60 : effectiveVal; document.getElementById("cfg-node-val").value = effectiveVal;
        const valNum = (effectiveVal === 'All') ? 60 : parseInt(effectiveVal); const pct = (valNum - 5) / (60 - 5); document.getElementById("jelly-thumb").style.left = `${pct * 162}px`;
        document.getElementById("node-settings-wrapper").classList.toggle("disabled", !document.getElementById("cfg-node-show").checked);

        // 🕒 圖表時間軸開關與顯示數量上限（電腦版限定）
        const savedTimeAxisShow = localStorage.getItem('SETTING_TIMEAXIS_SHOW');
        document.getElementById("cfg-timeaxis-show").checked = (savedTimeAxisShow !== null) ? savedTimeAxisShow === 'true' : true;
        const savedTimeAxisVal = localStorage.getItem('SETTING_TIMEAXIS_VAL');
        const effectiveTimeAxisVal = (savedTimeAxisVal !== null) ? savedTimeAxisVal : '8';
        document.getElementById("cfg-timeaxis-slider").value = (effectiveTimeAxisVal === 'All') ? 20 : effectiveTimeAxisVal;
        document.getElementById("cfg-timeaxis-val").value = effectiveTimeAxisVal;
        const timeAxisValNum = (effectiveTimeAxisVal === 'All') ? 20 : parseInt(effectiveTimeAxisVal);
        const timeAxisPct = (timeAxisValNum - 2) / (20 - 2);
        document.getElementById("timeaxis-jelly-thumb").style.left = `${timeAxisPct * 162}px`;
        document.getElementById("timeaxis-settings-wrapper").classList.toggle("disabled", !document.getElementById("cfg-timeaxis-show").checked);

        // 📏 圖表數值軸開關與顯示數量上限（關閉後灰色水平格線依然顯示，故上限拉桿維持可調整）
        const savedValueAxisShow = localStorage.getItem('SETTING_VALUEAXIS_SHOW');
        document.getElementById("cfg-valueaxis-show").checked = (savedValueAxisShow !== null) ? savedValueAxisShow === 'true' : true;
        const savedValueAxisVal = localStorage.getItem('SETTING_VALUEAXIS_VAL');
        const effectiveValueAxisVal = (savedValueAxisVal !== null) ? savedValueAxisVal : '7';
        document.getElementById("cfg-valueaxis-slider").value = (effectiveValueAxisVal === 'All') ? 20 : effectiveValueAxisVal;
        document.getElementById("cfg-valueaxis-val").value = effectiveValueAxisVal;
        const valueAxisValNum = (effectiveValueAxisVal === 'All') ? 20 : parseInt(effectiveValueAxisVal);
        const valueAxisPct = (valueAxisValNum - 2) / (20 - 2);
        document.getElementById("valueaxis-jelly-thumb").style.left = `${valueAxisPct * 162}px`;

        document.getElementById("trade-ticker").value = currentTicker; 
        document.getElementById("ai-mini-ticker-input").value = currentTicker;
        
        updateStopLossSettingsUI(); updateDripSettingsUI();
        if (typeof updateBaseCurrencyUI === 'function') updateBaseCurrencyUI();
        const autoSyncEl = document.getElementById("cfg-auto-sync-enable"); if (autoSyncEl) autoSyncEl.checked = AUTO_SYNC_ENABLED;
        updateTimeframeButtons();
        if (window.ChartRangeConfig && typeof window.ChartRangeConfig.updateSettingsSummary === 'function') {
            window.ChartRangeConfig.updateSettingsSummary();
        }
        initTimeMachineDefault(); renderRecentTickers(); renderCards();
        renderPendingLimitOrders();
        renderDcaPlansList();
        checkAchievements();
        renderAchievementsPage();
        renderFriendsList();
    }

    // --- 🛑 停損警示：讀取/寫回目前帳號的停損設定至設定頁 UI ---
    function updateStopLossSettingsUI() {
        state.stopLoss = state.stopLoss || { enabled: false, percent: 10 };
        const enableEl = document.getElementById("cfg-stoploss-enable"), pctEl = document.getElementById("cfg-stoploss-percent"), wrapper = document.getElementById("stoploss-percent-wrapper");
        if (enableEl) enableEl.checked = !!state.stopLoss.enabled;
        if (pctEl) pctEl.value = (typeof state.stopLoss.percent === 'number' && !isNaN(state.stopLoss.percent)) ? state.stopLoss.percent : 10;
        if (wrapper) wrapper.style.display = state.stopLoss.enabled ? 'flex' : 'none';
    }

    // --- 💰 股息再投資：讀取/寫回目前帳號的 DRIP 設定至設定頁 UI ---
    function updateDripSettingsUI() {
        const el = document.getElementById("cfg-dividend-reinvest");
        if (el) el.checked = !!state.dripEnabled;
    }
    
    // 🩹 修復：state.cash 長期經過多次浮點數加減（交易、股息、DRIP 再投資等）後，
    // 可能因 IEEE754 浮點誤差累積出如 999999.9999999998 這類極小殘值。
    // 在集中的存檔入口統一四捨五入到小數點後 2 位，修正內部數值、不影響任何顯示或操作行為。
    // 🎮 演練期間 state 已經被換成虛擬帳戶，saveData 只刷新畫面、不寫入本機／雲端、不觸發成就判定
    // （成就只認正式帳號的真實交易；drillActive 時的 saveData 呼叫大多來自 executeTrade 下單後）
    function saveData() { if (typeof state.cash === 'number') state.cash = Math.round(state.cash * 100) / 100; if (drillActive) { updateAllViews(true); return; } persistAccountState(getActiveAccount().storageKey, state); updateAllViews(true); renderCards(); scheduleCloudSync(); checkAchievements(); }
    async function resetAccount() {
        const baseCur = getBaseCurrency(state);
        const initCap = getInitialCapitalRaw(state);
        const initCur = getInitialCapitalCurrency(state);
        if(confirm(`確定還原為初始本金 ${initCur} ${Math.round(initCap).toLocaleString()}（主要貨幣 ${baseCur}）？`)) {
            const storageKey = getActiveAccount().storageKey;
            localStorage.removeItem(storageKey);
            await idbDeleteLedger(storageKey);
            state = createFreshAccountState({ baseCurrency: baseCur, initialCapital: initCap, initialCapitalCurrency: initCur });
            if (initCur !== baseCur) {
                state.cash = 0;
                state.wallet = { [initCur]: initCap };
            }
            state.lastModified = Date.now();
            persistAccountState(storageKey, state);
            await initData();
            fetchStockHistoryData(currentTicker, true);
        }
    }

    function exportData() {
        const dataStr = JSON.stringify(state, null, 2), blob = new Blob([dataStr], { type: "application/json" }), url = URL.createObjectURL(blob), a = document.createElement("a");
        const date = new Date().toISOString().slice(0, 10).replace(/-/g, ""); a.href = url; a.download = `AcornTrade_Backup_${date}.json`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
        triggerDynamicFeedback("已成功匯出備份檔案", "buy", null, "EXPORTED");
    }

    function importData(event) {
        const file = event.target.files[0]; if (!file) return; const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const importedState = JSON.parse(e.target.result);
                if (importedState && typeof importedState.cash === 'number') {
                    state = importedState;
                    state.baseCurrency = (typeof state.baseCurrency === 'string' && state.baseCurrency.trim()) ? state.baseCurrency.trim().toUpperCase() : 'TWD';
                    state.initialCapital = (typeof state.initialCapital === 'number' && isFinite(state.initialCapital) && state.initialCapital > 0) ? state.initialCapital : DEFAULT_INITIAL_CAPITAL;
                    state.initialCapitalCurrency = (typeof state.initialCapitalCurrency === 'string' && state.initialCapitalCurrency.trim()) ? state.initialCapitalCurrency.trim().toUpperCase() : state.baseCurrency;
                    state.cardTickers = state.cardTickers || []; state.recentTickers = state.recentTickers || []; state.holdings = state.holdings || {}; state.wallet = state.wallet || {}; state.ledger = state.ledger || []; state.dividends = state.dividends || []; state.lastDividendCheck = state.lastDividendCheck || 0; state.splits = state.splits || []; state.lastSplitCheck = state.lastSplitCheck || 0; state.lastModified = Date.now(); state.stopLoss = state.stopLoss || { enabled: false, percent: 10 }; state.limitOrders = state.limitOrders || []; state.conditionalOrders = state.conditionalOrders || []; state.dcaPlans = state.dcaPlans || []; state.lastActiveAt = state.lastActiveAt || 0; state.cardTags = state.cardTags || {}; state.dripEnabled = !!state.dripEnabled; state.unlockedAchievements = state.unlockedAchievements || []; state.friends = state.friends || []; state.achvShowcase = state.achvShowcase || []; state.practiceDrills = state.practiceDrills || [];
                    const acc = getActiveAccount();
                    if (acc) { acc.baseCurrency = state.baseCurrency; acc.initialCapital = state.initialCapital; acc.initialCapitalCurrency = state.initialCapitalCurrency; saveAccountsMeta(); }
                    state.ledger.forEach(r => {
                        if (!r.timestamp) {
                            let d = new Date(), parts = r.time ? r.time.split(':') : [];
                            if (parts.length === 2) { d.setHours(parseInt(parts[0]), parseInt(parts[1]), 0, 0); r.timestamp = d.getTime(); } else if (r.time && r.time.includes('/')) { r.timestamp = new Date(r.time).getTime(); } else { r.timestamp = Date.now(); }
                        }
                    });
                    state.ledger.sort((a, b) => b.timestamp - a.timestamp); rebuildNavHistoryFromLedger(); saveData(); updateBaseCurrencyUI(); updateStopLossSettingsUI(); updateDripSettingsUI(); fetchAllCardsData(); 
                    triggerDynamicFeedback("資料已成功還原！", "buy", null, "RESTORED");
                    checkAchievements();
                    renderAchievementsPage();
                    renderFriendsList();
                } else alert("檔案格式錯誤或損毀！");
            } catch (err) { alert("檔案解析失敗！請確保貼上完整無重複內容。"); }
            event.target.value = ''; 
        };
        reader.readAsText(file);
    }
