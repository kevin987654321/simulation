// AcornTrade｜頁面切換、手機轉場動畫、側邊選單快捷鍵
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 📱 手機版換頁滑動動畫用：獨立追蹤「目前真正定格顯示」的頁面 id，不透過 DOM 查詢 .active
    // （動畫進行中會有兩個 .view-section 同時帶有 .active，若用查詢法取值可能抓錯來源頁，改用變數記錄更可靠）
    let currentMobileViewId = 'view-dashboard';

    // 🧪 側邊選單「模擬」群組：展開／收合，
    function toggleSimNav(force) {
        const g = document.getElementById('sim-nav-group'), t = document.getElementById('sim-nav-toggle');
        const open = (typeof force === 'boolean') ? force : !g.classList.contains('open');
        g.classList.toggle('open', open); t.classList.toggle('open', open);
        try { localStorage.setItem('acorn_sim_nav_open', open ? '1' : '0'); } catch (e) {}
    }
    (function () { try { if (localStorage.getItem('acorn_sim_nav_open') === '1') toggleSimNav(true); } catch (e) {} })();

    let headerBoarWalkInTimer = null;
    let boarCancelEntranceTimer = null;
    function cancelHeaderBoarNavTimers() {
        if (headerBoarWalkInTimer !== null) {
            clearTimeout(headerBoarWalkInTimer);
            headerBoarWalkInTimer = null;
        }
        if (boarCancelEntranceTimer !== null) {
            clearTimeout(boarCancelEntranceTimer);
            boarCancelEntranceTimer = null;
        }
    }
    window.__cancelHeaderBoarNavTimers = cancelHeaderBoarNavTimers;

    function switchView(id, btn, skipMobileSlideAnim) {
        const isMobile = window.innerWidth <= 768;
        const prevViewId = currentMobileViewId;
        const targetSection = document.getElementById(id);
        const sceneEnabled = !document.body.classList.contains('hide-boar-scene');
        const isQuietMenuReturnToDash = isMobile && prevViewId !== 'view-dashboard' && id === 'view-dashboard' && !window.__returningViaHeaderBoar && sceneEnabled;

        cancelHeaderBoarNavTimers();

        // 🐗 直接透過選單（非點擊右上角小山豬）切回首頁時：先將互動區小山豬移至畫面右側外待命（不掉果實、無特效），
        // 避免首頁滑入與右上角小山豬退場期間出現兩隻小山豬同時存在
        if (isQuietMenuReturnToDash && window.BoarScene && typeof window.BoarScene.prepareQuietReturnEntrance === 'function') {
            window.BoarScene.prepareQuietReturnEntrance();
        }

        document.querySelectorAll(".menu-item").forEach(m => m.classList.remove("active"));
        if(btn) btn.classList.add("active");

        // 僅手機版套用首尾相連的橫向滑動換頁動畫；電腦版維持原本 opacity 切換，完全不變動
        // 🩹 skipMobileSlideAnim：手機版點擊頂端小山豬返回首頁時，改走跟電腦版一樣的一般切換過渡，不套用滑動翻頁動畫
        if (isMobile && !skipMobileSlideAnim && currentMobileViewId !== id && document.getElementById(currentMobileViewId)) {
            animateMobileViewSwitch(document.getElementById(currentMobileViewId), targetSection);
        } else {
            document.querySelectorAll(".view-section").forEach(v => {
                if (v._slideAnim) { v._slideAnim.cancel(); v._slideAnim = null; }
                v.classList.remove("active");
                v.style.transform = '';
            });
            targetSection.classList.add("active");
        }
        currentMobileViewId = id;

        // 🐗 手機版右上角小山豬進退場連動：確保離開或經選單返回首頁時，畫面上永遠不會同時出現兩隻小山豬
        if (isMobile && window.MobileHeaderBoar) {
            const alreadyInHeader = !!(window.BoarScene && typeof window.BoarScene.isAwayInHeader === 'function' && window.BoarScene.isAwayInHeader());
            if (prevViewId === 'view-dashboard' && id !== 'view-dashboard') {
                if (alreadyInHeader) {
                    if (typeof window.MobileHeaderBoar.syncPerchCue === 'function') window.MobileHeaderBoar.syncPerchCue();
                    boarCancelEntranceTimer = setTimeout(() => {
                        boarCancelEntranceTimer = null;
                        if (currentMobileViewId !== 'view-dashboard' && window.BoarScene && typeof window.BoarScene.cancelReturnEntrance === 'function') {
                            window.BoarScene.cancelReturnEntrance();
                        }
                    }, 330);
                } else if (!skipMobileSlideAnim && sceneEnabled) {
                    if (typeof window.MobileHeaderBoar.hideOffscreen === 'function') {
                        window.MobileHeaderBoar.hideOffscreen();
                    }
                    headerBoarWalkInTimer = setTimeout(() => {
                        headerBoarWalkInTimer = null;
                        if (currentMobileViewId !== 'view-dashboard' && window.MobileHeaderBoar) {
                            window.MobileHeaderBoar.walkInFromOffscreen();
                        }
                    }, 220);
                    boarCancelEntranceTimer = setTimeout(() => {
                        boarCancelEntranceTimer = null;
                        if (currentMobileViewId !== 'view-dashboard' && window.BoarScene && typeof window.BoarScene.cancelReturnEntrance === 'function') {
                            window.BoarScene.cancelReturnEntrance();
                        }
                    }, 330);
                } else {
                    if (window.BoarScene && typeof window.BoarScene.cancelReturnEntrance === 'function') {
                        window.BoarScene.cancelReturnEntrance();
                    }
                    window.MobileHeaderBoar.walkInFromOffscreen();
                }
            } else if (prevViewId !== 'view-dashboard' && id === 'view-dashboard' && !window.__returningViaHeaderBoar) {
                if (sceneEnabled) {
                    window.MobileHeaderBoar.walkOutToOffscreen(() => {
                        const dashEl = document.getElementById('view-dashboard');
                        if (dashEl && dashEl.classList.contains('active') && !document.body.classList.contains('hide-boar-scene')) {
                            if (window.BoarScene && typeof window.BoarScene.startQuietReturnEntrance === 'function') {
                                window.BoarScene.startQuietReturnEntrance();
                            }
                        }
                    });
                } else {
                    window.MobileHeaderBoar.syncWithDashboardState();
                }
            } else if (typeof window.MobileHeaderBoar.syncPerchCue === 'function') {
                window.MobileHeaderBoar.syncPerchCue();
            }
        }

        if(window.innerWidth <= 768 && sidebarEl.classList.contains('open')) toggleSidebar();

        if(prevViewId === 'view-dashboard' && id !== 'view-dashboard' && window.BoarChartFX && typeof window.BoarChartFX.cancel === 'function') {
            window.BoarChartFX.cancel();
        }
        if(prevViewId === 'view-boar-splash' && id !== 'view-boar-splash' && window.BoarSplash && typeof window.BoarSplash.onLeaveView === 'function') {
            window.BoarSplash.onLeaveView();
        }
        if(prevViewId === 'view-boar-notif' && id !== 'view-boar-notif' && window.BoarNotif && typeof window.BoarNotif.onLeaveView === 'function') {
            window.BoarNotif.onLeaveView();
        }
        if(prevViewId === 'view-chart-ranges' && id !== 'view-chart-ranges' && window.ChartRangeConfig && typeof window.ChartRangeConfig.onLeaveView === 'function') {
            window.ChartRangeConfig.onLeaveView();
        }
        
        if(id === 'view-cards') { renderCards(); if (typeof window.onEnterCardsView === 'function') window.onEnterCardsView(); }
        if(id === 'view-dashboard' || id === 'view-mobile-trade') {
            fetchStockHistoryData(currentTicker, true);
            if (id === 'view-dashboard' && typeof selectedBenchmark !== 'undefined' && selectedBenchmark && typeof fetchBenchmarkHistoryData === 'function') {
                fetchBenchmarkHistoryData();
            }
            if (id === 'view-dashboard' && typeof window.repositionTfActiveBg === 'function') {
                requestAnimationFrame(() => window.repositionTfActiveBg(false));
                setTimeout(() => window.repositionTfActiveBg(false), 340);
            }
            if (id === 'view-mobile-trade' && typeof mobileChart !== 'undefined' && mobileChart) {
                requestAnimationFrame(() => { try { mobileChart.resize(); } catch (e) {} });
                setTimeout(() => { try { mobileChart.resize(); } catch (e) {} }, 340);
            }
        }
        if(id === 'view-achievements') { renderAchievementsPage(); }
        if(id === 'view-fees') { refreshFeeSettingsUI(); }
        if(id === 'view-boar-splash' && window.BoarSplash && typeof window.BoarSplash.onEnterView === 'function') { window.BoarSplash.onEnterView(); }
        if(id === 'view-boar-notif' && window.BoarNotif && typeof window.BoarNotif.onEnterView === 'function') { window.BoarNotif.onEnterView(); }
        if(id === 'view-chart-ranges' && window.ChartRangeConfig && typeof window.ChartRangeConfig.onEnterView === 'function') { window.ChartRangeConfig.onEnterView(); }
    }

    // 📱 手機版換頁滑動動畫本體：現在的頁面（prevSection）往左滑出，準備切換的頁面（targetSection）從右側滑入，
    // 兩者首尾相連、同步等速位移，銜接處不會出現縫隙或重疊。
    // 改用 Web Animations API（element.animate）而非「切換 CSS transition class + 強制 reflow」的寫法：
    // 後者在部分手機瀏覽器上，瀏覽器可能把「瞬間定位到右側」跟「接下來位移到定位」這兩個動作合併成同一次繪製，
    // 導致新頁面看起來像是快到終點才突然出現；WAAPI 直接明確指定 0% 與 100% 兩個 keyframe，
    // 瀏覽器一定會完整播放這段位移，不會被跳過或合併。
    function animateMobileViewSwitch(prevSection, targetSection) {
        const duration = 320, easing = 'cubic-bezier(0.22, 1, 0.36, 1)';

        // 若上一次切換動畫還沒播完就又觸發新的切換，先取消所有進行中的動畫並讓非目標頁立即歸位，
        // 避免動畫疊加導致畫面卡在切一半的錯亂狀態
        document.querySelectorAll('.view-section').forEach(v => {
            if (v._slideAnim) { v._slideAnim.cancel(); v._slideAnim = null; }
            if (v !== prevSection && v !== targetSection) { v.classList.remove('active'); v.style.transform = ''; }
        });

        prevSection.classList.add('active');
        targetSection.classList.add('active');
        // 動畫播放期間兩頁都是 opacity:1（皆有 .active），視覺上完全靠 transform 位移區分位置

        const prevAnim = prevSection.animate(
            [{ transform: 'translateX(0%)' }, { transform: 'translateX(-100%)' }],
            { duration, easing, fill: 'forwards' }
        );
        const targetAnim = targetSection.animate(
            [{ transform: 'translateX(100%)' }, { transform: 'translateX(0%)' }],
            { duration, easing, fill: 'forwards' }
        );
        prevSection._slideAnim = prevAnim;
        targetSection._slideAnim = targetAnim;

        Promise.all([prevAnim.finished, targetAnim.finished]).then(() => {
            // 動畫結束：關掉舊頁的 active（此時它已經在畫面外，opacity 淡出不會被看到，不會閃爍），
            // 並取消兩個 WAAPI 動畫（連同其 fill:forwards 效果一併移除），改由乾淨的 inline transform 定格在終點位置，
            // 避免下一輪動畫開始時新舊效果疊加衝突。
            prevSection.classList.remove('active');
            prevAnim.cancel(); targetAnim.cancel();
            prevSection.style.transform = 'translateX(-100%)';
            targetSection.style.transform = '';
            prevSection._slideAnim = null; targetSection._slideAnim = null;
        }).catch(() => {}); // 若動畫途中被新的切換取消，finished 會 reject，此處忽略即可
    }


    /* =========================================
       ⌨️ 電腦版快捷鍵：Alt+1~4 切換左側選單四個主要頁面，Alt+I 切換到系統設定
       ⌨️ Esc：直接回到主頁（指揮操盤中心）；若在當日歷史大圖頁則退回歷史清單
       ========================================= */
    const SIDEBAR_SHORTCUT_MAP = {
        'Digit1': { view: 'view-dashboard', menuId: 'menu-item-dashboard' },
        'Digit2': { view: 'view-cards',     menuId: 'menu-item-cards' },
        'Digit3': { view: 'view-holdings',  menuId: 'menu-item-holdings' },
        'Digit4': { view: 'view-ledger',    menuId: 'menu-item-ledger' },
        'KeyI':   { view: 'view-settings',  menuId: 'menu-item-settings' }
    };
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
            const splashSec = document.getElementById('view-boar-splash');
            const notifSec = document.getElementById('view-boar-notif');
            const rangesSec = document.getElementById('view-chart-ranges');
            if ((splashSec && splashSec.classList.contains('active'))
                || (notifSec && notifSec.classList.contains('active'))
                || (rangesSec && rangesSec.classList.contains('active'))) {
                switchView('view-settings', document.getElementById('menu-item-settings'));
                return;
            }
            const daySec = document.getElementById('view-card-history-day');
            if (daySec && daySec.classList.contains('active') && typeof window.backToCardHistoryList === 'function') {
                window.backToCardHistoryList();
                return;
            }
            switchView('view-dashboard', document.getElementById('menu-item-dashboard'));
            return;
        }
        // ⌨️ Ctrl+S（Mac 為 Cmd+S）：直接觸發目前使用中帳號的手動同步，並阻止瀏覽器預設的「儲存網頁」行為
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyS') {
            e.preventDefault();
            const acc = getActiveAccount();
            if (acc) manualSyncAccount(acc.id);
            return;
        }
        if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const target = SIDEBAR_SHORTCUT_MAP[e.code];
        if (!target) return;
        e.preventDefault();
        const btn = document.getElementById(target.menuId);
        switchView(target.view, btn);
    });
