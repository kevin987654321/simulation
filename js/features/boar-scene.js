// AcornTrade｜主頁小山豬極簡互動場景（移植自新版畫面設計.html 375×114 關節骨骼單線小山豬＋單隻跨區接力物理引擎）
// 自 index.html 載入之傳統 <script>（非 ES module），與其他檔案共用全域作用域。

(function initAcornBoarScene() {
    const svg = document.getElementById('boar-scene-svg');
    const container = document.getElementById('boar-scene-container');
    if (!svg || !container) return;

    // -------------------------------------------------------------------------
    // 1. 常數與數學工具（與「新版畫面設計.html」完全一致的 375×114 座標與比例）
    // -------------------------------------------------------------------------
    const PAN_W = 375;
    const PAN_H = 114;
    const BOAR_RENDER_SCALE = 0.44;
    const PAN_PROP_S = 0.51;
    const HEAD_PIVOT_X = 53;
    const HEAD_PIVOT_Y = 47;

    const PAN_TREE_X = 78;
    const PAN_STONES_X = 242;
    const PAN_MUSHROOM_X = 330;
    const PAN_CELESTIAL_X = 306;
    const PAN_CELESTIAL_Y = 25;
    const HOME_X = 186;

    const INK = '#FFFFFF';
    const HAIRLINE = 'rgba(255, 255, 255, 0.12)';
    const MASK_ID = 'acorn-pan-boar-mask';
    const CLIP_ID = 'acorn-pan-clip';

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, u) => a + (b - a) * u;
    const easeOutQuad = (u) => 1 - (1 - clamp01(u)) * (1 - clamp01(u));
    const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2) : '0');

    function panGroundY(x) {
        return 93.5 + 2.3 * Math.sin(x * 0.0185 - 0.5) + 1.15 * Math.cos(x * 0.039 + 0.7);
    }

    function panGroundSlopeDeg(x) {
        const dy =
            2.3 * 0.0185 * Math.cos(x * 0.0185 - 0.5) -
            1.15 * 0.039 * Math.sin(x * 0.039 + 0.7);
        return (Math.atan(dy) * 180) / Math.PI;
    }

    const PAN_GROUND_PATH = (() => {
        let d = `M -12 ${panGroundY(-12).toFixed(2)}`;
        for (let x = -6; x <= 388; x += 6) {
            d += ` L ${x} ${panGroundY(x).toFixed(2)}`;
        }
        return d;
    })();

    const PAN_GROUND_TICKS = [
        { x: 44, w: 10, dy: 5.2 },
        { x: 150, w: 13, dy: 6.0 },
        { x: 226, w: 11, dy: 5.4 },
        { x: 308, w: 10, dy: 5.6 }
    ].map((tk) => {
        const y1 = panGroundY(tk.x) + tk.dy;
        const y2 = panGroundY(tk.x + tk.w) + tk.dy;
        return `M ${tk.x} ${y1.toFixed(1)} Q ${(tk.x + tk.w * 0.5).toFixed(1)} ${(y1 + 0.9).toFixed(1)} ${tk.x + tk.w} ${y2.toFixed(1)}`;
    });

    const PAN_STARS = [
        { x: 46, y: 21, r: 0.95, phase: 0.4 },
        { x: 132, y: 16, r: 1.05, phase: 1.7 },
        { x: 202, y: 27, r: 0.85, phase: 3.1 },
        { x: 258, y: 18, r: 1.00, phase: 4.5 },
        { x: 350, y: 31, r: 0.85, phase: 2.3 }
    ];

    // -------------------------------------------------------------------------
    // 2. 關節骨骼單線小山豬生成器（與新版頂端列／通知系統共用同一組控制點與比例）
    // -------------------------------------------------------------------------
    function deformPt(x, y, rig, wHead = 0, wSnoutX = 0, wSnoutY = 0, wFLX = 0, wFLY = 0, wBLX = 0, wBLY = 0, wBelly = 0, wArch = 0, wRump = 0) {
        let px = x;
        let py = y;
        if (rig.snoutWiggle) {
            px += wSnoutX * rig.snoutWiggle;
            py += wSnoutY * rig.snoutWiggle;
        }
        if (rig.frontLegX || rig.frontLegY) {
            px += wFLX * (rig.frontLegX || 0);
            py += wFLY * (rig.frontLegY || 0);
        }
        if (rig.backLegX || rig.backLegY) {
            px += wBLX * (rig.backLegX || 0);
            py += wBLY * (rig.backLegY || 0);
        }
        if (rig.bellyLift) {
            py += wBelly * rig.bellyLift;
        }
        if (rig.backArch) {
            py -= wArch * rig.backArch;
        }
        if (rig.rumpShift) {
            px += wRump * rig.rumpShift;
        }
        if (rig.headPitch && wHead > 0) {
            const rad = (rig.headPitch * wHead * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const dx = px - HEAD_PIVOT_X;
            const dy = py - HEAD_PIVOT_Y;
            px = HEAD_PIVOT_X + dx * cos - dy * sin;
            py = HEAD_PIVOT_Y + dx * sin + dy * cos;
        }
        return [px, py];
    }

    function buildBoarSVG(pose, rig, inkColor) {
        const p = (x, y, ...w) => {
            const [nx, ny] = deformPt(x, y, rig, ...w);
            return `${fmt(nx)} ${fmt(ny)}`;
        };

        const headD = [
            `M ${p(12.0, 41.4, 1.00, -0.5, -1.5)}`,
            `C ${p(15.2, 25.5, 0.94, 0, -0.8)}, ${p(25.8, 18.2, 0.86)}, ${p(39.5, 18.2, 0.76, 0, 0, 0, 0, 0, 0, 0, 0.35)}`,
            `C ${p(51.5, 18.2, 0.60, 0, 0, 0, 0, 0, 0, 0, 0.45)}, ${p(60.2, 25.5, 0.42, 0, 0, 0, 0, 0, 0, 0, 0.32)}, ${p(62.2, 36.2, 0.28)}`
        ].join(' ');

        const bodyD = [
            `M ${p(26.6, 54.8, 1.00, -0.8, -1.9)}`,
            `C ${p(27.8, 49.0, 1.00, -0.6, -2.0)}, ${p(23.8, 43.5, 1.00, -1.0, -2.2)}, ${p(18.2, 43.5, 1.00, -1.2, -2.4)}`,
            `C ${p(13.6, 43.5, 1.00, -1.4, -2.4)}, ${p(10.6, 46.4, 1.00, -1.5, -2.2)}, ${p(10.6, 50.8, 1.00, -1.5, -1.8)}`,
            `C ${p(10.6, 61.5, 0.92, -0.8, -0.9)}, ${p(20.8, 67.6, 0.80)}, ${p(33.0, 67.6, 0.66)}`,
            `C ${p(42.5, 67.6, 0.46)}, ${p(48.0, 63.8, 0.26)}, ${p(51.2, 58.8, 0.14)}`,
            `C ${p(53.12, 55.8, 0.06)}, ${p(54.6, 53.5, 0)}, ${p(56.6, 53.5, 0)}`,
            `C ${p(58.6, 53.5, 0)}, ${p(59.8, 55.0, 0)}, ${p(59.4, 56.8, 0)}`,
            `C ${p(57.7, 64.4, 0, 0, 0, 0.25, 0.20)}, ${p(40.5, 72.0, 0, 0, 0, 0.78, 0.65)}, ${p(38.5, 82.8, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(45.8, 82.5, 0, 0, 0, 0.80, 0.72, 0, 0, 0.20)}, ${p(51.5, 69.8, 0, 0, 0, 0.15, 0.15, 0, 0, 0.85)}, ${p(62.5, 69.8, 0, 0, 0, 0, 0, 0, 0, 1.00)}`,
            `C ${p(71.5, 69.8, 0, 0, 0, 0, 0, 0.20, 0.15, 0.80)}, ${p(73.0, 82.8, 0, 0, 0, 0, 0, 0.80, 0.75)}, ${p(78.0, 82.8, 0, 0, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(83.2, 82.8, 0, 0, 0, 0, 0, 0.78, 0.70, 0, 0, 0.35)}, ${p(90.0, 71.0, 0, 0, 0, 0, 0, 0.22, 0.18, 0, 0.25, 0.85)}, ${p(90.0, 56.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.45, 1.00)}`,
            `C ${p(90.0, 36.0, 0, 0, 0, 0, 0, 0, 0, 0, 0.80, 0.65)}, ${p(75.5, 24.2, 0, 0, 0, 0, 0, 0, 0, 0, 1.00, 0.20)}, ${p(57.0, 24.2, 0.14, 0, 0, 0, 0, 0, 0, 0, 0.85)}`,
            `C ${p(52.0, 24.2, 0.24, 0, 0, 0, 0, 0, 0, 0, 0.60)}, ${p(47.5, 24.8, 0.32, 0, 0, 0, 0, 0, 0, 0, 0.40)}, ${p(44.0, 25.6, 0.38, 0, 0, 0, 0, 0, 0, 0, 0.25)}`
        ].join(' ');

        const [exBase, eyBase] = deformPt(36.5, 43.0, rig, 0.90);
        const ex = exBase + (rig.eyeLookX || 0);
        const ey = eyBase + (rig.eyeLookY || 0);
        const eyeMode = rig.eyeMode || 'normal';
        const blink = clamp01(rig.blinkAmt || 0);

        let eyeMarkup = '';
        if (eyeMode === 'happy') {
            eyeMarkup = `<path d="M ${fmt(ex - 4.2)} ${fmt(ey + 1.4)} Q ${fmt(ex)} ${fmt(ey - 4.0)} ${fmt(ex + 4.2)} ${fmt(ey + 1.4)}" fill="none" stroke="${inkColor}" stroke-width="3.9" stroke-linecap="round" />`;
        } else if (eyeMode === 'focused') {
            eyeMarkup = `<path d="M ${fmt(ex - 3.8)} ${fmt(ey - 0.8)} L ${fmt(ex + 3.2)} ${fmt(ey + 1.1)}" fill="none" stroke="${inkColor}" stroke-width="4.2" stroke-linecap="round" />`;
        } else if (blink > 0.02) {
            const rx = 3.2 * (1 + blink * 0.22);
            const ry = Math.max(0.45, 3.2 * (1 - blink * 0.88));
            eyeMarkup = `<ellipse cx="${fmt(ex)}" cy="${fmt(ey)}" rx="${fmt(rx)}" ry="${fmt(ry)}" fill="${inkColor}" />`;
        } else {
            eyeMarkup = `<circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="3.2" fill="${inkColor}" />`;
        }

        const sx = (pose.scaleX ?? 1) * (pose.flipX ?? 1) * BOAR_RENDER_SCALE;
        const sy = (pose.scaleY ?? 1) * BOAR_RENDER_SCALE;
        return `<g transform="translate(${fmt(pose.x)}, ${fmt(pose.y)}) rotate(${fmt(pose.rot || 0)}) scale(${fmt(sx)}, ${fmt(sy)}) translate(-50, -82.8)">
            <g fill="none" stroke="${inkColor}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">
                <path d="${headD}" />
                <path d="${bodyD}" />
            </g>
            ${eyeMarkup}
        </g>`;
    }

    function buildBoarMaskSVG(pose, rig) {
        const p = (x, y, ...w) => {
            const [nx, ny] = deformPt(x, y, rig, ...w);
            return `${fmt(nx)} ${fmt(ny)}`;
        };
        const maskD = [
            `M ${p(12.0, 41.4, 1.00, -0.5, -1.5)}`,
            `C ${p(15.2, 25.5, 0.94, 0, -0.8)}, ${p(25.8, 18.2, 0.86)}, ${p(39.5, 18.2, 0.76, 0, 0, 0, 0, 0, 0, 0, 0.35)}`,
            `C ${p(50.0, 18.2, 0.56, 0, 0, 0, 0, 0, 0, 0, 0.45)}, ${p(54.5, 21.5, 0.32, 0, 0, 0, 0, 0, 0, 0, 0.65)}, ${p(57.0, 24.2, 0.14, 0, 0, 0, 0, 0, 0, 0, 0.85)}`,
            `C ${p(75.5, 24.2, 0, 0, 0, 0, 0, 0, 0, 0, 1.00, 0.20)}, ${p(90.0, 36.0, 0, 0, 0, 0, 0, 0, 0, 0, 0.80, 0.65)}, ${p(90.0, 56.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.45, 1.00)}`,
            `C ${p(90.0, 71.0, 0, 0, 0, 0, 0, 0.22, 0.18, 0, 0.25, 0.85)}, ${p(83.2, 82.8, 0, 0, 0, 0, 0, 0.78, 0.70, 0, 0, 0.35)}, ${p(78.0, 82.8, 0, 0, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(73.0, 82.8, 0, 0, 0, 0, 0, 0.80, 0.75)}, ${p(71.5, 69.8, 0, 0, 0, 0, 0, 0.20, 0.15, 0.80)}, ${p(62.5, 69.8, 0, 0, 0, 0, 0, 0, 0, 1.00)}`,
            `C ${p(51.5, 69.8, 0, 0, 0, 0.15, 0.15, 0, 0, 0.85)}, ${p(45.8, 82.5, 0, 0, 0, 0.80, 0.72, 0, 0, 0.20)}, ${p(38.5, 82.8, 0, 0, 0, 1.00, 1.00)}`,
            `C ${p(40.5, 72.0, 0, 0, 0, 0.78, 0.65)}, ${p(50.5, 65.0, 0.12)}, ${p(51.2, 58.8, 0.14)}`,
            `C ${p(48.0, 63.8, 0.26)}, ${p(42.5, 67.6, 0.46)}, ${p(33.0, 67.6, 0.66)}`,
            `C ${p(20.8, 67.6, 0.80)}, ${p(10.6, 61.5, 0.92, -0.8, -0.9)}, ${p(10.6, 50.8, 1.00, -1.5, -1.8)}`,
            `C ${p(10.6, 46.4, 1.00, -1.4, -2.2)}, ${p(11.2, 43.8, 1.00, -1.0, -1.8)}, ${p(12.0, 41.4, 1.00, -0.5, -1.5)} Z`
        ].join(' ');

        const sx = (pose.scaleX ?? 1) * (pose.flipX ?? 1) * BOAR_RENDER_SCALE;
        const sy = (pose.scaleY ?? 1) * BOAR_RENDER_SCALE;
        return `<g transform="translate(${fmt(pose.x)}, ${fmt(pose.y)}) rotate(${fmt(pose.rot || 0)}) scale(${fmt(sx)}, ${fmt(sy)}) translate(-50, -82.8)">
            <path d="${maskD}" fill="#000000" stroke="#000000" stroke-width="9.5" stroke-linejoin="round" />
        </g>`;
    }

    // -------------------------------------------------------------------------
    // 3. 世界狀態與跨區接力狀態機（初始即在互動場景 x = 186）
    // -------------------------------------------------------------------------
    // phase:
    //   'scene'           -> 自由生活於互動場景內
    //   'exit-turn'       -> 準備奔出右側邊緣（通知接力／召回頂端列）
    //   'exit-sprint'     -> 朝右衝出畫面外（x -> 414）
    //   'away-for-notif'  -> 正在頂端列處理彈出通知（場景暫隱）
    //   'away-in-header'  -> 被召回停駐在頂端列（場景暫隱；點場景任意處會召回下場）
    //   'waiting-return'  -> 跨頁回首頁時暫隱於右側畫面外等候出場
    //   'enter-sprint'    -> 從右側畫面外衝入場景
    //   'enter-brake'     -> C1 速度連續前蹄煞停滑行＋回正
    //   'quiet-enter'     -> 透過選單安靜走回初始位置（無特效、無橡實）
    const world = {
        clock: 0,
        phase: 'scene',
        exitReason: null, // 'notif' | 'header'
        exitTimer: 0,
        exitCallback: null,
        enterArriveX: HOME_X,
        enterIntent: null, // null | 'acorn' | 'mushroom' | 'meteor' | 'flip' | 'dash' | 'butterfly'
        brakeTimer: 0,
        brakeStartX: 230,
        brakeSlideDur: 0.36,
        brakeSettleDur: 0.20,
        brakeDustStage: 0,
        pendingQuietReturn: false,

        celestial: { mode: 0, scale: 1, scaleVel: 0, rot: 0 }, // 0: 弦月, 1: 滿月, 2: 暖陽
        tree: { angle: 0, vel: 0 },
        pebble: { y: 0, vy: 0, rot: 0 },
        mushroom: { squash: 0, vel: 0 },
        grassTufts: [
            { x: 32, y: panGroundY(32), scale: 1.00, bend: 0, bendVel: 0 },
            { x: 138, y: panGroundY(138), scale: 0.92, bend: 0, bendVel: 0 },
            { x: 286, y: panGroundY(286), scale: 1.04, bend: 0, bendVel: 0 }
        ],
        acorns: [],
        ripples: [],
        particles: [],
        meteors: [],
        butterfly: null,

        boar: {
            x: HOME_X,
            y: panGroundY(HOME_X),
            vx: 0,
            facing: 1, // 1: 朝左（原始方向）, -1: 朝右
            visualFacing: 1,
            state: 'idle', // 'idle' | 'walk' | 'trot' | 'dash' | 'brake' | 'eat' | 'sleep'
            targetX: HOME_X,
            targetAcorn: null,
            gaitPhase: 0,
            hopY: 0,
            vy: 0,
            vxJump: 0,
            spinAngle: 0,
            spinTarget: 0,
            stretchX: 1,
            stretchY: 1,
            happyTimer: 0,
            blinkTimer: 2.6,
            blinkDuration: 0,
            sniffTimer: 3.8,
            sniffPhase: 0,
            eatTimer: 0,
            gazeUpTimer: 0,
            idleDecisionTimer: 4.2,
            inactivityTimer: 0,
            sleepBubbleTimer: 0,
            clickCombo: 0,
            clickComboTimer: 0,
            isPetting: false,
            lastPetX: 0,
            petHeartCooldown: 0,
            brakeStartX: HOME_X,
            brakeTargetX: HOME_X,
            brakeAge: 0,
            brakeSlideDur: 0.34,
            brakeSettleDur: 0.18,
            brakeDustStage: 0
        }
    };

    function isBoarVisibleInScene() {
        return world.phase === 'scene' ||
            world.phase === 'exit-turn' ||
            world.phase === 'exit-sprint' ||
            world.phase === 'enter-sprint' ||
            world.phase === 'enter-brake' ||
            world.phase === 'quiet-enter';
    }

    function notifyHeaderPerchSync() {
        if (window.MobileHeaderBoar && typeof window.MobileHeaderBoar.syncPerchCue === 'function') {
            window.MobileHeaderBoar.syncPerchCue();
        }
    }

    // -------------------------------------------------------------------------
    // 4. 粒子與互動生成工具
    // -------------------------------------------------------------------------
    function getSnoutWorld() {
        const b = world.boar;
        return {
            x: b.x - 41.4 * b.facing * BOAR_RENDER_SCALE,
            y: b.y + b.hopY - 33.4 * BOAR_RENDER_SCALE
        };
    }

    function spawnExpression(kind) {
        const b = world.boar;
        const headX = b.x - 12 * b.facing * BOAR_RENDER_SCALE;
        const headY = b.y + b.hopY - 58 * BOAR_RENDER_SCALE;
        if (kind === 'heart') {
            world.particles.push({
                kind: 'heart',
                x: headX + (Math.random() - 0.5) * 6,
                y: headY - 3,
                vx: (Math.random() - 0.5) * 6,
                vy: -14,
                age: 0,
                life: 1.05,
                scale: 0.45
            });
        } else if (kind === 'perk') {
            world.particles.push({
                kind: 'perk',
                x: headX - 3 * b.facing,
                y: headY - 2,
                vx: 0,
                vy: -8,
                age: 0,
                life: 0.52,
                scale: 0.56
            });
        } else if (kind === 'spark') {
            for (let i = -1; i <= 1; i++) {
                const ang = -Math.PI / 2 + i * 0.52;
                world.particles.push({
                    kind: 'ray',
                    x: headX + Math.cos(ang) * 5,
                    y: headY + Math.sin(ang) * 5,
                    vx: Math.cos(ang) * 19,
                    vy: Math.sin(ang) * 19,
                    rot: (ang * 180) / Math.PI + 90,
                    age: 0,
                    life: 0.45,
                    len: 4.0
                });
            }
        } else if (kind === 'sleep') {
            world.particles.push({
                kind: 'bubble',
                x: b.x - 28 * b.facing * BOAR_RENDER_SCALE,
                y: headY + 4,
                vx: -b.facing * 4,
                vy: -10,
                age: 0,
                life: 1.8,
                phase: Math.random() * 6
            });
        }
    }

    function spawnDust(x, y, dir) {
        world.particles.push({
            kind: 'dust',
            x,
            y: y - 1.2,
            vx: dir * (9 + Math.random() * 10),
            vy: -(6 + Math.random() * 7),
            age: 0,
            life: 0.42,
            scale: 0.52 + Math.random() * 0.25
        });
    }

    function spawnSpore(x, y, style = 'spore') {
        world.particles.push({
            kind: style,
            x,
            y,
            vx: (Math.random() - 0.5) * 11,
            vy: style === 'leaf' ? 12 + Math.random() * 7 : -(10 + Math.random() * 11),
            age: 0,
            life: style === 'leaf' ? 2.5 : 1.55 + Math.random() * 0.65,
            phase: Math.random() * Math.PI * 2
        });
    }

    function spawnRipple(x, y) {
        world.ripples.push({ x, y: y + 0.6, age: 0, life: 0.62 });
    }

    function wakeBoar(showPerk = false) {
        const b = world.boar;
        b.inactivityTimer = 0;
        if (b.state === 'sleep') {
            b.state = 'idle';
            b.vy = -50;
            if (showPerk && isBoarVisibleInScene()) spawnExpression('perk');
        } else if (showPerk && isBoarVisibleInScene()) {
            spawnExpression('perk');
        }
    }

    function directBoarTo(targetX, mode = 'trot', acornRef = null) {
        const b = world.boar;
        const clamped = clamp(targetX, 26, 349);
        b.targetX = clamped;
        b.targetAcorn = acornRef;
        b.state = mode;
        b.gazeUpTimer = 0;
        const diff = clamped - b.x;
        if (Math.abs(diff) > 1.5) b.facing = diff < 0 ? 1 : -1;
    }

    function assignNearestAcorn() {
        const b = world.boar;
        if (b.state === 'eat') return;
        let best = null;
        let bestDist = Infinity;
        for (const a of world.acorns) {
            if (a.eaten) continue;
            const d = Math.abs(a.x - b.x);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        if (best) {
            const approachSide = b.x >= best.x ? 1 : -1;
            directBoarTo(best.x + approachSide * 15.5, 'trot', best);
        }
    }

    function summonFromHeaderIfNeeded(targetX, intent) {
        if (world.phase === 'away-in-header') {
            if (typeof window.summonBoarFromHeaderToScene === 'function') {
                window.summonBoarFromHeaderToScene(clamp(targetX, 34, 342), intent);
            } else {
                enterFromHeader(targetX, intent);
            }
            return true;
        }
        return false;
    }

    function spawnAcorn(x, startY, initialVx = 0, initialVy = 0, summonIfAway = true) {
        if (world.acorns.length >= 6) {
            const oldest = world.acorns.shift();
            if (world.boar.targetAcorn === oldest) world.boar.targetAcorn = null;
        }
        const clampedX = clamp(x, 22, 353);
        world.acorns.push({
            x: clampedX,
            y: startY,
            vx: initialVx,
            vy: initialVy,
            rot: (Math.random() - 0.5) * 24,
            landed: false,
            eaten: false,
            scale: 1
        });
        if (world.phase === 'scene') {
            wakeBoar(true);
            assignNearestAcorn();
        } else if (summonIfAway) {
            summonFromHeaderIfNeeded(clampedX + 16, 'acorn');
        }
    }

    function spawnMeteor(targetX, targetY) {
        const startX = clamp(targetX - 38, 28, 348);
        const startY = clamp(targetY - 12, 8, 44);
        const dir = targetX > 187 ? -1 : 1;
        world.meteors.push({
            x: startX,
            y: startY,
            vx: dir * 185,
            vy: 58,
            age: 0,
            life: 0.62
        });
        if (world.phase === 'scene') {
            if (world.boar.state === 'idle' || world.boar.state === 'walk') {
                world.boar.state = 'idle';
                world.boar.gazeUpTimer = 1.45;
            }
        } else {
            summonFromHeaderIfNeeded(HOME_X, 'meteor');
        }
    }

    function spawnButterfly(x, y) {
        if (world.butterfly) {
            world.butterfly.age = Math.min(world.butterfly.age, 1.0);
            world.butterfly.vy = -18;
        } else {
            const dir = world.boar.x < x ? -1 : 1;
            world.butterfly = {
                x,
                y,
                baseY: y - 22,
                vx: dir * 34,
                vy: -16,
                age: 0,
                life: 5.6
            };
        }
        if (world.phase === 'scene') {
            wakeBoar(true);
        } else {
            summonFromHeaderIfNeeded(PAN_STONES_X - 24, 'butterfly');
        }
    }

    function triggerCelestial() {
        const c = world.celestial;
        c.mode = (c.mode + 1) % 3;
        c.scale = 0.72;
        c.scaleVel = 6.5;
        if (c.mode === 1) {
            world.grassTufts.forEach((tuft) => {
                spawnSpore(tuft.x + (Math.random() - 0.5) * 10, tuft.y - 7, 'seed');
            });
        }
        if (world.phase === 'scene') {
            world.boar.gazeUpTimer = Math.max(world.boar.gazeUpTimer, 0.9);
        }
    }

    function triggerTree() {
        world.tree.vel += (world.tree.angle >= 0 ? -1 : 1) * 55;
        for (let i = 0; i < 3; i++) {
            spawnSpore(
                PAN_TREE_X + (Math.random() - 0.5) * 22,
                panGroundY(PAN_TREE_X) - 36 - Math.random() * 14,
                'leaf'
            );
        }
        const dropOffset = (Math.random() > 0.35 ? 1 : -1) * (14 + Math.random() * 16);
        spawnAcorn(
            PAN_TREE_X + dropOffset,
            panGroundY(PAN_TREE_X) - 38,
            dropOffset * 0.48,
            -20,
            true
        );
    }

    function triggerStones() {
        world.pebble.vy = -125;
        for (let i = -1; i <= 1; i++) {
            const ang = -Math.PI / 2 + i * 0.6;
            world.particles.push({
                kind: 'ray',
                x: PAN_STONES_X + 18 + Math.cos(ang) * 4,
                y: panGroundY(PAN_STONES_X) - 8 + Math.sin(ang) * 4,
                vx: Math.cos(ang) * 14,
                vy: Math.sin(ang) * 14,
                rot: (ang * 180) / Math.PI + 90,
                age: 0,
                life: 0.35,
                len: 3.2
            });
        }
        spawnButterfly(PAN_STONES_X + 5, panGroundY(PAN_STONES_X) - 10);
    }

    function triggerMushroom(attractBoar = true) {
        world.mushroom.vel = 15;
        for (let i = 0; i < 7; i++) {
            spawnSpore(
                PAN_MUSHROOM_X + (Math.random() - 0.5) * 18,
                panGroundY(PAN_MUSHROOM_X) - 13 - Math.random() * 8,
                'spore'
            );
        }
        if (!attractBoar) return;
        if (world.phase === 'scene') {
            const b = world.boar;
            wakeBoar();
            if (Math.abs(b.x - PAN_MUSHROOM_X) < 42) {
                b.facing = b.x < PAN_MUSHROOM_X ? -1 : 1;
                b.vy = -82;
                b.vxJump = b.x < PAN_MUSHROOM_X ? -32 : 32;
                b.happyTimer = 1.0;
                const snout = getSnoutWorld();
                spawnDust(snout.x, snout.y + 2, -b.facing);
            } else if (b.state !== 'eat') {
                directBoarTo(PAN_MUSHROOM_X - 24, 'trot');
            }
        } else {
            summonFromHeaderIfNeeded(PAN_MUSHROOM_X - 24, 'mushroom');
        }
    }

    function triggerGrass(tuft) {
        tuft.bendVel += (Math.random() > 0.5 ? 1 : -1) * 165;
        for (let i = 0; i < 3; i++) {
            spawnSpore(tuft.x + (Math.random() - 0.5) * 8, tuft.y - 7, 'seed');
        }
        if (world.phase === 'scene') {
            wakeBoar();
            if (world.boar.state === 'idle' && Math.abs(world.boar.x - tuft.x) > 20) {
                directBoarTo(tuft.x + (world.boar.x > tuft.x ? 18 : -18), 'trot');
            }
        } else {
            summonFromHeaderIfNeeded(clamp(tuft.x + 18, 40, 340), null);
        }
    }

    function pokeBoar(forceFlip = false) {
        if (world.phase !== 'scene') return;
        const b = world.boar;
        wakeBoar();
        b.clickCombo = forceFlip ? 3 : b.clickCombo + 1;
        b.clickComboTimer = 0.65;
        b.happyTimer = 1.35;
        b.stretchX = 1.15;
        b.stretchY = 0.84;
        if (b.clickCombo >= 3) {
            b.vy = -134;
            b.spinTarget += 360 * b.facing;
            b.clickCombo = 0;
            spawnExpression('heart');
            spawnExpression('spark');
        } else {
            b.vy = -102;
            spawnExpression(b.clickCombo === 2 ? 'heart' : 'spark');
        }
        spawnDust(b.x - 6, b.y, -1);
        spawnDust(b.x + 6, b.y, 1);
    }

    // -------------------------------------------------------------------------
    // 5. 長按小山豬進行儲存並播放開心慶祝回饋（電腦版與手機版皆可用）
    // -------------------------------------------------------------------------
    let saveInProgress = false;
    let longPressTimer = null;
    let longPressTriggered = false;
    let longPressStartClient = { x: 0, y: 0 };

    function cancelLongPress() {
        if (longPressTimer !== null) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }
    }

    async function triggerBoarSceneSave() {
        if (saveInProgress) return;
        const acc = (typeof getActiveAccount === 'function') ? getActiveAccount() : null;
        if (!acc) return;

        saveInProgress = true;
        if (navigator.vibrate) navigator.vibrate(16);

        const b = world.boar;
        wakeBoar();
        b.state = 'idle';
        b.vx = 0;
        b.happyTimer = 2.2;
        b.stretchX = 1.18;
        b.stretchY = 0.82;
        b.vy = -115;
        spawnExpression('heart');
        spawnExpression('spark');
        spawnDust(b.x - 6, b.y, -1);
        spawnDust(b.x + 6, b.y, 1);
        setTimeout(() => {
            if (world.phase === 'scene') {
                b.vy = -90;
                b.happyTimer = 1.4;
                spawnExpression('heart');
            }
        }, 360);

        try {
            if (typeof manualSyncAccount === 'function') {
                await manualSyncAccount(acc.id);
            } else if (typeof persistAccountState === 'function' && typeof state !== 'undefined') {
                persistAccountState(acc.storageKey, state);
                if (typeof triggerDynamicFeedback === 'function') {
                    triggerDynamicFeedback(`「${acc.name}」已儲存進度`, 'buy', null, null, { variant: 'hold-to-cloud' });
                }
            }
        } finally {
            saveInProgress = false;
        }
    }

    // -------------------------------------------------------------------------
    // 6. 單隻小山豬跨區接力控制 API（對接 MobileHeaderBoar 與 BoarNotif）
    // -------------------------------------------------------------------------
    function startExitSprint(reason, onExited) {
        const cb = typeof onExited === 'function' ? onExited : null;
        if (!isBoarVisibleInScene()) {
            world.phase = reason === 'header' ? 'away-in-header' : 'away-for-notif';
            if (cb) cb();
            return;
        }
        const b = world.boar;
        cancelLongPress();
        wakeBoar(true);
        b.isPetting = false;
        b.targetAcorn = null;
        b.state = 'dash';
        b.facing = -1; // 朝右衝出螢幕邊緣
        world.phase = 'exit-turn';
        world.exitReason = reason;
        world.exitTimer = 0;
        world.exitCallback = cb;
        notifyHeaderPerchSync();
    }

    function dashOutForNotification(onExited) {
        startExitSprint('notif', onExited);
    }

    function dashOutForHeaderRecall(onExited) {
        startExitSprint('header', onExited);
    }

    function enterFromRight(targetX = HOME_X, intent = null, quiet = false) {
        const b = world.boar;
        const arriveX = clamp(targetX, 34, 342);
        world.enterArriveX = arriveX;
        world.enterIntent = intent;
        world.exitCallback = null;
        b.x = 414;
        b.y = panGroundY(414);
        b.facing = 1; // 自右側朝左衝入場景
        b.visualFacing = 1;
        b.hopY = 0;
        b.vy = 0;
        b.vxJump = 0;
        b.spinAngle = 0;
        b.spinTarget = 0;
        b.gaitPhase = 0;
        b.targetAcorn = null;

        if (quiet) {
            b.vx = -96;
            b.state = 'walk';
            b.targetX = arriveX;
            b.happyTimer = 0;
            world.phase = 'quiet-enter';
        } else {
            b.vx = -275;
            b.state = 'dash';
            b.happyTimer = 0.2;
            world.phase = 'enter-sprint';
        }
        notifyHeaderPerchSync();
    }

    function returnFromNotification(targetX = HOME_X) {
        if (world.phase === 'scene' && Math.abs(world.boar.x - HOME_X) < 160) {
            notifyHeaderPerchSync();
            return;
        }
        enterFromRight(targetX, null, false);
    }

    function enterFromHeader(targetX = HOME_X, intent = null) {
        enterFromRight(targetX, intent, false);
    }

    function setAwayInHeader() {
        cancelLongPress();
        world.phase = 'away-in-header';
        world.exitCallback = null;
        world.boar.x = 414;
        world.boar.vx = 0;
        notifyHeaderPerchSync();
    }

    function prepareReturnEntrance() {
        cancelLongPress();
        world.pendingQuietReturn = false;
        world.phase = 'waiting-return';
        world.boar.x = 414;
        world.boar.vx = 0;
        world.boar.facing = 1;
        world.boar.visualFacing = 1;
        // 立刻於初始位置落下一顆果實（使用者前次指定規格）
        spawnAcorn(HOME_X, 26, 0, -10, false);
        notifyHeaderPerchSync();
    }

    function startReturnEntrance() {
        if (world.phase !== 'waiting-return' && world.phase !== 'away-in-header') return;
        enterFromRight(HOME_X, 'acorn', false);
    }

    function prepareQuietReturnEntrance() {
        cancelLongPress();
        world.pendingQuietReturn = true;
        world.phase = 'waiting-return';
        world.boar.x = 414;
        world.boar.vx = 0;
        world.boar.facing = 1;
        world.boar.visualFacing = 1;
        notifyHeaderPerchSync();
    }

    function startQuietReturnEntrance() {
        world.pendingQuietReturn = false;
        enterFromRight(HOME_X, null, true);
    }

    function cancelReturnEntrance() {
        cancelLongPress();
        world.pendingQuietReturn = false;
        world.exitCallback = null;
        if (world.phase !== 'away-in-header') {
            world.phase = 'scene';
            world.boar.x = HOME_X;
            world.boar.y = panGroundY(HOME_X);
            world.boar.vx = 0;
            world.boar.state = 'idle';
            world.boar.facing = 1;
            world.boar.visualFacing = 1;
        }
        notifyHeaderPerchSync();
    }

    // -------------------------------------------------------------------------
    // 7. 物理與行為更新步進（60fps）
    // -------------------------------------------------------------------------
    function stepWorld(dt) {
        world.clock += dt;
        const t = world.clock;

        // 1. 天體彈簧與自轉
        const c = world.celestial;
        c.scaleVel = (c.scaleVel + (1 - c.scale) * 140 * dt) * Math.exp(-9 * dt);
        c.scale += c.scaleVel * dt;
        c.rot = c.mode === 2 ? (c.rot + dt * 12) % 360 : Math.sin(t * 0.9) * 4;

        // 2. 小樹阻尼搖曳
        world.tree.vel += (-world.tree.angle * 48) * dt;
        world.tree.vel *= Math.exp(-4.2 * dt);
        world.tree.angle += world.tree.vel * dt;

        // 3. 溪石伴石彈跳
        if (world.pebble.y < 0 || world.pebble.vy !== 0) {
            world.pebble.vy += 580 * dt;
            world.pebble.y += world.pebble.vy * dt;
            world.pebble.rot = world.pebble.y * 0.45;
            if (world.pebble.y >= 0) {
                if (world.pebble.vy > 45) {
                    world.pebble.y = 0;
                    world.pebble.vy = -world.pebble.vy * 0.32;
                } else {
                    world.pebble.y = 0;
                    world.pebble.vy = 0;
                    world.pebble.rot = 0;
                }
            }
        }

        // 4. 雙生蘑菇果凍壓縮
        if (Math.abs(world.mushroom.squash) > 0.001 || Math.abs(world.mushroom.vel) > 0.001) {
            world.mushroom.vel += (-world.mushroom.squash * 210) * dt;
            world.mushroom.vel *= Math.exp(-6.5 * dt);
            world.mushroom.squash += world.mushroom.vel * dt;
        }

        // 5. 三叢互動草叢彈簧物理
        const pb = world.boar;
        const boarOnGround = isBoarVisibleInScene() && Math.abs(pb.hopY) < 8;
        for (const tuft of world.grassTufts) {
            if (boarOnGround && Math.abs(pb.x - tuft.x) < 15) {
                const pushDir = pb.x < tuft.x ? 1 : -1;
                const speedFactor = (world.phase !== 'scene' || pb.state === 'dash') ? 58 : pb.state === 'trot' ? 36 : pb.state === 'walk' ? 20 : 0;
                tuft.bendVel += pushDir * speedFactor * dt * 15;
            }
            tuft.bendVel += (-tuft.bend * 85) * dt;
            tuft.bendVel *= Math.exp(-5.5 * dt);
            tuft.bend = clamp(tuft.bend + tuft.bendVel * dt, -16, 16);
        }

        // 6. 橡實重力與落地彈跳
        for (let i = world.acorns.length - 1; i >= 0; i--) {
            const a = world.acorns[i];
            const gy = panGroundY(a.x) - 3.2;
            if (!a.landed) {
                a.vy += 280 * dt;
                a.x = clamp(a.x + a.vx * dt, 20, 355);
                a.y += a.vy * dt;
                a.rot += a.vx * 1.4 * dt;
                if (a.y >= gy) {
                    a.y = gy;
                    if (Math.abs(a.vy) > 32) {
                        a.vy = -a.vy * 0.36;
                        a.vx *= 0.55;
                    } else {
                        a.vy = 0;
                        a.vx = 0;
                        a.landed = true;
                    }
                }
            }
        }

        // 7. 極簡蝴蝶與小山豬追逐
        if (world.butterfly) {
            const bf = world.butterfly;
            bf.age += dt;
            const p = bf.age / bf.life;
            if (p >= 1) {
                world.butterfly = null;
            } else {
                bf.x += bf.vx * dt;
                if (bf.x < 34 || bf.x > 342) bf.vx *= -1;
                const climb = p > 0.72 ? (p - 0.72) * -82 : 0;
                bf.y = bf.baseY + Math.sin(bf.age * 4.8) * 7.5 + climb;

                if (world.phase === 'scene' && world.acorns.length === 0 && pb.state !== 'eat' && p < 0.72) {
                    if (Math.abs(bf.x - pb.x) > 16) {
                        directBoarTo(bf.x, 'trot');
                    } else if (pb.hopY === 0 && pb.vy === 0 && Math.random() < dt * 2.2) {
                        pb.vy = -82;
                        pb.happyTimer = 0.7;
                    }
                }
            }
        }

        // 8. 漣漪、流星、前景微粒子
        for (let i = world.ripples.length - 1; i >= 0; i--) {
            world.ripples[i].age += dt;
            if (world.ripples[i].age >= world.ripples[i].life) world.ripples.splice(i, 1);
        }
        for (let i = world.meteors.length - 1; i >= 0; i--) {
            const m = world.meteors[i];
            m.age += dt;
            m.x += m.vx * dt;
            m.y += m.vy * dt;
            if (m.age >= m.life) world.meteors.splice(i, 1);
        }
        for (let i = world.particles.length - 1; i >= 0; i--) {
            const ptc = world.particles[i];
            ptc.age += dt;
            if (ptc.age >= ptc.life) {
                world.particles.splice(i, 1);
                continue;
            }
            if (ptc.kind === 'leaf') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 4.2 + ptc.phase) * 14) * dt;
                const gy = panGroundY(ptc.x) - 1.2;
                if (ptc.y < gy) ptc.y += ptc.vy * dt;
            } else if (ptc.kind === 'spore' || ptc.kind === 'seed') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 3.5 + ptc.phase) * 8) * dt;
                ptc.y += ptc.vy * dt;
            } else if (ptc.kind === 'bubble') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 3 + ptc.phase) * 4.5) * dt;
                ptc.y += ptc.vy * dt;
            } else {
                ptc.x += ptc.vx * dt;
                ptc.y += ptc.vy * dt;
            }
        }

        // 9. 小山豬跨區狀態機
        if (world.phase === 'exit-turn') {
            world.exitTimer += dt;
            pb.facing = -1;
            pb.visualFacing += (pb.facing - pb.visualFacing) * Math.min(1, dt * 24);
            const turnDur = world.exitReason === 'notif' ? 0.07 : 0.09;
            if (world.exitTimer >= turnDur) {
                world.phase = 'exit-sprint';
                world.exitTimer = 0;
                pb.vx = world.exitReason === 'notif' ? 235 : 170;
                spawnDust(pb.x - 8, pb.y, -1);
            }
            return;
        }

        if (world.phase === 'exit-sprint') {
            const urgent = world.exitReason === 'notif';
            const maxSpeed = urgent ? 460 : 340;
            pb.vx = Math.min(maxSpeed, (pb.vx || (urgent ? 235 : 170)) + (urgent ? 1050 : 760) * dt);
            pb.facing = -1;
            pb.visualFacing = -1;
            const prevSin = Math.sin(pb.gaitPhase);
            pb.gaitPhase += (urgent ? 25 : 22) * dt;
            const currSin = Math.sin(pb.gaitPhase);
            pb.x += pb.vx * dt;
            pb.y = panGroundY(pb.x);
            if (prevSin * currSin <= 0 && pb.x < 374) {
                spawnDust(pb.x - 10, pb.y, -1);
            }
            if (pb.x >= 414) {
                pb.vx = 0;
                world.phase = world.exitReason === 'header' ? 'away-in-header' : 'away-for-notif';
                const cb = world.exitCallback;
                world.exitCallback = null;
                notifyHeaderPerchSync();
                if (typeof cb === 'function') cb();
            }
            return;
        }

        if (world.phase === 'enter-sprint') {
            const brakeDist = clamp((370 - world.enterArriveX) * 0.45, 28, 46);
            const distRemaining = pb.x - world.enterArriveX;
            pb.facing = 1;
            pb.visualFacing = 1;

            const uFar = clamp01((distRemaining - brakeDist) / 68);
            const targetSpeed = lerp(158, 275, easeOutQuad(uFar));
            const curSpeed = Math.abs(pb.vx) || targetSpeed;
            const nextSpeed = curSpeed + (targetSpeed - curSpeed) * Math.min(1, dt * 10);
            pb.vx = -nextSpeed;

            const speedRatio = clamp(nextSpeed / 275, 0.45, 1.0);
            const prevSin = Math.sin(pb.gaitPhase);
            pb.gaitPhase += lerp(14.5, 21.5, speedRatio) * dt;
            const currSin = Math.sin(pb.gaitPhase);
            pb.x += pb.vx * dt;
            pb.y = panGroundY(pb.x);
            if (prevSin * currSin <= 0 && pb.x < 372) {
                spawnDust(pb.x + 11, pb.y, 1);
            }

            if (pb.x <= world.enterArriveX + brakeDist) {
                const furtherAcorn = world.acorns.find((a) => !a.eaten && a.x < pb.x - 28);
                if ((world.enterIntent === 'acorn' || world.acorns.length > 0) && furtherAcorn) {
                    world.phase = 'scene';
                    world.enterIntent = null;
                    assignNearestAcorn();
                    return;
                }
                const actualDist = Math.max(12, pb.x - world.enterArriveX);
                const v0 = Math.max(95, Math.abs(pb.vx));
                world.phase = 'enter-brake';
                world.brakeTimer = 0;
                world.brakeStartX = pb.x;
                world.brakeSlideDur = clamp((2 * actualDist) / v0, 0.28, 0.50);
                world.brakeSettleDur = 0.20;
                world.brakeDustStage = 0;
                pb.gaitPhase = 0;
            }
            return;
        }

        if (world.phase === 'enter-brake') {
            world.brakeTimer += dt;
            const slideDur = world.brakeSlideDur;
            const settleDur = world.brakeSettleDur;
            const totalDur = slideDur + settleDur;
            pb.facing = 1;
            pb.visualFacing = 1;

            if (world.brakeTimer <= slideDur) {
                const s = clamp01(world.brakeTimer / slideDur);
                const prog = 2 * s - s * s; // C1 速度連續拋物線減速
                pb.x = lerp(world.brakeStartX, world.enterArriveX, prog);
                pb.vx = -((2 * (world.brakeStartX - world.enterArriveX)) / slideDur) * (1 - s);
                pb.y = panGroundY(pb.x);

                if (world.brakeDustStage === 0 && s >= 0.08) {
                    world.brakeDustStage = 1;
                    spawnDust(pb.x - 11, pb.y, -1);
                } else if (world.brakeDustStage === 1 && s >= 0.34) {
                    world.brakeDustStage = 2;
                    spawnDust(pb.x - 12, pb.y, -1);
                } else if (world.brakeDustStage === 2 && s >= 0.62) {
                    world.brakeDustStage = 3;
                    spawnDust(pb.x - 10, pb.y, -1);
                }
            } else {
                pb.x = world.enterArriveX;
                pb.vx = 0;
                pb.y = panGroundY(pb.x);
            }

            if (world.brakeTimer >= totalDur) {
                pb.x = world.enterArriveX;
                pb.vx = 0;
                pb.y = panGroundY(pb.x);
                pb.gaitPhase = 0;
                world.phase = 'scene';
                const intent = world.enterIntent;
                world.enterIntent = null;
                notifyHeaderPerchSync();

                if (intent === 'acorn' || world.acorns.length > 0) {
                    pb.state = 'idle';
                    assignNearestAcorn();
                } else if (intent === 'mushroom') {
                    pb.state = 'idle';
                    triggerMushroom(true);
                } else if (intent === 'meteor') {
                    pb.state = 'idle';
                    pb.gazeUpTimer = 1.6;
                    spawnExpression('spark');
                } else if (intent === 'flip') {
                    pb.state = 'idle';
                    pokeBoar(true);
                } else {
                    pb.state = 'idle';
                    pb.happyTimer = 1.0;
                    spawnExpression('spark');
                }
            }
            return;
        }

        if (world.phase === 'quiet-enter') {
            pb.facing = 1;
            pb.visualFacing = 1;
            const dist = pb.x - world.enterArriveX;
            const speed = dist < 24 ? lerp(20, 96, clamp01(dist / 24)) : 96;
            pb.vx = -speed;
            pb.x += pb.vx * dt;
            pb.y = panGroundY(pb.x);
            pb.gaitPhase += 11.5 * dt;
            if (pb.x <= world.enterArriveX + 0.8) {
                pb.x = world.enterArriveX;
                pb.vx = 0;
                pb.gaitPhase = 0;
                pb.state = 'idle';
                world.phase = 'scene';
                notifyHeaderPerchSync();
            }
            return;
        }

        if (world.phase !== 'scene') return;

        // 10. 場景內自由 AI 與動作物理
        if (pb.clickComboTimer > 0) {
            pb.clickComboTimer -= dt;
            if (pb.clickComboTimer <= 0) pb.clickCombo = 0;
        }
        if (pb.happyTimer > 0) pb.happyTimer -= dt;
        if (pb.gazeUpTimer > 0) pb.gazeUpTimer -= dt;
        if (pb.petHeartCooldown > 0) pb.petHeartCooldown -= dt;

        pb.stretchX += (1 - pb.stretchX) * Math.min(1, dt * 12);
        pb.stretchY += (1 - pb.stretchY) * Math.min(1, dt * 12);

        if (pb.hopY < 0 || pb.vy !== 0) {
            pb.vy += 340 * dt;
            pb.hopY += pb.vy * dt;
            if (pb.vxJump !== 0) {
                pb.x = clamp(pb.x + pb.vxJump * dt, 24, 351);
            }
            if (pb.hopY >= 0) {
                pb.hopY = 0;
                pb.vy = 0;
                pb.vxJump = 0;
                pb.stretchX = 1.14;
                pb.stretchY = 0.86;
                spawnDust(pb.x, panGroundY(pb.x), -pb.facing);
            }
        }

        if (Math.abs(pb.spinTarget - pb.spinAngle) > 0.5) {
            pb.spinAngle += (pb.spinTarget - pb.spinAngle) * Math.min(1, dt * 11);
        } else {
            pb.spinAngle = 0;
            pb.spinTarget = 0;
        }

        if (pb.state === 'walk' || pb.state === 'trot' || pb.state === 'dash') {
            pb.inactivityTimer = 0;
            const maxSpeed = pb.state === 'dash' ? 178 : pb.state === 'trot' ? 108 : 50;
            const accel = pb.state === 'dash' ? 520 : pb.state === 'trot' ? 380 : 220;
            const baseFreq = pb.state === 'dash' ? 19.5 : pb.state === 'trot' ? 14.5 : 9.5;

            if (pb.targetAcorn && !pb.targetAcorn.eaten) {
                const side = pb.x >= pb.targetAcorn.x ? 1 : -1;
                pb.targetX = clamp(pb.targetAcorn.x + side * 15.5, 26, 349);
            }

            const diff = pb.targetX - pb.x;
            const dist = Math.abs(diff);
            const dir = diff >= 0 ? 1 : -1;

            if (pb.state === 'dash' && dist <= 38 && Math.abs(pb.vx) > 85) {
                const v0 = Math.max(95, Math.abs(pb.vx));
                pb.state = 'brake';
                pb.brakeStartX = pb.x;
                pb.brakeTargetX = pb.targetX;
                pb.brakeSlideDur = clamp((2 * Math.max(10, dist)) / v0, 0.24, 0.44);
                pb.brakeSettleDur = 0.18;
                pb.brakeDustStage = 0;
                pb.gaitPhase = 0;
                pb.facing = dir < 0 ? 1 : -1;
                pb.brakeAge = dt;
                const s0 = clamp01(pb.brakeAge / pb.brakeSlideDur);
                pb.x = lerp(pb.brakeStartX, pb.brakeTargetX, 2 * s0 - s0 * s0);
                pb.vx = ((2 * (pb.brakeTargetX - pb.brakeStartX)) / pb.brakeSlideDur) * (1 - s0);
            } else {
                const slowZone = pb.state === 'dash' ? 46 : pb.state === 'trot' ? 26 : 16;
                const minApproachSpeed = pb.state === 'walk' ? 14 : 22;
                const desiredMag = dist < slowZone
                    ? lerp(minApproachSpeed, maxSpeed, Math.sqrt(clamp01(dist / slowZone)))
                    : maxSpeed;
                const targetVx = dir * desiredMag;
                const deltaVx = targetVx - pb.vx;
                const maxStep = accel * dt;
                pb.vx += Math.abs(deltaVx) <= maxStep ? deltaVx : Math.sign(deltaVx) * maxStep;

                const stepMove = pb.vx * dt;
                if (dist <= Math.abs(stepMove) + 1.0) {
                    pb.x = pb.targetX;
                    pb.vx = 0;
                    pb.gaitPhase = 0;
                    pb.stretchX = 1.05;
                    pb.stretchY = 0.95;
                    if (pb.targetAcorn && !pb.targetAcorn.eaten) {
                        pb.facing = pb.targetAcorn.x < pb.x ? 1 : -1;
                        pb.state = 'eat';
                        pb.eatTimer = 0.85;
                        pb.happyTimer = 1.1;
                    } else {
                        pb.state = 'idle';
                        pb.idleDecisionTimer = 3.2 + Math.random() * 3.8;
                        if (Math.abs(pb.x - (PAN_MUSHROOM_X - 24)) < 9) {
                            triggerMushroom(false);
                        }
                    }
                } else {
                    pb.facing = dir < 0 ? 1 : -1;
                    pb.x = clamp(pb.x + stepMove, 22, 353);
                    const speedRatio = clamp(Math.abs(pb.vx) / maxSpeed, 0.35, 1.0);
                    const prevSin = Math.sin(pb.gaitPhase);
                    pb.gaitPhase += baseFreq * speedRatio * dt;
                    const currSin = Math.sin(pb.gaitPhase);
                    if (pb.state !== 'walk' && pb.hopY === 0 && prevSin * currSin <= 0 && speedRatio > 0.55) {
                        spawnDust(pb.x + pb.facing * 9.5, panGroundY(pb.x), pb.facing);
                    }
                }
            }
        } else if (pb.state === 'brake') {
            pb.inactivityTimer = 0;
            pb.brakeAge += dt;
            const slideDur = pb.brakeSlideDur;
            const totalDur = slideDur + pb.brakeSettleDur;

            if (pb.brakeAge <= slideDur) {
                const s = clamp01(pb.brakeAge / slideDur);
                const prog = 2 * s - s * s;
                pb.x = lerp(pb.brakeStartX, pb.brakeTargetX, prog);
                pb.vx = ((2 * (pb.brakeTargetX - pb.brakeStartX)) / slideDur) * (1 - s);
                if (pb.brakeDustStage === 0 && s >= 0.08) {
                    pb.brakeDustStage = 1;
                    spawnDust(pb.x - 11 * pb.facing, panGroundY(pb.x), -pb.facing);
                } else if (pb.brakeDustStage === 1 && s >= 0.42) {
                    pb.brakeDustStage = 2;
                    spawnDust(pb.x - 10 * pb.facing, panGroundY(pb.x), -pb.facing);
                }
            } else {
                pb.x = pb.brakeTargetX;
                pb.vx = 0;
            }

            if (pb.brakeAge >= totalDur) {
                pb.x = pb.brakeTargetX;
                pb.vx = 0;
                if (pb.targetAcorn && !pb.targetAcorn.eaten) {
                    pb.facing = pb.targetAcorn.x < pb.x ? 1 : -1;
                    pb.state = 'eat';
                    pb.eatTimer = 0.85;
                    pb.happyTimer = 1.1;
                } else {
                    pb.state = 'idle';
                    pb.happyTimer = Math.max(pb.happyTimer, 0.75);
                    pb.idleDecisionTimer = 3.2 + Math.random() * 3.8;
                    if (Math.abs(pb.x - (PAN_MUSHROOM_X - 24)) < 9) {
                        triggerMushroom(false);
                    }
                }
            }
        } else if (pb.state === 'eat') {
            pb.vx = 0;
            pb.inactivityTimer = 0;
            pb.eatTimer -= dt;
            if (pb.targetAcorn) {
                pb.targetAcorn.scale = Math.max(0.05, pb.eatTimer / 0.85);
            }
            if (pb.eatTimer <= 0) {
                if (pb.targetAcorn) {
                    pb.targetAcorn.eaten = true;
                    const idx = world.acorns.indexOf(pb.targetAcorn);
                    if (idx !== -1) world.acorns.splice(idx, 1);
                    pb.targetAcorn = null;
                }
                pb.state = 'idle';
                pb.vy = -52;
                spawnExpression('heart');
                if (world.acorns.length > 0) {
                    assignNearestAcorn();
                } else {
                    pb.idleDecisionTimer = 3.8 + Math.random() * 3.2;
                }
            }
        } else if (pb.state === 'sleep') {
            pb.vx = 0;
            pb.sleepBubbleTimer -= dt;
            if (pb.sleepBubbleTimer <= 0) {
                spawnExpression('sleep');
                pb.sleepBubbleTimer = 1.9;
            }
        } else {
            pb.vx = 0;
            if (world.acorns.length > 0) {
                assignNearestAcorn();
            } else {
                pb.inactivityTimer += dt;
                if (pb.inactivityTimer > 22) {
                    pb.state = 'sleep';
                    pb.sleepBubbleTimer = 0.4;
                } else {
                    pb.idleDecisionTimer -= dt;
                    if (pb.idleDecisionTimer <= 0 && pb.gazeUpTimer <= 0) {
                        const wanderX = clamp(pb.x + (Math.random() - 0.5) * 140, 42, 330);
                        if (Math.abs(wanderX - pb.x) > 26) {
                            directBoarTo(wanderX, 'walk');
                        } else {
                            pb.idleDecisionTimer = 3.2 + Math.random() * 3.0;
                        }
                    }
                }
            }

            pb.sniffTimer -= dt;
            if (pb.sniffTimer <= 0) {
                pb.sniffPhase = 0.55;
                pb.sniffTimer = 3.6 + Math.random() * 3.8;
            }
            if (pb.sniffPhase > 0) {
                pb.sniffPhase = Math.max(0, pb.sniffPhase - dt);
            }
        }

        pb.blinkTimer -= dt;
        if (pb.blinkTimer <= 0) {
            pb.blinkDuration = 0.14;
            pb.blinkTimer = 2.6 + Math.random() * 3.4;
        }
        if (pb.blinkDuration > 0) pb.blinkDuration -= dt;

        pb.visualFacing += (pb.facing - pb.visualFacing) * Math.min(1, dt * 15);
        pb.y = panGroundY(pb.x);
    }

    // -------------------------------------------------------------------------
    // 8. 骨骼姿勢計算與 375×114 完整單線場景繪製
    // -------------------------------------------------------------------------
    function computeBoarPoseAndRig() {
        const pb = world.boar;
        const t = world.clock;
        const isRelayBrake = world.phase === 'enter-brake';
        const isSceneBrake = world.phase === 'scene' && pb.state === 'brake';
        const isBraking = isRelayBrake || isSceneBrake;
        const isSprint = world.phase === 'enter-sprint' || world.phase === 'exit-sprint';
        const isQuietWalk = world.phase === 'quiet-enter';
        const isMoving = !isBraking && (isSprint || isQuietWalk || pb.state === 'walk' || pb.state === 'trot' || pb.state === 'dash');

        const rig = {
            headPitch: 0, snoutWiggle: 0,
            frontLegX: 0, frontLegY: 0, backLegX: 0, backLegY: 0,
            bellyLift: 0, backArch: 0, rumpShift: 0,
            eyeLookX: 0, eyeLookY: 0, eyeMode: 'normal', blinkAmt: 0
        };

        let gaitBounceY = 0;
        let gaitTilt = 0;
        let brakeScaleX = 1;
        let brakeScaleY = 1;
        let brakeEyeMode = null;

        if (isBraking) {
            const age = isRelayBrake ? world.brakeTimer : pb.brakeAge;
            const slideDur = isRelayBrake ? world.brakeSlideDur : pb.brakeSlideDur;
            const settleDur = isRelayBrake ? world.brakeSettleDur : pb.brakeSettleDur;

            if (age <= slideDur) {
                const s = clamp01(age / slideDur);
                const skid = Math.sin(Math.PI * Math.pow(s, 0.72));
                rig.frontLegX = -8.6 * skid;
                rig.backLegX = 4.4 * skid;
                rig.headPitch = 10.0 * skid;
                gaitTilt = 10.5 * skid * pb.facing;
                brakeScaleX = 1 - 0.08 * skid;
                brakeScaleY = 1 + 0.09 * skid;
                brakeEyeMode = 'focused';
            } else {
                const eu = clamp01((age - slideDur) / Math.max(0.01, settleDur));
                const nod = Math.sin(Math.PI * eu);
                rig.headPitch = -4.5 * nod;
                gaitTilt = -2.8 * nod * pb.facing;
                brakeScaleX = 1 + 0.055 * nod;
                brakeScaleY = 1 - 0.06 * nod;
                brakeEyeMode = 'happy';
            }
        } else if (isMoving) {
            const refSpeed = isSprint ? 275 : isQuietWalk ? 96 : pb.state === 'dash' ? 178 : pb.state === 'trot' ? 108 : 50;
            const speedEnv = clamp(Math.abs(pb.vx) / refSpeed, 0.25, 1.0);
            const stride = (isSprint ? 9.4 : isQuietWalk ? 5.6 : pb.state === 'dash' ? 8.6 : pb.state === 'trot' ? 7.0 : 4.6) * speedEnv;
            const lift = (isSprint ? 10.2 : isQuietWalk ? 6.2 : pb.state === 'dash' ? 9.5 : pb.state === 'trot' ? 8.4 : 5.2) * speedEnv;
            const amp = (isSprint ? 4.4 : isQuietWalk ? 1.8 : pb.state === 'dash' ? 4.0 : pb.state === 'trot' ? 2.8 : 1.5) * speedEnv;
            const ph = pb.gaitPhase;
            rig.frontLegX = -Math.cos(ph) * stride;
            rig.frontLegY = -Math.max(0, Math.sin(ph)) * lift;
            rig.backLegX = Math.cos(ph) * stride;
            rig.backLegY = -Math.max(0, -Math.sin(ph)) * lift;
            rig.bellyLift = -Math.abs(Math.sin(ph)) * (isSprint ? 2.2 : 1.5) * speedEnv;
            rig.headPitch = (isSprint ? -7 : (pb.state === 'dash' ? -5 : -2)) * speedEnv;
            gaitBounceY = -Math.abs(Math.sin(ph)) * amp;
            gaitTilt = Math.cos(ph) * (pb.state === 'walk' ? 1.8 : 3.2) * speedEnv * pb.facing;
        } else if (pb.state === 'eat') {
            const chew = Math.abs(Math.sin(pb.eatTimer * 15));
            rig.headPitch = -13 * chew - 3;
            rig.snoutWiggle = Math.sin(pb.eatTimer * 28) * 0.9;
            gaitTilt = -chew * 7.5 * pb.facing;
        } else if (pb.state === 'sleep') {
            rig.backArch = 1.6 + Math.sin(t * 1.6) * 0.65;
            rig.headPitch = -7;
        } else {
            rig.backArch = Math.sin(t * 2.5) * 0.5;
            if (pb.sniffPhase > 0) {
                rig.headPitch = -8.5 * Math.sin(pb.sniffPhase * 18);
                rig.snoutWiggle = Math.sin(pb.sniffPhase * 30) * 1.1;
                gaitTilt += -Math.sin(pb.sniffPhase * 22) * 3.0 * pb.facing;
            }
            if (pb.gazeUpTimer > 0) {
                rig.headPitch = 14;
                rig.eyeLookY = -2.4;
                rig.eyeLookX = -1.2;
                gaitTilt += 6.5 * pb.facing;
            }
        }

        if (pb.hopY < -1) {
            rig.frontLegY = -5.5;
            rig.backLegY = -6.5;
            rig.headPitch += pb.vy < 0 ? 10 : -6;
        }

        if (brakeEyeMode) {
            rig.eyeMode = brakeEyeMode;
        } else if (pb.happyTimer > 0 || pb.state === 'sleep') {
            rig.eyeMode = 'happy';
        } else if (isSprint && world.exitReason === 'notif') {
            rig.eyeMode = 'focused';
        } else if (pb.blinkDuration > 0) {
            rig.blinkAmt = 0.95;
        }

        const rawFace = pb.visualFacing;
        const safeFlip = Math.abs(rawFace) < 0.34 ? 0.34 * (pb.facing >= 0 ? 1 : -1) : rawFace;
        const breathRate = pb.state === 'sleep' ? 1.6 : 2.8;
        const breathAmt = (!isBraking && (pb.state === 'idle' || pb.state === 'sleep')) ? 0.022 : 0.008;
        const breathY = 1 + Math.sin(t * breathRate) * breathAmt;
        const breathX = 1 - Math.sin(t * breathRate) * (breathAmt * 0.6);

        const sprintStretchEnv = isSprint ? clamp(Math.abs(pb.vx) / 275, 0, 1) : 0;
        const slopeTilt = panGroundSlopeDeg(pb.x) * 0.65;

        let poseX = pb.x;
        let poseY = pb.y + pb.hopY + gaitBounceY;
        let poseScaleX = pb.stretchX * breathX * brakeScaleX * (1 + 0.08 * sprintStretchEnv);
        let poseScaleY = pb.stretchY * breathY * brakeScaleY * (1 - 0.07 * sprintStretchEnv);
        let poseRot = slopeTilt + gaitTilt + pb.spinAngle;

        const chartOv = (window.BoarChartFX && typeof window.BoarChartFX.getBoarMotionOverride === 'function' && world.phase === 'scene' && !isBraking)
            ? window.BoarChartFX.getBoarMotionOverride('scene')
            : null;
        if (chartOv) {
            poseX += chartOv.dx || 0;
            poseY += chartOv.dy || 0;
            poseScaleX *= (chartOv.scaleX || 1);
            poseScaleY *= (chartOv.scaleY || 1);
            poseRot += chartOv.rot || 0;
            rig.headPitch += chartOv.headPitch || 0;
            rig.snoutWiggle += chartOv.snoutWiggle || 0;
            rig.frontLegX += chartOv.frontLegX || 0;
            rig.frontLegY += chartOv.frontLegY || 0;
            rig.backLegX += chartOv.backLegX || 0;
            rig.backLegY += chartOv.backLegY || 0;
            rig.backArch += chartOv.backArch || 0;
            rig.eyeLookY += chartOv.eyeLookY || 0;
            if (chartOv.eyeMode) rig.eyeMode = chartOv.eyeMode;
        }

        const pose = {
            x: poseX,
            y: poseY,
            flipX: safeFlip,
            scaleX: poseScaleX,
            scaleY: poseScaleY,
            rot: poseRot
        };
        return { pose, rig, isSprint: isSprint && Math.abs(pb.vx) > 195 };
    }

    function getFrontFootViewport() {
        if (!isBoarVisibleInScene() || document.body.classList.contains('hide-boar-scene')) return null;
        const rect = svg.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return null;
        const { pose, rig } = computeBoarPoseAndRig();
        const [lx, ly] = deformPt(38.5, 81.2, rig || {}, 0, 0, 0, 1.0, 1.0);
        const sxLocal = (pose.scaleX ?? 1) * (pose.flipX ?? 1) * BOAR_RENDER_SCALE;
        const syLocal = (pose.scaleY ?? 1) * BOAR_RENDER_SCALE;
        const tx = (lx - 50) * sxLocal;
        const ty = (ly - 82.8) * syLocal;
        const rad = ((pose.rot ?? 0) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const footSvgX = pose.x + tx * cos - ty * sin;
        const footSvgY = pose.y + tx * sin + ty * cos;

        // preserveAspectRatio="xMidYMid meet" 精準映射至螢幕像素座標
        const scale = Math.min(rect.width / PAN_W, rect.height / PAN_H);
        const offsetX = rect.left + (rect.width - PAN_W * scale) * 0.5;
        const offsetY = rect.top + (rect.height - PAN_H * scale) * 0.5;
        return {
            zone: 'scene',
            boarX: offsetX + pose.x * scale,
            boarY: offsetY + pose.y * scale,
            facing: pose.flipX >= 0 ? 1 : -1,
            sx: offsetX + footSvgX * scale,
            sy: offsetY + footSvgY * scale,
            scale
        };
    }

    function wakeForChartAction() {
        if (world.phase === 'scene') {
            wakeBoar(true);
            world.boar.idleDecisionTimer = Math.max(world.boar.idleDecisionTimer, 2.4);
        }
    }

    function renderScene() {
        const t = world.clock;
        const showBoar = isBoarVisibleInScene();
        const boarRender = showBoar ? computeBoarPoseAndRig() : null;
        const maskCutout = showBoar ? buildBoarMaskSVG(boarRender.pose, boarRender.rig) : '';

        // 1. 閃爍繁星
        const starTargetBase = world.celestial.mode === 2 ? 0.05 : 0.52;
        const starsMarkup = PAN_STARS.map((s) => {
            const op = Math.max(0, starTargetBase + (world.celestial.mode === 2 ? 0.03 : 0.32) * Math.sin(t * 2.1 + s.phase));
            return `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${INK}" opacity="${op.toFixed(2)}" />`;
        }).join('');

        // 2. 夜空流星
        const meteorsMarkup = world.meteors.map((m) => {
            const p = clamp01(m.age / m.life);
            const tail = 22 * Math.sin(p * Math.PI);
            const len = Math.hypot(m.vx, m.vy) || 1;
            const tx = m.x - (m.vx / len) * tail;
            const ty = m.y - (m.vy / len) * tail;
            const op = Math.sin(p * Math.PI) * 0.92;
            return `<line x1="${fmt(tx)}" y1="${fmt(ty)}" x2="${fmt(m.x)}" y2="${fmt(m.y)}" stroke="${INK}" stroke-width="1.15" stroke-linecap="round" opacity="${op.toFixed(2)}" />`;
        }).join('');

        // 3. 天體（弦月／滿月／暖陽）
        let celInner = '';
        if (world.celestial.mode === 0) {
            celInner = `<path d="M 5.1 -14.1 A 15 15 0 1 0 13.6 6.3 A 12.6 12.6 0 0 1 5.1 -14.1 Z" stroke-width="2.2" opacity="0.88" />`;
        } else if (world.celestial.mode === 1) {
            celInner = `<circle cx="0" cy="0" r="14" stroke-width="2.2" opacity="0.90" />`;
        } else {
            let rays = '';
            for (let i = 0; i < 8; i++) {
                const ang = (i * Math.PI) / 4;
                rays += `<line x1="${(Math.cos(ang) * 14.2).toFixed(2)}" y1="${(Math.sin(ang) * 14.2).toFixed(2)}" x2="${(Math.cos(ang) * 18.8).toFixed(2)}" y2="${(Math.sin(ang) * 18.8).toFixed(2)}" stroke-width="2.0" opacity="0.88" />`;
            }
            celInner = `<circle cx="0" cy="0" r="9" stroke-width="2.2" opacity="0.92" />${rays}`;
        }
        const celestialMarkup = `<g transform="translate(${PAN_CELESTIAL_X}, ${PAN_CELESTIAL_Y}) scale(${(0.54 * world.celestial.scale).toFixed(3)}) rotate(${world.celestial.rot.toFixed(2)})" fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${celInner}</g>`;

        // 4. 小樹、溪石、雙生蘑菇、三叢互動草叢
        const treeWind = Math.sin(t * 1.15) * 1.1;
        const treeRot = world.tree.angle + treeWind;
        const treeY = panGroundY(PAN_TREE_X);
        const treeMarkup = `<g transform="translate(${PAN_TREE_X}, ${treeY.toFixed(2)}) scale(${PAN_PROP_S}) rotate(${treeRot.toFixed(2)})" stroke-width="2.55" opacity="0.92">
            <path d="M -6 0 C -3 -14, -2 -28, -3 -42 C -18 -43, -31 -54, -30 -70 C -29 -86, -15 -96, -2 -93 C 4 -105, 21 -107, 31 -95 C 41 -83, 37 -63, 23 -55 C 16 -51, 10 -49, 5 -49" />
            <path d="M 6 0 C 3 -14, 2 -28, 3 -44 C 4 -56, 11 -65, 18 -71" />
        </g>`;

        const stonesY = panGroundY(PAN_STONES_X);
        const stonesMarkup = `<g transform="translate(${PAN_STONES_X}, ${stonesY.toFixed(2)}) scale(${PAN_PROP_S})">
            <path d="M -27 0 C -27 -10, -31 -18, -38 -22 C -43 -24, -44 -18, -39 -16 C -35 -15, -31 -16, -29 -13" stroke-width="2.1" opacity="0.78" />
            <path d="M -22 0 C -24 -15, -11 -25, 4 -24 C 18 -23, 25 -12, 23 0" stroke-width="2.45" opacity="0.90" />
            <g transform="translate(0, ${world.pebble.y.toFixed(2)}) rotate(${world.pebble.rot.toFixed(2)}, 36, -6)">
                <path d="M 27 0 C 26 -9, 32 -14, 40 -13 C 47 -12, 49 -6, 47 0" stroke-width="2.35" opacity="0.90" />
            </g>
        </g>`;

        const mushY = panGroundY(PAN_MUSHROOM_X);
        const msx = 1 + world.mushroom.squash * 0.24;
        const msy = Math.max(0.65, 1 - world.mushroom.squash * 0.28);
        const mushroomMarkup = `<g transform="translate(${PAN_MUSHROOM_X}, ${mushY.toFixed(2)}) scale(${(PAN_PROP_S * msx).toFixed(4)}, ${(PAN_PROP_S * msy).toFixed(4)})" stroke-width="2.35" opacity="0.92">
            <path d="M -18 -19 C -19 -31, -11 -39, -2 -39 C 8 -39, 15 -31, 14 -19 C 9 -17, -13 -17, -18 -19 Z" />
            <path d="M -5 -17.5 C -5 -11, -6 -5, -7 0" />
            <path d="M 2 -17.5 C 2 -11, 3 -5, 4 0" />
            <path d="M 13 -12 C 13 -20, 18 -25, 24 -25 C 30 -25, 35 -19, 34 -11 C 30 -10, 16 -10, 13 -12 Z" />
            <path d="M 21 -10.2 C 21 -6, 20 -3, 20 0" />
            <path d="M 26 -10.2 C 26 -6, 27 -3, 28 0" />
        </g>`;

        const grassMarkup = world.grassTufts.map((tuft) => {
            const breeze = Math.sin(t * 1.8 + tuft.x * 0.05) * 1.6;
            const s = tuft.scale;
            const lean = tuft.bend + breeze;
            return `<g transform="translate(${tuft.x}, ${tuft.y.toFixed(2)}) scale(${PAN_PROP_S})">
                <path d="M -6 0 Q ${(-8 + lean * 0.35).toFixed(2)} ${(-10 * s).toFixed(2)} ${(-12 + lean * 0.85).toFixed(2)} ${(-17 * s).toFixed(2)}" stroke-width="2.2" opacity="0.84" />
                <path d="M 0 0 Q ${(1 + lean * 0.45).toFixed(2)} ${(-14 * s).toFixed(2)} ${(2 + lean * 1.05).toFixed(2)} ${(-24 * s).toFixed(2)}" stroke-width="2.3" opacity="0.90" />
                <path d="M 6 0 Q ${(9 + lean * 0.35).toFixed(2)} ${(-9 * s).toFixed(2)} ${(13 + lean * 0.85).toFixed(2)} ${(-15 * s).toFixed(2)}" stroke-width="2.1" opacity="0.80" />
            </g>`;
        }).join('');

        // 5. 地面漣漪與橡實
        const ripplesMarkup = world.ripples.map((rp) => {
            const p = clamp01(rp.age / rp.life);
            const ease = 1 - Math.pow(1 - p, 2);
            return `<ellipse cx="${fmt(rp.x)}" cy="${fmt(rp.y)}" rx="${fmt(2 + ease * 12)}" ry="${fmt(0.7 + ease * 2.6)}" fill="none" stroke="${INK}" stroke-width="1.05" opacity="${((1 - p) * 0.72).toFixed(2)}" />`;
        }).join('');

        const acornsMarkup = world.acorns.map((a) => {
            const sc = 0.56 * a.scale;
            return `<g transform="translate(${fmt(a.x)}, ${fmt(a.y)}) rotate(${a.rot.toFixed(1)}) scale(${sc.toFixed(3)})" fill="none" stroke="${INK}" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -4.2 -3.2 C -4.6 1.2, -2.2 4.8, 0 5.4 C 2.2 4.8, 4.6 1.2, 4.2 -3.2" />
                <path d="M -5.2 -3.2 Q 0 -6.8 5.2 -3.2" />
                <path d="M 0 -5.6 Q 1.2 -8.4 2.6 -9.2" />
            </g>`;
        }).join('');

        // 6. 蝴蝶
        let butterflyMarkup = '';
        if (world.butterfly) {
            const bf = world.butterfly;
            const p = clamp01(bf.age / bf.life);
            const flap = 0.25 + 0.75 * Math.abs(Math.sin(bf.age * 22));
            const op = p > 0.8 ? (1 - p) / 0.2 : 0.92;
            butterflyMarkup = `<g transform="translate(${fmt(bf.x)}, ${fmt(bf.y)}) scale(${(0.56 * flap).toFixed(3)}, 0.56)" fill="none" stroke="${INK}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" opacity="${op.toFixed(2)}">
                <path d="M 0 0 C -8 -9, -11 -1, -2 1 C -9 4, -6 10, 0 3 C 6 10, 9 4, 2 1 C 11 -1, 8 -9, 0 0 Z" />
            </g>`;
        }

        // 7. 前景微粒子
        const particlesMarkup = world.particles.map((ptc) => {
            const p = clamp01(ptc.age / ptc.life);
            if (ptc.kind === 'leaf') {
                const rot = Math.sin(ptc.age * 4.2 + ptc.phase) * 32;
                const op = p > 0.75 ? ((1 - p) / 0.25) * 0.85 : 0.85;
                return `<path d="M -3 0 Q 0 -2.6 3.5 0 Q 0 2.2 -3 0 Z" transform="translate(${fmt(ptc.x)}, ${fmt(ptc.y)}) rotate(${rot.toFixed(1)})" fill="none" stroke="${INK}" stroke-width="1.05" opacity="${op.toFixed(2)}" />`;
            }
            if (ptc.kind === 'spore' || ptc.kind === 'seed') {
                const op = Math.sin(p * Math.PI) * 0.88;
                return `<circle cx="${fmt(ptc.x)}" cy="${fmt(ptc.y)}" r="${ptc.kind === 'seed' ? '0.95' : '1.1'}" fill="${INK}" stroke="none" opacity="${op.toFixed(2)}" />`;
            }
            if (ptc.kind === 'bubble') {
                const sc = 0.55 + p * 0.65;
                const op = p > 0.75 ? ((1 - p) / 0.25) * 0.75 : 0.75;
                return `<circle cx="${fmt(ptc.x)}" cy="${fmt(ptc.y)}" r="${(2.1 * sc).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="1.0" opacity="${op.toFixed(2)}" />`;
            }
            if (ptc.kind === 'ray') {
                return `<line x1="0" y1="0" x2="0" y2="${-(ptc.len || 3.8)}" transform="translate(${fmt(ptc.x)}, ${fmt(ptc.y)}) rotate(${ptc.rot.toFixed(1)})" stroke="${INK}" stroke-width="1.15" stroke-linecap="round" opacity="${(1 - p).toFixed(2)}" />`;
            }
            if (ptc.kind === 'heart') {
                const op = (1 - p) * 0.95;
                return `<path d="M 0 3 C -2 -2, -8 -2, -8 2.5 C -8 6.5, -2 9.5, 0 12 C 2 9.5, 8 6.5, 8 2.5 C 8 -2, 2 -2, 0 3 Z" transform="translate(${fmt(ptc.x)}, ${fmt(ptc.y)}) scale(${ptc.scale.toFixed(2)})" fill="none" stroke="${INK}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" opacity="${op.toFixed(2)}" />`;
            }
            if (ptc.kind === 'perk') {
                const op = (1 - p) * 0.92;
                return `<path d="M -4 0 L -7 -9 M 3 -1 L 5 -11" transform="translate(${fmt(ptc.x)}, ${fmt(ptc.y)}) scale(${ptc.scale.toFixed(2)})" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" opacity="${op.toFixed(2)}" />`;
            }
            const op = (1 - p) * 0.82;
            return `<path d="M -3 0 Q 0 -3.5 3.5 -1" transform="translate(${fmt(ptc.x)}, ${fmt(ptc.y)}) scale(${(ptc.scale || 0.6).toFixed(2)})" fill="none" stroke="${INK}" stroke-width="1.9" stroke-linecap="round" opacity="${op.toFixed(2)}" />`;
        }).join('');

        // 8. 衝刺速度線
        let sprintLines = '';
        if (showBoar && boarRender.isSprint) {
            const dir = world.boar.facing;
            const sx = world.boar.x + dir * 20;
            const sy = world.boar.y - 10;
            sprintLines = `<g stroke="${INK}" stroke-width="1.05" stroke-linecap="round" opacity="0.45">
                <line x1="${fmt(sx)}" y1="${fmt(sy - 5)}" x2="${fmt(sx + dir * 16)}" y2="${fmt(sy - 5)}" />
                <line x1="${fmt(sx + dir * 3)}" y1="${fmt(sy + 1)}" x2="${fmt(sx + dir * 22)}" y2="${fmt(sy + 1)}" />
                <line x1="${fmt(sx + dir * 1)}" y1="${fmt(sy + 7)}" x2="${fmt(sx + dir * 12)}" y2="${fmt(sy + 7)}" />
            </g>`;
        }

        const boarMarkup = showBoar ? buildBoarSVG(boarRender.pose, boarRender.rig, INK) : '';

        svg.innerHTML = `
            <defs>
                <clipPath id="${CLIP_ID}">
                    <rect x="0" y="0" width="${PAN_W}" height="${PAN_H}" />
                </clipPath>
                <mask id="${MASK_ID}" maskUnits="userSpaceOnUse" x="0" y="0" width="${PAN_W}" height="${PAN_H}">
                    <rect x="0" y="0" width="${PAN_W}" height="${PAN_H}" fill="#FFFFFF" />
                    ${maskCutout}
                </mask>
            </defs>
            <g clip-path="url(#${CLIP_ID})">
                <g mask="url(#${MASK_ID})" fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M 102 74 C 138 51, 178 50, 218 73" stroke-width="0.9" opacity="0.15" />
                    <path d="M 236 72 C 276 49, 316 50, 354 73" stroke-width="0.9" opacity="0.13" />
                </g>
                ${starsMarkup}
                ${meteorsMarkup}
                ${celestialMarkup}
                <g mask="url(#${MASK_ID})" fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
                    <path d="${PAN_GROUND_PATH}" stroke-width="1.32" opacity="0.88" />
                    <g stroke-width="0.95" opacity="0.24">
                        ${PAN_GROUND_TICKS.map((d) => `<path d="${d}" />`).join('')}
                    </g>
                    ${treeMarkup}
                    ${stonesMarkup}
                    ${mushroomMarkup}
                    ${grassMarkup}
                </g>
                ${ripplesMarkup}
                ${acornsMarkup}
                ${sprintLines}
                ${boarMarkup}
                ${butterflyMarkup}
                ${particlesMarkup}
            </g>
        `;
    }

    // -------------------------------------------------------------------------
    // 9. 互動事件（與新版畫面設計.html 完全對應 + 長按小山豬 550ms 儲存 + 手機版天空僅點按觸發流星）
    // -------------------------------------------------------------------------
    let lastGroundClickTime = 0;
    let lastGroundClickX = -999;
    let prevPointerSvgX = null;
    let pendingSkyTap = null;
    let skySwipeLock = false;
    const SKY_TAP_MAX_MOVE_PX = 8;
    const SKY_TAP_MAX_MS = 500;

    function clientCoordsToSvg(clientX, clientY) {
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return [HOME_X, 60];
        const scale = Math.min(rect.width / PAN_W, rect.height / PAN_H);
        const offsetX = rect.left + (rect.width - PAN_W * scale) * 0.5;
        const offsetY = rect.top + (rect.height - PAN_H * scale) * 0.5;
        return [(clientX - offsetX) / scale, (clientY - offsetY) / scale];
    }

    function clientToSvg(e) {
        return clientCoordsToSvg(e.clientX, e.clientY);
    }

    function classifyScenePoint(sx, sy) {
        // 1. 場景內小山豬
        if (world.phase === 'scene') {
            const pb = world.boar;
            if (Math.hypot(sx - pb.x, sy - (pb.y + pb.hopY - 13)) < 26) {
                return { kind: 'boar' };
            }
        }
        // 2. 天體（弦月／滿月／暖陽）
        if (Math.hypot(sx - PAN_CELESTIAL_X, sy - PAN_CELESTIAL_Y) < 18) {
            return { kind: 'celestial' };
        }
        // 3. 極簡小樹
        const treeGround = panGroundY(PAN_TREE_X);
        if (sx >= PAN_TREE_X - 22 && sx <= PAN_TREE_X + 24 && sy >= treeGround - 58 && sy <= treeGround + 4) {
            return { kind: 'tree' };
        }
        // 4. 溪石與伴石
        const stonesGround = panGroundY(PAN_STONES_X);
        if (sx >= PAN_STONES_X - 24 && sx <= PAN_STONES_X + 27 && sy >= stonesGround - 20 && sy <= stonesGround + 6) {
            return { kind: 'stones' };
        }
        // 5. 雙生蘑菇
        const mushGround = panGroundY(PAN_MUSHROOM_X);
        if (sx >= PAN_MUSHROOM_X - 15 && sx <= PAN_MUSHROOM_X + 22 && sy >= mushGround - 26 && sy <= mushGround + 6) {
            return { kind: 'mushroom' };
        }
        // 6. 三叢草叢
        for (const tuft of world.grassTufts) {
            if (Math.abs(sx - tuft.x) < 14 && sy >= tuft.y - 18 && sy <= tuft.y + 6) {
                return { kind: 'grass', tuft };
            }
        }
        // 7. 上方夜空
        if (sy < 54) {
            return { kind: 'sky' };
        }
        // 8. 草地山坡
        return { kind: 'ground' };
    }

    function isMobileSkyTapOnly(e) {
        return window.innerWidth <= 768 || (e && e.pointerType === 'touch');
    }

    function isSkyAtClientPoint(clientX, clientY) {
        const [sx, sy] = clientCoordsToSvg(clientX, clientY);
        return classifyScenePoint(sx, sy).kind === 'sky';
    }

    function cancelPendingSkyTap() {
        if (pendingSkyTap) {
            pendingSkyTap.cancelled = true;
        }
    }

    svg.addEventListener('contextmenu', (e) => e.preventDefault());

    svg.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        const [sx, sy] = clientToSvg(e);
        prevPointerSvgX = sx;
        longPressTriggered = false;
        pendingSkyTap = null;
        skySwipeLock = false;
        cancelLongPress();

        const hit = classifyScenePoint(sx, sy);

        // 1. 直接點擊／撫摸／長按場景內小山豬
        if (hit.kind === 'boar') {
            const pb = world.boar;
            pb.isPetting = true;
            pb.lastPetX = sx;
            longPressStartClient = { x: e.clientX, y: e.clientY };
            longPressTimer = setTimeout(() => {
                longPressTimer = null;
                longPressTriggered = true;
                pb.isPetting = false;
                triggerBoarSceneSave();
            }, 550);
            pokeBoar(false);
            return;
        }

        // 2. 天體（弦月／滿月／暖陽）
        if (hit.kind === 'celestial') {
            triggerCelestial();
            return;
        }

        // 3. 極簡小樹
        if (hit.kind === 'tree') {
            triggerTree();
            return;
        }

        // 4. 溪石與伴石
        if (hit.kind === 'stones') {
            triggerStones();
            return;
        }

        // 5. 雙生蘑菇
        if (hit.kind === 'mushroom') {
            triggerMushroom(true);
            return;
        }

        // 6. 三叢草叢
        if (hit.kind === 'grass') {
            triggerGrass(hit.tuft);
            return;
        }

        // 7. 上方夜空 -> 手機版改為僅點按才劃過流星（滑動時不觸發流星且不攔截右滑選單）
        if (hit.kind === 'sky') {
            if (isMobileSkyTapOnly(e)) {
                pendingSkyTap = {
                    pointerId: e.pointerId,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    sx,
                    sy,
                    downTs: performance.now(),
                    cancelled: false
                };
                skySwipeLock = true;
                return;
            }
            spawnMeteor(sx, sy);
            return;
        }

        // 8. 點擊草地山坡（單擊落下橡實、雙擊興奮衝刺）
        const now = performance.now();
        const isDouble = now - lastGroundClickTime < 320 && Math.abs(sx - lastGroundClickX) < 26;
        lastGroundClickTime = now;
        lastGroundClickX = sx;

        const gx = clamp(sx, 22, 353);
        const gy = panGroundY(gx);
        spawnRipple(gx, gy);

        if (isDouble) {
            if (world.phase === 'scene') {
                wakeBoar(true);
                world.boar.happyTimer = 1.1;
                directBoarTo(gx, 'dash', world.boar.targetAcorn);
            } else {
                summonFromHeaderIfNeeded(gx, 'dash');
            }
        } else {
            const dropY = Math.min(gy - 11, Math.max(54, sy));
            spawnAcorn(gx, dropY, 0, -14, true);
        }
    });

    svg.addEventListener('pointermove', (e) => {
        const [sx, sy] = clientToSvg(e);
        if (pendingSkyTap && e.pointerId === pendingSkyTap.pointerId) {
            if (Math.hypot(e.clientX - pendingSkyTap.startClientX, e.clientY - pendingSkyTap.startClientY) > SKY_TAP_MAX_MOVE_PX) {
                pendingSkyTap.cancelled = true;
            }
        }
        if (skySwipeLock) {
            prevPointerSvgX = sx;
            return;
        }
        if (longPressTimer !== null) {
            if (Math.hypot(e.clientX - longPressStartClient.x, e.clientY - longPressStartClient.y) > 12) {
                cancelLongPress();
            }
        }
        if (prevPointerSvgX !== null) {
            const vx = sx - prevPointerSvgX;
            for (const tuft of world.grassTufts) {
                if (Math.abs(sx - tuft.x) < 14 && Math.abs(sy - (tuft.y - 7)) < 14) {
                    tuft.bendVel += clamp(vx * 11, -90, 90);
                }
            }
            const treeTopY = panGroundY(PAN_TREE_X) - 42;
            if (Math.hypot(sx - PAN_TREE_X, sy - treeTopY) < 22) {
                world.tree.vel += clamp(vx * 2.2, -30, 30);
            }
            if (world.phase === 'scene') {
                const pb = world.boar;
                if (pb.isPetting || (e.buttons === 1 && Math.hypot(sx - pb.x, sy - (pb.y - 14)) < 24)) {
                    const rub = Math.abs(sx - pb.lastPetX);
                    if (rub > 3.5) {
                        cancelLongPress();
                        pb.lastPetX = sx;
                        pb.happyTimer = Math.max(pb.happyTimer, 0.95);
                        pb.stretchX = 1.07;
                        pb.stretchY = 0.94;
                        if (pb.petHeartCooldown <= 0) {
                            spawnExpression('heart');
                            pb.petHeartCooldown = 0.45;
                        }
                    }
                }
            }
        }
        prevPointerSvgX = sx;
    });

    const releasePointer = () => {
        cancelLongPress();
        world.boar.isPetting = false;
        prevPointerSvgX = null;
    };
    const handlePointerUp = (e) => {
        if (pendingSkyTap && e && e.pointerId === pendingSkyTap.pointerId) {
            const tap = pendingSkyTap;
            pendingSkyTap = null;
            skySwipeLock = false;
            const sb = document.getElementById('sidebar');
            const sidebarBusy = !!(sb && (sb.classList.contains('dragging') || sb.classList.contains('open') || sb.classList.contains('glass-retracting') || sb.classList.contains('glass-gliding')));
            const moveDist = Math.hypot(e.clientX - tap.startClientX, e.clientY - tap.startClientY);
            const elapsed = performance.now() - tap.downTs;
            if (!tap.cancelled && !sidebarBusy && moveDist <= SKY_TAP_MAX_MOVE_PX && elapsed <= SKY_TAP_MAX_MS) {
                spawnMeteor(tap.sx, tap.sy);
            }
        } else {
            skySwipeLock = false;
        }
        releasePointer();
    };
    const handlePointerCancel = (e) => {
        if (!e || !pendingSkyTap || e.pointerId === pendingSkyTap.pointerId) {
            pendingSkyTap = null;
            skySwipeLock = false;
        }
        releasePointer();
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    // -------------------------------------------------------------------------
    // 10. 主動畫迴圈（隱藏或不在主頁時自動暫停節能）
    // -------------------------------------------------------------------------
    let running = !document.body.classList.contains('hide-boar-scene');
    let rafId = null;
    let lastTs = 0;

    function loop(ts) {
        if (!running) {
            rafId = null;
            return;
        }
        const dt = lastTs ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 0.016;
        lastTs = ts;
        const dashEl = document.getElementById('view-dashboard');
        const onDash = !dashEl || dashEl.classList.contains('active');
        if (onDash && !document.hidden) {
            stepWorld(dt);
            renderScene();
        }
        rafId = requestAnimationFrame(loop);
    }

    function setRunning(next) {
        running = !!next;
        if (running && rafId === null) {
            lastTs = 0;
            renderScene();
            rafId = requestAnimationFrame(loop);
        } else if (!running && rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    renderScene();
    if (running) {
        rafId = requestAnimationFrame(loop);
    }

    window.BoarScene = {
        setRunning,
        isInScene: () => {
            const dashEl = document.getElementById('view-dashboard');
            const onDash = !!(dashEl && dashEl.classList.contains('active'));
            return onDash && !document.body.classList.contains('hide-boar-scene') && isBoarVisibleInScene();
        },
        isExiting: () => world.phase === 'exit-turn' || world.phase === 'exit-sprint',
        isAwayInHeader: () => world.phase === 'away-in-header',
        isSkyAtClientPoint,
        cancelPendingSkyTap,
        getFrontFootViewport,
        wakeForChartAction,
        dashOutForNotification,
        dashOutForHeaderRecall,
        returnFromNotification,
        enterFromHeader,
        setAwayInHeader,
        prepareReturnEntrance,
        startReturnEntrance,
        prepareQuietReturnEntrance,
        startQuietReturnEntrance,
        cancelReturnEntrance,
        getStateSnapshot: () => ({
            phase: world.phase,
            x: Number(world.boar.x.toFixed(1)),
            y: Number(world.boar.y.toFixed(1)),
            state: world.boar.state,
            facing: world.boar.facing,
            acornsCount: world.acorns.length,
            meteorsCount: world.meteors.length,
            celestialMode: world.celestial.mode
        })
    };
})();
