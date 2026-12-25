// AcornTrade｜全域 state 與 IndexedDB 帳本儲存
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    const DATA_KEY = "ACORNTRADE_MANUAL_DATA";
    function createFreshAccountState(opts) {
        opts = opts || {};
        const baseCur = (typeof opts.baseCurrency === 'string' && opts.baseCurrency.trim()) ? opts.baseCurrency.trim().toUpperCase() : 'TWD';
        const initCap = (typeof opts.initialCapital === 'number' && isFinite(opts.initialCapital) && opts.initialCapital > 0) ? opts.initialCapital : 1000000;
        const initCur = (typeof opts.initialCapitalCurrency === 'string' && opts.initialCapitalCurrency.trim()) ? opts.initialCapitalCurrency.trim().toUpperCase() : baseCur;
        return {
            baseCurrency: baseCur,
            initialCapital: initCap,
            initialCapitalCurrency: initCur,
            cash: initCap,
            wallet: {},
            holdings: {},
            ledger: [],
            dividends: [],
            lastDividendCheck: 0,
            splits: [],
            lastSplitCheck: 0,
            lastModified: 0,
            recentTickers: ["NVDA", "2330.TW", "TSLA"],
            cardTickers: ["NVDA", "2330.TW"],
            navHistory: { timestamps: [], labels: [], data: [] },
            stopLoss: { enabled: false, percent: 10 },
            limitOrders: [],
            conditionalOrders: [],
            dcaPlans: [],
            lastActiveAt: 0,
            cardTags: {},
            dripEnabled: false,
            unlockedAchievements: [],
            friends: [],
            achvShowcase: [],
            practiceDrills: []
        };
    }
    let state = createFreshAccountState();
    let stopLossAlertShown = false; // 避免同一次觸發反覆彈出警示，虧損回復到門檻之上才會重置
    let currentTicker = localStorage.getItem('LAST_SELECTED_TICKER') || "NVDA";

    // ============================================================
    // 🗄️ 歷史交易紀錄改存 IndexedDB
    // state.ledger 隨著使用時間會累積成非常龐大的陣列，若整包留在 localStorage 的
    // JSON 字串裡，每次存檔（每筆交易、撤銷、補登…）都要把整個帳號資料重新序列化、
    // 寫入一次同步、阻塞主執行緒的 localStorage，長期下來字串會越來越肥、越存越卡，
    // 也更容易撞到 localStorage 每來源約 5-10MB 的容量上限。
    // 因此改成：state.ledger 這個大陣列改寫進 IndexedDB（單一 object store，
    // key 為帳號的 storageKey，value 為該帳號完整的 ledger 陣列）；
    // localStorage 只留下其餘「輕量」欄位（現金、持股、設定…），存取快、體積小。
    // 記憶體中的 state.ledger 用法完全不變（各交易流程仍同步操作陣列），
    // 只有落地存檔／開機讀取這兩處會經過這裡非同步讀寫 IndexedDB。
    // ============================================================
    const LEDGER_IDB_NAME = 'AcornTradeDB', LEDGER_IDB_STORE = 'ledgers', LEDGER_IDB_VERSION = 1;
    let ledgerDbPromise = null;
    function openLedgerDB() {
        if (!window.indexedDB) return Promise.reject(new Error('此瀏覽器不支援 IndexedDB'));
        if (ledgerDbPromise) return ledgerDbPromise;
        ledgerDbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(LEDGER_IDB_NAME, LEDGER_IDB_VERSION);
            req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(LEDGER_IDB_STORE)) req.result.createObjectStore(LEDGER_IDB_STORE); };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return ledgerDbPromise;
    }
    async function idbGetLedger(storageKey) {
        try {
            const db = await openLedgerDB();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(LEDGER_IDB_STORE, 'readonly'), req = tx.objectStore(LEDGER_IDB_STORE).get(storageKey);
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
        } catch (e) { console.error('讀取 IndexedDB 歷史交易紀錄失敗', e); return []; }
    }
    async function idbPutLedger(storageKey, ledger) {
        try {
            const db = await openLedgerDB();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(LEDGER_IDB_STORE, 'readwrite'), req = tx.objectStore(LEDGER_IDB_STORE).put(ledger || [], storageKey);
                req.onsuccess = () => resolve();
                req.onerror = () => reject(req.error);
            });
        } catch (e) { console.error('寫入 IndexedDB 歷史交易紀錄失敗', e); }
    }
    async function idbDeleteLedger(storageKey) {
        try {
            const db = await openLedgerDB();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(LEDGER_IDB_STORE, 'readwrite'), req = tx.objectStore(LEDGER_IDB_STORE).delete(storageKey);
                req.onsuccess = () => resolve();
                req.onerror = () => reject(req.error);
            });
        } catch (e) { console.error('刪除 IndexedDB 歷史交易紀錄失敗', e); }
    }
    // 存檔：ledger 拆出去寫 IndexedDB（非同步、不卡畫面），其餘欄位維持寫入 localStorage
    function persistAccountState(storageKey, stateObj) {
        const { ledger, ...lightState } = stateObj;
        localStorage.setItem(storageKey, JSON.stringify(lightState));
        idbPutLedger(storageKey, ledger || []);
    }
    // 讀取：localStorage 讀輕量欄位、IndexedDB 讀 ledger，合併回傳完整 state；無資料回傳 null
    async function loadAccountStateFull(storageKey) {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return null;
        let lightState;
        try { lightState = JSON.parse(raw); } catch (e) { return null; }
        lightState.ledger = await idbGetLedger(storageKey);
        return lightState;
    }
    // 取得指定帳號「完整」state 的 JSON 字串（含歷史交易紀錄），供雲端同步／變更登入碼等需要完整資料的情境使用：
    // 若是目前使用中的帳號，直接讀記憶體中的 state（ledger 本來就在裡面）；否則合併 localStorage ＋ IndexedDB
    async function getAccountRawStateJSON(acc) {
        if (acc.id === activeAccountId) return JSON.stringify(state);
        const full = await loadAccountStateFull(acc.storageKey);
        return JSON.stringify(full || {});
    }
