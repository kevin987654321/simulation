// AcornTrade｜操盤演練：開始、時間軸、結算
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。



    // --- 開始演練 ---
    async function startPracticeDrill() {
        const errEl = document.getElementById('drill-setup-error');
        const errText = document.getElementById('drill-setup-error-text');
        errEl.style.display = 'none';
        const startVal = document.getElementById('drill-setup-start-date').value;
        if (!startVal) { errText.innerText = '請選擇起始日期'; errEl.style.display = 'block'; return; }
        const startDate = new Date(startVal + 'T00:00:00');
        const today = new Date(); today.setHours(0, 0, 0, 0);
        if (startDate > today) { errText.innerText = '起始日期不能晚於今天'; errEl.style.display = 'block'; return; }

        const isDaysMode = document.getElementById('drill-mode-btn-days').classList.contains('active');
        let endDate;
        if (isDaysMode) {
            const days = parseInt(document.getElementById('drill-setup-days').value, 10);
            if (!days || days < 1) { errText.innerText = '請輸入有效的天數'; errEl.style.display = 'block'; return; }
            endDate = new Date(startDate); endDate.setDate(endDate.getDate() + days - 1);
        } else {
            const endVal = document.getElementById('drill-setup-end-date').value;
            if (!endVal) { errText.innerText = '請選擇結束日期'; errEl.style.display = 'block'; return; }
            endDate = new Date(endVal + 'T00:00:00');
            if (endDate < startDate) { errText.innerText = '結束日期不能早於起始日期'; errEl.style.display = 'block'; return; }
        }
        if (endDate > today) endDate = today; // 不能演練到還沒發生的未來，超過今天的部分自動裁切

        // 💾 備份正式帳號的 state／currentTicker／NAV顯示模式，演練結束後要原封不動換回來
        realState = state;
        realCurrentTicker = currentTicker;
        realDesktopChartMode = desktopChartMode;

        const defaultSymbol = (realState.cardTickers && realState.cardTickers[0]) || realCurrentTicker || 'NVDA';

        // 🎮 這次演練專用的虛擬帳戶：形狀跟正式帳號的 state 完全一致，
        // 所以 executeTrade／updateAllViews／renderLedgerTable…等下單區既有函式完全不用改就能直接用
        state = {
            cash: 1000000, wallet: {}, holdings: {}, ledger: [], dividends: [], lastDividendCheck: 0,
            splits: [], lastSplitCheck: 0, lastModified: 0,
            recentTickers: [defaultSymbol],
            cardTickers: (realState.cardTickers || []).slice(),
            navHistory: { timestamps: [], labels: [], data: [] },
            stopLoss: { enabled: false, percent: 10 },
            limitOrders: [], conditionalOrders: [], dcaPlans: [],
            lastActiveAt: 0, cardTags: {}, dripEnabled: false,
            unlockedAchievements: [], friends: [], achvShowcase: [], practiceDrills: [],
        };
        currentTicker = defaultSymbol;
        desktopChartMode = 'STOCK'; // 演練期間鎖定顯示個股走勢（NAV 帳戶淨值歷史跟著真實時鐘記錄，混進模擬時間軸會對不齊）

        drillMeta = {
            startDateStr: fmtDrillDate(startDate),
            endDateStr: fmtDrillDate(endDate),
            totalDays: Math.round((endDate - startDate) / 86400000) + 1,
            currentDayOffset: 0,
            simTime: null,       // 目前模擬時間（Date），載入第一天資料後才會決定
            todayCandles: [],    // 目前代號、目前模擬日的完整候選K棒（依 simTime 決定要揭露到哪一筆）
            dayCandles: {},      // 快取：`${symbol}|${dateStr}` -> { interval, candles, name }
            startEquity: 1000000,
            symbolCount: (realState.cardTickers || []).length,
        };
        drillActive = true;
        document.body.classList.add('drilling');

        // 🩹 一定要先把第一天的資料載入、把 drillMeta.simTime 設定好，才能切換畫面／觸發任何報價或圖表抓取——
        // 順序反過來的話，畫面一進來的瞬間 simTime 還是 null，會被上面加的保護判斷成「今天還沒開始」而空白，
        // 但更早的版本沒有那層保護時，則是會反過來被誤判成「顯示整天」而洩漏未來走勢，兩種錯法都不要。
        await loadDrillDay(false);

        // 🖥️ 切到跟正式下單一模一樣的畫面（桌機 view-dashboard／手機 view-mobile-trade）
        const isMobile = window.innerWidth <= 768;
        switchView(isMobile ? 'view-mobile-trade' : 'view-dashboard', null);

        selectTicker(currentTicker); // 重新走一次「選定代號」的既有流程（含清空報價、抓歷史圖，這裡會被導向演練資料）
    }

    // 依 interval 由細到粗依序嘗試：越久遠的日期，分鐘級資料 Yahoo 通常已經沒有保留，
    // 第一個抓得到「這一天」資料的頻率就採用
    const DRILL_INTERVAL_CHAIN = ['1m', '5m', '15m', '30m', '60m', '1d'];
    async function fetchDrillDayCandles(symbol, dateObj) {
        const key = `${symbol}|${fmtDrillDate(dateObj)}`;
        if (drillMeta.dayCandles[key]) return drillMeta.dayCandles[key];
        const dayStart = new Date(dateObj); dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
        const p1 = Math.floor(dayStart.getTime() / 1000);
        const p2 = Math.floor(dayEnd.getTime() / 1000);
        for (const interval of DRILL_INTERVAL_CHAIN) {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${p1}&period2=${p2}&interval=${interval}`)}`;
                const res = await fetch(proxyUrl, { cache: 'no-store' });
                const json = await res.json();
                const result = json && json.chart && json.chart.result && json.chart.result[0];
                if (!result || !result.timestamp || result.timestamp.length === 0) continue;
                const q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
                const closes = q.close || [], opens = q.open || [], highs = q.high || [], lows = q.low || [];
                // 🩹 嚴格把回傳的資料裁切在「這一天」的範圍內（p1~p2），不完全信任 Yahoo 一定會照 period1/period2
                // 老實回覆——實測某些頻率/日期組合，Yahoo 偶爾會回傳超出請求範圍的資料（例如直接給到最新的一批），
                // 如果不裁切，會讓「當天開盤到收盤」的時間拉桿被拉大到涵蓋這些多出來的資料，
                // 使用者就可能把拉桿一路拉到接近真實世界的「今天」，而不是被限制在當天的交易時段內。
                // 日K（'1d'）額外放寬到 ±24 小時：不同交易所時區跟瀏覽器所在時區換算日期邊界時可能有一天的落差，
                // 但即使放寬也仍然只涵蓋「大約一天」，不會像完全不裁切一樣可能收到橫跨數月的資料。
                const tolerance = interval === '1d' ? 24 * 3600 * 1000 : 0;
                const lo = p1 * 1000 - tolerance, hi = p2 * 1000 + tolerance;
                const candles = [];
                result.timestamp.forEach((ts, i) => {
                    const c = closes[i];
                    if (c === null || c === undefined) return;
                    const tMs = ts * 1000;
                    if (tMs < lo || tMs >= hi) return;
                    candles.push({ t: new Date(tMs), o: opens[i] ?? c, h: highs[i] ?? c, l: lows[i] ?? c, c });
                });
                if (candles.length === 0) continue;
                const data = { interval, candles, name: (result.meta && (result.meta.shortName || result.meta.longName)) || symbol };
                drillMeta.dayCandles[key] = data;
                return data;
            } catch (e) { /* 這個頻率抓不到，換下一個更粗的頻率再試 */ }
        }
        const empty = { interval: null, candles: [], name: symbol };
        drillMeta.dayCandles[key] = empty;
        return empty;
    }

    // preserveTime = true：換股時使用，維持目前的模擬時間點不變，只換走勢圖顯示的股票
    // preserveTime = false：換日時使用，模擬時間重設為當天第一筆資料的時間點
    async function loadDrillDay(preserveTime) {
        const dateObj = getDrillCurrentDate();
        const data = await fetchDrillDayCandles(currentTicker, dateObj);
        drillMeta.todayCandles = data.candles;
        drillMeta.todayInterval = data.interval;
        if (!preserveTime || !drillMeta.simTime) {
            drillMeta.simTime = data.candles.length ? new Date(data.candles[0].t) : new Date(dateObj);
        }
        // 🩹 精簡版控制列拿掉了原本常駐顯示的說明文字列（節省高度），改成放在「第 X/Y 天」標籤的 title
        // 提示文字裡（滑鼠懸停或手機長按可看到），不影響版面
        const dayLabelEl = document.getElementById('drill-day-progress');
        dayLabelEl.innerText = `第${drillMeta.currentDayOffset + 1}/${drillMeta.totalDays}天`;
        if (data.candles.length === 0) {
            dayLabelEl.title = `${fmtDrillDate(dateObj)}：這天沒有交易資料（可能是假日），可直接點「下一天」跳過。`;
        } else {
            const intervalLabel = { '1m': '1分鐘', '5m': '5分鐘', '15m': '15分鐘', '30m': '30分鐘', '60m': '60分鐘', '1d': '日' }[data.interval] || data.interval;
            dayLabelEl.title = data.interval === '1d'
                ? `${fmtDrillDate(dateObj)}：此日期已無分鐘級歷史資料，改用日K收盤價呈現。`
                : `${fmtDrillDate(dateObj)}：目前顯示頻率 ${intervalLabel}K（Yahoo Finance 真實歷史資料）`;
        }
        setupDrillTimeSlider();
    }

    function setupDrillTimeSlider() {
        const slider = document.getElementById('drill-time-slider');
        const candles = drillMeta.todayCandles;
        if (!candles.length) { slider.min = 0; slider.max = 0; slider.value = 0; slider.disabled = true; return; }
        slider.disabled = false;
        const first = candles[0].t.getTime();
        const last = candles[candles.length - 1].t.getTime();
        slider.min = 0;
        // 🩹 二次防呆：無論資料本身有沒有裁切乾淨，這裡再封頂一次「最多 1500 分鐘」（略多於 24 小時），
        // 拉桿在任何情況下都不可能被拉到遠超過「一天」的範圍
        slider.max = Math.max(1, Math.min(1500, Math.round((last - first) / 60000)));
        const elapsed = Math.round((drillMeta.simTime.getTime() - first) / 60000);
        slider.value = Math.max(0, Math.min(Number(slider.max), elapsed));
        document.getElementById('drill-sim-time').innerText = `${fmtDrillDate(drillMeta.simTime)} ${fmtDrillTime(drillMeta.simTime)}`;
    }

    // 🚫 不可回溯：拖曳輪盤時若新位置比目前位置更早，直接彈回目前位置，不接受這次拖曳
    function onDrillTimeSliderInput(el) {
        const candles = drillMeta.todayCandles;
        if (!candles.length) return;
        const first = candles[0].t.getTime();
        const newVal = parseInt(el.value, 10);
        const currentElapsed = Math.round((drillMeta.simTime.getTime() - first) / 60000);
        if (newVal < currentElapsed) { el.value = currentElapsed; return; }
        drillMeta.simTime = new Date(first + newVal * 60000);
        drillTick();
    }

    function drillAdvanceTime(minutes) {
        if (!drillActive || !drillMeta.todayCandles.length) return;
        const last = drillMeta.todayCandles[drillMeta.todayCandles.length - 1].t.getTime();
        drillMeta.simTime = new Date(Math.min(drillMeta.simTime.getTime() + minutes * 60000, last));
        setupDrillTimeSlider();
        drillTick();
    }

    async function drillGoNextDay() {
        if (!drillActive) return;
        if (drillMeta.currentDayOffset + 1 >= drillMeta.totalDays) { await finishDrill('completed'); return; }
        drillMeta.currentDayOffset += 1;
        await loadDrillDay(false);
        drillTick();
    }

    // 時間往前推進後，重新跑一次「報價 + 圖表」流程——直接沿用既有的 fetchRealPrice / fetchStockHistoryData，
    // 這兩個函式內部已經加了 drillActive 判斷，會自動改讀模擬資料而不是打真實 API
    function drillTick() {
        fetchRealPrice(currentTicker);
        fetchStockHistoryData(currentTicker, false);
    }

    // status: 'completed'（照計畫走完全部天數）／'aborted'（使用者中途按結束離開）
    async function finishDrill(status) {
        if (!drillActive) return;
        // 用目前 state（演練用的虛擬帳戶）現有的現金/持股，以最近一次看到的報價（globalPriceCache）結算
        // 🩹 這裡漏了套用 getCurrencyMultiplier(sym)：外幣計價的股票（例如美股）原本的 price 是「原幣別報價」
        // （例如 100 美元／股），沒有換算成台幣就直接加總，等於把「100 美元」當成「100 台幣」計算，
        // 直接讓外幣持股的市值被低估了匯率倍數（約 30 幾倍），才會看起來「手上有一半是外幣就虧損 50%」
        // ——其實根本不是虧損，是這裡少乘了一次匯率。同時也漏算了「貨幣庫存」（外幣現金）的台幣等值。
        let holdingsVal = 0;
        Object.keys(state.holdings).forEach(sym => {
            const h = state.holdings[sym];
            const price = globalPriceCache[sym] || h.avgPrice;
            holdingsVal += price * h.shares * getCurrencyMultiplier(sym);
        });
        const finalEquity = state.cash + getWalletValueTWD() + holdingsVal;
        const returnPct = (finalEquity - drillMeta.startEquity) / drillMeta.startEquity * 100;
        const record = {
            id: 'drill_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            startDate: drillMeta.startDateStr,
            endDate: drillMeta.endDateStr,
            days: drillMeta.totalDays,
            status,
            finalCash: state.cash,
            finalHoldingsValue: holdingsVal,
            finalEquity,
            returnPct,
            tradeCount: state.ledger.length,
            createdAt: Date.now(),
        };

        // 🔄 換回正式帳號的 state／currentTicker／NAV顯示模式，並把紀錄寫進「正式帳號」的 practiceDrills
        state = realState;
        currentTicker = realCurrentTicker;
        desktopChartMode = realDesktopChartMode;
        state.practiceDrills = state.practiceDrills || [];
        state.practiceDrills.push(record);

        drillActive = false;
        document.body.classList.remove('drilling');
        drillMeta = null;
        realState = null; realCurrentTicker = null;

        saveData(); // 這裡的 state 已經換回正式帳號了，會正常持久化＋雲端同步＋成就檢查
        selectTicker(currentTicker); // 回到演練前選定的代號，重新抓一次真實現在的報價／圖表
        fetchAllCardsData();

        switchView('view-achievements', document.getElementById('menu-item-achievements'));
        switchEntTab('drill');

        document.getElementById('drill-summary-body').innerHTML = `
            <div>期間：${record.startDate} → ${record.endDate}（${record.days} 天）</div>
            <div>最終資產：$${Math.floor(record.finalEquity).toLocaleString()}</div>
            <div>報酬率：<span style="color:${returnPct >= 0 ? 'var(--color-buy)' : 'var(--color-sell)'}; font-weight:bold;">${returnPct >= 0 ? '+' : ''}${returnPct.toFixed(2)}%</span></div>
            <div>交易次數：${record.tradeCount}</div>
        `;
        document.getElementById('drill-summary-overlay').style.display = 'flex';
    }

    function closeDrillSummary() { document.getElementById('drill-summary-overlay').style.display = 'none'; }

    function confirmExitDrill() {
        if (!drillActive) return;
        if (confirm('確定要結束演練嗎？目前的結果會被記錄下來，無法回到演練中繼續。')) finishDrill('aborted');
    }
