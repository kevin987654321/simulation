// AcornTrade｜進入點：初始化各元件並啟動 App（必須最後載入）
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    initGlowIntensityControl();
    initGyroOnboarding();
    initIosAddToHomeScreenPrompt();
    initDatePickerDisplays();
    initCurrencySearchInputs();

    let bootSplashRevealTriggered = false;
    function waitWindowLoadedOrSoon(maxWaitMs = 500) {
        if (document.readyState === 'complete') return Promise.resolve();
        return Promise.race([
            new Promise((resolve) => window.addEventListener('load', resolve, { once: true })),
            new Promise((resolve) => setTimeout(resolve, maxWaitMs))
        ]);
    }

    function triggerBootVisualReady() {
        if (bootSplashRevealTriggered) return;
        bootSplashRevealTriggered = true;
        waitWindowLoadedOrSoon(500).then(() => {
            requestAnimationFrame(() => requestAnimationFrame(() => {
                document.body.classList.remove('boot-no-blur');
                relockChartHeight();
                if (window.BoarSplash && typeof window.BoarSplash.finishBootSplash === 'function') {
                    window.BoarSplash.finishBootSplash();
                }
            }));
        });
    }
    window.__notifyBootPageLoaded = triggerBootVisualReady;

    // 🩹 開機流程（含密碼鎖定畫面、初次資料載入）全部跑完、畫面確定穩定繪製過至少兩個影格之後，
    // 才移除 body 上的 boot-no-blur，讓玻璃霧化效果恢復正常——避開最容易觸發頂部殘影 BUG 的初次繪製階段。
    startApp().catch((err) => {
        console.error('startApp error', err);
    }).then(async () => {
        const waitCloudForSplash = !!(window.BoarSplash && typeof window.BoarSplash.isWaitCloudEnabled === 'function' && window.BoarSplash.isWaitCloudEnabled());
        if (window.innerWidth <= 768 && waitCloudForSplash && window.__bootSelectTickerPromise) {
            try {
                await Promise.race([
                    window.__bootSelectTickerPromise,
                    new Promise((resolve) => setTimeout(resolve, 1800))
                ]);
            } catch (e) {}
        }
        requestAnimationFrame(() => requestAnimationFrame(() => {
            document.body.classList.remove('boot-no-blur');
            // 圖表區高度鎖定（見 relockChartHeight）也在這裡確認高度：
            // 開機流程此時已完全跑完、畫面也已穩定繪製過，量到的才是「設定套用完成後」應有的正確高度。
            relockChartHeight();
            if (window.BoarSplash && typeof window.BoarSplash.finishBootSplash === 'function') {
                window.BoarSplash.finishBootSplash();
            }
        }));
    });


