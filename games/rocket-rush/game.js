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
    ROCKET_W: 50,
    ROCKET_H: 76,
    ROCKET_PADDING: 10,
    TOUCH_LIFT: 72,

    MAX_LIVES: 3,
    MAX_SHIELD: 100,
    LAND_SHIELD_BONUS: 25,
    INVULN_TIME: 1,

    SPEED_FACTOR_MIN: 1,
    SPEED_FACTOR_MAX: 2,

    TOAST_SECONDS: 2.4,
    LANDING_SECONDS: 1.1,
    DASH_SECONDS: 1.65,

    STAR_RADIUS: 20,
    STAR_POINTS: 15,
    STAR_COMBO_WINDOW: 1.2,
    STAR_SPAWN_EVERY: [0.75, 1.45],

    STORAGE_SOUND: "badri.rocket-rush.sound",
    STORAGE_HOWTO: "badri.rocket-rush.howto",
  };

  const OBSTACLE_TYPES = {
    junk: { id: "junk", baseDamage: 5, w: 30, h: 26, emoji: "🛰️", spin: 2.5 },
    meteorSmall: { id: "meteorSmall", baseDamage: 10, w: 34, h: 34, emoji: "☄️", spin: 3 },
    meteorMed: { id: "meteorMed", baseDamage: 20, w: 50, h: 50, emoji: "🌑", spin: 2 },
    satellite: { id: "satellite", baseDamage: 15, w: 54, h: 28, emoji: "📡", spin: 1, drift: 90 },
    asteroidBig: { id: "asteroidBig", baseDamage: 35, w: 96, h: 96, emoji: "🪨", spin: 0.8 },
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
      spawnEvery: [0.62, 1.12],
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

  const E2E_MODE = /(?:\?|&)e2e=1(?:&|$)/.test(location.search);
  const E2E_ACCEL = (function () {
    const m = location.search.match(/(?:\?|&)e2eAccel=([0-9.]+)/);
    const v = m ? parseFloat(m[1]) : 1;
    return clamp(Number.isFinite(v) ? v : 1, 1, 4);
  })();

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
  const starValue = document.getElementById("starValue");
  const scoreValue = document.getElementById("scoreValue");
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

  /** @type {"ready"|"running"|"paused"|"help"|"dash"|"landing"|"livesReset"|"complete"} */
  let phase = "ready";
  let helpReturnPhase = "ready";
  let pauseReason = "";

  /** @type {{ worldW: number, worldH: number, scale: number, padX: number }} */
  const view = {
    worldW: CONFIG.WORLD_W,
    worldH: CONFIG.WORLD_H,
    scale: 1,
    padX: 0,
  };

  let lastHitType = "";

  const game = {
    routeIndex: 0,
    lives: CONFIG.MAX_LIVES,
    shield: CONFIG.MAX_SHIELD,
    distance: 0,
    scroll: 0,
    scrollSpeed: ROUTES[0].scrollSpeed,
    spawnTimer: 0.4,
    starSpawnTimer: 0.5,
    score: 0,
    starsCollected: 0,
    combo: 0,
    comboTimer: 0,
    invuln: 0,
    hitFlash: 0,
    shake: 0,
    dashT: 0,
    dashDuration: CONFIG.DASH_SECONDS,
    dashCount: 0,
    lastLevelLandAt: 0,

    rocket: {
      x: CONFIG.WORLD_W / 2,
      y: CONFIG.ROCKET_Y,
      vx: 0,
    },

    obstacles: [],
    pickups: [],
    sparkles: [],
    bgStars: [],
    planetY: -280,
    landingT: 0,
    toastT: 0,
    bannerText: "",

    pointerDown: false,
    pointerId: -1,
    keys: { left: false, right: false },
  };

  function getRoute() {
    return ROUTES[game.routeIndex] || ROUTES[ROUTES.length - 1];
  }

  function isGameplayActive() {
    return phase === "running" || phase === "landing" || phase === "dash";
  }

  function worldW() {
    return view.worldW;
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    view.worldH = CONFIG.WORLD_H;
    view.worldW = Math.max(CONFIG.WORLD_W, view.worldH * (rect.width / rect.height));
    view.scale = canvas.height / view.worldH;
    view.padX = 0;
    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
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

  function resetBgStars() {
    game.bgStars.length = 0;
    for (let i = 0; i < 110; i++) {
      game.bgStars.push({
        x: Math.random() * worldW(),
        y: Math.random() * CONFIG.WORLD_H,
        s: Math.random() * 1.8 + 0.35,
        spd: randRange(0.3, 1),
        twinkle: Math.random() * Math.PI * 2,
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
    game.spawnTimer = 0.35;
    game.starSpawnTimer = 0.45;
    game.invuln = 0;
    game.hitFlash = 0;
    game.shake = 0;
    game.dashT = 0;
    game.obstacles.length = 0;
    game.pickups.length = 0;
    game.sparkles.length = 0;
    game.planetY = -320;
    game.landingT = 0;
    game.toastT = 0;
    if (!keepRoute) {
      game.score = 0;
      game.starsCollected = 0;
      game.combo = 0;
      game.comboTimer = 0;
    }
    game.rocket.x = worldW() / 2;
    game.rocket.y = CONFIG.ROCKET_Y;
    game.rocket.vx = 0;
    resetBgStars();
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
    if (phase !== "running" && phase !== "landing" && phase !== "dash") return;
    helpReturnPhase = phase;
    phase = "paused";
    pauseReason = reason || "manual";
    game.pointerDown = false;
    showOverlay(pauseOverlay);
  }

  function resumeRun() {
    if (phase !== "paused") return;
    hideOverlay(pauseOverlay);
    if (helpReturnPhase === "landing" || helpReturnPhase === "dash") phase = helpReturnPhase;
    else phase = "running";
    pauseReason = "";
    lastTime = 0;
  }

  function showHelp(fromStart) {
    if (phase === "running" || phase === "landing" || phase === "dash") {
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
    if (helpReturnPhase === "running" || helpReturnPhase === "landing" || helpReturnPhase === "dash") {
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
    if (starValue) starValue.textContent = String(game.starsCollected);
    if (scoreValue) scoreValue.textContent = String(game.score);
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
    const typeId = forceType || pick(route.pool);
    const spec = OBSTACLE_TYPES[typeId];
    if (!spec) return null;
    const margin = 30;
    const obs = {
      type: typeId,
      x: randRange(margin + spec.w / 2, worldW() - margin - spec.w / 2),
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

  function spawnPickup() {
    const r = CONFIG.STAR_RADIUS;
    const margin = r + 24;
    game.pickups.push({
      x: randRange(margin, worldW() - margin),
      y: -r - randRange(16, 110),
      vy: randRange(95, 165) + game.scrollSpeed * 0.18,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function addStarSparkles(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
      game.sparkles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * randRange(80, 220),
        vy: Math.sin(a) * randRange(80, 220),
        life: randRange(0.35, 0.65),
      });
    }
  }

  function collectPickup(pick) {
    if (game.comboTimer > 0) game.combo += 1;
    else game.combo = 1;
    game.comboTimer = CONFIG.STAR_COMBO_WINDOW;
    const mult = 1 + (game.combo - 1) * 0.55;
    const pts = Math.round(CONFIG.STAR_POINTS * mult);
    game.score += pts;
    game.starsCollected += 1;
    addStarSparkles(pick.x, pick.y);
    playStarCollect(game.combo);
    updateHud();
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
    lastHitType = spec.id;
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

  function resetRocketToPlayPosition() {
    game.rocket.x = worldW() / 2;
    game.rocket.y = CONFIG.ROCKET_Y;
    game.rocket.vx = 0;
    game.pointerDown = false;
    game.pointerId = -1;
  }

  function startDash() {
    phase = "dash";
    game.dashCount += 1;
    game.dashDuration = CONFIG.DASH_SECONDS * (E2E_MODE ? 1.35 : 1);
    game.dashT = game.dashDuration;
    if (E2E_MODE) stage.dataset.rocketDash = "1";
    game.invuln = CONFIG.DASH_SECONDS + CONFIG.LANDING_SECONDS + 2;
    game.pointerDown = false;
    game.hitFlash = 0;
    game.shake = 0;
    const route = getRoute();
    game.bannerText = route.welcome;
    game.planetY = game.rocket.y - 40;
  }

  function startLanding() {
    phase = "landing";
    if (E2E_MODE) delete stage.dataset.rocketDash;
    game.landingT = CONFIG.LANDING_SECONDS;
    const route = getRoute();
    game.bannerText = route.welcome;
    if (game.planetY < game.rocket.y - 80) game.planetY = game.rocket.y - 80;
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
    resetRocketToPlayPosition();
    game.lastLevelLandAt = performance.now();
    phase = "running";
    lastTime = 0;
  }

  function update(dt) {
    if (phase !== "running" && phase !== "landing" && phase !== "dash") return;
    if (hasModalOpen()) return;

    if (game.toastT > 0) {
      game.toastT -= dt;
      if (game.toastT <= 0) hideLevelToast();
    }

    if (phase === "dash") {
      game.dashT -= dt;
      const dashProg = 1 - game.dashT / game.dashDuration;
      const dashEase = 1 - Math.pow(1 - clamp(dashProg, 0, 1), 2.2);
      const dashTop = CONFIG.WORLD_H * 0.2;
      game.rocket.y = lerp(CONFIG.ROCKET_Y, dashTop, dashEase);
      game.rocket.x = lerp(game.rocket.x, worldW() / 2, dt * 5);
      game.scrollSpeed = lerp(game.scrollSpeed, getRoute().scrollSpeed * 1.35, dt * 3);
      game.scroll += game.scrollSpeed * dt * 2.2;

      for (let i = game.obstacles.length - 1; i >= 0; i--) {
        game.obstacles[i].y -= 680 * dt;
        if (game.obstacles[i].y < -120) game.obstacles.splice(i, 1);
      }
      for (let i = game.pickups.length - 1; i >= 0; i--) {
        game.pickups[i].y -= 720 * dt;
        if (game.pickups[i].y < -80) game.pickups.splice(i, 1);
      }

      game.planetY = lerp(game.planetY, game.rocket.y - 100, dt * 2.8);

      for (let i = 0; i < game.bgStars.length; i++) {
        const s = game.bgStars[i];
        s.y += game.scrollSpeed * s.spd * 0.22 * dt;
        s.twinkle += dt * 2;
        if (s.y > CONFIG.WORLD_H) {
          s.y = -4;
          s.x = Math.random() * worldW();
        }
      }

      if (game.dashT <= 0) startLanding();
      updateHud();
      return;
    }

    if (phase === "landing") {
      game.landingT -= dt;
      game.scrollSpeed = lerp(game.scrollSpeed, 42, dt * 2.5);
      game.scroll += game.scrollSpeed * dt;
      const landProg = 1 - game.landingT / CONFIG.LANDING_SECONDS;
      game.planetY = lerp(game.planetY, game.rocket.y - 95, landProg);
      game.rocket.y = lerp(game.rocket.y, game.planetY + 72, landProg * 0.92);
      game.rocket.x = lerp(game.rocket.x, worldW() / 2, dt * 2.8);
      if (game.landingT <= 0) finishLanding();
      updateHud();
      return;
    }

    if (phase !== "running") return;

    const route = getRoute();
    const accel = E2E_ACCEL;
    game.scrollSpeed = route.scrollSpeed * (1 + game.distance / route.distance) * 0.35 + route.scrollSpeed * 0.65;
    game.scroll += game.scrollSpeed * dt * accel;
    game.distance += game.scrollSpeed * dt * accel;

    if (game.distance >= route.distance) {
      game.distance = route.distance;
      startDash();
      updateHud();
      return;
    }

    if (game.comboTimer > 0) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) game.combo = 0;
    }

    // Rocket motion
    const keySpeed = 420;
    if (game.keys.left) game.rocket.vx = -keySpeed;
    else if (game.keys.right) game.rocket.vx = keySpeed;
    else if (!game.pointerDown) game.rocket.vx *= 0.85;

    game.rocket.x += game.rocket.vx * dt;
    const half = CONFIG.ROCKET_W / 2 + 8;
    game.rocket.x = clamp(game.rocket.x, half, worldW() - half);

    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnObstacle();
      const span = route.spawnEvery;
      game.spawnTimer = randRange(span[0], span[1]);
    }

    game.starSpawnTimer -= dt;
    if (game.starSpawnTimer <= 0) {
      spawnPickup();
      game.starSpawnTimer = randRange(CONFIG.STAR_SPAWN_EVERY[0], CONFIG.STAR_SPAWN_EVERY[1]);
    }

    const collectR = CONFIG.STAR_RADIUS + CONFIG.ROCKET_W * 0.34;
    for (let i = game.pickups.length - 1; i >= 0; i--) {
      const p = game.pickups[i];
      p.y += (p.vy + game.scrollSpeed * 0.18) * dt;
      p.pulse += dt * 5;
      const dx = p.x - game.rocket.x;
      const dy = p.y - game.rocket.y;
      if (dx * dx + dy * dy < collectR * collectR) {
        collectPickup(p);
        game.pickups.splice(i, 1);
        continue;
      }
      if (p.y > CONFIG.WORLD_H + 60) game.pickups.splice(i, 1);
    }

    for (let i = game.sparkles.length - 1; i >= 0; i--) {
      const sp = game.sparkles[i];
      sp.life -= dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.life <= 0) game.sparkles.splice(i, 1);
    }

    for (let i = game.obstacles.length - 1; i >= 0; i--) {
      const o = game.obstacles[i];
      o.y += (o.vy + game.scrollSpeed * 0.22) * dt;
      o.x += o.drift * dt;
      o.angle += o.spin * dt;
      if (o.x < 20 || o.x > worldW() - 20) o.drift *= -1;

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

    for (let i = 0; i < game.bgStars.length; i++) {
      const s = game.bgStars[i];
      s.y += game.scrollSpeed * s.spd * 0.08 * dt;
      s.twinkle += dt * 1.6;
      if (s.y > CONFIG.WORLD_H) {
        s.y = -4;
        s.x = Math.random() * worldW();
      }
    }

    updateHud();
  }

  function drawRocket(x, y, flash, flameScale) {
    flameScale = flameScale || 1;
    const w = CONFIG.ROCKET_W;
    const h = CONFIG.ROCKET_H;
    const flicker = Math.sin(performance.now() / 70) * 4;

    ctx.save();
    ctx.translate(x, y);
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * 8 * game.shake, (Math.random() - 0.5) * 6 * game.shake);
    if (flash) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(performance.now() / 40);

    // Side fins
    ctx.fillStyle = "#e85a10";
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, h * 0.18);
    ctx.lineTo(-w * 0.78, h * 0.48);
    ctx.lineTo(-w * 0.34, h * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.18);
    ctx.lineTo(w * 0.78, h * 0.48);
    ctx.lineTo(w * 0.34, h * 0.42);
    ctx.closePath();
    ctx.fill();

    // Orange body
    ctx.fillStyle = "#ff7a22";
    ctx.fillRect(-w * 0.32, -h * 0.46, w * 0.64, h * 0.92);

    // Bold red stripes
    ctx.fillStyle = "#d91f1f";
    const stripeW = w * 0.12;
    ctx.fillRect(-stripeW / 2, -h * 0.28, stripeW, h * 0.62);
    ctx.fillRect(-w * 0.28, -h * 0.1, stripeW, h * 0.42);
    ctx.fillRect(w * 0.28 - stripeW, -h * 0.1, stripeW, h * 0.42);

    // Nose cone
    ctx.fillStyle = "#ff6b1a";
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.56);
    ctx.lineTo(w * 0.32, -h * 0.32);
    ctx.lineTo(-w * 0.32, -h * 0.32);
    ctx.closePath();
    ctx.fill();

    // Window
    ctx.fillStyle = "#9edfff";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.12, w * 0.18, h * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Flame
    const flameH = (20 + flicker) * flameScale;
    const grad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.42 + flameH);
    grad.addColorStop(0, "#ffe566");
    grad.addColorStop(0.45, "#ff9f1c");
    grad.addColorStop(1, "rgba(255, 77, 0, 0.1)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.22, h * 0.42);
    ctx.quadraticCurveTo(0, h * 0.42 + flameH, w * 0.22, h * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff4a8";
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, h * 0.42);
    ctx.quadraticCurveTo(0, h * 0.42 + flameH * 0.65, w * 0.1, h * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawPickupStar(x, y, pulse) {
    const r = CONFIG.STAR_RADIUS * (1 + Math.sin(pulse) * 0.08);
    ctx.save();
    ctx.translate(x, y);
    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.2);
    glow.addColorStop(0, "rgba(255, 244, 160, 0.95)");
    glow.addColorStop(0.45, "rgba(255, 200, 50, 0.55)");
    glow.addColorStop(1, "rgba(255, 160, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe566";
    ctx.strokeStyle = "#fff9c4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
      const ox = Math.cos(a) * r;
      const oy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(ox, oy);
      else ctx.lineTo(ox, oy);
      const a2 = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a2) * r * 0.42, Math.sin(a2) * r * 0.42);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawDashStreaks() {
    const t = performance.now() / 1000;
    ctx.save();
    ctx.strokeStyle = "rgba(180, 210, 255, 0.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const x = (i * 97 + t * 140) % worldW();
      const h = 40 + (i % 5) * 22;
      const y = ((t * 420 + i * 130) % (CONFIG.WORLD_H + h)) - h;
      ctx.globalAlpha = 0.25 + (i % 3) * 0.12;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4, y + h);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlanet(y, emoji) {
    ctx.save();
    ctx.translate(worldW() / 2, y);
    ctx.font = "140px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 0, 0);
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = "#070b18";
    ctx.fillRect(0, 0, worldW(), CONFIG.WORLD_H);

    for (let i = 0; i < game.bgStars.length; i++) {
      const s = game.bgStars[i];
      const tw = 0.5 + 0.22 * Math.sin(s.twinkle);
      ctx.fillStyle = "rgba(210, 225, 255, " + (0.22 + s.spd * 0.18) * tw + ")";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }

    if (phase === "dash") drawDashStreaks();

    const route = getRoute();
    if (phase === "landing" || phase === "dash" || game.planetY > -400) {
      drawPlanet(game.planetY, route.toEmoji);
    }

    for (let i = 0; i < game.pickups.length; i++) {
      const p = game.pickups[i];
      drawPickupStar(p.x, p.y, p.pulse);
    }

    for (let i = 0; i < game.sparkles.length; i++) {
      const sp = game.sparkles[i];
      ctx.fillStyle = "rgba(255, 245, 150, " + clamp(sp.life * 2, 0, 1) + ")";
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }

    for (let i = 0; i < game.obstacles.length; i++) {
      const o = game.obstacles[i];
      const spec = OBSTACLE_TYPES[o.type];
      const oy = o.y;
      const size = Math.max(o.w, o.h);
      ctx.save();
      ctx.translate(o.x, oy);
      ctx.rotate(o.angle);
      const halo = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.72);
      halo.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      halo.addColorStop(0.55, "rgba(220, 230, 255, 0.18)");
      halo.addColorStop(1, "rgba(120, 140, 180, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = "rgba(255, 248, 220, 0.95)";
      ctx.shadowBlur = Math.max(10, size * 0.16);
      ctx.font = size + 'px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(spec.emoji, 0, 0);
      ctx.restore();
    }

    const flash = game.invuln > 0 && game.hitFlash > 0;
    const flameScale = phase === "dash" ? 2.4 : 1;
    drawRocket(game.rocket.x, game.rocket.y, flash, flameScale);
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
    const nx = clamp((cx - rect.left) / rect.width, 0, 1);
    const ny = clamp((cy - rect.top) / rect.height, 0, 1);
    return {
      x: nx * worldW(),
      y: ny * CONFIG.WORLD_H,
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
    if (phase === "running") applyPointerTarget(pointerWorld(e));
  }

  function applyPointerTarget(p) {
    if (phase !== "running") return;
    game.rocket.x = p.x;
    const targetY = p.y - CONFIG.TOUCH_LIFT;
    game.rocket.y = clamp(targetY, CONFIG.ROCKET_Y - CONFIG.ROCKET_Y_FLEX, CONFIG.ROCKET_Y + 12);
  }

  function onPointerMove(e) {
    if (!game.pointerDown) return;
    if (phase !== "running") return;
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
      if (phase === "running" || phase === "landing" || phase === "dash") pauseRun("key");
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
    if (phase === "running" || phase === "landing" || phase === "dash") pauseRun("button");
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
        return phase === "running" || phase === "landing" || phase === "dash";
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

  function playStarCollect(combo) {
    const base = 520 + Math.min(combo, 6) * 45;
    tone(base, 0.12, "sine", 0.06);
    tone(base * 1.35, 0.08, "sine", 0.04);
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

  /** Read-only hooks for E2E observation (no gameplay forcing). */
  window.__rocketRushTestApi = {
    getPhase: function () {
      return phase;
    },
    getView: function () {
      const sx = canvas.width / worldW();
      const sy = canvas.height / CONFIG.WORLD_H;
      return {
        worldW: worldW(),
        worldH: CONFIG.WORLD_H,
        scaleX: sx,
        scaleY: sy,
        uniformScale: Math.abs(sx - sy) < 0.02,
      };
    },
    getState: function () {
      const route = getRoute();
      return {
        lives: game.lives,
        shield: Math.round(game.shield * 10) / 10,
        routeLevel: route.level,
        distance: Math.floor(game.distance),
        distanceGoal: route.distance,
        invuln: game.invuln,
        scrollSpeed: Math.round(game.scrollSpeed),
        speedFactor: Math.round(speedFactor() * 100) / 100,
        obstacleCount: game.obstacles.length,
        lastHitType: lastHitType,
        score: game.score,
        starsCollected: game.starsCollected,
        combo: game.combo,
        dashT: game.dashT,
        dashCount: game.dashCount,
      };
    },
    getRocket: function () {
      return {
        x: game.rocket.x,
        y: game.rocket.y,
        w: CONFIG.ROCKET_W,
        h: CONFIG.ROCKET_H,
        padding: CONFIG.ROCKET_PADDING,
        playY: CONFIG.ROCKET_Y,
      };
    },
    isRocketAtPlayPosition: function () {
      if (phase !== "running") return false;
      const dy = Math.abs(game.rocket.y - CONFIG.ROCKET_Y);
      return dy <= 28 && game.rocket.y > CONFIG.WORLD_H * 0.68;
    },
    getLastLevelLandAt: function () {
      return game.lastLevelLandAt;
    },
    getObstacles: function () {
      return game.obstacles.map(function (o) {
        return { type: o.type, x: o.x, y: o.y, w: o.w, h: o.h };
      });
    },
    getPickups: function () {
      return game.pickups.map(function (p) {
        return { x: p.x, y: p.y, r: CONFIG.STAR_RADIUS };
      });
    },
    getObstacleSpec: function (type) {
      const spec = OBSTACLE_TYPES[type];
      if (!spec) return null;
      return { w: spec.w, h: spec.h, baseDamage: spec.baseDamage };
    },
    expectedDamage: function (type) {
      const spec = OBSTACLE_TYPES[type];
      if (!spec) return 0;
      return Math.round(spec.baseDamage * speedFactor() * 10) / 10;
    },
    getTouchLift: function () {
      return CONFIG.TOUCH_LIFT;
    },
    worldToClient: function (wx, wy) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (wx / worldW()) * rect.width,
        y: rect.top + (wy / CONFIG.WORLD_H) * rect.height,
      };
    },
  };

  configureStartCard();
  resetLevelRun(false);
  renderSoundButton();
  resizeCanvas();
  requestAnimationFrame(loop);
})();