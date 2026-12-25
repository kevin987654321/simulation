// AcornTrade｜Gemini 顧問室：對話、帳本分析、市場事件分析
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    function parseSimpleMarkdown(text) { return text.replace(/\*\*(.*?)\*\*/g, '<strong style="color:#fff">$1</strong>').replace(/^\s*[\-\*]\s+(.*)$/gim, '• $1').replace(/\n/g, '<br>'); }

    // ⌨️ 打字機效果：以每秒約 50 個字的速度，將 rawText 逐字顯示於 el（每次更新時同步套用 parseSimpleMarkdown）
    // ✨ Gemini 回覆逐漸出現效果（原為打字機逐字顯示，改為柔和的透明漸層淡入）：
    // 先把完整回覆一次轉成最終的 markdown HTML，再走訪其中的文字節點，把文字拆成一個個小片段，
    // 各自包一層 <span class="gemini-fade-chunk">，用 CSS animation-delay 依序錯開淡入時機，
    // 一次性寫入 DOM 後交給 CSS 統一處理淡入節奏（不用 JS 逐格改 innerHTML），動畫更平滑、也更省效能。
    // 🩹 同時修復「輸出時畫面一直被拉到最底部」的問題：這裡不再由本函式負責捲動，捲動與否完全交回使用者自行操作
    // （呼叫端若要在「送出新訊息當下」捲到底，請在呼叫本函式之前自行處理，不要放在輸出過程中）。
    function typewriterRender(el, rawText, charsPerSec = 50, onDone = null) {
        return new Promise(resolve => {
            if (!el || !rawText) { if (el) el.innerHTML = ''; if (onDone) onDone(); resolve(); return; }
            const wrapper = document.createElement('div');
            wrapper.innerHTML = parseSimpleMarkdown(rawText);

            const CHUNK_CHARS = 3; // 每個淡入片段的字元數：太小片段太多效能差、太大會失去「逐漸浮現」的漸進感
            const stepMs = (1000 / charsPerSec) * CHUNK_CHARS; // 相鄰片段之間錯開的時間
            const FADE_MS = 500; // 單一片段本身淡入所需時間，比片段間隔長，讓相鄰片段的淡入互相重疊、銜接更柔順
            let chunkIndex = 0;

            function wrapTextNode(node) {
                const text = node.nodeValue;
                if (!text) return;
                const frag = document.createDocumentFragment();
                for (let i = 0; i < text.length; i += CHUNK_CHARS) {
                    const span = document.createElement('span');
                    span.className = 'gemini-fade-chunk';
                    span.style.animationDelay = (chunkIndex * stepMs) + 'ms';
                    span.textContent = text.slice(i, i + CHUNK_CHARS);
                    frag.appendChild(span);
                    chunkIndex++;
                }
                node.parentNode.replaceChild(frag, node);
            }

            // 先收集所有文字節點再逐一處理，避免邊走訪邊修改 DOM 樹導致節點被跳過
            const textNodes = [];
            (function collect(node) {
                node.childNodes.forEach(child => {
                    if (child.nodeType === Node.TEXT_NODE) textNodes.push(child);
                    else if (child.nodeType === Node.ELEMENT_NODE) collect(child);
                });
            })(wrapper);
            textNodes.forEach(wrapTextNode);

            el.innerHTML = '';
            while (wrapper.firstChild) el.appendChild(wrapper.firstChild);

            const totalMs = chunkIndex > 0 ? (chunkIndex - 1) * stepMs + FADE_MS : 0;
            setTimeout(() => { if (onDone) onDone(); resolve(); }, totalMs);
        });
    }

    // 📖 於 AI 顧問室輸入「使用說明」時攔截並顯示的固定使用說明書（不呼叫 Gemini API）
    const USAGE_MANUAL_TEXT = `**AcornTrade 使用說明書**

**一、帳戶與資料**
- 於左側選單點擊帳戶圖示可進行「快速切換帳戶」或「完整帳號管理」，可新增、刪除、設定密碼保護。
- 「自動雲端同步」開啟後，交易紀錄會自動同步至雲端；亦可於帳號管理頁手動同步。
- 「帳本資料備份與還原」可將所有交易紀錄匯出為本機檔案，或從檔案還原；「匯出對帳報告」可匯出目前帳戶狀態的純文字報告。

**二、交易與自動化**
- 系統會依「手續費費率」與「證交稅率」設定自動計算買賣成本，可於系統設定調整。
- 開啟「停損警示」並設定百分比後，未實現虧損達門檻時會跳出提醒。
- 「股票分割自動偵測」與「股息自動配發」會每天自動查詢一次，偵測到時自動調整持股或入帳股息；開啟「股息再投資」後，入帳股息會自動買回同一標的。
- 送出模擬限價單後，系統會要求選擇有效期限：預設為「無限期」（持續有效直到成交或手動取消），亦可手動指定到期日期，逾期未成交會自動取消。
- 於「歷史帳本」列按下「操作」按鈕可展開選單：「撤銷此筆交易」用於刪除該筆紀錄並重新結算；買進紀錄若目前仍持有該標的，另可選擇「設定停損／停利」，建立自動條件單（觸價後以當時市價自動賣出），可於「待成交限價單」清單中管理與取消。
- 股票分割／合股比例非整數時（如 3:2、1:10）可能產生小數點零股，系統可完整支援小數股數的市值與損益計算；偵測到零股尾數時會詢問是否要以目前市價自動折算為現金。
- 「歷史帳本」表格上方提供篩選列，可依代號（模糊比對）、買賣方向、委託類型（市價／限價／定期定額／停損停利／碎股折算）篩選紀錄，按「清除篩選」可一鍵還原顯示全部紀錄。

**三、圖表與外觀**
- 可切換「K線圖」或「折線圖」顯示個股走勢，K線圖另可設定週期（5分K～月K）。
- 「紅綠反轉」可切換漲跌顏色；「動態十字輔助線」與「轉折節點」可輔助閱讀圖表細節。
- 下單櫃檯圖表與個股走勢圖表左上角的小圖示會依目前市場交易狀態自動變換顏色：綠色代表盤中交易、黃色代表盤前／盤後交易、灰色代表已收盤休市；滑鼠移到圖示上（或手機長按）可看到文字說明。
- 「流光特效強度」可調整卡片邊框光效亮度；手機版可另外授權「陀螺儀權限」，讓光效依裝置傾斜方向呈現。

**四、AI 顧問室**
- 於下方輸入框輸入問題並送出，即可獲得根據您目前持股與市場數據的專業分析。
- 可使用上方的快速提問按鈕：「綜合體檢」針對目前標的的現價、RSI 與走勢動能提供分析。
- 「市場事件」可針對指定時間範圍，詢問該標的這段期間可能發生了什麼事、導致股價出現對應走勢。
- 「歷史帳本」可針對指定時間範圍的歷史交易紀錄進行覆盤分析。
- 「市場事件」與「歷史帳本」按下後只會把標記文字帶入輸入框，可自行補充想問的問題後再送出；送出當下才會跳出時間範圍選擇器。
- 輸入「使用說明」即可隨時查看本說明書。

**五、進階設定**
- 可於「自訂 Proxy / Gemini API Key」欄位填入您自己的服務位址與金鑰，僅儲存於本機瀏覽器。
- 「重置初始帳戶資金」會完全還原帳戶為初始狀態，請謹慎使用。
- 「開發者模式」需輸入開發者密碼方可進入。`;

    function quickAskAI(type) { const prompts = { 'diagnostic': `請針對 ${currentTicker} 當前的現價、RSI 與實際走勢動能進行短線綜合體檢。` }; document.getElementById("chat-input").value = prompts[type] || ""; askAI(); }

    // 📒 「市場事件」「歷史帳本」快速按鈕：只把對應標記文字帶入輸入框，不會立即跳出時間範圍選擇器，
    // 讓使用者可以自行在標記後面補充想問的具體問題；選擇器只會在「實際送出」時才攔截並跳出（見 askAI() 內的標記偵測）。
    // 🩹 修復：先前是直接「覆蓋」輸入框內容，導致（1）已輸入的文字會被整個蓋掉，
    // （2）連續按下「市場事件」與「歷史帳本」時，後按的標記會蓋掉先按的，永遠只剩一個標記。
    // 改為在現有內容「後方追加」該標記（已存在則不重複插入、只聚焦輸入框），讓兩種標記可以同時並存於同一則訊息中。
    function insertQuickAskMarker(markerText, markerRegex) {
        const input = document.getElementById("chat-input");
        const current = input.value;
        if (markerRegex.test(current)) { input.focus(); return; } // 已包含該標記，不重複插入
        const separator = current.length > 0 && !/\s$/.test(current) ? " " : "";
        input.value = current + separator + markerText + " ";
        input.focus();
    }
    function quickAskMarketEvent() { insertQuickAskMarker("(市場事件)", EVENT_MARKER_REGEX); }
    function quickAskLedger() { insertQuickAskMarker("(歷史帳本)", LEDGER_MARKER_REGEX); }

    // 📒 歷史帳本 / 市場事件 標記偵測：訊息中含有對應標記並送出時，攔截並改為請使用者選擇時間範圍（兩者共用同一個選擇器 UI）
    const LEDGER_MARKER_REGEX = /[\(（]\s*歷史帳本\s*[\)）]/;
    const EVENT_MARKER_REGEX = /[\(（]\s*市場事件\s*[\)）]/;
    let pendingLedgerQuery = null; // 非 null 時代表正在等待使用者於選擇器中確認時間範圍
    // 🩹 修復：先前 'ledger' 與 'event' 互斥，同時輸入兩個標記時只有先偵測到的那個會生效，
    // 另一個標記形同被吃掉。改為新增 'both' 模式：兩個標記同時存在時，共用同一個時間範圍選擇器，
    // 確認後「市場事件」與「歷史帳本」兩套分析會依序各自送出一則訊息，讓兩者可以共存。
    let pendingPickerMode = 'ledger'; // 'ledger'（歷史帳本覆盤）／'event'（市場事件詢問）／'both'（兩者皆要），決定確認後要跑哪一套分析邏輯

    function openDashboardGeminiPopup(isPickerOpen) {
        const card = document.getElementById("dash-gemini-reply-card");
        if (!card) return;
        card.classList.add("show");
        card.classList.toggle("picker-open", !!isPickerOpen);
    }
    window.openDashboardGeminiPopup = openDashboardGeminiPopup;

    function closeDashboardGeminiPopup() {
        const card = document.getElementById("dash-gemini-reply-card");
        if (pendingLedgerQuery !== null) {
            cancelLedgerRangePicker();
        }
        if (card) card.classList.remove("show", "picker-open");
    }
    window.closeDashboardGeminiPopup = closeDashboardGeminiPopup;

    async function askAI() {
        const input = document.getElementById("chat-input");

        // 若目前正等待使用者選擇時間範圍，這次按下發送 = 確認範圍並送出分析
        if (pendingLedgerQuery !== null) { confirmLedgerRangeAndSend(); return; }

        const q = input.value.trim(); if(!q) return;

        // 偵測到「(歷史帳本)」與／或「(市場事件)」標記：攔截本次發送，改為顯示時間範圍選擇器。
        // 兩個標記可以同時存在於同一則訊息中，此時以 'both' 模式開啟選擇器，確認後兩套分析都會送出。
        const hasLedgerMarker = LEDGER_MARKER_REGEX.test(q), hasEventMarker = EVENT_MARKER_REGEX.test(q);
        if (hasLedgerMarker && hasEventMarker) { openLedgerRangePicker(q, 'both'); return; }
        if (hasLedgerMarker) { openLedgerRangePicker(q, 'ledger'); return; }
        if (hasEventMarker) { openLedgerRangePicker(q, 'event'); return; }

        // 📖 「使用說明」關鍵字攔截：直接顯示固定使用說明書，不呼叫 Gemini
        if (q === "使用說明") {
            openDashboardGeminiPopup(false);
            const out = document.getElementById("chat-output"), msgId = "ai-" + Date.now();
            out.innerHTML += `${out.innerHTML.trim() ? '<br>' : ''}<span style="color:#fff">> ${q}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[系統手冊]</span> <span id="${msgId}-text" style="color:#ddd"></span></div>`;
            input.value = ""; out.scrollTop = out.scrollHeight;
            await typewriterRender(document.getElementById(`${msgId}-text`), USAGE_MANUAL_TEXT, 50);
            return;
        }

        let key = localStorage.getItem("MY_GEMINI_KEY") || prompt("請輸入 Gemini API Key："); if(!key) return; localStorage.setItem("MY_GEMINI_KEY", key);

        // 📰 若目前附加了新聞情境（見 askGeminiAboutNews）：這次提問改走「新聞專屬」的精簡 prompt，
        // 只聚焦在新聞內容本身回答，刻意不夾帶帳戶／持股／RSI 等一大堆數據，
        // 避免 Gemini 講一兩句就岔題去分析帳戶狀況——除非使用者自己在問題裡明確要求要結合帳戶資訊。
        if (pendingNewsContext) {
            const news = pendingNewsContext;
            pendingNewsContext = null;
            updateNewsContextChipUI();

            openDashboardGeminiPopup(false);
            const out = document.getElementById("chat-output"), msgId = "ai-" + Date.now();
            const displayQuestion = `${q} <span style="color:var(--color-acc)">[新聞：${news.title}]</span>`;
            out.innerHTML += `${out.innerHTML.trim() ? '<br>' : ''}<span style="color:#fff">> ${displayQuestion}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span style="color:#777">分析新聞中...</span></div>`;
            input.value = ""; out.scrollTop = out.scrollHeight;

            const metaLine = news.meta ? `（${news.meta}）` : '';
            const linkLine = news.link ? `\n連結：${news.link}` : '';
            const newsPrompt = `你是一位熟悉市場與產業動態的財經分析師。使用者附上了一則關於 ${news.ticker} 的新聞，請針對這則新聞本身回答使用者的問題。

【重要】除非使用者在問題中明確要求你「結合我的帳戶」「配合我的持股」之類的說法，否則請完全只針對這則新聞本身進行分析與回答，不要主動提及、分析或建議任何關於使用者帳戶、持股、現金、RSI 或其他個人帳務資訊——這次提問的重點是新聞本身，不是帳戶健檢。

【新聞內容】
「${news.title}」${metaLine}${linkLine}

用簡潔專業的口吻回答（字數約 150-200 字內，直接切入重點）。

使用者問題：${q}`;

            await callGeminiAPI(newsPrompt, msgId, out, key, undefined, undefined, q);
            return;
        }

        openDashboardGeminiPopup(false);
        const out = document.getElementById("chat-output"), msgId = "ai-" + Date.now();
        out.innerHTML += `${out.innerHTML.trim() ? '<br>' : ''}<span style="color:#fff">> ${q}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span style="color:#777">分析整體資產與指標中...</span></div>`; input.value = ""; out.scrollTop = out.scrollHeight;

        const rsiDomEl = document.getElementById("rsi-val-display");
        const rsiVal = (typeof currentTickerRSI === 'number' && isFinite(currentTickerRSI))
            ? currentTickerRSI.toFixed(1)
            : ((rsiDomEl && rsiDomEl.innerText) || "--");
        const holding = state.holdings[currentTicker] || { shares: 0, avgPrice: 0 }, rate = getCurrencyMultiplier(currentTicker);
        const holdingValueTWD = holding.shares * currentRealPrice * rate, totalCostTWD = holding.shares * holding.avgPrice * rate, pnlTWD = holdingValueTWD - totalCostTWD;

        // 📊 除了單一 RSI 數值之外，額外提供「實際走勢方向／短線動能」「RSI 近期變化方向」「帳戶淨值趨勢」與
        // 「這筆部位在現金水位中的相對份量」，讓 Gemini 有真正的市況脈絡可以參考，
        // 而不是只看到一個孤立的 RSI 數字，導致不管情況如何都套用同一套「先買20%試水」之類的制式化萬用建議。
        const prices = (stockHistData && stockHistData.prices) || [];
        let trendText = "尚無足夠走勢資料可供判斷";
        if (prices.length >= 2) {
            const first = prices[0], last = prices[prices.length - 1];
            const totalChangePct = (last - first) / first * 100;
            const rangeLabel = (stockHistData.labels && stockHistData.labels.length) ? `${stockHistData.labels[0]}~${stockHistData.labels[stockHistData.labels.length - 1]}` : "目前圖表區間";
            trendText = `${rangeLabel} 區間${totalChangePct >= 0 ? '上漲' : '下跌'} ${Math.abs(totalChangePct).toFixed(1)}%`;
            if (prices.length >= 6) {
                const recentFirst = prices[prices.length - 6], recentLast = prices[prices.length - 1];
                const recentChangePct = (recentLast - recentFirst) / recentFirst * 100;
                trendText += `，其中最近${Math.abs(recentChangePct) >= 0.05 ? `${recentChangePct >= 0 ? '上漲' : '下跌'} ${Math.abs(recentChangePct).toFixed(1)}%` : '幾乎持平'}（短線動能${recentChangePct >= 0.3 ? '偏多' : (recentChangePct <= -0.3 ? '偏空' : '中性')}）`;
            }
        }
        let rsiTrendText = "";
        if (prices.length >= 25) {
            const rsiNow = calculateRSI(prices, 14), rsiPrev = calculateRSI(prices.slice(0, -5), 14);
            if (rsiNow !== null && rsiPrev !== null) rsiTrendText = `，且相較 5 個資料點前的 ${rsiPrev.toFixed(1)}，屬於${rsiNow >= rsiPrev ? '轉強上升中' : '轉弱下降中'}`;
        }
        const navArr = (state.navHistory && state.navHistory.data) ? state.navHistory.data.filter(v => v !== null && v !== undefined) : [];
        let navTrendText = "尚無足夠帳戶淨值歷史";
        if (navArr.length >= 2) {
            const navChangePct = (navArr[navArr.length - 1] - navArr[0]) / navArr[0] * 100;
            navTrendText = `近期${navChangePct >= 0 ? '成長' : '縮水'} ${Math.abs(navChangePct).toFixed(1)}%`;
        }
        // 📉📐 綜合體檢／一般問答一併附上帳戶層級的風險指標（依帳戶淨值歷史紀錄點計算，見 computeMaxDrawdown / computeSharpeRatio）
        const mddVal = computeMaxDrawdown(navArr), sharpeVal = computeSharpeRatio(navArr);
        const mddText = mddVal === null ? "資料不足" : `${(mddVal * 100).toFixed(1)}%`;
        const sharpeText = sharpeVal === null ? "資料不足" : sharpeVal.toFixed(2);
        const positionRatio = (holdingValueTWD + state.cash) > 0 ? (holdingValueTWD / (holdingValueTWD + state.cash) * 100) : 0;

        const fullPrompt = `你是一位專注於數據與風險控管的量化交易顧問，分析風格精準、務實。

請依據下方提供的「市場與帳戶數據」進行評估：
1. 請綜合考量 RSI、價格趨勢、短線動能、帳戶淨值變化、最大回撤與夏普值進行交叉判讀。
2. 根據數據呈現的客觀方向給出具體觀察重點；若指標之間出現分歧，請說明原因並指出下一個關鍵觀察訊號。
3. 請直接針對下方數值與趨勢進行分析，保持內容精煉。

【即時市場與帳戶數據】
• 討論標的: ${currentTicker}
• 當前現價: $${currentRealPrice}
• 14日 RSI 指標: ${rsiVal}${rsiTrendText}
• 價格走勢: ${trendText}
• 帳戶淨值走勢: ${navTrendText}
• 帳戶最大回撤 (MDD): ${mddText}
• 帳戶夏普值 (Sharpe Ratio): ${sharpeText}
• 當前持股數量: ${holding.shares} 股（約占「此標的市值＋現金」的 ${positionRatio.toFixed(0)}%）
• 持股買入均價: $${holding.avgPrice.toFixed(2)}
• 該標的未實現損益: ${getBaseCurrency()} $${Math.floor(pnlTWD).toLocaleString()}
• 帳戶可用現金: ${getBaseCurrency()} $${Math.floor(state.cash - getPendingSettlement(getBaseCurrency())).toLocaleString()}（已扣除待付款與未入帳款項）

請以簡潔專業的口吻回答（約 150-200 字內，直接切入重點，無須重複列舉上述數據）。

用戶問題：${q}`;

        await callGeminiAPI(fullPrompt, msgId, out, key, undefined, undefined, q);
    }

    function buildTodaySystemInstruction() {
        const now = new Date();
        const todayStr = now.toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
        return `系統當前基準日期為 ${todayStr}。所有早於或等於 ${todayStr} 的時間皆屬於已發生的歷史區間。請以 ${todayStr} 作為時間錨點，並完全依據使用者訊息中所附帶的市場報價與新聞摘要進行客觀分析。`;
    }

    // 🧠 多輪對話記憶：Gemini 顧問室的完整對話歷史（使用者提問＋模型回覆），讓後續提問能接續前面聊過的內容，
    // 而不是每次都被當成全新的對話。這裡刻意只保留「乾淨的原始問題」文字（不含每次都重新組裝、
    // 夾帶大量即時數據的完整 prompt），避免歷史記錄裡塞滿過期的數據快照，讓對話歷史單純聚焦在
    // 「聊過什麼」，實際數據仍以「這一輪」送出的 fullPrompt 為準、每次都重新帶入最新數值。
    let geminiConversationHistory = [];

    // 實際呼叫 Gemini API 並將結果渲染到指定訊息節點（一般提問、歷史帳本分析、市場事件分析共用）
    // historyUserText：要存進對話歷史的「乾淨」使用者文字（不含即時數據）
    // 回應以「透明漸層淡入」逐段顯示，模擬一般 AI 軟體的輸出體驗（見 typewriterRender）
    //
    // 🩹 修復：Gemini API 伺服器端不會自動記憶對話，contents 陣列必須嚴格遵守
    // user -> model -> user -> model 的接龍格式。流程改為：
    // 1) 先把「乾淨問題」以 role:"user" 立刻推進全域 geminiConversationHistory；
    // 2) 深拷貝一份歷史做為 payloadContents，避免任何操作污染到全域歷史；
    // 3) 把這一輪真正要送出（已內嵌即時數據／系統指令的完整 fullPrompt）取代掉 payloadContents
    //    最後一筆（也就是剛推入的乾淨問題）——全域歷史裡永遠只留乾淨問題文字，送給 API 的
    //    這份拷貝才帶著完整數據；
    // 4) 送出 payloadContents；
    // 5) 收到回覆後，把 Gemini「這次真的說了什麼」以 role:"model" 存回全域歷史，
    //    確保下一輪的 contents 能維持嚴格的 user/model 交替格式；
    // 6) 若 API 呼叫失敗，把步驟 1 推入的 user 發言 pop() 掉，避免留下沒有回覆配對的懸空紀錄，
    //    導致下一輪歷史出現「連續兩筆 user、中間沒有 model」的錯亂順序。
    //
    // 🩹（第三輪）光靠「告訴 Gemini 今天日期＋這是過去」還是不夠——因為就算 Gemini 接受這是過去的日期，
    // 它自己訓練資料的知識截止日期還是更早，導致它「真的沒有」那段期間的新聞內容可查，只能誠實回答
    // 「無法取得這段期間的新聞報導」。這不是它在鬧脾氣，是真的沒資料。
    // 解法：改用 Gemini API 原生支援的 Google Search grounding 工具（tools: [{ google_search: {} }]），
    // 讓 Gemini 在回答前「真的去網路上搜尋」該期間的實際新聞、財報、總經事件，而不是單純憑訓練記憶回答。
    async function callGeminiAPI(fullPrompt, msgId, out, key, systemInstructionText, useGoogleSearch, historyUserText, replyProcessor) {
        const cleanText = historyUserText || fullPrompt;

        // 1) 立刻把乾淨問題以 user 身分推入全域歷史——不論這次 API 呼叫成功或失敗，
        //    這都是「這一輪使用者實際問了什麼」的正確記錄；失敗時會在 catch 內 pop() 掉。
        geminiConversationHistory.push({ role: 'user', parts: [{ text: cleanText }] });

        try {
            // 2) 深拷貝一份歷史，任何後續操作都只作用在這份拷貝上，不會弄髒全域的 geminiConversationHistory
            const payloadContents = JSON.parse(JSON.stringify(geminiConversationHistory));

            // 3) 把即時數據／系統提示組裝成的完整 fullPrompt，取代掉拷貝陣列最後一筆（剛推入的乾淨問題）
            payloadContents[payloadContents.length - 1] = { role: 'user', parts: [{ text: fullPrompt }] };

            const bodyObj = { contents: payloadContents };
            // 預設一律附上「今天真實日期」的系統指令，除非呼叫端明確傳入其他系統指令內容
            bodyObj.system_instruction = { parts: [{ text: systemInstructionText || buildTodaySystemInstruction() }] };
            if (useGoogleSearch) {
                bodyObj.tools = [{ google_search: {} }]; // 開啟即時網路搜尋，讓回答有真實新聞依據，而非模型憑空推測
            }

            // 4) 送出這份「帶有即時數據」的拷貝
            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${key}`, { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(bodyObj) });
            const json = await res.json();
            if (!res.ok || !json || !json.candidates || !json.candidates[0] || !json.candidates[0].content) {
                throw new Error((json && json.error && json.error.message) || `HTTP ${res.status}`);
            }
            // 有開搜尋工具或思考模式時，回覆可能拆成多個 parts，過濾掉 thought 片段後把文字串起來，避免漏字
            const rawReply = (json.candidates[0].content.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');

            let displayReply = rawReply;
            let historyReply = rawReply;
            let afterRenderFn = null;
            if (typeof replyProcessor === 'function') {
                const processed = replyProcessor(rawReply) || {};
                if (typeof processed.displayText === 'string') displayReply = processed.displayText;
                if (typeof processed.historyText === 'string') historyReply = processed.historyText;
                if (typeof processed.afterRender === 'function') afterRenderFn = processed.afterRender;
            }

            // 5) 把 Gemini 這次「真的說了什麼」以 model 身分存回全域歷史，維持嚴格的 user/model 交替格式
            geminiConversationHistory.push({ role: 'model', parts: [{ text: historyReply }] });

            const msgEl = document.getElementById(msgId);
            msgEl.innerHTML = `<span style="color:var(--color-acc)">[GEMINI]</span> <span id="${msgId}-text" style="color:#ddd"></span>`;
            await typewriterRender(document.getElementById(`${msgId}-text`), displayReply, 50);
            if (afterRenderFn) afterRenderFn(msgEl);
        } catch(e) {
            // 6) 呼叫失敗：退回步驟 1 推入的 user 發言，避免歷史陣列留下沒有回覆配對的懸空紀錄
            geminiConversationHistory.pop();
            document.getElementById(msgId).innerHTML = `<span style="color:var(--color-sell)">連線失敗或 Key 無效</span>`;
        }
    }

    // ---- 歷史帳本時間範圍選擇器 ----

    function formatDateForInput(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

    function setLedgerPickerLockUI(locked) {
        const input = document.getElementById("chat-input"), quickRow = document.getElementById("ai-quick-buttons-row"), sendBtn = document.getElementById("chat-send-btn");
        input.disabled = locked; input.placeholder = locked ? "請於上方選擇時間範圍..." : "問問 Gemini";
        if (quickRow) { quickRow.style.pointerEvents = locked ? "none" : ""; quickRow.style.opacity = locked ? "0.35" : ""; }
        sendBtn.classList.toggle("pending-confirm", locked);
    }

    function openLedgerRangePicker(originalQuestion, mode) {
        pendingLedgerQuery = originalQuestion;
        pendingPickerMode = mode || 'ledger';
        openDashboardGeminiPopup(true);
        setLedgerPickerLockUI(true);

        document.getElementById("lr-title").innerHTML = pendingPickerMode === 'event'
            ? `<i class="fa-solid fa-newspaper" style="color:var(--color-acc)"></i> 選擇要詢問的時間範圍`
            : pendingPickerMode === 'both'
            ? `<i class="fa-solid fa-layer-group" style="color:var(--color-acc)"></i> 選擇時間範圍（市場事件＋歷史帳本）`
            : `<i class="fa-solid fa-clock-rotate-left" style="color:var(--color-acc)"></i> 選擇歷史帳本時間範圍`;

        // 預設帶入最近 30 天
        setLedgerRangePreset('30d');
        document.getElementById("ledger-range-picker").style.display = "flex";
    }

    function setLedgerRangePreset(preset) {
        const now = new Date();
        let start;
        if (preset === 'today') start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        else if (preset === '7d') start = new Date(now.getTime() - 6 * 86400000);
        else if (preset === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
        else if (preset === 'all') start = new Date(2000, 0, 1);
        else start = new Date(now.getTime() - 29 * 86400000); // 預設 30 天

        document.getElementById("lr-start-date").value = formatDateForInput(start);
        document.getElementById("lr-end-date").value = formatDateForInput(now);
        syncDatePickerDisplay(document.getElementById("lr-start-date"));
        syncDatePickerDisplay(document.getElementById("lr-end-date"));

        document.querySelectorAll(".lr-preset-btn").forEach(b => b.classList.toggle("active", b.dataset.preset === preset));
        updateLedgerMatchCount();
    }

    function onLedgerRangeDateChange() {
        document.querySelectorAll(".lr-preset-btn").forEach(b => b.classList.remove("active")); // 手動調整日期後取消預設按鈕的高亮
        updateLedgerMatchCount();
    }

    function getLedgerRangeTimestamps() {
        const startVal = document.getElementById("lr-start-date").value, endVal = document.getElementById("lr-end-date").value;
        if (!startVal || !endVal) return null;
        const startTs = new Date(`${startVal}T00:00:00`).getTime(), endTs = new Date(`${endVal}T23:59:59`).getTime();
        return { startVal, endVal, startTs, endTs };
    }

    function updateLedgerMatchCount() {
        const range = getLedgerRangeTimestamps(), el = document.getElementById("lr-match-count");
        if (!range) { el.innerText = ""; return; }
        if (range.startTs > range.endTs) { el.innerText = "⚠ 起始日期不能晚於結束日期"; return; }
        if (pendingPickerMode === 'event') {
            el.innerText = `將查詢 ${currentTicker} 在此範圍內的價格走勢`;
        } else if (pendingPickerMode === 'both') {
            const count = state.ledger.filter(r => r.timestamp >= range.startTs && r.timestamp <= range.endTs).length;
            el.innerText = `將查詢 ${currentTicker} 的價格走勢，並附上此範圍內共 ${count} 筆交易紀錄`;
        } else {
            const count = state.ledger.filter(r => r.timestamp >= range.startTs && r.timestamp <= range.endTs).length;
            el.innerText = `此範圍內共有 ${count} 筆交易紀錄`;
        }
    }

    function cancelLedgerRangePicker() {
        const restoredText = pendingLedgerQuery;
        pendingLedgerQuery = null;
        document.getElementById("ledger-range-picker").style.display = "none";
        const card = document.getElementById("dash-gemini-reply-card");
        const out = document.getElementById("chat-output");
        if (card) {
            card.classList.remove("picker-open");
            if (!out || !out.innerHTML.trim()) card.classList.remove("show");
        }
        setLedgerPickerLockUI(false);

        const input = document.getElementById("chat-input");
        input.value = restoredText || ""; input.focus();
    }

    async function confirmLedgerRangeAndSend() {
        const range = getLedgerRangeTimestamps();
        if (!range) { alert("請選擇完整的起訖日期"); return; }
        if (range.startTs > range.endTs) { alert("起始日期不能晚於結束日期"); return; }

        let key = localStorage.getItem("MY_GEMINI_KEY") || prompt("請輸入 Gemini API Key："); if(!key) return; localStorage.setItem("MY_GEMINI_KEY", key);

        const mode = pendingPickerMode;
        // 🩹 修復：'both' 模式下訊息中同時含有兩個標記，兩個都要從問題文字中移除，
        // 否則殘留的標記文字會原封不動被送進 prompt。無論哪種模式都直接把兩種標記都清乾淨即可。
        const defaultQuestion = mode === 'event' ? `請幫我分析 ${currentTicker} 這段期間發生了什麼事`
            : mode === 'both' ? `請幫我分析 ${currentTicker} 這段期間發生了什麼事，並覆盤這段期間的交易`
            : "請幫我分析這段期間的交易";
        const cleanQuestion = pendingLedgerQuery.replace(LEDGER_MARKER_REGEX, "").replace(EVENT_MARKER_REGEX, "").trim() || defaultQuestion;

        // 關閉並重置時間範圍選擇器 UI
        pendingLedgerQuery = null;
        document.getElementById("ledger-range-picker").style.display = "none";
        openDashboardGeminiPopup(false);
        setLedgerPickerLockUI(false);
        document.getElementById("chat-input").value = "";

        // 「市場事件」與「歷史帳本」不再互斥：'both' 模式下，兩套分析各自以獨立訊息依序送出，讓兩者共存。
        // 🩹 這裡務必依序 await（不能同時觸發）：callGeminiAPI 會把每一輪的 user/model 對話依序 push 進
        // 全域的 geminiConversationHistory，若兩邊同時進行，會在還沒收到各自回覆前就搶著 push 使用者發言，
        // 導致歷史陣列出現「連續兩筆 user、中間沒有 model」的錯亂順序，違反 Gemini API 要求的嚴格交替格式。
        if (mode === 'event' || mode === 'both') {
            await sendMarketEventAnalysisToGemini(key, cleanQuestion, range);
        }
        if (mode === 'ledger' || mode === 'both') {
            let filtered = state.ledger.filter(r => r.timestamp >= range.startTs && r.timestamp <= range.endTs).sort((a, b) => b.timestamp - a.timestamp);
            const totalMatched = filtered.length;
            const MAX_TRADES = 300; // 避免單次夾帶過多交易紀錄導致 prompt 過大
            let truncated = false;
            if (filtered.length > MAX_TRADES) { filtered = filtered.slice(0, MAX_TRADES); truncated = true; }

            await sendLedgerAnalysisToGemini(key, cleanQuestion, filtered, range, totalMatched, truncated);
        }
    }

    function buildLedgerRangeReportText(filteredLedger, range, totalMatched, truncated) {
        const DIV = "----------------------------------------";
        let lines = [];
        lines.push(`【歷史帳本】時間範圍：${range.startVal} ~ ${range.endVal}（共 ${totalMatched} 筆交易，依時間新到舊排序）`);
        lines.push(DIV);
        if (filteredLedger.length === 0) {
            lines.push("(此時間範圍內查無交易紀錄)");
        } else {
            const curBase = getBaseCurrency();
            filteredLedger.forEach(r => {
                const displayTime = r.timestamp ? getFullFormattedTimeFromDate(r.timestamp) : r.time;
                const actionText = r.action === 'BUY' ? '買進' : '賣出';
                const recBase = r.baseCurrency || 'TWD';
                const dispFee = convertAmount(r.fee || 0, recBase, curBase);
                const dispTotal = convertAmount(r.total || 0, recBase, curBase);
                const dispPnl = (r.realizedPnL !== null && r.realizedPnL !== undefined) ? convertAmount(r.realizedPnL, recBase, curBase) : null;
                const pnlText = dispPnl !== null
                    ? `${dispPnl >= 0 ? '+' : ''}$${Math.floor(dispPnl).toLocaleString()}`
                    : "-";
                lines.push(`[${displayTime}] ${actionText} ${r.ticker}`);
                lines.push(`  成交均價: $${r.price.toFixed(2)}　股數: ${r.shares}`);
                lines.push(`  手續費/稅: $${dispFee.toFixed(1)}`);
                lines.push(`  交割金額(${curBase}): $${Math.floor(dispTotal).toLocaleString()}`);
                lines.push(`  已實現損益(${curBase}): ${pnlText}`);
                lines.push(DIV);
            });
            if (truncated) lines.push(`（交易筆數過多，僅附上最新 ${filteredLedger.length} 筆，範圍內實際共 ${totalMatched} 筆）`);
        }
        return lines.join("\n");
    }

    async function sendLedgerAnalysisToGemini(key, question, filteredLedger, range, totalMatched, truncated) {
        openDashboardGeminiPopup(false);
        const out = document.getElementById("chat-output"), msgId = "ai-" + Date.now();
        const displayQuestion = `${question} <span style="color:var(--color-acc)">[歷史帳本 ${range.startVal} ~ ${range.endVal}，共 ${totalMatched} 筆]</span>`;
        out.innerHTML += `${out.innerHTML.trim() ? '<br>' : ''}<span style="color:#fff">> ${displayQuestion}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span style="color:#777">彙整期間內交易紀錄並分析中...</span></div>`; out.scrollTop = out.scrollHeight;

        const ledgerText = buildLedgerRangeReportText(filteredLedger, range, totalMatched, truncated);
        const fullPrompt = `你是一位講求數據與風險控制的資深華爾街操盤手。請仔細閱讀以下使用者於指定期間內的歷史交易紀錄，針對其操作進行覆盤分析，完整查詢此段時間範圍之情勢後再做回答，用簡潔專業的口吻回答用戶問題（字數約 200 字內）。\n\n${ledgerText}\n\n用戶問題：${question}`;

        // 🩹 這裡務必 await：callGeminiAPI 內部會依序 push user/model 到全域對話歷史，
        // 若不等待完成就讓呼叫端（confirmLedgerRangeAndSend 的 'both' 模式）接著送出下一則分析，
        // 兩邊會同時搶著 push，導致歷史陣列的 user/model 交替順序錯亂
        await callGeminiAPI(fullPrompt, msgId, out, key, undefined, undefined, question);
    }

    // ---- 📰 市場事件：查詢指定標的在指定期間內的價格走勢，交給 Gemini 依其知識推測可能發生的事件 ----

    // 抓取指定標的在指定時間區間內的歷史報價（依區間長短自動選擇資料粒度），供市場事件分析使用
    async function fetchTickerPriceBars(ticker, startTs, endTs) {
        const p1 = Math.floor(startTs / 1000), p2 = Math.floor(endTs / 1000), daysDiff = (p2 - p1) / 86400;
        let interval = '1d'; if (daysDiff <= 1) interval = '5m'; else if (daysDiff <= 7) interval = '30m';
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${p1}&period2=${p2}&interval=${interval}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
            const result = json.chart && json.chart.result && json.chart.result[0]; if (!result) return [];
            const timestamps = result.timestamp || [], quote = result.indicators.quote[0];
            const closes = quote.close || [], highs = quote.high || [], lows = quote.low || [];
            const bars = [];
            for (let i = 0; i < timestamps.length; i++) {
                if (closes[i] === null || closes[i] === undefined) continue;
                bars.push({ t: timestamps[i] * 1000, c: closes[i], h: highs[i] !== null && highs[i] !== undefined ? highs[i] : closes[i], l: lows[i] !== null && lows[i] !== undefined ? lows[i] : closes[i] });
            }
            return bars;
        } catch (e) { return []; }
    }

    // 把價格走勢整理成文字摘要：區間內漲跌幅、最高最低價；若資料點不算太多，額外逐筆列出讓 Gemini 能看到走勢細節
    function buildEventRangeSummaryText(ticker, bars, range) {
        if (!bars || bars.length === 0) return `（查無 ${ticker} 在 ${range.startVal} ~ ${range.endVal} 這段期間的報價資料）`;
        const first = bars[0], last = bars[bars.length - 1];
        const changePct = (last.c - first.c) / first.c * 100;
        const high = Math.max(...bars.map(b => b.h)), low = Math.min(...bars.map(b => b.l));
        let lines = [];
        lines.push(`${ticker}：${range.startVal} ~ ${range.endVal}`);
        lines.push(`起始價 $${first.c.toFixed(2)} → 結束價 $${last.c.toFixed(2)}（${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}%）`);
        lines.push(`期間最高 $${high.toFixed(2)}，最低 $${low.toFixed(2)}`);
        if (bars.length <= 60) {
            lines.push('----------------------------------------');
            bars.forEach(b => lines.push(`[${new Date(b.t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}] $${b.c.toFixed(2)}`));
        }
        return lines.join('\n');
    }

    // 🩹 修復（第四輪）：Gemini 內建的 Google Search grounding 工具在這個環境裡不可靠——
    // 使用者反映即使加了 google_search 工具，Gemini 仍然直接回覆「無法取得該期間的新聞報導」。
    // 與其依賴 Gemini 自己上網搜尋，改成由我們的前端「自己先爬」：
    // 透過現有的 CORS Proxy 抓 Google 新聞 RSS，篩出發布日期落在查詢區間內的真實新聞標題／來源／日期，
    // 直接整理成文字附進 prompt 餵給 Gemini。這樣 Gemini 不需要自己搜尋，只需要根據
    // 我們已經給它、已核實的真實新聞資料做整理與分析，不會再有藉口回覆「無法取得新聞」。
    async function fetchNewsForTickerRange(ticker, range) {
        // .TW / .TWO 結尾視為台股，用中文關鍵字查詢比較容易查到相關新聞；其餘視為美股/國際股，用英文查詢
        const isTaiwanStock = /\.(TW|TWO)$/i.test(ticker);
        const bareCode = ticker.replace(/\.(TW|TWO)$/i, '');
        const query = isTaiwanStock ? `${bareCode} 股價` : `${ticker} stock`;
        const hl = isTaiwanStock ? 'zh-TW' : 'en-US';
        const gl = isTaiwanStock ? 'TW' : 'US';
        const ceid = isTaiwanStock ? 'TW:zh-Hant' : 'US:en';
        
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
        
        try {
            
            const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
            const res = await fetch(apiUrl, { cache: "no-store" });
            
            if (!res.ok) throw new Error(`RSS2JSON HTTP ${res.status}`);
            
            const json = await res.json();
            if (json.status !== 'ok') return [];
            
            const items = json.items || [];
            
            // 篩選發布日期落在查詢區間內（前後各留 1 天緩衝，避免時區誤差漏掉邊界新聞）的新聞
            const bufferMs = 24 * 60 * 60 * 1000;
            const rangeStart = range.startTs - bufferMs, rangeEnd = range.endTs + bufferMs;
            const matched = [];
            
            for (const item of items) {
                const pubTs = new Date(item.pubDate).getTime();
                if (isNaN(pubTs)) continue;
                
                if (pubTs >= rangeStart && pubTs <= rangeEnd) {
                    let title = item.title;
                    let source = 'Google News';
                    
                    // Google 新聞標題常帶有「 - 來源名稱」的結尾，這裡分離出來源字樣，減少雜訊
                    const splitIndex = title.lastIndexOf(' - ');
                    if (splitIndex !== -1) {
                        source = title.substring(splitIndex + 3);
                        title = title.substring(0, splitIndex);
                    }
                    
                    matched.push({ title, source, pubTs });
                }
            }
            
            matched.sort((a, b) => a.pubTs - b.pubTs);
            return matched.slice(0, 10); // 最多帶 10 則，避免給 Gemini 的 prompt 過長
        } catch (e) {
            console.error('[歷史新聞抓取失敗]', e);
            return [];
        }
    }

    // 把爬到的新聞整理成文字清單，附上日期與來源，方便 Gemini（也方便使用者除錯）確認每則新聞的時間點
    function buildNewsSummaryText(newsItems) {
        if (!newsItems || newsItems.length === 0) return null;
        return newsItems.map(n => {
            const dateStr = new Date(n.pubTs).toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
            return `- [${dateStr}]${n.source ? `（${n.source}）` : ''} ${n.title}`;
        }).join('\n');
    }

    async function sendMarketEventAnalysisToGemini(key, question, range) {
        openDashboardGeminiPopup(false);
        const out = document.getElementById("chat-output"), msgId = "ai-" + Date.now();
        const displayQuestion = `${question} <span style="color:var(--color-acc)">[市場事件 ${currentTicker} ${range.startVal} ~ ${range.endVal}]</span>`;
        out.innerHTML += `${out.innerHTML.trim() ? '<br>' : ''}<span style="color:#fff">> ${displayQuestion}</span><br><div id="${msgId}"><span style="color:var(--color-acc)">[GEMINI]</span> <span style="color:#777">查詢期間價格走勢與新聞中...</span></div>`; out.scrollTop = out.scrollHeight;

        const [bars, newsItems] = await Promise.all([
            fetchTickerPriceBars(currentTicker, range.startTs, range.endTs),
            fetchNewsForTickerRange(currentTicker, range)
        ]);
        const summaryText = buildEventRangeSummaryText(currentTicker, bars, range);
        const newsSummaryText = buildNewsSummaryText(newsItems);

        const todayStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
        const daysAgoEnd = Math.max(0, Math.floor((Date.now() - range.endTs) / 86400000));
        const daysAgoText = daysAgoEnd <= 0 ? `近期歷史區間` : `距今約 ${daysAgoEnd} 天前的歷史區間`;

        const marketEventSystemInstruction = buildTodaySystemInstruction() + ` 本次分析區間為 ${range.startVal} 至 ${range.endVal}（${daysAgoText}），相關歷史報價與新聞摘要已由系統預先檢索並附於訊息內，請直接引用以下提供的資料進行歸納與分析。`;

        const newsBlock = newsSummaryText
            ? `【系統檢索之期間相關新聞摘要】\n${newsSummaryText}\n\n請依據上述新聞摘要與下方價格數據，整理影響該期間股價走勢的關鍵因素。`
            : `（系統檢索此期間暫無直接對應的新聞標題，請直接依據下方的價格走勢與波動幅度進行技術面與市場情勢推論。）`;

        const fullPrompt = `你是一位熟悉總體經濟與個股基本面的金融分析師。當前基準日期為 ${todayStr}。使用者想了解「${currentTicker}」在 ${range.startVal} ~ ${range.endVal}（${daysAgoText}）的市場動態與走勢原因。

${newsBlock}

請以簡潔專業的口吻回答（約 200 字內，直接切入重點）。

【${currentTicker} 期間價格數據】
${summaryText}

用戶問題：${question}`;

        await callGeminiAPI(fullPrompt, msgId, out, key, marketEventSystemInstruction, undefined, question);
    }
