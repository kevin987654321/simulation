// AcornTrade｜好友系統
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 👥 好友系統：好友的登入碼 (accountId) 儲存在「目前帳號自身的 state.friends」，
    // 隨帳號資料一起存本機並透過 scheduleCloudSync 同步雲端 —— 好友清單綁定的是「帳號」，
    // 換一個本機帳號或在別的裝置登入同一個帳號都會看到一致的好友清單，而不是綁定在這台裝置上
    // 向雲端查詢對方的公開資料 / 檢視好友詳情時使用
    // ⚠️ 需要 GAS 後端支援 action: 'get_public_profile'，回傳
    //    { success, displayName, totalAssets, winRate, unlockedAchievements: [id,...], achvShowcase: [id,...] }
    // 🤝 新增好友時改用 action: 'add_friend_mutual'（payload 多帶 myAccountId、myName），
    //    後端除了回傳同上欄位，還要把「我」寫進對方帳號 state.friends 裡，達成雙向互加
    // ============================================================
    function getFriendsList() { return state.friends || []; }
    function saveFriendsList(list) {
        state.friends = list;
        state.lastModified = Date.now();
        saveData();
        flushPendingCloudSync(); // 🩹 好友新增/移除屬於低頻操作，立即同步，避免使用者新增好友後很快切換帳號或關閉分頁導致沒送出
    }

    async function addFriendByCode() {
        const code = prompt('請輸入對方的登入碼 (Account ID)：');
        if (!code) return;
        const trimmed = code.trim();
        if (trimmed === activeAccountId) { alert('不能將自己加為好友'); return; }
        const list = getFriendsList();
        if (list.some(f => f.id === trimmed)) { alert('這位好友已經在清單中了'); return; }

        triggerDynamicFeedback('正在新增好友...', 'gray', null, null);
        const myAcc = getActiveAccount();
        // 🤝 使用 add_friend_mutual：查詢對方公開資料的同時，也請雲端把「我」加進對方的好友清單，達成雙向互加，
        // 不需要對方手動再輸入一次我的登入碼
        const result = await callCloudApi({ action: 'add_friend_mutual', accountId: trimmed, myAccountId: activeAccountId, myName: (myAcc && myAcc.name) || activeAccountId });
        if (!result || !result.success) {
            alert((result && result.msg) || '找不到這個登入碼，或對方尚未啟用雲端同步');
            return;
        }
        list.push({ id: trimmed, name: result.displayName || trimmed });
        saveFriendsList(list);
        triggerDynamicFeedback(`已新增好友：${result.displayName || trimmed}（對方也會自動看到你）`, 'buy', null, null);
        renderFriendsList();
    }

    function removeFriendById(id) {
        if (!confirm('確定要移除這位好友嗎？')) return;
        saveFriendsList(getFriendsList().filter(f => f.id !== id));
        renderFriendsList();
    }

    async function renderFriendsList() {
        const container = document.getElementById('friends-list-container');
        if (!container) return;
        const list = getFriendsList();
        if (list.length === 0) { container.innerHTML = `<div style="text-align:center; color:#666; font-size:12px; padding:30px 0;">尚未新增任何好友</div>`; return; }

        container.innerHTML = list.map(f => `
            <div class="glass-panel" style="padding:12px 14px; display:flex; align-items:center; gap:12px; cursor:pointer;" onclick="openFriendDetail('${f.id}')">
                <i class="fa-solid fa-circle-user" style="font-size:24px; color:var(--color-acc);"></i>
                <div style="min-width:0; flex:1;">
                    <div style="font-weight:bold; font-size:13px;">${f.name}</div>
                    <div style="font-size:10.5px; color:#777;">登入碼: ${f.id}</div>
                </div>
                <i class="fa-solid fa-chevron-right" style="color:#555; font-size:12px;"></i>
            </div>
        `).join('');
    }

    let currentFriendDetailId = null;
    async function openFriendDetail(id) {
        currentFriendDetailId = id;
        const overlay = document.getElementById('friend-detail-overlay');
        overlay.style.display = 'flex';
        document.getElementById('friend-detail-name').innerText = '讀取中...';
        document.getElementById('friend-detail-assets').innerText = '--';
        document.getElementById('friend-detail-winrate').innerText = '--';
        document.getElementById('friend-detail-achv-count').innerText = '';
        document.getElementById('friend-detail-achv-list').innerHTML = '';

        const result = await callCloudApi({ action: 'get_public_profile', accountId: id });
        if (!result || !result.success) {
            document.getElementById('friend-detail-name').innerText = '查詢失敗';
            triggerDynamicFeedback((result && result.msg) || '無法取得好友資料，請確認對方雲端同步狀態', 'sell', null, null);
            return;
        }
        document.getElementById('friend-detail-name').innerText = result.displayName || id;
        // 🏆 好友資產估值改顯示為「初始本金的 X.XX 倍」（優先採用後端回傳的 assetMultiple 或 totalAssets/initialCapital，向下相容舊版以 1,000,000 歸一化的 totalAssets）
        let assetMult = null;
        if (typeof result.assetMultiple === 'number' && isFinite(result.assetMultiple)) {
            assetMult = result.assetMultiple;
        } else if (typeof result.totalAssets === 'number' && typeof result.initialCapital === 'number' && result.initialCapital > 0) {
            assetMult = result.totalAssets / result.initialCapital;
        } else if (typeof result.totalAssets === 'number' && isFinite(result.totalAssets)) {
            assetMult = result.totalAssets / 1000000;
        }
        document.getElementById('friend-detail-assets').innerText = assetMult !== null ? `${assetMult.toFixed(2)} 倍` : '--';
        document.getElementById('friend-detail-winrate').innerText = (typeof result.winRate === 'number') ? `${(result.winRate * 100).toFixed(1)}%` : '--';

        const unlockedIds = result.unlockedAchievements || [];
        const showcaseIds = (result.achvShowcase || []).slice(0, 4);

        // 各品質（銅/銀/金/白金）已達成數量，用圖示代替文字；額外加上隱藏成就的已達成數量
        const tierCounts = { bronze: 0, silver: 0, gold: 0, platinum: 0, hidden: 0 };
        achievementsConfig.forEach(a => { if (unlockedIds.includes(a.id) && tierCounts.hasOwnProperty(a.tier)) tierCounts[a.tier]++; });

        document.getElementById('friend-detail-achv-count').innerText = `展示櫃 ${showcaseIds.length} / 4`;
        const tierCountsHtml = `<div style="display:flex; justify-content:space-around; grid-column:1/-1; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.06);">
            ${ACHV_TIERS.map(t => `<div style="text-align:center;"><div style="font-size:20px;">${t.icon}</div><div style="font-size:11px; font-weight:bold; color:#ccc; margin-top:2px;">${tierCounts[t.key]}</div></div>`).join('')}
            <div style="text-align:center;" title="隱藏成就"><div style="font-size:20px;">${HIDDEN_ICON}</div><div style="font-size:11px; font-weight:bold; color:#ccc; margin-top:2px;">${tierCounts.hidden}</div></div>
        </div>`;
        const showcaseHtml = showcaseIds.length > 0
            ? showcaseIds.map(sid => { const a = achievementsConfig.find(x => x.id === sid); return a ? `<div style="text-align:center;" title="${a.name}"><div style="font-size:20px;">${a.icon}</div><div style="font-size:9px; color:#999; margin-top:3px; line-height:1.3; word-break:break-word;">${a.name}</div></div>` : ''; }).join('')
            : `<div style="font-size:11px; color:#666; grid-column:1/-1; text-align:center; padding:10px 0;">對方尚未設定展示櫃</div>`;
        document.getElementById('friend-detail-achv-list').innerHTML = tierCountsHtml + showcaseHtml;
    }
    function closeFriendDetail() { document.getElementById('friend-detail-overlay').style.display = 'none'; }
    function removeFriend() { if (currentFriendDetailId) { removeFriendById(currentFriendDetailId); closeFriendDetail(); } }
