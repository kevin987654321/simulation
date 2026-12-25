// AcornTrade｜帳號管理、密碼、開發者後台、快速切換帳戶
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。


    function generateAccountId() { return 'acc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }
    let needsInitialAccountSetup = false;

    function loadAccountsMeta() {
        const rawMeta = localStorage.getItem(ACCOUNTS_META_KEY);
        const rawLegacyData = localStorage.getItem(DATA_KEY);
        ACCOUNTS = [];
        try {
            if (rawMeta) {
                const parsed = JSON.parse(rawMeta);
                if (Array.isArray(parsed)) ACCOUNTS = parsed;
            }
        } catch(e) { ACCOUNTS = []; }

        if (ACCOUNTS.length === 0) {
            if (!rawMeta && !rawLegacyData) {
                // 首次進入且完全沒有本機紀錄：先等待使用者選擇主要貨幣與初始本金，不再強制以台幣開戶
                needsInitialAccountSetup = true;
                activeAccountId = null;
                return;
            }
            // 舊版升級相容：已有 DATA_KEY 紀錄時自動無痛遷移為預設帳號
            needsInitialAccountSetup = false;
            ACCOUNTS = [{ id: generateAccountId(), name: '主帳戶', storageKey: DATA_KEY, baseCurrency: 'TWD', initialCapital: DEFAULT_INITIAL_CAPITAL, initialCapitalCurrency: 'TWD', hasPassword: false, passwordHash: null, syncEnabled: false, requirePasswordOnBoot: true, createdAt: Date.now() }];
            saveAccountsMeta();
        } else {
            needsInitialAccountSetup = false;
        }
        ACCOUNTS.forEach(a => {
            if (typeof a.syncEnabled === 'undefined') a.syncEnabled = false;
            if (typeof a.requirePasswordOnBoot === 'undefined') a.requirePasswordOnBoot = true;
            if (!a.baseCurrency) a.baseCurrency = 'TWD';
            if (!(typeof a.initialCapital === 'number' && isFinite(a.initialCapital) && a.initialCapital > 0)) a.initialCapital = DEFAULT_INITIAL_CAPITAL;
            if (!a.initialCapitalCurrency) a.initialCapitalCurrency = a.baseCurrency;
        });

        activeAccountId = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
        if (!activeAccountId || !ACCOUNTS.find(a => a.id === activeAccountId)) {
            activeAccountId = ACCOUNTS[0].id;
            localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
        }
    }

    function saveAccountsMeta() { localStorage.setItem(ACCOUNTS_META_KEY, JSON.stringify(ACCOUNTS)); }
    function getActiveAccount() { return ACCOUNTS.find(a => a.id === activeAccountId) || ACCOUNTS[0]; }

    async function hashPassword(pwd) {
        try {
            const enc = new TextEncoder().encode('AT_SALT_' + pwd);
            const buf = await crypto.subtle.digest('SHA-256', enc);
            return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch(e) {
            let h = 0; for (let i = 0; i < pwd.length; i++) { h = (h * 31 + pwd.charCodeAt(i)) | 0; }
            return 'fb_' + h;
        }
    }

    // ⚙️ 儲存使用者自訂的 Proxy URL 與 Gemini API Key（皆僅存於本機瀏覽器 localStorage）
    function saveCustomApiSettings() {
        const proxyInput = document.getElementById('cfg-custom-proxy-url').value.trim();
        const keyInput = document.getElementById('cfg-gemini-api-key').value.trim();

        if (proxyInput) { localStorage.setItem('CUSTOM_PROXY_URL', proxyInput); myProxy = proxyInput; }
        else { localStorage.removeItem('CUSTOM_PROXY_URL'); myProxy = DEFAULT_PROXY_URL; }

        if (keyInput) localStorage.setItem('MY_GEMINI_KEY', keyInput);
        else localStorage.removeItem('MY_GEMINI_KEY');

        triggerDynamicFeedback('已儲存自訂 API 設定', 'buy', null, null);
    }

    function loadCustomApiSettingsUI() {
        const proxyEl = document.getElementById('cfg-custom-proxy-url'), keyEl = document.getElementById('cfg-gemini-api-key');
        if (proxyEl) proxyEl.value = localStorage.getItem('CUSTOM_PROXY_URL') || '';
        if (keyEl) keyEl.value = localStorage.getItem('MY_GEMINI_KEY') || '';
    }


    function openPasswordModal({ title, desc, needConfirm = false, onSubmit = null }) {
        return new Promise((resolve) => {
            const overlay = document.getElementById('password-modal-overlay');
            const input1 = document.getElementById('password-modal-input');
            const input2 = document.getElementById('password-modal-input2');
            const errorEl = document.getElementById('password-modal-error');
            const errorText = document.getElementById('password-modal-error-text');
            const confirmBtn = document.getElementById('password-modal-confirm');
            const cancelBtn = document.getElementById('password-modal-cancel');

            document.getElementById('password-modal-title').innerHTML = `<i class="fa-solid fa-lock" style="color:var(--color-acc)"></i> ${title}`;
            document.getElementById('password-modal-desc').innerText = desc || '';
            input1.value = ''; input2.value = ''; errorEl.style.display = 'none';
            input2.style.display = needConfirm ? 'block' : 'none';
            overlay.style.display = 'flex';
            setTimeout(() => input1.focus(), 60);

            function cleanup(result) {
                overlay.style.display = 'none';
                confirmBtn.removeEventListener('click', onConfirm);
                cancelBtn.removeEventListener('click', onCancel);
                input1.removeEventListener('keydown', onKeydown);
                input2.removeEventListener('keydown', onKeydown);
                resolve(result);
            }
            function onCancel() { cleanup(null); }
            async function onConfirm() {
                const val1 = input1.value, val2 = input2.value;
                if (!val1) { errorText.innerText = "請輸入密碼"; errorEl.style.display = 'block'; return; }
                if (needConfirm && val1 !== val2) { errorText.innerText = "兩次輸入的密碼不一致"; errorEl.style.display = 'block'; input2.value=''; input2.focus(); return; }
                if (onSubmit) {
                    const ok = await onSubmit(val1);
                    if (ok === false) { errorText.innerText = "密碼錯誤"; errorEl.style.display = 'block'; input1.value = ''; input1.focus(); return; }
                }
                cleanup(val1);
            }
            function onKeydown(e) { if (e.key === 'Enter') onConfirm(); }
            confirmBtn.addEventListener('click', onConfirm);
            cancelBtn.addEventListener('click', onCancel);
            input1.addEventListener('keydown', onKeydown);
            input2.addEventListener('keydown', onKeydown);
        });
    }

    async function verifyAccountPassword(acc) {
        // 🩹 防卡死機制：若 passwordHash 為 null / 空字串（例如透過掃碼登入時雲端未回傳密碼雜湊導致的異常狀態），
        // 代表本機已無從驗證任何密碼，直接放行，避免帳號因此被永久鎖死、無法刪除或移除密碼保護。
        if (!acc.passwordHash) return true;

        const result = await openPasswordModal({
            title: `輸入「${acc.name}」的密碼`, desc: '此帳號已設定密碼保護',
            onSubmit: async (val) => (await hashPassword(val)) === acc.passwordHash
        });
        return result !== null;
    }

    async function setAccountPassword(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc) return;
        const val = await openPasswordModal({ title: `為「${acc.name}」設定密碼`, desc: '請輸入並確認新密碼（之後切換至此帳號需要輸入）', needConfirm: true });
        if (val === null) return;
        acc.passwordHash = await hashPassword(val); acc.hasPassword = true;
        if (typeof acc.requirePasswordOnBoot === 'undefined') acc.requirePasswordOnBoot = true;
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(`已為「${acc.name}」設定密碼`, 'buy', null, null);
    }

    // 🩹 修復：改名／改密碼屬於「帳號中介資料」異動，不會經過 executeTrade 等交易流程去更新 state.lastModified。
    // 若不主動更新，推送到雲端的 sync 請求會被樂觀鎖判定為「本機資料未比雲端新」而遭拒絕（isOutdated），
    // 導致改名/改密碼永遠同步不到雲端。這裡確保無論改的是不是目前使用中的帳號，都能正確蓋上新時間戳。
    function touchAccountLastModified(accountId) {
        if (accountId === activeAccountId) {
            state.lastModified = Date.now();
            return;
        }
        const acc = ACCOUNTS.find(a => a.id === accountId);
        if (!acc) return;
        try {
            const raw = localStorage.getItem(acc.storageKey);
            if (!raw) return;
            const s = JSON.parse(raw);
            s.lastModified = Date.now();
            localStorage.setItem(acc.storageKey, JSON.stringify(s));
        } catch (e) {}
    }

    // 更改既有密碼：需先驗證舊密碼，再輸入並確認新密碼；若該帳號已啟用雲端同步，同步更新雲端的密碼雜湊
    async function changeAccountPassword(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc || !acc.hasPassword) return;
        const ok = await verifyAccountPassword(acc); if (!ok) return;
        const val = await openPasswordModal({ title: `為「${acc.name}」更改密碼`, desc: '請輸入並確認新密碼', needConfirm: true });
        if (val === null) return;
        acc.passwordHash = await hashPassword(val);
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(`已更改「${acc.name}」的密碼`, 'buy', null, null);
        if (acc.syncEnabled) { touchAccountLastModified(acc.id); cloudSyncAccount(acc.id, { silent: true }); } // 密碼雜湊變更，需同步至雲端供日後驗證
    }

    async function removeAccountPassword(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc || !acc.hasPassword) return;
        const ok = await verifyAccountPassword(acc); if (!ok) return;
        acc.hasPassword = false; acc.passwordHash = null;
        const wasSynced = acc.syncEnabled;
        acc.syncEnabled = false;
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(wasSynced ? `已移除「${acc.name}」的密碼保護，遠端同步也已一併關閉` : `已移除「${acc.name}」的密碼保護`, 'gray', null, null);
    }

    // 開關「啟動時是否需要輸入密碼」；僅已設定密碼的帳號可調整（密碼是此開關的前提）
    function toggleRequirePasswordOnBoot(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc || !acc.hasPassword) return;
        acc.requirePasswordOnBoot = !acc.requirePasswordOnBoot;
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(acc.requirePasswordOnBoot ? `「${acc.name}」啟動 App 時將需要輸入密碼` : `「${acc.name}」啟動 App 時將略過密碼輸入`, 'gray', null, null);
    }

    // --- 🛠️ 開發者雲端管理 (Admin Panel)：直接管理雲端上的所有帳號 ---
    let adminPwdCache = null; // 視窗開啟期間暫存已驗證成功的開發者密碼，避免重複輸入

    async function openAdminPanel() {
        let pwd = adminPwdCache;
        if (!pwd) {
            pwd = prompt('請輸入開發者密碼：');
            if (pwd === null || pwd === '') return;
        }

        const overlay = document.getElementById('admin-panel-overlay');
        const listEl = document.getElementById('admin-panel-list');
        const statusEl = document.getElementById('admin-panel-status');
        listEl.innerHTML = '';
        statusEl.innerText = '正在向雲端驗證並取得帳號清單...';
        overlay.style.display = 'flex';

        const result = await callCloudApi({ action: 'admin_get_all', adminPwd: pwd });

        if (!result || !result.success) {
            statusEl.innerText = '';
            overlay.style.display = 'none';
            adminPwdCache = null;
            alert((result && result.msg) || '開發者密碼錯誤');
            return;
        }

        adminPwdCache = pwd; // 驗證成功後暫存，供後續改名 / 刪除操作直接帶入
        localStorage.setItem('ACHV_DEV_UNLOCKED', 'true'); // 🏆 隱藏成就「開發者 !」：成功以正確密碼進入開發者模式即解鎖
        renderAdminAccountList(result.accounts || []);
        statusEl.innerText = (result.accounts && result.accounts.length) ? '' : '雲端目前沒有任何帳號';
    }

    function closeAdminPanel() {
        document.getElementById('admin-panel-overlay').style.display = 'none';
        adminPwdCache = null; // 關閉視窗即清除暫存的開發者密碼
    }

    function renderAdminAccountList(accounts) {
        const listEl = document.getElementById('admin-panel-list');
        listEl.innerHTML = accounts.map(acc => `
            <div class="glass-panel" id="admin-acc-${acc.accountId}" style="padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <div style="min-width:0; flex:1;">
                    <div class="admin-acc-name" style="font-weight:bold; font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(acc.accountName || '(未命名)')}</div>
                    <div style="font-size:10.5px; color:#666; font-family:monospace; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(acc.accountId)}</div>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                    <button onclick="adminRenameAccount('${acc.accountId}')" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:6px 10px; border-radius:6px; font-size:11px; cursor:pointer; font-weight:bold; white-space:nowrap;">強制改名</button>
                    <button onclick="adminDeleteAccount('${acc.accountId}')" style="background:rgba(255,69,96,0.15); border:1px solid var(--color-sell); color:var(--color-sell); padding:6px 10px; border-radius:6px; font-size:11px; cursor:pointer; font-weight:bold; white-space:nowrap;">強制刪除</button>
                </div>
            </div>
        `).join('');
    }

    async function adminDeleteAccount(targetId) {
        if (!adminPwdCache) return;
        if (!confirm(`確定要從雲端強制刪除帳號「${targetId}」嗎？此操作無法復原！`)) return;

        const result = await callCloudApi({ action: 'admin_delete', adminPwd: adminPwdCache, targetId });
        if (result && result.success) {
            const row = document.getElementById(`admin-acc-${targetId}`);
            if (row) row.remove();
            triggerDynamicFeedback(`已從雲端刪除帳號：${targetId}`, 'sell', null, null);
        } else {
            alert((result && result.msg) || '刪除失敗');
        }
    }

    async function adminRenameAccount(targetId) {
        if (!adminPwdCache) return;
        const newName = prompt('請輸入新的帳號名稱：');
        if (newName === null || newName.trim() === '') return;
        const trimmedName = newName.trim();

        const result = await callCloudApi({ action: 'admin_rename', adminPwd: adminPwdCache, targetId, newName: trimmedName });
        if (result && result.success) {
            const row = document.getElementById(`admin-acc-${targetId}`);
            if (row) { const nameEl = row.querySelector('.admin-acc-name'); if (nameEl) nameEl.innerText = trimmedName; }
            // 🩹 修復：若本機也存在這個帳號，一併更新本機名稱；否則下次自動同步 (scheduleCloudSync / Boot Pull 之外的其他觸發)
            // 會用本機還沒改到的舊名稱去覆蓋雲端，讓開發者模式的強制改名看起來像「沒有真的生效」。
            const localAcc = ACCOUNTS.find(a => a.id === targetId);
            if (localAcc) { localAcc.name = trimmedName; saveAccountsMeta(); renderAccountManagerList(); }
            triggerDynamicFeedback(`已將雲端帳號改名為：${trimmedName}`, 'buy', null, null);
        } else {
            alert((result && result.msg) || '改名失敗');
        }
    }

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    }

    const POPULAR_BASE_CURRENCIES = ['USD', 'TWD', 'JPY', 'HKD', 'EUR', 'GBP', 'CNY', 'AUD', 'CAD', 'SGD'];

    // 🌍 首次進入／新增帳號／設定頁更改主要貨幣 共用設定彈窗
    function openAccountSetupModal(opts) {
        opts = opts || {};
        const mode = opts.mode || 'firstTime'; // 'firstTime' | 'create' | 'changeCurrency'
        const isFirstTime = mode === 'firstTime';
        const isChangeCur = mode === 'changeCurrency';

        return new Promise((resolve) => {
            const overlay = document.getElementById('account-setup-overlay');
            const titleEl = document.getElementById('acct-setup-title');
            const descEl = document.getElementById('acct-setup-desc');
            const nameWrap = document.getElementById('acct-setup-name-wrap');
            const nameInput = document.getElementById('acct-setup-name');
            const curSelect = document.getElementById('acct-setup-currency-select');
            const capWrap = document.getElementById('acct-setup-capital-wrap');
            const capInput = document.getElementById('acct-setup-capital');
            const errEl = document.getElementById('acct-setup-error');
            const errText = document.getElementById('acct-setup-error-text');
            const confirmBtn = document.getElementById('acct-setup-confirm');
            const cancelBtn = document.getElementById('acct-setup-cancel');

            const initialCur = isChangeCur ? String(opts.currentCurrency || getBaseCurrency()).toUpperCase() : '';

            overlay.classList.toggle('acct-setup-first-boot', isFirstTime);
            if (isFirstTime) {
                titleEl.innerHTML = '<i class="fa-solid fa-coins" style="color:var(--color-acc)"></i> 初始化帳戶設定';
                descEl.innerText = '請選擇帳戶的主要計價貨幣並填入初始本金，成就與好友排行將以初始本金倍數計算。';
                confirmBtn.innerText = '開始使用';
            } else if (isChangeCur) {
                titleEl.innerHTML = '<i class="fa-solid fa-coins" style="color:var(--color-acc)"></i> 更改主要貨幣';
                descEl.innerText = '更改主要貨幣後，所有貨幣的持有餘額皆維持不變，僅切換總資產與圖表的計價單位。';
                confirmBtn.innerText = '確認更改';
            } else {
                titleEl.innerHTML = '<i class="fa-solid fa-user-plus" style="color:var(--color-acc)"></i> 新增帳號設定';
                descEl.innerText = '請為新帳號選擇主要計價貨幣並填入初始本金。';
                confirmBtn.innerText = '建立帳號';
            }

            nameWrap.style.display = isChangeCur ? 'none' : 'block';
            capWrap.style.display = isChangeCur ? 'none' : 'block';
            cancelBtn.style.display = isFirstTime ? 'none' : 'inline-block';

            nameInput.value = opts.defaultName || (isFirstTime ? '主帳戶' : '');
            capInput.value = String(opts.defaultCapital || DEFAULT_INITIAL_CAPITAL);
            errEl.style.display = 'none';

            // 乾淨單一選擇器：常用貨幣置頂分組，其餘全球貨幣依序排列
            const popularSet = new Set(POPULAR_BASE_CURRENCIES);
            const popularOpts = POPULAR_BASE_CURRENCIES.map(code => {
                const info = getCurrencyInfo(code);
                const label = info ? `${code} — ${info.name}` : code;
                return `<option value="${code}">${escapeHtml(label)}</option>`;
            }).join('');
            const otherOpts = ALL_CURRENCIES
                .filter(c => !popularSet.has(c.code))
                .map(c => `<option value="${c.code}">${escapeHtml(`${c.code} — ${c.name}`)}</option>`)
                .join('');
            curSelect.innerHTML =
                `<option value="" disabled${!initialCur ? ' selected' : ''}>請選擇主要貨幣</option>` +
                `<optgroup label="常用貨幣">${popularOpts}</optgroup>` +
                `<optgroup label="其他貨幣">${otherOpts}</optgroup>`;
            curSelect.value = initialCur || '';
            curSelect.classList.toggle('is-placeholder', !curSelect.value);

            overlay.style.display = 'flex';

            function onCurChange() {
                curSelect.classList.toggle('is-placeholder', !curSelect.value);
                if (curSelect.value) errEl.style.display = 'none';
            }
            function cleanup(result) {
                overlay.style.display = 'none';
                overlay.classList.remove('acct-setup-first-boot');
                confirmBtn.removeEventListener('click', onConfirm);
                cancelBtn.removeEventListener('click', onCancel);
                curSelect.removeEventListener('change', onCurChange);
                capInput.removeEventListener('keydown', onKeydown);
                nameInput.removeEventListener('keydown', onKeydown);
                resolve(result);
            }
            function onCancel() {
                if (isFirstTime) return;
                cleanup(null);
            }
            function onConfirm() {
                const code = String(curSelect.value || '').trim().toUpperCase();
                if (!code) {
                    errText.innerText = '請選擇主要貨幣';
                    errEl.style.display = 'block';
                    curSelect.focus();
                    return;
                }
                if (isChangeCur) {
                    cleanup({ baseCurrency: code });
                    return;
                }
                const capRaw = String(capInput.value || '').replace(/,/g, '').trim();
                const capital = parseFloat(capRaw);
                if (!isFinite(capital) || capital <= 0) {
                    errText.innerText = '請輸入大於 0 的初始本金';
                    errEl.style.display = 'block';
                    capInput.focus();
                    return;
                }
                const name = nameInput.value.trim() || (isFirstTime ? '主帳戶' : `帳戶 ${ACCOUNTS.length + 1}`);
                cleanup({ name, baseCurrency: code, initialCapital: Math.round(capital * 100) / 100 });
            }
            function onKeydown(e) { if (e.key === 'Enter') onConfirm(); }

            confirmBtn.addEventListener('click', onConfirm);
            cancelBtn.addEventListener('click', onCancel);
            curSelect.addEventListener('change', onCurChange);
            capInput.addEventListener('keydown', onKeydown);
            nameInput.addEventListener('keydown', onKeydown);
        });
    }

    // ⚙️ 在設定頁更改目前帳號的主要貨幣（所有貨幣餘額完全不變動，僅切換計價基準）
    async function openChangeBaseCurrencyModal() {
        const curBase = getBaseCurrency();
        const picked = await openAccountSetupModal({ mode: 'changeCurrency', currentCurrency: curBase });
        if (!picked || !picked.baseCurrency) return;
        await changeBaseCurrency(picked.baseCurrency);
    }

    async function changeBaseCurrency(newBaseRaw) {
        const newBase = String(newBaseRaw || '').trim().toUpperCase();
        const oldBase = getBaseCurrency();
        if (!newBase || newBase === oldBase) return;

        const [rOld, rNew] = await Promise.all([ensureCurrencyRate(oldBase), ensureCurrencyRate(newBase)]);
        if (!rOld || !rNew) {
            alert(`無法取得「${newBase}」的即時匯率，請確認幣別代碼後再試。`);
            return;
        }

        // 各貨幣的持有金額完全維持不變：原主要貨幣餘額移入 wallet，新主要貨幣餘額自 wallet 取出作為 cash
        const oldCash = Number(state.cash) || 0;
        state.wallet = state.wallet || {};
        if (Math.abs(oldCash) > 0.0001) {
            state.wallet[oldBase] = (state.wallet[oldBase] || 0) + oldCash;
        } else {
            delete state.wallet[oldBase];
        }
        const newCash = state.wallet[newBase] || 0;
        delete state.wallet[newBase];
        state.cash = newCash;
        state.baseCurrency = newBase;

        const acc = getActiveAccount();
        if (acc) {
            acc.baseCurrency = newBase;
            saveAccountsMeta();
        }

        // 清除貨幣轉換欄位手動標記，讓預設來源同步到新主要貨幣
        const fxFrom = document.getElementById('fx-from-input');
        const fxTo = document.getElementById('fx-to-input');
        if (fxFrom) delete fxFrom.dataset.userEdited;
        if (fxTo) delete fxTo.dataset.userEdited;

        rebuildNavHistoryFromLedger();
        state.lastModified = Date.now();
        updateBaseCurrencyUI();
        saveData();
        renderCurrencyInventory();
        renderLedgerTable();
        renderDividendsTable();
        renderDcaPlansList();
        renderAccountManagerList();
        renderAchievementsPage();
        validateSharesInput();
        recalculateOrder();
        triggerDynamicFeedback(`主要貨幣已更改為 ${newBase}（各貨幣餘額維持不變）`, 'buy', null, null);
    }

    // --- 帳號 CRUD ---
    async function createAccount() {
        const nameInput = document.getElementById('new-account-name');
        const setup = await openAccountSetupModal({
            mode: 'create',
            defaultName: nameInput ? nameInput.value.trim() : '',
            defaultCapital: DEFAULT_INITIAL_CAPITAL
        });
        if (!setup) return;

        const name = setup.name || `帳戶 ${ACCOUNTS.length + 1}`;
        const baseCur = setup.baseCurrency;
        const initCap = setup.initialCapital;
        const id = generateAccountId(), storageKey = `ACORNTRADE_DATA_${id}`;
        ACCOUNTS.push({
            id, name, storageKey,
            baseCurrency: baseCur,
            initialCapital: initCap,
            initialCapitalCurrency: baseCur,
            hasPassword: false, passwordHash: null, syncEnabled: false, requirePasswordOnBoot: true,
            createdAt: Date.now()
        });
        saveAccountsMeta();

        const freshState = createFreshAccountState({ baseCurrency: baseCur, initialCapital: initCap, initialCapitalCurrency: baseCur });
        persistAccountState(storageKey, freshState);
        ensureCurrencyRate(baseCur);

        if (nameInput) nameInput.value = '';
        renderAccountManagerList();
        triggerDynamicFeedback(`已建立新帳號：${name}（${baseCur} ${Math.round(initCap).toLocaleString()}）`, 'buy', null, null);
    }

    function renameAccount(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc) return;
        const newName = prompt("請輸入新的帳號名稱：", acc.name);
        if (newName === null) return;
        const trimmed = newName.trim(); if (!trimmed) return;
        acc.name = trimmed; saveAccountsMeta(); renderAccountManagerList();
        if (acc.syncEnabled) { touchAccountLastModified(acc.id); cloudSyncAccount(acc.id, { silent: true }); } // 以 accountId 為主鍵更新雲端，不會新增一行
    }

    // 註銷帳號時，若該帳號已啟用雲端同步，讓使用者選擇：一併刪除雲端資料 / 僅刪除本機資料（保留雲端，可日後憑登入碼取回） / 取消
    function openAccountDeleteChoiceModal(accName) {
        return new Promise((resolve) => {
            const overlay = document.getElementById('delete-choice-overlay');
            document.getElementById('delete-choice-account-name').innerText = accName;
            const bothBtn = document.getElementById('delete-choice-both');
            const localBtn = document.getElementById('delete-choice-local');
            const cancelBtn = document.getElementById('delete-choice-cancel');
            overlay.style.display = 'flex';

            function cleanup(result) {
                overlay.style.display = 'none';
                bothBtn.removeEventListener('click', onBoth);
                localBtn.removeEventListener('click', onLocal);
                cancelBtn.removeEventListener('click', onCancel);
                resolve(result);
            }
            function onBoth() { cleanup('both'); }
            function onLocal() { cleanup('local'); }
            function onCancel() { cleanup(null); }
            bothBtn.addEventListener('click', onBoth);
            localBtn.addEventListener('click', onLocal);
            cancelBtn.addEventListener('click', onCancel);
        });
    }

    // 僅註銷雲端帳號：刪除雲端上該帳號的資料並關閉本機的遠端同步標記，但完整保留本機帳號與所有本機資料
    async function deleteCloudOnlyAccount(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc || !acc.syncEnabled) return;
        if (acc.hasPassword) { const ok = await verifyAccountPassword(acc); if (!ok) return; }
        if (!confirm(`確定要僅註銷「${acc.name}」的雲端帳號嗎？\n雲端上的資料將被永久刪除且無法復原，但本機資料會完整保留。`)) return;

        triggerDynamicFeedback('正在刪除雲端資料...', 'gray', null, null);
        const result = await callCloudApi({ action: 'delete', accountId: acc.id });
        if (!result || !result.success) { triggerDynamicFeedback((result && result.msg) || '雲端資料刪除失敗', 'sell', null, null); return; }

        acc.syncEnabled = false;
        saveAccountsMeta(); renderAccountManagerList();
        triggerDynamicFeedback(`已僅註銷「${acc.name}」的雲端帳號，本機資料已保留`, 'gray', null, null);
    }

    async function deleteAccount(accountId) {
        const acc = ACCOUNTS.find(a => a.id === accountId); if (!acc) return;
        if (ACCOUNTS.length <= 1) { alert("至少須保留一個帳號，無法註銷！"); return; }
        if (acc.hasPassword) { const ok = await verifyAccountPassword(acc); if (!ok) return; }
        if (!confirm(`確定要註銷帳號「${acc.name}」嗎？\n此帳號的所有現金、持倉、交易與股息紀錄將被永久刪除，且無法復原！`)) return;

        if (acc.syncEnabled) {
            const choice = await openAccountDeleteChoiceModal(acc.name);
            if (!choice) return; // 使用者取消
            if (choice === 'both') {
                triggerDynamicFeedback('正在刪除雲端資料...', 'gray', null, null);
                const result = await callCloudApi({ action: 'delete', accountId: acc.id });
                if (!result || !result.success) {
                    if (!confirm((result && result.msg) || '雲端資料刪除失敗，是否仍要繼續刪除本機帳號？')) return;
                }
            }
        }

        localStorage.removeItem(acc.storageKey);
        await idbDeleteLedger(acc.storageKey); // 🩹 一併清除該帳號存在 IndexedDB 的歷史交易紀錄，避免殘留佔用空間
        ACCOUNTS = ACCOUNTS.filter(a => a.id !== accountId);
        saveAccountsMeta();

        if (activeAccountId === accountId) {
            activeAccountId = null;
            await switchAccount(ACCOUNTS[0].id);
        } else {
            renderAccountManagerList();
        }
        triggerDynamicFeedback(`已註銷帳號：${acc.name}`, 'sell', null, null);
    }

    async function switchAccount(accountId) {
        if (accountId === activeAccountId) return;
        const target = ACCOUNTS.find(a => a.id === accountId); if (!target) return;

        // 🩹 修復「切換帳號在刷新頁面前好友列表會錯亂」：切換前先把舊帳號還在去抖動計時器裡、尚未送出的
        // 雲端同步（例如剛新增的好友／展示櫃異動）立即補推出去，避免計時器帶著舊帳號的資料在切換後才觸發，
        // 也避免異動因為還沒送出就被切換掉而遺失
        await flushPendingCloudSync();

        if (target.hasPassword) { const ok = await verifyAccountPassword(target); if (!ok) return; }

        // 🩹 切換帳號前先關閉好友詳細資料 Modal 並清空目前選取的好友 id，避免殘留上一個帳號查詢到的畫面
        currentFriendDetailId = null;
        const friendDetailOverlay = document.getElementById('friend-detail-overlay');
        if (friendDetailOverlay) friendDetailOverlay.style.display = 'none';

        activeAccountId = target.id;
        localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);

        await loadAccountState();
        ensureCurrencyRate(getBaseCurrency());
        const fxFrom = document.getElementById('fx-from-input');
        const fxTo = document.getElementById('fx-to-input');
        if (fxFrom) delete fxFrom.dataset.userEdited;
        if (fxTo) delete fxTo.dataset.userEdited;
        updateBaseCurrencyUI();
        updateLiveNavNode();
        rebuildNavHistoryFromLedger();
        updateAllViews(true);
        updateStopLossSettingsUI(); updateDripSettingsUI();
        renderCards();
        renderRecentTickers();
        renderAccountManagerList();
        renderPendingLimitOrders();
        renderDcaPlansList();
        renderCurrencyInventory();
        validateSharesInput();
        recalculateOrder();

        fetchHoldingsPrices().then(() => { updateLiveNavNode(); updateAllViews(true); checkDcaPlans(); });
        fetchAllCardsData();
        checkDividendsIfDue();
        checkSplitsIfDue();

        triggerDynamicFeedback(`已切換至帳號：${target.name}`, 'buy', null, null);

        checkAchievements();
        renderAchievementsPage();
        renderFriendsList();
    }

    function updateSettingsAccountLabel() {
        const el = document.getElementById('settings-current-account-name');
        if (el) { const acc = getActiveAccount(); el.innerText = acc ? acc.name : '--'; }
    }

    function renderAccountManagerList() {
        updateSettingsAccountLabel();
        renderQuickAccountSwitcher();
        const container = document.getElementById('accounts-list-container');
        if (!container) return;
        container.innerHTML = ACCOUNTS.map(acc => {
            const isActive = acc.id === activeAccountId;
            const accBase = acc.baseCurrency || 'TWD';
            const accInitCap = (typeof acc.initialCapital === 'number' && acc.initialCapital > 0) ? acc.initialCapital : DEFAULT_INITIAL_CAPITAL;
            const accInitCur = acc.initialCapitalCurrency || accBase;
            return `<div class="glass-panel account-row ${isActive ? 'active-account' : ''}">
                <div style="display:flex; flex-direction:column; gap:4px; min-width:140px;">
                    <div style="font-weight:bold; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span>${acc.name}</span>
                        ${isActive ? '<span style="font-size:10px; background:rgba(0,212,255,0.15); color:var(--color-acc); padding:2px 6px; border-radius:4px; font-weight:bold;">使用中</span>' : ''}
                        <span style="font-size:10px; background:rgba(255,255,255,0.08); color:#ccc; padding:2px 6px; border-radius:4px; font-family:monospace;">${accBase}</span>
                        ${acc.hasPassword ? '<i class="fa-solid fa-lock" style="color:#888; font-size:11px;" title="已設定密碼"></i>' : ''}
                        ${acc.syncEnabled ? '<i class="fa-solid fa-cloud" style="color:var(--color-buy); font-size:11px;" title="已啟用遠端同步"></i>' : ''}
                    </div>
                    <div style="font-size:10px; color:#777;">初始本金：${accInitCur} ${Math.round(accInitCap).toLocaleString()} · 建立於 ${new Date(acc.createdAt).toLocaleDateString()}</div>
                    <div onclick="copyAccountLoginCode('${acc.id}')" title="點擊複製登入碼" style="font-size:10px; color:#666; cursor:pointer; display:flex; align-items:center; gap:5px; width:fit-content;">
                        <i class="fa-solid fa-copy" style="font-size:9px; color:#555;"></i>
                        <span>登入碼: <span style="color:#999; font-family:monospace;">${acc.id}</span></span>
                    </div>
                    <label style="display:flex; align-items:center; gap:8px; margin-top:2px; cursor:pointer;">
                        <span class="switch" style="transform:scale(0.72); transform-origin:left center;">
                            <input type="checkbox" ${acc.syncEnabled ? 'checked' : ''} onclick="toggleAccountSync('${acc.id}')">
                            <span class="slider"></span>
                        </span>
                        <span style="font-size:10.5px; color:#888;">遠端登入 / 雲端同步</span>
                    </label>
                    ${acc.hasPassword ? `<label style="display:flex; align-items:center; gap:8px; margin-top:2px; cursor:pointer;">
                        <span class="switch" style="transform:scale(0.72); transform-origin:left center;">
                            <input type="checkbox" ${acc.requirePasswordOnBoot !== false ? 'checked' : ''} onclick="toggleRequirePasswordOnBoot('${acc.id}')">
                            <span class="slider"></span>
                        </span>
                        <span style="font-size:10.5px; color:#888;">啟動 App 時需要輸入密碼</span>
                    </label>` : ''}
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
                    ${!isActive ? `<button class="account-action-btn accent" onclick="switchAccount('${acc.id}')">切換</button>` : ''}
                    <button class="account-action-btn" onclick="renameAccount('${acc.id}')">重新命名</button>
                    ${acc.hasPassword
                        ? `<button class="account-action-btn" onclick="changeAccountPassword('${acc.id}')">更改密碼</button>
                           <button class="account-action-btn" onclick="removeAccountPassword('${acc.id}')">移除密碼</button>`
                        : `<button class="account-action-btn" onclick="setAccountPassword('${acc.id}')">設定密碼</button>`}
                    ${acc.syncEnabled ? `<button class="account-action-btn" onclick="manualSyncAccount('${acc.id}')" id="manual-sync-btn-${acc.id}"><i class="fa-solid fa-cloud-arrow-up"></i> 手動同步</button>` : ''}
                    ${acc.syncEnabled ? `<button class="account-action-btn" onclick="changeAccountLoginCode('${acc.id}')">修改登入碼</button>` : ''}
                    ${acc.syncEnabled ? `<button class="account-action-btn danger" onclick="deleteCloudOnlyAccount('${acc.id}')">僅註銷雲端</button>` : ''}
                    <button class="account-action-btn danger" onclick="deleteAccount('${acc.id}')">註銷</button>
                </div>
            </div>`;
        }).join('');
    }

    // 複製帳號的登入碼 (accountId) 到剪貼簿，供遠端登入時輸入使用
    function copyAccountLoginCode(accountId) {
        const doFeedback = () => triggerDynamicFeedback('已複製登入碼', 'gray', null, null);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(accountId).then(doFeedback).catch(() => {
                const ta = document.createElement('textarea');
                ta.value = accountId; document.body.appendChild(ta); ta.select();
                try { document.execCommand('copy'); } catch (e) {}
                document.body.removeChild(ta);
                doFeedback();
            });
        } else {
            const ta = document.createElement('textarea');
            ta.value = accountId; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch (e) {}
            document.body.removeChild(ta);
            doFeedback();
        }
    }

    // --- 📌 設定頁置頂展開式快速切換帳戶元件 ---
    // 🩹 修復展開/收合動畫卡頓、僵硬的問題：原本 max-height 是直接動畫到一個固定的較大數值（420px），
    // 但實際內容通常遠矮於這個數值，導致畫面早早就已經長到「內容真實高度」而停止變化，
    // 剩下的動畫時間看起來像是卡住不動——因為過場曲線是依「宣告的 420px」分佈時間，而不是依實際可見高度分佈。
    // 改為動態量測內容的實際高度（scrollHeight）並動畫到該精確數值，讓過場曲線與畫面實際變化的高度完全對應，才會滑順。
    const QAS_MAX_CAP = 420; // 帳號數量極多時的高度上限，超過則於展開後改為可捲動
    function toggleQuickAccountSwitcher() {
        const panel = document.getElementById('qas-panel');
        const body = panel.querySelector('.qas-body');
        const expanding = !panel.classList.contains('expanded');

        // 若前一次展開/收合的動畫尚未完全結束（transitionend 監聽器還掛著），先清掉避免互相干擾
        if (body._qasTransitionHandler) {
            body.removeEventListener('transitionend', body._qasTransitionHandler);
            body._qasTransitionHandler = null;
        }

        if (expanding) {
            renderQuickAccountSwitcher();
            panel.classList.add('expanded');
            const targetHeight = Math.min(body.scrollHeight, QAS_MAX_CAP);
            body.style.overflowY = body.scrollHeight > QAS_MAX_CAP ? 'auto' : 'hidden';
            body.style.maxHeight = targetHeight + 'px';
            const handler = (e) => {
                if (e.propertyName !== 'max-height') return;
                body.removeEventListener('transitionend', handler);
                body._qasTransitionHandler = null;
                // 展開動畫結束後，若內容本來就沒超過上限，改回 none：日後帳號列表若異動，高度可自動貼合，不會被鎖死的舊數值裁切
                if (body.scrollHeight <= QAS_MAX_CAP) body.style.maxHeight = 'none';
            };
            body._qasTransitionHandler = handler;
            body.addEventListener('transitionend', handler);
        } else {
            // 收合前，先把目前高度（可能已是 'none'）鎖定成明確的 px 數值，強制 reflow 後再動畫到 0，
            // 這樣瀏覽器才有正確的起始值可以過渡，而不是直接從不存在的 auto 瞬間消失
            body.style.maxHeight = body.scrollHeight + 'px';
            void body.offsetHeight;
            panel.classList.remove('expanded');
            body.style.maxHeight = '0px';
        }
    }

    function renderQuickAccountSwitcher() {
        const nameEl = document.getElementById('qas-current-name');
        const active = getActiveAccount();
        if (nameEl) nameEl.innerText = active ? active.name : '--';

        const list = document.getElementById('qas-list');
        if (!list) return;
        list.innerHTML = ACCOUNTS.map(acc => {
            const isActive = acc.id === activeAccountId;
            return `<div class="qas-item ${isActive ? 'qas-active' : ''}" onclick="${isActive ? '' : `switchAccount('${acc.id}')`}">
                <div class="qas-item-name">
                    ${acc.hasPassword ? '<i class="fa-solid fa-lock" style="font-size:10px; color:#888;"></i>' : ''}
                    <span>${acc.name}</span>
                </div>
                ${isActive ? '<span style="font-size:10px; background:rgba(0,212,255,0.15); color:var(--color-acc); padding:2px 6px; border-radius:4px; font-weight:bold; flex-shrink:0;">使用中</span>' : '<i class="fa-solid fa-right-left" style="color:#666; font-size:11px; flex-shrink:0;"></i>'}
            </div>`;
        }).join('');
    }
