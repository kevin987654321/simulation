// AcornTrade｜成就系統與娛樂中心分頁
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 🏆 成就系統：設定檔陣列 (Config Array)
    // 每個項目：{ id, tier, name, description, icon, condition(state, priceCache) }
    // condition 回傳 true 代表已達成；priceCache 傳入 globalPriceCache 供估算庫存市值
    // ============================================================
    function achv_getHoldingsValue(state, priceCache) {
        let val = 0;
        for (const t in state.holdings) {
            const h = state.holdings[t];
            const rate = getCurrencyMultiplier(t);
            const price = (priceCache && priceCache[t]) || h.avgPrice;
            val += h.shares * price * rate;
        }
        return val;
    }
    function achv_totalAssets(state, priceCache) { return state.cash + getWalletValueBase(state.wallet) + achv_getHoldingsValue(state, priceCache); }
    function achv_initCap(state) { return getInitialCapitalInBase(state); }
    function achv_ledgerValInBase(r, curBase) {
        const rBase = (r && r.baseCurrency) || 'TWD';
        return {
            total: convertAmount((r && r.total) || 0, rBase, curBase),
            fee: convertAmount((r && r.fee) || 0, rBase, curBase),
            realizedPnL: (r && typeof r.realizedPnL === 'number') ? convertAmount(r.realizedPnL, rBase, curBase) : null
        };
    }

    const ACHV_TIERS = [
        { key: 'bronze',   label: '銅',  icon: '<i class="fa-solid fa-star achv-star-bronze"></i>' },
        { key: 'silver',   label: '銀',  icon: '<i class="fa-solid fa-star achv-star-silver"></i>' },
        { key: 'gold',     label: '金',  icon: '<i class="fa-solid fa-star achv-star-gold"></i>' },
        { key: 'platinum', label: '白金', icon: '<span class="achv-platinum-wrapper"><i class="fa-solid fa-crown platinum-crown"></i></span>' },
    ];
    // 產生同一成就類別的四個級別（銅/銀/金/白金），thresholds 依序對應
    // metricFn(state, priceCache) 回傳「目前數值」，用來跟每一級的 threshold 比對是否達成，
    // 同時也提供給畫面計算進度條百分比（家族只顯示單一目標，故需要保留原始數值而非只有布林值）
    function achv_makeTiered(idPrefix, name, descFn, thresholds, metricFn, unit) {
        return ACHV_TIERS.map((tier, i) => ({
            id: `${idPrefix}_${tier.key}`,
            family: idPrefix,
            familyName: name,
            tierIndex: i,
            tier: tier.key,
            unit: unit || '',
            name: `${name}・${tier.label}`,
            description: descFn(thresholds[i], i),
            icon: tier.icon,
            threshold: thresholds[i],
            metricFn: metricFn,
            condition: (state, priceCache) => metricFn(state, priceCache) >= thresholds[i],
        }));
    }
    const HIDDEN_ICON = '<i class="fa-solid fa-gem diamond-gem"></i>';

    const achievementsConfig = [
        // 【資本巨獸】總資產（現金＋貨幣庫存＋持股估值）達初始本金倍數門檻
        ...achv_makeTiered('capital_beast', '資本巨獸',
            (th) => `總資產（現金＋庫存市值）達到初始本金的 ${th.toFixed(2)} 倍`,
            [1.20, 2.00, 5.00, 100.00],
            (state, priceCache) => achv_totalAssets(state, priceCache) / achv_initCap(state),
            'multiple'),

        // 【一擊必殺】單筆 SELL 的 realizedPnL 達初始本金倍數門檻
        ...achv_makeTiered('one_shot_kill', '一擊必殺',
            (th) => `單筆賣出實現獲利超過初始本金的 ${th.toFixed(2)} 倍`,
            [0.05, 0.20, 1.00, 3.00],
            (state) => {
                const curBase = getBaseCurrency(state), cap = achv_initCap(state);
                const maxPnl = (state.ledger || []).reduce((max, r) => {
                    if (r.action !== 'SELL' || typeof r.realizedPnL !== 'number') return max;
                    const pnl = achv_ledgerValInBase(r, curBase).realizedPnL;
                    return (pnl !== null && pnl > max) ? pnl : max;
                }, 0);
                return maxPnl / cap;
            },
            'multiple'),

        // 【造市商】ledger 全部 total（買+賣）加總達初始本金倍數門檻
        ...achv_makeTiered('market_maker', '造市商',
            (th) => `累積買賣交易總額達到初始本金的 ${th.toFixed(2)} 倍`,
            [5.00, 20.00, 100.00, 500.00],
            (state) => {
                const curBase = getBaseCurrency(state), cap = achv_initCap(state);
                const sum = (state.ledger || []).reduce((acc, r) => acc + achv_ledgerValInBase(r, curBase).total, 0);
                return sum / cap;
            },
            'multiple'),

        // 【被動收入】累積股息收入達初始本金倍數門檻
        ...achv_makeTiered('passive_income', '被動收入',
            (th) => `累積股息收入達到初始本金的 ${th.toFixed(2)} 倍`,
            [0.01, 0.05, 0.20, 1.00],
            (state) => {
                const curBase = getBaseCurrency(state), cap = achv_initCap(state);
                const sum = (state.dividends || []).reduce((acc, d) => acc + convertAmount(d.amountTWD || 0, d.baseCurrency || 'TWD', curBase), 0);
                return sum / cap;
            },
            'multiple'),

        // 【常勝將軍】依時間排序的 SELL 紀錄中，連續 realizedPnL > 0 的最長連勝次數達門檻
        ...achv_makeTiered('winning_streak', '常勝將軍',
            (th) => `連續 ${th} 筆賣出交易皆為獲利`,
            [3, 7, 15, 30],
            (state) => {
                const sells = (state.ledger || []).filter(r => r.action === 'SELL' && typeof r.realizedPnL === 'number').sort((a, b) => a.timestamp - b.timestamp);
                let maxStreak = 0, cur = 0;
                for (const r of sells) { if (r.realizedPnL > 0) { cur++; maxStreak = Math.max(maxStreak, cur); } else { cur = 0; } }
                return maxStreak;
            }),

        // 【時間的朋友】同一 Ticker 最早 BUY 與最晚 SELL 的時間差達門檻
        ...achv_makeTiered('friend_of_time', '時間的朋友',
            (th, i) => `同一檔標的從最早買進到最後賣出，時間跨度超過 ${['30天', '180天', '1年', '3年'][i]}`,
            [30 * 86400000, 180 * 86400000, 365 * 86400000, 3 * 365 * 86400000],
            (state) => {
                const byTicker = {};
                for (const r of (state.ledger || [])) {
                    if (!byTicker[r.ticker]) byTicker[r.ticker] = { firstBuy: null, lastSell: null };
                    const b = byTicker[r.ticker];
                    if (r.action === 'BUY' && (b.firstBuy === null || r.timestamp < b.firstBuy)) b.firstBuy = r.timestamp;
                    if (r.action === 'SELL' && (b.lastSell === null || r.timestamp > b.lastSell)) b.lastSell = r.timestamp;
                }
                let maxSpan = 0;
                Object.values(byTicker).forEach(b => { if (b.firstBuy !== null && b.lastSell !== null) maxSpan = Math.max(maxSpan, b.lastSell - b.firstBuy); });
                return maxSpan;
            }),

        // 【資產配置大師】單一持股市值超過初始本金 0.01 倍的 Ticker 數量達門檻
        ...achv_makeTiered('asset_allocation_master', '資產配置大師',
            (th) => `同時持有 ${th} 檔市值超過初始本金 0.01 倍的標的`,
            [5, 10, 20, 50],
            (state, priceCache) => {
                const minVal = achv_initCap(state) * 0.01;
                let count = 0;
                for (const t in state.holdings) {
                    const h = state.holdings[t], rate = getCurrencyMultiplier(t);
                    const price = (priceCache && priceCache[t]) || h.avgPrice;
                    if (h.shares * price * rate > minVal) count++;
                }
                return count;
            }),

        // --- 隱藏/惡搞成就（單一級別，鑽石圖示） ---
        {
            id: 'hidden_broker_daddy', tier: 'hidden', icon: HIDDEN_ICON,
            name: '券商的乾爹',
            description: '賺的錢全拿去繳手續費和稅了，營業員感謝你這個月幫他扛業績。',
            condition: (state) => {
                const curBase = getBaseCurrency(state), cap = achv_initCap(state);
                const totalFeeTax = (state.ledger || []).reduce((sum, r) => sum + achv_ledgerValInBase(r, curBase).fee, 0);
                const totalProfit = (state.ledger || []).reduce((sum, r) => {
                    const pnl = achv_ledgerValInBase(r, curBase).realizedPnL;
                    return sum + (pnl !== null ? pnl : 0);
                }, 0);
                return totalFeeTax >= cap * 0.003 && totalFeeTax > totalProfit;
            },
        },
        {
            id: 'hidden_all_in_king', tier: 'hidden', icon: HIDDEN_ICON,
            name: '梭哈之王',
            description: '資金利用率 99%，不是別墅靠海，就是吃土度日。',
            condition: (state, priceCache) => {
                const nav = achv_totalAssets(state, priceCache);
                const cashAndWallet = state.cash + getWalletValueBase(state.wallet);
                return Object.keys(state.holdings).length > 0 && nav > 0 && cashAndWallet < nav * 0.01;
            },
        },
        {
            id: 'hidden_leek_nature', tier: 'hidden', icon: HIDDEN_ICON,
            name: '韭菜本色',
            description: '早上才發誓要長期投資，下午一跌就嚇到停損出局。',
            condition: (state) => {
                const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10);
                const byKey = {};
                for (const r of (state.ledger || [])) {
                    const k = `${r.ticker}_${dayKey(r.timestamp)}`;
                    if (!byKey[k]) byKey[k] = { buy: false, sellLoss: false };
                    if (r.action === 'BUY') byKey[k].buy = true;
                    if (r.action === 'SELL' && typeof r.realizedPnL === 'number' && r.realizedPnL < 0) byKey[k].sellLoss = true;
                }
                return Object.values(byKey).some(v => v.buy && v.sellLoss);
            },
        },
        {
            id: 'hidden_hamster_syndrome', tier: 'hidden', icon: HIDDEN_ICON,
            name: '倉鼠症候群',
            description: '只進不出，你是在買股票還是在收集公仔？',
            condition: (state) => {
                const chrono = [...(state.ledger || [])].sort((a, b) => a.timestamp - b.timestamp);
                let streak = 0;
                for (const r of chrono) {
                    if (r.action === 'BUY') { streak++; if (streak >= 10) return true; }
                    else if (r.action === 'SELL') { streak = 0; }
                }
                return false;
            },
        },
        {
            id: 'hidden_lucky_8888', tier: 'hidden', icon: HIDDEN_ICON,
            name: '發發發發',
            description: '雖然不知道會不會賺錢，但這個數字看著就吉利。',
            condition: (state) => Object.values(state.holdings || {}).some(h => h.shares === 8888),
        },
        {
            id: 'hidden_developer', tier: 'hidden', icon: HIDDEN_ICON,
            name: '開發者 !',
            description: '???',
            condition: () => localStorage.getItem('ACHV_DEV_UNLOCKED') === 'true',
        },
    ];

    // ============================================================
    // 🏆 成就系統：解鎖判定、畫面渲染、慶祝動畫
    // 規則：條件只被偵測到「達成的當下」判定一次，一旦記錄進 state.unlockedAchievements 就永久跳過、
    // 不再重新偵測該成就的 condition（即使之後條件變成不成立也一樣維持已解鎖）
    // ============================================================
    function checkAchievements() {
        if (!state.unlockedAchievements) state.unlockedAchievements = [];
        const newlyUnlocked = [];
        for (const a of achievementsConfig) {
            if (state.unlockedAchievements.includes(a.id)) continue; // 已解鎖過，永久跳過、不再偵測
            let ok = false;
            try { ok = !!a.condition(state, globalPriceCache); } catch (e) { ok = false; }
            if (ok) { state.unlockedAchievements.push(a.id); newlyUnlocked.push(a); }
        }
        if (newlyUnlocked.length > 0) {
            // 🩹 修復：解鎖當下就立即寫入 localStorage／排程雲端同步，而不是只停留在記憶體裡的 state。
            // 過去 checkAchievements() 常在 saveData() 之外被單獨呼叫（例如開機流程），若解鎖後使用者
            // 沒有再觸發其他會存檔的操作就重新整理或關閉分頁，這筆解鎖紀錄就沒被寫進 localStorage，
            // 下次開機時同一個成就會被誤判成「還沒解鎖」而重新判定、重新解鎖一次（例如「開發者 !」）
            state.lastModified = Date.now();
            persistAccountState(getActiveAccount().storageKey, state);
            scheduleCloudSync();
            renderAchievementsPage();
            // 一次解鎖多個時依序顯示慶祝彈窗，避免疊在一起
            newlyUnlocked.forEach((a, i) => setTimeout(() => triggerAchievementCelebration(a), i * 1600));
        }
        return newlyUnlocked;
    }

    const ACHV_TIER_COLOR = { bronze: '#cd7f32', silver: '#dfe3e8', gold: '#ffd447', platinum: '#a18cd1', hidden: 'var(--color-acc)' };

    // 依 family 分組（有分級的成就）與單一級別成就（隱藏成就）
    function achv_groupFamilies() {
        const families = {}; const singles = [];
        for (const a of achievementsConfig) {
            if (a.family) { (families[a.family] = families[a.family] || []).push(a); }
            else { singles.push(a); }
        }
        Object.values(families).forEach(arr => arr.sort((x, y) => x.tierIndex - y.tierIndex));
        return { families, singles };
    }

    // 釘選/取消釘選展示櫃按鈕（最多 4 個）
    function achv_pinButtonHtml(achv) {
        if (!achv) return '';
        const inShowcase = (state.achvShowcase || []).includes(achv.id);
        return `<button onclick="event.stopPropagation(); toggleAchvShowcase('${achv.id}')" title="${inShowcase ? '移出展示櫃' : '加入展示櫃'}" style="margin-left:auto; flex-shrink:0; background:transparent; border:none; cursor:pointer; color:${inShowcase ? 'var(--color-acc)' : '#555'}; font-size:14px; padding:2px;"><i class="fa-solid fa-thumbtack"></i></button>`;
    }

    function renderAchievementsPage() {
        const listEl = document.getElementById('achv-list-container');
        const labelEl = document.getElementById('achv-progress-label');
        if (!listEl) return;
        const unlocked = state.unlockedAchievements || [];
        labelEl.innerText = `${unlocked.length} / ${achievementsConfig.length} 已達成`;

        const { families, singles } = achv_groupFamilies();

        // 分級成就：每個家族只顯示「目前挑戰中／已完成」的單一目標，並附上進度條；
        // 徽章圖示／名稱固定顯示「目前已握有的品質」（尚未解鎖任何品質時顯示灰色圖示與「未解鎖」），
        // 進度條與說明文字則是追蹤「下一個尚未達成的品質」門檻——例如目前只有銅牌，
        // 卡片仍顯示銅牌徽章，但進度條會往銀牌門檻累積，累積滿了才整個晉升為銀牌徽章
        const familyCards = Object.keys(families).map(famKey => {
            const tiers = families[famKey];
            let highestIdx = -1;
            tiers.forEach((t, i) => { if (unlocked.includes(t.id)) highestIdx = i; });
            const isMaxed = highestIdx === tiers.length - 1;
            const isLocked = highestIdx === -1; // 尚未解鎖任何品質
            const labelTier = tiers[Math.max(highestIdx, 0)]; // 退一檔：徽章顯示目前已握有的品質
            const progressTier = tiers[Math.min(highestIdx + 1, tiers.length - 1)]; // 進度條追蹤下一個尚未達成的品質
            const achieved = highestIdx >= 0 ? tiers[highestIdx] : null; // 可被釘選進展示櫃的最高已達成品質
            const familyBaseName = tiers[0].name.split('・')[0];
            const badgeIcon = isLocked ? '<i class="fa-solid fa-lock" style="color:#555;"></i>' : labelTier.icon;
            const badgeName = isLocked ? `${familyBaseName}・未解鎖` : labelTier.name;
            const badgeColor = isLocked ? '#555' : (ACHV_TIER_COLOR[labelTier.tier] || '#888');
            const barColor = ACHV_TIER_COLOR[progressTier.tier] || '#888';
            let value = 0;
            try { value = progressTier.metricFn(state, globalPriceCache); } catch (e) { value = 0; }
            const pct = isMaxed ? 100 : Math.max(0, Math.min(100, (value / progressTier.threshold) * 100));
            const progressText = isMaxed
                ? (progressTier.unit === 'multiple' ? `${value.toFixed(2)} 倍 · 已達成最高品質` : '已達成最高品質')
                : (progressTier.unit === 'multiple' ? `${value.toFixed(2)} 倍 / ${progressTier.threshold.toFixed(2)} 倍（${Math.floor(pct)}%）` : `${Math.floor(pct)}%`);

            return `<div class="glass-panel achv-card ${isLocked ? 'locked' : ''}" style="padding:14px; display:flex; gap:12px; align-items:flex-start; ${isMaxed ? `border-color:${badgeColor}40;` : ''}">
                <div style="font-size:26px; flex-shrink:0; width:32px; text-align:center;">${badgeIcon}</div>
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <div style="font-weight:bold; font-size:13px; color:${isMaxed ? '#fff' : (isLocked ? '#888' : '#ccc')};">${badgeName}</div>
                        ${isMaxed ? `<i class="fa-solid fa-circle-check" style="color:${badgeColor}; font-size:11px;"></i>` : ''}
                        ${achv_pinButtonHtml(achieved)}
                    </div>
                    <div style="font-size:11px; color:#888; margin-top:4px; line-height:1.5;">${isMaxed ? labelTier.description : progressTier.description}</div>
                    <div style="margin-top:8px; height:5px; border-radius:3px; background:rgba(255,255,255,0.08); overflow:hidden;">
                        <div style="height:100%; width:${pct}%; background:${barColor}; box-shadow:0 0 6px ${barColor}88; transition:width 0.4s ease;"></div>
                    </div>
                    <div style="font-size:10px; color:#666; margin-top:3px; text-align:right; font-family:monospace;">${progressText}</div>
                </div>
            </div>`;
        });

        // 隱藏/惡搞成就：單一級別，維持原本鎖定/解鎖顯示邏輯
        const hiddenCards = singles.map(a => {
            const isUnlocked = unlocked.includes(a.id);
            const color = ACHV_TIER_COLOR[a.tier] || '#888';
            return `<div class="glass-panel achv-card ${isUnlocked ? '' : 'locked'}" style="padding:14px; display:flex; gap:12px; align-items:flex-start; ${isUnlocked ? `border-color:${color}40;` : ''}">
                <div style="font-size:26px; flex-shrink:0; width:32px; text-align:center;">${isUnlocked ? a.icon : '<i class="fa-solid fa-question" style="color:#555;"></i>'}</div>
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <div style="font-weight:bold; font-size:13px; color:${isUnlocked ? '#fff' : '#888'};">${isUnlocked ? a.name : '???'}</div>
                        ${isUnlocked ? achv_pinButtonHtml(a) : ''}
                    </div>
                    <div style="font-size:11px; color:#888; margin-top:4px; line-height:1.5;">${isUnlocked ? a.description : '隱藏成就，達成後才會顯示內容'}</div>
                </div>
            </div>`;
        });

        listEl.innerHTML = familyCards.join('') + hiddenCards.join('');
        renderAchvShowcasePreview();
    }

    // ============================================================
    // 🏆 成就展示櫃：使用者最多可挑選 4 個已達成成就展示給好友看
    // ============================================================
    function toggleAchvShowcase(id) {
        state.achvShowcase = state.achvShowcase || [];
        state.practiceDrills = state.practiceDrills || [];
        const idx = state.achvShowcase.indexOf(id);
        if (idx >= 0) {
            state.achvShowcase.splice(idx, 1);
        } else {
            if (state.achvShowcase.length >= 4) { triggerDynamicFeedback('展示櫃最多只能放 4 個成就', 'sell', null, null); return; }
            state.achvShowcase.push(id);
        }
        state.lastModified = Date.now();
        saveData();
        flushPendingCloudSync(); // 🩹 展示櫃屬於低頻操作，立即同步，避免使用者調整展示櫃後很快切換帳號或關閉分頁導致沒送出
        renderAchievementsPage();
    }

    function renderAchvShowcasePreview() {
        const el = document.getElementById('achv-showcase-preview');
        if (!el) return;
        const ids = (state.achvShowcase || []).slice(0, 4);
        const items = ids.map(id => achievementsConfig.find(a => a.id === id)).filter(Boolean);
        const slots = [];
        for (let i = 0; i < 4; i++) {
            const a = items[i];
            slots.push(a
                ? `<div class="glass-panel" style="padding:10px; text-align:center; position:relative;" title="${a.name}">
                        <div style="font-size:22px;">${a.icon}</div>
                        <div style="font-size:9.5px; color:#999; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${a.name}</div>
                        <button onclick="toggleAchvShowcase('${a.id}')" title="移出展示櫃" style="position:absolute; top:2px; right:2px; background:transparent; border:none; color:#666; font-size:11px; cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
                   </div>`
                : `<div class="glass-panel" style="padding:10px; text-align:center; border-style:dashed; opacity:0.5;">
                        <div style="font-size:22px; color:#444;"><i class="fa-solid fa-plus"></i></div>
                        <div style="font-size:9.5px; color:#555; margin-top:4px;">空位</div>
                   </div>`);
        }
        el.innerHTML = slots.join('');
    }

    let achvToastHideTimer = null;
    const ACHV_TOAST_DURATION = 5500; // 🎉 較長的限時顯示時間（一般 toast 為 3000ms）
    function triggerAchievementCelebration(a) {
        const toast = document.getElementById('achv-celebration-toast');
        document.getElementById('achv-celebration-icon').innerHTML = a.icon;
        document.getElementById('achv-celebration-title').innerText = a.name;
        document.getElementById('achv-celebration-desc').innerText = a.description;

        // 若連續解鎖，重新觸發進場動畫並重置限時計時器
        toast.classList.remove('hide');
        void toast.offsetWidth;
        toast.classList.add('show');

        spawnAchvConfetti();

        clearTimeout(achvToastHideTimer);
        achvToastHideTimer = setTimeout(closeAchievementCelebration, ACHV_TOAST_DURATION);
    }
    function closeAchievementCelebration() {
        clearTimeout(achvToastHideTimer);
        const toast = document.getElementById('achv-celebration-toast');
        toast.classList.remove('show');
        toast.classList.add('hide');
    }
    function spawnAchvConfetti() {
        const layer = document.getElementById('achv-confetti-layer');
        const toast = document.getElementById('achv-celebration-toast');
        layer.innerHTML = '';
        if (!toast) return;

        // 🎊 從螢幕最右側邊緣噴出（垂直位置對齊訊息卡），而非從卡片本身噴發
        const rect = toast.getBoundingClientRect();
        const originX = window.innerWidth;
        const originY = Math.max(10, rect.top + rect.height * 0.4);

        const colors = ['#ffd447', '#00d4ff', '#ff4560', '#a18cd1', '#fbc2eb', '#00ffaa'];
        const pieceCount = 60;
        for (let i = 0; i < pieceCount; i++) {
            const piece = document.createElement('div');
            piece.className = 'achv-confetti-piece';
            piece.style.setProperty('--origin-x', `${originX}px`);
            piece.style.setProperty('--origin-y', `${originY}px`);

            // 拉炮效果：從畫面邊緣往左下方扇形噴射，再受重力墜落
            const tx = -(140 + Math.random() * 420);
            const ty = 200 + Math.random() * 300;
            const rot = (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540);
            piece.style.setProperty('--tx', `${tx}px`);
            piece.style.setProperty('--ty', `${ty}px`);
            piece.style.setProperty('--rot', `${rot}deg`);

            piece.style.background = colors[Math.floor(Math.random() * colors.length)];
            piece.style.width = `${5 + Math.random() * 4}px`;
            piece.style.height = `${9 + Math.random() * 7}px`;
            piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
            piece.style.animationDuration = `${1.1 + Math.random() * 0.9}s`;
            piece.style.animationDelay = `${Math.random() * 0.25}s`;
            layer.appendChild(piece);
        }
        setTimeout(() => { layer.innerHTML = ''; }, 2800);
    }

    // 🎮 娛樂中心：成就殿堂 / 好友 分頁切換
    function switchEntTab(tab) {
        document.getElementById('ent-tab-btn-achv').classList.toggle('active', tab === 'achv');
        document.getElementById('ent-tab-btn-friends').classList.toggle('active', tab === 'friends');
        document.getElementById('ent-tab-btn-drill').classList.toggle('active', tab === 'drill');
        document.getElementById('ent-tab-achv').style.display = tab === 'achv' ? 'block' : 'none';
        document.getElementById('ent-tab-friends').style.display = tab === 'friends' ? 'block' : 'none';
        document.getElementById('ent-tab-drill').style.display = tab === 'drill' ? 'block' : 'none';
        if (tab === 'friends') renderFriendsList();
        if (tab === 'drill') renderDrillTab();
    }
