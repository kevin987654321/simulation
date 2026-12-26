// AcornTrade｜QR Code 掃碼登入與相機掃描
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // --- 📱 QR Code 掃碼登入：電腦端 (Sender) 產生並顯示 QR Code ---
    let qrLoginPollTimer = null;
    let qrLoginToken = null;

    async function openQrLoginModal() {
        stopCameraScan();
        qrScanMode = 'display';
        document.getElementById('qr-scan-camera-wrap').style.display = 'none';
        document.getElementById('qr-scan-toggle-btn').innerHTML = '<i class="fa-solid fa-camera"></i> 改用相機掃描';
        document.getElementById('qr-login-desc').innerText = '請使用已啟用雲端同步帳號的手機，掃描下方 QR Code 進行授權登入';

        const overlay = document.getElementById('qr-login-overlay');
        const img = document.getElementById('qr-login-image');
        const loading = document.getElementById('qr-login-loading');
        const status = document.getElementById('qr-login-status');
        img.style.display = 'none'; img.src = '';
        loading.style.display = 'block';
        status.innerText = '正在產生 QR Code...';
        overlay.style.display = 'flex';

        const result = await callCloudApi({ action: 'create_qr' });
        if (!result || !result.success || !result.token) {
            status.innerText = (result && result.msg) || '產生 QR Code 失敗，請稍後再試';
            loading.style.display = 'none';
            return;
        }
        qrLoginToken = result.token;
        const authUrl = window.location.origin + window.location.pathname + '?qr_token=' + result.token;
        const qrImgUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(authUrl);

        img.onload = () => { loading.style.display = 'none'; img.style.display = 'block'; };
        img.src = qrImgUrl;
        status.innerText = '請使用手機掃描，掃描並授權後將自動登入';

        clearInterval(qrLoginPollTimer);
        qrLoginPollTimer = setInterval(pollQrLoginStatus, 2500);
    }

    async function pollQrLoginStatus() {
        if (!qrLoginToken) return;
        const result = await callCloudApi({ action: 'check_qr', token: qrLoginToken });
        if (!result || !result.success) return; // 忽略暫時性錯誤，繼續輪詢

        if (result.status === 'authorized') {
            clearInterval(qrLoginPollTimer); qrLoginPollTimer = null;
            closeQrLoginModal();
            await handleQrAuthorized(result);
        } else if (result.status === 'expired' || result.status === 'invalid') {
            clearInterval(qrLoginPollTimer); qrLoginPollTimer = null;
            document.getElementById('qr-login-status').innerText = 'QR Code 已過期，請重新開啟';
        }
        // status === 'pending' 時持續等待，不做任何動作
    }

    function closeQrLoginModal() {
        document.getElementById('qr-login-overlay').style.display = 'none';
        clearInterval(qrLoginPollTimer); qrLoginPollTimer = null;
        qrLoginToken = null;
        stopCameraScan();
        qrScanMode = 'display';
    }

    // --- 📷 內建相機掃描器：在同一個掃碼登入 Modal 中，切換為開啟相機掃描其他裝置顯示的 QR Code ---
    let qrScanMode = 'display'; // 'display' 顯示自己的 QR Code | 'camera' 開啟相機掃描
    let qrScanStream = null;
    let qrScanRAF = null;

    function toggleQrScanMode() {
        if (qrScanMode === 'display') { switchToCameraScan(); }
        else { switchToDisplayQr(); }
    }

    function switchToDisplayQr() {
        stopCameraScan();
        qrScanMode = 'display';
        document.getElementById('qr-login-image-wrap').style.display = 'flex';
        document.getElementById('qr-scan-camera-wrap').style.display = 'none';
        document.getElementById('qr-scan-toggle-btn').innerHTML = '<i class="fa-solid fa-camera"></i> 改用相機掃描';
        document.getElementById('qr-login-desc').innerText = '請使用已啟用雲端同步帳號的手機，掃描下方 QR Code 進行授權登入';
        document.getElementById('qr-login-status').innerText = qrLoginToken ? '請使用手機掃描，掃描並授權後將自動登入' : '正在產生 QR Code...';
    }

    async function switchToCameraScan() {
        qrScanMode = 'camera';
        document.getElementById('qr-login-image-wrap').style.display = 'none';
        document.getElementById('qr-scan-camera-wrap').style.display = 'block';
        document.getElementById('qr-scan-toggle-btn').innerHTML = '<i class="fa-solid fa-qrcode"></i> 改用顯示 QR Code';
        document.getElementById('qr-login-desc').innerText = '請將鏡頭對準另一台裝置上顯示的 QR Code';
        document.getElementById('qr-login-status').innerText = '正在開啟相機...';
        await startCameraScan();
    }

    async function startCameraScan() {
        if (typeof jsQR === 'undefined') {
            document.getElementById('qr-login-status').innerText = '掃描器元件載入失敗，請改用顯示 QR Code';
            return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            document.getElementById('qr-login-status').innerText = '此瀏覽器不支援相機掃描，請改用顯示 QR Code';
            return;
        }
        try {
            qrScanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        } catch (e) {
            document.getElementById('qr-login-status').innerText = '無法開啟相機，請確認已授權相機權限';
            return;
        }
        if (qrScanMode !== 'camera') { qrScanStream.getTracks().forEach(t => t.stop()); qrScanStream = null; return; } // 開啟過程中使用者已切回顯示模式

        const video = document.getElementById('qr-scan-video');
        video.srcObject = qrScanStream;
        try { await video.play(); } catch (e) {}
        document.getElementById('qr-login-status').innerText = '掃描中...請將 QR Code 對準鏡頭';

        const canvas = document.getElementById('qr-scan-canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        function tick() {
            if (qrScanMode !== 'camera' || !qrScanStream) return;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
                if (code && code.data) {
                    const token = extractQrToken(code.data);
                    if (token) { closeQrLoginModal(); handleQrAuthorizeAsReceiver(token); return; }
                    document.getElementById('qr-login-status').innerText = '無法辨識此 QR Code，請確認掃描對象正確，持續掃描中...';
                }
            }
            qrScanRAF = requestAnimationFrame(tick);
        }
        qrScanRAF = requestAnimationFrame(tick);
    }

    function stopCameraScan() {
        if (qrScanRAF) { cancelAnimationFrame(qrScanRAF); qrScanRAF = null; }
        if (qrScanStream) { qrScanStream.getTracks().forEach(t => t.stop()); qrScanStream = null; }
        const video = document.getElementById('qr-scan-video');
        if (video) video.srcObject = null;
    }

    // 從掃描到的 QR Code 內容中解析出 qr_token；非本 App 產生的網址格式則視為無法辨識
    function extractQrToken(data) {
        try {
            const url = new URL(data);
            return url.searchParams.get('qr_token');
        } catch (e) {
            return null;
        }
    }

    // 掃碼授權成功後：與 remoteLoginAccount 相同的登入 / 建立本地帳號 / 切換邏輯
    async function handleQrAuthorized(result) {
        let importedState = null;
        try { importedState = JSON.parse(result.stateJSON); } catch (e) { importedState = null; }
        if (!importedState) { triggerDynamicFeedback('雲端資料格式錯誤，無法還原', 'sell', null, null); return; }
        importedState.baseCurrency = (typeof importedState.baseCurrency === 'string' && importedState.baseCurrency.trim()) ? importedState.baseCurrency.trim().toUpperCase() : 'TWD';
        importedState.initialCapital = (typeof importedState.initialCapital === 'number' && isFinite(importedState.initialCapital) && importedState.initialCapital > 0) ? importedState.initialCapital : DEFAULT_INITIAL_CAPITAL;
        importedState.initialCapitalCurrency = (typeof importedState.initialCapitalCurrency === 'string' && importedState.initialCapitalCurrency.trim()) ? importedState.initialCapitalCurrency.trim().toUpperCase() : importedState.baseCurrency;
        importedState.stopLoss = importedState.stopLoss || { enabled: false, percent: 10 };
        importedState.limitOrders = importedState.limitOrders || [];
        importedState.lastActiveAt = importedState.lastActiveAt || 0;
        importedState.cardTags = importedState.cardTags || {};
        importedState.dcaPlans = importedState.dcaPlans || [];

        const id = result.accountId || generateAccountId();
        const finalName = result.accountName || '雲端下載帳戶';

        const existing = ACCOUNTS.find(a => a.id === id);
        if (existing) {
            // 本機已存在此帳號：更新資料並切換過去（ledger 拆存 IndexedDB，localStorage 只留輕量欄位）
            persistAccountState(existing.storageKey, importedState);
            existing.name = finalName;
            existing.baseCurrency = importedState.baseCurrency;
            existing.initialCapital = importedState.initialCapital;
            existing.initialCapitalCurrency = importedState.initialCapitalCurrency;
            if (result.passwordHash) existing.passwordHash = result.passwordHash; // 🩹 確保密碼雜湊同步寫入，避免本機密碼與雲端不一致導致後續驗證失敗
            saveAccountsMeta();
            activeAccountId = null;
            await switchAccount(id);
            triggerDynamicFeedback(`已透過掃碼登入帳號「${finalName}」`, 'buy', null, null, { variant: 'cloud-pull' });
            return;
        }

        const storageKey = `ACORNTRADE_DATA_${id}`;
        persistAccountState(storageKey, importedState);
        ACCOUNTS.push({
            id, name: finalName, storageKey,
            baseCurrency: importedState.baseCurrency,
            initialCapital: importedState.initialCapital,
            initialCapitalCurrency: importedState.initialCapitalCurrency,
            hasPassword: true, passwordHash: result.passwordHash || null, syncEnabled: true, requirePasswordOnBoot: true, createdAt: Date.now()
        });
        saveAccountsMeta();
        renderAccountManagerList();
        activeAccountId = null;
        await switchAccount(id);
        triggerDynamicFeedback(`已透過掃碼登入帳號「${finalName}」`, 'buy', null, null, { variant: 'cloud-pull' });
    }

    let ACCOUNTS = [];
    let activeAccountId = null;

    // --- 📷 內建相機 QR Code 掃描器：直接在頁面內開啟相機掃描，掃到後立即執行授權登入，免經由手機原生相機 App 開啟連結 ---
    let cameraScanStream = null;
    let cameraScanRAF = null;

    async function openCameraScanModal() {
        const overlay = document.getElementById('camera-scan-overlay');
        const video = document.getElementById('camera-scan-video');
        const status = document.getElementById('camera-scan-status');
        status.innerText = '正在啟動相機...';
        overlay.style.display = 'flex';

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            status.innerText = '此瀏覽器不支援相機掃描，請改用手機原生相機掃描 QR Code';
            return;
        }
        if (typeof jsQR !== 'function') {
            status.innerText = '掃描元件載入失敗，請檢查網路連線後重試';
            return;
        }

        try {
            cameraScanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        } catch (e) {
            status.innerText = '無法取得相機權限，請確認已允許此網站存取相機';
            return;
        }
        video.srcObject = cameraScanStream;
        try { await video.play(); } catch (e) {}
        status.innerText = '請將鏡頭對準 QR Code...';

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        function scanFrame() {
            if (!cameraScanStream) return; // 使用者已取消 / Modal 已關閉
            if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
                if (code && code.data) {
                    handleCameraScanResult(code.data);
                    return;
                }
            }
            cameraScanRAF = requestAnimationFrame(scanFrame);
        }
        cameraScanRAF = requestAnimationFrame(scanFrame);
    }

    function closeCameraScanModal() {
        document.getElementById('camera-scan-overlay').style.display = 'none';
        if (cameraScanRAF) { cancelAnimationFrame(cameraScanRAF); cameraScanRAF = null; }
        if (cameraScanStream) { cameraScanStream.getTracks().forEach(t => t.stop()); cameraScanStream = null; }
        const video = document.getElementById('camera-scan-video');
        if (video) video.srcObject = null;
    }

    // 掃描到內容後：嘗試解析出 qr_token（可為完整網址或純代碼字串），關閉相機並直接執行與 URL 觸發相同的授權流程
    function handleCameraScanResult(text) {
        let token = null;
        try {
            const url = new URL(text);
            token = url.searchParams.get('qr_token');
        } catch (e) {
            token = null; // 非合法網址格式
        }
        if (!token) token = (text || '').trim(); // 容錯：QR 內容本身即為 token 字串

        closeCameraScanModal();
        if (!token) { triggerDynamicFeedback('無法辨識掃描內容，請重新掃描', 'sell', null, null); return; }
        handleQrAuthorizeAsReceiver(token);
    }
