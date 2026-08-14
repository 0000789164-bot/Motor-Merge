/* Motor Merge v0.1
 * Core gameplay is intentionally kept small so multiplayer, progression and art can be added later.
 */
(() => {
  'use strict';

  const { Engine, Render, Runner, Bodies, Body, Composite, Events } = Matter;

  const CONFIG = {
    width: 500,
    height: 700,
    timeLimit: 120,
    gravity: 1.15,
    spawnDelay: 650,
    dangerY: 112,
    maxSpawnLevel: 2,
    dropZoneWidth: 300,
    dropZoneY: 78,
    storageKey: 'motor-merge-best-v01'
  };

  const PIECES = [
    { name: 'Parafuso', radius: 15, color: '#b7c0c5', emoji: '🔩', points: 10 },
    { name: 'Porca', radius: 22, color: '#929ca2', emoji: '⚙️', points: 20 },
    { name: 'Vela', radius: 30, color: '#e4e7e8', emoji: '🔌', points: 35 },
    { name: 'Válvula', radius: 40, color: '#727d83', emoji: '🔧', points: 55 },
    { name: 'Pistão', radius: 52, color: '#c7782c', emoji: '🛠️', points: 80 },
    { name: 'Biela', radius: 66, color: '#b85f27', emoji: '🔗', points: 110 },
    { name: 'Virabrequim', radius: 82, color: '#a66b2a', emoji: '⚙️', points: 150 },
    { name: 'Cabeçote', radius: 102, color: '#397d75', emoji: '🏭', points: 200 },
    { name: 'Cárter', radius: 125, color: '#346c91', emoji: '🧰', points: 270 },
    { name: 'Bloco do Motor', radius: 150, color: '#303940', emoji: '🧱', points: 400 }
  ];

  const ui = {
    gameContainer: document.getElementById('gameContainer'),
    gameShell: document.getElementById('gameShell'),
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    timer: document.getElementById('timer'),
    nextPreview: document.getElementById('nextPreview'),
    pieceName: document.getElementById('pieceName'),
    startOverlay: document.getElementById('startOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    gameOverOverlay: document.getElementById('gameOverOverlay'),
    resultEyebrow: document.getElementById('resultEyebrow'),
    resultTitle: document.getElementById('resultTitle'),
    resultMessage: document.getElementById('resultMessage'),
    finalScore: document.getElementById('finalScore'),
    startButton: document.getElementById('startButton'),
    pauseButton: document.getElementById('pauseButton'),
    resumeButton: document.getElementById('resumeButton'),
    restartButton: document.getElementById('restartButton')
  };

  let engine;
  let render;
  let runner;
  let activePiece = null;
  let nextLevel = 0;
  let score = 0;
  let timeLeft = CONFIG.timeLimit;
  let timerId = null;
  let spawnTimeout = null;
  let state = 'menu';
  let lastPointerX = CONFIG.width / 2;
  let mergeLock = new WeakSet();

  function bestScore() { return Number(localStorage.getItem(CONFIG.storageKey) || 0); }
  function setBest(value) { if (value > bestScore()) localStorage.setItem(CONFIG.storageKey, String(value)); }

  function updateUI() {
    ui.score.textContent = score.toLocaleString('pt-BR');
    ui.best.textContent = bestScore().toLocaleString('pt-BR');
    ui.timer.textContent = String(Math.max(0, timeLeft));
    if (activePiece) ui.pieceName.textContent = PIECES[activePiece.level].name;
    ui.nextPreview.textContent = PIECES[nextLevel].emoji;
  }

  function createEngine() {
    // Sleeping is disabled on purpose in v0.1. A piece that touches another
    // piece near the mouth must always continue responding to gravity.
    engine = Engine.create({ enableSleeping: false });
    engine.gravity.y = CONFIG.gravity;

    render = Render.create({
      element: ui.gameContainer,
      engine,
      options: {
        width: CONFIG.width,
        height: CONFIG.height,
        wireframes: false,
        background: '#20272c',
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2)
      }
    });

    const wall = { isStatic: true, render: { fillStyle: '#111518' } };
    Composite.add(engine.world, [
      Bodies.rectangle(CONFIG.width / 2, CONFIG.height + 25, CONFIG.width, 50, wall),
      Bodies.rectangle(-25, CONFIG.height / 2, 50, CONFIG.height, wall),
      Bodies.rectangle(CONFIG.width + 25, CONFIG.height / 2, 50, CONFIG.height, wall)
    ]);

    Events.on(engine, 'beforeUpdate', preventTopStuck);
    Events.on(engine, 'collisionStart', handleCollisions);
    Events.on(render, 'afterRender', drawPieces);
    Render.run(render);
    runner = Runner.create();
    Runner.run(runner, engine);
  }

  function resetWorld() {
    if (runner) Runner.stop(runner);
    if (render) Render.stop(render);
    if (engine) Engine.clear(engine);
    if (render?.canvas) render.canvas.remove();
    ui.gameContainer.innerHTML = '';
    mergeLock = new WeakSet();
    createEngine();
  }

  function createPiece(x, y, level, controllable = false) {
    const info = PIECES[level];
    const piece = Bodies.circle(x, y, info.radius, {
      label: 'piece',
      restitution: 0.12,
      friction: 0.55,
      frictionStatic: 0.9,
      density: 0.045,
      sleepThreshold: Infinity,
      isStatic: controllable,
      render: { fillStyle: info.color, strokeStyle: '#101416', lineWidth: 2 }
    });
    piece.level = level;
    piece.controllable = controllable;
    Composite.add(engine.world, piece);
    return piece;
  }

  function randomSpawnLevel() {
    const roll = Math.random();
    if (roll < 0.58) return 0;
    if (roll < 0.91) return 1;
    return Math.min(CONFIG.maxSpawnLevel, 2);
  }

  // A peça só pode ser posicionada dentro da faixa central de queda.
  // A margem é recalculada pelo raio para que peças maiores nunca encostem
  // nas paredes laterais no momento do lançamento.
  function getDropBounds(level) {
    const radius = PIECES[level].radius;
    const zoneLeft = (CONFIG.width - CONFIG.dropZoneWidth) / 2;
    const zoneRight = (CONFIG.width + CONFIG.dropZoneWidth) / 2;
    return {
      min: Math.max(radius + 4, zoneLeft + radius),
      max: Math.min(CONFIG.width - radius - 4, zoneRight - radius)
    };
  }

  function getDropX(level) {
    const bounds = getDropBounds(level);
    return clamp(lastPointerX, bounds.min, bounds.max);
  }

  function spawnPiece() {
    if (state !== 'playing' || activePiece) return;
    const level = nextLevel;
    nextLevel = randomSpawnLevel();
    activePiece = createPiece(getDropX(level), CONFIG.dropZoneY, level, true);
    updateUI();
  }

  function dropPiece() {
    if (state !== 'playing' || !activePiece) return;

    // Explicitly wake and push the released body downward. This prevents the
    // exact bug seen at the top of the jar where a released piece could remain
    // visually parked in the spawn area.
    Body.setStatic(activePiece, false);
    activePiece.controllable = false;
    activePiece.isDropZonePiece = true;
    activePiece.isSleeping = false;
    Body.setVelocity(activePiece, { x: 0, y: 2.5 });
    Body.setAngularVelocity(activePiece, 0);

    activePiece = null;
    updateUI();
    spawnTimeout = window.setTimeout(spawnPiece, CONFIG.spawnDelay);
  }

  function preventTopStuck() {
    if (state !== 'playing') return;
    for (const body of Composite.allBodies(engine.world)) {
      if (body.label !== 'piece' || body.isStatic) continue;
      // Safety net: pieces that somehow lose their downward velocity inside
      // the upper spawn area get a gentle downward nudge.
      if (body.position.y < CONFIG.dropZoneY + 34 && body.velocity.y < 0.35) {
        Body.setVelocity(body, {
          x: body.velocity.x * 0.85,
          y: Math.max(body.velocity.y, 1.2)
        });
        body.isSleeping = false;
      }
    }
  }

  function handleCollisions(event) {
    if (state !== 'playing') return;
    for (const pair of event.pairs) {
      const a = pair.bodyA;
      const b = pair.bodyB;
      if (a.label !== 'piece' || b.label !== 'piece') continue;
      if (a.level !== b.level || mergeLock.has(a) || mergeLock.has(b)) continue;
      if (a.isStatic || b.isStatic) continue;
      if (a.level >= PIECES.length - 1) continue;

      mergeLock.add(a);
      mergeLock.add(b);
      const next = a.level + 1;
      const x = (a.position.x + b.position.x) / 2;
      const y = (a.position.y + b.position.y) / 2;
      const velocity = { x: (a.velocity.x + b.velocity.x) / 2, y: (a.velocity.y + b.velocity.y) / 2 - 1 };

      window.setTimeout(() => {
        Composite.remove(engine.world, a);
        Composite.remove(engine.world, b);
        const merged = createPiece(x, y, next, false);
        Body.setVelocity(merged, velocity);
        score += PIECES[next].points;
        setBest(score);
        updateUI();
        if (next === PIECES.length - 1) endGame(true, 'Você montou o Bloco do Motor!');
      }, 35);
    }
  }

  function drawPieces() {
    const ctx = render.context;
    const bodies = Composite.allBodies(engine.world);
    for (const body of bodies) {
      if (body.label !== 'piece') continue;
      const info = PIECES[body.level];
      ctx.save();
      ctx.translate(body.position.x, body.position.y);
      ctx.rotate(body.angle);
      ctx.beginPath();
      ctx.arc(0, 0, info.radius - 1, 0, Math.PI * 2);
      ctx.fillStyle = info.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = `${Math.max(16, info.radius * .75)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info.emoji, 0, 0);
      ctx.font = `800 ${Math.max(8, info.radius * .25)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillText(String(body.level + 1), 0, info.radius * .63);
      ctx.restore();
    }

    if (state === 'playing') {
      const left = (CONFIG.width - CONFIG.dropZoneWidth) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(226,168,59,.035)';
      ctx.strokeStyle = 'rgba(226,168,59,.22)';
      ctx.lineWidth = 1;
      ctx.fillRect(left, 20, CONFIG.dropZoneWidth, 72);
      ctx.strokeRect(left, 20, CONFIG.dropZoneWidth, 72);
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(left, CONFIG.dropZoneY);
      ctx.lineTo(left + CONFIG.dropZoneWidth, CONFIG.dropZoneY);
      ctx.stroke();
      ctx.restore();
    }

    if (activePiece && state === 'playing') {
      const radius = PIECES[activePiece.level].radius;
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(activePiece.position.x, activePiece.position.y + radius + 4);
      ctx.lineTo(activePiece.position.x, CONFIG.height);
      ctx.stroke();
      ctx.restore();
    }
  }

  function updatePointer(clientX) {
    if (state !== 'playing' || !activePiece) return;
    const rect = ui.gameShell.getBoundingClientRect();
    const scaleX = CONFIG.width / rect.width;
    const x = (clientX - rect.left) * scaleX;
    const bounds = getDropBounds(activePiece.level);
    lastPointerX = clamp(x, bounds.min, bounds.max);
    Body.setPosition(activePiece, { x: lastPointerX, y: CONFIG.dropZoneY });
    Body.setVelocity(activePiece, { x: 0, y: 0 });
  }

  function startGame() {
    clearTimeout(spawnTimeout);
    clearInterval(timerId);
    resetWorld();
    score = 0;
    timeLeft = CONFIG.timeLimit;
    nextLevel = randomSpawnLevel();
    state = 'playing';
    ui.startOverlay.classList.add('hidden');
    ui.pauseOverlay.classList.add('hidden');
    ui.gameOverOverlay.classList.add('hidden');
    ui.pauseButton.textContent = 'Ⅱ';
    updateUI();
    spawnPiece();
    timerId = window.setInterval(() => {
      if (state !== 'playing') return;
      timeLeft -= 1;
      updateUI();
      if (timeLeft <= 0) endGame(false, 'O tempo acabou. Seu motor ficou incompleto.');
    }, 1000);
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      ui.pauseOverlay.classList.remove('hidden');
      ui.pauseButton.textContent = '▶';
    } else if (state === 'paused') {
      state = 'playing';
      ui.pauseOverlay.classList.add('hidden');
      ui.pauseButton.textContent = 'Ⅱ';
    }
  }

  function endGame(won, message) {
    if (state === 'ended') return;
    state = 'ended';
    clearInterval(timerId);
    clearTimeout(spawnTimeout);
    activePiece = null;
    setBest(score);
    ui.resultEyebrow.textContent = won ? 'MOTOR MONTADO' : 'FIM DE JOGO';
    ui.resultTitle.textContent = won ? 'Boa, mecânico.' : 'Motor incompleto.';
    ui.resultMessage.textContent = message;
    ui.finalScore.textContent = score.toLocaleString('pt-BR');
    ui.gameOverOverlay.classList.remove('hidden');
    ui.pauseOverlay.classList.add('hidden');
    updateUI();
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  ui.gameShell.addEventListener('pointermove', e => updatePointer(e.clientX));
  ui.gameShell.addEventListener('pointerdown', e => {
    if (state !== 'playing') return;
    ui.gameShell.setPointerCapture?.(e.pointerId);
    updatePointer(e.clientX);
    dropPiece();
  });

  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); dropPiece(); }
    if (e.key.toLowerCase() === 'p' || e.key === 'Escape') togglePause();
  });

  ui.startButton.addEventListener('click', startGame);
  ui.restartButton.addEventListener('click', startGame);
  ui.pauseButton.addEventListener('click', togglePause);
  ui.resumeButton.addEventListener('click', togglePause);

  ui.best.textContent = bestScore().toLocaleString('pt-BR');
  createEngine();
  updateUI();
})();
