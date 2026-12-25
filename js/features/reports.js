// AcornTrade｜報表匯出（文字／CSV）、限價單期限選擇、停損停利彈窗按鈕
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 計算對帳報告所需的所有資料（邏輯與 updateAllViews 一致），與輸出格式（TXT / CSV）無關，
    // 供下方 formatReportAsText() / formatReportAsCSV() 共用，避免同一套計算邏輯重複維護兩份
    function computeReportData() {
        const now = new Date();
        let holdingsVal = 0, totalCost = 0, unrealizedPnlNet = 0;
        const holdingTickers = Object.keys(state.holdings);
        const holdingsDetail = holdingTickers.map(t => {
            const rate = getCurrencyMultiplier(t);
            const h = state.holdings[t];
            const curP = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : h.avgPrice);
            const val = h.shares * curP * rate, costBasis = h.shares * h.avgPrice * rate;
            const { feeRate, taxRate } = getMarketFeeConfig(t, h.shares, curP);
            const itemPnl = (val - val * feeRate - val * taxRate) - costBasis;
            const breakEvenPrice = h.avgPrice / (1 - feeRate - taxRate);
            unrealizedPnlNet += itemPnl;
            holdingsVal += val;
            totalCost += costBasis;
            return { ticker: t, shares: h.shares, avgPrice: h.avgPrice, breakEvenPrice: breakEvenPrice, curPrice: curP, val: val, pnl: itemPnl };
        });
        const baseCur = getBaseCurrency();
        const nav = state.cash + getWalletValueBase() + holdingsVal;
        const pnl = unrealizedPnlNet;
        const pnlPct = totalCost > 0 ? ((pnl / totalCost) * 100).toFixed(2) : "0.00";

        const ledgerDetail = state.ledger.map(r => {
            const recBase = r.baseCurrency || 'TWD';
            return {
                displayTime: r.timestamp ? getFullFormattedTimeFromDate(r.timestamp) : r.time,
                action: r.action,
                actionText: r.action === 'BUY' ? '買進' : '賣出',
                ticker: r.ticker,
                price: r.price,
                shares: r.shares,
                fee: convertAmount(r.fee || 0, recBase, baseCur),
                total: convertAmount(r.total || 0, recBase, baseCur),
                realizedPnL: (r.realizedPnL !== null && r.realizedPnL !== undefined) ? convertAmount(r.realizedPnL, recBase, baseCur) : null,
            };
        });

        return { now, baseCur, nav, cash: state.cash, holdingsVal, pnl, pnlPct, holdingsDetail, ledgerDetail };
    }

    function formatReportAsText(data) {
        const DIV = "----------------------------------------";
        const cur = data.baseCur || getBaseCurrency();
        let lines = [];
        lines.push(`【帳戶總覽（主要貨幣：${cur}）】`);
        lines.push(DIV);
        lines.push(`總資產淨值 (NAV):   $ ${Math.floor(data.nav).toLocaleString()}`);
        lines.push(`現金餘額:           $ ${Math.floor(data.cash).toLocaleString()}`);
        lines.push(`持倉總市值:         $ ${Math.floor(data.holdingsVal).toLocaleString()}`);
        lines.push(`未實現總損益:       ${data.pnl >= 0 ? '+' : ''}$ ${Math.floor(data.pnl).toLocaleString()} (${data.pnlPct}%)`);
        lines.push("");
        lines.push("【目前持倉明細】");
        lines.push(DIV);
        if (data.holdingsDetail.length === 0) {
            lines.push("(尚未持有任何證券)");
            lines.push(DIV);
        } else {
            data.holdingsDetail.forEach(h => {
                lines.push(`代號: ${h.ticker}`);
                lines.push(`  持有股數:    ${h.shares}`);
                lines.push(`  買入均價:    $${h.avgPrice.toFixed(2)}（損平賣價 $${h.breakEvenPrice.toFixed(2)}）`);
                lines.push(`  當前現價:    $${h.curPrice.toFixed(2)}`);
                lines.push(`  市值:        $ ${Math.floor(h.val).toLocaleString()}`);
                lines.push(`  未實現損益:  ${h.pnl >= 0 ? '+' : ''}$ ${Math.floor(h.pnl).toLocaleString()}`);
                lines.push(DIV);
            });
        }
        lines.push("");
        lines.push(`【歷史交易紀錄】(共 ${data.ledgerDetail.length} 筆，依時間新到舊排序)`);
        lines.push(DIV);
        if (data.ledgerDetail.length === 0) {
            lines.push("(尚無交易紀錄)");
            lines.push(DIV);
        } else {
            data.ledgerDetail.forEach(r => {
                const pnlText = r.realizedPnL !== null ? `${r.realizedPnL >= 0 ? '+' : ''}$${Math.floor(r.realizedPnL).toLocaleString()}` : "-";
                lines.push(`[${r.displayTime}] ${r.actionText} ${r.ticker}`);
                lines.push(`  成交均價: $${r.price.toFixed(2)}　股數: ${r.shares}`);
                lines.push(`  手續費/稅: $${r.fee.toFixed(1)}`);
                lines.push(`  交割金額(${cur}): $${Math.floor(r.total).toLocaleString()}`);
                lines.push(`  已實現損益(${cur}): ${pnlText}`);
                lines.push(DIV);
            });
        }
        return lines.join("\n");
    }

    // CSV 欄位跳脫：含逗號、雙引號、換行者以雙引號包住，並將內部雙引號轉為兩個雙引號（標準 CSV escaping 規則）
    function csvEscapeField(v) {
        if (v === null || v === undefined) v = '';
        v = String(v);
        if (/[",\n]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
        return v;
    }
    function csvRow(cells) { return cells.map(csvEscapeField).join(","); }

    function formatReportAsCSV(data) {
        const cur = data.baseCur || getBaseCurrency();
        let rows = [];
        rows.push(csvRow([`帳戶總覽（主要貨幣：${cur}）`]));
        rows.push(csvRow(["總資產淨值(NAV)", "現金餘額", "持倉總市值", "未實現總損益", "未實現損益率(%)"]));
        rows.push(csvRow([Math.floor(data.nav), Math.floor(data.cash), Math.floor(data.holdingsVal), Math.floor(data.pnl), data.pnlPct]));
        rows.push("");

        rows.push(csvRow(["目前持倉明細"]));
        rows.push(csvRow(["代號", "持有股數", "買入均價", "損平賣價", "當前現價", "市值", "未實現損益"]));
        if (data.holdingsDetail.length === 0) {
            rows.push(csvRow(["(尚未持有任何證券)"]));
        } else {
            data.holdingsDetail.forEach(h => {
                rows.push(csvRow([h.ticker, h.shares, h.avgPrice.toFixed(2), h.breakEvenPrice.toFixed(2), h.curPrice.toFixed(2), Math.floor(h.val), Math.floor(h.pnl)]));
            });
        }
        rows.push("");

        rows.push(csvRow([`歷史交易紀錄（共 ${data.ledgerDetail.length} 筆，依時間新到舊排序）`]));
        rows.push(csvRow(["時間", "動作", "代號", "成交均價", "股數", "手續費/稅", `交割金額(${cur})`, `已實現損益(${cur})`]));
        if (data.ledgerDetail.length === 0) {
            rows.push(csvRow(["(尚無交易紀錄)"]));
        } else {
            data.ledgerDetail.forEach(r => {
                rows.push(csvRow([r.displayTime, r.actionText, r.ticker, r.price.toFixed(2), r.shares, r.fee.toFixed(1), Math.floor(r.total), r.realizedPnL !== null ? Math.floor(r.realizedPnL) : ""]));
            });
        }
        // 開頭加上 UTF-8 BOM，確保用 Excel 開啟 CSV 時中文欄位不會變成亂碼
        return "\uFEFF" + rows.join("\n");
    }

    function downloadTextFile(content, mimeType, filenamePrefix, ext) {
        const now = new Date();
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
        const timeStr = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        a.href = url; a.download = `${filenamePrefix}_${dateStr}_${timeStr}.${ext}`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
    }

    // format: 'txt' | 'csv'
    function exportReport(format) {
        const data = computeReportData();
        if (format === 'csv') {
            downloadTextFile(formatReportAsCSV(data), "text/csv;charset=utf-8", "AcornTrade_Report", "csv");
        } else {
            downloadTextFile(formatReportAsText(data), "text/plain;charset=utf-8", "AcornTrade_Report", "txt");
        }
        triggerDynamicFeedback("已成功匯出對帳報告", "buy", null, "REPORT EXPORTED");
    }

    // 匯出對帳報告前，讓使用者先選擇檔案格式（純文字 TXT / 試算表 CSV），沿用「註銷帳號」
    // 選擇彈窗（delete-choice-overlay）相同的 Promise 型彈窗互動模式
    function openExportFormatChoice() {
        return new Promise((resolve) => {
            const overlay = document.getElementById('export-format-overlay');
            const txtBtn = document.getElementById('export-format-txt');
            const csvBtn = document.getElementById('export-format-csv');
            const cancelBtn = document.getElementById('export-format-cancel');
            overlay.style.display = 'flex';

            function cleanup(result) {
                overlay.style.display = 'none';
                txtBtn.removeEventListener('click', onTxt);
                csvBtn.removeEventListener('click', onCsv);
                cancelBtn.removeEventListener('click', onCancel);
                resolve(result);
            }
            function onTxt() { cleanup('txt'); }
            function onCsv() { cleanup('csv'); }
            function onCancel() { cleanup(null); }
            txtBtn.addEventListener('click', onTxt);
            csvBtn.addEventListener('click', onCsv);
            cancelBtn.addEventListener('click', onCancel);
        });
    }

    // ⏳ 限價單送出前彈出的有效期限選擇：回傳 { cancelled, expiry }，expiry 為 null 代表無限期 (GTC)，
    // 否則為到期時間戳（當天 23:59:59），供 checkLimitOrders / checkOfflineLimitOrderTriggers 判斷是否已過期。
    function openLimitExpiryChoice() {
        return new Promise((resolve) => {
            const overlay = document.getElementById('limit-expiry-overlay');
            const gtcBtn = document.getElementById('limit-expiry-gtc');
            const confirmDateBtn = document.getElementById('limit-expiry-confirm-date');
            const cancelBtn = document.getElementById('limit-expiry-cancel');
            const dateInput = document.getElementById('limit-expiry-date-input');
            dateInput.value = '';
            dateInput.min = new Date().toISOString().slice(0, 10);
            overlay.style.display = 'flex';

            function cleanup(result) {
                overlay.style.display = 'none';
                gtcBtn.removeEventListener('click', onGtc);
                confirmDateBtn.removeEventListener('click', onDate);
                cancelBtn.removeEventListener('click', onCancel);
                resolve(result);
            }
            function onGtc() { cleanup({ cancelled: false, expiry: null }); }
            function onDate() {
                if (!dateInput.value) { alert('請先選擇一個到期日期，或改選「無限期」。'); return; }
                const expiry = new Date(`${dateInput.value}T23:59:59`).getTime();
                if (isNaN(expiry) || expiry < Date.now()) { alert('到期日期不可早於今天！'); return; }
                cleanup({ cancelled: false, expiry: expiry });
            }
            function onCancel() { cleanup({ cancelled: true, expiry: null }); }
            gtcBtn.addEventListener('click', onGtc);
            confirmDateBtn.addEventListener('click', onDate);
            cancelBtn.addEventListener('click', onCancel);
        });
    }

    // 🎯 SL/TP 設定彈窗：切換模式按鈕、送出、取消
    document.getElementById('sltp-mode-sl').addEventListener('click', () => setSltpMode('SL'));
    document.getElementById('sltp-mode-tp').addEventListener('click', () => setSltpMode('TP'));
    document.getElementById('sltp-cancel-btn').addEventListener('click', () => {
        document.getElementById('sltp-setup-overlay').style.display = 'none';
    });
    document.getElementById('sltp-confirm-btn').addEventListener('click', () => {
        const overlay = document.getElementById('sltp-setup-overlay');
        const ticker = overlay.dataset.ticker;
        const maxShares = parseFloat(overlay.dataset.maxShares) || 0;
        const triggerPrice = parseFloat(document.getElementById('sltp-trigger-price').value);
        const shares = parseFloat(document.getElementById('sltp-shares').value);
        if (isNaN(triggerPrice) || triggerPrice <= 0) { alert('請輸入有效的觸發價格！'); return; }
        if (isNaN(shares) || shares <= 0) { alert('請輸入有效的股數！'); return; }
        if (shares > maxShares + 1e-6) { alert(`股數不可超過目前持股 ${formatShares(maxShares)} 股！`); return; }
        if (overlay.dataset.editId) {
            updateConditionalOrder(overlay.dataset.editId, sltpSelectedMode, triggerPrice, shares);
        } else {
            createConditionalOrder(ticker, sltpSelectedMode, triggerPrice, shares);
        }
        overlay.style.display = 'none';
    });

    async function exportReportWithFormatChoice() {
        const format = await openExportFormatChoice();
        if (!format) return;
        exportReport(format);
    }
