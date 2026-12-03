// AcornTrade｜中線波段模擬器 Alpaca 金鑰底部面板
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

// ════════════════════════════════════════════════════════════════
// ⑧ 頁面最下方：Alpaca Market Data API 金鑰設定面板（儲存於本機瀏覽器 localStorage）
// ════════════════════════════════════════════════════════════════
(function initAlpacaKeyBottomPanel() {
    // 1. 讓「⑥ 中線波段模擬器」的選單與快速按鈕也支援 1分K 與 Alpaca 長週期
    const swgModeSel = document.getElementById('swg-kline-mode');
    if (swgModeSel && !swgModeSel.querySelector('option[value="1m"]')) {
        swgModeSel.insertAdjacentHTML('afterbegin', '<option value="1m">1分K 模式（Alpaca 最高 10 年 ／ Yahoo 30 天）</option>');
    }
    const origSwgQuick = window.swgSetQuickDays;
    if (typeof origSwgQuick === 'function') {
        window.swgSetQuickDays = function(days) {
            const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            const now = new Date();
            document.getElementById('swg-end').value = iso(now);
            document.getElementById('swg-start').value = iso(new Date(now.getTime() - days * 86400e3));
            const rawT = (document.getElementById('swg-ticker')?.value || '').trim();
            const useAlpaca = window.simShouldUseAlpaca && window.simShouldUseAlpaca(rawT);
            if (!useAlpaca) {
                document.getElementById('swg-kline-mode').value = days > 58 ? '60m' : (days > 29 ? '5m' : document.getElementById('swg-kline-mode').value);
            }
        };
    }

    // 2. 在 .wrap 最底部插入 Alpaca API Key 設定卡片
    const wrap = document.querySelector('.hub-shared') || document.querySelector('.wrap');
    if (!wrap) return;

    const panel = document.createElement('details');
    panel.className = 'glass-panel';
    panel.id = 'alpaca-config-panel';
    panel.style.cssText = 'margin-top:12px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.08) !important;';
    panel.innerHTML = `
        <summary style="cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div style="font-weight:bold; font-size:12.5px; color:#bbb;">
                <i class="fa-solid fa-chevron-right alpaca-chev" style="font-size:10px; margin-right:4px; transition:transform .2s;"></i><i class="fa-solid fa-key" style="color:var(--color-acc);"></i> Alpaca Market Data API 金鑰設定
            </div>
            <span id="alpaca-status-badge" style="display:inline-block; padding:3px 8px; border-radius:6px; font-size:10.5px; font-family:monospace; font-weight:bold;"></span>
        </summary>
        <div style="font-size:11px; color:#888; line-height:1.6; margin:10px 0 12px;">
            填寫免費申請的 <b>Alpaca Paper Trading API Key</b> 並儲存後，本系統針對美股將自動改由 <b>Alpaca API v2</b> 抓取歷史 K 線，支援<b>最遠自 2016 年起（10 年以上）的 1 分 K、5 分 K 與 60 分 K</b>（自動處理 10,000 筆分頁與美東冬夏令時差）；若留空或查詢台股（.TW/.TWO），則自動使用 Yahoo Finance（1分K 自動以 7 天分段合併最多抓 30 天）。金鑰僅保存在您這台裝置的瀏覽器 <code>localStorage</code> 中。
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
            <div class="sim-grid2">
                <div>
                    <div class="sim-lbl">API Key ID</div>
                    <input type="text" id="alpaca-key-id" class="sim-in" placeholder="例如 PKXXXXXXXXXXXXXXXXXX" autocomplete="off" spellcheck="false" style="text-align:left; padding:0 10px; font-family:monospace;">
                </div>
                <div>
                    <div class="sim-lbl">Secret Key</div>
                    <div style="display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px;">
                        <input type="password" id="alpaca-secret-key" class="sim-in" placeholder="輸入 Alpaca Secret Key" autocomplete="off" spellcheck="false" style="text-align:left; padding:0 10px; font-family:monospace;">
                        <button type="button" class="sim-in" onclick="simToggleAlpacaSecret()" style="width:40px; padding:0; cursor:pointer; color:#aaa;" title="顯示／隱藏 Secret Key">
                            <i id="alpaca-eye-icon" class="fa-solid fa-eye"></i>
                        </button>
                    </div>
                </div>
            </div>

            <div class="sim-grid2">
                <div>
                    <div class="sim-lbl">除權息與股票分割還原（Adjustment）</div>
                    <select id="alpaca-adjustment" class="sim-in" style="text-align:left; padding:0 10px;">
                        <option value="split" selected>Split（自動還原股票拆股，推薦）</option>
                        <option value="all">All（同時還原股票拆股與現金股息）</option>
                        <option value="raw">Raw（未還原原始歷史價格）</option>
                    </select>
                </div>
                <div style="display:flex; align-items:flex-end; padding-bottom:4px;">
                    <label style="font-size:11px; color:#ccc; display:flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" id="alpaca-rth-only" checked>
                        僅保留美股正規盤 (09:30–16:00 ET，過濾盤前盤後)
                    </label>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr auto auto; gap:8px;">
                <button type="button" onclick="simSaveAlpacaKeys()" class="sim-in" style="background:var(--color-acc); color:#000; border:none; font-weight:bold; cursor:pointer;">
                    <i class="fa-solid fa-floppy-disk"></i> 儲存 Key 至本機瀏覽器並啟用
                </button>
                <button type="button" id="alpaca-test-btn" onclick="simTestAlpacaConnection()" class="sim-in" style="width:auto; padding:0 14px; cursor:pointer; color:var(--color-up); border-color:rgba(0,255,170,0.35);">
                    <i class="fa-solid fa-plug-circle-check"></i> 測試連線
                </button>
                <button type="button" onclick="simClearAlpacaKeys()" class="sim-in" style="width:auto; padding:0 14px; cursor:pointer; color:var(--color-sell);" title="清除本機儲存的 Key">
                    <i class="fa-solid fa-trash"></i> 清除
                </button>
            </div>
            <div id="alpaca-msg" style="display:none; font-size:11px; font-family:monospace; padding:6px 10px; border-radius:6px; background:rgba(0,0,0,0.4);"></div>
        </div>
    `;
    wrap.appendChild(panel);

    function refreshAlpacaUI() {
        const cfg = simGetAlpacaConfig();
        document.getElementById('alpaca-key-id').value = cfg.keyId;
        document.getElementById('alpaca-secret-key').value = cfg.secretKey;
        document.getElementById('alpaca-adjustment').value = cfg.adjustment || 'split';
        document.getElementById('alpaca-rth-only').checked = cfg.rthOnly !== false;

        const badge = document.getElementById('alpaca-status-badge');
        if (cfg.keyId && cfg.secretKey) {
            badge.style.background = 'rgba(0,255,170,0.15)';
            badge.style.color = 'var(--color-up)';
            badge.style.border = '1px solid rgba(0,255,170,0.35)';
            badge.innerText = `✓ 已啟用 Alpaca (${cfg.keyId.slice(0, 4)}...${cfg.keyId.slice(-3)})`;
        } else {
            badge.style.background = 'rgba(255,255,255,0.08)';
            badge.style.color = '#aaa';
            badge.style.border = '1px solid rgba(255,255,255,0.15)';
            badge.innerText = '未填寫 Key（預設使用 Yahoo）';
        }
        if (typeof simOnKlineModeChange === 'function') {
            simOnKlineModeChange('sim');
            simOnKlineModeChange('msr');
        }
    }

    function showAlpacaMsg(text, isErr) {
        const el = document.getElementById('alpaca-msg');
        if (!el) return;
        el.style.display = 'block';
        el.style.color = isErr ? 'var(--color-sell)' : 'var(--color-up)';
        el.style.border = `1px solid ${isErr ? 'rgba(255,69,96,0.35)' : 'rgba(0,255,170,0.35)'}`;
        el.innerText = text;
    }

    window.simToggleAlpacaSecret = function() {
        const inp = document.getElementById('alpaca-secret-key');
        const icon = document.getElementById('alpaca-eye-icon');
        if (!inp) return;
        const toShow = inp.type === 'password';
        inp.type = toShow ? 'text' : 'password';
        if (icon) icon.className = toShow ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
    };

    window.simSaveAlpacaKeys = function() {
        const keyId = (document.getElementById('alpaca-key-id').value || '').trim();
        const secretKey = (document.getElementById('alpaca-secret-key').value || '').trim();
        const adjustment = document.getElementById('alpaca-adjustment').value || 'split';
        const rthOnly = document.getElementById('alpaca-rth-only').checked;

        try {
            localStorage.setItem(SIM_ALPACA_STORAGE_KEY, JSON.stringify({ keyId, secretKey, adjustment, rthOnly }));
            simAlpacaMemCache.clear();
            refreshAlpacaUI();
            if (keyId && secretKey) {
                showAlpacaMsg('✓ 已成功儲存至本機瀏覽器！現在模擬美股時將自動採用 Alpaca 資料源（支援 10 年 1分K / 5分K / 60分K）。', false);
            } else {
                showAlpacaMsg('Key 欄位為空白，已切換回預設 Yahoo Finance 資料源。', false);
            }
        } catch (e) {
            showAlpacaMsg('儲存失敗：瀏覽器可能封鎖了本機儲存空間 (localStorage)。', true);
        }
    };

    window.simClearAlpacaKeys = function() {
        try { localStorage.removeItem(SIM_ALPACA_STORAGE_KEY); } catch (e) {}
        simAlpacaMemCache.clear();
        refreshAlpacaUI();
        showAlpacaMsg('已清除本機 Alpaca API Key，目前回復使用 Yahoo Finance 資料源。', false);
    };

    window.simTestAlpacaConnection = async function() {
        window.simSaveAlpacaKeys();
        if (!simHasAlpacaKey()) {
            return showAlpacaMsg('請先填寫 API Key ID 與 Secret Key 再測試連線。', true);
        }
        const btn = document.getElementById('alpaca-test-btn');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 測試中...';
        try {
            const nowSec = Math.floor(Date.now() / 1000);
            const r = await simFetchIntraday('AAPL', nowSec - 7 * 86400, nowSec - 1200, '1m');
            if (!r || !(r.timestamp || []).length) throw new Error('未收到 K 棒數據');
            showAlpacaMsg(`✓ 連線成功！已從 Alpaca 驗證取得 AAPL 最近 ${r.timestamp.length.toLocaleString()} 根 1 分 K 資料。`, false);
        } catch (err) {
            showAlpacaMsg(`✗ 連線失敗：${err.message || '請確認 Key 是否為有效的 Alpaca API Key'}`, true);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-plug-circle-check"></i> 測試連線';
        }
    };

    refreshAlpacaUI();
})();
