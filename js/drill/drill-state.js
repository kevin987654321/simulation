// AcornTrade｜操盤演練：狀態變數與演練紀錄
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 🎮 操盤演練（歷史行情重播訓練）
    // 不重做一份下單介面：直接沿用「真正的下單區」（view-dashboard／view-mobile-trade，
    // 含圖表縮放手勢、K線/折線切換、限價單、快速比例、買賣成功動畫…全部原封不動），
    // 做法是把全域的 state／currentTicker 換成這次演練專用的虛擬帳戶（100 萬現金、空持股），
    // 並且把原本會打「真實、現在」報價 API 的兩個函式 fetchRealPrice() / fetchStockHistoryData()，
    // 在演練期間（drillActive）導向讀取「選定歷史日期，推進到目前模擬時間為止」的真實歷史資料——
    // 對下單區其餘所有程式碼（executeTrade、updateAllViews、圖表渲染、閃爍動畫…）來說，
    // 感覺就像現在正是那個時間點、那檔股票正在報價一樣，完全不需要另外重寫。
    // 演練「結束」（走完全部天數）或使用者主動離開時，才把這次的結果存成一筆紀錄寫進
    // state.practiceDrills（這是正式帳號 state 的欄位，隨帳號一起存本機／同步雲端）。
    // 時間只能往前推進：時間輪盤／快轉按鈕／換日，都只允許往未來方向移動，沒有回溯操作。
    // 🩹 已知限制：
    //  1. drillMeta 只存在於記憶體中，重新整理頁面或離開分頁會遺失進行中的演練
    //     （已存檔的紀錄不受影響）——需求是「結束後存紀錄」，沒有要求中途要能跨重整續玩。
    //  2. 演練期間鎖定畫面只留下單區＋時間控制列（隱藏側邊選單），避免跑去卡片/帳本等其他頁面，
    //     跟正式帳號的真實資料混在一起看；NAV／個股走勢切換鈕在演練期間也先鎖定在「個股」模式，
    //     因為 NAV（帳戶淨值）歷史是跟著真實牆上時鐘記錄的，混進模擬時間軸裡會對不齊。
    //  3. 限價單／停損停利／定期定額這些「背景輪詢自動觸發」的功能，畫面與送出委託都正常可用，
    //     但因為背景的 8 秒報價輪詢在演練期間是暫停的（改由時間控制列手動推進），
    //     不會自動幫你「在背景」成交，需要親自把時間推進到那個價位附近再手動下單。
    // ============================================================
    let drillActive = false;      // 是否正在演練中
    let realState = null;         // 進入演練前，正式帳號 state 的備份
    let realCurrentTicker = null; // 進入演練前，正式選定的代號備份
    let realDesktopChartMode = null;
    let drillMeta = null;         // 這次演練的模擬時鐘／天數／歷史資料快取（不是帳戶資料，帳戶資料就在被換掉的 state 裡）

    function getDrillHistory() { return state.practiceDrills || []; }

    function setDrillSetupMode(mode) {
        document.getElementById('drill-mode-btn-days').classList.toggle('active', mode === 'days');
        document.getElementById('drill-mode-btn-end').classList.toggle('active', mode === 'end');
        document.getElementById('drill-setup-days-row').style.display = mode === 'days' ? 'block' : 'none';
        document.getElementById('drill-setup-end-row').style.display = mode === 'end' ? 'block' : 'none';
    }

    function renderDrillTab() {
        const startInput = document.getElementById('drill-setup-start-date');
        // 起始日期預設抓「60 天前」，減少每次都要手動挑日期的麻煩；已經選過就不覆蓋
        if (startInput && !startInput.value) {
            const d = new Date(); d.setDate(d.getDate() - 60);
            startInput.value = fmtDrillDate(d);
        }
        renderDrillHistory();
    }

    function renderDrillHistory() {
        const container = document.getElementById('drill-history-list');
        if (!container) return;
        const list = getDrillHistory();
        if (list.length === 0) { container.innerHTML = '<div style="font-size:11.5px; color:#666; padding:8px 4px;">還沒有任何演練紀錄</div>'; return; }
        container.innerHTML = list.slice().reverse().map(rec => {
            const pnlColor = rec.returnPct >= 0 ? 'var(--color-buy)' : 'var(--color-sell)';
            const statusLabel = rec.status === 'completed' ? '已完成' : '中途結束';
            return `<div class="glass-panel" style="padding:12px; display:flex; align-items:center; gap:12px;">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:12.5px; font-weight:bold;">${rec.startDate} → ${rec.endDate} <span style="font-size:10.5px; color:#777; font-weight:normal;">(${rec.days} 天・${statusLabel})</span></div>
                    <div style="font-size:11px; color:#888; margin-top:3px;">最終資產 $${Math.floor(rec.finalEquity).toLocaleString()}　<span style="color:${pnlColor}; font-weight:bold;">${rec.returnPct >= 0 ? '+' : ''}${rec.returnPct.toFixed(2)}%</span>　交易 ${rec.tradeCount} 筆</div>
                </div>
                <button onclick="deleteDrillRecord('${rec.id}')" style="background:transparent; border:1px solid rgba(255,69,96,0.3); color:var(--color-sell); width:32px; height:32px; border-radius:6px; cursor:pointer; flex-shrink:0;"><i class="fa-solid fa-trash"></i></button>
            </div>`;
        }).join('');
    }

    function deleteDrillRecord(id) {
        if (!confirm('確定要刪除這筆演練紀錄嗎？')) return;
        state.practiceDrills = getDrillHistory().filter(r => r.id !== id);
        saveData();
        renderDrillHistory();
    }

    function fmtDrillDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    function fmtDrillTime(d) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
    function getDrillCurrentDate() {
        const d = new Date(drillMeta.startDateStr + 'T00:00:00');
        d.setDate(d.getDate() + drillMeta.currentDayOffset);
        return d;
    }
