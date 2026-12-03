// AcornTrade｜多股接力尋優器（initMultiStockRelayOptimizer）
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

// ════════════════════════════════════════════════════════════════════════════
// ④ 多檔股票日內資金接力與運用順序最優解引擎 (Multi-Stock Intraday Capital Relay Optimizer)
//    直接貼於 open-gap-simulator.html 的 window.runOpenSimulator = runOpenSimulator; 之後
// ════════════════════════════════════════════════════════════════════════════
(function initMultiStockRelayOptimizer() {
    // 1. 動態注入專屬樣式與 UI 面板（完全沿用原系統 glass-panel 與 sim-* 規範）
    const styleEl = document.createElement('style');
    styleEl.textContent = `
        .msr-chip-list { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
        .msr-chip { display:inline-flex; align-items:center; gap:6px; background:rgba(0,212,255,0.12); border:1px solid rgba(0,212,255,0.35); color:#fff; padding:4px 10px; border-radius:999px; font-size:12px; font-family:monospace; font-weight:bold; }
        .msr-chip button { background:transparent; border:none; color:#ff4560; cursor:pointer; padding:0; font-size:12px; line-height:1; }
        .msr-quick-btn { background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.14); color:#ccc; border-radius:6px; padding:4px 8px; font-size:11px; cursor:pointer; font-family:monospace; }
        .msr-quick-btn:hover { border-color:var(--color-acc); color:#fff; }
        .msr-quick-btn.on { background:rgba(0,212,255,0.16); border-color:var(--color-acc); color:#fff; }
        .msr-quick-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(104px, 1fr)); gap:6px; margin-top:8px; }
        .msr-quick-grid .msr-quick-btn { display:flex; align-items:center; justify-content:center; gap:5px; padding:8px 6px; font-size:12px; font-weight:bold; border-radius:8px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .msr-quick-grid .msr-quick-btn .mk { font-size:10px; opacity:0.7; }
        .msr-sec-head { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; font-size:11.5px; font-weight:bold; color:#aaa; margin-top:16px; }
        .msr-empty { font-size:11px; color:#666; line-height:1.6; padding:6px 0; }
        .msr-rank-card { background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:10px; cursor:pointer; transition:border-color 0.2s, background 0.2s; }
        .msr-rank-card:hover, .msr-rank-card.active { border-color:var(--color-acc); background:rgba(0,212,255,0.06); }
        .msr-gantt-track { position:relative; height:36px; background:rgba(0,0,0,0.5); border:1px solid rgba(255,255,255,0.12); border-radius:8px; overflow:hidden; margin:6px 0; }
        .msr-gantt-bar { position:absolute; top:3px; bottom:3px; border-radius:5px; display:flex; flex-direction:column; justify-content:center; align-items:center; font-size:10px; font-family:monospace; color:#000; font-weight:bold; overflow:hidden; white-space:nowrap; padding:0 4px; box-shadow:0 2px 6px rgba(0,0,0,0.4); }
        .msr-badge { display:inline-block; padding:2px 6px; border-radius:4px; font-size:10px; font-family:monospace; font-weight:bold; }
    `;
    document.head.appendChild(styleEl);

        const msrWrap = document.getElementById('msr-wrap');
    if (!msrWrap) return;

    const panel = document.createElement('div');
    panel.className = 'glass-panel';
    panel.id = 'msr-panel';
    panel.style.cssText = 'padding:16px; margin-bottom:16px; overflow:hidden;';
    panel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <div style="font-weight:bold; font-size:13px;">
                <i class="fa-solid fa-diagram-project" style="color:var(--color-acc);"></i> 多檔股票日內資金接力與運用順序尋優器
            </div>
            <span class="msr-badge" style="background:rgba(0,255,170,0.15); color:var(--color-up); border:1px solid rgba(0,255,170,0.3);">4-Stage DAG Engine</span>
        </div>
        <div style="font-size:11px; color:#777; margin-bottom:12px; line-height:1.6;">
            結合多檔股票，在您指定的最早進場時間、最晚出場時間、最低勝率門檻與扣除手續費／交易稅條件下，將<b>同一筆資金在一天內依時間先後跨股重複使用（不重疊接力）</b>，自動找出最佳接力棒次、買賣時段與候補順序排行。日期區間、漲跌判定根數、模擬模式、扣費稅與區間黑名單皆於本面板獨立設定，不受主模擬器影響。
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
            <!-- 多檔股票選擇器 -->
            <div class="sim-card glow-divide-top">
                <div class="fx-card-title" style="margin-bottom:4px;">
                    1. 參與接力的股票
                    <span id="msr-count" class="msr-badge" style="margin-left:auto; background:rgba(0,212,255,0.12); color:var(--color-acc); border:1px solid rgba(0,212,255,0.3);">已選 0 / 12</span>
                </div>
                <div style="font-size:11px; color:#777; line-height:1.6; margin-bottom:10px;">建議 2～10 檔，且同為台股或同為海外市場（時段網格才會一致）。</div>

                <div style="display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px;">
                    <input type="text" id="msr-ticker-input" class="sim-in" placeholder="輸入代號，可用逗號分隔（2330, NVDA）" autocomplete="off" autocapitalize="characters" style="text-align:left; padding:0 12px; text-transform:uppercase; font-family:monospace;" onkeydown="if(event.key==='Enter'){event.preventDefault();msrAddInputTickers();}">
                    <button type="button" onclick="msrAddInputTickers()" class="sim-in" style="width:auto; padding:0 16px; cursor:pointer; color:#000; background:var(--color-acc); border:none; font-weight:bold;">加入</button>
                </div>

                <div class="msr-sec-head">
                    <span><i class="fa-solid fa-thumbtack" style="color:var(--color-acc);"></i> 自選釘選（前 10 檔）</span>
                    <span style="display:flex; gap:6px;">
                        <button type="button" class="msr-quick-btn" onclick="msrAddPinned()">全部加入</button>
                        <button type="button" class="msr-quick-btn" onclick="msrClearTickers()">清空已選</button>
                    </span>
                </div>
                <div id="msr-quick-picks" class="msr-quick-grid"></div>

                <div class="msr-sec-head" style="margin-top:14px;"><span>已選股票</span><span id="msr-market-hint" style="font-size:10.5px; font-weight:normal;"></span></div>
                <div id="msr-ticker-chips" class="msr-chip-list"></div>
            </div>

            <!-- 分析日期區間（獨立於上方主模擬器） -->
            <div class="sim-card glow-divide-top">
                <div class="fx-card-title" style="margin-bottom:8px;">2. 日期區間與判定規則</div>
                <div class="sim-grid2">
                    <div><div class="sim-lbl">起始日期</div><input type="date" id="msr-start" class="sim-in"></div>
                    <div><div class="sim-lbl">結束日期</div><input type="date" id="msr-end" class="sim-in"></div>
                </div>
                <div style="font-size:10.5px; color:#666; margin-top:6px; line-height:1.5;">5 分鐘 K 線 Yahoo 僅提供最近約 60 天，起始日期請在 58 天內。</div>

                <div class="sim-grid2" style="margin-top:12px;">
                    <div>
                        <div class="sim-lbl">漲跌判定：前幾根 5 分 K（0＝只看開盤價）</div>
                        <input type="text" id="msr-nbars" class="sim-in mobile-num" data-maxlen="2" onfocus="this.select()" value="0" inputmode="numeric">
                    </div>
                    <div>
                        <div class="sim-lbl">模擬模式</div>
                        <select id="msr-mode" class="sim-in" style="padding:0 6px;"><option value="daytrade">空手當沖：先買再賣</option><option value="holding">已有持股：先賣再買回</option></select>
                    </div>
                </div>
                <label style="font-size:11px; color:#aaa; display:flex; align-items:center; gap:6px; margin-top:10px;"><input type="checkbox" id="msr-fee-on" checked> 扣除手續費與交易稅（使用費率設定）</label>

                <details id="msr-bl" style="margin-top:12px;">
                    <summary style="cursor:pointer; font-size:12px; font-weight:bold; color:#ccc;"><i class="fa-solid fa-ban" style="color:var(--color-sell);"></i> 區間黑名單：這些幅度的日子一律空手 <span id="msr-bl-count" style="color:#888; font-weight:normal;">（0 組）</span></summary>
                    <div style="font-size:11px; color:#777; line-height:1.6; margin:8px 0;">各檔開盤（或判定）幅度落在黑名單區間內的日子，該檔當天不交易。本面板獨立設定，不影響主模擬器。</div>
                    <div id="msr-bls" style="display:flex; flex-direction:column; gap:8px;"></div>
                    <button type="button" onclick="msrAddBl()" class="sim-in" style="margin-top:8px; cursor:pointer; color:var(--color-sell); border-style:dashed;"><i class="fa-solid fa-plus"></i> 新增黑名單區間</button>
                </details>
            </div>

            <!-- 時間邊界與接力參數 -->
            <div class="sim-card glow-divide-top">
                <div class="sim-lbl" style="color:var(--color-acc); font-weight:bold; margin-bottom:8px;"><i class="fa-solid fa-clock"></i> 3. 日內資金接力時間邊界與緩衝條件</div>
                <div class="sim-grid2" style="margin-bottom:8px;">
                    <div>
                        <div class="sim-lbl" id="msr-tmin-lbl">最早開始交易時間（當地）</div>
                        <div class="sim-clock" id="msr-tmin-clk">
                            <input type="text" id="msr-tmin-ch" value="09" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric">
                            <span>:</span>
                            <input type="text" id="msr-tmin-cm" value="05" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric">
                        </div>
                        <div class="sim-offset" id="msr-tmin-off" style="display:none;">
                            <input type="text" id="msr-tmin-h" value="0" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>時</span>
                            <input type="text" id="msr-tmin-m" value="5" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>分</span>
                        </div>
                    </div>
                    <div>
                        <div class="sim-lbl" id="msr-tmax-lbl">最晚完畢交易時間（當地）</div>
                        <div class="sim-clock" id="msr-tmax-clk">
                            <input type="text" id="msr-tmax-ch" value="13" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric">
                            <span>:</span>
                            <input type="text" id="msr-tmax-cm" value="25" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric">
                        </div>
                        <div class="sim-offset" id="msr-tmax-off" style="display:none;">
                            <input type="text" id="msr-tmax-h" value="6" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>時</span>
                            <input type="text" id="msr-tmax-m" value="25" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>分</span>
                        </div>
                    </div>
                </div>
                <div class="sim-grid2" style="margin-bottom:8px;">
                    <div>
                        <div class="sim-lbl">每日最多接力棒數 (K_max)</div>
                        <select id="msr-kmax" class="sim-in" style="padding:0 8px;">
                            <option value="2">最多 2 棒接力</option>
                            <option value="3" selected>最多 3 棒接力（推薦）</option>
                            <option value="4">最多 4 棒接力</option>
                        </select>
                    </div>
                    <div>
                        <div class="sim-lbl">跨棒交割緩衝時間（分鐘）</div>
                        <select id="msr-buffer-min" class="sim-in" style="padding:0 8px;">
                            <option value="0">0 分鐘（同棒收盤即換股）</option>
                            <option value="5" selected>5 分鐘（1 根 K 棒緩衝，防滑價衝突）</option>
                            <option value="10">10 分鐘（2 根 K 棒緩衝）</option>
                            <option value="15">15 分鐘（3 根 K 棒緩衝）</option>
                        </select>
                    </div>
                </div>
                <div class="sim-grid2">
                    <div>
                        <div class="sim-lbl">單棒最短持倉時間（分鐘）</div>
                        <select id="msr-minhold-min" class="sim-in" style="padding:0 8px;">
                            <option value="5">5 分鐘（1 根 K 棒）</option>
                            <option value="10" selected>10 分鐘（2 根 K 棒）</option>
                            <option value="15">15 分鐘（3 根 K 棒）</option>
                            <option value="20">20 分鐘（4 根 K 棒）</option>
                        </select>
                    </div>
                    <div>
                        <div class="sim-lbl">日內資金滾動模式</div>
                        <select id="msr-compound-mode" class="sim-in" style="padding:0 8px;">
                            <option value="compound" selected>日內連乘複利（含當日已實現損益）</option>
                            <option value="fixed">日內固定本金（單日加總、跨日複利）</option>
                        </select>
                    </div>
                </div>
            </div>

            <!-- 篩選門檻與排行目標 -->
            <div class="sim-card glow-divide-top">
                <div class="sim-lbl" style="color:var(--color-up); font-weight:bold; margin-bottom:8px;"><i class="fa-solid fa-filter"></i> 4. 勝率門檻、候補機制與排行依據</div>
                <div class="sim-grid2" style="margin-bottom:8px;">
                    <div>
                        <div class="sim-lbl">最低總勝率門檻（%）≥</div>
                        <input type="text" id="msr-min-winrate" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="65" inputmode="decimal">
                    </div>
                    <div>
                        <div class="sim-lbl">最優解排行排序目標</div>
                        <select id="msr-rank-metric" class="sim-in" style="padding:0 8px;">
                            <option value="cum" selected>依「累計複利報酬 %」最高排行</option>
                            <option value="score">依「綜合穩健評分（報酬+勝率+高原）」排行</option>
                            <option value="win_rate">依「總勝率 %」最高排行</option>
                            <option value="calmar">依「報酬／最大單日虧損比」排行</option>
                        </select>
                    </div>
                </div>
                <div style="display:flex; flex-direction:column; gap:6px; font-size:11px; color:#aaa;">
                    <label style="display:flex; align-items:center; gap:6px;">
                        <input type="checkbox" id="msr-enable-fallback" checked>
                        啟用「狀態依存動態候補接力」（當主力股票方向不符空手時，同一時段自動指派候補股票接手資金）
                    </label>
                    <label style="display:flex; align-items:center; gap:6px;">
                        <input type="checkbox" id="msr-distinct-stocks">
                        強制跨棒主力股票不重複（每一棒必須換到不同標的）
                    </label>
                </div>
            </div>

            <!-- 手動設定每一棒 -->
            <details id="msr-manual" class="sim-card glow-divide-top">
                <summary style="cursor:pointer; font-size:12px; font-weight:bold; color:var(--color-acc);">
                    <i class="fa-solid fa-pen-ruler"></i> 手動設定每一棒（可新增、調整並儲存配置）
                </summary>
                <div style="font-size:11px; color:#888; line-height:1.6; margin:8px 0;">
                    不經尋優，直接自己決定每一棒用哪檔股票、做哪種方向、幾點買幾點賣；可選擇為每棒加上一檔「候補」。日期、K 線、判定根數、模式、費率、黑名單、跨棒緩衝與資金滾動模式沿用本頁設定。時間格式：台股填時鐘時間（例 09:05）；美股／海外填開盤後經過時間（例 00:05＝開盤後 5 分）。
                </div>
                <datalist id="msr-man-dl"></datalist>
                <div id="msr-man-legs" style="display:flex; flex-direction:column; gap:8px;"></div>
                <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
                    <button type="button" class="msr-quick-btn" onclick="msrManAddLeg()"><i class="fa-solid fa-plus"></i> 新增一棒</button>
                    <button type="button" class="msr-quick-btn" onclick="msrManClear()"><i class="fa-solid fa-eraser"></i> 清空</button>
                </div>
                <div id="msr-man-error" style="display:none; color:var(--color-sell); font-size:11px; margin-top:6px;"></div>
                <button id="msr-man-run" type="button" onclick="msrRunManual()" style="margin-top:8px; width:100%; background:var(--color-acc); border:none; color:#000; padding:10px; border-radius:8px; font-weight:bold; font-size:13px; cursor:pointer;">
                    <i class="fa-solid fa-play"></i> 執行手動接力模擬
                </button>
                <div style="border-top:1px solid rgba(255,255,255,0.1); margin-top:10px; padding-top:10px; display:flex; flex-direction:column; gap:8px;">
                    <div class="sim-lbl" style="margin:0;"><i class="fa-solid fa-floppy-disk"></i> 接力配置（存在這台裝置的瀏覽器）</div>
                    <div style="display:grid; grid-template-columns:minmax(0,1fr) auto auto auto; gap:8px;">
                        <select id="msr-man-preset" class="sim-in" style="text-align:left; padding:0 10px;"></select>
                        <button type="button" class="sim-in" onclick="msrManSavePreset()" style="cursor:pointer; color:#000; background:var(--color-acc); border:none; font-weight:bold; padding:0 12px;">儲存</button>
                        <button type="button" class="sim-in" onclick="msrManLoadPreset()" style="cursor:pointer; padding:0 12px;">載入</button>
                        <button type="button" class="sim-in" onclick="msrManDeletePreset()" style="cursor:pointer; color:var(--color-sell); padding:0 12px;">刪除</button>
                    </div>
                </div>
            </details>

            <div id="msr-error" style="display:none; color:var(--color-sell); font-size:11px;"></div>
            <button id="msr-run-btn" type="button" onclick="runMultiStockRelayOptimizer()" style="background:linear-gradient(90deg, var(--color-acc), var(--color-up)); border:none; color:#000; padding:12px; border-radius:8px; font-weight:bold; font-size:13px; cursor:pointer;">
                <i class="fa-solid fa-bolt"></i> 搜尋多檔日內資金接力最優解排行
            </button>
            <div id="msr-result" style="display:none; flex-direction:column; gap:12px; min-width:0;"></div>
        </div>
    `;
    msrWrap.appendChild(panel);
    if (window.setupMobileNumInput) panel.querySelectorAll('.mobile-num').forEach(window.setupMobileNumInput);

    // 2. 狀態管理：已選股票清單與市場時鐘同步
    // 日期區間預設：近 20 天（本面板獨立，不依賴主模擬器）
    (function msrInitDates() {
        try {
            const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            const e = document.getElementById('msr-end'), st = document.getElementById('msr-start');
            if (e && !e.value) e.value = iso(new Date());
            if (st && !st.value) st.value = iso(new Date(Date.now() - 20 * 86400e3));
        } catch (err) {}
    })();
    // 獨立的區間黑名單（與主模擬器的 simBlIds 互不影響）
    const msrBlIds = []; let msrBlSeq = 0;
    window.msrAddBl = function(d) {
        d = d || {};
        const id = 'm' + (++msrBlSeq); msrBlIds.push(id);
        const box = document.createElement('div'); box.className = 'sim-card'; box.id = `msr-bl-${id}`;
        box.innerHTML = `
            <div class="sim-grid2" style="margin-bottom:8px;">
                <div><div class="sim-lbl">幅度從（%）≥</div><input type="text" id="msr-${id}-th" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.th ?? 5}" inputmode="decimal"></div>
                <div><div class="sim-lbl">到（%）＜（空白＝不設上限）</div><input type="text" id="msr-${id}-to" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.to ?? ''}" placeholder="不限" inputmode="decimal"></div>
            </div>
            <div style="display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:end;">
                <div><div class="sim-lbl">方向</div><select id="msr-${id}-dir" class="sim-in" style="padding:0 6px;"><option value="both">漲跌皆可</option><option value="up">只限開漲</option><option value="down">只限開跌</option></select></div>
                <button type="button" onclick="msrRemoveBl('${id}')" class="sim-in" style="width:40px; padding:0; cursor:pointer; color:var(--color-sell);" title="刪除這組"><i class="fa-solid fa-xmark"></i></button>
            </div>`;
        document.getElementById('msr-bls').appendChild(box);
        if (window.setupMobileNumInput) box.querySelectorAll('.mobile-num').forEach(window.setupMobileNumInput);
        document.getElementById(`msr-${id}-dir`).value = d.dir || 'both';
        document.getElementById('msr-bl-count').innerText = `（${msrBlIds.length} 組）`;
    };
    window.msrRemoveBl = function(id) {
        const i = msrBlIds.indexOf(id); if (i >= 0) msrBlIds.splice(i, 1);
        const el = document.getElementById(`msr-bl-${id}`); if (el) el.remove();
        document.getElementById('msr-bl-count').innerText = `（${msrBlIds.length} 組）`;
    };

    const msrTickers = [];
    let msrChartInstance = null;
    let msrLastSchedules = [];
    let msrGridTimes = [];
    let msrOffMode = false;

    function msrSyncMarketUI() {
        msrOffMode = msrTickers.length > 0 && !msrTickers.every(t => simIsTW(t));
        for (const w of ['tmin', 'tmax']) {
            document.getElementById(`msr-${w}-clk`).style.display = msrOffMode ? 'none' : 'grid';
            document.getElementById(`msr-${w}-off`).style.display = msrOffMode ? 'grid' : 'none';
            document.getElementById(`msr-${w}-lbl`).innerText = (w === 'tmin' ? '最早開始交易' : '最晚完畢交易') + (msrOffMode ? '（開盤後）' : '（當地時間）');
        }
    }

    function msrPinnedTop10() {
        let st = {};
        try { st = state || {}; } catch (e) {} // 主程式的 state 可能尚未初始化（TDZ）
        return [...new Set(st.cardTickers || [])].slice(0, 10);
    }

    function msrRenderChips() {
        const box = document.getElementById('msr-ticker-chips');
        const cnt = document.getElementById('msr-count');
        if (cnt) cnt.innerText = `已選 ${msrTickers.length} / 12`;
        if (!msrTickers.length) {
            box.innerHTML = '<div class="msr-empty">尚未加入股票。請輸入代號，或點上方釘選清單（至少 2 檔）。</div>';
        } else {
            box.innerHTML = msrTickers.map((t, idx) => `
                <span class="msr-chip">
                    <span>#${idx + 1} ${escapeHtml(t)}</span>
                    <button type="button" onclick="msrRemoveTicker('${escapeHtml(t)}')" title="移除"><i class="fa-solid fa-xmark"></i></button>
                </span>
            `).join('');
        }

        // 快速點選：自選資產卡片中釘選的前 10 檔（點一下加入／再點一下移除）
        const pinned = msrPinnedTop10();
        const quickBox = document.getElementById('msr-quick-picks');
        quickBox.innerHTML = pinned.length ? pinned.map(t => {
            const on = msrTickers.includes(t);
            return `<button type="button" class="msr-quick-btn ${on ? 'on' : ''}" title="${escapeHtml(t)}" onclick="msrToggleTicker('${escapeHtml(t)}')"><span class="mk">${on ? '✓' : '+'}</span>${escapeHtml(t)}</button>`;
        }).join('') : '<div class="msr-empty" style="grid-column:1/-1;">自選資產卡片裡還沒有釘選的股票。</div>';

        // 市場一致性提示
        const hint = document.getElementById('msr-market-hint');
        if (hint) {
            const tw = msrTickers.filter(t => simIsTW(t)).length, ot = msrTickers.length - tw;
            if (!msrTickers.length) hint.innerHTML = '';
            else if (tw && ot) hint.innerHTML = '<span style="color:var(--color-sell);"><i class="fa-solid fa-triangle-exclamation"></i> 台股與海外混選，無法計算</span>';
            else hint.innerHTML = `<span style="color:#888;">${tw ? '台股（當地時鐘）' : '海外（開盤後時分）'}</span>`;
        }
        msrSyncMarketUI();
    }

    window.msrAddTicker = function(raw) {
        const parts = String(raw || '').split(/[,;\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
        for (const p of parts) {
            if (!msrTickers.includes(p) && msrTickers.length < 12) msrTickers.push(p);
        }
        msrRenderChips();
    };
    window.msrRemoveTicker = function(t) {
        const i = msrTickers.indexOf(t);
        if (i >= 0) msrTickers.splice(i, 1);
        msrRenderChips();
    };
    window.msrToggleTicker = function(t) {
        if (msrTickers.includes(t)) window.msrRemoveTicker(t); else window.msrAddTicker(t);
    };
    window.msrAddInputTickers = function() {
        const inp = document.getElementById('msr-ticker-input');
        if (inp && inp.value.trim()) {
            window.msrAddTicker(inp.value);
            inp.value = '';
        }
    };
    window.msrAddPinned = function() { msrPinnedTop10().forEach(t => window.msrAddTicker(t)); };
    window.msrClearTickers = function() { msrTickers.length = 0; msrRenderChips(); };
    msrRenderChips();
    setTimeout(msrRenderChips, 1500); // state 初始化後重畫快速點選清單

    // 輔助：格式化分鐘為 HH:MM 或 +XhYm
    function msrFmtMin(m, offMode) {
        if (offMode) {
            const h = Math.floor(m / 60), mm = m % 60;
            return `+${h}h${String(mm).padStart(2, '0')}m`;
        }
        const h = Math.floor(m / 60), mm = m % 60;
        return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }

    // 輔助：讀取時間設定為分鐘數
    function msrReadTimeMin(prefix, offMode) {
        if (!offMode) {
            const h = parseInt(document.getElementById(`${prefix}-ch`).value, 10);
            const m = parseInt(document.getElementById(`${prefix}-cm`).value, 10);
            return (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) ? null : h * 60 + m;
        }
        const h = parseInt(document.getElementById(`${prefix}-h`).value, 10) || 0;
        const m = parseInt(document.getElementById(`${prefix}-m`).value, 10) || 0;
        return h * 60 + m;
    }

    // 3. 四階段多檔日內資金接力尋優主函式（支援 5分K 精細 60天 ／ 60分K 粗略 730天）
    window.runMultiStockRelayOptimizer = async function(manualLegs) {
        const isManual = Array.isArray(manualLegs);
        const useTickers = isManual ? [...new Set(manualLegs.flatMap(l => [l.ticker, l.fbTicker].filter(Boolean)))] : msrTickers;
        const errEl = document.getElementById('msr-error');
        const outEl = document.getElementById('msr-result');
        const btn = document.getElementById('msr-run-btn');
        const fail = (msg) => { errEl.style.display = 'block'; errEl.innerText = msg; outEl.style.display = 'none'; };
        errEl.style.display = 'none';

        if (!isManual && msrTickers.length < 2) return fail('請至少加入 2 檔股票以進行跨股資金接力尋優');
        if (isManual && !useTickers.length) return fail('請至少為一棒填入標的');
        const sv = document.getElementById('msr-start').value;
        const ev = document.getElementById('msr-end').value;
        if (!sv || !ev) return fail('請先選擇起始與結束日期區間');
        const startMs = Date.parse(sv + 'T00:00:00Z'), endMs = Date.parse(ev + 'T00:00:00Z');
        if (endMs < startMs) return fail('結束日期不能早於起始日期');

        const kMeta = window.simGetKlineMeta ? window.simGetKlineMeta('msr') : { interval: '5m', is60m: false, stepMin: 5, maxDays: 58, label: '5分K' };
        const isCoarse = kMeta.is60m;
        if (Date.now() - startMs > kMeta.maxDays * 86400e3) {
            return fail(isCoarse
                ? '60 分鐘 K 線（粗略模式）Yahoo 最多提供最近 730 天，請將起始日期改為 730 天內'
                : '5 分鐘 K 線（精細模式）Yahoo 僅提供最近約 60 天，請將起始日期改為 58 天內，或切換為「60分K 粗略模式（最高 730 天）」');
        }

        const isAllTW = useTickers.every(t => simIsTW(t));
        const isAllNonTW = useTickers.every(t => !simIsTW(t));
        if (!isAllTW && !isAllNonTW) {
            return fail('為確保日內交易時段網格一致，請選擇同為台股或同為美股／海外市場之標的組合');
        }
        msrOffMode = !isAllTW;

        const tMinVal = msrReadTimeMin('msr-tmin', msrOffMode);
        const tMaxVal = msrReadTimeMin('msr-tmax', msrOffMode);
        if (!isManual && (tMinVal === null || tMaxVal === null || tMaxVal <= tMinVal + 10)) {
            return fail('請填入合法的最早開始與最晚完畢交易時間（最晚時間須晚於最早時間至少 15 分鐘）');
        }

        const kMax = parseInt(document.getElementById('msr-kmax').value, 10) || 3;
        const bufferMin = parseInt(document.getElementById('msr-buffer-min').value, 10) || 0;
        const minHoldMin = parseInt(document.getElementById('msr-minhold-min').value, 10) || 10;
        const compoundMode = document.getElementById('msr-compound-mode').value;
        const minWinRatePct = parseFloat(document.getElementById('msr-min-winrate').value) || 0;
        const minWinRate = Math.max(0, Math.min(100, minWinRatePct)) / 100.0;
        const rankMetric = document.getElementById('msr-rank-metric').value;
        const enableFallback = document.getElementById('msr-enable-fallback').checked;
        const distinctStocks = document.getElementById('msr-distinct-stocks').checked;

        const nDecide = Math.max(0, Math.min(30, parseInt(document.getElementById('msr-nbars').value, 10) || 0));
        const hold = document.getElementById('msr-mode').value === 'holding';
        const feeOn = document.getElementById('msr-fee-on').checked;

        const blacklist = [];
        for (const id of msrBlIds) {
            const th = parseFloat(document.getElementById(`msr-${id}-th`)?.value);
            const toRaw = (document.getElementById(`msr-${id}-to`)?.value || '').trim();
            const to = toRaw === '' ? null : parseFloat(toRaw);
            const dir = document.getElementById(`msr-${id}-dir`)?.value || 'both';
            if (th >= 0 && (to === null || to > th)) blacklist.push({ th, to, dir });
        }

        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 抓取多檔 ${kMeta.label} 並執行 4-Stage 接力尋優...`;

        try {
            const tPerfStart = performance.now();
            const p1 = Math.floor(startMs / 1000) - 8 * 86400;
            const p2 = Math.floor(endMs / 1000) + 2 * 86400;

            // ── Stage 1A: 平行抓取多檔股票 K 線（依模式帶入 5m 或 60m） ──
            const fetchedList = await Promise.all(useTickers.map(async (rawSym) => {
                const cands = /^\d{4,6}[A-Z]?$/.test(rawSym) ? [rawSym + '.TW', rawSym + '.TWO'] : [rawSym];
                for (const c of cands) {
                    try {
                        const r = await simFetchIntraday(c, p1, p2, kMeta.interval);
                        if (r) return { symbol: c, raw: rawSym, chart: r };
                    } catch (e) {}
                }
                return { symbol: rawSym, raw: rawSym, chart: null };
            }));

            const missing = fetchedList.filter(x => !x.chart).map(x => x.raw);
            if (missing.length) throw new Error(`查無以下代號的 ${kMeta.label} 資料：${missing.join(', ')}`);

            const S = fetchedList.length;
            const resolvedTickers = fetchedList.map(x => x.symbol);

            const perStockDays = fetchedList.map(({ chart: r }) => {
                const off = (r.meta && r.meta.gmtoffset) || 0;
                const q = r.indicators.quote[0] || {};
                const dMap = new Map();
                r.timestamp.forEach((t, i) => {
                    if (q.open[i] == null || q.close[i] == null) return;
                    const d = new Date((t + off) * 1000), key = d.toISOString().slice(0, 10);
                    if (!dMap.has(key)) dMap.set(key, []);
                    dMap.get(key).push({ m: d.getUTCHours() * 60 + d.getUTCMinutes(), o: q.open[i], c: q.close[i] });
                });
                const keys = [...dMap.keys()].sort();
                const dayInfo = new Map();
                for (let i = 1; i < keys.length; i++) {
                    const k = keys[i];
                    const ms = Date.parse(k + 'T00:00:00Z');
                    if (ms < startMs || ms > endMs) continue;
                    const bars = dMap.get(k).sort((a, b) => a.m - b.m);
                    const prevBars = dMap.get(keys[i - 1]);
                    if (!bars.length || !prevBars || !prevBars.length) continue;
                    const prevClose = prevBars[prevBars.length - 1].c;
                    if (!(prevClose > 0)) continue;
                    dayInfo.set(k, { bars, prevClose });
                }
                return dayInfo;
            });

            const commonDates = [...perStockDays[0].keys()].filter(dKey => perStockDays.every(m => m.has(dKey))).sort();
            if (commonDates.length < (isManual ? 1 : 5)) {
                throw new Error(`共同有效交易日僅 ${commonDates.length} 天（不足 ${isManual ? 1 : 5} 天），請拉長日期區間`);
            }
            const D = commonDates.length;

            // 建立統一時間網格：支援 1m / 5m 步進（長天期多檔 1m 時自動調整步進防記憶體溢位）；60m 由實際小時 K 棒建立
            msrGridTimes = [];
            let gridStep = kMeta.stepMin;
            if (!isCoarse) {
                if (kMeta.is1m && S * D > 65) {
                    gridStep = Math.min(5, Math.max(2, Math.ceil(Math.sqrt((S * D) / 45))));
                }
                if (!msrOffMode) {
                    for (let m = 540; m <= 810; m += gridStep) msrGridTimes.push(m);
                } else {
                    for (let m = 0; m <= 389; m += gridStep) msrGridTimes.push(m);
                }
            } else {
                const tSet = new Set();
                perStockDays.forEach(dMap => {
                    commonDates.forEach(dKey => {
                        const { bars } = dMap.get(dKey);
                        const t0 = msrOffMode ? bars[0].m : 0;
                        bars.forEach(b => tSet.add(b.m - t0));
                    });
                });
                msrGridTimes = [...tSet].sort((a, b) => a - b);
                const closeM = !msrOffMode ? 810 : Math.max(390, (msrGridTimes[msrGridTimes.length - 1] || 360) + 30);
                if (!msrGridTimes.includes(closeM)) msrGridTimes.push(closeM);
            }
            const T = msrGridTimes.length;

            // 60分K 下若最早開始填預設 09:05 (或 +0h05m)，自動對齊首根 09:00 (或 +0h00m)；若最晚填 13:20 則容許 13:30 收盤點
            const effTMin = isCoarse && tMinVal <= msrGridTimes[0] + 10 ? msrGridTimes[0] : tMinVal;
            const effTMax = isCoarse && tMaxVal >= msrGridTimes[T - 1] - 15 ? msrGridTimes[T - 1] : tMaxVal;

            let minStartIdx = msrGridTimes.findIndex(m => m >= effTMin);
            if (minStartIdx < 0) minStartIdx = 0;
            minStartIdx = Math.max(minStartIdx, nDecide);

            let maxFinishIdx = T - 1;
            for (let k = T - 1; k >= 0; k--) {
                if (msrGridTimes[k] <= effTMax) { maxFinishIdx = k; break; }
            }
            const minHoldBars = isManual ? 1 : Math.max(1, Math.round(minHoldMin / gridStep));
            const bufferBars = isCoarse ? Math.floor(bufferMin / 60) : Math.max(0, Math.round(bufferMin / gridStep));
            if (isManual) { minStartIdx = nDecide; maxFinishIdx = T - 1; }

            if (maxFinishIdx - minStartIdx < minHoldBars) {
                throw new Error('最早開始與最晚完畢時間區間過窄，無法容納最短持倉時間');
            }

            // ── Stage 1B: 建構四維報酬張量 R_tensor[s][d][bi * T + si] ──
            const R_tensor = Array.from({ length: S }, () => Array.from({ length: D }, () => new Float64Array(T * T).fill(NaN)));
            const P_buy_tensor = Array.from({ length: S }, () => Array.from({ length: D }, () => new Float64Array(T)));
            const P_sell_tensor = Array.from({ length: S }, () => Array.from({ length: D }, () => new Float64Array(T)));
            const sidesAll = Array.from({ length: S }, () => new Int8Array(D));
            const gapsAll = Array.from({ length: S }, () => new Float64Array(D));

            const N_SHARES = 1000;
            for (let s = 0; s < S; s++) {
                const sym = resolvedTickers[s];
                for (let d = 0; d < D; d++) {
                    const { bars, prevClose } = perStockDays[s].get(commonDates[d]);
                    const decideP = nDecide > 0 ? bars[Math.min(nDecide, bars.length) - 1].c : bars[0].o;
                    const gap = decideP / prevClose - 1.0;
                    gapsAll[s][d] = gap;
                    const gapAbs = Math.abs(gap) * 100.0;
                    const sideStr = decideP > prevClose ? 'up' : (decideP < prevClose ? 'down' : 'flat');
                    const isBl = blacklist.some(r => gapAbs >= r.th && (r.to === null || gapAbs < r.to) && (r.dir === 'both' || r.dir === sideStr));

                    if (sideStr === 'flat' || isBl) {
                        sidesAll[s][d] = 0;
                        continue;
                    }
                    sidesAll[s][d] = sideStr === 'up' ? 1 : -1;

                    const t0 = msrOffMode ? bars[0].m : 0;
                    const bIdxArr = new Int16Array(T).fill(-1);
                    for (let k = 0; k < T; k++) {
                        const targetM = msrGridTimes[k];
                        const bi = bars.findIndex((b, idx) => idx >= nDecide && (b.m - t0) >= targetM);
                        bIdxArr[k] = bi;
                        if (bi >= 0) {
                            P_buy_tensor[s][d][k] = bars[bi].o;
                            P_sell_tensor[s][d][k] = bars[bi].o;
                        } else {
                            P_sell_tensor[s][d][k] = bars[bars.length - 1].c;
                        }
                    }
                    P_sell_tensor[s][d][T - 1] = bars[bars.length - 1].c;

                    const rMat = R_tensor[s][d];
                    for (let bi = minStartIdx; bi <= maxFinishIdx - minHoldBars; bi++) {
                        const barBi = bIdxArr[bi];
                        if (barBi < 0) continue;
                        const buyP = P_buy_tensor[s][d][bi];
                        for (let si = bi + minHoldBars; si <= maxFinishIdx; si++) {
                            const targetSellM = msrGridTimes[si];
                            const barSi = bars.findIndex((b, idx) => idx > barBi && (b.m - t0) >= targetSellM);
                            if (barSi < 0 && bars.length - 1 <= barBi) continue;
                            const sellP = barSi >= 0 ? bars[barSi].o : bars[bars.length - 1].c;

                            let ret;
                            if (!hold) {
                                ret = sellP / buyP - 1.0;
                                if (feeOn) {
                                    const bc = computeTradeCosts(sym, buyP * N_SHARES, N_SHARES, 'BUY');
                                    const sc = computeTradeCosts(sym, sellP * N_SHARES, N_SHARES, 'SELL');
                                    ret = (sellP * N_SHARES - sc.fee - sc.tax) / (buyP * N_SHARES + bc.fee + (bc.tax || 0)) - 1.0;
                                }
                            } else {
                                ret = buyP / sellP - 1.0;
                                if (feeOn) {
                                    const sc = computeTradeCosts(sym, buyP * N_SHARES, N_SHARES, 'SELL');
                                    const bc = computeTradeCosts(sym, sellP * N_SHARES, N_SHARES, 'BUY');
                                    ret = (buyP * N_SHARES - sc.fee - sc.tax) / (sellP * N_SHARES + bc.fee + (bc.tax || 0)) - 1.0;
                                }
                            }
                            rMat[bi * T + si] = ret;
                        }
                    }
                }
            }

            // ── 手動模式：不做尋優，直接依使用者填寫的每一棒組成接力方案 ──
            if (isManual) {
                const modeName = { up: '只限開漲', down: '只限開跌', both: '漲跌皆可' };
                const gIdx = (min) => { const k = msrGridTimes.findIndex(m => m >= min); return k < 0 ? T - 1 : k; };
                const sOf = (t) => fetchedList.findIndex(x => x.raw === t);
                const mkUnit = (s, mode, bi, si) => {
                    const dailyRet = new Float64Array(D), dailyTraded = new Uint8Array(D);
                    let n = 0, wins = 0, cum = 1.0;
                    for (let d = 0; d < D; d++) {
                        const sd = sidesAll[s][d];
                        if (!(mode === 'up' ? sd === 1 : mode === 'down' ? sd === -1 : sd !== 0)) continue;
                        const r = R_tensor[s][d][bi * T + si];
                        if (isNaN(r)) continue;
                        dailyRet[d] = r; dailyTraded[d] = 1; n++; cum *= (1.0 + r); if (r > 0) wins++;
                    }
                    return { s, mode, bi, si, n, wins, cum, dailyRet, dailyTraded };
                };
                const legs = [];
                for (let k = 0; k < manualLegs.length; k++) {
                    const ml = manualLegs[k];
                    const bi = gIdx(ml.buy), si = gIdx(ml.sell);
                    if (si <= bi) throw new Error(`第 ${k + 1} 棒：賣出時間（對齊到 ${msrFmtMin(msrGridTimes[si], msrOffMode)}）必須晚於買進時間（${msrFmtMin(msrGridTimes[bi], msrOffMode)}）`);
                    if (bi < nDecide) throw new Error(`第 ${k + 1} 棒：買進時間早於「漲跌判定根數」所需的 ${nDecide} 根 K 棒`);
                    const u1 = mkUnit(sOf(ml.ticker), ml.mode, bi, si);
                    let leg;
                    if (ml.fbTicker) {
                        const fbBi = gIdx(ml.fbBuy), fbSi = gIdx(ml.fbSell);
                        if (fbSi <= fbBi) throw new Error(`第 ${k + 1} 棒的候補：賣出時間必須晚於買進時間`);
                        const u2 = mkUnit(sOf(ml.fbTicker), ml.fbMode, fbBi, fbSi);
                        const dailyRet = new Float64Array(D), dailyTraded = new Uint8Array(D);
                        let n = 0, wins = 0, cum = 1.0;
                        for (let d = 0; d < D; d++) {
                            if (u1.dailyTraded[d]) { dailyRet[d] = u1.dailyRet[d]; dailyTraded[d] = 1; }
                            else if (u2.dailyTraded[d]) { dailyRet[d] = u2.dailyRet[d]; dailyTraded[d] = 2; }
                            else continue;
                            n++; if (dailyRet[d] > 0) wins++; cum *= (1.0 + dailyRet[d]);
                        }
                        leg = { type: 'dynamic_slot', s: u1.s, ticker: resolvedTickers[u1.s], mode: ml.mode, modeLabel: modeName[ml.mode], pri_bi: bi, pri_si: si,
                            fb_s: u2.s, fb_ticker: resolvedTickers[u2.s], fb_mode: ml.fbMode, fb_modeLabel: modeName[ml.fbMode], fb_bi: fbBi, fb_si: fbSi,
                            bi: Math.min(bi, fbBi), si: Math.max(si, fbSi), n, wins, win_rate: n ? wins / n : 0, cum: cum - 1.0, stability: 0, dailyRet, dailyTraded };
                    } else {
                        leg = { type: 'single', s: u1.s, ticker: resolvedTickers[u1.s], mode: ml.mode, modeLabel: modeName[ml.mode],
                            fb_s: null, fb_ticker: null, fb_mode: null, fb_modeLabel: null, fb_bi: null, fb_si: null,
                            bi, si, n: u1.n, wins: u1.wins, win_rate: u1.n ? u1.wins / u1.n : 0, cum: u1.cum - 1.0, stability: 0, dailyRet: u1.dailyRet, dailyTraded: u1.dailyTraded };
                    }
                    if (k > 0 && leg.bi < legs[k - 1].si + bufferBars) {
                        throw new Error(`第 ${k + 1} 棒的買進時間（${msrFmtMin(msrGridTimes[leg.bi], msrOffMode)}）必須晚於第 ${k} 棒的賣出時間（${msrFmtMin(msrGridTimes[legs[k - 1].si], msrOffMode)}）加上交割緩衝`);
                    }
                    legs.push(leg);
                }
                const mkSch = (ls) => {
                    const df = new Float64Array(D).fill(1.0), ds = new Float64Array(D);
                    let nT = 0, wn = 0;
                    ls.forEach(l => { nT += l.n; wn += l.wins; for (let d = 0; d < D; d++) { df[d] *= (1.0 + l.dailyRet[d]); ds[d] += l.dailyRet[d]; } });
                    let cum = 1.0, worstDay = 0;
                    for (let d = 0; d < D; d++) { const dr = compoundMode === 'compound' ? (df[d] - 1.0) : ds[d]; cum *= (1.0 + dr); if (dr < worstDay) worstDay = dr; }
                    return { k: ls.length, legs: ls, last_si: ls[ls.length - 1].si, usedStocks: new Set(ls.map(l => l.s)), n_trades: nT, wins: wn, win_rate: nT ? wn / nT : 0,
                        dailyFactor: df, dailySimple: ds, cum: cum - 1.0, worstDay, stability: 0, score: 0, calmar: (cum - 1.0) / (Math.abs(worstDay) + 0.005) };
                };
                const sch = mkSch(legs);
                if (!sch.n_trades) throw new Error('依目前設定，這段期間沒有任何成交日（可能是方向條件不符、被黑名單排除，或時間早於判定根數）');
                msrLastSchedules = [sch];
                renderMsrResults({
                    topRanked: [sch], bestSingle: mkSch([legs[0]]), commonDates, elapsedMs: (performance.now() - tPerfStart).toFixed(1),
                    rawCount: 0, eliteCount: 0, evalCount: 1, feeOn, hold, compoundMode,
                    R_tensor, P_buy_tensor, P_sell_tensor, gapsAll, resolvedTickers,
                    gridTimes: msrGridTimes.slice(), offMode: msrOffMode, manual: true
                });
                return;
            }

            // ── Stage 2: 提取原子策略單元 (ASU) 並執行高原穩定度與時間桶剪枝 ──
            const rawCandidates = [];
            const minSubTrades = Math.max(3, Math.min(5, Math.floor(D * 0.15)));
            const preWinFloor = Math.max(0.45, minWinRate - 0.18);

            for (let s = 0; s < S; s++) {
                const modes = [
                    { name: 'up', label: '只限開漲', check: (v) => v === 1 },
                    { name: 'down', label: '只限開跌', check: (v) => v === -1 },
                    { name: 'both', label: '漲跌皆可', check: (v) => v === 1 || v === -1 }
                ];
                for (const mObj of modes) {
                    const activeDays = [];
                    for (let d = 0; d < D; d++) {
                        if (mObj.check(sidesAll[s][d])) activeDays.push(d);
                    }
                    if (activeDays.length < minSubTrades) continue;

                    const cumGrid = new Float64Array(T * T).fill(NaN);
                    const winGrid = new Float64Array(T * T).fill(NaN);

                    for (let bi = minStartIdx; bi <= maxFinishIdx - minHoldBars; bi++) {
                        for (let si = bi + minHoldBars; si <= maxFinishIdx; si++) {
                            let cum = 1.0, wins = 0, validCnt = 0;
                            const idx = bi * T + si;
                            for (let i = 0; i < activeDays.length; i++) {
                                const r = R_tensor[s][activeDays[i]][idx];
                                if (!isNaN(r)) {
                                    cum *= (1.0 + r);
                                    if (r > 0) wins++;
                                    validCnt++;
                                }
                            }
                            if (validCnt >= minSubTrades) {
                                cumGrid[idx] = cum - 1.0;
                                winGrid[idx] = wins / validCnt;
                            }
                        }
                    }

                    for (let bi = minStartIdx; bi <= maxFinishIdx - minHoldBars; bi++) {
                        for (let si = bi + minHoldBars; si <= maxFinishIdx; si++) {
                            const idx = bi * T + si;
                            const cVal = cumGrid[idx], wVal = winGrid[idx];
                            if (isNaN(cVal) || cVal <= 0.002 || wVal < preWinFloor) continue;

                            let maxNb = -Infinity, sumNb = 0, sumSqNb = 0, posNb = 0, cntNb = 0;
                            for (let dbi = -1; dbi <= 1; dbi++) {
                                for (let dsi = -1; dsi <= 1; dsi++) {
                                    const nbi = bi + dbi, nsi = si + dsi;
                                    if (nbi >= minStartIdx && nsi <= maxFinishIdx && nsi - nbi >= minHoldBars) {
                                        const nv = cumGrid[nbi * T + nsi];
                                        if (!isNaN(nv)) {
                                            if (nv > maxNb) maxNb = nv;
                                            sumNb += nv;
                                            sumSqNb += nv * nv;
                                            if (nv > 0) posNb++;
                                            cntNb++;
                                        }
                                    }
                                }
                            }
                            if (!isCoarse && cntNb > 1 && maxNb > 0 && cVal < maxNb * 0.90) continue;

                            const meanNb = sumNb / cntNb;
                            const stdNb = Math.sqrt(Math.max(0, sumSqNb / cntNb - meanNb * meanNb)) + 1e-6;
                            const posRateNb = posNb / cntNb;
                            const stability = posRateNb * 0.6 + (1.0 / (1.0 + stdNb / (Math.abs(meanNb) + 0.01))) * 0.4;

                            const dailyRet = new Float64Array(D);
                            const dailyTraded = new Uint8Array(D);
                            let wins = 0, nTr = 0;
                            for (let i = 0; i < activeDays.length; i++) {
                                const d = activeDays[i];
                                const r = R_tensor[s][d][idx];
                                if (!isNaN(r)) {
                                    dailyRet[d] = r;
                                    dailyTraded[d] = 1;
                                    if (r > 0) wins++;
                                    nTr++;
                                }
                            }

                            const score = cVal * 0.65 + wVal * 0.20 + stability * 0.15;
                            rawCandidates.push({
                                type: 'single', s, ticker: resolvedTickers[s],
                                mode: mObj.name, modeLabel: mObj.label,
                                fb_s: null, fb_ticker: null, fb_mode: null, fb_modeLabel: null,
                                fb_bi: null, fb_si: null,
                                bi, si, n: nTr, wins, win_rate: wVal, cum: cVal,
                                stability, dailyRet, dailyTraded, score
                            });
                        }
                    }
                }
            }

            const bucketDiv = isCoarse ? 1 : 4;
            const bucketMap = new Map();
            for (const c of rawCandidates) {
                const bKey = `${c.s}_${c.mode}_${Math.floor(c.bi / bucketDiv)}_${Math.floor(c.si / bucketDiv)}`;
                if (!bucketMap.has(bKey)) bucketMap.set(bKey, []);
                bucketMap.get(bKey).push(c);
            }
            const eliteUnits = [];
            for (const lst of bucketMap.values()) {
                lst.sort((a, b) => b.score - a.score);
                eliteUnits.push(...lst.slice(0, 2));
            }

            // ── Stage 2.5: 狀態依存動態候補槽位擴增 ──
            const fallbackUnits = [];
            if (enableFallback) {
                const dirUnits = eliteUnits.filter(u => u.mode !== 'both' && u.cum > 0.02);
                dirUnits.sort((a, b) => b.score - a.score);
                const topDir = dirUnits.slice(0, 65);
                const maxSpanSlack = isCoarse ? 1 : 4;

                for (let i = 0; i < topDir.length; i++) {
                    const u1 = topDir[i];
                    for (let j = 0; j < topDir.length; j++) {
                        const u2 = topDir[j];
                        if (u1.s === u2.s) continue;
                        const cBi = Math.min(u1.bi, u2.bi);
                        const cSi = Math.max(u1.si, u2.si);
                        const span1 = u1.si - u1.bi, span2 = u2.si - u2.bi;
                        if (cSi - cBi > Math.max(span1, span2) + maxSpanSlack) continue;

                        let nFb = 0, winsFb = 0, cumFb = 1.0;
                        for (let d = 0; d < D; d++) {
                            if (!u1.dailyTraded[d] && u2.dailyTraded[d]) {
                                const r = u2.dailyRet[d];
                                nFb++;
                                if (r > 0) winsFb++;
                                cumFb *= (1.0 + r);
                            }
                        }
                        if (nFb < 3 || (winsFb / nFb) < Math.max(0.50, minWinRate - 0.10) || cumFb <= 1.01) continue;

                        const combRet = new Float64Array(D);
                        const combTraded = new Uint8Array(D);
                        let combCum = 1.0;
                        for (let d = 0; d < D; d++) {
                            if (u1.dailyTraded[d]) {
                                combRet[d] = u1.dailyRet[d];
                                combTraded[d] = 1;
                            } else if (u2.dailyTraded[d]) {
                                combRet[d] = u2.dailyRet[d];
                                combTraded[d] = 2;
                            }
                            combCum *= (1.0 + combRet[d]);
                        }
                        const combN = u1.n + nFb;
                        const combWins = u1.wins + winsFb;
                        const combWr = combWins / combN;
                        const combCumVal = combCum - 1.0;
                        const combStab = (u1.stability * u1.n + u2.stability * nFb) / combN;
                        const combScore = combCumVal * 0.65 + combWr * 0.20 + combStab * 0.15;

                        fallbackUnits.push({
                            type: 'dynamic_slot',
                            s: u1.s, ticker: u1.ticker, mode: u1.mode, modeLabel: u1.modeLabel,
                            pri_bi: u1.bi, pri_si: u1.si,
                            fb_s: u2.s, fb_ticker: u2.ticker, fb_mode: u2.mode, fb_modeLabel: u2.modeLabel,
                            fb_bi: u2.bi, fb_si: u2.si,
                            bi: cBi, si: cSi, n: combN, wins: combWins,
                            win_rate: combWr, cum: combCumVal, stability: combStab,
                            dailyRet: combRet, dailyTraded: combTraded, score: combScore
                        });
                    }
                }
                fallbackUnits.sort((a, b) => b.score - a.score);
            }

            const allSlotUnits = [...eliteUnits, ...fallbackUnits.slice(0, 80)];
            allSlotUnits.sort((a, b) => (a.bi - b.bi) || (a.si - b.si));

            if (!allSlotUnits.length) {
                throw new Error('在目前時間範圍與條件下找不到正報酬的原子策略單元，請放寬勝率門檻或調整時間區間');
            }

            // ── Stage 3: 受限有向無環圖集束搜尋 (Constrained DAG Beam Search) ──
            const BEAM_WIDTH = 140;
            const schedulesByK = { 1: [] };

            for (const u of allSlotUnits) {
                const df = new Float64Array(D);
                const ds = new Float64Array(D);
                let worstDay = 0;
                for (let d = 0; d < D; d++) {
                    df[d] = 1.0 + u.dailyRet[d];
                    ds[d] = u.dailyRet[d];
                    if (u.dailyRet[d] < worstDay) worstDay = u.dailyRet[d];
                }
                schedulesByK[1].push({
                    k: 1, legs: [u], last_si: u.si,
                    usedStocks: new Set([u.s]),
                    n_trades: u.n, wins: u.wins, win_rate: u.win_rate,
                    dailyFactor: df, dailySimple: ds,
                    cum: u.cum, worstDay, stability: u.stability, score: u.score
                });
            }

            for (let k = 2; k <= kMax; k++) {
                const prevList = schedulesByK[k - 1] || [];
                const bySi = new Map();
                for (const sch of prevList) {
                    if (!bySi.has(sch.last_si)) bySi.set(sch.last_si, []);
                    bySi.get(sch.last_si).push(sch);
                }
                let frontier = [];
                for (const lst of bySi.values()) {
                    lst.sort((a, b) => b.score - a.score);
                    frontier.push(...lst.slice(0, 7));
                }
                frontier.sort((a, b) => b.score - a.score);
                frontier = frontier.slice(0, BEAM_WIDTH);

                const nextList = [];
                for (const sch of frontier) {
                    const minNextBi = sch.last_si + bufferBars;
                    for (const u of allSlotUnits) {
                        if (u.bi < minNextBi) continue;
                        if (distinctStocks && sch.usedStocks.has(u.s)) continue;

                        const newN = sch.n_trades + u.n;
                        const newWins = sch.wins + u.wins;
                        const newWr = newWins / newN;
                        if (newWr < Math.max(0.50, minWinRate - 0.08)) continue;

                        const newDf = new Float64Array(D);
                        const newDs = new Float64Array(D);
                        let newCum = 1.0, worstDay = 0;
                        for (let d = 0; d < D; d++) {
                            newDf[d] = sch.dailyFactor[d] * (1.0 + u.dailyRet[d]);
                            newDs[d] = sch.dailySimple[d] + u.dailyRet[d];
                            const dayRet = compoundMode === 'compound' ? (newDf[d] - 1.0) : newDs[d];
                            newCum *= (1.0 + dayRet);
                            if (dayRet < worstDay) worstDay = dayRet;
                        }
                        const newCumVal = newCum - 1.0;
                        const newStab = (sch.stability * sch.n_trades + u.stability * u.n) / newN;
                        const newScore = newCumVal * 0.65 + newWr * 0.20 + newStab * 0.15;

                        const nextUsed = new Set(sch.usedStocks);
                        nextUsed.add(u.s);

                        nextList.push({
                            k, legs: [...sch.legs, u], last_si: u.si,
                            usedStocks: nextUsed,
                            n_trades: newN, wins: newWins, win_rate: newWr,
                            dailyFactor: newDf, dailySimple: newDs,
                            cum: newCumVal, worstDay, stability: newStab, score: newScore
                        });
                    }
                }
                schedulesByK[k] = nextList;
            }

            // ── Stage 4: 彙總符合最低勝率門檻之最優解排行 ──
            let allValid = [];
            for (let k = 1; k <= kMax; k++) {
                for (const sch of (schedulesByK[k] || [])) {
                    if (sch.win_rate >= minWinRate && sch.cum > 0) {
                        sch.calmar = sch.cum / (Math.abs(sch.worstDay) + 0.005);
                        allValid.push(sch);
                    }
                }
            }

            if (!allValid.length) {
                throw new Error(`找不到總勝率 ≥ ${minWinRatePct}% 且正報酬的接力組合，請調降最低勝率門檻或放寬時間條件`);
            }

            allValid.sort((a, b) => (b[rankMetric] || b.cum) - (a[rankMetric] || a.cum));

            const sigDiv = isCoarse ? 1 : 3;
            const topRanked = [];
            const seenSig = new Set();
            for (const sch of allValid) {
                const sig = sch.legs.map(l => `${l.ticker}:${l.mode}:${l.fb_ticker || ''}:${Math.floor(l.bi / sigDiv)}-${Math.floor(l.si / sigDiv)}`).join('|');
                if (seenSig.has(sig)) continue;
                seenSig.add(sig);
                topRanked.push(sch);
                if (topRanked.length >= 10) break;
            }

            const bestSingle = (schedulesByK[1] || []).filter(s => s.win_rate >= minWinRate).sort((a, b) => b.cum - a.cum)[0] || topRanked[0];
            const elapsedMs = (performance.now() - tPerfStart).toFixed(1);

            msrLastSchedules = topRanked;
            renderMsrResults({
                topRanked, bestSingle, commonDates, elapsedMs,
                rawCount: rawCandidates.length, eliteCount: allSlotUnits.length,
                evalCount: allValid.length, feeOn, hold, compoundMode,
                R_tensor, P_buy_tensor, P_sell_tensor, gapsAll, resolvedTickers,
                gridTimes: msrGridTimes.slice(), offMode: msrOffMode
            });
        } catch (err) {
            fail(err.message || '尋優過程發生錯誤');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-bolt"></i> 搜尋多檔日內資金接力最優解排行';
        }
    };

    // 4. 渲染最優解排行榜、日內接力時序甘特圖、Chart.js 複利曲線與逐日明細
    function renderMsrResults(ctx) {
        const outEl = document.getElementById('msr-result');
        const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
        const col = (x) => x >= 0 ? 'var(--color-up)' : 'var(--color-down)';

        const legSummaryHtml = (legs) => legs.map((l, idx) => {
            const t1 = msrFmtMin(msrGridTimes[l.pri_bi ?? l.bi], msrOffMode);
            const t2 = msrFmtMin(msrGridTimes[l.pri_si ?? l.si], msrOffMode);
            const fbStr = l.fb_ticker
                ? ` <span style="color:var(--color-warn);">[候補:${escapeHtml(l.fb_ticker)}(${l.fb_modeLabel} ${msrFmtMin(msrGridTimes[l.fb_bi], msrOffMode)}-${msrFmtMin(msrGridTimes[l.fb_si], msrOffMode)})]</span>`
                : '';
            return `<span style="color:#fff; font-weight:bold;">第${idx + 1}棒</span> <span style="color:var(--color-acc);">${escapeHtml(l.ticker)}</span>(${l.modeLabel} ${t1}–${t2})${fbStr}`;
        }).join(' <i class="fa-solid fa-arrow-right" style="color:#666; font-size:10px; margin:0 4px;"></i> ');

        outEl.innerHTML = `
            <div style="font-size:11.5px; color:#aaa; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                <span>共對齊 <b style="color:#fff;">${ctx.commonDates.length}</b> 個交易日${ctx.manual ? '・手動設定的接力方案' : `・評估 <b style="color:#fff;">${ctx.rawCount.toLocaleString()}</b> 組原子區間・精煉 <b style="color:var(--color-acc);">${ctx.eliteCount}</b> 組菁英槽位`}</span>
                <span style="font-family:monospace; color:var(--color-up);">⚡ 耗時 ${ctx.elapsedMs} ms</span>
            </div>

            <!-- Top-N 最優資金接力排行榜 -->
            <div style="display:flex; flex-direction:column; gap:6px;">
                <div class="sim-lbl" style="color:#ccc; font-weight:bold;">${ctx.manual ? '✍️ 手動接力方案（時序圖與逐日明細如下）' : '🏆 多檔日內資金接力最優解排行（點擊任一方案檢視時序圖與逐日明細）'}</div>
                <div id="msr-leaderboard" style="display:flex; flex-direction:column; gap:6px; max-height:310px; overflow-y:auto; padding-right:2px;">
                    ${ctx.topRanked.map((sch, idx) => `
                        <div class="msr-rank-card ${idx === 0 ? 'active' : ''}" id="msr-rank-item-${idx}" onclick="msrSelectSchedule(${idx})">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; gap:8px; flex-wrap:wrap;">
                                <div>
                                    <span class="msr-badge" style="background:${idx === 0 ? 'var(--color-up)' : 'rgba(255,255,255,0.12)'}; color:${idx === 0 ? '#000' : '#fff'};">${ctx.manual ? '手動' : 'TOP ' + (idx + 1)}</span>
                                    <span class="msr-badge" style="background:rgba(0,212,255,0.15); color:var(--color-acc);">${sch.k} 棒接力</span>
                                    ${ctx.manual ? '' : `<span style="font-size:11px; color:#aaa; font-family:monospace; margin-left:4px;">穩定度 ${(sch.stability * 100).toFixed(1)}</span>`}
                                </div>
                                <div style="font-family:monospace; font-size:12.5px; font-weight:bold;">
                                    累計 <span style="color:${col(sch.cum)};">${pct(sch.cum)}</span>
                                    ・勝率 <span style="color:#fff;">${(sch.win_rate * 100).toFixed(1)}%</span>
                                    <span style="font-size:10.5px; color:#888;">(${sch.wins}/${sch.n_trades}筆)</span>
                                </div>
                            </div>
                            <div style="font-size:11px; font-family:monospace; line-height:1.5; color:#ccc;">
                                ${legSummaryHtml(sch.legs)}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>

            <!-- 選中方案之詳細儀表板與時序甘特圖 -->
            <div id="msr-detail-view" style="display:flex; flex-direction:column; gap:12px;"></div>
        `;
        outEl.style.display = 'flex';
        window.msrLastCtx = ctx; // 供「匯出純文字」使用
        window.msrSelectSchedule = (idx) => {
            renderSelectedScheduleDetail(idx, ctx);
            if (!ctx.manual && typeof window.msrLoadScheduleToManual === 'function') window.msrLoadScheduleToManual(idx, true);
        };
        renderSelectedScheduleDetail(0, ctx);
    }

    function renderSelectedScheduleDetail(idx, ctx) {
        document.querySelectorAll('.msr-rank-card').forEach((el, i) => {
            if (i === idx) el.classList.add('active');
            else el.classList.remove('active');
        });
        const sch = ctx.topRanked[idx];
        if (!sch) return;

        const detailBox = document.getElementById('msr-detail-view');
        const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
        const col = (x) => x >= 0 ? 'var(--color-up)' : 'var(--color-down)';

        // 計算逐日損益序列與累計曲線
        const D = ctx.commonDates.length;
        const labels = [];
        const relayCurve = [];
        const singleCurve = [];
        let cumRelay = 1.0, cumSingle = 1.0;
        let activeDaysCount = 0, bestDayRet = -Infinity, worstDayRet = Infinity;
        let bestDayStr = '', worstDayStr = '';
        const dailyLogs = [];

        for (let d = 0; d < D; d++) {
            const dateStr = ctx.commonDates[d];
            const dayRet = ctx.compoundMode === 'compound' ? (sch.dailyFactor[d] - 1.0) : sch.dailySimple[d];
            const singleDayRet = ctx.bestSingle ? (ctx.compoundMode === 'compound' ? (ctx.bestSingle.dailyFactor[d] - 1.0) : ctx.bestSingle.dailySimple[d]) : 0;

            cumRelay *= (1.0 + dayRet);
            cumSingle *= (1.0 + singleDayRet);
            labels.push(dateStr.slice(5));
            relayCurve.push((cumRelay - 1.0) * 100.0);
            singleCurve.push((cumSingle - 1.0) * 100.0);

            const executedLegs = [];
            for (let k = 0; k < sch.legs.length; k++) {
                const l = sch.legs[k];
                const trCode = l.dailyTraded[d];
                if (trCode > 0) {
                    const isFb = trCode === 2;
                    const sIdx = isFb ? l.fb_s : l.s;
                    const sym = isFb ? l.fb_ticker : l.ticker;
                    const modeLbl = isFb ? `候補:${l.fb_modeLabel}` : l.modeLabel;
                    const useBi = isFb ? l.fb_bi : (l.pri_bi ?? l.bi);
                    const useSi = isFb ? l.fb_si : (l.pri_si ?? l.si);
                    const buyP = ctx.P_buy_tensor[sIdx][d][useBi];
                    const sellP = ctx.P_sell_tensor[sIdx][d][useSi];
                    const gap = ctx.gapsAll[sIdx][d];
                    executedLegs.push({
                        legNum: k + 1, sym, modeLbl,
                        tBuy: msrFmtMin(msrGridTimes[useBi], msrOffMode),
                        tSell: msrFmtMin(msrGridTimes[useSi], msrOffMode),
                        buyP, sellP, gap, ret: l.dailyRet[d]
                    });
                }
            }
            if (executedLegs.length > 0) {
                activeDaysCount++;
                if (dayRet > bestDayRet) { bestDayRet = dayRet; bestDayStr = dateStr.slice(5); }
                if (dayRet < worstDayRet) { worstDayRet = dayRet; worstDayStr = dateStr.slice(5); }
                dailyLogs.push({ dateStr, dayRet, cumNow: cumRelay - 1.0, executedLegs });
            }
        }

        // 建立日內甘特圖比例尺
        const gMin = msrGridTimes[0], gMax = msrGridTimes[msrGridTimes.length - 1];
        const gSpan = Math.max(1, gMax - gMin);
        const legColors = ['#00d4ff', '#00ffaa', '#feb019', '#c58af9'];

        const ganttBarsHtml = sch.legs.map((l, k) => {
            const tStart = msrGridTimes[l.bi], tEnd = msrGridTimes[l.si];
            const leftPct = ((tStart - gMin) / gSpan) * 100;
            const widthPct = Math.max(4, ((tEnd - tStart) / gSpan) * 100);
            const c = legColors[k % legColors.length];
            return `
                <div class="msr-gantt-bar" style="left:${leftPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%; background:${c};" title="第${k + 1}棒 ${l.ticker} (${msrFmtMin(tStart, msrOffMode)}–${msrFmtMin(tEnd, msrOffMode)})">
                    <span>#${k + 1} ${escapeHtml(l.ticker)}${l.fb_ticker ? '/' + escapeHtml(l.fb_ticker) : ''}</span>
                    <span style="font-size:9px; opacity:0.85;">${msrFmtMin(tStart, msrOffMode)}-${msrFmtMin(tEnd, msrOffMode)}</span>
                </div>
            `;
        }).join('');

        const cardHtml = (t, v, c) => `
            <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:8px 10px;">
                <div style="font-size:10px; color:#888;">${t}</div>
                <div style="font-family:monospace; font-weight:bold; font-size:14px; ${c ? 'color:' + c : ''}">${v}</div>
            </div>
        `;

        detailBox.innerHTML = `
            <div class="sim-stats">
                ${cardHtml('接力累計報酬（複利）', pct(sch.cum), col(sch.cum))}
                ${cardHtml('總交易勝率', (sch.win_rate * 100).toFixed(1) + '% (' + sch.wins + '/' + sch.n_trades + ')', '#fff')}
                ${cardHtml('資金動用天數比例', ((activeDaysCount / D) * 100).toFixed(1) + '% (' + activeDaysCount + '/' + D + '天)', 'var(--color-acc)')}
                ${cardHtml('最佳單日接力損益', bestDayRet > -Infinity ? pct(bestDayRet) + ' ' + bestDayStr : '-', col(bestDayRet))}
                ${cardHtml('最差單日接力損益', worstDayRet < Infinity ? pct(worstDayRet) + ' ' + worstDayStr : '-', col(worstDayRet))}
                ${cardHtml('參數高原穩定度', ctx.manual ? '—（手動）' : (sch.stability * 100).toFixed(1) + ' / 100', 'var(--color-up)')}
            </div>

            <!-- 日內資金接力時序甘特圖 -->
            <div class="sim-card" style="background:rgba(0,0,0,0.35);">
                <div style="display:flex; justify-content:space-between; font-size:11px; color:#aaa; margin-bottom:4px;">
                    <span><i class="fa-solid fa-timeline" style="color:var(--color-acc);"></i> 方案 #${idx + 1} 日內不重疊資金接力時序圖 <button type="button" class="msr-quick-btn" onclick="msrLoadScheduleToManual(${idx})" title="把這個方案的每一棒複製到下方「手動設定每一棒」，再自行微調">複製為手動棒次</button></span>
                    <span style="font-family:monospace;">${msrFmtMin(gMin, msrOffMode)} ──▶ ${msrFmtMin(gMax, msrOffMode)}</span>
                </div>
                <div class="msr-gantt-track">${ganttBarsHtml}</div>
                <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
                    ${sch.legs.map((l, k) => {
                        const t1 = msrFmtMin(msrGridTimes[l.pri_bi ?? l.bi], msrOffMode);
                        const t2 = msrFmtMin(msrGridTimes[l.pri_si ?? l.si], msrOffMode);
                        return `
                            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; font-family:monospace; background:rgba(255,255,255,0.03); padding:6px 8px; border-radius:6px; flex-wrap:wrap; gap:6px;">
                                <div>
                                    <span class="msr-badge" style="background:${legColors[k % legColors.length]}; color:#000;">第 ${k + 1} 棒</span>
                                    <b style="color:#fff; margin-left:4px;">${escapeHtml(l.ticker)}</b>
                                    <span style="color:#aaa;">（${l.modeLabel}：${t1} 買 ➔ ${t2} 賣）</span>
                                    ${l.fb_ticker ? `<span style="color:var(--color-warn);">＋ 候補 <b>${escapeHtml(l.fb_ticker)}</b>（${l.fb_modeLabel}：${msrFmtMin(msrGridTimes[l.fb_bi], msrOffMode)} ➔ ${msrFmtMin(msrGridTimes[l.fb_si], msrOffMode)}）</span>` : ''}
                                </div>
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span style="color:${col(l.cum)};">單棒累計 ${pct(l.cum)}</span>
                                    <span style="color:#ccc;">勝率 ${(l.win_rate * 100).toFixed(0)}% (${l.wins}/${l.n})</span>
                                    <button type="button" class="msr-quick-btn" onclick="msrApplyLegToMain(${idx}, ${k})" title="將此單棒規則帶入上方主模擬器檢視">帶入主表單</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- Chart.js 多檔接力 vs 最佳單一標的累計報酬對比曲線 -->
            <div style="height:210px; position:relative;"><canvas id="msrChartCanvas"></canvas></div>

            <!-- 逐日跨股資金接力成交明細表 -->
            <div style="max-height:290px; overflow:auto; border:1px solid rgba(255,255,255,0.08); border-radius:8px;">
                <table style="width:100%; border-collapse:collapse; font-size:11px; font-family:monospace;">
                    <thead>
                        <tr style="color:#888; text-align:right; position:sticky; top:0; background:#14161c;">
                            <th style="text-align:left; padding:6px 8px;">日期</th>
                            <th style="text-align:left;">當日執行之資金接力順序與明細</th>
                            <th>單日接力損益</th>
                            <th style="padding-right:8px;">累計複利</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${dailyLogs.map(row => `
                            <tr style="text-align:right; border-top:1px solid rgba(255,255,255,0.05);">
                                <td style="text-align:left; padding:6px 8px; vertical-align:top; white-space:nowrap;">${row.dateStr}</td>
                                <td style="text-align:left; padding:6px 4px; line-height:1.55;">
                                    ${row.executedLegs.map(lg => `
                                        <div>
                                            <span style="color:var(--color-acc);">#${lg.legNum} ${escapeHtml(lg.sym)}</span>
                                            <span style="color:#888;">[${lg.modeLbl} ${lg.tBuy}-${lg.tSell}]</span>
                                            <span>${lg.buyP.toFixed(2)}➔${lg.sellP.toFixed(2)}</span>
                                            <span style="color:${col(lg.ret)}; font-weight:bold;">(${pct(lg.ret)})</span>
                                        </div>
                                    `).join('')}
                                </td>
                                <td style="vertical-align:top; padding-top:6px; color:${col(row.dayRet)}; font-weight:bold;">${pct(row.dayRet)}</td>
                                <td style="vertical-align:top; padding:6px 8px 6px 0; color:${col(row.cumNow)};">${pct(row.cumNow)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;

        // 繪製 Chart.js 雙線對比圖
        if (msrChartInstance) { msrChartInstance.destroy(); msrChartInstance = null; }
        const canvas = document.getElementById('msrChartCanvas');
        if (canvas && typeof Chart !== 'undefined') {
            msrChartInstance = new Chart(canvas.getContext('2d'), {
                type: 'line',
                data: {
                    labels,
                    datasets: [
                        {
                            label: ctx.manual ? `手動接力 (${sch.k}棒) 累計 %` : `TOP ${idx + 1} 多檔接力 (${sch.k}棒) 累計 %`,
                            data: relayCurve,
                            borderColor: '#00ffaa',
                            backgroundColor: 'rgba(0,255,170,0.12)',
                            fill: true, borderWidth: 2, pointRadius: 2, tension: 0.15
                        },
                        {
                            label: ctx.manual ? '僅第 1 棒（基準）%' : '最佳單一標的 (K=1) 基準 %',
                            data: singleCurve,
                            borderColor: '#00d4ff',
                            borderDash: [4, 4],
                            fill: false, borderWidth: 1.5, pointRadius: 1, tension: 0.15
                        }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        legend: { display: true, labels: { color: '#ccc', font: { size: 11 } } }
                    },
                    scales: {
                        x: { ticks: { color: '#777', maxTicksLimit: 8 }, grid: { display: false } },
                        y: { ticks: { color: '#777', callback: (v) => v + '%' }, grid: { color: 'rgba(255,255,255,0.06)' } }
                    }
                }
            });
        }
    }

    // 5. 一鍵將指定棒次帶入上方主模擬器表單並立即執行單股詳細驗證
    window.msrApplyLegToMain = function(schIdx, legIdx) {
        const sch = msrLastSchedules[schIdx];
        if (!sch || !sch.legs[legIdx]) return;
        const l = sch.legs[legIdx];
        const tBuyMin = msrGridTimes[l.pri_bi ?? l.bi];
        const tSellMin = msrGridTimes[l.pri_si ?? l.si];

        document.getElementById('sim-ticker').value = l.ticker;
        simSyncMarket();

        const setSideRule = (side, on, bMin, sMin) => {
            document.getElementById(`sim-${side}-on`).checked = on;
            if (!msrOffMode) {
                document.getElementById(`sim-${side}-buy-ch`).value = String(Math.floor(bMin / 60)).padStart(2, '0');
                document.getElementById(`sim-${side}-buy-cm`).value = String(bMin % 60).padStart(2, '0');
                document.getElementById(`sim-${side}-sell-ch`).value = String(Math.floor(sMin / 60)).padStart(2, '0');
                document.getElementById(`sim-${side}-sell-cm`).value = String(sMin % 60).padStart(2, '0');
            } else {
                document.getElementById(`sim-${side}-buy-h`).value = String(Math.floor(bMin / 60));
                document.getElementById(`sim-${side}-buy-m`).value = String(bMin % 60);
                document.getElementById(`sim-${side}-sell-h`).value = String(Math.floor(sMin / 60));
                document.getElementById(`sim-${side}-sell-m`).value = String(sMin % 60);
            }
        };

        setSideRule('up', l.mode === 'up' || l.mode === 'both', tBuyMin, tSellMin);
        setSideRule('down', l.mode === 'down' || l.mode === 'both', tBuyMin, tSellMin);
        // 一併帶入本面板的判定根數、模擬模式與扣費設定，讓主模擬器驗證結果與此處一致
        document.getElementById('sim-nbars').value = document.getElementById('msr-nbars').value;
        document.getElementById('sim-mode').value = document.getElementById('msr-mode').value;
        if (typeof simSetMode === 'function') simSetMode();
        document.getElementById('sim-fee-on').checked = document.getElementById('msr-fee-on').checked;
        if (typeof openSimHub === 'function') {
            openSimHub('gap');
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        runOpenSimulator();
    };

    // ════════════════════════════════════════════════════════════════
    // 手動設定每一棒：新增／調整／存檔（localStorage）
    // ════════════════════════════════════════════════════════════════
    (function msrManualInit() {
        const $ = (id) => document.getElementById(id);
        const DRAFT_KEY = 'acorn_msr_manual_draft', PRESET_KEY = 'acorn_msr_manual_presets';
        const box = $('msr-man-legs');
        if (!box) return;
        let seq = 0; const ids = [];
        const modeOpts = (v) => [['up', '只限開漲'], ['down', '只限開跌'], ['both', '漲跌皆可']].map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
        const timeHtml = (pre, h, m) => `<div class="sim-clock"><input type="text" id="${pre}-h" value="${h}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>:</span><input type="text" id="${pre}-m" value="${m}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"></div>`;
        const two = (n) => String(n).padStart(2, '0');
        function refreshDl() {
            const dl = $('msr-man-dl'); if (!dl) return;
            let list = []; try { list = list.concat(msrPinnedTop10()); } catch (e) {}
            try { list = list.concat(msrTickers); } catch (e) {}
            dl.innerHTML = [...new Set(list)].map(t => `<option value="${escapeHtml(t)}"></option>`).join('');
        }
        function renumber() { ids.forEach((id, i) => { const t = $(`msr-man-${id}-title`); if (t) t.textContent = `第 ${i + 1} 棒`; }); }
        function save() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(readRaw())); } catch (e) {} }
        function addLeg(d) {
            d = d || {};
            const id = 'L' + (++seq); ids.push(id);
            const el = document.createElement('div'); el.className = 'sim-card'; el.id = `msr-man-${id}`;
            const pre = `msr-man-${id}`;
            el.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <b id="${pre}-title" style="font-size:12px; color:var(--color-acc);"></b>
                    <button type="button" class="msr-quick-btn" onclick="msrManRemoveLeg('${id}')" style="color:var(--color-sell);"><i class="fa-solid fa-trash"></i></button>
                </div>
                <div class="sim-grid2" style="margin-bottom:8px;">
                    <div><div class="sim-lbl">標的</div><input type="text" id="${pre}-tk" class="sim-in" list="msr-man-dl" value="${escapeHtml(d.ticker || '')}" placeholder="例如 2330 或 TSLA" autocomplete="off" style="text-align:left; padding:0 10px;"></div>
                    <div><div class="sim-lbl">做哪種開盤方向</div><select id="${pre}-md" class="sim-in" style="padding:0 8px;">${modeOpts(d.mode || 'both')}</select></div>
                </div>
                <div class="sim-grid2" style="margin-bottom:8px;">
                    <div><div class="sim-lbl">買進時間</div>${timeHtml(pre + '-b', d.bh ?? '', d.bm ?? '')}</div>
                    <div><div class="sim-lbl">賣出時間</div>${timeHtml(pre + '-s', d.sh ?? '', d.sm ?? '')}</div>
                </div>
                <label style="font-size:11px; color:#aaa; display:flex; align-items:center; gap:6px;"><input type="checkbox" id="${pre}-fb" ${d.fb ? 'checked' : ''}> 加一檔候補（主力當天方向不符、空手時由候補接手）</label>
                <div id="${pre}-fbbox" style="display:${d.fb ? 'block' : 'none'}; margin-top:8px;">
                    <div class="sim-grid2" style="margin-bottom:8px;">
                        <div><div class="sim-lbl">候補標的</div><input type="text" id="${pre}-ft" class="sim-in" list="msr-man-dl" value="${escapeHtml(d.fbTicker || '')}" autocomplete="off" style="text-align:left; padding:0 10px;"></div>
                        <div><div class="sim-lbl">候補方向</div><select id="${pre}-fm" class="sim-in" style="padding:0 8px;">${modeOpts(d.fbMode || 'both')}</select></div>
                    </div>
                    <div class="sim-grid2">
                        <div><div class="sim-lbl">候補買進</div>${timeHtml(pre + '-fb', d.fbbh ?? '', d.fbbm ?? '')}</div>
                        <div><div class="sim-lbl">候補賣出</div>${timeHtml(pre + '-fs', d.fbsh ?? '', d.fbsm ?? '')}</div>
                    </div>
                </div>`;
            box.appendChild(el);
            if (window.setupMobileNumInput) el.querySelectorAll('.mobile-num').forEach(window.setupMobileNumInput);
            $(`${pre}-fb`).addEventListener('change', (e) => { $(`${pre}-fbbox`).style.display = e.target.checked ? 'block' : 'none'; save(); });
            el.addEventListener('input', save); el.addEventListener('change', save);
            renumber(); refreshDl(); save();
        }
        window.msrManAddLeg = () => addLeg({});
        window.msrManRemoveLeg = (id) => { const i = ids.indexOf(id); if (i >= 0) ids.splice(i, 1); const el = $(`msr-man-${id}`); if (el) el.remove(); renumber(); save(); };
        window.msrManClear = () => { [...ids].forEach(window.msrManRemoveLeg); };
        function readRaw() {
            return ids.map(id => {
                const p = `msr-man-${id}`, v = (k) => ($(`${p}-${k}`) ? $(`${p}-${k}`).value : '');
                return { ticker: v('tk').trim().toUpperCase(), mode: v('md'), bh: v('b-h'), bm: v('b-m'), sh: v('s-h'), sm: v('s-m'),
                    fb: !!($(`${p}-fb`) && $(`${p}-fb`).checked), fbTicker: v('ft').trim().toUpperCase(), fbMode: v('fm'), fbbh: v('fb-h'), fbbm: v('fb-m'), fbsh: v('fs-h'), fbsm: v('fs-m') };
            });
        }
        function parseLegs() {
            const raw = readRaw();
            if (!raw.length) return { err: '請先按「新增一棒」，至少設定一棒' };
            const tmin = (h, m) => { const a = parseInt(h, 10), b = parseInt(m, 10); return (isNaN(a) || isNaN(b) || a < 0 || b < 0 || b > 59) ? null : a * 60 + b; };
            const legs = [];
            for (let i = 0; i < raw.length; i++) {
                const r = raw[i], n = i + 1;
                if (!r.ticker) return { err: `第 ${n} 棒請填入標的` };
                const buy = tmin(r.bh, r.bm), sell = tmin(r.sh, r.sm);
                if (buy === null || sell === null) return { err: `第 ${n} 棒請填入完整的買進與賣出時間` };
                const leg = { ticker: r.ticker, mode: r.mode, buy, sell };
                if (r.fb) {
                    if (!r.fbTicker) return { err: `第 ${n} 棒已勾選候補，請填入候補標的` };
                    const fb = tmin(r.fbbh, r.fbbm), fs = tmin(r.fbsh, r.fbsm);
                    if (fb === null || fs === null) return { err: `第 ${n} 棒請填入完整的候補買賣時間` };
                    Object.assign(leg, { fbTicker: r.fbTicker, fbMode: r.fbMode, fbBuy: fb, fbSell: fs });
                }
                legs.push(leg);
            }
            return { legs };
        }
        window.msrRunManual = function () {
            const er = $('msr-man-error'); er.style.display = 'none';
            const r = parseLegs();
            if (r.err) { er.innerText = r.err; er.style.display = 'block'; return; }
            return window.runMultiStockRelayOptimizer(r.legs);
        };
        // 把排行榜上的方案複製成手動棒次
        window.msrLoadScheduleToManual = function (idx, quiet) {
            const sch = msrLastSchedules[idx]; if (!sch) return;
            const strip = (t) => String(t || '').replace(/\.(TWO?)$/i, '');
            window.msrManClear();
            sch.legs.forEach(l => {
                const b = msrGridTimes[l.pri_bi ?? l.bi], sl = msrGridTimes[l.pri_si ?? l.si];
                const d = { ticker: strip(l.ticker), mode: l.mode, bh: Math.floor(b / 60), bm: two(b % 60), sh: Math.floor(sl / 60), sm: two(sl % 60) };
                if (l.fb_ticker) {
                    const fb = msrGridTimes[l.fb_bi], fs = msrGridTimes[l.fb_si];
                    Object.assign(d, { fb: true, fbTicker: strip(l.fb_ticker), fbMode: l.fb_mode, fbbh: Math.floor(fb / 60), fbbm: two(fb % 60), fbsh: Math.floor(fs / 60), fbsm: two(fs % 60) });
                }
                addLeg(d);
            });
            const det = $('msr-manual'); if (det && !quiet) { det.open = true; det.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        };
        // 配置存檔
        const loadAll = () => { try { return JSON.parse(localStorage.getItem(PRESET_KEY) || '{}') || {}; } catch (e) { return {}; } };
        function refreshPresets(sel) {
            const all = loadAll(), el = $('msr-man-preset'), names = Object.keys(all);
            el.innerHTML = names.length ? names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('') : '<option value="">（尚無已存配置）</option>';
            if (sel && names.includes(sel)) el.value = sel;
        }
        const getV = (id) => ($(id) ? $(id).value : '');
        const hubOn = () => typeof window.hubPushShared === 'function';
        window.msrManSavePreset = function () {
            const all = loadAll();
            const name = (prompt('請輸入接力配置名稱：', $('msr-man-preset').value || '我的接力') || '').trim();
            if (!name) return;
            if (all[name] && !confirm(`已有名為「${name}」的配置，要覆蓋嗎？`)) return;
            const bl = msrBlIds.map(id => ({ th: getV(`msr-${id}-th`), to: getV(`msr-${id}-to`), dir: getV(`msr-${id}-dir`) }));
            all[name] = { legs: readRaw(), compound: getV('msr-compound-mode'), buffer: getV('msr-buffer-min'),
                nbars: hubOn() ? getV('sim-nbars') : getV('msr-nbars'), mode: hubOn() ? getV('sim-mode') : getV('msr-mode'),
                fee: hubOn() ? $('sim-fee-on').checked : $('msr-fee-on').checked, blacklist: bl };
            try { localStorage.setItem(PRESET_KEY, JSON.stringify(all)); } catch (e) { alert('儲存失敗（瀏覽器可能封鎖了儲存空間）'); return; }
            refreshPresets(name);
        };
        window.msrManLoadPreset = function () {
            const name = $('msr-man-preset').value, c = loadAll()[name];
            if (!c) { alert('沒有可載入的配置'); return; }
            window.msrManClear(); (c.legs || []).forEach(addLeg);
            if (c.compound) $('msr-compound-mode').value = c.compound;
            if (c.buffer) $('msr-buffer-min').value = c.buffer;
            const nb = hubOn() ? 'sim-nbars' : 'msr-nbars', md = hubOn() ? 'sim-mode' : 'msr-mode', fe = hubOn() ? 'sim-fee-on' : 'msr-fee-on';
            if (c.nbars !== undefined && $(nb)) $(nb).value = c.nbars;
            if (c.mode && $(md)) { $(md).value = c.mode; if (hubOn() && typeof simSetMode === 'function') simSetMode(); }
            if (c.fee !== undefined && $(fe)) $(fe).checked = !!c.fee;
            [...msrBlIds].forEach(window.msrRemoveBl); (c.blacklist || []).forEach(b => window.msrAddBl(b));
            if (hubOn()) window.hubPushShared();
        };
        window.msrManDeletePreset = function () {
            const name = $('msr-man-preset').value, all = loadAll();
            if (!all[name] || !confirm(`確定要刪除配置「${name}」嗎？`)) return;
            delete all[name]; try { localStorage.setItem(PRESET_KEY, JSON.stringify(all)); } catch (e) {}
            refreshPresets();
        };
        refreshPresets();
        // 還原上次的草稿
        try { const dr = JSON.parse(localStorage.getItem(DRAFT_KEY) || '[]'); if (Array.isArray(dr)) dr.forEach(addLeg); } catch (e) {}
        setTimeout(refreshDl, 1500);
    })();
})();
