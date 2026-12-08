// AcornTrade｜個股新聞與「Ask Gemini」長按選單
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 📰 抓取個股最新相關新聞（不限日期區間，僅取最新幾則），沿用「市場事件」分析已有的 Google 新聞 RSS 爬取邏輯，
    // 但額外保留連結網址，讓使用者可以直接點進去閱讀原文。
    // 回傳 { items, failed }：failed=true 代表代理伺服器連線或新聞來源本身出錯（例如被來源網站擋下、回傳非 XML 內容），
    // 和「真的查無相關新聞」是兩種不同狀況，畫面上要顯示不同訊息，使用者才看得出問題出在哪。
    async function tryFetchNewsRss(query, hl, gl, ceid) {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
        const proxyUrl = `${myProxy}${encodeURIComponent(rssUrl)}`;
        const res = await fetch(proxyUrl, { cache: "no-store" });
        if (!res.ok) throw new Error(`proxy http ${res.status}`);
        const xmlText = await res.text();
        const xmlDoc = new DOMParser().parseFromString(xmlText, 'text/xml');
        // 代理伺服器出錯、或來源網站回傳的不是合法 XML（例如被擋下改回傳 HTML 錯誤頁）時，
        // DOMParser 會產生 <parsererror> 節點，這種情況要視為「抓取失敗」，不能當成「查無新聞」處理
        if (xmlDoc.querySelector('parsererror')) throw new Error('rss parse error');
        return Array.from(xmlDoc.querySelectorAll('item'));
    }

