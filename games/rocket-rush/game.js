/* ==========================================================================
   ROCKET RUSH  🚀  — dodge debris while climbing to the next planet.
   ========================================================================== */

(function () {
  "use strict";

  const CONFIG = {
    WORLD_W: 540,
    WORLD_H: 960,

    ROCKET_Y: 820,
    ROCKET_Y_FLEX: 50,
    ROCKET_W: 36,
    ROCKET_H: 56,
    ROCKET_PADDING: 8,
    TOUCH_LIFT: 72,

    MAX_LIVES: 3,
    MAX_SHIELD: 100,
    LAND_SHIELD_BONUS: 25,
    INVULN_TIME: 1,

    SPEED_FACTOR_MIN: 1,
    SPEED_FACTOR_MAX: 2,

    TOAST_SECONDS: 2.4,
    LANDING_SECONDS: 2.2,

    STORAGE_SOUND: "badri.rocket-rush.sound",
    STORAGE_HOWTO: "badri.rocket-rush.howto",
  };

  const OBSTACLE_TYPES = {
    junk: { id: "junk", baseDamage: 5, w: 26, h: 22, emoji: "🛰️", spin: 2.5 },
    meteorSmall: { id: "meteorSmall", baseDamage: 10, w: 22, h: 22, emoji: "☄️", spin: 3 },
    meteorMed: { id: "meteorMed", baseDamage: 20, w: 34, h: 34, emoji: "🌑", spin: 2 },
    satellite: { id: "satellite", baseDamage: 15, w: 44, h: 22, emoji: "📡", spin: 1, drift: 90 },
    asteroidBig: { id: "asteroidBig", baseDamage: 35, w: 58, h: 58, emoji: "🪨", spin: 0.8 },
  };

  /** @type {Array<object>} */
  const ROUTES = [
    {
      level: 1,
      from: "Earth",
      to: "Moon",
      fromEmoji: "🌍",
      toEmoji: "🌙",
      welcome: "Welcome to the Moon!",
      distance: 5200,
      scrollSpeed: 195,
      spawnEvery: [0.55, 1.05],
      pool: ["junk", "junk", "meteorSmall", "meteorSmall"],
    },
    {
      level: 2,
      from: "Moon",
      to: "Mars",
      fromEmoji: "🌙",
      toEmoji: "🔴",
      welcome: "Welcome to Mars!",
      distance: 5800,
      scrollSpeed: 230,
      spawnEvery: [0.45, 0.9],
      pool: ["junk", "meteorSmall", "meteorSmall", "meteorMed", "satellite"],
    },
    {
      level: 3,
      from: "Mars",
      to: "Jupiter",
      fromEmoji: "🔴",
      toEmoji: "🪐",
      welcome: "Welcome to Jupiter!",
      distance: 6400,
      scrollSpeed: 265,
      spawnEvery: [0.38, 0.78],
      pool: ["meteorMed", "meteorMed", "satellite", "asteroidBig", "asteroidBig"],
    },
  ];

  const TEST_MODE = /\btest=1\b/.test(location.search);

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const stage = document.getElementById("stage");

  const shieldBar = document.getElementById("shieldBar");
  const shieldFill = document.getElementById("shieldFill");
  const shieldLabel = document.getElementById("shieldLabel");
  const distanceFill = document.getElementById("distanceFill");
  const distancePlanet = document.getElementById("distancePlanet");
  const routeValue = document.getElementById("routeValue");
  const livesValue = document.getElementById("livesValue");
  const levelToast = document.getElementById("levelToast");
  const levelToastText = document.getElementById("levelToastText");

  const startOverlay = document.getElementById("startOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const helpOverlay = document.getElementById("helpOverlay");
  const livesResetOverlay = document.getElementById("livesResetOverlay");
  const endOverlay = document.getElementById("endOverlay");
  const startHowto = document.getElementById("startHowto");
  const startBrief = document.getElementById("startBrief");
  const startHelpButton = document.getElementById("startHelpButton");

  /** @type {"ready"|"running"|"paused"|"help"|"landing"|"livesReset"|"complete"} */
  let phase = "ready";
  let helpReturnPhase = "ready";
  let pauseReason = "";

  const game = {
    routeIndex: 0,
    lives: CONFIG.MAX_LIVES,
    shield: CONFIG.MAX_SHIELD,
    distance: 0,
    scroll: 0,
    scrollSpeed: ROUTES[0].scrollSpeed,
    spawnTimer: 0.4,
    invuln: 0,
    hitFlash: 0,
    shake: 0,

    rocket: {
      x: CONFIG.WORLD_W / 2,
      y: CONFIG.ROCKET_Y,
      vx: 0,
    },

    obstacles: [],
    stars: [],
    planetY: -280,
    landingT: 0,
    toastT: 0,
    bannerText: "",

    pointerDown: false,
    pointerId: -1,
    keys: { left: false, right: false },
  };

  let testOverrides = {
    frozen: false,
    forceObstacle: null,
  };

  function getRoute() {
    return ROUTES[game.routeIndex] || ROUTES[ROUTES.length - 1];
  }

  function isGameplayActive() {
    return phase === "running" || phase === "landing";
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(canvas.width / CONFIG.WORLD_W, 0, 0, canvas.height / CONFIG.WORLD_H, 0, 0);
    const track = document.querySelector(".distance-rail__track");
    if (track) track.style.height = rect.height + "px";
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", resizeCanvas);
  if (window.ResizeObserver) new ResizeObserver(resizeCanvas).observe(stage);

  function showOverlay(el) {
    el.classList.remove("is-hidden");
  }
  function hideOverlay(el) {
    el.classList.add("is-hidden");
  }

  function hasModalOpen() {
    return (
      !startOverlay.classList.contains("is-hidden") ||
      !pauseOverlay.classList.contains("is-hidden") ||
      !helpOverlay.classList.contains("is-hidden") ||
      !livesResetOverlay.classList.contains("is-hidden") ||
      !endOverlay.classList.contains("is-hidden")
    );
  }

  function speedFactor() {
    const base = ROUTES[0].scrollSpeed;
    const t = clamp((game.scrollSpeed - base) / (ROUTES[2].scrollSpeed - base), 0, 1);
    return lerp(CONFIG.SPEED_FACTOR_MIN, CONFIG.SPEED_FACTOR_MAX, t);
  }

  function resetStars() {
    game.stars.length = 0;
    for (let i = 0; i < 80; i++) {
      game.stars.push({
        x: Math.random() * CONFIG.WORLD_W,
        y: Math.random() * CONFIG.WORLD_H,
        s: Math.random() * 2 + 0.5,
        spd: randRange(0.25, 0.85),
      });
    }
  }

  function resetLevelRun(keepRoute) {
    const route = getRoute();
    if (!keepRoute) game.routeIndex = 0;
    game.lives = CONFIG.MAX_LIVES;
    game.shield = CONFIG.MAX_SHIELD;
    game.distance = 0;
    game.scroll = 0;
    game.scrollSpeed = route.scrollSpeed;
    game.spawnTimer = TEST_MODE ? 0.2 : 0.35;
    game.invuln = 0;
    game.hitFlash = 0;
    game.shake = 0;
    game.obstacles.length = 0;
    game.planetY = -320;
    game.landingT = 0;
    game.toastT = 0;
    game.rocket.x = CONFIG.WORLD_W / 2;
    game.rocket.y = CONFIG.ROCKET_Y;
    game.rocket.vx = 0;
    resetStars();
    updateHud();
  }

  function beginRoute(index) {
    game.routeIndex = clamp(index, 0, ROUTES.length - 1);
    resetLevelRun(true);
    const route = getRoute();
    distancePlanet.textContent = route.toEmoji;
    routeValue.textContent = String(route.level);
    hideOverlay(endOverlay);
    hideOverlay(livesResetOverlay);
    showLevelMessage(route.fromEmoji + " → " + route.toEmoji + " — Go!", true);
  }

  function startRun() {
    hideOverlay(startOverlay);
    hideOverlay(pauseOverlay);
    hideOverlay(helpOverlay);
    hideOverlay(livesResetOverlay);
    hideOverlay(endOverlay);
    markHowtoSeen();
    beginRoute(game.routeIndex);
    phase = "running";
    pauseReason = "";
  }

  function pauseRun(reason) {
    if (phase !== "running" && phase !== "landing") return;
    helpReturnPhase = phase;
    phase = "paused";
    pauseReason = reason || "manual";
    game.pointerDown = false;
    showOverlay(pauseOverlay);
  }

  function resumeRun() {
    if (phase !== "paused") return;
    hideOverlay(pauseOverlay);
    phase = helpReturnPhase === "landing" ? "landing" : "running";
    pauseReason = "";
    lastTime = 0;
  }

  function showHelp(fromStart) {
    if (phase === "running" || phase === "landing") {
      helpReturnPhase = phase;
      pauseRun("help");
      hideOverlay(pauseOverlay);
    } else if (phase === "paused") {
      helpReturnPhase = "paused";
      hideOverlay(pauseOverlay);
    } else {
      helpReturnPhase = phase;
    }
    phase = "help";
    showOverlay(helpOverlay);
    if (fromStart) markHowtoSeen();
  }

  function hideHelp() {
    hideOverlay(helpOverlay);
    if (helpReturnPhase === "running" || helpReturnPhase === "landing") {
      phase = helpReturnPhase;
      lastTime = 0;
    } else if (helpReturnPhase === "paused") {
      phase = "paused";
      showOverlay(pauseOverlay);
    } else {
      phase = "ready";
    }
  }

  function loadHowtoSeen() {
    try {
      return window.localStorage.getItem(CONFIG.STORAGE_HOWTO) === "1";
    } catch (e) {
      return false;
    }
  }

  function markHowtoSeen() {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_HOWTO, "1");
    } catch (e) {}
    startHowto.classList.add("is-hidden");
    startBrief.classList.remove("is-hidden");
    startHelpButton.classList.add("is-hidden");
  }

  function configureStartCard() {
    if (loadHowtoSeen()) {
      startHowto.classList.add("is-hidden");
      startBrief.classList.remove("is-hidden");
      startHelpButton.classList.add("is-hidden");
    } else {
      startHowto.classList.remove("is-hidden");
      startBrief.classList.add("is-hidden");
      startHelpButton.classList.remove("is-hidden");
    }
  }

  function updateHud() {
    const pct = clamp(game.shield / CONFIG.MAX_SHIELD, 0, 1);
    shieldFill.style.width = Math.round(pct * 100) + "%";
    shieldLabel.textContent = "Shield " + Math.ceil(game.shield) + "%";
    shieldBar.classList.remove("is-yellow", "is-red");
    if (pct <= 0.35) shieldBar.classList.add("is-red");
    else if (pct <= 0.65) shieldBar.classList.add("is-yellow");

    const route = getRoute();
    const distPct = clamp(game.distance / route.distance, 0, 1);
    distanceFill.style.height = Math.round(distPct * 100) + "%";

    const hearts = [];
    for (let i = 0; i < CONFIG.MAX_LIVES; i++) hearts.push(i < game.lives ? "❤️" : "🖤");
    livesValue.textContent = hearts.join("");
    routeValue.textContent = String(route.level);
    distancePlanet.textContent = route.toEmoji;
  }

  function showLevelMessage(text, short) {
    levelToastText.textContent = text;
    levelToast.classList.remove("is-hidden");
    game.toastT = short ? 1.4 : CONFIG.TOAST_SECONDS;
    void levelToast.offsetWidth;
    levelToast.style.animation = "none";
    levelToast.style.animation = "";
  }

  function hideLevelToast() {
    if (game.toastT > 0) return;
    levelToast.classList.add("is-hidden");
  }

  function spawnObstacle(forceType) {
    const route = getRoute();
    const typeId = forceType || testOverrides.forceObstacle || pick(route.pool);
    const spec = OBSTACLE_TYPES[typeId];
    if (!spec) return null;
    const margin = 30;
    const obs = {
      type: typeId,
      x: randRange(margin + spec.w / 2, CONFIG.WORLD_W - margin - spec.w / 2),
      y: -spec.h - randRange(10, 80),
      vy: randRange(120, 200) + game.scrollSpeed * 0.28,
      angle: Math.random() * Math.PI * 2,
      spin: spec.spin * (Math.random() > 0.5 ? 1 : -1),
      drift: spec.drift ? (Math.random() > 0.5 ? 1 : -1) * spec.drift : 0,
      w: spec.w,
      h: spec.h,
    };
    game.obstacles.push(obs);
    return obs;
  }

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh, pad) {
    pad = pad || 0;
    return (
      ax + aw / 2 - pad < bx + bw / 2 + pad &&
      ax - aw / 2 + pad > bx - bw / 2 - pad &&
      ay + ah / 2 - pad < by + bh / 2 + pad &&
      ay - ah / 2 + pad > by - bh / 2 - pad
    );
  }

  function applyHit(spec) {
    if (game.invuln > 0) return;
    const dmg = spec.baseDamage * speedFactor();
    game.shield -= dmg;
    game.invuln = CONFIG.INVULN_TIME;
    game.hitFlash = 0.35;
    game.shake = 0.45;
    playBump();
    if (game.shield <= 0) {
      game.shield = 0;
      loseLife();
    }
    updateHud();
  }

  function loseLife() {
    game.lives -= 1;
    updateHud();
    if (game.lives <= 0) {
      phase = "livesReset";
      game.pointerDown = false;
      showOverlay(livesResetOverlay);
      return;
    }
    game.shield = CONFIG.MAX_SHIELD;
    game.invuln = CONFIG.INVULN_TIME;
    updateHud();
  }

  function retryPlanet() {
    hideOverlay(livesResetOverlay);
    resetLevelRun(true);
    const route = getRoute();
    showLevelMessage("Back at " + route.from + " — dodge!", true);
    phase = "running";
    pauseReason = "";
    lastTime = 0;
  }

  function startLanding() {
    phase = "landing";
    game.landingT = CONFIG.LANDING_SECONDS;
    const route = getRoute();
    game.bannerText = route.welcome;
    game.planetY = -300;
  }

  function finishLanding() {
    const route = getRoute();
    game.shield = clamp(game.shield + CONFIG.LAND_SHIELD_BONUS, 0, CONFIG.MAX_SHIELD);
    showLevelMessage(route.welcome, false);
    game.toastT = CONFIG.TOAST_SECONDS;

    if (game.routeIndex >= ROUTES.length - 1) {
      phase = "complete";
      showOverlay(endOverlay);
      return;
    }

    game.routeIndex += 1;
    const next = getRoute();
    game.distance = 0;
    game.scrollSpeed = next.scrollSpeed;
    game.spawnTimer = 0.3;
    game.obstacles.length = 0;
    game.planetY = -320;
    distancePlanet.textContent = next.toEmoji;
    routeValue.textContent = String(next.level);
    updateHud();
    showLevelMessage(next.fromEmoji + " → " + next.toEmoji + " — Faster!", true);
    phase = "running";
    lastTime = 0;
  }

  function update(dt) {
    if (testOverrides.frozen) return;
    if (phase !== "running" && phase !== "landing") return;
    if (hasModalOpen()) return;

    if (game.toastT > 0) {
      game.toastT -= dt;
      if (game.toastT <= 0) hideLevelToast();
    }

    if (phase === "landing") {
      game.landingT -= dt;
      game.scrollSpeed = lerp(game.scrollSpeed, 40, dt * 2);
      game.scroll += game.scrollSpeed * dt;
      game.planetY = lerp(game.planetY, game.rocket.y - 120, 1 - game.landingT / CONFIG.LANDING_SECONDS);
      game.rocket.x = lerp(game.rocket.x, CONFIG.WORLD_W / 2, dt * 2);
      if (game.landingT <= 0) finishLanding();
      updateHud();
      return;
    }

    if (phase !== "running") return;

    const route = getRoute();
    const accel = TEST_MODE ? 1.4 : 1;
    game.scrollSpeed = route.scrollSpeed * (1 + game.distance / route.distance) * 0.35 + route.scrollSpeed * 0.65;
    game.scroll += game.scrollSpeed * dt * accel;
    game.distance += game.scrollSpeed * dt * accel;

    if (game.distance >= route.distance) {
      game.distance = route.distance;
      startLanding();
      updateHud();
      return;
    }

    // Rocket motion
    const keySpeed = 420;
    if (game.keys.left) game.rocket.vx = -keySpeed;
    else if (game.keys.right) game.rocket.vx = keySpeed;
    else if (!game.pointerDown) game.rocket.vx *= 0.85;

    game.rocket.x += game.rocket.vx * dt;
    const half = CONFIG.ROCKET_W / 2 + 8;
    game.rocket.x = clamp(game.rocket.x, half, CONFIG.WORLD_W - half);

    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnObstacle();
      const span = route.spawnEvery;
      game.spawnTimer = randRange(span[0], span[1]);
    }

    for (let i = game.obstacles.length - 1; i >= 0; i--) {
      const o = game.obstacles[i];
      o.y += (o.vy + game.scrollSpeed * 0.22) * dt;
      o.x += o.drift * dt;
      o.angle += o.spin * dt;
      if (o.x < 20 || o.x > CONFIG.WORLD_W - 20) o.drift *= -1;

      const spec = OBSTACLE_TYPES[o.type];
      const oy = o.y;
      if (
        rectsOverlap(
          game.rocket.x,
          game.rocket.y,
          CONFIG.ROCKET_W,
          CONFIG.ROCKET_H,
          o.x,
          oy,
          o.w,
          o.h,
          CONFIG.ROCKET_PADDING
        )
      ) {
        applyHit(spec);
        game.obstacles.splice(i, 1);
        continue;
      }
      if (oy > CONFIG.WORLD_H + 80) game.obstacles.splice(i, 1);
    }

    if (game.invuln > 0) game.invuln -= dt;
    if (game.hitFlash > 0) game.hitFlash -= dt;
    if (game.shake > 0) game.shake -= dt;

    for (let i = 0; i < game.stars.length; i++) {
      const s = game.stars[i];
      s.y += (game.scrollSpeed * s.spd * 0.08) * dt;
      if (s.y > CONFIG.WORLD_H) {
        s.y = -4;
        s.x = Math.random() * CONFIG.WORLD_W;
      }
    }

    updateHud();
  }

  function drawRocket(x, y, flash) {
    ctx.save();
    ctx.translate(x, y);
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * 8 * game.shake, (Math.random() - 0.5) * 6 * game.shake);
    if (flash) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(performance.now() / 40);

    ctx.fillStyle = "#ff6b1a";
    ctx.beginPath();
    ctx.moveTo(0, -CONFIG.ROCKET_H / 2);
    ctx.lineTo(CONFIG.ROCKET_W / 2, CONFIG.ROCKET_H / 2);
    ctx.lineTo(-CONFIG.ROCKET_W / 2, CONFIG.ROCKET_H / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#cc2200";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(-8, 18);
    ctx.moveTo(8, -8);
    ctx.lineTo(8, 18);
    ctx.stroke();

    ctx.fillStyle = "#ffe0a8";
    ctx.beginPath();
    ctx.ellipse(0, -6, 9, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ff9f1c";
    ctx.beginPath();
    ctx.moveTo(-10, CONFIG.ROCKET_H / 2);
    ctx.lineTo(0, CONFIG.ROCKET_H / 2 + 18 + Math.sin(performance.now() / 80) * 4);
    ctx.lineTo(10, CONFIG.ROCKET_H / 2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawPlanet(y, emoji) {
    ctx.save();
    ctx.translate(CONFIG.WORLD_W / 2, y);
    ctx.font = "140px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 0, 0);
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = "#070b18";
    ctx.fillRect(0, 0, CONFIG.WORLD_W, CONFIG.WORLD_H);

    for (let i = 0; i < game.stars.length; i++) {
      const s = game.stars[i];
      ctx.fillStyle = "rgba(255,255,255," + (0.35 + s.spd * 0.4) + ")";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }

    const route = getRoute();
    if (phase === "landing" || game.planetY > -400) {
      drawPlanet(game.planetY, route.toEmoji);
    }

    for (let i = 0; i < game.obstacles.length; i++) {
      const o = game.obstacles[i];
      const spec = OBSTACLE_TYPES[o.type];
      const oy = o.y;
      ctx.save();
      ctx.translate(o.x, oy);
      ctx.rotate(o.angle);
      ctx.font = Math.max(o.w, o.h) + 'px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(spec.emoji, 0, 0);
      ctx.restore();
    }

    const flash = game.invuln > 0 && game.hitFlash > 0;
    drawRocket(game.rocket.x, game.rocket.y, flash);
  }

  let lastTime = 0;
  function loop(ts) {
    if (!lastTime) lastTime = ts;
    let dt = Math.min((ts - lastTime) / 1000, 0.05);
    lastTime = ts;
    if (phase === "paused" || phase === "help" || hasModalOpen()) dt = 0;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function pointerWorld(e) {
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0] && e.touches[0].clientX);
    const cy = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] && e.touches[0].clientY);
    const sx = CONFIG.WORLD_W / rect.width;
    return {
      x: (cx - rect.left) * sx,
      y: (cy - rect.top) * (CONFIG.WORLD_H / rect.height),
    };
  }

  function onPointerDown(e) {
    if (e.target.closest("button, a")) return;
    if (phase === "ready" && !startOverlay.classList.contains("is-hidden")) return;
    if (!isGameplayActive() || hasModalOpen()) return;
    resumeAudio();
    e.preventDefault();
    game.pointerDown = true;
    game.pointerId = e.pointerId !== undefined ? e.pointerId : 1;
    try {
      stage.setPointerCapture(e.pointerId);
    } catch (err) {}
    applyPointerTarget(pointerWorld(e));
  }

  function applyPointerTarget(p) {
    game.rocket.x = p.x;
    const targetY = p.y - CONFIG.TOUCH_LIFT;
    game.rocket.y = clamp(targetY, CONFIG.ROCKET_Y - CONFIG.ROCKET_Y_FLEX, CONFIG.ROCKET_Y + 12);
  }

  function onPointerMove(e) {
    if (!game.pointerDown) return;
    if (phase !== "running" && phase !== "landing") return;
    if (e.pointerId !== undefined && game.pointerId !== e.pointerId) return;
    e.preventDefault();
    applyPointerTarget(pointerWorld(e));
  }

  function onPointerUp(e) {
    if (!game.pointerDown) return;
    if (e.pointerId !== undefined && game.pointerId !== e.pointerId) return;
    game.pointerDown = false;
    game.pointerId = -1;
  }

  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("pointermove", onPointerMove);
  stage.addEventListener("pointerup", onPointerUp);
  stage.addEventListener("pointercancel", onPointerUp);

  const MOVE_KEYS = ["ArrowLeft", "ArrowRight", "a", "A", "d", "D"];
  document.addEventListener("keydown", function (e) {
    const onButton =
      document.activeElement &&
      (document.activeElement.tagName === "BUTTON" || document.activeElement.tagName === "A");
    if (onButton) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") game.keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") game.keys.right = true;
    if (e.key === " " || e.key === "Escape") {
      if (phase === "running" || phase === "landing") pauseRun("key");
    }
  });
  document.addEventListener("keyup", function (e) {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") game.keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") game.keys.right = false;
  });

  document.getElementById("startButton").addEventListener("click", function () {
    resumeAudio();
    startRun();
  });
  document.getElementById("resumeButton").addEventListener("click", function () {
    resumeAudio();
    resumeRun();
  });
  document.getElementById("pauseButton").addEventListener("click", function () {
    if (phase === "running" || phase === "landing") pauseRun("button");
    else if (phase === "paused") resumeRun();
  });
  document.getElementById("helpButton").addEventListener("click", function () {
    showHelp(false);
  });
  document.getElementById("startHelpButton").addEventListener("click", function () {
    showHelp(true);
  });
  document.getElementById("closeHelpButton").addEventListener("click", function () {
    hideHelp();
  });
  document.getElementById("retryPlanetButton").addEventListener("click", function () {
    resumeAudio();
    retryPlanet();
  });
  document.getElementById("playAgainButton").addEventListener("click", function () {
    resumeAudio();
    game.routeIndex = 0;
    hideOverlay(endOverlay);
    resetLevelRun(false);
    configureStartCard();
    phase = "ready";
    showOverlay(startOverlay);
  });

  let pausedForTabHidden = false;
  if (window.BadriOverlayPause) {
    window.BadriOverlayPause.installVisibilityPause({
      isRunning: function () {
        return phase === "running" || phase === "landing";
      },
      onPause: function () {
        pausedForTabHidden = true;
        pauseRun("hidden");
      },
      onResume: function () {
        if (!pausedForTabHidden || phase !== "paused") return;
        pausedForTabHidden = false;
      },
    });
  }

  let soundOn = true;
  let audioCtx = null;
  function resumeAudio() {
    if (!soundOn) return;
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function loadSoundPref() {
    try {
      return window.localStorage.getItem(CONFIG.STORAGE_SOUND) !== "off";
    } catch (e) {
      return true;
    }
  }

  function tone(freq, dur, type, vol) {
    if (!soundOn || !audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;
    osc.type = type || "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playBump() {
    tone(180, 0.15, "sawtooth", 0.07);
  }

  const soundButton = document.getElementById("soundButton");
  soundOn = loadSoundPref();
  function renderSoundButton() {
    soundButton.textContent = soundOn ? "🔊" : "🔇";
    soundButton.setAttribute("aria-pressed", soundOn ? "true" : "false");
  }
  soundButton.addEventListener("click", function () {
    soundOn = !soundOn;
    try {
      window.localStorage.setItem(CONFIG.STORAGE_SOUND, soundOn ? "on" : "off");
    } catch (e) {}
    renderSoundButton();
    resumeAudio();
  });

  window.__rocketRushTestApi = {
    getPhase: function () {
      return phase;
    },
    getState: function () {
      const route = getRoute();
      return {
        phase: phase,
        lives: game.lives,
        shield: Math.round(game.shield * 10) / 10,
        routeIndex: game.routeIndex,
        routeLevel: route.level,
        distance: Math.floor(game.distance),
        distanceGoal: route.distance,
        invuln: game.invuln,
        scrollSpeed: game.scrollSpeed,
        speedFactor: speedFactor(),
        shieldBarClass: shieldBar.className,
        obstacles: game.obstacles.length,
      };
    },
    setRocketX: function (x) {
      game.rocket.x = clamp(x, 20, CONFIG.WORLD_W - 20);
    },
    keyLeft: function (on) {
      game.keys.left = !!on;
    },
    keyRight: function (on) {
      game.keys.right = !!on;
    },
    spawnAt: function (type, x) {
      const o = spawnObstacle(type);
      if (o) {
        o.x = x !== undefined ? x : game.rocket.x;
        o.y = game.rocket.y - 90;
      }
      return o;
    },
    forceDamage: function (type) {
      const spec = OBSTACLE_TYPES[type] || OBSTACLE_TYPES.junk;
      game.invuln = 0;
      applyHit(spec);
    },
    tryHit: function (type) {
      const spec = OBSTACLE_TYPES[type] || OBSTACLE_TYPES.junk;
      applyHit(spec);
    },
    setDistance: function (d) {
      const route = getRoute();
      game.distance = clamp(d, 0, route.distance);
      updateHud();
    },
    skipTime: function (seconds) {
      const steps = Math.ceil(seconds / 0.016);
      for (let i = 0; i < steps; i++) update(0.016);
      draw();
    },
    setFrozen: function (v) {
      testOverrides.frozen = !!v;
    },
    triggerLivesReset: function () {
      game.lives = 0;
      loseLife();
    },
    retryPlanet: retryPlanet,
    startRun: startRun,
    isModalOpen: hasModalOpen,
    completeLevel: function () {
      const route = getRoute();
      game.distance = route.distance;
      startLanding();
    },
    setShield: function (v) {
      game.shield = clamp(v, 0, CONFIG.MAX_SHIELD);
      updateHud();
    },
    clearHowtoFlag: function () {
      try {
        window.localStorage.removeItem(CONFIG.STORAGE_HOWTO);
      } catch (e) {}
      configureStartCard();
    },
  };

  configureStartCard();
  resetLevelRun(false);
  renderSoundButton();
  resizeCanvas();
  requestAnimationFrame(loop);
})();