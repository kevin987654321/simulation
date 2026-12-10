// AcornTrade｜主頁小山豬極簡互動場景（透明背景、4:1 比例維持）
// 自 boar-scene.html 整合為獨立模組，支援透過「設定 → 圖表與外觀」動態開關並暫停／恢復動畫迴圈。

(() => {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svg = document.getElementById('boar-scene-svg');
    if (!svg) return;

    const groundLine = document.getElementById('ground-line');
    const groundDetails = document.getElementById('ground-details');
    const starsGroup = document.getElementById('stars-group');
    const meteorsGroup = document.getElementById('meteors-group');
    const celestialProp = document.getElementById('celestial-prop');
    const celestialVisual = document.getElementById('celestial-visual');
    const treeProp = document.getElementById('tree-prop');
    const treeSwayGroup = document.getElementById('tree-sway-group');
    const stonesProp = document.getElementById('stones-prop');
    const stonePebble = document.getElementById('stone-pebble');
    const mushroomProp = document.getElementById('mushroom-prop');
    const mushroomBounceGroup = document.getElementById('mushroom-bounce-group');
    const grassLayer = document.getElementById('grass-layer');
    const groundFxLayer = document.getElementById('ground-fx-layer');
    const acornsLayer = document.getElementById('acorns-layer');
    const foregroundFxLayer = document.getElementById('foreground-fx-layer');

    const boarActor = document.getElementById('boar-actor');
    const boarMaskGroup = document.getElementById('boar-mask-group');
    const eyeCircle = document.getElementById('boar-eye');
    const eyeHappy = document.getElementById('boar-eye-happy');

    function createSvgEl(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, String(v));
        }
        return el;
    }

    // 緩起伏地形曲線
    function groundY(x) {
        return 244 + 4.2 * Math.sin(x * 0.0072 - 0.5) + 2.1 * Math.cos(x * 0.0155 + 0.7);
    }

    function groundSlopeDeg(x) {
        const dy =
            4.2 * 0.0072 * Math.cos(x * 0.0072 - 0.5) -
            2.1 * 0.0155 * Math.sin(x * 0.0155 + 0.7);
        return (Math.atan(dy) * 180) / Math.PI;
    }

    // 繪製地面與微紋理
    function buildGround() {
        let d = `M 20 ${groundY(20).toFixed(2)}`;
        for (let x = 28; x <= 1180; x += 8) {
            d += ` L ${x} ${groundY(x).toFixed(2)}`;
        }
        groundLine.setAttribute('d', d);

        const ticks = [
            { x: 105, w: 16, dy: 9 },
            { x: 348, w: 22, dy: 11 },
            { x: 585, w: 18, dy: 9 },
            { x: 810, w: 24, dy: 12 },
            { x: 1098, w: 15, dy: 9 }
        ];
        ticks.forEach((tk) => {
            const y1 = groundY(tk.x) + tk.dy;
            const y2 = groundY(tk.x + tk.w) + tk.dy;
            groundDetails.appendChild(
                createSvgEl('path', {
                    d: `M ${tk.x} ${y1.toFixed(1)} Q ${(tk.x + tk.w * 0.5).toFixed(1)} ${(y1 + 1.2).toFixed(1)} ${tk.x + tk.w} ${y2.toFixed(1)}`
                })
            );
        });
    }

    // 定位固定造景在地形上
    const TREE_X = 262;
    const STONES_X = 696;
    const MUSHROOM_X = 1016;

    treeProp.setAttribute('transform', `translate(${TREE_X}, ${groundY(TREE_X).toFixed(2)})`);
    stonesProp.setAttribute('transform', `translate(${STONES_X}, ${groundY(STONES_X).toFixed(2)})`);
    mushroomProp.setAttribute('transform', `translate(${MUSHROOM_X}, ${groundY(MUSHROOM_X).toFixed(2)})`);

    // 建立星點
    const stars = [
        { x: 175, y: 58, r: 1.4, phase: 0.4 },
        { x: 428, y: 44, r: 1.6, phase: 1.7 },
        { x: 642, y: 74, r: 1.3, phase: 3.1 },
        { x: 836, y: 48, r: 1.5, phase: 4.5 },
        { x: 1112, y: 82, r: 1.3, phase: 2.3 }
    ].map((s) => {
        const el = createSvgEl('circle', { cx: s.x, cy: s.y, r: s.r, opacity: 0.5 });
        starsGroup.appendChild(el);
        return { ...s, el };
    });

    // 月亮 / 滿月 / 太陽造景狀態
    const celestial = {
        mode: 0, // 0: 弦月, 1: 滿月, 2: 極簡暖陽
        scale: 1,
        scaleVel: 0,
        rot: 0
    };

    function renderCelestialVisual() {
        while (celestialVisual.firstChild) {
            celestialVisual.removeChild(celestialVisual.firstChild);
        }
        if (celestial.mode === 0) {
            celestialVisual.appendChild(
                createSvgEl('path', {
                    d: 'M 5.1 -14.1 A 15 15 0 1 0 13.6 6.3 A 12.6 12.6 0 0 1 5.1 -14.1 Z',
                    'stroke-width': '2.2',
                    opacity: '0.88'
                })
            );
        } else if (celestial.mode === 1) {
            celestialVisual.appendChild(
                createSvgEl('circle', {
                    cx: 0,
                    cy: 0,
                    r: 14,
                    'stroke-width': '2.2',
                    opacity: '0.9'
                })
            );
        } else {
            celestialVisual.appendChild(
                createSvgEl('circle', {
                    cx: 0,
                    cy: 0,
                    r: 9,
                    'stroke-width': '2.2',
                    opacity: '0.92'
                })
            );
            for (let i = 0; i < 8; i++) {
                const ang = (i * Math.PI) / 4;
                const x1 = Math.cos(ang) * 14.2;
                const y1 = Math.sin(ang) * 14.2;
                const x2 = Math.cos(ang) * 18.8;
                const y2 = Math.sin(ang) * 18.8;
                celestialVisual.appendChild(
                    createSvgEl('line', {
                        x1: x1.toFixed(2),
                        y1: y1.toFixed(2),
                        x2: x2.toFixed(2),
                        y2: y2.toFixed(2),
                        'stroke-width': '2.0',
                        opacity: '0.88'
                    })
                );
            }
        }
    }
    renderCelestialVisual();

    // 建立草叢造景
    const grassTufts = [
        { x: 136, scale: 1.0 },
        { x: 462, scale: 0.92 },
        { x: 856, scale: 1.05 }
    ].map((cfg) => {
        const y = groundY(cfg.x);
        const g = createSvgEl('g', {
            class: 'interactive-prop',
            transform: `translate(${cfg.x}, ${y.toFixed(2)})`
        });
        const hit = createSvgEl('rect', {
            x: -20,
            y: -30,
            width: 40,
            height: 34,
            fill: 'transparent',
            stroke: 'none'
        });
        const b1 = createSvgEl('path', { 'stroke-width': '2.1', opacity: '0.84' });
        const b2 = createSvgEl('path', { 'stroke-width': '2.2', opacity: '0.9' });
        const b3 = createSvgEl('path', { 'stroke-width': '2.0', opacity: '0.8' });
        g.append(hit, b1, b2, b3);
        grassLayer.appendChild(g);

        const tuft = {
            ...cfg,
            y,
            el: g,
            blades: [b1, b2, b3],
            bend: 0,
            bendVel: 0
        };

        g.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            tuft.bendVel += (Math.random() > 0.5 ? 1 : -1) * 165;
            for (let i = 0; i < 3; i++) {
                spawnSpore(tuft.x + (Math.random() - 0.5) * 14, tuft.y - 14, 'seed');
            }
            if (boar.returnEntrancePhase === 'waiting' || boar.returnEntrancePhase === 'waiting-quiet') return;
            wakeBoar();
            if (boar.state === 'idle' && Math.abs(boar.x - tuft.x) > 36) {
                directBoarTo(tuft.x + (boar.x > tuft.x ? 30 : -30), 'trot');
            }
        });

        return tuft;
    });

    function updateGrassBlades(tuft, breeze) {
        const s = tuft.scale;
        const lean = tuft.bend + breeze;
        tuft.blades[0].setAttribute(
            'd',
            `M -6 0 Q ${(-8 + lean * 0.35).toFixed(2)} ${(-10 * s).toFixed(2)} ${(-12 + lean * 0.85).toFixed(2)} ${(-17 * s).toFixed(2)}`
        );
        tuft.blades[1].setAttribute(
            'd',
            `M 0 0 Q ${(1 + lean * 0.45).toFixed(2)} ${(-14 * s).toFixed(2)} ${(2 + lean * 1.05).toFixed(2)} ${(-24 * s).toFixed(2)}`
        );
        tuft.blades[2].setAttribute(
            'd',
            `M 6 0 Q ${(9 + lean * 0.35).toFixed(2)} ${(-9 * s).toFixed(2)} ${(13 + lean * 0.85).toFixed(2)} ${(-15 * s).toFixed(2)}`
        );
    }

    // 造景物理狀態
    const treeState = { angle: 0, vel: 0 };
    const pebbleState = { y: 0, vy: 0, rot: 0 };
    const mushroomState = { squash: 0, vel: 0 };

    // 粒子與動態物件容器
    const acorns = [];
    const ripples = [];
    const particles = [];
    const meteors = [];
    let butterfly = null;

    // 小山豬主角狀態
    const INITIAL_BOAR_X = 548;
    const boar = {
        x: INITIAL_BOAR_X,
        y: groundY(INITIAL_BOAR_X),
        scale: 0.86,
        facing: 1, // 1: 朝左（原始 SVG 方向）, -1: 朝右
        visualFacing: 1,
        state: 'idle', // 'idle' | 'walk' | 'trot' | 'dash' | 'eat' | 'sleep'
        targetX: INITIAL_BOAR_X,
        targetAcorn: null,
        returnEntrancePhase: null, // 'waiting' | 'walking' | null（手機版點擊右上角返回首頁時的進場序列）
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
        idleDecisionTimer: 4.5,
        inactivityTimer: 0,
        sleepBubbleTimer: 0,
        clickCombo: 0,
        clickComboTimer: 0,
        isPetting: false,
        lastPetX: 0,
        petHeartCooldown: 0
    };

    function getBoarSnoutWorld() {
        const dx = -41.4 * boar.facing * boar.scale;
        const dy = -33.4 * boar.scale;
        return {
            x: boar.x + dx,
            y: boar.y + boar.hopY + dy
        };
    }

    function wakeBoar(showPerk = false) {
        boar.inactivityTimer = 0;
        if (boar.state === 'sleep') {
            boar.state = 'idle';
            boar.vy = -85;
            if (showPerk) spawnBoarExpression('perk');
        } else if (showPerk) {
            spawnBoarExpression('perk');
        }
    }

    function directBoarTo(targetX, mode = 'trot', acornRef = null) {
        const clamped = Math.max(70, Math.min(1130, targetX));
        boar.targetX = clamped;
        boar.targetAcorn = acornRef;
        boar.state = mode;
        boar.gazeUpTimer = 0;
        const diff = clamped - boar.x;
        if (Math.abs(diff) > 2) {
            boar.facing = diff < 0 ? 1 : -1;
        }
    }

    // 表情與微特效生成（皆為極簡白色單線）
    function spawnBoarExpression(kind) {
        const headX = boar.x - 12 * boar.facing * boar.scale;
        const headY = boar.y + boar.hopY - 58 * boar.scale;

        if (kind === 'heart') {
            const g = createSvgEl('g', {
                'stroke-width': '2.0',
                opacity: '0.95'
            });
            g.appendChild(
                createSvgEl('path', {
                    d: 'M 0 3 C -2 -2, -8 -2, -8 2.5 C -8 6.5, -2 9.5, 0 12 C 2 9.5, 8 6.5, 8 2.5 C 8 -2, 2 -2, 0 3 Z'
                })
            );
            foregroundFxLayer.appendChild(g);
            particles.push({
                kind: 'float',
                el: g,
                x: headX + (Math.random() - 0.5) * 12,
                y: headY - 6,
                vx: (Math.random() - 0.5) * 10,
                vy: -26,
                age: 0,
                life: 1.05,
                scale: 0.78
            });
        } else if (kind === 'perk') {
            const g = createSvgEl('g', { 'stroke-width': '2.2' });
            g.appendChild(createSvgEl('path', { d: 'M -4 0 L -7 -9 M 3 -1 L 5 -11' }));
            foregroundFxLayer.appendChild(g);
            particles.push({
                kind: 'float',
                el: g,
                x: headX - 6 * boar.facing,
                y: headY - 4,
                vx: 0,
                vy: -14,
                age: 0,
                life: 0.55,
                scale: 1
            });
        } else if (kind === 'spark') {
            for (let i = -1; i <= 1; i++) {
                const ang = -Math.PI / 2 + i * 0.52;
                const g = createSvgEl('path', {
                    d: 'M 0 0 L 0 -7',
                    'stroke-width': '2.1'
                });
                foregroundFxLayer.appendChild(g);
                particles.push({
                    kind: 'ray',
                    el: g,
                    x: headX + Math.cos(ang) * 10,
                    y: headY + Math.sin(ang) * 10,
                    vx: Math.cos(ang) * 34,
                    vy: Math.sin(ang) * 34,
                    rot: (ang * 180) / Math.PI + 90,
                    age: 0,
                    life: 0.48
                });
            }
        } else if (kind === 'sleep') {
            const g = createSvgEl('circle', {
                cx: 0,
                cy: 0,
                r: 3.2,
                'stroke-width': '1.7'
            });
            foregroundFxLayer.appendChild(g);
            particles.push({
                kind: 'bubble',
                el: g,
                x: boar.x - 28 * boar.facing * boar.scale,
                y: headY + 6,
                vx: -boar.facing * 7,
                vy: -18,
                age: 0,
                life: 1.8,
                phase: Math.random() * 6
            });
        }
    }

    function spawnDust(x, y, dir) {
        const el = createSvgEl('path', {
            d: 'M -3 0 Q 0 -3.5 3.5 -1',
            'stroke-width': '1.9'
        });
        foregroundFxLayer.appendChild(el);
        particles.push({
            kind: 'dust',
            el,
            x,
            y: y - 2,
            vx: dir * (16 + Math.random() * 18),
            vy: -(10 + Math.random() * 14),
            age: 0,
            life: 0.45,
            scale: 0.8 + Math.random() * 0.45
        });
    }

    function spawnSpore(x, y, style = 'spore') {
        const el =
            style === 'leaf'
                ? createSvgEl('path', {
                      d: 'M -4 0 Q 0 -3.8 5 0 Q 0 3.2 -4 0 Z',
                      'stroke-width': '1.7'
                  })
                : createSvgEl('circle', {
                      cx: 0,
                      cy: 0,
                      r: style === 'seed' ? 1.5 : 1.7,
                      fill: '#FFFFFF',
                      stroke: 'none'
                  });
        foregroundFxLayer.appendChild(el);
        particles.push({
            kind: style,
            el,
            x,
            y,
            vx: (Math.random() - 0.5) * 18,
            vy: style === 'leaf' ? 22 + Math.random() * 12 : -(18 + Math.random() * 20),
            age: 0,
            life: style === 'leaf' ? 2.6 : 1.6 + Math.random() * 0.7,
            phase: Math.random() * Math.PI * 2
        });
    }

    function spawnRipple(x, y) {
        const el = createSvgEl('ellipse', {
            cx: x.toFixed(1),
            cy: (y + 1).toFixed(1),
            rx: 3,
            ry: 1.1,
            'stroke-width': '1.8'
        });
        groundFxLayer.appendChild(el);
        ripples.push({ el, age: 0, life: 0.65 });
    }

    // 生成橡實
    function spawnAcorn(x, startY, initialVx = 0, initialVy = 0) {
        if (acorns.length >= 6) {
            const oldest = acorns.shift();
            oldest.el.remove();
            if (boar.targetAcorn === oldest) boar.targetAcorn = null;
        }
        const clampedX = Math.max(48, Math.min(1152, x));
        const g = createSvgEl('g', { 'stroke-width': '1.9' });
        g.appendChild(
            createSvgEl('path', {
                d: 'M -4.2 -3.2 C -4.6 1.2, -2.2 4.8, 0 5.4 C 2.2 4.8, 4.6 1.2, 4.2 -3.2'
            })
        );
        g.appendChild(createSvgEl('path', { d: 'M -5.2 -3.2 Q 0 -6.8 5.2 -3.2' }));
        g.appendChild(createSvgEl('path', { d: 'M 0 -5.6 Q 1.2 -8.4 2.6 -9.2' }));
        acornsLayer.appendChild(g);

        const acorn = {
            el: g,
            x: clampedX,
            y: startY,
            vx: initialVx,
            vy: initialVy,
            rot: (Math.random() - 0.5) * 24,
            landed: false,
            eaten: false,
            scale: 1
        };
        acorns.push(acorn);

        wakeBoar(true);
        assignNearestAcorn();
    }

    function assignNearestAcorn() {
        if (boar.state === 'eat' || boar.returnEntrancePhase) return;
        let best = null;
        let bestDist = Infinity;
        for (const a of acorns) {
            if (a.eaten) continue;
            const d = Math.abs(a.x - boar.x);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        if (best) {
            const approachSide = boar.x >= best.x ? 1 : -1;
            const standOffset = 29 * boar.scale;
            directBoarTo(best.x + approachSide * standOffset, 'trot', best);
        }
    }

    // 生成流星
    function spawnMeteor(targetX, targetY) {
        const startX = Math.max(80, Math.min(1120, targetX - 90));
        const startY = Math.max(18, Math.min(115, targetY - 26));
        const dir = targetX > 600 ? -1 : 1;
        const line = createSvgEl('line', {
            'stroke-width': '1.9',
            'stroke-linecap': 'round'
        });
        meteorsGroup.appendChild(line);
        meteors.push({
            el: line,
            x: startX,
            y: startY,
            vx: dir * 320,
            vy: 105,
            age: 0,
            life: 0.65
        });

        if (boar.state === 'idle' || boar.state === 'walk') {
            boar.state = 'idle';
            boar.gazeUpTimer = 1.3;
        }
    }

    // 生成極簡蝴蝶
    function spawnButterfly(x, y) {
        if (butterfly) {
            butterfly.age = Math.min(butterfly.age, 1.0);
            butterfly.vy = -35;
            return;
        }
        const g = createSvgEl('g', { 'stroke-width': '1.8' });
        const wings = createSvgEl('path', {
            d: 'M 0 0 C -8 -9, -11 -1, -2 1 C -9 4, -6 10, 0 3 C 6 10, 9 4, 2 1 C 11 -1, 8 -9, 0 0 Z'
        });
        g.appendChild(wings);
        foregroundFxLayer.appendChild(g);

        const dir = boar.x < x ? -1 : 1;
        butterfly = {
            el: g,
            wings,
            x,
            y,
            baseY: y - 42,
            vx: dir * 56,
            vy: -30,
            age: 0,
            life: 5.6
        };

        wakeBoar(true);
    }

    // 互動事件綁定
    celestialProp.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        celestial.mode = (celestial.mode + 1) % 3;
        celestial.scale = 0.72;
        celestial.scaleVel = 6.5;
        renderCelestialVisual();

        if (celestial.mode === 1) {
            grassTufts.forEach((t) => {
                spawnSpore(t.x + (Math.random() - 0.5) * 20, t.y - 12, 'seed');
            });
        }
    });

    treeProp.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        treeState.vel += (treeState.angle >= 0 ? -1 : 1) * 55;
        for (let i = 0; i < 3; i++) {
            spawnSpore(
                TREE_X + (Math.random() - 0.5) * 44,
                groundY(TREE_X) - 72 - Math.random() * 26,
                'leaf'
            );
        }
        const dropOffset = (Math.random() > 0.42 ? 1 : -1) * (24 + Math.random() * 28);
        spawnAcorn(
            TREE_X + dropOffset,
            groundY(TREE_X) - 74,
            dropOffset * 0.45,
            -35
        );
    });

    stonesProp.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        pebbleState.vy = -125;
        for (let i = -1; i <= 1; i++) {
            const ang = -Math.PI / 2 + i * 0.6;
            const tick = createSvgEl('path', { d: 'M 0 0 L 0 -5', 'stroke-width': '1.8' });
            foregroundFxLayer.appendChild(tick);
            particles.push({
                kind: 'ray',
                el: tick,
                x: STONES_X + 36 + Math.cos(ang) * 8,
                y: groundY(STONES_X) - 14 + Math.sin(ang) * 8,
                vx: Math.cos(ang) * 24,
                vy: Math.sin(ang) * 24,
                rot: (ang * 180) / Math.PI + 90,
                age: 0,
                life: 0.35
            });
        }
        spawnButterfly(STONES_X + 10, groundY(STONES_X) - 18);
    });

    function triggerMushroomBounce(attractBoar = true) {
        mushroomState.vel = 15;
        for (let i = 0; i < 7; i++) {
            spawnSpore(
                MUSHROOM_X + (Math.random() - 0.5) * 34,
                groundY(MUSHROOM_X) - 24 - Math.random() * 14,
                'spore'
            );
        }
        if (attractBoar && boar.returnEntrancePhase !== 'waiting' && boar.returnEntrancePhase !== 'waiting-quiet') {
            wakeBoar();
            if (Math.abs(boar.x - MUSHROOM_X) < 72) {
                boar.facing = boar.x < MUSHROOM_X ? -1 : 1;
                boar.vy = -145;
                boar.vxJump = boar.x < MUSHROOM_X ? -55 : 55;
                boar.happyTimer = 1.0;
                const snout = getBoarSnoutWorld();
                spawnDust(snout.x, snout.y + 4, -boar.facing);
            } else if (boar.state !== 'eat') {
                directBoarTo(MUSHROOM_X - 44, 'trot');
            }
        }
    }

    mushroomProp.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        triggerMushroomBounce(true);
    });

    // 首頁互動區小山豬：短按跳躍／三連擊翻滾、拖曳撫摸冒愛心、長按（550ms，手機與電腦版皆可用）執行儲存並播放慶祝回饋動作
    const BOAR_LONG_PRESS_MS = 550;
    let boarPressTimer = null;
    let boarPressActive = false;
    let boarLongPressFired = false;
    let boarSavingInProgress = false;
    let boarDownClientX = 0;
    let boarDownClientY = 0;

    function clearBoarPressTimer() {
        if (boarPressTimer !== null) {
            clearTimeout(boarPressTimer);
            boarPressTimer = null;
        }
    }

    function performBoarTapJump() {
        boar.returnEntrancePhase = null;
        wakeBoar();
        boar.clickCombo += 1;
        boar.clickComboTimer = 0.75;
        boar.happyTimer = 1.35;
        boar.stretchX = 1.15;
        boar.stretchY = 0.84;

        if (boar.clickCombo >= 3) {
            boar.vy = -245;
            boar.spinTarget += 360 * boar.facing;
            boar.clickCombo = 0;
            spawnBoarExpression('heart');
            spawnBoarExpression('spark');
        } else {
            boar.vy = -185;
            spawnBoarExpression(boar.clickCombo === 2 ? 'heart' : 'spark');
        }
        spawnDust(boar.x - 10, boar.y, -1);
        spawnDust(boar.x + 10, boar.y, 1);
    }

    async function triggerInteractiveBoarSave() {
        if (boarSavingInProgress) return;
        const dashSection = document.getElementById('view-dashboard');
        if (dashSection && !dashSection.classList.contains('active')) return;
        if (typeof drillActive !== 'undefined' && drillActive) return;
        const acc = (typeof getActiveAccount === 'function') ? getActiveAccount() : null;
        if (!acc || typeof manualSyncAccount !== 'function') return;

        boarSavingInProgress = true;
        if (navigator.vibrate) navigator.vibrate(18);

        // 儲存回饋動作：歡快後空翻跳躍＋愛心與星芒迸發＋地面漣漪＋中段二次開心小跳
        boar.returnEntrancePhase = null;
        wakeBoar();
        boar.state = 'idle';
        boar.happyTimer = 2.5;
        boar.stretchX = 1.2;
        boar.stretchY = 0.8;
        boar.vy = -245;
        boar.spinTarget += 360 * boar.facing;
        spawnBoarExpression('heart');
        spawnBoarExpression('spark');
        spawnRipple(boar.x, boar.y);
        spawnDust(boar.x - 12, boar.y, -1);
        spawnDust(boar.x + 12, boar.y, 1);

        const midHopTimer = setTimeout(() => {
            if (!boarSavingInProgress) return;
            boar.happyTimer = Math.max(boar.happyTimer, 1.4);
            if (boar.hopY === 0 && boar.vy === 0) {
                boar.vy = -135;
                boar.stretchX = 1.12;
                boar.stretchY = 0.88;
            }
            spawnBoarExpression('heart');
        }, 900);

        try {
            await manualSyncAccount(acc.id);
            boar.happyTimer = Math.max(boar.happyTimer, 0.9);
            spawnBoarExpression('perk');
        } finally {
            clearTimeout(midHopTimer);
            boarSavingInProgress = false;
        }
    }

    svg.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });

    boarActor.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.stopPropagation();
        const pt = clientToSvg(e.clientX, e.clientY);
        boarPressActive = true;
        boarLongPressFired = false;
        boarDownClientX = e.clientX;
        boarDownClientY = e.clientY;
        boar.lastPetX = pt.x;
        boar.isPetting = false;

        // 按下瞬間微蹲蓄力回饋
        boar.stretchX = 1.09;
        boar.stretchY = 0.9;

        clearBoarPressTimer();
        boarPressTimer = setTimeout(() => {
            boarPressTimer = null;
            if (!boarPressActive) return;
            boarLongPressFired = true;
            boar.isPetting = false;
            triggerInteractiveBoarSave();
        }, BOAR_LONG_PRESS_MS);
    });

    let lastGroundClickTime = 0;
    let lastGroundClickX = -999;

    function clientToSvg(clientX, clientY) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const ctm = svg.getScreenCTM();
        return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 600, y: 200 };
    }

    svg.addEventListener('pointerdown', (e) => {
        if (boar.returnEntrancePhase === 'walking' || boar.returnEntrancePhase === 'walking-quiet') {
            boar.returnEntrancePhase = null;
        }
        const pt = clientToSvg(e.clientX, e.clientY);

        if (pt.y < 138) {
            spawnMeteor(pt.x, pt.y);
            return;
        }

        const now = performance.now();
        const isDouble = now - lastGroundClickTime < 320 && Math.abs(pt.x - lastGroundClickX) < 48;
        lastGroundClickTime = now;
        lastGroundClickX = pt.x;

        const gx = Math.max(46, Math.min(1154, pt.x));
        const gy = groundY(gx);
        spawnRipple(gx, gy);

        if (isDouble) {
            wakeBoar(true);
            boar.happyTimer = 1.1;
            directBoarTo(gx, 'dash', boar.targetAcorn);
        } else {
            const dropY = Math.min(gy - 22, Math.max(142, pt.y));
            spawnAcorn(gx, dropY, 0, -25);
        }
    });

    let prevPointerX = null;

    window.addEventListener('pointerup', () => {
        if (boarPressActive) {
            const shouldTapJump = !boarLongPressFired && boarPressTimer !== null;
            clearBoarPressTimer();
            boarPressActive = false;
            if (shouldTapJump) {
                performBoarTapJump();
            }
        }
        boar.isPetting = false;
    });

    window.addEventListener('pointercancel', () => {
        clearBoarPressTimer();
        boarPressActive = false;
        boar.isPetting = false;
    });

    window.addEventListener('pointermove', (e) => {
        if (!boarPressActive || boarPressTimer === null) return;
        if (Math.hypot(e.clientX - boarDownClientX, e.clientY - boarDownClientY) > 12) {
            clearBoarPressTimer();
            boar.isPetting = true;
        }
    });

    svg.addEventListener('pointermove', (e) => {
        const pt = clientToSvg(e.clientX, e.clientY);
        if (prevPointerX !== null) {
            const vx = pt.x - prevPointerX;

            for (const tuft of grassTufts) {
                if (Math.abs(pt.x - tuft.x) < 24 && Math.abs(pt.y - (tuft.y - 12)) < 24) {
                    tuft.bendVel += Math.max(-90, Math.min(90, vx * 7));
                }
            }

            const treeTopY = groundY(TREE_X) - 84;
            if (Math.hypot(pt.x - TREE_X, pt.y - treeTopY) < 38) {
                treeState.vel += Math.max(-30, Math.min(30, vx * 1.4));
            }

            if (boar.isPetting || (e.buttons === 1 && Math.hypot(pt.x - boar.x, pt.y - (boar.y - 28)) < 42)) {
                const rub = Math.abs(pt.x - boar.lastPetX);
                if (rub > 6) {
                    boar.lastPetX = pt.x;
                    boar.happyTimer = Math.max(boar.happyTimer, 0.9);
                    boar.stretchX = 1.07;
                    boar.stretchY = 0.94;
                    if (boar.petHeartCooldown <= 0) {
                        spawnBoarExpression('heart');
                        boar.petHeartCooldown = 0.45;
                    }
                }
            }
        }
        prevPointerX = pt.x;
    });

    // 主動畫迴圈（支援設定開關暫停／恢復）
    buildGround();
    let lastTime = performance.now();
    let rafId = null;
    let isRunning = true;

    function tick(now) {
        if (!isRunning) {
            rafId = null;
            return;
        }
        const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;
        const t = now * 0.001;

        const starTargetBase = celestial.mode === 2 ? 0.06 : 0.52;
        for (const s of stars) {
            const op = starTargetBase + (celestial.mode === 2 ? 0.03 : 0.32) * Math.sin(t * 2.1 + s.phase);
            s.el.setAttribute('opacity', Math.max(0, op).toFixed(2));
        }

        const cForce = (1 - celestial.scale) * 140;
        celestial.scaleVel = (celestial.scaleVel + cForce * dt) * Math.exp(-9 * dt);
        celestial.scale += celestial.scaleVel * dt;
        if (celestial.mode === 2) {
            celestial.rot = (celestial.rot + dt * 12) % 360;
        } else {
            celestial.rot = Math.sin(t * 0.9) * 4;
        }
        celestialVisual.setAttribute(
            'transform',
            `scale(${celestial.scale.toFixed(3)}) rotate(${celestial.rot.toFixed(2)})`
        );

        const treeWind = Math.sin(t * 1.15) * 1.1;
        treeState.vel += (-treeState.angle * 48) * dt;
        treeState.vel *= Math.exp(-4.2 * dt);
        treeState.angle += treeState.vel * dt;
        treeSwayGroup.setAttribute('transform', `rotate(${(treeState.angle + treeWind).toFixed(2)})`);

        if (pebbleState.y < 0 || pebbleState.vy !== 0) {
            pebbleState.vy += 580 * dt;
            pebbleState.y += pebbleState.vy * dt;
            pebbleState.rot = pebbleState.y * 0.45;
            if (pebbleState.y >= 0) {
                if (pebbleState.vy > 45) {
                    pebbleState.y = 0;
                    pebbleState.vy = -pebbleState.vy * 0.32;
                } else {
                    pebbleState.y = 0;
                    pebbleState.vy = 0;
                    pebbleState.rot = 0;
                }
            }
            stonePebble.setAttribute(
                'transform',
                `translate(0, ${pebbleState.y.toFixed(2)}) rotate(${pebbleState.rot.toFixed(2)}, 36, -6)`
            );
        }

        if (Math.abs(mushroomState.squash) > 0.001 || Math.abs(mushroomState.vel) > 0.001) {
            mushroomState.vel += (-mushroomState.squash * 210) * dt;
            mushroomState.vel *= Math.exp(-6.5 * dt);
            mushroomState.squash += mushroomState.vel * dt;
            const sx = 1 + mushroomState.squash * 0.24;
            const sy = Math.max(0.65, 1 - mushroomState.squash * 0.28);
            mushroomBounceGroup.setAttribute('transform', `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
        }

        for (const tuft of grassTufts) {
            if (Math.abs(boar.x - tuft.x) < 24 && Math.abs(boar.hopY) < 12) {
                const pushDir = boar.x < tuft.x ? 1 : -1;
                const speedFactor = boar.state === 'dash' ? 55 : boar.state === 'trot' ? 36 : boar.state === 'walk' ? 20 : 0;
                tuft.bendVel += pushDir * speedFactor * dt * 14;
            }
            tuft.bendVel += (-tuft.bend * 85) * dt;
            tuft.bendVel *= Math.exp(-5.5 * dt);
            tuft.bend = Math.max(-16, Math.min(16, tuft.bend + tuft.bendVel * dt));
            const breeze = Math.sin(t * 1.8 + tuft.x * 0.02) * 1.6;
            updateGrassBlades(tuft, breeze);
        }

        for (let i = acorns.length - 1; i >= 0; i--) {
            const a = acorns[i];
            const gy = groundY(a.x) - 5.2;
            if (!a.landed) {
                a.vy += 520 * dt;
                a.x = Math.max(44, Math.min(1156, a.x + a.vx * dt));
                a.y += a.vy * dt;
                a.rot += a.vx * 1.2 * dt;
                if (a.y >= gy) {
                    a.y = gy;
                    if (Math.abs(a.vy) > 55) {
                        a.vy = -a.vy * 0.36;
                        a.vx *= 0.55;
                    } else {
                        a.vy = 0;
                        a.vx = 0;
                        a.landed = true;
                    }
                }
            }
            a.el.setAttribute(
                'transform',
                `translate(${a.x.toFixed(2)}, ${a.y.toFixed(2)}) rotate(${a.rot.toFixed(1)}) scale(${a.scale.toFixed(3)})`
            );
        }

        if (butterfly) {
            butterfly.age += dt;
            const p = butterfly.age / butterfly.life;
            if (p >= 1) {
                butterfly.el.remove();
                butterfly = null;
            } else {
                butterfly.x += butterfly.vx * dt;
                if (butterfly.x < 110 || butterfly.x > 1090) butterfly.vx *= -1;
                const climb = p > 0.72 ? (p - 0.72) * -140 : 0;
                butterfly.y = butterfly.baseY + Math.sin(butterfly.age * 4.8) * 14 + climb;
                const flap = 0.25 + 0.75 * Math.abs(Math.sin(butterfly.age * 22));
                const op = p > 0.8 ? (1 - p) / 0.2 : 0.92;
                butterfly.wings.setAttribute('transform', `scale(${flap.toFixed(2)}, 1)`);
                butterfly.el.setAttribute('opacity', op.toFixed(2));
                butterfly.el.setAttribute('transform', `translate(${butterfly.x.toFixed(2)}, ${butterfly.y.toFixed(2)})`);

                if (!boar.returnEntrancePhase && acorns.length === 0 && boar.state !== 'eat' && p < 0.72) {
                    if (Math.abs(butterfly.x - boar.x) > 26) {
                        directBoarTo(butterfly.x, 'trot');
                    } else if (boar.hopY === 0 && boar.vy === 0 && Math.random() < dt * 2.2) {
                        boar.vy = -145;
                        boar.happyTimer = 0.7;
                    }
                }
            }
        }

        if (boar.clickComboTimer > 0) {
            boar.clickComboTimer -= dt;
            if (boar.clickComboTimer <= 0) boar.clickCombo = 0;
        }
        if (boar.happyTimer > 0) boar.happyTimer -= dt;
        if (boar.gazeUpTimer > 0) boar.gazeUpTimer -= dt;
        if (boar.petHeartCooldown > 0) boar.petHeartCooldown -= dt;

        boar.stretchX += (1 - boar.stretchX) * Math.min(1, dt * 12);
        boar.stretchY += (1 - boar.stretchY) * Math.min(1, dt * 12);

        if (boar.hopY < 0 || boar.vy !== 0) {
            boar.vy += 640 * dt;
            boar.hopY += boar.vy * dt;
            if (boar.vxJump !== 0) {
                boar.x = Math.max(55, Math.min(1145, boar.x + boar.vxJump * dt));
            }
            if (boar.hopY >= 0) {
                boar.hopY = 0;
                boar.vy = 0;
                boar.vxJump = 0;
                boar.stretchX = 1.14;
                boar.stretchY = 0.86;
                spawnDust(boar.x, groundY(boar.x), -boar.facing);
            }
        }

        if (Math.abs(boar.spinTarget - boar.spinAngle) > 0.5) {
            boar.spinAngle += (boar.spinTarget - boar.spinAngle) * Math.min(1, dt * 11);
        } else {
            boar.spinAngle = 0;
            boar.spinTarget = 0;
        }

        let gaitBounceY = 0;
        let gaitTilt = 0;

        if (boar.returnEntrancePhase === 'waiting' || boar.returnEntrancePhase === 'waiting-quiet') {
            boar.inactivityTimer = 0;
            boar.x = 1275;
            boar.facing = 1;
            boar.visualFacing = 1;
        } else if (boar.state === 'walk' || boar.state === 'trot' || boar.state === 'dash') {
            boar.inactivityTimer = 0;
            const isHappyEntranceWalk = boar.returnEntrancePhase === 'walking';
            const isQuietEntranceWalk = boar.returnEntrancePhase === 'walking-quiet';
            const isEntranceWalk = isHappyEntranceWalk || isQuietEntranceWalk;
            const speed = isHappyEntranceWalk
                ? 310
                : isQuietEntranceWalk
                ? 250
                : (boar.state === 'dash' ? 265 : boar.state === 'trot' ? 172 : 84);
            const freq = isHappyEntranceWalk
                ? 16.5
                : isQuietEntranceWalk
                ? 12.5
                : (boar.state === 'dash' ? 19 : boar.state === 'trot' ? 14.5 : 9.5);
            const amp = isHappyEntranceWalk
                ? 6.8
                : isQuietEntranceWalk
                ? 4.2
                : (boar.state === 'dash' ? 9.5 : boar.state === 'trot' ? 6.2 : 3.2);

            if (!isEntranceWalk && boar.targetAcorn && !boar.targetAcorn.eaten) {
                const side = boar.x >= boar.targetAcorn.x ? 1 : -1;
                boar.targetX = Math.max(66, Math.min(1134, boar.targetAcorn.x + side * 29 * boar.scale));
            }

            const diff = boar.targetX - boar.x;
            if (Math.abs(diff) <= speed * dt + 1.5) {
                boar.x = boar.targetX;
                boar.gaitPhase = 0;

                if (isQuietEntranceWalk) {
                    boar.returnEntrancePhase = null;
                    boar.facing = 1;
                    boar.happyTimer = 0;
                    boar.state = 'idle';
                    boar.idleDecisionTimer = 4.0 + Math.random() * 3.5;
                } else if (isHappyEntranceWalk) {
                    boar.returnEntrancePhase = null;
                    boar.facing = 1;
                    const waitingAcorn = (boar.targetAcorn && !boar.targetAcorn.eaten)
                        ? boar.targetAcorn
                        : acorns.find(a => !a.eaten) || null;
                    if (waitingAcorn) {
                        boar.targetAcorn = waitingAcorn;
                        boar.facing = waitingAcorn.x < boar.x ? 1 : -1;
                        if (waitingAcorn.landed) {
                            boar.state = 'eat';
                            boar.eatTimer = 0.85;
                            boar.happyTimer = 1.1;
                        } else {
                            boar.state = 'idle';
                            boar.gazeUpTimer = 0.25;
                        }
                    } else {
                        boar.state = 'idle';
                        boar.idleDecisionTimer = 4.0 + Math.random() * 3.5;
                    }
                } else if (boar.targetAcorn && !boar.targetAcorn.eaten) {
                    boar.facing = boar.targetAcorn.x < boar.x ? 1 : -1;
                    if (boar.targetAcorn.landed) {
                        boar.state = 'eat';
                        boar.eatTimer = 0.85;
                        boar.happyTimer = 1.1;
                    } else {
                        // 果實尚在落下中：小山豬先在原地仰頭等待果實落地，再低頭享用
                        boar.gazeUpTimer = Math.max(boar.gazeUpTimer, 0.2);
                    }
                } else {
                    boar.state = 'idle';
                    boar.idleDecisionTimer = 3.5 + Math.random() * 4.0;
                    if (Math.abs(boar.x - (MUSHROOM_X - 44)) < 12) {
                        triggerMushroomBounce(false);
                    }
                }
            } else {
                const dir = Math.sign(diff);
                boar.facing = dir < 0 ? 1 : -1;
                boar.x += dir * speed * dt;

                const prevSin = Math.sin(boar.gaitPhase);
                boar.gaitPhase += freq * dt;
                const currSin = Math.sin(boar.gaitPhase);
                gaitBounceY = -Math.abs(currSin) * amp;
                const tiltFactor = isQuietEntranceWalk ? 2.2 : (boar.state === 'walk' ? 2.0 : 3.8);
                gaitTilt = Math.cos(boar.gaitPhase) * tiltFactor * boar.facing;

                if (!isQuietEntranceWalk && boar.state !== 'walk' && boar.hopY === 0 && prevSin * currSin <= 0 && boar.x <= 1190) {
                    spawnDust(boar.x + boar.facing * 18, groundY(boar.x), boar.facing);
                }
            }
        } else if (boar.state === 'eat') {
            boar.inactivityTimer = 0;
            boar.eatTimer -= dt;
            gaitTilt = -Math.abs(Math.sin(boar.eatTimer * 15)) * 11 * boar.facing;

            if (boar.targetAcorn) {
                boar.targetAcorn.scale = Math.max(0.05, boar.eatTimer / 0.85);
            }

            if (boar.eatTimer <= 0) {
                if (boar.targetAcorn) {
                    boar.targetAcorn.eaten = true;
                    boar.targetAcorn.el.remove();
                    const idx = acorns.indexOf(boar.targetAcorn);
                    if (idx !== -1) acorns.splice(idx, 1);
                    boar.targetAcorn = null;
                }
                boar.state = 'idle';
                boar.vy = -95;
                spawnBoarExpression('heart');

                if (acorns.length > 0) {
                    assignNearestAcorn();
                } else {
                    boar.idleDecisionTimer = 4.0 + Math.random() * 3.5;
                }
            }
        } else if (boar.state === 'sleep') {
            boar.sleepBubbleTimer -= dt;
            if (boar.sleepBubbleTimer <= 0) {
                spawnBoarExpression('sleep');
                boar.sleepBubbleTimer = 1.9;
            }
        } else {
            if (acorns.length > 0) {
                assignNearestAcorn();
            } else {
                boar.inactivityTimer += dt;
                if (boar.inactivityTimer > 22) {
                    boar.state = 'sleep';
                    boar.sleepBubbleTimer = 0.4;
                } else {
                    boar.idleDecisionTimer -= dt;
                    if (boar.idleDecisionTimer <= 0 && boar.gazeUpTimer <= 0) {
                        const wanderX = Math.max(120, Math.min(1080, boar.x + (Math.random() - 0.5) * 260));
                        if (Math.abs(wanderX - boar.x) > 45) {
                            directBoarTo(wanderX, 'walk');
                        } else {
                            boar.idleDecisionTimer = 3.5 + Math.random() * 3.5;
                        }
                    }
                }
            }

            boar.sniffTimer -= dt;
            if (boar.sniffTimer <= 0) {
                boar.sniffPhase = 0.55;
                boar.sniffTimer = 3.6 + Math.random() * 4.0;
            }
            if (boar.sniffPhase > 0) {
                boar.sniffPhase = Math.max(0, boar.sniffPhase - dt);
                gaitTilt += -Math.sin(boar.sniffPhase * 24) * 4.2 * boar.facing;
            }

            if (boar.gazeUpTimer > 0) {
                gaitTilt += 9.5 * boar.facing;
            }
        }

        boar.blinkTimer -= dt;
        if (boar.blinkTimer <= 0) {
            boar.blinkDuration = 0.13;
            boar.blinkTimer = 2.6 + Math.random() * 3.4;
        }
        if (boar.blinkDuration > 0) boar.blinkDuration -= dt;

        const showHappyEye = boar.happyTimer > 0 || boar.state === 'sleep';
        if (showHappyEye) {
            eyeCircle.style.display = 'none';
            eyeHappy.style.display = 'block';
        } else {
            eyeHappy.style.display = 'none';
            eyeCircle.style.display = 'block';
            const blinkScaleY = boar.blinkDuration > 0 ? 0.15 : 1;
            eyeCircle.setAttribute(
                'transform',
                `translate(36.5, 43) scale(1, ${blinkScaleY}) translate(-36.5, -43)`
            );
        }

        boar.visualFacing += (boar.facing - boar.visualFacing) * Math.min(1, dt * 15);
        const safeFacing =
            Math.abs(boar.visualFacing) < 0.08
                ? 0.08 * (boar.facing >= 0 ? 1 : -1)
                : boar.visualFacing;

        const breathRate = boar.state === 'sleep' ? 1.6 : 2.8;
        const breathAmt = boar.state === 'idle' || boar.state === 'sleep' ? 0.022 : 0.008;
        const breathY = 1 + Math.sin(t * breathRate) * breathAmt;
        const breathX = 1 - Math.sin(t * breathRate) * (breathAmt * 0.6);

        const clampedGroundX = Math.max(0, Math.min(1200, boar.x));
        boar.y = groundY(clampedGroundX);
        const totalY = boar.y + boar.hopY + gaitBounceY;
        const slopeTilt = groundSlopeDeg(clampedGroundX) * 0.65;
        const totalTilt = slopeTilt + gaitTilt + boar.spinAngle;
        const finalSX = safeFacing * boar.scale * boar.stretchX * breathX;
        const finalSY = boar.scale * boar.stretchY * breathY;

        const boarTransform =
            `translate(${boar.x.toFixed(2)}, ${totalY.toFixed(2)}) ` +
            `rotate(${totalTilt.toFixed(2)}) ` +
            `scale(${finalSX.toFixed(4)}, ${finalSY.toFixed(4)}) ` +
            `translate(-52, -84.2)`;

        boarActor.setAttribute('transform', boarTransform);
        boarMaskGroup.setAttribute('transform', boarTransform);

        for (let i = ripples.length - 1; i >= 0; i--) {
            const rp = ripples[i];
            rp.age += dt;
            const p = rp.age / rp.life;
            if (p >= 1) {
                rp.el.remove();
                ripples.splice(i, 1);
            } else {
                const ease = 1 - Math.pow(1 - p, 2);
                rp.el.setAttribute('rx', (3 + ease * 21).toFixed(2));
                rp.el.setAttribute('ry', (1 + ease * 4.5).toFixed(2));
                rp.el.setAttribute('opacity', ((1 - p) * 0.72).toFixed(2));
            }
        }

        for (let i = meteors.length - 1; i >= 0; i--) {
            const m = meteors[i];
            m.age += dt;
            const p = m.age / m.life;
            if (p >= 1) {
                m.el.remove();
                meteors.splice(i, 1);
            } else {
                m.x += m.vx * dt;
                m.y += m.vy * dt;
                const tail = 36 * Math.sin(p * Math.PI);
                const len = Math.hypot(m.vx, m.vy) || 1;
                const tx = m.x - (m.vx / len) * tail;
                const ty = m.y - (m.vy / len) * tail;
                m.el.setAttribute('x1', tx.toFixed(1));
                m.el.setAttribute('y1', ty.toFixed(1));
                m.el.setAttribute('x2', m.x.toFixed(1));
                m.el.setAttribute('y2', m.y.toFixed(1));
                m.el.setAttribute('opacity', (Math.sin(p * Math.PI) * 0.92).toFixed(2));
            }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const ptc = particles[i];
            ptc.age += dt;
            const p = ptc.age / ptc.life;
            if (p >= 1) {
                ptc.el.remove();
                particles.splice(i, 1);
                continue;
            }

            if (ptc.kind === 'leaf') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 4.2 + ptc.phase) * 26) * dt;
                const gy = groundY(ptc.x) - 2;
                if (ptc.y < gy) {
                    ptc.y += ptc.vy * dt;
                }
                const rot = Math.sin(ptc.age * 4.2 + ptc.phase) * 32;
                const op = p > 0.75 ? ((1 - p) / 0.25) * 0.85 : 0.85;
                ptc.el.setAttribute('transform', `translate(${ptc.x.toFixed(2)}, ${ptc.y.toFixed(2)}) rotate(${rot.toFixed(1)})`);
                ptc.el.setAttribute('opacity', op.toFixed(2));
            } else if (ptc.kind === 'spore' || ptc.kind === 'seed') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 3.5 + ptc.phase) * 14) * dt;
                ptc.y += ptc.vy * dt;
                const op = Math.sin(p * Math.PI) * 0.88;
                ptc.el.setAttribute('transform', `translate(${ptc.x.toFixed(2)}, ${ptc.y.toFixed(2)})`);
                ptc.el.setAttribute('opacity', op.toFixed(2));
            } else if (ptc.kind === 'bubble') {
                ptc.x += (ptc.vx + Math.sin(ptc.age * 3 + ptc.phase) * 8) * dt;
                ptc.y += ptc.vy * dt;
                const sc = 0.55 + p * 0.65;
                const op = p > 0.75 ? ((1 - p) / 0.25) * 0.75 : 0.75;
                ptc.el.setAttribute('transform', `translate(${ptc.x.toFixed(2)}, ${ptc.y.toFixed(2)}) scale(${sc.toFixed(2)})`);
                ptc.el.setAttribute('opacity', op.toFixed(2));
            } else if (ptc.kind === 'ray') {
                ptc.x += ptc.vx * dt;
                ptc.y += ptc.vy * dt;
                ptc.el.setAttribute('transform', `translate(${ptc.x.toFixed(2)}, ${ptc.y.toFixed(2)}) rotate(${ptc.rot.toFixed(1)})`);
                ptc.el.setAttribute('opacity', (1 - p).toFixed(2));
            } else {
                ptc.x += ptc.vx * dt;
                ptc.y += ptc.vy * dt;
                const sc = ptc.scale || 1;
                ptc.el.setAttribute('transform', `translate(${ptc.x.toFixed(2)}, ${ptc.y.toFixed(2)}) scale(${sc.toFixed(2)})`);
                ptc.el.setAttribute('opacity', ((1 - p) * 0.92).toFixed(2));
            }
        }

        rafId = requestAnimationFrame(tick);
    }

    function setRunning(enabled) {
        const next = !!enabled;
        if (next === isRunning && (next ? rafId !== null : rafId === null)) return;
        isRunning = next;
        if (isRunning) {
            lastTime = performance.now();
            if (rafId === null) rafId = requestAnimationFrame(tick);
        } else if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    // 手機版點擊右上角小山豬返回首頁時：返回首頁當下立即在初始位置落下一顆果實，待右上角小山豬走出畫面後自右側走回初始位置享用
    function prepareReturnEntrance() {
        if (document.body.classList.contains('hide-boar-scene')) return;
        setRunning(true);
        boar.returnEntrancePhase = 'waiting';
        boar.state = 'idle';
        boar.x = 1275;
        boar.y = groundY(1200);
        boar.hopY = 0;
        boar.vy = 0;
        boar.vxJump = 0;
        boar.facing = 1;
        boar.visualFacing = 1;
        boar.targetX = INITIAL_BOAR_X;
        boar.targetAcorn = null;
        const offTransform = `translate(1275, ${boar.y.toFixed(2)}) scale(${boar.scale.toFixed(4)}, ${boar.scale.toFixed(4)}) translate(-52, -84.2)`;
        boarActor.setAttribute('transform', offTransform);
        boarMaskGroup.setAttribute('transform', offTransform);

        // 返回首頁時立即在初始位置落下一顆果實（橡實）
        const acornDropX = INITIAL_BOAR_X - 29 * boar.scale;
        spawnAcorn(acornDropX, 22, 0, 0);
        boar.targetAcorn = acorns[acorns.length - 1] || null;
    }

    function startReturnEntrance() {
        if (document.body.classList.contains('hide-boar-scene')) return;
        setRunning(true);
        const waitingAcorn = (boar.targetAcorn && !boar.targetAcorn.eaten)
            ? boar.targetAcorn
            : acorns.find(a => !a.eaten) || null;
        boar.returnEntrancePhase = 'walking';
        boar.x = 1255;
        boar.y = groundY(1200);
        boar.hopY = 0;
        boar.vy = 0;
        boar.vxJump = 0;
        boar.facing = 1;
        boar.visualFacing = 1;
        boar.targetX = INITIAL_BOAR_X;
        boar.targetAcorn = waitingAcorn;
        boar.state = 'trot';
        boar.gaitPhase = 0;
        boar.happyTimer = 0.85;
    }

    // 直接透過選單切回首頁時：先移至畫面右側外待命（無掉落果實、無特殊互動效果），待右上角小山豬退場後平靜走到初始位置
    function prepareQuietReturnEntrance() {
        if (document.body.classList.contains('hide-boar-scene')) return;
        setRunning(true);
        boar.returnEntrancePhase = 'waiting-quiet';
        boar.state = 'idle';
        boar.x = 1275;
        boar.y = groundY(1200);
        boar.hopY = 0;
        boar.vy = 0;
        boar.vxJump = 0;
        boar.spinAngle = 0;
        boar.spinTarget = 0;
        boar.stretchX = 1;
        boar.stretchY = 1;
        boar.happyTimer = 0;
        boar.gazeUpTimer = 0;
        boar.sniffPhase = 0;
        boar.facing = 1;
        boar.visualFacing = 1;
        boar.targetX = INITIAL_BOAR_X;
        boar.targetAcorn = null;
        eyeHappy.style.display = 'none';
        eyeCircle.style.display = 'block';
        const offTransform = `translate(1275, ${boar.y.toFixed(2)}) scale(${boar.scale.toFixed(4)}, ${boar.scale.toFixed(4)}) translate(-52, -84.2)`;
        boarActor.setAttribute('transform', offTransform);
        boarMaskGroup.setAttribute('transform', offTransform);
    }

    function startQuietReturnEntrance() {
        if (document.body.classList.contains('hide-boar-scene')) return;
        setRunning(true);
        boar.returnEntrancePhase = 'walking-quiet';
        boar.x = 1255;
        boar.y = groundY(1200);
        boar.hopY = 0;
        boar.vy = 0;
        boar.vxJump = 0;
        boar.spinAngle = 0;
        boar.spinTarget = 0;
        boar.stretchX = 1;
        boar.stretchY = 1;
        boar.facing = 1;
        boar.visualFacing = 1;
        boar.targetX = INITIAL_BOAR_X;
        boar.targetAcorn = null;
        boar.state = 'walk';
        boar.gaitPhase = 0;
        boar.happyTimer = 0;
    }

    function cancelReturnEntrance() {
        if (!boar.returnEntrancePhase) return;
        boar.returnEntrancePhase = null;
        boar.x = INITIAL_BOAR_X;
        boar.y = groundY(INITIAL_BOAR_X);
        boar.targetX = INITIAL_BOAR_X;
        boar.facing = 1;
        boar.visualFacing = 1;
        boar.happyTimer = 0;
        boar.state = 'idle';
    }

    function getStateSnapshot() {
        return {
            x: boar.x,
            targetX: boar.targetX,
            state: boar.state,
            returnEntrancePhase: boar.returnEntrancePhase,
            happyTimer: boar.happyTimer,
            acornCount: acorns.length
        };
    }

    window.BoarScene = {
        setRunning,
        prepareReturnEntrance,
        startReturnEntrance,
        prepareQuietReturnEntrance,
        startQuietReturnEntrance,
        cancelReturnEntrance,
        getStateSnapshot
    };
    rafId = requestAnimationFrame(tick);
})();