async function fetchLatestNewsForTicker(ticker, limit = 8) {
    try {
        const isTaiwanStock = /\.(TW|TWO)$/i.test(ticker);
        const bareCode = ticker.replace(/\.(TW|TWO)$/i, '');
        
        // 台股搜「代號 股價」，美股搜「代號 stock」，以取得最精準的在地新聞
        const query = isTaiwanStock ? `${bareCode} 股價` : `${ticker} stock`;
        const hl = isTaiwanStock ? 'zh-TW' : 'en-US';
        const gl = isTaiwanStock ? 'TW' : 'US';
        const ceid = isTaiwanStock ? 'TW:zh-Hant' : 'US:en';

        // 組合 Google News RSS 網址
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
        
        const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;

        // 注意：這裡不使用 myProxy，直接打 apiUrl
        const res = await fetch(apiUrl, { cache: "no-store" });
        if (!res.ok) throw new Error(`RSS2JSON HTTP ${res.status}`);

        const json = await res.json();
        if (json.status !== 'ok') throw new Error('RSS 解析失敗');

        const items = json.items || [];

        return items.slice(0, limit).map(item => {
            const dateObj = new Date(item.pubDate);
            const pubDateStr = `${String(dateObj.getMonth() + 1).padStart(2, '0')}/${String(dateObj.getDate()).padStart(2, '0')} ${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
            
            // 整理標題與媒體來源 (Google News 的標題格式通常為 "實際標題 - 新聞媒體名稱")
            let title = item.title;
            let publisher = 'Google News';
            const splitIndex = title.lastIndexOf(' - ');
            if (splitIndex !== -1) {
                publisher = title.substring(splitIndex + 3);
                title = title.substring(0, splitIndex);
            }

            return {
                title: title,
                link: item.link,
                publisher: publisher,
                pubDate: pubDateStr,
                timestamp: dateObj.getTime()
            };
        });
    } catch (e) {
        console.error('[新聞抓取失敗]', e);
        return null; 
    }
}

    async function loadTickerDetailNews() {
        const ticker = detailTicker, myToken = ++detailNewsToken;
        const listEl = document.getElementById('detail-news-list');
        listEl.innerHTML = `<div style="color:#666; font-size:12px; padding:20px; text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> 新聞讀取中...</div>`;
        const items = await fetchLatestNewsForTicker(ticker, 8);
        if (myToken !== detailNewsToken || ticker !== detailTicker) return; // 已切換代號，忽略過期結果
        if (items === null) {
            listEl.innerHTML = `<div style="color:#888; font-size:12px; padding:20px; text-align:center; display:flex; flex-direction:column; gap:8px; align-items:center;">
                <span><i class="fa-solid fa-triangle-exclamation" style="color:var(--color-sell)"></i> 新聞讀取失敗，可能是代理伺服器或新聞來源暫時無法連線</span>
                <button type="button" onclick="loadTickerDetailNews()" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:6px 14px; border-radius:6px; font-size:11px; cursor:pointer; font-weight:bold;"><i class="fa-solid fa-rotate-right"></i> 重試</button>
            </div>`;
            return;
        }
        if (items.length === 0) { listEl.innerHTML = `<div style="color:#666; font-size:12px; padding:20px; text-align:center;">查無相關新聞</div>`; return; }
        listEl.innerHTML = items.map(n => {
            const dateStr = !isNaN(n.pubTs) ? new Date(n.pubTs).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' }) : '';
            const metaLine = [n.source, dateStr].filter(Boolean).join(' · ');
            const href = n.link ? escapeHtml(n.link) : '#';
            // 📰 data-* 屬性保留新聞的原始資料，供「長按 → Ask Gemini」功能讀取，不必再從畫面文字反解析
            return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="detail-news-item" data-news-title="${escapeHtml(n.title)}" data-news-meta="${escapeHtml(metaLine)}" data-news-link="${href}">
                <div class="detail-news-title">${escapeHtml(n.title)}</div>
                ${metaLine ? `<div class="detail-news-meta">${escapeHtml(metaLine)}</div>` : ''}
            </a>`;
        }).join('');
    }
    window.loadTickerDetailNews = loadTickerDetailNews;

    /* =========================================
       📰 相關新聞「長按 → Ask Gemini」
       長按（手機觸控／電腦滑鼠按住不放）一則新聞，跳出小選單，點擊「Ask Gemini」會：
       1. 把該新聞所屬的代號設為目前使用中的代號（若不同）
       2. 跳轉到 Gemini 顧問室
       3. 把這則新聞的標題／來源／連結預先帶入提問框（不自動送出），讓使用者可以接著輸入想問的問題
       ========================================= */
    let newsLongPressTimer = null;
    let newsLongPressTriggered = false; // 這次按壓是否已被判定為長按（用來擋掉放開後的 click，避免誤開新聞原文）
    let pendingNewsForGemini = null; // 使用者選定、待帶入 Gemini 提問框的新聞資料

    function openNewsActionPopup(itemEl, clientX, clientY) {
        const popup = document.getElementById('news-action-popup');
        if (!popup || !itemEl) return;
        pendingNewsForGemini = {
            title: itemEl.dataset.newsTitle || '',
            meta: itemEl.dataset.newsMeta || '',
            link: (itemEl.dataset.newsLink && itemEl.dataset.newsLink !== '#') ? itemEl.dataset.newsLink : ''
        };
        document.getElementById('news-action-popup-title').innerText = pendingNewsForGemini.title;
        popup.style.display = 'block';
        // 定位在按壓點附近，並簡單避免超出畫面邊界
        const popupWidth = 240, popupHeightEstimate = 100;
        let left = clientX, top = clientY;
        if (left + popupWidth > window.innerWidth - 10) left = window.innerWidth - popupWidth - 10;
        if (left < 10) left = 10;
        if (top + popupHeightEstimate > window.innerHeight - 10) top = window.innerHeight - popupHeightEstimate - 10;
        if (top < 10) top = 10;
        popup.style.left = left + 'px';
        popup.style.top = top + 'px';
    }
    function closeNewsActionPopup() {
        const popup = document.getElementById('news-action-popup');
        if (popup) popup.style.display = 'none';
    }

    // 📰 附加在下一次 Gemini 提問上的新聞情境（見 askGeminiAboutNews）：改用「提示」的方式帶入，
    // 不直接把整段生成好的 prompt 塞進輸入框——輸入框維持空白讓使用者自己輸入問題，
    // 上方顯示一個可移除的小標籤、placeholder 也會改成提示文字，讓使用者清楚知道「已經附上這則新聞」。
    let pendingNewsContext = null; // {title, meta, link, ticker}，只作用於「下一次」送出的提問，送出後即清空

    function updateNewsContextChipUI() {
        const chip = document.getElementById('news-context-chip'), chipText = document.getElementById('news-context-chip-text'), input = document.getElementById('chat-input');
        if (!chip || !chipText || !input) return;
        if (pendingNewsContext) {
            chip.style.display = 'flex';
            chipText.innerText = `已附上新聞：${pendingNewsContext.title}`;
            input.placeholder = '針對這則新聞，你想問什麼？';
        } else {
            chip.style.display = 'none';
            input.placeholder = '問問 Gemini';
        }
    }
    function clearPendingNewsContext() { pendingNewsContext = null; updateNewsContextChipUI(); }

    function askGeminiAboutNews() {
        if (!pendingNewsForGemini) return;
        const news = pendingNewsForGemini;
        pendingNewsForGemini = null;
        closeNewsActionPopup();
        const newsTicker = detailTicker || currentTicker;
        if (newsTicker && newsTicker !== currentTicker && typeof selectTicker === 'function') selectTicker(newsTicker);
        switchView('view-dashboard', document.querySelectorAll('.menu-item')[0], true);

        pendingNewsContext = { title: news.title, meta: news.meta, link: news.link, ticker: newsTicker };

        // 等 switchView 的換頁／手機滑動動畫大致跑完再更新提示、聚焦輸入框，避免畫面還在切換時搶焦點或捲動位置跑掉
        setTimeout(() => {
            if (typeof closeDashboardGeminiPopup === 'function') closeDashboardGeminiPopup();
            updateNewsContextChipUI();
            const input = document.getElementById('chat-input');
            if (!input) return;
            input.focus();
            input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 260);
    }

    function setupNewsLongPress() {
        const listEl = document.getElementById('detail-news-list');
        if (!listEl) return;
        const LONG_PRESS_MS = 500;

        function cancelTimer() { clearTimeout(newsLongPressTimer); newsLongPressTimer = null; }
        function startPress(e, clientX, clientY) {
            const itemEl = e.target.closest('.detail-news-item');
            if (!itemEl) return;
            newsLongPressTriggered = false;
            cancelTimer();
            newsLongPressTimer = setTimeout(() => {
                newsLongPressTriggered = true;
                if (navigator.vibrate) navigator.vibrate(15);
                openNewsActionPopup(itemEl, clientX, clientY);
            }, LONG_PRESS_MS);
        }

        // 手機：觸控長按
        listEl.addEventListener('touchstart', function (e) {
            const t = e.touches[0];
            startPress(e, t.clientX, t.clientY);
        }, { passive: true });
        listEl.addEventListener('touchmove', cancelTimer, { passive: true });
        listEl.addEventListener('touchend', function (e) { cancelTimer(); if (newsLongPressTriggered) e.preventDefault(); }, { passive: false });
        listEl.addEventListener('touchcancel', cancelTimer, { passive: true });

        // 電腦：改用右鍵直接開啟同一個「Ask Gemini」快捷選單（不用按住不放）
        listEl.addEventListener('contextmenu', function (e) {
            const itemEl = e.target.closest('.detail-news-item');
            if (!itemEl) return;
            e.preventDefault();
            // 若這次是手機長按觸控已經觸發過（部分瀏覽器長按觸控後仍會補發 contextmenu），
            // 這裡只需要擋掉原生選單，不用再開一次，避免重複跳出
            if (newsLongPressTriggered) { newsLongPressTriggered = false; return; }
            openNewsActionPopup(itemEl, e.clientX, e.clientY);
        });

        // 長按觸發後，這次放開手指所產生的 click 不應該再開啟新聞原文連結
        listEl.addEventListener('click', function (e) {
            if (newsLongPressTriggered) { e.preventDefault(); newsLongPressTriggered = false; }
        });

        // 點擊選單以外的地方＝取消，關掉快捷選單
        document.addEventListener('click', function (e) {
            const popup = document.getElementById('news-action-popup');
            if (!popup || popup.style.display !== 'block') return;
            if (!e.target.closest('#news-action-popup') && !e.target.closest('.detail-news-item')) closeNewsActionPopup();
        });
    }
    setupNewsLongPress();
