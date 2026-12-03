// AcornTrade｜手機數字輸入框初始化 setupMobileNumInput（須最先載入，見下方說明）
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。
// ⚠️ 載入順序：本檔必須在其他 js 檔之前載入。
// 原本整包程式在同一個 <script> 內時，function 宣告會被提升（hoisting），
// 因此較前面的模組（例如 relay-optimizer.js、sim-intraday-data.js、swing-module.js）
// 在載入當下就能透過 window.setupMobileNumInput 取得此函式；拆檔後改由本檔最先載入來維持相同行為。
// 其餘數字鍵盤邏輯（activeNumInput、renderNumpad、numpadPress…）仍在 js/ui/numpad.js。
    function setupMobileNumInput(input) {
        if (input.dataset.numpadReady) return; input.dataset.numpadReady = '1';
        if(window.innerWidth <= 768) {
            input.setAttribute('inputmode', 'none');
            // 🩹 修復：單靠 inputmode="none" 並不可靠 —— 使用者若在「已聚焦」的輸入框內點擊
            // 想移動游標位置時，部分手機系統（尤其部分 Android 鍵盤）仍會無視 inputmode，
            // 強制彈出原生鍵盤，並可能連帶讓玻璃小鍵盤的視覺焦點被打斷。
            // 改為額外加上 readonly：readonly 只會封鎖「原生鍵盤輸入」，並不影響 focus()、
            // .select()、setSelectionRange() 等 JS 操作，也不影響使用者用手指點擊來移動游標
            // 或拖曳選取範圍（這些屬於 OS 原生的游標/選取行為，readonly 不會擋掉），
            // 因此仍可保留「點擊輸入框內文字以移動游標」的操作體驗，但能穩定杜絕原生鍵盤彈出。
            input.setAttribute('readonly', 'readonly');

            input.addEventListener('focus', (e) => {
                activeNumInput = e.target;
                numInputFreshSelectAll = true; // 🩹 以自訂旗標取代不可靠的原生 .select()，確保真機上聚焦後第一次按鍵一定是「取代整個舊值」
                const allowDec = activeNumInput.dataset.decimal === 'true';
                const allowPct = activeNumInput.dataset.percent === 'true';
                renderNumpad(allowDec, allowPct);
                
                const numpad = document.getElementById('glass-numpad');
                numpad.style.display = 'grid';
                
                const rect = activeNumInput.getBoundingClientRect();
                let top = rect.bottom + 8;
                let left = rect.left;
                
                if (left + 160 > window.innerWidth) left = window.innerWidth - 170;
                if (top + 200 > window.innerHeight) top = rect.top - 208; 
                
                numpad.style.top = top + 'px';
                numpad.style.left = left + 'px';
            });

            // 🩹 保險：若使用者點擊的是「已經聚焦中」的同一個輸入框（純粹想移動游標），
            // 不會觸發上面的 focus 事件（因為本來就已經是 focus 狀態），這種情況下瀏覽器
            // 只會處理原生的游標移動，不會重新呼叫我們的邏輯 —— 這正是預期行為，
            // 小鍵盤面板本來就不需要因此重新渲染或位移，維持顯示原地即可。
            // 這種「重新點擊已聚焦欄位」的動作代表使用者想自行定位游標，而非延續剛聚焦時的「全選取代」狀態，
            // 因此順手清掉 numInputFreshSelectAll，避免使用者點完游標位置後，下一鍵卻整個把值蓋掉。
            input.addEventListener('touchend', (e) => {
                if (document.activeElement !== activeNumInput) return;
                numInputFreshSelectAll = false;
                const numpad = document.getElementById('glass-numpad');
                if (numpad && numpad.style.display !== 'grid') numpad.style.display = 'grid';
            });
        }
    }
