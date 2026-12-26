// AcornTrade｜開機鎖定畫面、雲端資料拉取、bootSystem／startApp
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // --- 🔐 開機帳號密碼鎖定畫面 ---
    let bootLockResolve = null;

    function toggleBootLockSwitcher() {
        const el = document.getElementById('boot-lock-switcher');
        const showing = el.style.display === 'flex';
        if (!showing) renderBootLockOtherAccounts();
        el.style.display = showing ? 'none' : 'flex';
    }

    function renderBootLockOtherAccounts() {
        const container = document.getElementById('boot-lock-switcher');
        const others = ACCOUNTS.filter(a => a.id !== activeAccountId);
        if (others.length === 0) { container.innerHTML = '<div style="color:#555; font-size:11px; text-align:center;">沒有其他帳號</div>'; return; }
        container.innerHTML = others.map(a => `<button onclick="bootLockSwitchTo('${a.id}')" style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); color:#ccc; padding:9px; border-radius:6px; cursor:pointer; font-size:12px; text-align:left;">${a.hasPassword ? '<i class="fa-solid fa-lock" style="font-size:10px; margin-right:6px; color:#888;"></i>' : ''}${a.name}</button>`).join('');
    }

    async function bootLockSwitchTo(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc) return;
        document.getElementById('boot-lock-switcher').style.display = 'none';
        document.getElementById('boot-lock-error').style.display = 'none';
        document.getElementById('boot-lock-input').value = '';

        if (!acc.hasPassword) {
            activeAccountId = acc.id;
            localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
            document.getElementById('boot-lock-overlay').style.display = 'none';
            if (bootLockResolve) { bootLockResolve(); bootLockResolve = null; }
        } else {
            activeAccountId = acc.id;
            document.getElementById('boot-lock-account-name').innerText = acc.name;
            document.getElementById('boot-lock-input').focus();
        }
    }

    async function gateBootWithPassword() {
        const active = getActiveAccount();
        if (!active || !active.hasPassword || active.requirePasswordOnBoot === false) return;

        const overlay = document.getElementById('boot-lock-overlay');
        document.getElementById('boot-lock-account-name').innerText = active.name;
        overlay.style.display = 'flex';

        await new Promise((resolve) => {
            bootLockResolve = resolve;
            const input = document.getElementById('boot-lock-input');
            const errorEl = document.getElementById('boot-lock-error');
            const btn = document.getElementById('boot-lock-confirm');

            async function tryUnlock() {
                const target = getActiveAccount();
                const hash = await hashPassword(input.value);
                if (hash === target.passwordHash) {
                    localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
                    overlay.style.display = 'none';
                    cleanup();
                    resolve();
                } else {
                    errorEl.style.display = 'block'; input.value = ''; input.focus();
                }
            }
            function onKeydown(e) { if (e.key === 'Enter') tryUnlock(); }
            function cleanup() { btn.removeEventListener('click', tryUnlock); input.removeEventListener('keydown', onKeydown); }

            btn.addEventListener('click', tryUnlock);
            input.addEventListener('keydown', onKeydown);
            setTimeout(() => input.focus(), 100);
        });
    }

    // ☁️ 開機拉取 (Boot Pull)：若目前帳號已啟用雲端同步且已設密碼，開機時在背景向雲端取回最新進度，
    // 避免使用者在其他裝置上的交易/庫存異動未同步回本機，導致看到過期畫面
    async function bootPullCloudData() {
        if (!AUTO_SYNC_ENABLED) return; // 🩹 使用者已關閉「自動雲端同步」，開機不自動拉取，需至帳號管理頁手動同步
        const active = getActiveAccount();
        if (!active || active.syncEnabled !== true || active.hasPassword !== true) return;

        try {
            const result = await callCloudApi({ action: 'login', accountId: active.id, passwordHash: active.passwordHash });
            if (!result || !result.success || !result.stateJSON) return;

            let cloudState = null;
            try { cloudState = JSON.parse(result.stateJSON); } catch (e) { cloudState = null; }
            if (!cloudState || typeof cloudState.cash !== 'number') return;

            cloudState.baseCurrency = (typeof cloudState.baseCurrency === 'string' && cloudState.baseCurrency.trim()) ? cloudState.baseCurrency.trim().toUpperCase() : (active.baseCurrency || 'TWD');
            cloudState.initialCapital = (typeof cloudState.initialCapital === 'number' && isFinite(cloudState.initialCapital) && cloudState.initialCapital > 0) ? cloudState.initialCapital : (active.initialCapital || DEFAULT_INITIAL_CAPITAL);
            cloudState.initialCapitalCurrency = (typeof cloudState.initialCapitalCurrency === 'string' && cloudState.initialCapitalCurrency.trim()) ? cloudState.initialCapitalCurrency.trim().toUpperCase() : cloudState.baseCurrency;
            cloudState.cardTickers = [...new Set(cloudState.cardTickers || ["NVDA", "2330.TW"])];
            cloudState.recentTickers = cloudState.recentTickers || ["NVDA", "2330.TW"];
            cloudState.holdings = cloudState.holdings || {};
            cloudState.wallet = cloudState.wallet || {};
            cloudState.ledger = cloudState.ledger || [];
            cloudState.dividends = cloudState.dividends || [];
            cloudState.lastDividendCheck = cloudState.lastDividendCheck || 0;
            cloudState.lastModified = cloudState.lastModified || 0;
            cloudState.stopLoss = cloudState.stopLoss || { enabled: false, percent: 10 };
            cloudState.limitOrders = cloudState.limitOrders || [];
            cloudState.lastActiveAt = cloudState.lastActiveAt || 0;
            cloudState.cardTags = cloudState.cardTags || {};
            cloudState.dcaPlans = cloudState.dcaPlans || [];
            cloudState.unlockedAchievements = cloudState.unlockedAchievements || [];
            cloudState.friends = cloudState.friends || [];
            cloudState.achvShowcase = cloudState.achvShowcase || [];
            cloudState.practiceDrills = cloudState.practiceDrills || [];

            state = cloudState;
            active.baseCurrency = state.baseCurrency;
            active.initialCapital = state.initialCapital;
            active.initialCapitalCurrency = state.initialCapitalCurrency;
            saveAccountsMeta();
            persistAccountState(active.storageKey, state);
            if (typeof updateBaseCurrencyUI === 'function') updateBaseCurrencyUI();
            updateAllViews(true);
            triggerDynamicFeedback('已自動同步雲端最新進度', 'buy', null, null, { variant: 'cloud-pull' });
        } catch (e) {
            console.error('Boot Pull 失敗', e);
        }

        checkAchievements();
        renderAchievementsPage();
        renderFriendsList();
    }

    async function bootSystem() {
        await initData(); 
        setTradeMode('BUY');
        renderAccountManagerList();
        renderPendingLimitOrders();
        renderDcaPlansList();

        // 🩹 先以本機暫存資料立即呈現畫面（此時報價尚未抓取，updateAllViews 會以持股均價暫時估值），
        // 避免使用者開機時等待雲端同步／報價才看到內容；待雲端資料拉回或報價抓到後會再次刷新畫面
        updateAllViews(true);

        // 📱 手機版啟動動畫預設僅確認頁面載入歸位（不等待雲端同步完成），
        // 若使用者於設定頁開啟「啟動動畫等待雲端同步」，則留待 bootPullCloudData 與開機流程結束後再退場
        const waitCloudForSplash = !!(window.BoarSplash && typeof window.BoarSplash.isWaitCloudEnabled === 'function' && window.BoarSplash.isWaitCloudEnabled());
        if (window.innerWidth <= 768 && !waitCloudForSplash && typeof window.__notifyBootPageLoaded === 'function') {
            window.__notifyBootPageLoaded();
        }

        await bootPullCloudData();

        // 🌙 檢查離線期間（從上次讀到的 lastActiveAt 到現在）是否曾經觸發過限價單，
        // 必須寫在「把 lastActiveAt 更新成現在」之前，否則就沒有基準時間可以回溯查歷史了。
        await checkOfflineLimitOrderTriggers();
        state.lastActiveAt = Date.now();

        await fetchAllQuotesBatched();
        
        updateLiveNavNode();
        updateAllViews(true);
        checkAchievements();

        window.__bootSelectTickerPromise = selectTicker(currentTicker);
        fetchAllCardsData();
        checkDividendsIfDue();
        checkSplitsIfDue();
        checkDcaPlans();

        // 📊 基準指數對標：還原使用者上次選擇的對標標的並抓取資料（主頁圖表與手機下單櫃檯圖表共用同一份設定）
        ['benchmark-toggle-btn', 'benchmark-toggle-btn-mobile'].forEach(id => { const btn = document.getElementById(id); if (btn) btn.classList.toggle('active', !!selectedBenchmark); });
        if (selectedBenchmark) fetchBenchmarkHistoryData();

        setInterval(async () => {
            // 🎮 演練期間暫停真實報價輪詢：畫面改由使用者手動推進的模擬時鐘驅動（見 drillTick），
            // 避免這裡的即時真實報價把演練虛擬帳戶的畫面蓋回真實現在的行情
            if (drillActive) return;
            await fetchAllQuotesBatched();
            updateLiveNavNode();
            
            updateAllViews(false);
            checkLimitOrders();
            checkDcaPlans();
            state.lastActiveAt = Date.now(); // 🌙 每輪輪詢順便刷新「最後活躍時間」，供下次啟動時判斷離線區間的起點
            
            fetchStockHistoryData(currentTicker, false);
            fetchAllCardsData();
            // 🔁 個股詳情頁開著時，1D 當日走勢圖與非美股標的之委買委賣／資金流向資料跟著每輪報價輪詢更新
            if (detailTicker && document.getElementById('view-ticker-detail').classList.contains('active')) {
                if (detailRangeLabel === '1D' && typeof loadTickerDetailChart === 'function') {
                    loadTickerDetailChart();
                }
                if (!(typeof isUsDetailTicker === 'function' && isUsDetailTicker(detailTicker))) {
                    loadTickerDetailQuoteExtra(detailTicker);
                    loadTickerDetailFlow(detailTicker, false);
                }
            }
        }, 8000);

        // 每 30 分鐘檢查一次是否已跨過一天，達成「每天自動查詢一次」股息 / 股票分割
        setInterval(() => { checkDividendsIfDue(); checkSplitsIfDue(); }, 30 * 60 * 1000);

        // 🌙 使用者切到背景分頁／關閉分頁前，盡量把當下的 lastActiveAt 落實寫入儲存，
        // 讓「離線區間」的起點盡量精準（而不是仰賴上一次剛好觸發 saveData() 的時間點，可能已經是好一段時間之前）
        const persistLastActiveAt = () => { state.lastActiveAt = Date.now(); saveData(); };
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistLastActiveAt(); });
        window.addEventListener('pagehide', persistLastActiveAt);
    }

    // --- 📱 QR Code 掃碼登入：手機端 (Receiver) 掃描網址並授權 ---
    async function handleQrAuthorizeAsReceiver(qrToken) {
        const active = getActiveAccount();
        if (!active || !active.hasPassword || !active.syncEnabled) {
            alert('目前帳號尚未啟用雲端同步，無法授權');
            return;
        }

        if (!confirm(`是否授權其他裝置登入帳號：${active.name}？\n\n為確認身分，請輸入此帳號密碼：`)) return;

        const pwd = await openPasswordModal({
            title: `授權登入「${active.name}」`, desc: '請輸入此帳號密碼以確認身分並授權',
            onSubmit: async (val) => {
                if (!active.passwordHash) return true; // 容錯：本機無密碼雜湊可比對時，交由雲端驗證結果決定
                return (await hashPassword(val)) === active.passwordHash;
            }
        });
        if (pwd === null) return;

        const passwordHash = await hashPassword(pwd);
        triggerDynamicFeedback('正在向雲端送出授權...', 'gray', null, null);
        const result = await callCloudApi({ action: 'auth_qr', token: qrToken, accountId: active.id, passwordHash });

        if (result && result.success) {
            triggerDynamicFeedback('授權成功！請查看您的另一台裝置。', 'buy', null, null);
        } else {
            triggerDynamicFeedback((result && result.msg) || '授權失敗，密碼可能有誤或 QR Code 已過期', 'sell', null, null);
        }
    }

    // 🌍 首次進入初始化：要求選擇主要貨幣並填入初始本金（預設 1000000）
    async function gateFirstTimeAccountSetup() {
        if (!needsInitialAccountSetup) return;
        const setup = await openAccountSetupModal({
            mode: 'firstTime',
            defaultName: '主帳戶',
            defaultCapital: DEFAULT_INITIAL_CAPITAL
        });
        const baseCur = (setup && setup.baseCurrency) ? setup.baseCurrency : 'USD';
        const initCap = (setup && setup.initialCapital > 0) ? setup.initialCapital : DEFAULT_INITIAL_CAPITAL;
        const name = (setup && setup.name) ? setup.name : '主帳戶';
        const id = generateAccountId();
        ACCOUNTS = [{
            id,
            name,
            storageKey: DATA_KEY,
            baseCurrency: baseCur,
            initialCapital: initCap,
            initialCapitalCurrency: baseCur,
            hasPassword: false,
            passwordHash: null,
            syncEnabled: false,
            requirePasswordOnBoot: true,
            createdAt: Date.now()
        }];
        activeAccountId = id;
        localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
        saveAccountsMeta();

        const freshState = createFreshAccountState({ baseCurrency: baseCur, initialCapital: initCap, initialCapitalCurrency: baseCur });
        persistAccountState(DATA_KEY, freshState);
        needsInitialAccountSetup = false;
        ensureCurrencyRate(baseCur);
    }

    async function startApp() {
        loadAccountsMeta();

        // 及早讀取網址列的 qr_token 參數，並立即清空網址，避免重新整理時重複觸發授權
        const urlParams = new URLSearchParams(window.location.search);
        const qrToken = urlParams.get('qr_token');
        if (qrToken) { history.replaceState({}, document.title, window.location.pathname); }

        await gateFirstTimeAccountSetup();
        await gateBootWithPassword();
        await bootSystem();

        if (qrToken) { handleQrAuthorizeAsReceiver(qrToken); }
    }
