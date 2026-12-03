// AcornTrade｜模擬結果文字匯出
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

// ════════════════════════════════════════════════════════════════
// ⑦ 匯出目前這次執行的策略結果與交易紀錄（純文字 .txt）
//    三個模擬器（開盤方向／多檔資金接力／中線波段）各自在面板底部有一顆匯出按鈕。
//    內容只有兩段，沒有標題、聲明與排行榜：
//      (1) 最近一次執行當下的參數  (2) 該次執行的結果統計與逐筆交易明細
//    做法：不依賴各模擬器內部資料結構，直接把畫面上的結果區 DOM 轉成純文字。
// ════════════════════════════════════════════════════════════════
(function initTextExport() {
    const snap = { gap: null, relay: null, swing: null };   // 各模擬器「最近一次執行」的參數快照
    const nowStamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
    const q = (id) => document.getElementById(id);

    function panelOf(kind) {
        if (kind === 'gap') return q('sim-panel-gap') || (q('sim-result') && q('sim-result').closest('.glass-panel'));
        if (kind === 'relay') return q('msr-panel') || (q('msr-run-btn') && q('msr-run-btn').closest('.glass-panel'));
        return q('swg-main-panel');
    }

    // ── 參數：面板內所有可見的輸入欄位 → 「標籤: 值」（尋優面板、配置存檔、搜尋框不算） ──
    function labelFor(el, panel) {
        if (el.type === 'checkbox' || el.type === 'radio') {
            const l = el.closest('label');
            return l ? l.textContent.replace(/\s+/g, ' ').trim() : el.id;
        }
        let n = el;
        for (let i = 0; i < 4 && n && n !== panel; i++) {
            let p = n.previousElementSibling;
            while (p) { if (p.classList && p.classList.contains('sim-lbl')) return p.textContent.replace(/\s+/g, ' ').trim(); p = p.previousElementSibling; }
            n = n.parentElement;
        }
        return el.id;
    }
    function valueOf(el) {
        if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? '是' : '否';
        if (el.tagName === 'SELECT') return el.options[el.selectedIndex] ? el.options[el.selectedIndex].text.trim() : '';
        return String(el.value || '').trim();
    }
    function collectSettings(panel) {
        if (!panel) return [];
        const rows = [];
        panel.querySelectorAll('input, select').forEach(el => {
            const id = el.id;
            if (!id || el.type === 'button' || el.type === 'hidden') return;
            if (/^(sim-opt-|swg-opt-|sim-preset|msr-ticker-input)/.test(id)) return;
            if (el.closest('#sim-opt-panel, #sim-result, #sim-opt-board, #msr-result, #swg-sim-result, #swg-opt-board')) return;
            if (el.closest('[style*="display:none"], [style*="display: none"]')) return;   // 台股／海外時間欄位二擇一，只留顯示中的
            let label = labelFor(el, panel); const v = valueOf(el);
            const side = /^sim-(up|down)-/.exec(id);   // 開盤漲／開盤跌兩組規則的欄位標籤相同，加上前綴區分
            if (side) label = (side[1] === 'up' ? '【開盤漲】' : '【開盤跌】') + label;
            const last = rows[rows.length - 1];
            if (last && last.label === label && /-(ch|h)$/.test(last.id) && /-(cm|m)$/.test(id)) {   // 時、分兩欄合併成 HH:MM／X時Y分
                last.val = /-ch$/.test(last.id) ? `${last.val}:${v}` : `${last.val}時${v}分`;
                last.id = id;
                return;
            }
            rows.push({ label, val: v === '' ? '（空白）' : v, id });
        });
        return rows.map(r => `${r.label}: ${r.val}`);
    }

    // ── DOM → 純文字：統計卡片轉「名稱: 值」、表格轉「欄 | 欄」，略過按鈕、圖表與小字說明 ──
    function domToText(root) {
        const out = [];
        const BLOCK = new Set(['DIV', 'P', 'LI', 'UL', 'DETAILS', 'SUMMARY', 'SECTION', 'H1', 'H2', 'H3', 'H4']);
        const clean = (t) => t.replace(/\s+/g, ' ').trim();
        (function walk(n) {
            if (n.nodeType === 3) { out.push(n.textContent.replace(/\s+/g, ' ')); return; }
            if (n.nodeType !== 1) return;
            const tag = n.tagName, st = n.getAttribute('style') || '';
            if (['BUTTON', 'CANVAS', 'STYLE', 'SCRIPT', 'SELECT', 'INPUT'].includes(tag)) return;
            if (/font-size:\s*10(\.\d+)?px/.test(st) && /#666/.test(st)) return;   // 底部的小字說明
            if (n.classList && n.classList.contains('msr-gantt-track')) return;   // 時序甘特圖（純圖形）
            if (n.nextElementSibling && n.nextElementSibling.classList.contains('msr-gantt-track')) return;   // 甘特圖上方的標題列
            if (tag === 'TABLE') {
                out.push('\n');
                n.querySelectorAll('tr').forEach(tr => out.push([...tr.children].map(c => clean(c.textContent)).join(' | ') + '\n'));
                return;
            }
            if (n.classList && n.classList.contains('sim-stats')) {   // 統計卡片：每張「名稱: 值」一行
                out.push('\n');
                [...n.children].forEach(card => { const parts = [...card.children].map(c => clean(c.textContent)).filter(Boolean); out.push((parts.length ? parts.join(': ') : clean(card.textContent)) + '\n'); });
                return;
            }
            if (tag === 'BR') { out.push('\n'); return; }
            const block = BLOCK.has(tag) && getComputedStyle(n).display !== 'inline';
            if (block) out.push('\n');
            n.childNodes.forEach(walk);
            if (block) out.push('\n');
        })(root);
        return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
    }
    function visibleText(id) {
        const el = q(id);
        if (!el || el.style.display === 'none' || !el.innerHTML.trim()) return '';
        return domToText(el);
    }

    function download(filename, text) {
        const blob = new Blob(['﻿' + text], { type: 'text/plain;charset=utf-8' });   // BOM：讓 Windows 記事本正確顯示中文
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    // 各模擬器「這次執行」的結果區：開盤方向＝sim-result、資金接力＝選中方案的明細 msr-detail-view、中線波段＝swg-sim-result
    const DEFS = { gap: { file: 'gap', result: 'sim-result' }, relay: { file: 'relay', result: 'msr-detail-view' }, swing: { file: 'swing', result: 'swg-sim-result' } };
    function exportText(kind) {
        const def = DEFS[kind], result = visibleText(def.result);
        if (!result) { alert('目前沒有可匯出的結果，請先執行一次。'); return; }
        const settings = (snap[kind] || collectSettings(panelOf(kind))).slice();
        if (kind === 'relay') { const tk = q('msr-ticker-chips'); if (tk) settings.unshift(`參與股票: ${tk.textContent.replace(/\s+/g, ' ').trim()}`); }
        let tag = '';
        if (kind === 'gap') tag = (q('sim-ticker') && q('sim-ticker').value || '').trim().toUpperCase();
        if (kind === 'swing') tag = (q('swg-ticker') && q('swg-ticker').value || '').trim().toUpperCase();
        if (kind === 'relay' && window.msrLastCtx) tag = (window.msrLastCtx.resolvedTickers || []).join('_');
        download(`acorntrade_${def.file}${tag ? '_' + tag.replace(/[^\w.\-]+/g, '') : ''}_${nowStamp()}.txt`, settings.join('\n') + '\n\n' + result + '\n');
    }
    window.simExportText = exportText;

    // ── 每次執行前後記錄參數快照（包裝既有的執行函式，不改動其內部邏輯） ──
    function wrap(name, kind, after) {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () {
            if (!after) snap[kind] = collectSettings(panelOf(kind));
            const r = orig.apply(this, arguments);
            if (after) snap[kind] = collectSettings(panelOf(kind));
            return r;
        };
    }
    window.simExportSnap = (kind) => { snap[kind] = collectSettings(panelOf(kind)); };
    wrap('runOpenSimulator', 'gap'); wrap('simApplyOptSolution', 'gap', true);
    wrap('runMultiStockRelayOptimizer', 'relay');
    wrap('runSwingSimulator', 'swing'); wrap('swgApplyOptSolution', 'swing', true);

    // ── 在各面板最底部加上匯出按鈕 ──
    ['gap', 'relay', 'swing'].forEach(kind => {
        const panel = panelOf(kind);
        if (!panel || panel.querySelector('.sim-export-btn')) return;
        const box = document.createElement('div');
        box.className = 'sim-card glow-divide-top';
        box.innerHTML = `<button type="button" class="sim-in sim-export-btn" style="width:100%; cursor:pointer; color:var(--color-acc); font-weight:bold;" onclick="simExportText('${kind}')"><i class="fa-solid fa-file-arrow-down"></i> 匯出這次的策略結果與交易紀錄（.txt）</button>`;
        panel.appendChild(box);
    });
})();
