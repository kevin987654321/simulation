// AcornTrade｜手機端玻璃數字鍵盤
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 🚀 手機端極簡玻璃數字鍵盤核心邏輯
    let activeNumInput = null;
    // 🩹 修復：真機上（尤其 iOS Safari）readonly 輸入框無法可靠地透過 .select() / selectionStart /
    // setSelectionRange 建立「非塌陷（start !== end）」的原生選取範圍——WebKit 會直接讓這類操作失效，
    // 導致 onfocus="this.select()" 在真機上形同虛設，聚焦後看似「全選」卻其實完全沒有選取任何內容，
    // 下一次按數字鍵時就會變成插入到舊值後面，而非預期中「取代整個舊值」。
    // 但透過縮小視窗模擬手機版的一般桌機瀏覽器並沒有這個 WebKit 限制，.select() 仍正常運作，才會看起來完全沒問題。
    // 解法：不再依賴原生選取 API 判斷「是否為全選狀態」，改用這個旗標由我們自己的 JS 邏輯追蹤，
    // 聚焦當下標記為 true，下一次按鍵若仍是 true 就直接整個取代舊值，不需要真的呼叫 .select()。
    let numInputFreshSelectAll = false;
    
    function renderNumpad(allowDecimal, allowPercent) {
        const numpad = document.getElementById('glass-numpad');
        // 左下角符號鍵：優先顯示「%」（支援輸入自訂百分比，如 15%），否則沿用原本的小數點邏輯
        const bottomLeftKey = allowPercent ? '%' : (allowDecimal ? '.' : '');
        numpad.innerHTML = `
            <div class="numpad-btn" onmousedown="numpadPress(event, '1')" ontouchstart="numpadPress(event, '1')">1</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '2')" ontouchstart="numpadPress(event, '2')">2</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '3')" ontouchstart="numpadPress(event, '3')">3</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '4')" ontouchstart="numpadPress(event, '4')">4</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '5')" ontouchstart="numpadPress(event, '5')">5</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '6')" ontouchstart="numpadPress(event, '6')">6</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '7')" ontouchstart="numpadPress(event, '7')">7</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '8')" ontouchstart="numpadPress(event, '8')">8</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '9')" ontouchstart="numpadPress(event, '9')">9</div>
            <div class="numpad-btn ${bottomLeftKey ? '' : 'empty'}" onmousedown="numpadPress(event, '${bottomLeftKey}')" ontouchstart="numpadPress(event, '${bottomLeftKey}')">${bottomLeftKey}</div>
            <div class="numpad-btn" onmousedown="numpadPress(event, '0')" ontouchstart="numpadPress(event, '0')">0</div>
            <div class="numpad-btn" id="numpad-backspace-btn"><i class="fa-solid fa-angle-left"></i></div>
        `;
        setupNumpadBackspaceHold();
    }

    // 🩹 退格鍵支援「按住持續刪除」：按下先刪一個字（維持原本單擊手感），
    // 按住超過 450ms 後每 80ms 自動重複刪除，直到放開／手指移出／取消為止，
    // 避免使用者要清空較長的輸入內容時得逐次點按退格鍵。
    let numpadBackspaceHoldTimeout = null;
    let numpadBackspaceHoldInterval = null;

    function clearNumpadBackspaceHold() {
        if (numpadBackspaceHoldTimeout) { clearTimeout(numpadBackspaceHoldTimeout); numpadBackspaceHoldTimeout = null; }
        if (numpadBackspaceHoldInterval) { clearInterval(numpadBackspaceHoldInterval); numpadBackspaceHoldInterval = null; }
    }

    function setupNumpadBackspaceHold() {
        const btn = document.getElementById('numpad-backspace-btn');
        if (!btn) return;
        const start = (e) => {
            e.preventDefault();
            clearNumpadBackspaceHold();
            numpadPress(e, 'backspace'); // 立即刪一次，維持原本單擊手感
            numpadBackspaceHoldTimeout = setTimeout(() => {
                numpadBackspaceHoldInterval = setInterval(() => numpadPress(e, 'backspace'), 80);
            }, 450);
        };
        btn.onmousedown = start;
        btn.ontouchstart = start;
        btn.onmouseup = clearNumpadBackspaceHold;
        btn.onmouseleave = clearNumpadBackspaceHold;
        btn.ontouchend = clearNumpadBackspaceHold;
        btn.ontouchcancel = clearNumpadBackspaceHold;
    }

    // 保險：若手指/滑鼠是在按鈕範圍「外」放開（常見於觸控滑動），仍要確保計時器被清除，
    // 避免長按後從未觸發 mouseup/touchend 而卡在持續刪除狀態。
    document.addEventListener('mouseup', clearNumpadBackspaceHold);
    document.addEventListener('touchend', clearNumpadBackspaceHold);
    document.addEventListener('touchcancel', clearNumpadBackspaceHold);

    // 📦 setupMobileNumInput() 已移至 js/ui/mobile-num-input.js（需最先載入以模擬原本的函式提升）
    document.querySelectorAll('.mobile-num').forEach(setupMobileNumInput);
    window.setupMobileNumInput = setupMobileNumInput;

    function numpadPress(e, key) {
        e.preventDefault(); 
        if(!activeNumInput || key === '') return;
        
        // 🩹 修復真機全選失效：聚焦後的第一次按鍵，一律視為「取代整個舊值」，不依賴不可靠的原生選取範圍
        if (numInputFreshSelectAll) {
            numInputFreshSelectAll = false;
            const isGlowIntensityFresh = activeNumInput.id === 'cfg-glow-intensity-val';
            if (key === 'backspace') {
                activeNumInput.value = '';
            } else if (key === '%') {
                activeNumInput.value = (activeNumInput.value || '') + '%';
            } else {
                activeNumInput.value = (key === '.') ? '0.' : key;
            }
            if (isGlowIntensityFresh) {
                const digits = activeNumInput.value.replace(/%/g, '');
                activeNumInput.value = digits + '%';
            }
            const endPos = activeNumInput.value.length;
            try { activeNumInput.setSelectionRange(endPos, endPos); } catch (err) {}
            activeNumInput.dispatchEvent(new Event('input', {bubbles: true}));
            if (isGlowIntensityFresh) activeNumInput.dispatchEvent(new Event('change', {bubbles: true}));
            return;
        }
        
        // 🩹 流光特效強度輸入框固定以「%」結尾，選取/游標範圍需排除該符號，避免使用者誤刪或把數字打進符號後方
        const isGlowIntensity = activeNumInput.id === 'cfg-glow-intensity-val';

        let val = activeNumInput.value;
        let start = activeNumInput.selectionStart, end = activeNumInput.selectionEnd;
        if (start === null || start === undefined || end === null || end === undefined) { start = val.length; end = val.length; }

        if (isGlowIntensity) {
            const digitsLen = val.endsWith('%') ? val.length - 1 : val.length;
            start = Math.min(start, digitsLen);
            end = Math.min(end, digitsLen);
        }

        if(key === 'backspace') {
            if (start !== end) {
                // 🩹 有選取範圍時，退格鍵應直接刪除選取的文字
                val = val.slice(0, start) + val.slice(end);
                activeNumInput.value = val;
                activeNumInput.setSelectionRange(start, start);
            } else if (start > 0) {
                val = val.slice(0, start - 1) + val.slice(start);
                activeNumInput.value = val;
                activeNumInput.setSelectionRange(start - 1, start - 1);
            } else {
                return;
            }
        } else if (key === '%') {
            // 👁️ 自訂百分比輸入（例如「15%」）：% 一律補在數字最後方，不重複插入
            if (val.includes('%')) return;
            val = val + '%';
            activeNumInput.value = val;
            activeNumInput.setSelectionRange(val.length - 1, val.length - 1);
        } else {
            const selectedText = val.slice(start, end);
            // 若已有小數點且新輸入的「.」不是取代掉那個小數點本身，則忽略
            if (key === '.' && val.includes('.') && !selectedText.includes('.')) return;
            const maxlen = activeNumInput.dataset.maxlen;
            const newVal = val.slice(0, start) + key + val.slice(end);
            if (maxlen && newVal.replace('.', '').length > parseInt(maxlen) && key !== '.') return;
            val = newVal;
            activeNumInput.value = val;
            const newPos = start + key.length;
            activeNumInput.setSelectionRange(newPos, newPos);
        }

        if (isGlowIntensity) {
            // 使用數字小鍵盤輸入時，即時在數字後方自動補上「%」，並讓游標停留在符號之前
            const digits = activeNumInput.value.replace(/%/g, '');
            const caret = Math.min(activeNumInput.selectionStart, digits.length);
            activeNumInput.value = digits + '%';
            activeNumInput.setSelectionRange(caret, caret);
        }
        
        activeNumInput.dispatchEvent(new Event('input', {bubbles: true}));
        // 🩹 修復：流光特效強度輸入框的套用邏輯僅監聽 'change'（於失焦時觸發），
        // 但手機小鍵盤只會派發 'input'，導致畫面顯示新數值卻從未真正套用，效果永遠停留在 100%。
        // 這裡額外同步派發 'change'，讓每次按鍵都立即生效。
        if (isGlowIntensity) activeNumInput.dispatchEvent(new Event('change', {bubbles: true}));
    }

    /* =========================================
       🖱️ 電腦版：上下鍵 / 滑鼠滾輪調整數值框
       - 下單櫃檯的股數輸入框：滑鼠移到框上即可直接用滾輪調整（不需先點擊聚焦）
       - 其他數值輸入框：需先點擊進入輸入狀態（聚焦）後，才能用滾輪調整；上下鍵一律需聚焦後才可使用
       ========================================= */
    const NUM_ADJUST_CONFIG = {
        'tm-hour':               { type: 'wrap', min: 0, max: 23, step: 1, pad: 2, after: 'padHour' },
        'tm-minute':             { type: 'wrap', min: 0, max: 59, step: 1, pad: 2, after: 'padMinute' },
        'tm-price':              { type: 'decimal', min: 0, step: 0.01, decimals: 2 },
        'tm-fxrate':             { type: 'decimal', min: 0, step: 0.01, decimals: 2 },
        'tm-shares':             { type: 'decimal', min: 0, step: 1, decimals: 0 },
        'cfg-stoploss-percent':  { type: 'decimal', min: 0.1, step: 1, decimals: 2 },
        'fee-list-rate':         { type: 'decimal', min: 0, step: 0.01, decimals: 4 },
        'fee-discount':          { type: 'decimal', min: 0.1, step: 0.1, decimals: 2 },
        'fee-min':               { type: 'decimal', min: 0, step: 1, decimals: 2 },
        'fee-odd-min':           { type: 'decimal', min: 0, step: 1, decimals: 2 },
        'fee-tax':               { type: 'decimal', min: 0, step: 0.01, decimals: 4 },
        'fee-buytax':            { type: 'decimal', min: 0, step: 0.01, decimals: 4 },
        'fee-ps-rate':           { type: 'decimal', min: 0, step: 0.001, decimals: 4 },
        'fee-ps-min':            { type: 'decimal', min: 0, step: 0.1, decimals: 2 },
        'fx-sim-price':          { type: 'decimal', min: 0, step: 1, decimals: 2 },
        'fx-sim-shares':         { type: 'decimal', min: 1, step: 1, decimals: 0 },
        'fee-ps-max':            { type: 'decimal', min: 0, step: 0.1, decimals: 2 },
        'cfg-node-val':          { type: 'slider', sliderId: 'cfg-node-slider' },
        'cfg-timeaxis-val':      { type: 'slider', sliderId: 'cfg-timeaxis-slider' },
        'cfg-valueaxis-val':     { type: 'slider', sliderId: 'cfg-valueaxis-slider' },
        'cfg-glow-intensity-val':{ type: 'slider', sliderId: 'cfg-glow-intensity' },
        'trade-shares':              { type: 'stepShares' },
        'stop-trigger-price-input':  { type: 'decimal', min: 0.01, step: 0.01, decimals: 2 },
        'limit-price-input':         { type: 'decimal', min: 0.01, step: 0.01, decimals: 2 },
        'sltp-trigger-price':        { type: 'decimal', min: 0.01, step: 1, decimals: 2 }
    };

    function adjustNumInput(input, dir) {
        const cfg = NUM_ADJUST_CONFIG[input.id];
        if (!cfg) return;

        if (cfg.type === 'stepShares') {
            stepShares(dir);
            return;
        }

        if (cfg.type === 'slider') {
            const slider = document.getElementById(cfg.sliderId);
            if (!slider) return;
            const min = parseInt(slider.min, 10), max = parseInt(slider.max, 10), step = parseInt(slider.step, 10) || 1;
            let val = parseInt(slider.value, 10) || min;
            val = Math.max(min, Math.min(max, val + dir * step));
            slider.value = val;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
            return;
        }

        if (cfg.type === 'wrap') {
            let val = parseInt(input.value, 10); if (isNaN(val)) val = 0;
            const span = cfg.max - cfg.min + 1;
            val = cfg.min + (((val - cfg.min) + dir * cfg.step) % span + span) % span;
            input.value = String(val).padStart(cfg.pad, '0');
            if (cfg.after === 'padHour') padHour(input); else if (cfg.after === 'padMinute') padMinute(input);
            return;
        }

        if (cfg.type === 'decimal') {
            let val = parseFloat(input.value); if (isNaN(val)) val = 0;
            val = val + dir * cfg.step;
            if (typeof cfg.min === 'number') val = Math.max(cfg.min, val);
            if (typeof cfg.max === 'number') val = Math.min(cfg.max, val);
            val = parseFloat(val.toFixed(cfg.decimals));
            input.value = cfg.decimals > 0 ? val.toFixed(cfg.decimals) : String(Math.round(val));
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return;
        }
    }

    document.querySelectorAll('.mobile-num').forEach(input => {
        if (!NUM_ADJUST_CONFIG[input.id]) return;

        // ⌨️ 上下鍵調整（一律需先聚焦該輸入框）
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowUp') { e.preventDefault(); adjustNumInput(input, 1); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); adjustNumInput(input, -1); }
        });

        // 🖱️ 滑鼠滾輪調整：下單櫃檯股數框滑過即可調整；其餘輸入框需先聚焦
        input.addEventListener('wheel', (e) => {
            const isOrderPanelInput = input.id === 'trade-shares';
            if (!isOrderPanelInput && document.activeElement !== input) return;
            e.preventDefault();
            adjustNumInput(input, e.deltaY < 0 ? 1 : -1);
        }, { passive: false });
    });

    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('mousedown', handleOutsideClick);
    function handleOutsideClick(e) {
        const numpad = document.getElementById('glass-numpad');
        if(numpad && numpad.style.display === 'grid' && window.innerWidth <= 768) {
            if(!numpad.contains(e.target) && !e.target.classList.contains('mobile-num')) {
                numpad.style.display = 'none';
                if(activeNumInput) { activeNumInput.blur(); activeNumInput = null; }
            }
        }
    }
