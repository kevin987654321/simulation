// AcornTrade｜設定頁選項事件綁定
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    document.getElementById("cfg-chart-type").addEventListener("change", (e) => { 
        const nextType = e.target.value;
        if (typeof desktopChartMode !== 'undefined' && desktopChartMode === 'STOCK' && window.BoarChartFX && typeof window.BoarChartFX.startSwapTransition === 'function') {
            window.BoarChartFX.startSwapTransition({ targetView: nextType });
        }
        localStorage.setItem('SETTING_CHART_TYPE', nextType); 
        updateChartSettingsUI();
        updateTimeframeButtons();
        fetchStockHistoryData(currentTicker, false);
        if (selectedBenchmark) fetchBenchmarkHistoryData(); // 📊 圖表類型/區段變動時同步更新對標指數資料範圍
    });

    // 🖱️ 長按小眼睛（標記歷史買賣點）按鈕快速切換 K線圖／折線圖模式，
    // 觸發新版小山豬繩索甩飛＋跳頂震落 K 線棒／虛線繩織出折線動畫。
    function quickToggleChartType(isFromMobile) {
        const select = document.getElementById("cfg-chart-type");
        if (!select) return;
        const nextType = select.value === 'KLINE' ? 'LINE' : 'KLINE';
        if (!isFromMobile && window.BoarChartFX && typeof window.BoarChartFX.startSwapTransition === 'function') {
            window.BoarChartFX.startSwapTransition({ targetView: nextType });
        }
        select.value = nextType;
        localStorage.setItem('SETTING_CHART_TYPE', nextType);
        updateChartSettingsUI();
        updateTimeframeButtons();
        if (typeof renderAllCharts === 'function') renderAllCharts(false);
        fetchStockHistoryData(currentTicker, false);
        if (selectedBenchmark) fetchBenchmarkHistoryData();
    }
    window.quickToggleChartType = quickToggleChartType;

    document.getElementById("cfg-kline-interval").addEventListener("change", (e) => { 
        localStorage.setItem('SETTING_KLINE_INTERVAL', e.target.value); 
        updateTimeframeButtons();
        fetchStockHistoryData(currentTicker, true);
        if (selectedBenchmark) fetchBenchmarkHistoryData(); // 📊 K線週期變動時同步更新對標指數資料範圍
    });

    document.getElementById("cfg-node-show").addEventListener("change", (e) => { localStorage.setItem('SETTING_NODE_SHOW', e.target.checked); document.getElementById("node-settings-wrapper").classList.toggle("disabled", !e.target.checked); renderAllCharts(); });
    document.getElementById("cfg-crosshair-show").addEventListener("change", (e) => { localStorage.setItem('SETTING_CROSSHAIR_SHOW', e.target.checked); });
    document.getElementById("cfg-color-invert").addEventListener("change", (e) => { localStorage.setItem('SETTING_COLOR_INVERT', e.target.checked); applyColorInvert(e.target.checked); renderAllCharts(false); });
    if (document.getElementById("cfg-trade-btn-color-invert")) {
        document.getElementById("cfg-trade-btn-color-invert").addEventListener("change", (e) => {
            localStorage.setItem('SETTING_TRADE_BTN_COLOR_INVERT', e.target.checked);
            if (typeof applyTradeBtnColorInvert === 'function') applyTradeBtnColorInvert(undefined, e.target.checked);
        });
    }
    // ✨ 手指觸控流光特效開關：關閉時立即清除目前正在顯示中的觸控流光，避免殘留
    document.getElementById("cfg-glow-touch-enable").addEventListener("change", (e) => { localStorage.setItem('SETTING_GLOW_TOUCH_ENABLE', e.target.checked); if (!e.target.checked && typeof GlowFX !== 'undefined') GlowFX.clearTouchGlow(); });
    if (document.getElementById("cfg-boar-scene-show")) {
        document.getElementById("cfg-boar-scene-show").addEventListener("change", (e) => {
            localStorage.setItem('SETTING_BOAR_SCENE_SHOW', e.target.checked);
            applyBoarSceneShow(e.target.checked);
        });
    }
    if (document.getElementById("cfg-mobile-splash-wait-cloud")) {
        document.getElementById("cfg-mobile-splash-wait-cloud").addEventListener("change", (e) => {
            localStorage.setItem('SETTING_MOBILE_SPLASH_WAIT_CLOUD', e.target.checked);
        });
    }
    document.getElementById("cfg-sidebar-wheel-mode").addEventListener("change", (e) => { sidebarWheelMode = e.target.value; localStorage.setItem('SETTING_SIDEBAR_WHEEL_MODE', e.target.value); });
    document.getElementById("cfg-node-slider").addEventListener("input", (e) => { const val = parseInt(e.target.value), displayVal = (val >= 60) ? 'All' : val; document.getElementById("cfg-node-val").value = displayVal; localStorage.setItem('SETTING_NODE_VAL', displayVal); const pct = (val - e.target.min) / (e.target.max - e.target.min); document.getElementById("jelly-thumb").style.left = `${pct * 162}px`; renderAllCharts(false); });

    // 🩹 修復：轉折節點密度篩選拉桿右側數值框，讓使用者可直接輸入數字（原本為 readonly）
    function commitNodeDensityInput() {
        const input = document.getElementById("cfg-node-val");
        const slider = document.getElementById("cfg-node-slider");
        const min = parseInt(slider.min, 10), max = parseInt(slider.max, 10);
        const raw = input.value.trim();
        let val;
        if (raw === '' || /^all$/i.test(raw)) {
            val = max;
        } else {
            val = parseInt(raw, 10);
            if (isNaN(val)) val = parseInt(slider.value, 10);
            val = Math.max(min, Math.min(max, val));
        }
        const displayVal = (val >= max) ? 'All' : val;
        slider.value = val;
        input.value = displayVal;
        localStorage.setItem('SETTING_NODE_VAL', displayVal);
        const pct = (val - min) / (max - min);
        document.getElementById("jelly-thumb").style.left = `${pct * 162}px`;
        renderAllCharts(false);
    }
    document.getElementById("cfg-node-val").addEventListener("change", commitNodeDensityInput);
    document.getElementById("cfg-node-val").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

    // 🕒 圖表時間軸開關與顯示數量上限（電腦版限定）
    document.getElementById("cfg-timeaxis-show").addEventListener("change", (e) => {
        localStorage.setItem('SETTING_TIMEAXIS_SHOW', e.target.checked);
        document.getElementById("timeaxis-settings-wrapper").classList.toggle("disabled", !e.target.checked);
        renderAllCharts(false);
    });
    document.getElementById("cfg-timeaxis-slider").addEventListener("input", (e) => {
        const val = parseInt(e.target.value), max = parseInt(e.target.max, 10), displayVal = (val >= max) ? 'All' : val;
        document.getElementById("cfg-timeaxis-val").value = displayVal;
        localStorage.setItem('SETTING_TIMEAXIS_VAL', displayVal);
        const pct = (val - e.target.min) / (e.target.max - e.target.min);
        document.getElementById("timeaxis-jelly-thumb").style.left = `${pct * 162}px`;
        renderAllCharts(false);
    });
    function commitTimeAxisInput() {
        const input = document.getElementById("cfg-timeaxis-val");
        const slider = document.getElementById("cfg-timeaxis-slider");
        const min = parseInt(slider.min, 10), max = parseInt(slider.max, 10);
        const raw = input.value.trim();
        let val;
        if (raw === '' || /^all$/i.test(raw)) {
            val = max;
        } else {
            val = parseInt(raw, 10);
            if (isNaN(val)) val = parseInt(slider.value, 10);
            val = Math.max(min, Math.min(max, val));
        }
        const displayVal = (val >= max) ? 'All' : val;
        slider.value = val;
        input.value = displayVal;
        localStorage.setItem('SETTING_TIMEAXIS_VAL', displayVal);
        const pct = (val - min) / (max - min);
        document.getElementById("timeaxis-jelly-thumb").style.left = `${pct * 162}px`;
        renderAllCharts(false);
    }
    document.getElementById("cfg-timeaxis-val").addEventListener("change", commitTimeAxisInput);
    document.getElementById("cfg-timeaxis-val").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

    // 📏 圖表數值軸開關與顯示數量上限（關閉開關僅隱藏文字，灰色格線依然顯示）
    document.getElementById("cfg-valueaxis-show").addEventListener("change", (e) => {
        localStorage.setItem('SETTING_VALUEAXIS_SHOW', e.target.checked);
        renderAllCharts(false);
    });
    document.getElementById("cfg-valueaxis-slider").addEventListener("input", (e) => {
        const val = parseInt(e.target.value), max = parseInt(e.target.max, 10), displayVal = (val >= max) ? 'All' : val;
        document.getElementById("cfg-valueaxis-val").value = displayVal;
        localStorage.setItem('SETTING_VALUEAXIS_VAL', displayVal);
        const pct = (val - e.target.min) / (e.target.max - e.target.min);
        document.getElementById("valueaxis-jelly-thumb").style.left = `${pct * 162}px`;
        renderAllCharts(false);
    });
    function commitValueAxisInput() {
        const input = document.getElementById("cfg-valueaxis-val");
        const slider = document.getElementById("cfg-valueaxis-slider");
        const min = parseInt(slider.min, 10), max = parseInt(slider.max, 10);
        const raw = input.value.trim();
        let val;
        if (raw === '' || /^all$/i.test(raw)) {
            val = max;
        } else {
            val = parseInt(raw, 10);
            if (isNaN(val)) val = parseInt(slider.value, 10);
            val = Math.max(min, Math.min(max, val));
        }
        const displayVal = (val >= max) ? 'All' : val;
        slider.value = val;
        input.value = displayVal;
        localStorage.setItem('SETTING_VALUEAXIS_VAL', displayVal);
        const pct = (val - min) / (max - min);
        document.getElementById("valueaxis-jelly-thumb").style.left = `${pct * 162}px`;
        renderAllCharts(false);
    }
    document.getElementById("cfg-valueaxis-val").addEventListener("change", commitValueAxisInput);
    document.getElementById("cfg-valueaxis-val").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

    // 🛑 停損警示設定（依目前使用中帳號各自儲存於 state.stopLoss）
    document.getElementById("cfg-stoploss-enable").addEventListener("change", (e) => {
        state.stopLoss = state.stopLoss || { enabled: false, percent: 10 };
        state.stopLoss.enabled = e.target.checked;
        document.getElementById("stoploss-percent-wrapper").style.display = e.target.checked ? 'flex' : 'none';
        if (!e.target.checked) { stopLossAlertShown = false; document.getElementById("stoploss-alert-overlay").style.display = 'none'; }
        saveData();
    });
    document.getElementById("cfg-stoploss-percent").addEventListener("change", (e) => {
        state.stopLoss = state.stopLoss || { enabled: false, percent: 10 };
        let val = parseFloat(e.target.value);
        if (isNaN(val) || val <= 0) val = 10;
        state.stopLoss.percent = val;
        e.target.value = val;
        stopLossAlertShown = false;
        saveData();
    });

    // 💰 股息再投資（DRIP）：依帳號各自儲存於 state.dripEnabled
    document.getElementById("cfg-dividend-reinvest").addEventListener("change", (e) => {
        state.dripEnabled = e.target.checked;
        saveData();
        triggerDynamicFeedback(e.target.checked ? '股息再投資已開啟' : '股息再投資已關閉', 'gray', null, null);
    });

    // ☁️ 自動雲端同步（全域設定，不分帳號）：關閉後開機不自動拉取、交易後不自動推送，僅保留手動同步按鈕
    document.getElementById("cfg-auto-sync-enable").addEventListener("change", (e) => {
        AUTO_SYNC_ENABLED = e.target.checked;
        localStorage.setItem('SETTING_AUTO_SYNC_ENABLED', e.target.checked);
        triggerDynamicFeedback(e.target.checked ? '自動雲端同步已開啟' : '自動雲端同步已關閉，可至帳號管理頁手動同步', 'gray', null, null);
    });
