// AcornTrade｜股數輸入、手續費設定（費率工作室）、交割
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    const sharesInput = document.getElementById("trade-shares");
    function stepShares(delta) { sharesInput.value = Math.max(1, (parseFloat(sharesInput.value) || 0) + delta); validateSharesInput(); }
    
    // 💱 買進某代號時的可用購買力（以「該標的原生計價幣別」為單位）：
    // 優先使用貨幣庫存中同幣別的餘額，不足的部分視為可即時以主要貨幣現金換匯補足。
    function getAvailableBuyingPowerNative(ticker) {
        const baseCur = getBaseCurrency();
        const curr = getCurrencyForTicker(ticker), rate = getCurrencyMultiplier(ticker);
        // 🗓️ 扣除「待交割」的賣出款項：交割日前不可用於買進
        const availCash = getAvailableCurrencyBalance(baseCur);
        if (curr === baseCur) return availCash;
        return getAvailableCurrencyBalance(curr) + (availCash / rate);
    }

    let isPctSliderDragging = false;
    let pctSliderExplicitVal = null;

    function updateTradePercentSliderUI(pctInt) {
        const clamped = Math.max(0, Math.min(100, Math.round(Number(pctInt) || 0)));
        const lbl = document.getElementById('pct-slider-label');
        const fill = document.getElementById('pct-slider-fill');
        const hit = document.getElementById('pct-slider-track-hit');
        if (lbl) lbl.innerText = `${clamped}%`;
        if (fill) fill.style.width = `${clamped}%`;
        if (hit) hit.setAttribute('aria-valuenow', String(clamped));
    }

    function applyPercentShares(pct, animateConvert, explicitPctInt) {
        const clampedPct = Math.max(0, Math.min(1, Number(pct) || 0));
        const targetPctInt = (typeof explicitPctInt === 'number' && isFinite(explicitPctInt))
            ? Math.max(0, Math.min(100, Math.round(explicitPctInt)))
            : Math.round(clampedPct * 100);

        if (isPriceLoading || currentRealPrice === null) {
            updateTradePercentSliderUI(targetPctInt);
            return;
        }
        const effPrice = getEffectivePrice() || currentRealPrice;
        if (clampedPct <= 0) {
            sharesInput.value = 0;
        } else if (tradeMode === 'BUY') {
            const buyingPower = getAvailableBuyingPowerNative(currentTicker);
            const maxBuy = maxAffordableShares(currentTicker, buyingPower, effPrice);
            sharesInput.value = clampedPct >= 1 ? maxBuy : Math.floor(maxBuy * clampedPct);
        } else {
            const holding = state.holdings[currentTicker]?.shares || 0;
            // 🔢 賣出 100% 時直接帶入完整持股數（含小數），避免分割/合股後的零股尾數因無條件捨去而永遠賣不掉；
            // 部分比例（如 50%）維持無條件捨去，避免湊出難以辨識的細碎小數股數
            sharesInput.value = clampedPct >= 1 ? holding : Math.floor(holding * clampedPct);
        }
        // ✨ 由使用者手動輸入自訂百分比（如「15%」）換算而來時，播放「X% → 股數」的轉換動畫
        if (animateConvert) {
            sharesInput.classList.remove('shares-pct-convert');
            void sharesInput.offsetWidth; // 強制 reflow，讓動畫可以重新觸發
            sharesInput.classList.add('shares-pct-convert');
            sharesInput.addEventListener('animationend', function handler() {
                sharesInput.classList.remove('shares-pct-convert');
                sharesInput.removeEventListener('animationend', handler);
            });
        }
        pctSliderExplicitVal = targetPctInt;
        updateTradePercentSliderUI(targetPctInt);
        validateSharesInput();
        pctSliderExplicitVal = null;
    }
    
    // ============================================================
    // 💸 多市場手續費 / 稅 / 交割設定 (Per-Market Fee, Tax & Settlement Profiles)
    // 以「幣別」為單位分別儲存設定（台股 TWD、美股 USD、港股 HKD…），可一鍵套用券商預設規則。
    // 券商費率為整理自公開資料的參考值，優惠常有期限與條件，請以券商官網為準。
    // ============================================================
    const FEE_PROFILE_KEY = 'SETTING_FEE_PROFILES';
    const FEE_MARKETS = [
        { cur: 'TWD', name: '台股 (TWD)', settle: 2 },
        { cur: 'USD', name: '美股 (USD)', settle: 1 },
        { cur: 'HKD', name: '港股 (HKD)', settle: 2 },
        { cur: 'JPY', name: '日股 (JPY)', settle: 2 },
        { cur: 'CNY', name: '中國 A 股 (CNY)', settle: 1 },
        { cur: 'KRW', name: '韓股 (KRW)', settle: 2 },
        { cur: 'GBP', name: '英股 (GBP)', settle: 2 },
    ];
    // 欄位：rate=官方牌告費率%、disc=折數(10=不打折)、min=單筆低消、odd=零股低消(台股)、ps={rate,min,maxPct}=按股數計費、tax=賣出稅%、buyTax=買進稅%
    const tw = (id, name, disc, min, odd, note) => ({ id, name, rate: 0.1425, disc, min, odd: odd || 0, tax: 0.3, buyTax: 0, note: note || '' });
    const BROKER_PRESETS = {
        TWD: [
            { group: '台灣券商（電子下單，參考值）', items: [
                tw('tw-list', '牌告價（10 折）', 10, 20, 1),
                tw('tw-skis', '新光證券', 2.8, 20, 1, '新戶專案另有 12 個月內 100 萬免手續費等優惠'),
                tw('tw-fubon', '富邦證券', 1.8, 20, 1, '新戶優惠價至 2026/12/31；一般約 4~6 折'),
                tw('tw-sinopac', '永豐金證券（大戶投）', 2, 1, 1),
                tw('tw-cathay', '國泰證券', 2.8, 1, 1),
                tw('tw-pocket', '口袋證券', 2.8, 1, 1),
                tw('tw-yuanta', '元大證券', 5.5, 20, 1, '約 5~6 折，依管道與方案不同'),
                tw('tw-kgi', '凱基證券', 6, 20, 1),
                tw('tw-capital', '群益金鼎證券', 6.25, 20, 0, '約 6~6.5 折'),
                tw('tw-ctbc', '中國信託證券', 6, 20, 0),
                tw('tw-uni', '統一證券', 6, 20, 1, 'UMONEY 專案約 2.5 折、低消 1 元'),
                tw('tw-taishin', '台新證券', 3, 20, 5),
                tw('tw-fugle', 'Fugle 富果', 6.5, 20, 1),
                tw('tw-hnsec', '華南永昌證券', 6.5, 20, 1),
                tw('tw-concord', '康和證券', 6.5, 20, 0, '網路專案約 2.5 折、低消 1 元'),
                tw('tw-bot', '台灣銀行／土地銀行證券', 3.5, 20, 0),
                tw('tw-tcb', '台灣企銀證券', 5.6, 20, 0),
                tw('tw-masterlink', '國票證券', 2.8, 20, 0),
                tw('tw-dachang', '大昌證券', 3, 15, 0),
                tw('tw-hungyuan', '宏遠證券', 2.8, 20, 1),
                tw('tw-jinjin', '日進證券', 2.8, 20, 0),
                tw('tw-gaoqiao', '高橋／富隆證券', 6.5, 20, 0),
                tw('tw-benya', '犇亞／新百王證券', 2.5, 20, 0, '約 1.68~3 折'),
            ]},
        ],
        USD: [
            { group: '台灣券商複委託（美股）', items: [
                { id: 'us-sub-list', name: '複委託牌告價', rate: 0.5, disc: 10, min: 35, tax: 0, buyTax: 0, note: '各家牌告約 0.5%~1%，低消約 US$35~39.9' },
                { id: 'us-sub-cathay', name: '國泰證券 複委託', rate: 0.08, disc: 10, min: 0, tax: 0, buyTax: 0, note: 'ETF 另有每筆固定 US$3 方案' },
                { id: 'us-sub-fubon', name: '富邦證券 複委託', rate: 0.06, disc: 10, min: 0, tax: 0, buyTax: 0, note: '優惠價，原約 0.25%' },
                { id: 'us-sub-sinopac', name: '永豐金證券 複委託', rate: 0.08, disc: 10, min: 0, tax: 0, buyTax: 0, note: '優惠有月成交額度限制（約 US$5 萬），原約 0.5~1%' },
                { id: 'us-sub-yuanta', name: '元大證券 複委託', rate: 0.1, disc: 10, min: 0, tax: 0, buyTax: 0, note: '部分方案低消約 US$1' },
                { id: 'us-sub-kgi', name: '凱基證券 複委託', rate: 0.1, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-sub-capital', name: '群益金鼎證券 複委託', rate: 0.08, disc: 10, min: 0, tax: 0, buyTax: 0 },
            ]},
            { group: '海外券商（美股）', items: [
                { id: 'us-ibkr-lite', name: 'IBKR Lite（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-ibkr-fixed', name: 'IBKR Pro 固定費率', rate: 0, disc: 10, min: 0, ps: { rate: 0.005, min: 1, maxPct: 1 }, tax: 0, buyTax: 0, note: '每股 US$0.005、低消 US$1、上限 1%；另有交易所/監管費未計入' },
                { id: 'us-ibkr-tiered', name: 'IBKR Pro 階梯費率', rate: 0, disc: 10, min: 0, ps: { rate: 0.0035, min: 0.35, maxPct: 1 }, tax: 0, buyTax: 0, note: '起始級距；月成交量大會更低，另有交易所/監管費未計入' },
                { id: 'us-schwab', name: 'Charles Schwab（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-fidelity', name: 'Fidelity（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-firstrade', name: 'Firstrade（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-webull', name: 'Webull（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0 },
                { id: 'us-moomoo', name: 'moomoo（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0, note: '平台使用費等另計' },
                { id: 'us-etoro', name: 'eToro（免佣）', rate: 0, disc: 10, min: 0, tax: 0, buyTax: 0, note: '匯兌等其他費用另計' },
            ]},
        ],
        HKD: [{ group: '海外券商（港股）', items: [
            { id: 'hk-ibkr', name: 'IBKR 固定費率', rate: 0.08, disc: 10, min: 18, tax: 0.1, buyTax: 0.1, note: '稅率為港股印花稅 0.1%（買賣雙邊）；其他規費未計入' },
        ]}],
        JPY: [{ group: '海外券商（日股）', items: [
            { id: 'jp-ibkr', name: 'IBKR 固定費率', rate: 0.08, disc: 10, min: 80, tax: 0, buyTax: 0, note: '各資料來源低消略有差異，請自行確認' },
        ]}],
        GBP: [{ group: '海外券商（英股）', items: [
            { id: 'uk-ibkr', name: 'IBKR 固定費率', rate: 0.05, disc: 10, min: 1, tax: 0, buyTax: 0.5, note: '買進另有 0.5% 英國印花稅' },
        ]}],
        KRW: [{ group: '海外券商（韓股）', items: [
            { id: 'kr-ibkr', name: 'IBKR', rate: 0.06, disc: 10, min: 0, tax: 0, buyTax: 0, note: '約 0.06%；韓國賣出證券交易稅未預設，請自行於「賣出稅率」填入' },
        ]}],
        CNY: [],
    };
    function _presetByIdAll(cur, id) {
        for (const g of (BROKER_PRESETS[cur] || [])) { const f = g.items.find(x => x.id === id); if (f) return f; }
        return null;
    }
    function defaultFeeProfile(cur) {
        const m = FEE_MARKETS.find(x => x.cur === cur);
        // 預設維持舊版行為：手續費 0.1425%、無折扣、無低消；台股賣出證交稅 0.3%
        return { broker: 'custom', rate: 0.1425, disc: 10, min: 0, odd: 0, ps: null, tax: cur === 'TWD' ? 0.3 : 0, buyTax: 0, settle: m ? m.settle : 0 };
    }
    let feeProfiles = (function () {
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(FEE_PROFILE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
        const out = {};
        FEE_MARKETS.forEach(m => { out[m.cur] = Object.assign(defaultFeeProfile(m.cur), saved[m.cur] || {}); });
        return out;
    })();
    function saveFeeProfiles() { try { localStorage.setItem(FEE_PROFILE_KEY, JSON.stringify(feeProfiles)); } catch (e) {} }
    function getFeeProfile(cur) { return feeProfiles[cur] || (feeProfiles[cur] = defaultFeeProfile(cur)); }
    function getFeeProfileForTicker(ticker) { return getFeeProfile(getCurrencyForTicker(ticker)); }

    // 💰 單筆交易費用（以標的原生幣別計）：amount=成交金額、shares=股數、side='BUY'|'SELL'
    // 買進時的買進稅（如港股/英股印花稅）併入 fee；賣出時 fee 與 tax 分開。
    function costsFromProfile(cur, p, amount, shares, side) {
        let fee;
        if (p.ps && p.ps.rate > 0) {
            fee = shares * p.ps.rate;
            if (p.ps.min > 0) fee = Math.max(fee, p.ps.min);
            if (p.ps.maxPct > 0) fee = Math.min(fee, amount * p.ps.maxPct / 100);
        } else {
            fee = amount * (p.rate || 0) / 100 * ((p.disc > 0 ? p.disc : 10) / 10);
            const isOdd = cur === 'TWD' && shares < 1000 && p.odd > 0;
            const minF = isOdd ? p.odd : (p.min || 0);
            if (amount > 0 && fee < minF) fee = minF;
        }
        let tax = side === 'SELL' ? amount * (p.tax || 0) / 100 : 0;
        const buyTax = side === 'BUY' ? amount * (p.buyTax || 0) / 100 : 0;
        if (cur === 'TWD') { fee = Math.floor(fee); tax = Math.floor(tax); } // 台股實務手續費與證交稅皆無條件捨去至整數
        return { fee: fee + buyTax, tax };
    }
    function computeTradeCosts(ticker, amount, shares, side) {
        const cur = getCurrencyForTicker(ticker);
        return costsFromProfile(cur, getFeeProfile(cur), amount, shares, side);
    }
    // 📊 有效費率（供未實現損益、損益兩平價等「比例式」估算使用）：以賣出 shares 股、單價 price 計算
    function getMarketFeeConfig(ticker, shares, price) {
        const p = getFeeProfileForTicker(ticker);
        if (shares > 0 && price > 0) {
            const amt = shares * price, c = computeTradeCosts(ticker, amt, shares, 'SELL');
            return { feeRate: c.fee / amt, taxRate: c.tax / amt, secFeeRate: 0 };
        }
        const pct = p.ps && p.ps.rate > 0 ? 0 : (p.rate || 0) / 100 * ((p.disc > 0 ? p.disc : 10) / 10);
        return { feeRate: pct, taxRate: (p.tax || 0) / 100, secFeeRate: 0 };
    }
    // 買進時最多可買股數（含低消、每股費用等）：先用比例估算，再逐步下修至總成本不超過購買力
    function maxAffordableShares(ticker, buyingPower, price) {
        if (!(price > 0) || !(buyingPower > 0)) return 0;
        let n = Math.floor(buyingPower / (price * (1 + getMarketFeeConfig(ticker).feeRate + (getFeeProfileForTicker(ticker).buyTax || 0) / 100)));
        const cost = k => { const a = k * price; return a + computeTradeCosts(ticker, a, k, 'BUY').fee; };
        let guard = 0;
        while (n > 0 && cost(n) > buyingPower + 1e-9 && guard++ < 5000) n--;
        return Math.max(0, n);
    }

    // ---------- 交割（T+N / 立即交割） ----------
    function _feeNowMs() { return (typeof drillActive !== 'undefined' && drillActive && drillMeta && drillMeta.simTime) ? drillMeta.simTime.getTime() : Date.now(); }
    function addBusinessDays(ts, n) {
        const d = new Date(ts); let left = n;
        while (left > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) left--; }
        return d.getTime();
    }
    function computeSettleAt(ticker, ts) {
        const days = getFeeProfileForTicker(ticker).settle || 0;
        return days > 0 ? addBusinessDays(ts, days) : ts;
    }
    // 尚未交割入帳的賣出款項（以該幣別計）：這些金額已在餘額中，但交割日前不可用於買進
    function getPendingSettlement(cur) {
        const now = _feeNowMs(); let sum = 0;
        for (let i = 0; i < state.ledger.length; i++) {
            const r = state.ledger[i];
            if (r.action !== 'SELL' || !r.settleAt || r.settleAt <= now) continue;
            if (r.timestamp > now) continue;
            const recBase = r.baseCurrency || 'TWD';
            if (!r.walletCurrency) {
                if (cur === recBase) sum += r.total;
            } else if (r.walletCurrency === cur) {
                sum += (r.walletCreditNative || 0);
            }
        }
        return sum;
    }
    // 尚未交割扣款的買進款項：內部帳務已先扣掉（保留為已凍結的購買力），但「帳戶餘額」要到交割日才會真的減少
    function getPendingBuyPayable(cur) {
        const now = _feeNowMs(); let sum = 0;
        for (let i = 0; i < state.ledger.length; i++) {
            const r = state.ledger[i];
            if (r.action !== 'BUY' || !r.settleAt || r.settleAt <= now || r.timestamp > now) continue;
            const recBase = r.baseCurrency || 'TWD';
            if (r.walletCurrency) {
                if (cur === recBase) sum += (r.cashSpendBase !== undefined ? r.cashSpendBase : (r.cashSpendTWD || 0));
                if (r.walletCurrency === cur) sum += (r.walletSpendNative || 0);
            } else if (cur === recBase) {
                sum += (r.total || 0);
            }
        }
        return sum;
    }
    // 帳戶餘額（依交割日計）：買進款項交割日才扣、賣出款項交割日才入帳；可用餘額則已同時扣掉待付款
    function getSettledBalance(cur) { return getCurrencyBalance(cur) + getPendingBuyPayable(cur) - getPendingSettlement(cur); }
    function getAvailableCurrencyBalance(cur) { return Math.max(0, getCurrencyBalance(cur) - getPendingSettlement(cur)); }

    // ---------- 費率工作室（獨立頁面）介面 ----------
    let feeUiMarket = 'TWD';
    const FEE_FLAGS = { TWD: '🇹🇼', USD: '🇺🇸', HKD: '🇭🇰', JPY: '🇯🇵', CNY: '', KRW: '🇰🇷', GBP: '🇬🇧' };
    const FEE_SIM_DEFAULTS = { TWD: [100, 1000], USD: [200, 10], HKD: [300, 100], JPY: [3000, 100], CNY: [20, 100], KRW: [70000, 10], GBP: [30, 100] };
    const feeSimState = {};
    function feeUiEl(id) { return document.getElementById(id); }
    function fmtFeeMoney(cur, n) { const d = (cur === 'TWD' || cur === 'JPY' || cur === 'KRW') ? 0 : 2; return (n || 0).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }); }
    function presetToProfile(pr, settle) { return { rate: pr.rate, disc: pr.disc, min: pr.min || 0, odd: pr.odd || 0, ps: pr.ps || null, tax: pr.tax || 0, buyTax: pr.buyTax || 0, settle }; }
    function feeEffPct(p) { return (p.rate || 0) * ((p.disc > 0 ? p.disc : 10) / 10); }
    function feeBrokerName(cur, p) { const pr = _presetByIdAll(cur, p.broker); return pr ? pr.name : '自訂規則'; }
    function feeBrokerTag(it) {
        if (it.ps) return '按股計';
        if (!it.rate) return '免佣';
        return it.disc < 10 ? `${it.disc}折` : `${it.rate}%`;
    }
    function feeSettleLabel(d) { return d > 0 ? `T+${d}` : '立即'; }
    function updateFeeSummary() {
        const el = feeUiEl('fee-summary-line'); if (!el) return;
        el.innerText = ['TWD', 'USD'].map(c => { const p = getFeeProfile(c); return `${FEE_FLAGS[c]} ${feeBrokerName(c, p)}・${feeSettleLabel(p.settle)}`; }).join('　');
    }
    function renderFeeTabs() {
        feeUiEl('fx-tabs').innerHTML = FEE_MARKETS.map((m, idx) => {
            const p = getFeeProfile(m.cur), psOn = !!(p.ps && p.ps.rate > 0);
            return `<button class="fx-tab ${m.cur === feeUiMarket ? 'active' : ''}" data-cur="${m.cur}"><div class="t1">${FEE_FLAGS[m.cur]} ${m.name.replace(/ \(.*\)/, '')}</div><div class="t2">${psOn ? '按股計費' : feeEffPct(p).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%'}・${feeSettleLabel(p.settle)}</div></button>` + (idx < FEE_MARKETS.length - 1 ? '<div class="glow-line glow-line-v"></div>' : '');
        }).join('');
    }
    function renderFeeHero() {
        const cur = feeUiMarket, p = getFeeProfile(cur), pr = _presetByIdAll(cur, p.broker), psOn = !!(p.ps && p.ps.rate > 0);
        const big = psOn ? `${p.ps.rate}<small>/股</small>` : `${feeEffPct(p).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') || '0'}<small>%</small>`;
        const cap = psOn ? `低消 ${p.ps.min}${p.ps.maxPct > 0 ? `・上限 ${p.ps.maxPct}%` : ''}` : (p.disc < 10 ? `牌告 ${p.rate}% × ${p.disc} 折` : (p.rate === 0 ? '免佣' : '牌告費率，無折扣'));
        const chips = [];
        if (!psOn) chips.push(`<span class="fx-chip">單筆低消<b>${fmtFeeMoney(cur, p.min)}</b></span>`);
        if (!psOn && cur === 'TWD' && p.odd > 0) chips.push(`<span class="fx-chip">零股低消<b>${fmtFeeMoney(cur, p.odd)}</b></span>`);
        chips.push(`<span class="fx-chip">賣出稅<b>${p.tax || 0}%</b></span>`);
        if (p.buyTax > 0) chips.push(`<span class="fx-chip">買進稅<b>${p.buyTax}%</b></span>`);
        chips.push(`<span class="fx-chip">交割<b>${p.settle > 0 ? 'T+' + p.settle : '立即'}</b></span>`);
        feeUiEl('fx-hero').innerHTML = `<div class="fx-hero-top"><div><div class="fx-hero-label">${FEE_FLAGS[cur]} ${FEE_MARKETS.find(m => m.cur === cur).name}・目前套用</div><div class="fx-hero-broker">${feeBrokerName(cur, p)}</div></div><div><div class="fx-big">${big}</div><div class="fx-big-cap">${cap}</div></div></div><div class="fx-chips">${chips.join('')}</div>${pr && pr.note ? `<div class="fx-hero-note"><i class="fa-solid fa-circle-info"></i> ${pr.note}</div>` : ''}`;
    }
    function renderBrokerGrid() {
        const cur = feeUiMarket, p = getFeeProfile(cur), q = (feeUiEl('fx-broker-search').value || '').trim().toLowerCase();
        const groups = BROKER_PRESETS[cur] || [];
        let html = `<div><div class="fx-chips-wrap"><div class="fx-broker ${p.broker === 'custom' || !_presetByIdAll(cur, p.broker) ? 'active' : ''}" data-id="custom"><i class="fa-solid fa-pen"></i> 自訂</div></div></div>`;
        groups.forEach(g => {
            const items = g.items.filter(it => !q || it.name.toLowerCase().includes(q));
            if (!items.length) return;
            html += `<div><div class="fx-group-title">${g.group}</div><div class="fx-chips-wrap">${items.map(it => `<div class="fx-broker ${p.broker === it.id ? 'active' : ''}" data-id="${it.id}">${it.name}<span class="tag">${feeBrokerTag(it)}</span></div>`).join('')}</div></div>`;
        });
        if (!groups.length) html += `<div style="font-size:12px; color:#777;">此市場尚無券商預設，請於下方「手動微調」自行填寫。</div>`;
        feeUiEl('fx-broker-grid').innerHTML = html;
    }
    function renderFeeSim() {
        const cur = feeUiMarket, st = feeSimState[cur] || (feeSimState[cur] = { price: FEE_SIM_DEFAULTS[cur][0], shares: FEE_SIM_DEFAULTS[cur][1] });
        const pe = feeUiEl('fx-sim-price'), se = feeUiEl('fx-sim-shares');
        if (document.activeElement !== pe) pe.value = st.price;
        if (document.activeElement !== se) se.value = st.shares;
        const amt = st.price * st.shares, p = getFeeProfile(cur);
        const b = costsFromProfile(cur, p, amt, st.shares, 'BUY'), sl = costsFromProfile(cur, p, amt, st.shares, 'SELL');
        feeUiEl('fx-sim-result').innerHTML =
            `<div class="fx-sim-box"><div class="h">買進</div>成交金額<span class="v">${fmtFeeMoney(cur, amt)}</span><br>手續費<span class="v">${fmtFeeMoney(cur, b.fee)}</span><br>合計付出<span class="v">${fmtFeeMoney(cur, amt + b.fee)}</span></div>` +
            `<div class="fx-sim-box"><div class="h">賣出</div>成交金額<span class="v">${fmtFeeMoney(cur, amt)}</span><br>手續費＋稅<span class="v">${fmtFeeMoney(cur, sl.fee + sl.tax)}</span><br>實收<span class="v">${fmtFeeMoney(cur, amt - sl.fee - sl.tax)}</span></div>`;
        const list = [{ id: 'cur', name: '目前設定', prof: p, current: true }];
        (BROKER_PRESETS[cur] || []).forEach(g => g.items.forEach(it => list.push({ id: it.id, name: it.name, prof: presetToProfile(it, p.settle), current: p.broker === it.id })));
        const rows = list.map(x => { const bb = costsFromProfile(cur, x.prof, amt, st.shares, 'BUY'), ss = costsFromProfile(cur, x.prof, amt, st.shares, 'SELL'); return Object.assign({}, x, { total: bb.fee + ss.fee + ss.tax }); });
        const ranked = rows.filter(r => r.id !== 'cur').sort((a, b) => a.total - b.total);
        const max = Math.max(1e-9, ...ranked.map(r => r.total), rows[0].total);
        const mk = (r, best) => `<div class="fx-rank-row ${r.current && r.id !== 'cur' ? 'active' : ''} ${best ? 'best' : ''}" data-id="${r.id}"><div class="bar" style="width:${Math.max(2, r.total / max * 100)}%"></div><span class="nm">${r.name}</span><span>${fmtFeeMoney(cur, r.total)}</span></div>`;
        feeUiEl('fx-rank').innerHTML = mk(rows[0], false).replace('data-id="cur"', 'data-id="cur" style="cursor:default; border:1px dashed rgba(255,255,255,0.25);"') + ranked.map((r, i) => mk(r, i === 0)).join('');
    }
    function renderFeeSettle() {
        const cur = feeUiMarket, p = getFeeProfile(cur), d = p.settle || 0;
        feeUiEl('fx-seg').querySelectorAll('button').forEach(b => b.classList.toggle('active', parseInt(b.dataset.days, 10) === d));
        const now = Date.now();
        const fmt = t => { const x = new Date(t); return `${x.getMonth() + 1}/${x.getDate()}（${'日一二三四五六'[x.getDay()]}）`; };
        const tl = feeUiEl('fx-timeline');
        if (d <= 0) {
            tl.className = 'fx-tl instant';
            tl.style.removeProperty('--tot');
            tl.innerHTML = `<div class="fx-tl-line"></div><div class="fx-tl-node start" style="left:0"></div><div class="fx-tl-node end" style="left:100%"></div><div class="fx-tl-lbl edge first" style="left:0"><b>${fmt(now)}</b>賣出成交</div><div class="fx-tl-lbl edge last" style="left:100%"><b>同時</b>款項立即可用</div>`;
        } else {
            const seg = 1.4, trvT = d * seg, tot = trvT + 1.0, trvN = trvT / tot * 100;
            tl.className = 'fx-tl';
            tl.style.setProperty('--tot', tot + 's');
            let h = `<style>@keyframes fx-wave{0%{-webkit-mask-position:130% 0;mask-position:130% 0}${trvN.toFixed(1)}%{-webkit-mask-position:-30% 0;mask-position:-30% 0}100%{-webkit-mask-position:-30% 0;mask-position:-30% 0}}</style><div class="fx-tl-line"></div><div class="fx-tl-line hot"></div>`;
            for (let i = 0; i <= d; i++) {
                const left = (i / d * 100) + '%', t = addBusinessDays(now, i);
                if (i === 0) h += `<div class="fx-tl-node start" style="left:${left}"></div><div class="fx-tl-lbl edge first" style="left:${left}"><b>${fmt(t)}</b>賣出成交</div>`;
                else if (i === d) h += `<div class="fx-tl-node end" style="left:${left}"></div><div class="fx-tl-lbl edge last" style="left:${left}"><b>${fmt(t)}</b>款項入帳、可再買進</div>`;
                else h += `<div class="fx-tl-node mid" style="left:${left}; --dl:${(((i / d + 0.3) / 1.6) * trvT).toFixed(2)}s"></div><div class="fx-tl-lbl" style="left:${left}"><b>${fmt(t)}</b>T+${i}</div>`;
            }
            tl.innerHTML = h;
        }
        const now2 = _feeNowMs(), pend = state.ledger.filter(r => (r.action === 'SELL' || r.action === 'BUY') && r.settleAt && r.settleAt > now2 && r.timestamp <= now2);
        feeUiEl('fx-pending').innerHTML = pend.length ? pend.slice(0, 20).map(r => { const buy = r.action === 'BUY', recBase = r.baseCurrency || 'TWD', c = r.walletCurrency || recBase, cashSpend = r.cashSpendBase !== undefined ? r.cashSpendBase : (r.cashSpendTWD || 0), amt = buy ? (r.walletCurrency ? (r.walletSpendNative || 0) + cashSpend / (r.rate || 1) : r.total) : (r.walletCurrency ? (r.walletCreditNative || 0) : r.total); return `<div class="fx-pending-row"><span>${r.ticker}　${fmt(r.settleAt)} ${buy ? '扣款' : '入帳'}</span><span>${buy ? '−' : '+'}${c} ${fmtFeeMoney(c, amt)}</span></div>`; }).join('') : '目前沒有待交割款項';
    }
    function refreshFeeSettingsUI() {
        if (!feeUiEl('fx-tabs')) return;
        const p = getFeeProfile(feeUiMarket), cur = feeUiMarket, psOn = !!(p.ps && p.ps.rate > 0);
        // 微調欄位
        feeUiEl('fee-list-rate').value = p.rate; feeUiEl('fee-discount').value = p.disc; feeUiEl('fee-min').value = p.min;
        feeUiEl('fee-odd-min').value = p.odd || 0; feeUiEl('fee-tax').value = p.tax; feeUiEl('fee-buytax').value = p.buyTax || 0;
        feeUiEl('fee-pershare-on').checked = psOn;
        feeUiEl('fee-ps-rate').value = psOn ? p.ps.rate : 0.005; feeUiEl('fee-ps-min').value = psOn ? p.ps.min : 1; feeUiEl('fee-ps-max').value = psOn ? p.ps.maxPct : 1;
        applyFeeFieldVisibility(p);
        const pr = _presetByIdAll(cur, p.broker);
        feeUiEl('fee-note').innerText = (pr && pr.note ? `【${pr.name}】${pr.note}\n` : '') + '券商費率為整理自各券商官網／公開資料的「參考值」，優惠常有期限、條件與帳戶等級差異，實際請以券商公告為準。\nT+N 以「營業日」估算（略過週末，未計各國假日）；買進款項於交割日才會從帳戶餘額扣除（但購買力會先凍結）；賣出款項於交割日前列為「待入帳」，不可用於買進。';
        renderFeeTabs(); renderFeeHero(); renderBrokerGrid(); renderFeeSim(); renderFeeSettle(); updateFeeSummary();
    }
    function applyFeeFieldVisibility(p) {
        const psOn = !!(p.ps && p.ps.rate > 0);
        feeUiEl('fee-odd-row').style.display = feeUiMarket === 'TWD' && !psOn ? '' : 'none';
        ['fee-ps-rate-row', 'fee-ps-min-row', 'fee-ps-max-row'].forEach(id => feeUiEl(id).style.display = psOn ? '' : 'none');
        ['fee-list-rate', 'fee-discount', 'fee-min'].forEach(id => feeUiEl(id).closest('.setting-item').style.display = psOn ? 'none' : '');
        feeUiEl('fee-effective-rate').innerText = psOn ? '' : `實際費率 ≈ ${feeEffPct(p).toFixed(4)}%`;
    }
    function refreshAfterFeeChange() {
        saveFeeProfiles();
        try { if (typeof validateSharesInput === 'function') validateSharesInput(); } catch (e) {}
        try { if (typeof updateAllViews === 'function') updateAllViews(); } catch (e) {}
    }
    function applyBrokerPreset(id) {
        const p = getFeeProfile(feeUiMarket);
        if (id === 'custom') { p.broker = 'custom'; }
        else {
            const pr = _presetByIdAll(feeUiMarket, id); if (!pr) return;
            Object.assign(p, presetToProfile(pr, p.settle)); p.broker = id; // 交割日屬市場慣例，保留使用者目前設定
        }
        refreshFeeSettingsUI(); refreshAfterFeeChange();
    }
    function readFeeNum(id, fallback) { const v = parseFloat(feeUiEl(id).value); return isNaN(v) || v < 0 ? fallback : v; }
    function onFeeFieldEdited() {
        const p = getFeeProfile(feeUiMarket);
        p.broker = 'custom';
        p.rate = readFeeNum('fee-list-rate', p.rate); p.disc = readFeeNum('fee-discount', p.disc) || 10; p.min = readFeeNum('fee-min', p.min);
        p.odd = readFeeNum('fee-odd-min', p.odd || 0); p.tax = readFeeNum('fee-tax', p.tax); p.buyTax = readFeeNum('fee-buytax', p.buyTax || 0);
        p.ps = feeUiEl('fee-pershare-on').checked ? { rate: readFeeNum('fee-ps-rate', 0.005), min: readFeeNum('fee-ps-min', 0), maxPct: readFeeNum('fee-ps-max', 0) } : null;
        applyFeeFieldVisibility(p);
        renderFeeTabs(); renderFeeHero(); renderBrokerGrid(); renderFeeSim(); updateFeeSummary();
        refreshAfterFeeChange();
    }
    function initFeeSettingsUI() {
        const tabs = feeUiEl('fx-tabs'); if (!tabs || tabs.dataset.ready) return; tabs.dataset.ready = '1';
        tabs.addEventListener('click', e => { const b = e.target.closest('.fx-tab'); if (!b) return; feeUiMarket = b.dataset.cur; feeUiEl('fx-broker-search').value = ''; refreshFeeSettingsUI(); });
        feeUiEl('fx-broker-grid').addEventListener('click', e => { const b = e.target.closest('.fx-broker'); if (b) applyBrokerPreset(b.dataset.id); });
        feeUiEl('fx-rank').addEventListener('click', e => { const r = e.target.closest('.fx-rank-row'); if (r && r.dataset.id !== 'cur') applyBrokerPreset(r.dataset.id); });
        feeUiEl('fx-broker-search').addEventListener('input', renderBrokerGrid);
        feeUiEl('fx-seg').addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            getFeeProfile(feeUiMarket).settle = parseInt(b.dataset.days, 10) || 0;
            refreshFeeSettingsUI(); refreshAfterFeeChange();
        });
        ['fx-sim-price', 'fx-sim-shares'].forEach(id => {
            const h = () => {
                const st = feeSimState[feeUiMarket] || (feeSimState[feeUiMarket] = { price: FEE_SIM_DEFAULTS[feeUiMarket][0], shares: FEE_SIM_DEFAULTS[feeUiMarket][1] });
                const pv = parseFloat(feeUiEl('fx-sim-price').value), sv = parseFloat(feeUiEl('fx-sim-shares').value);
                if (pv > 0) st.price = pv; if (sv > 0) st.shares = sv; renderFeeSim();
            };
            feeUiEl(id).addEventListener('input', h); feeUiEl(id).addEventListener('change', h);
        });
        ['fee-list-rate', 'fee-discount', 'fee-min', 'fee-odd-min', 'fee-tax', 'fee-buytax', 'fee-ps-rate', 'fee-ps-min', 'fee-ps-max'].forEach(id => {
            feeUiEl(id).addEventListener('input', onFeeFieldEdited); feeUiEl(id).addEventListener('change', onFeeFieldEdited);
        });
        feeUiEl('fee-pershare-on').addEventListener('change', () => { onFeeFieldEdited(); refreshFeeSettingsUI(); });
        refreshFeeSettingsUI();
    }

    function validateSharesInput() {
        // 👁️ 支援直接輸入自訂百分比（例如「15%」），自動換算為對應股數
        const rawVal = sharesInput.value.trim();
        if (rawVal.length > 1 && rawVal.endsWith('%')) {
            const pctNum = parseFloat(rawVal.slice(0, -1));
            if (!isNaN(pctNum) && pctNum >= 0 && !isPriceLoading && currentRealPrice !== null) {
                applyPercentShares(pctNum / 100, true, Math.round(pctNum));
                return;
            }
        }

        if (isPriceLoading || currentRealPrice === null) { document.getElementById("exec-trade-btn").disabled = true; return; }
        let s = parseFloat(sharesInput.value) || 0;
        const effPrice = getEffectivePrice();
        const buyingPower = getAvailableBuyingPowerNative(currentTicker);
        const maxBuy = maxAffordableShares(currentTicker, buyingPower, effPrice || currentRealPrice);
        const holding = state.holdings[currentTicker]?.shares || 0;
        document.getElementById("holding-shares-display").innerText = holding.toLocaleString();

        // 💰 錢包可用餘額：僅保留左側錢包圖示與靠左數值（不顯示「現金可用／外幣錢包可用」文字）
        const walletIndicatorVal = document.getElementById("wallet-balance-indicator-val");
        if (walletIndicatorVal) {
            const baseCur = getBaseCurrency();
            const curr = getCurrencyForTicker(currentTicker);
            if (curr === baseCur) {
                const pendBase = getPendingSettlement(baseCur), payBase = getPendingBuyPayable(baseCur);
                walletIndicatorVal.innerText = `${baseCur} ${Math.floor(state.cash - pendBase).toLocaleString()}` + ((pendBase > 0.5 || payBase > 0.5) ? `（${payBase > 0.5 ? '待付款 ' + Math.floor(payBase).toLocaleString() : ''}${payBase > 0.5 && pendBase > 0.5 ? '、' : ''}${pendBase > 0.5 ? '待入帳 ' + Math.floor(pendBase).toLocaleString() : ''}）` : '');
            } else {
                const pendF = getPendingSettlement(curr), payF = getPendingBuyPayable(curr), _f = (n) => n.toLocaleString(undefined, {maximumFractionDigits:2});
                walletIndicatorVal.innerText = `${curr} ${_f(getAvailableCurrencyBalance(curr))}` + ((pendF > 0.005 || payF > 0.005) ? `（${payF > 0.005 ? '待付款 ' + _f(payF) : ''}${payF > 0.005 && pendF > 0.005 ? '、' : ''}${pendF > 0.005 ? '待入帳 ' + _f(pendF) : ''}）` : '');
            }
        }

        const curOrderMode = (typeof orderMode !== 'undefined') ? orderMode : 'LIMIT';
        const priceInputsValid = (typeof areOrderPricesValid === 'function')
            ? areOrderPricesValid()
            : ((curOrderMode === 'MARKET') || (effPrice !== null && effPrice > 0));
        if (tradeMode === 'BUY') {
            document.getElementById('limit-label').innerText = '上限'; document.getElementById('max-buy-display').innerText = maxBuy.toLocaleString();
            document.getElementById("exec-trade-btn").disabled = (s <= 0 || s > maxBuy || !priceInputsValid);
        } else {
            document.getElementById('limit-label').innerText = '上限'; document.getElementById('max-buy-display').innerText = holding.toLocaleString();
            document.getElementById("exec-trade-btn").disabled = (s <= 0 || s > holding || !priceInputsValid);
        }

        // 🎚️ 同步快速百分比拖曳條（拖曳或點擊設定當下保留精確目標百分比，手動輸入／加減股數時回推整數百分比）
        if (!isPctSliderDragging && pctSliderExplicitVal === null) {
            const maxRef = tradeMode === 'BUY' ? maxBuy : holding;
            const syncedPct = (maxRef > 0 && s > 0) ? Math.min(100, Math.round((s / maxRef) * 100)) : 0;
            updateTradePercentSliderUI(syncedPct);
        }

        recalculateOrder();
    }

    function recalculateOrder() {
        if (isPriceLoading || currentRealPrice === null) return;
        let s = parseFloat(sharesInput.value) || 0; const rate = getCurrencyMultiplier(currentTicker);
        const effPrice = getEffectivePrice() || currentRealPrice;
        const subtotal = s * effPrice * rate, _c = computeTradeCosts(currentTicker, s * effPrice, s, tradeMode);
        const fee = _c.fee * rate, tax = _c.tax * rate;
        document.getElementById("calc-subtotal").innerText = subtotal.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2});
        document.getElementById("calc-fee").innerText = fee.toFixed(2); document.getElementById("calc-tax").innerText = tax.toFixed(2);
        const total = tradeMode === 'BUY' ? (subtotal + fee) : (subtotal - fee - tax); const totalEl = document.getElementById("calc-total");
        document.getElementById("total-label").innerText = tradeMode === 'BUY' ? '預估總付出:' : '預估總收入:'; totalEl.innerText = total.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2});
    }

    // 🎚️ 快速百分比拖曳細線互動：
    // - 拖曳（位移 > 4px）：平滑連續調整 0%~100%（無小數點）
    // - 直接點擊（位移 ≤ 4px）：依點擊位置快速對齊至 0%／25%／50%／75%／100% 之一
    (function initTradePercentSlider() {
        const hit = document.getElementById('pct-slider-track-hit');
        const track = hit ? hit.querySelector('.pct-slider-track') : null;
        if (!hit || !track || hit.dataset.sliderBound) return;
        hit.dataset.sliderBound = '1';

        let activePointerId = null;
        let startX = 0;
        let movedAsDrag = false;
        let lastAppliedPct = -1;

        function getRatioFromClientX(clientX) {
            const rect = track.getBoundingClientRect();
            if (!rect.width) return 0;
            return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        }

        hit.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            activePointerId = e.pointerId;
            startX = e.clientX;
            movedAsDrag = false;
            lastAppliedPct = -1;
            try { hit.setPointerCapture(e.pointerId); } catch (err) {}
            e.preventDefault();
        });

        hit.addEventListener('pointermove', (e) => {
            if (activePointerId === null || e.pointerId !== activePointerId) return;
            if (!movedAsDrag && Math.abs(e.clientX - startX) > 4) {
                movedAsDrag = true;
                isPctSliderDragging = true;
                hit.classList.add('is-dragging');
            }
            if (!movedAsDrag) return;
            const pctInt = Math.round(getRatioFromClientX(e.clientX) * 100);
            if (pctInt !== lastAppliedPct) {
                lastAppliedPct = pctInt;
                applyPercentShares(pctInt / 100, false, pctInt);
            }
        });

        function finishPointer(e, cancelled) {
            if (activePointerId === null || e.pointerId !== activePointerId) return;
            const wasDrag = movedAsDrag;
            activePointerId = null;
            movedAsDrag = false;
            isPctSliderDragging = false;
            hit.classList.remove('is-dragging');
            try { if (hit.hasPointerCapture(e.pointerId)) hit.releasePointerCapture(e.pointerId); } catch (err) {}

            if (!cancelled && !wasDrag) {
                const ratio = getRatioFromClientX(e.clientX);
                const snappedPct = Math.round(ratio * 4) * 25; // 0, 25, 50, 75, 100
                applyPercentShares(snappedPct / 100, false, snappedPct);
            }
        }

        hit.addEventListener('pointerup', (e) => finishPointer(e, false));
        hit.addEventListener('pointercancel', (e) => finishPointer(e, true));

        hit.addEventListener('keydown', (e) => {
            const cur = parseInt(hit.getAttribute('aria-valuenow') || '0', 10) || 0;
            const step = e.shiftKey ? 25 : 5;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                e.preventDefault();
                const next = Math.min(100, cur + step);
                applyPercentShares(next / 100, false, next);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                e.preventDefault();
                const next = Math.max(0, cur - step);
                applyPercentShares(next / 100, false, next);
            }
        });
    })();
