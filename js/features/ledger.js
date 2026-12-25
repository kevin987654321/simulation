// AcornTrade｜歷史帳本表格、篩選、分頁、停損停利設定、停損警示
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // --- 📒 歷史帳本分頁功能：每頁 20 筆，依交易時間新到舊排序（state.ledger[0] 為最新一筆）---
    const LEDGER_PAGE_SIZE = 20;
    let ledgerCurrentPage = 1;

    // 🔍 歷史帳本篩選：依代號（模糊比對）、買賣動作、委託類型篩選，回傳符合條件的「原始 state.ledger 索引」陣列
    // （保留原始索引而非篩選後重新編號，讓撤銷／設定停損停利等操作仍能正確定位回 state.ledger 中的那一筆）
    function getFilteredLedgerIndices() {
        const tickerEl = document.getElementById('ledger-filter-ticker');
        const actionEl = document.getElementById('ledger-filter-action');
        const typeEl = document.getElementById('ledger-filter-ordertype');
        const tickerFilter = tickerEl ? tickerEl.value.trim().toUpperCase() : '';
        const actionFilter = actionEl ? actionEl.value : '';
        const typeFilter = typeEl ? typeEl.value : '';

        const indices = [];
        for (let i = 0; i < state.ledger.length; i++) {
            const r = state.ledger[i];
            if (tickerFilter && !r.ticker.toUpperCase().includes(tickerFilter)) continue;
            if (actionFilter && r.action !== actionFilter) continue;
            if (typeFilter) {
                const rType = r.orderType || 'MARKET'; // 舊資料／即時市價成交無 orderType 欄位，視為「市價單」
                if (rType !== typeFilter) continue;
            }
            indices.push(i);
        }
        return indices;
    }

    // 篩選條件變更時：重置回第 1 頁並重新渲染
    function applyLedgerFilters() {
        ledgerCurrentPage = 1;
        renderLedgerTable();
    }
    window.applyLedgerFilters = applyLedgerFilters;

    function resetLedgerFilters() {
        document.getElementById('ledger-filter-ticker').value = '';
        document.getElementById('ledger-filter-action').value = '';
        document.getElementById('ledger-filter-ordertype').value = '';
        applyLedgerFilters();
    }
    window.resetLedgerFilters = resetLedgerFilters;

    function renderLedgerTable() {
        const filteredIndices = getFilteredLedgerIndices();
        const totalRecords = filteredIndices.length;
        const totalPages = Math.max(1, Math.ceil(totalRecords / LEDGER_PAGE_SIZE));
        if (ledgerCurrentPage > totalPages) ledgerCurrentPage = totalPages;
        if (ledgerCurrentPage < 1) ledgerCurrentPage = 1;

        const startIdx = (ledgerCurrentPage - 1) * LEDGER_PAGE_SIZE;
        const pageIndices = filteredIndices.slice(startIdx, startIdx + LEDGER_PAGE_SIZE);
        const pageItems = pageIndices.map(idx => state.ledger[idx]);

        const summaryEl = document.getElementById('ledger-filter-summary');
        if (summaryEl) {
            const isFiltered = totalRecords !== state.ledger.length;
            summaryEl.innerText = isFiltered ? `符合篩選條件：${totalRecords} / ${state.ledger.length} 筆` : '';
        }

        const curBase = getBaseCurrency();
        document.getElementById("ledger-table-body").innerHTML = pageItems.length ? pageItems.map((r, i) => {
            const index = pageIndices[i]; // 對應 state.ledger 原始索引，供撤銷/跳轉/設定條件單定位使用
            const recBase = r.baseCurrency || 'TWD';
            const dispFee = convertAmount(r.fee || 0, recBase, curBase);
            const dispTotal = convertAmount(r.total || 0, recBase, curBase);
            const dispPnl = (r.realizedPnL !== null && r.realizedPnL !== undefined) ? convertAmount(r.realizedPnL, recBase, curBase) : null;
            const pnlHtml = (dispPnl !== null)
                ? `<td style="color:${dispPnl >= 0 ? 'var(--color-up)' : 'var(--color-down)'}; font-weight:bold;">${dispPnl >= 0 ? '+' : ''}$${Math.floor(dispPnl).toLocaleString()}</td>`
                : `<td style="color:#666;">-</td>`;
            const displayTime = r.timestamp ? getFullFormattedTimeFromDate(r.timestamp) : r.time;
            return `<tr id="ledger-row-${index}">
                <td>${displayTime}</td><td><span class="badge ${r.action==='BUY'?'badge-buy':'badge-sell'}">${r.action}</span>${r.orderType==='LIMIT' ? '<span title="限價單自動成交" style="font-size:9px; color:var(--color-acc); border:1px solid var(--color-acc); border-radius:3px; padding:0 3px; margin-left:4px; vertical-align:middle;">限</span>' : ''}${r.orderType==='STOP' ? '<span title="觸價單自動成交" style="font-size:9px; color:var(--color-warn); border:1px solid var(--color-warn); border-radius:3px; padding:0 3px; margin-left:4px; vertical-align:middle;">觸</span>' : ''}${r.orderType==='DCA' ? '<span title="定期定額自動成交" style="font-size:9px; color:var(--color-buy); border:1px solid var(--color-buy); border-radius:3px; padding:0 3px; margin-left:4px; vertical-align:middle;">定</span>' : ''}${r.orderType==='ODDLOT' ? '<span title="股票分割零股現金折算" style="font-size:9px; color:var(--color-warn); border:1px solid var(--color-warn); border-radius:3px; padding:0 3px; margin-left:4px; vertical-align:middle;">碎</span>' : ''}${r.orderType==='SLTP' ? '<span title="觸價停損/停利單自動成交" style="font-size:9px; color:var(--color-sell); border:1px solid var(--color-sell); border-radius:3px; padding:0 3px; margin-left:4px; vertical-align:middle;">停</span>' : ''}</td>
                <td style="font-weight:bold;">${r.ticker}</td><td>$${r.price.toFixed(2)}</td><td>${formatShares(r.shares)}</td><td>$${dispFee.toFixed(1)}</td>
                <td style="font-weight:bold;">$${Math.floor(dispTotal).toLocaleString()}</td>${pnlHtml}
                <td style="position:relative;"><button onclick="toggleLedgerRowActions(${index})" id="ledger-action-btn-${index}" title="操作" style="background:rgba(255,255,255,0.08); color:#ccc; border:1px solid rgba(255,255,255,0.2); padding:4px 10px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:11px; transition:all 0.2s;"><i class="fa-solid fa-ellipsis"></i></button>
                    <div id="ledger-action-panel-${index}" class="ledger-action-panel" style="display:none;">
                        <button onclick="undoTradeFromPanel(${index})" style="width:100%; background:rgba(255,69,96,0.15); color:var(--color-sell); border:1px solid rgba(255,69,96,0.3); padding:7px 10px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:11px; white-space:nowrap; text-align:left;"><i class="fa-solid fa-rotate-left"></i> 撤銷此筆交易</button>
                        ${r.action === 'BUY' && state.holdings[r.ticker] && state.holdings[r.ticker].shares > 0 ? `<button onclick="openSltpSetupModal('${r.ticker}')" style="width:100%; background:rgba(254,176,25,0.15); color:var(--color-warn); border:1px solid rgba(254,176,25,0.3); padding:7px 10px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:11px; white-space:nowrap; text-align:left; margin-top:6px;"><i class="fa-solid fa-bullseye"></i> 設定停損／停利</button>` : ''}
                    </div>
                </td>
            </tr>`;
        }).join("") : `<tr><td colspan="9" style="text-align:center; color:#555; padding:40px;">${state.ledger.length ? '查無符合篩選條件的紀錄' : '尚無紀錄'}</td></tr>`;

        renderLedgerPagination(totalPages, totalRecords);
    }

    // 🔀 歷史帳本「操作」按鈕：整合「撤銷」與「設定停損/停利」為同一顆按鈕，按下後於按鈕旁展開選單讓使用者挑選動作
    function toggleLedgerRowActions(index) {
        document.querySelectorAll('.ledger-action-panel').forEach(panel => {
            if (panel.id !== `ledger-action-panel-${index}`) panel.style.display = 'none';
        });
        const panel = document.getElementById(`ledger-action-panel-${index}`);
        if (panel) panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
    }
    window.toggleLedgerRowActions = toggleLedgerRowActions;
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.ledger-action-panel') && !e.target.closest('[id^="ledger-action-btn-"]')) {
            document.querySelectorAll('.ledger-action-panel').forEach(panel => panel.style.display = 'none');
        }
    });

    function undoTradeFromPanel(index) {
        document.querySelectorAll('.ledger-action-panel').forEach(panel => panel.style.display = 'none');
        undoTrade(index);
    }
    window.undoTradeFromPanel = undoTradeFromPanel;

    // 開啟「設定停損/停利」彈窗，帶入目前持股上限，並依表單輸入送出 createConditionalOrder
    function openSltpSetupModal(ticker) {
        document.querySelectorAll('.ledger-action-panel').forEach(panel => panel.style.display = 'none');
        const holding = (state.holdings[ticker] && state.holdings[ticker].shares) || 0;
        if (holding <= 0) { alert(`目前並未持有 ${ticker}，無法設定停損/停利單。`); return; }
        document.getElementById('sltp-setup-ticker').innerText = ticker;
        document.getElementById('sltp-setup-title-verb').innerText = '設定';
        document.getElementById('sltp-confirm-btn').innerText = '送出條件單';
        document.getElementById('sltp-max-shares').innerText = formatShares(holding);
        document.getElementById('sltp-trigger-price').value = '';
        document.getElementById('sltp-shares').value = formatShares(holding);
        setSltpMode('SL');
        document.getElementById('sltp-setup-overlay').style.display = 'flex';
        document.getElementById('sltp-setup-overlay').dataset.ticker = ticker;
        document.getElementById('sltp-setup-overlay').dataset.maxShares = holding;
        delete document.getElementById('sltp-setup-overlay').dataset.editId;
    }
    window.openSltpSetupModal = openSltpSetupModal;

    // ✏️ 開啟「修改停損/停利」彈窗：帶入既有條件單的原始設定值，確認送出時改為就地更新而非新增一筆
    function openSltpEditModal(id) {
        document.querySelectorAll('.ledger-action-panel').forEach(panel => panel.style.display = 'none');
        const order = (state.conditionalOrders || []).find(o => o.id === id);
        if (!order) return;
        const ticker = order.ticker;
        const holding = (state.holdings[ticker] && state.holdings[ticker].shares) || 0;
        const maxShares = Math.max(holding, order.shares);
        document.getElementById('sltp-setup-ticker').innerText = ticker;
        document.getElementById('sltp-setup-title-verb').innerText = '修改';
        document.getElementById('sltp-confirm-btn').innerText = '確認修改';
        document.getElementById('sltp-max-shares').innerText = formatShares(maxShares);
        document.getElementById('sltp-trigger-price').value = order.triggerPrice.toFixed(2);
        document.getElementById('sltp-shares').value = formatShares(order.shares);
        setSltpMode(order.mode);
        document.getElementById('sltp-setup-overlay').style.display = 'flex';
        document.getElementById('sltp-setup-overlay').dataset.ticker = ticker;
        document.getElementById('sltp-setup-overlay').dataset.maxShares = maxShares;
        document.getElementById('sltp-setup-overlay').dataset.editId = id;
    }
    window.openSltpEditModal = openSltpEditModal;

    // 就地更新既有的停損/停利條件單（不改變原始 id / 建立時間）
    function updateConditionalOrder(id, mode, triggerPrice, shares) {
        const order = (state.conditionalOrders || []).find(o => o.id === id);
        if (!order) return;
        order.mode = mode;
        order.triggerPrice = triggerPrice;
        order.shares = shares;
        state.lastModified = Date.now();
        saveData();
        renderPendingLimitOrders();
        triggerDynamicFeedback(`已修改${mode === 'SL' ? '停損' : '停利'}單：${order.ticker} 觸發價 $${triggerPrice.toFixed(2)} × ${formatShares(shares)} 股`, 'sell', null, null);
    }

    let sltpSelectedMode = 'SL';
    function setSltpMode(mode) {
        sltpSelectedMode = mode;
        const slBtn = document.getElementById('sltp-mode-sl'), tpBtn = document.getElementById('sltp-mode-tp');
        slBtn.classList.toggle('active', mode === 'SL');
        tpBtn.classList.toggle('active', mode === 'TP');
        slBtn.style.background = mode === 'SL' ? 'rgba(255,69,96,0.15)' : 'rgba(255,255,255,0.06)';
        slBtn.style.borderColor = mode === 'SL' ? 'var(--color-sell)' : 'rgba(255,255,255,0.2)';
        slBtn.style.color = mode === 'SL' ? 'var(--color-sell)' : '#aaa';
        tpBtn.style.background = mode === 'TP' ? 'rgba(0,255,170,0.15)' : 'rgba(255,255,255,0.06)';
        tpBtn.style.borderColor = mode === 'TP' ? 'var(--color-buy)' : 'rgba(255,255,255,0.2)';
        tpBtn.style.color = mode === 'TP' ? 'var(--color-buy)' : '#aaa';
    }
    window.setSltpMode = setSltpMode;

    function renderLedgerPagination(totalPages, totalRecords) {
        const el = document.getElementById("ledger-pagination");
        if (!el) return;
        if (totalRecords === 0) { el.innerHTML = ""; return; }
        el.innerHTML = `
            <button class="ledger-page-btn" onclick="goToLedgerPage(1)" ${ledgerCurrentPage <= 1 ? 'disabled' : ''}><i class="fa-solid fa-angles-left"></i></button>
            <button class="ledger-page-btn" onclick="goToLedgerPage(${ledgerCurrentPage - 1})" ${ledgerCurrentPage <= 1 ? 'disabled' : ''}><i class="fa-solid fa-angle-left"></i></button>
            <span class="ledger-page-info">第 ${ledgerCurrentPage} / ${totalPages} 頁</span>
            <button class="ledger-page-btn" onclick="goToLedgerPage(${ledgerCurrentPage + 1})" ${ledgerCurrentPage >= totalPages ? 'disabled' : ''}><i class="fa-solid fa-angle-right"></i></button>
            <button class="ledger-page-btn" onclick="goToLedgerPage(${totalPages})" ${ledgerCurrentPage >= totalPages ? 'disabled' : ''}><i class="fa-solid fa-angles-right"></i></button>
        `;
    }

    function goToLedgerPage(page) {
        const totalPages = Math.max(1, Math.ceil(getFilteredLedgerIndices().length / LEDGER_PAGE_SIZE));
        ledgerCurrentPage = Math.max(1, Math.min(totalPages, page));
        renderLedgerTable();
    }

    // 📅 依指定日期跳轉至該日「第一筆交易」（當日最早成交的一筆）所在的分頁，並捲動、閃爍高亮該列
    function jumpLedgerToDate(dateStr) {
        if (!dateStr) return;
        // 🔍 跳轉前先清除既有篩選條件，確保目標交易不會被目前的篩選條件隱藏而找不到
        const tickerEl = document.getElementById('ledger-filter-ticker'), actionEl = document.getElementById('ledger-filter-action'), typeEl = document.getElementById('ledger-filter-ordertype');
        if (tickerEl) tickerEl.value = ''; if (actionEl) actionEl.value = ''; if (typeEl) typeEl.value = '';
        const parts = dateStr.split('-').map(Number);
        const [y, m, d] = parts;
        // 🩹 部分行動裝置瀏覽器（尤其 iOS/Android 原生日期選擇器）在使用者僅是點開、尚未實際選定日期時，
        // 仍可能提前觸發 onchange 並帶出空白或不合理的數值，這裡加上基本合理性檢查以避免誤判為「查無交易紀錄」
        if (parts.length !== 3 || parts.some(n => !Number.isFinite(n)) || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;

        const dayStart = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
        const dayEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();

        // state.ledger 由新到舊排序：同一天內，索引值越大代表時間越早，因此篩選後取「最大索引」即為當日最早（第一筆）交易
        let targetIndex = -1;
        for (let i = state.ledger.length - 1; i >= 0; i--) {
            const ts = state.ledger[i].timestamp;
            if (ts >= dayStart && ts <= dayEnd) { targetIndex = i; break; }
        }

        if (targetIndex === -1) {
            // 當日無交易紀錄：改為跳轉至「最近一筆早於該日期」的交易，找不到則提示無資料
            for (let i = 0; i < state.ledger.length; i++) {
                if (state.ledger[i].timestamp < dayStart) { targetIndex = i; break; }
            }
            if (targetIndex === -1) { triggerDynamicFeedback('查無此日期（含之前）的交易紀錄', 'gray', null, null); return; }
            triggerDynamicFeedback('該日期無交易紀錄，已跳轉至最近的較早交易', 'gray', null, null);
        }

        switchLedgerTab('ledger');
        ledgerCurrentPage = Math.floor(targetIndex / LEDGER_PAGE_SIZE) + 1;
        renderLedgerTable();

        setTimeout(() => {
            const row = document.getElementById(`ledger-row-${targetIndex}`);
            if (!row) return;
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.classList.add('ledger-row-flash');
            setTimeout(() => row.classList.remove('ledger-row-flash'), 1800);
        }, 50);
    }

    // --- 🛑 停損警示：依「持股未實現虧損百分比」（成本基礎）判斷是否觸發，涵蓋開機檢查與使用中定時刷新兩種情境 ---
    function checkStopLossTrigger(pnl, totalCost) {
        if (!state.stopLoss || !state.stopLoss.enabled) { stopLossAlertShown = false; return; }
        if (totalCost <= 0) { stopLossAlertShown = false; return; } // 尚無持股成本可供計算，不觸發
        const pnlPercent = (pnl / totalCost) * 100;
        const threshold = -Math.abs(parseFloat(state.stopLoss.percent) || 0);
        if (pnlPercent <= threshold) {
            if (!stopLossAlertShown) { stopLossAlertShown = true; showStopLossAlert(pnlPercent); }
        } else {
            stopLossAlertShown = false;
        }
    }

    function showStopLossAlert(pnlPercent) {
        const acc = getActiveAccount();
        document.getElementById('stoploss-alert-msg').innerHTML = `帳號「${acc ? acc.name : ''}」目前持股未實現虧損已達 <span style="color:var(--color-down); font-weight:bold;">${pnlPercent.toFixed(2)}%</span>，已超過您設定的停損警戒線 ${state.stopLoss.percent}%，請留意風險並考慮執行停損。`;
        document.getElementById('stoploss-alert-overlay').style.display = 'flex';
    }

    function dismissStopLossAlert() {
        document.getElementById('stoploss-alert-overlay').style.display = 'none';
    }
