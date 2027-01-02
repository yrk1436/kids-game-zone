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
    STAR_POINTS: 45,
    STAR_COMBO_WINDOW: 1.2,
    STAR_SPAWN_EVERY: [2.3, 4.5],

    HEART_RADIUS: 22,
    HEART_HEAL: 40,
    HEART_LOW_SHIELD: 0.3,
    HEART_COOLDOWN: 20,

    POWER_RADIUS: 24,
    POWER_MAX_PER_LEVEL: 2,
    POWER_SPAWN_EVERY: [20, 36],
    BUBBLE_SHIELD_SECONDS: 5,
    SPEED_BOOST_SECONDS: 4,
    STAR_MAGNET_SECONDS: 8,
    SPEED_BOOST_MULT: 1.45,
    MAGNET_RADIUS: 220,
    MAGNET_PULL: 520,
    REPAIR_SHIELD: 40,

    /** Seconds to complete each level at base scroll speed (no power-ups). Tune distances from these. */
    LEVEL_TARGET_SECONDS: [90, 105, 120, 135, 150, 165, 180, 195, 210, 225],
    /** Matches in-flight speed ramp: scroll = routeSpeed * (1 + ramp * distance/goal) blended with base. */
    LEVEL_DISTANCE_RAMP: 0.35,

    STORAGE_SOUND: "badri.rocket-rush.sound",
    STORAGE_HOWTO: "badri.rocket-rush.howto",
    STORAGE_TOTAL_STARS: "badri.game-zone.totalStars",
    STORAGE_HANGAR: "badri.rocket-rush.hangar",
    STORAGE_PROGRESS_LEGACY: "badri.rocket-rush.progress",
    STORAGE_BOSS_BEAT: "badri.rocket-rush.bossBeat",

    /** Asteroid King — target ~2–3 min at BOSS_PLAYER_BULLET_DAMAGE / BOSS_PLAYER_FIRE_EVERY. */
    BOSS_MAX_HEALTH: 1500,
    BOSS_PLAYER_BULLET_DAMAGE: 2,
    BOSS_PLAYER_FIRE_EVERY: 0.2,
    BOSS_DRIFT_SPEED: 40,
    BOSS_BODY_Y: 195,
    BOSS_WARN_TIME: 0.58,
    BOSS_COOLDOWN_STAGE1: 2.35,
    BOSS_COOLDOWN_STAGE2: 1.7,
    BOSS_COOLDOWN_STAGE3: 1.25,
    BOSS_BURST_GAP: 0.34,
    BOSS_BIG_SPLIT_Y: 430,
    BOSS_SHOT_SMALL_DAMAGE: 14,
    BOSS_SHOT_BIG_DAMAGE: 22,
    BOSS_POWER_SPAWN_EVERY: [16, 30],
    BOSS_STAR_SPAWN_EVERY: [3.2, 5.8],
    BOSS_EXPLODE_SECONDS: 1.45,
  };

  function levelRampTimeIntegral() {
    const k = CONFIG.LEVEL_DISTANCE_RAMP;
    return Math.log(1 + k) / k;
  }

  function distanceForTargetSeconds(seconds, scrollSpeed) {
    return Math.round((seconds * scrollSpeed) / levelRampTimeIntegral());
  }

  function estimateLevelSeconds(distance, scrollSpeed) {
    return (distance / scrollSpeed) * levelRampTimeIntegral();
  }

  /** Lifetime collectible stars on this device (all Game Zone games). */
  const ROCKET_UNLOCKS = [
    { id: "blaze", name: "Blaze", starsRequired: 0, bossOnly: false },
    { id: "comet", name: "Comet", starsRequired: 22, bossOnly: false },
    { id: "nebula", name: "Nebula", starsRequired: 60, bossOnly: false },
    { id: "streak", name: "Streak", starsRequired: 130, bossOnly: false },
    { id: "golden", name: "Golden", starsRequired: 999999, bossOnly: true, lockNote: "Beat the Asteroid King" },
  ];

  const POWERUP_TYPES = {
    repair: {
      id: "repair",
      label: "Shield Repair",
      icon: "🛠️",
      bubble: ["#9cf0ff", "#4ec8e8"],
      weight: 30,
      timed: false,
    },
    bubble: {
      id: "bubble",
      label: "Bubble Shield",
      icon: "🫧",
      bubble: ["#e8f4ff", "#8ec8ff"],
      weight: 14,
      timed: true,
      duration: CONFIG.BUBBLE_SHIELD_SECONDS,
    },
    speed: {
      id: "speed",
      label: "Speed Boost",
      icon: "⚡",
      bubble: ["#fff4a8", "#ffb347"],
      weight: 28,
      timed: true,
      duration: CONFIG.SPEED_BOOST_SECONDS,
    },
    magnet: {
      id: "magnet",
      label: "Star Magnet",
      icon: "🧲",
      bubble: ["#e8c8ff", "#b47aff"],
      weight: 28,
      timed: true,
      duration: CONFIG.STAR_MAGNET_SECONDS,
    },
  };

  const OBSTACLE_TYPES = {
    junk: { id: "junk", baseDamage: 5, w: 30, h: 26, spin: 0, drift: 55 },
    meteorSmall: { id: "meteorSmall", baseDamage: 10, w: 34, h: 34, emoji: "☄️", spin: 3 },
    meteorMed: { id: "meteorMed", baseDamage: 20, w: 50, h: 50, emoji: "🌑", spin: 2 },
    satellite: { id: "satellite", baseDamage: 15, w: 54, h: 28, emoji: "📡", spin: 1, drift: 90 },
    asteroidBig: { id: "asteroidBig", baseDamage: 35, w: 96, h: 96, emoji: "🪨", spin: 0.8 },
    meteorStreak: { id: "meteorStreak", baseDamage: 8, w: 16, h: 42, emoji: "☄️", spin: 10, streak: true },
    ringIce: { id: "ringIce", baseDamage: 18, w: 46, h: 28, emoji: "🧊", spin: 1.4 },
    icyChunk: { id: "icyChunk", baseDamage: 16, w: 38, h: 32, emoji: "🧊", spin: 0.55 },
  };

  /** Starting planet per route index (for continue / planet picker). */
  const PLANET_STARTS = [
    { name: "Earth", emoji: "🌍", icon: "earth" },
    { name: "Moon", emoji: "🌙", icon: "moon" },
    { name: "Mars", emoji: "🔴", icon: "mars" },
    { name: "Jupiter", emoji: "🟠", icon: "jupiter" },
    { name: "Saturn", emoji: "🪐", icon: "saturn" },
    { name: "Uranus", emoji: "🩵", icon: "uranus" },
    { name: "Neptune", emoji: "🔵", icon: "neptune" },
    { name: "Pluto", emoji: "❄️", icon: "pluto" },
    { name: "Haumea", emoji: "🏈", icon: "haumea" },
    { name: "Makemake", emoji: "🟤", icon: "makemake" },
    { name: "Eris", emoji: "🤍", icon: "eris" },
  ];

  function planetBadge(iconKey) {
    const p = PLANET_STARTS.find(function (x) {
      return x.icon === iconKey;
    });
    return p ? p.emoji : "🪐";
  }

  /** @type {Array<object>} */
  const ROUTES = [
    {
      level: 1,
      from: "Earth",
      to: "Moon",
      fromEmoji: "🌍",
      toEmoji: "🌙",
      toPlanet: "moon",
      welcome: "Welcome to the Moon!",
      distance: 0,
      scrollSpeed: 195,
      spawnEvery: [0.62, 1.12],
      pool: ["junk", "junk", "meteorSmall", "meteorSmall"],
      twist: null,
    },
    {
      level: 2,
      from: "Moon",
      to: "Mars",
      fromEmoji: "🌙",
      toEmoji: "🔴",
      toPlanet: "mars",
      welcome: "Welcome to Mars!",
      distance: 0,
      scrollSpeed: 230,
      spawnEvery: [0.45, 0.9],
      pool: ["junk", "meteorSmall", "meteorSmall", "meteorMed", "satellite"],
      twist: null,
    },
    {
      level: 3,
      from: "Mars",
      to: "Jupiter",
      fromEmoji: "🔴",
      toEmoji: "🟠",
      toPlanet: "jupiter",
      welcome: "Welcome to Jupiter!",
      distance: 0,
      scrollSpeed: 265,
      spawnEvery: [0.38, 0.78],
      pool: ["meteorMed", "meteorMed", "satellite", "asteroidBig", "asteroidBig"],
      twist: null,
    },
    {
      level: 4,
      from: "Jupiter",
      to: "Saturn",
      fromEmoji: "🪐",
      toEmoji: "🪐",
      toPlanet: "saturn",
      welcome: "Welcome to Saturn!",
      distance: 0,
      scrollSpeed: 295,
      spawnEvery: [0.36, 0.7],
      pool: ["meteorSmall", "meteorMed", "satellite"],
      twist: "meteorShower",
    },
    {
      level: 5,
      from: "Saturn",
      to: "Uranus",
      fromEmoji: "🪐",
      toEmoji: "🩵",
      toPlanet: "uranus",
      welcome: "Welcome to Uranus!",
      distance: 0,
      scrollSpeed: 318,
      spawnEvery: [0.3, 0.62],
      pool: ["ringIce", "satellite", "satellite"],
      twist: "ringGap",
    },
    {
      level: 6,
      from: "Uranus",
      to: "Neptune",
      fromEmoji: "🩵",
      toEmoji: "🔵",
      toPlanet: "neptune",
      welcome: "Welcome to Neptune!",
      distance: 0,
      scrollSpeed: 342,
      spawnEvery: [0.27, 0.55],
      pool: ["junk", "junk", "meteorMed", "satellite", "meteorSmall"],
      twist: "junkField",
    },
    {
      level: 7,
      from: "Neptune",
      to: "Pluto",
      fromEmoji: "🔵",
      toEmoji: "❄️",
      toPlanet: "pluto",
      welcome: "Welcome to Pluto!",
      distance: 0,
      scrollSpeed: 372,
      spawnEvery: [0.24, 0.48],
      pool: ["meteorMed", "asteroidBig", "satellite", "junk", "meteorSmall"],
      twist: null,
    },
    {
      level: 8,
      from: "Pluto",
      to: "Haumea",
      fromEmoji: "❄️",
      toEmoji: "🏈",
      toPlanet: "haumea",
      welcome: "Welcome to Haumea!",
      distance: 0,
      scrollSpeed: 398,
      spawnEvery: [0.22, 0.44],
      pool: ["icyChunk", "icyChunk", "ringIce", "meteorSmall"],
      twist: "icySides",
    },
    {
      level: 9,
      from: "Haumea",
      to: "Makemake",
      fromEmoji: "🏈",
      toEmoji: "🟤",
      toPlanet: "makemake",
      welcome: "Welcome to Makemake!",
      distance: 0,
      scrollSpeed: 425,
      spawnEvery: [0.2, 0.4],
      pool: ["junk", "junk", "junk", "meteorSmall"],
      twist: "junkLanes",
    },
    {
      level: 10,
      from: "Makemake",
      to: "Eris",
      fromEmoji: "🟤",
      toEmoji: "🤍",
      toPlanet: "eris",
      welcome: "Welcome to Eris!",
      distance: 0,
      scrollSpeed: 455,
      spawnEvery: [0.18, 0.36],
      pool: ["meteorMed", "asteroidBig", "satellite", "junk", "meteorSmall", "ringIce"],
      twist: "finalRun",
    },
  ];

  for (let ri = 0; ri < ROUTES.length; ri++) {
    const sec = CONFIG.LEVEL_TARGET_SECONDS[ri];
    if (sec) ROUTES[ri].distance = distanceForTargetSeconds(sec, ROUTES[ri].scrollSpeed);
  }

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
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const gameOverStars = document.getElementById("gameOverStars");
  const endOverlay = document.getElementById("endOverlay");
  const startHowto = document.getElementById("startHowto");
  const startBrief = document.getElementById("startBrief");
  const startHelpButton = document.getElementById("startHelpButton");
  const hangarButton = document.getElementById("hangarButton");
  const hangarOverlay = document.getElementById("hangarOverlay");
  const hangarList = document.getElementById("hangarList");
  const hangarStarTotal = document.getElementById("hangarStarTotal");
  const closeHangar = document.getElementById("closeHangar");
  const powerFxHud = document.getElementById("powerFxHud");

  /** @type {"ready"|"running"|"paused"|"help"|"dash"|"landing"|"boss"|"gameOver"|"complete"|"victory"} */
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
    wavePhase: "idle",
    waveTimer: 0,
    showerCooldown: 2.5,
    icySideTimer: 0.8,
    warnFlash: 0,

    rocket: {
      x: CONFIG.WORLD_W / 2,
      y: CONFIG.ROCKET_Y,
      vx: 0,
    },

    obstacles: [],
    pickups: [],
    heartPickup: null,
    heartCooldown: 4,
    powerBubble: null,
    powerSpawnTimer: 6,
    powerUpsThisLevel: 0,
    fx: { bubble: 0, speed: 0, magnet: 0 },
    selectedRocket: "blaze",
    sparkles: [],
    bgStars: [],
    planetY: -280,
    landingT: 0,
    toastT: 0,
    bannerText: "",

    pointerDown: false,
    pointerId: -1,
    keys: { left: false, right: false },

    bossActive: false,
    boss: null,
    playerBullets: [],
    bossShots: [],
    journeyKeepAlive: false,
  };

  function getRoute() {
    return ROUTES[game.routeIndex] || ROUTES[ROUTES.length - 1];
  }

  function isGameplayActive() {
    return phase === "running" || phase === "landing" || phase === "dash" || phase === "boss";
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
      !endOverlay.classList.contains("is-hidden") ||
      (gameOverOverlay && !gameOverOverlay.classList.contains("is-hidden")) ||
      (hangarOverlay && !hangarOverlay.classList.contains("is-hidden"))
    );
  }

  function speedFactor() {
    const base = ROUTES[0].scrollSpeed;
    const top = ROUTES[ROUTES.length - 1].scrollSpeed;
    const t = clamp((game.scrollSpeed - base) / (top - base), 0, 1);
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
    game.heartPickup = null;
    game.heartCooldown = 4;
    game.powerBubble = null;
    game.powerSpawnTimer = randRange(8, 16);
    game.powerUpsThisLevel = 0;
    game.fx.bubble = 0;
    game.fx.speed = 0;
    game.fx.magnet = 0;
    game.sparkles.length = 0;
    game.bossActive = false;
    game.boss = null;
    game.playerBullets.length = 0;
    game.bossShots.length = 0;
    updateFxHud();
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
    resetTwistState();
    updateHud();
  }

  function beginRoute(index) {
    game.routeIndex = clamp(index, 0, ROUTES.length - 1);
    game.selectedRocket = loadHangar().selected;
    if (!isRocketUnlocked(game.selectedRocket)) game.selectedRocket = "blaze";
    resetLevelRun(true);
    const route = getRoute();
    distancePlanet.textContent = planetBadge(route.toPlanet) || route.toEmoji;
    routeValue.textContent = String(route.level);
    hideOverlay(endOverlay);
    showLevelMessage(route.fromEmoji + " → " + route.toEmoji + " — Go!", true);
    primeRouteTwist(getRoute());
  }

  function primeRouteTwist(route) {
    if (!route || !route.twist) return;
    if (route.twist === "ringGap") {
      spawnRingGapRow();
      game.spawnTimer = Math.min(game.spawnTimer, 0.25);
    }
    if (route.twist === "meteorShower") {
      game.showerCooldown = Math.min(game.showerCooldown, 2.2);
    }
  }

  function startRun() {
    launchFromRoute(0);
  }

  function pauseRun(reason) {
    if (phase !== "running" && phase !== "landing" && phase !== "dash" && phase !== "boss") return;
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
    else if (helpReturnPhase === "boss") phase = "boss";
    else phase = "running";
    pauseReason = "";
    lastTime = 0;
  }

  function showHelp(fromStart) {
    if (phase === "running" || phase === "landing" || phase === "dash" || phase === "boss") {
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
    if (
      helpReturnPhase === "running" ||
      helpReturnPhase === "landing" ||
      helpReturnPhase === "dash" ||
      helpReturnPhase === "boss"
    ) {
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

  function purgeLegacyPlanetProgress() {
    try {
      window.localStorage.removeItem(CONFIG.STORAGE_PROGRESS_LEGACY);
    } catch (e) {}
  }

  function loadBossBeat() {
    try {
      return window.localStorage.getItem(CONFIG.STORAGE_BOSS_BEAT) === "1";
    } catch (e) {
      return false;
    }
  }

  function saveBossBeat() {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_BOSS_BEAT, "1");
    } catch (e) {}
  }

  function loadTotalStars() {
    try {
      const n = parseInt(window.localStorage.getItem(CONFIG.STORAGE_TOTAL_STARS), 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveTotalStars(n) {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_TOTAL_STARS, String(Math.max(0, Math.floor(n))));
    } catch (e) {}
  }

  function addLifetimeStar() {
    const next = loadTotalStars() + 1;
    saveTotalStars(next);
    checkRocketUnlocks(next);
    return next;
  }

  function loadHangar() {
    try {
      const raw = window.localStorage.getItem(CONFIG.STORAGE_HANGAR);
      if (!raw) return { selected: "blaze" };
      const data = JSON.parse(raw);
      return { selected: data.selected || "blaze" };
    } catch (e) {
      return { selected: "blaze" };
    }
  }

  function saveHangar(selectedId) {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_HANGAR, JSON.stringify({ selected: selectedId }));
    } catch (e) {}
    game.selectedRocket = selectedId;
  }

  function rocketDef(id) {
    for (let i = 0; i < ROCKET_UNLOCKS.length; i++) {
      if (ROCKET_UNLOCKS[i].id === id) return ROCKET_UNLOCKS[i];
    }
    return ROCKET_UNLOCKS[0];
  }

  function isRocketUnlocked(id) {
    const def = rocketDef(id);
    if (def.bossOnly) return loadBossBeat();
    if (def.starsRequired <= 0) return true;
    return loadTotalStars() >= def.starsRequired;
  }

  function unlockGoldenRocketBanner() {
    saveBossBeat();
    const seen = loadUnlockSeen();
    if (!seen.golden) {
      seen.golden = true;
      saveUnlockSeen(seen);
      showLevelMessage("🚀 Golden rocket unlocked: Beat the Asteroid King!", false);
      game.toastT = CONFIG.TOAST_SECONDS;
    }
  }

  function selectRocket(id) {
    if (!isRocketUnlocked(id)) return false;
    saveHangar(id);
    updateHangarUi();
    return true;
  }

  function checkRocketUnlocks(total) {
    const seen = loadUnlockSeen();
    let changed = false;
    for (let i = 0; i < ROCKET_UNLOCKS.length; i++) {
      const r = ROCKET_UNLOCKS[i];
      if (r.bossOnly || r.starsRequired <= 0) continue;
      if (total >= r.starsRequired && !seen[r.id]) {
        seen[r.id] = true;
        changed = true;
        showLevelMessage("🚀 New rocket unlocked: " + r.name + "!", false);
        game.toastT = CONFIG.TOAST_SECONDS;
      }
    }
    if (changed) saveUnlockSeen(seen);
  }

  function loadUnlockSeen() {
    try {
      const raw = window.localStorage.getItem(CONFIG.STORAGE_HANGAR + ".seen");
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveUnlockSeen(obj) {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_HANGAR + ".seen", JSON.stringify(obj));
    } catch (e) {}
  }

  function pickPowerType() {
    let total = 0;
    const keys = Object.keys(POWERUP_TYPES);
    for (let i = 0; i < keys.length; i++) total += POWERUP_TYPES[keys[i]].weight;
    let roll = Math.random() * total;
    for (let i = 0; i < keys.length; i++) {
      const t = POWERUP_TYPES[keys[i]];
      roll -= t.weight;
      if (roll <= 0) return t.id;
    }
    return "repair";
  }

  function spawnPowerBubble() {
    if (game.powerBubble) return;
    if (game.powerUpsThisLevel >= CONFIG.POWER_MAX_PER_LEVEL) return;
    const type = pickPowerType();
    const r = CONFIG.POWER_RADIUS;
    game.powerBubble = {
      type: type,
      x: randRange(r + 32, worldW() - r - 32),
      y: -r - randRange(24, 90),
      vy: randRange(85, 150) + game.scrollSpeed * 0.14,
      pulse: Math.random() * Math.PI * 2,
    };
    game.powerUpsThisLevel += 1;
  }

  function applyPowerUp(typeId) {
    const spec = POWERUP_TYPES[typeId];
    if (!spec) return;
    showLevelMessage(spec.icon + " " + spec.label + "!", true);
    if (typeId === "repair") {
      game.shield = clamp(game.shield + CONFIG.REPAIR_SHIELD, 0, CONFIG.MAX_SHIELD);
      tone(360, 0.12, "sine", 0.06);
      updateHud();
      updateFxHud();
      return;
    }
    if (game.fx[typeId] > 0) return;
    game.fx[typeId] = spec.duration;
    if (typeId === "bubble") tone(520, 0.1, "sine", 0.05);
    if (typeId === "speed") tone(640, 0.12, "triangle", 0.06);
    if (typeId === "magnet") tone(440, 0.1, "square", 0.04);
    updateFxHud();
  }

  function updateFxHud() {
    if (!powerFxHud) return;
    const bits = [];
    if (game.fx.bubble > 0) bits.push("🫧 " + game.fx.bubble.toFixed(1) + "s");
    if (game.fx.speed > 0) bits.push("⚡ " + game.fx.speed.toFixed(1) + "s");
    if (game.fx.magnet > 0) bits.push("🧲 " + game.fx.magnet.toFixed(1) + "s");
    powerFxHud.textContent = bits.join("  ");
    powerFxHud.classList.toggle("is-hidden", bits.length === 0);
  }

  function resetTwistState() {
    game.wavePhase = "idle";
    game.waveTimer = 0;
    game.showerCooldown = randRange(2.8, 5.2);
    game.warnFlash = 0;
    game.icySideTimer = randRange(0.6, 1.2);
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
    purgeLegacyPlanetProgress();
    rebuildHangar();
    if (hangarStarTotal) {
      const total = loadTotalStars();
      hangarStarTotal.textContent = total + " ⭐ collected (all games)";
    }
  }

  function rebuildHangar() {
    if (!hangarList) return;
    hangarList.innerHTML = "";
    const total = loadTotalStars();
    const selected = loadHangar().selected;
    for (let i = 0; i < ROCKET_UNLOCKS.length; i++) {
      const r = ROCKET_UNLOCKS[i];
      const unlocked = isRocketUnlocked(r.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "hangar-card";
      card.dataset.rocketId = r.id;
      card.setAttribute("data-testid", "hangar-rocket-" + r.id);
      if (r.id === selected) card.classList.add("hangar-card--selected");
      if (!unlocked) card.classList.add("hangar-card--locked");

      let status = "Locked";
      if (!unlocked) status = "Locked";
      else if (r.id === selected) status = "Selected";
      else status = "Unlocked";

      const pct =
        !r.bossOnly && r.starsRequired > 0
          ? Math.round((Math.min(total, r.starsRequired) / r.starsRequired) * 100)
          : 0;
      const progText =
        r.bossOnly && r.lockNote
          ? r.lockNote
          : r.starsRequired > 0 && !unlocked
            ? Math.min(total, r.starsRequired) + " / " + r.starsRequired + " stars"
            : r.starsRequired > 0
              ? r.starsRequired + " / " + r.starsRequired + " stars"
              : "";

      const showBar = !r.bossOnly && r.starsRequired > 0 && !unlocked;
      card.innerHTML =
        '<span class="hangar-card__preview" data-rocket-preview="' +
        r.id +
        '"></span>' +
        '<span class="hangar-card__name">' +
        r.name +
        "</span>" +
        '<span class="hangar-card__status hangar-card__status--' +
        status.toLowerCase() +
        '">' +
        status +
        "</span>" +
        (showBar
          ? '<div class="hangar-card__bar" aria-hidden="true"><div class="hangar-card__bar-fill" style="width:' +
            pct +
            '%"></div></div>'
          : "") +
        '<span class="hangar-card__prog">' +
        (r.bossOnly ? r.lockNote : progText) +
        "</span>";
      if (unlocked) {
        card.addEventListener("click", function () {
          selectRocket(r.id);
          rebuildHangar();
        });
      }
      hangarList.appendChild(card);
    }
    drawHangarPreviews();
  }

  function drawHangarPreviews() {
    if (!hangarList) return;
    const nodes = hangarList.querySelectorAll("[data-rocket-preview]");
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i].getAttribute("data-rocket-preview");
      const c = document.createElement("canvas");
      c.width = 72;
      c.height = 76;
      c.className = "hangar-card__canvas";
      const cx = c.getContext("2d");
      drawRocketPreview(cx, id, 36, 40);
      nodes[i].innerHTML = "";
      nodes[i].appendChild(c);
    }
  }

  function launchFromRoute(index) {
    if (hangarOverlay) hideOverlay(hangarOverlay);
    hideOverlay(startOverlay);
    hideOverlay(pauseOverlay);
    hideOverlay(helpOverlay);
    if (gameOverOverlay) hideOverlay(gameOverOverlay);
    hideOverlay(endOverlay);
    markHowtoSeen();
    beginRoute(index);
    phase = "running";
    pauseReason = "";
  }

  function updateHud() {
    const pct = clamp(game.shield / CONFIG.MAX_SHIELD, 0, 1);
    shieldFill.style.width = Math.round(pct * 100) + "%";
    shieldLabel.textContent = "Shield " + Math.ceil(game.shield) + "%";
    shieldBar.classList.remove("is-yellow", "is-red");
    if (pct <= 0.35) shieldBar.classList.add("is-red");
    else if (pct <= 0.65) shieldBar.classList.add("is-yellow");

    const route = getRoute();
    if (phase === "boss" && game.boss) {
      const bossPct = clamp(game.boss.health / game.boss.maxHealth, 0, 1);
      distanceFill.style.height = Math.round(bossPct * 100) + "%";
      routeValue.textContent = "👑";
      distancePlanet.textContent = "🌌";
    } else {
      const distPct = route.distance > 0 ? clamp(game.distance / route.distance, 0, 1) : 0;
      distanceFill.style.height = Math.round(distPct * 100) + "%";
      routeValue.textContent = String(route.level);
      distancePlanet.textContent = planetBadge(route.toPlanet) || route.toEmoji;
    }

    const hearts = [];
    for (let i = 0; i < CONFIG.MAX_LIVES; i++) hearts.push(i < game.lives ? "❤️" : "🖤");
    livesValue.textContent = hearts.join("");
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

  function spawnObstacle(forceType, opts) {
    opts = opts || {};
    const route = getRoute();
    const typeId = forceType || pick(route.pool);
    const spec = OBSTACLE_TYPES[typeId];
    if (!spec) return null;
    const margin = 30;
    let spin = 0;
    if (typeId !== "junk" && spec.spin) spin = spec.spin * (Math.random() > 0.5 ? 1 : -1);
    const obs = {
      type: typeId,
      x: opts.x != null ? opts.x : randRange(margin + spec.w / 2, worldW() - margin - spec.w / 2),
      y: opts.y != null ? opts.y : -spec.h - randRange(10, 80),
      vy: randRange(120, 200) + game.scrollSpeed * 0.28 + (opts.vyBoost || 0),
      angle: Math.random() * Math.PI * 2,
      spin: spin,
      drift: spec.drift ? (Math.random() > 0.5 ? 1 : -1) * spec.drift : 0,
      w: spec.w,
      h: spec.h,
      streak: !!spec.streak,
    };
    if (spec.streak) {
      obs.vy += 160 + game.scrollSpeed * 0.35;
    }
    game.obstacles.push(obs);
    return obs;
  }

  function spawnRingGapRow() {
    const spec = OBSTACLE_TYPES.ringIce;
    const gapW = worldW() * 0.36;
    const gapCenter = worldW() / 2 + randRange(-worldW() * 0.08, worldW() * 0.08);
    const y = -spec.h - randRange(20, 60);
    const leftX = gapCenter - gapW / 2 - spec.w * 0.55;
    const rightX = gapCenter + gapW / 2 + spec.w * 0.55;
    spawnObstacle("ringIce", { x: leftX, y: y });
    spawnObstacle("ringIce", { x: rightX, y: y });
    if (Math.random() < 0.55) {
      spawnObstacle("satellite", { x: gapCenter + randRange(-40, 40), y: y - 40 });
    }
  }

  function spawnMeteorShower() {
    const count = 9 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      spawnObstacle("meteorStreak", { vyBoost: 140 + i * 8 });
    }
  }

  function spawnIcySideChunk() {
    const spec = OBSTACLE_TYPES.icyChunk;
    const fromLeft = Math.random() > 0.5;
    const x = fromLeft ? -spec.w * 0.5 : worldW() + spec.w * 0.5;
    const y = randRange(CONFIG.WORLD_H * 0.08, CONFIG.WORLD_H * 0.55);
    const toward = fromLeft ? 1 : -1;
    game.obstacles.push({
      type: "icyChunk",
      x: x,
      y: y,
      vy: randRange(70, 120) + game.scrollSpeed * 0.12,
      vx: toward * randRange(95, 155),
      angle: Math.random() * Math.PI,
      spin: Math.random() > 0.35 ? 0.45 * (Math.random() > 0.5 ? 1 : -1) : 0,
      drift: 0,
      w: spec.w,
      h: spec.h,
      streak: false,
    });
  }

  function spawnJunkLanes() {
    const gapW = worldW() * 0.3;
    const gapCenter = worldW() / 2 + randRange(-worldW() * 0.05, worldW() * 0.05);
    const baseY = -36;
    for (let row = 0; row < 4; row++) {
      const y = baseY - row * 28;
      for (let col = 0; col < 3; col++) {
        const xLeft = gapCenter - gapW / 2 - 34 - col * 32;
        const xRight = gapCenter + gapW / 2 + 34 + col * 32;
        if (xLeft > 24) spawnObstacle("junk", { x: xLeft, y: y });
        if (xRight < worldW() - 24) spawnObstacle("junk", { x: xRight, y: y });
      }
    }
  }

  function updateRouteTwist(dt, route) {
    if (!route.twist) return;
    if (route.twist === "icySides") {
      game.icySideTimer -= dt;
      if (game.icySideTimer <= 0) {
        spawnIcySideChunk();
        if (Math.random() < 0.4) spawnIcySideChunk();
        game.icySideTimer = randRange(1.05, 1.85);
      }
      return;
    }
    if (route.twist === "meteorShower") {
      if (game.warnFlash > 0) game.warnFlash -= dt;
      game.showerCooldown -= dt;
      if (game.wavePhase === "warn") {
        game.waveTimer -= dt;
        game.warnFlash = Math.max(game.warnFlash, 0.35);
        if (game.waveTimer <= 0) {
          game.wavePhase = "burst";
          spawnMeteorShower();
          game.wavePhase = "idle";
          game.showerCooldown = randRange(4, 7.5);
        }
        return;
      }
      if (game.showerCooldown <= 0 && game.wavePhase === "idle") {
        game.wavePhase = "warn";
        game.waveTimer = 0.72;
        game.warnFlash = 0.72;
        playWaveWarn();
      }
    }
  }

  function playWaveWarn() {
    tone(440, 0.08, "square", 0.035);
    tone(660, 0.1, "square", 0.03);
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
    addLifetimeStar();
    addStarSparkles(pick.x, pick.y);
    playStarCollect(game.combo);
    updateHud();
  }

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh, pad) {
    pad = pad || 0;
    const obsPad = 6;
    return (
      ax - aw / 2 + pad < bx + bw / 2 + obsPad &&
      ax + aw / 2 - pad > bx - bw / 2 - obsPad &&
      ay - ah / 2 + pad < by + bh / 2 + obsPad &&
      ay + ah / 2 - pad > by - bh / 2 - obsPad
    );
  }

  function canTakeDamage() {
    return (phase === "running" || phase === "boss") && game.invuln <= 0 && game.fx.bubble <= 0;
  }

  function smashJunk(o, i) {
    game.obstacles.splice(i, 1);
    for (let k = 0; k < 6; k++) {
      game.sparkles.push({
        x: o.x,
        y: o.y,
        vx: randRange(-160, 160),
        vy: randRange(-120, 80),
        life: randRange(0.2, 0.45),
      });
    }
    tone(280, 0.06, "square", 0.04);
  }

  function applyHit(spec) {
    if (!canTakeDamage()) return;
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

  function bossStageFromHealth() {
    if (!game.boss) return 1;
    const r = game.boss.health / game.boss.maxHealth;
    if (r > 0.66) return 1;
    if (r > 0.33) return 2;
    return 3;
  }

  function resetBossFightCore() {
    game.boss = {
      health: CONFIG.BOSS_MAX_HEALTH,
      maxHealth: CONFIG.BOSS_MAX_HEALTH,
      x: worldW() / 2,
      drift: 1,
      mouthGlow: 0,
      attackPhase: "cooldown",
      attackTimer: 1.1,
      burstLeft: 0,
      playerFireCd: 0,
      explodeT: 0,
    };
    game.playerBullets.length = 0;
    game.bossShots.length = 0;
    game.obstacles.length = 0;
    game.powerBubble = null;
    game.powerUpsThisLevel = 0;
    game.powerSpawnTimer = randRange(6, 14);
    game.starSpawnTimer = randRange(1.2, 2.4);
    game.heartPickup = null;
    game.heartCooldown = 5;
    game.scrollSpeed = ROUTES[ROUTES.length - 1].scrollSpeed;
  }

  function startBossFight() {
    game.bossActive = true;
    game.pointerDown = false;
    game.distance = 0;
    resetRocketToPlayPosition();
    resetBossFightCore();
    game.shield = clamp(game.shield + CONFIG.LAND_SHIELD_BONUS, 0, CONFIG.MAX_SHIELD);
    if (distancePlanet) distancePlanet.textContent = "🌌";
    if (routeValue) routeValue.textContent = "👑";
    showLevelMessage("👑 Asteroid King — Galaxy Gate!", true);
    phase = "boss";
    pauseReason = "";
    lastTime = 0;
    updateHud();
    if (E2E_MODE) {
      stage.dataset.rocketBoss = "1";
      if (game.boss) game.boss.attackTimer = 0.25;
    }
  }

  function showVictoryScreen() {
    phase = "victory";
    game.bossActive = false;
    if (E2E_MODE) delete stage.dataset.rocketBoss;
    unlockGoldenRocketBanner();
    configureStartCard();
    const endTitle = document.getElementById("endTitle");
    const endText = document.getElementById("endText");
    const victoryStars = document.getElementById("victoryStars");
    if (endTitle) endTitle.textContent = "Galaxy Gate Open!";
    if (endText) endText.textContent = "The Asteroid King crumbled! You opened the Galaxy Gate.";
    if (victoryStars) victoryStars.textContent = String(game.starsCollected);
    showOverlay(endOverlay);
  }

  function spawnBossProjectile(kind, x, y) {
    const isBig = kind === "big";
    const w = isBig ? 58 : 30;
    const h = isBig ? 58 : 30;
    game.bossShots.push({
      kind: kind,
      x: x,
      y: y,
      vy: isBig ? 210 : randRange(175, 235),
      vx: randRange(-30, 30),
      w: w,
      h: h,
      angle: 0,
      spin: randRange(-2, 2),
      split: false,
      damage: isBig ? CONFIG.BOSS_SHOT_BIG_DAMAGE : CONFIG.BOSS_SHOT_SMALL_DAMAGE,
    });
  }

  function fireBossAttackShot() {
    if (!game.boss) return;
    const stage = bossStageFromHealth();
    const mx = game.boss.x;
    const my = CONFIG.BOSS_BODY_Y + 52;
    if (stage === 3) spawnBossProjectile("big", mx, my);
    else spawnBossProjectile("small", mx + randRange(-28, 28), my);
    tone(120 + stage * 18, 0.1, "sawtooth", 0.05);
  }

  function beginBossWarn() {
    if (!game.boss) return;
    game.boss.attackPhase = "warn";
    game.boss.attackTimer = CONFIG.BOSS_WARN_TIME;
    game.boss.mouthGlow = 1;
  }

  function tickBossAttack(dt) {
    if (!game.boss || game.boss.explodeT > 0) return;
    const stage = bossStageFromHealth();
    const cooldown =
      stage === 1 ? CONFIG.BOSS_COOLDOWN_STAGE1 : stage === 2 ? CONFIG.BOSS_COOLDOWN_STAGE2 : CONFIG.BOSS_COOLDOWN_STAGE3;

    if (game.boss.attackPhase === "cooldown") {
      game.boss.attackTimer -= dt;
      if (game.boss.attackTimer <= 0) {
        game.boss.burstLeft = stage === 2 ? 3 : 1;
        beginBossWarn();
      }
      return;
    }

    if (game.boss.attackPhase === "gap") {
      game.boss.attackTimer -= dt;
      if (game.boss.attackTimer <= 0) beginBossWarn();
      return;
    }

    if (game.boss.attackPhase === "warn") {
      game.boss.attackTimer -= dt;
      game.boss.mouthGlow = clamp(game.boss.attackTimer / CONFIG.BOSS_WARN_TIME, 0.12, 1);
      if (game.boss.attackTimer <= 0) {
        game.boss.mouthGlow = 0;
        fireBossAttackShot();
        game.boss.burstLeft -= 1;
        if (game.boss.burstLeft > 0) {
          game.boss.attackPhase = "gap";
          game.boss.attackTimer = CONFIG.BOSS_BURST_GAP;
        } else {
          game.boss.attackPhase = "cooldown";
          game.boss.attackTimer = cooldown;
        }
      }
    }
  }

  function applyBossHitDamage(dmg) {
    if (!canTakeDamage()) return;
    game.shield -= dmg;
    game.invuln = CONFIG.INVULN_TIME;
    game.hitFlash = 0.35;
    game.shake = 0.4;
    lastHitType = "bossShot";
    playBump();
    if (game.shield <= 0) {
      game.shield = 0;
      loseLife();
    }
    updateHud();
  }

  function updateBossFight(dt) {
    if (!game.boss) return;

    if (game.toastT > 0) {
      game.toastT -= dt;
      if (game.toastT <= 0) hideLevelToast();
    }

    if (game.boss.explodeT > 0) {
      game.boss.explodeT -= dt;
      for (let i = 0; i < game.bgStars.length; i++) {
        game.bgStars[i].twinkle += dt * 4;
      }
      if (game.boss.explodeT <= 0) showVictoryScreen();
      updateHud();
      return;
    }

    const half = CONFIG.ROCKET_W / 2 + 8;
    const keySpeed = 420;
    if (game.keys.left) game.rocket.vx = -keySpeed;
    else if (game.keys.right) game.rocket.vx = keySpeed;
    else if (!game.pointerDown) game.rocket.vx *= 0.85;
    game.rocket.x += game.rocket.vx * dt;
    game.rocket.x = clamp(game.rocket.x, half, worldW() - half);

    if (game.pointerDown) {
      const flex = CONFIG.ROCKET_Y_FLEX * 0.35;
      game.rocket.y = clamp(game.rocket.y, CONFIG.ROCKET_Y - flex, CONFIG.ROCKET_Y + 10);
    } else {
      game.rocket.y = lerp(game.rocket.y, CONFIG.ROCKET_Y, dt * 3.5);
    }

    game.boss.x += game.boss.drift * CONFIG.BOSS_DRIFT_SPEED * dt;
    const margin = 150;
    if (game.boss.x < margin) {
      game.boss.x = margin;
      game.boss.drift = 1;
    } else if (game.boss.x > worldW() - margin) {
      game.boss.x = worldW() - margin;
      game.boss.drift = -1;
    }

    tickBossAttack(dt);

    game.boss.playerFireCd -= dt;
    if (game.boss.playerFireCd <= 0) {
      game.playerBullets.push({
        x: game.rocket.x,
        y: game.rocket.y - CONFIG.ROCKET_H * 0.45,
        vy: -540,
      });
      game.boss.playerFireCd = CONFIG.BOSS_PLAYER_FIRE_EVERY;
    }

    for (let i = game.playerBullets.length - 1; i >= 0; i--) {
      const b = game.playerBullets[i];
      b.y += b.vy * dt;
      const bx = game.boss.x;
      const by = CONFIG.BOSS_BODY_Y;
      if (b.y < by + 120 && Math.abs(b.x - bx) < 130 && b.y > by - 100) {
        game.boss.health -= CONFIG.BOSS_PLAYER_BULLET_DAMAGE;
        game.sparkles.push({ x: b.x, y: b.y, vx: randRange(-60, 60), vy: randRange(-80, 20), life: 0.35 });
        game.playerBullets.splice(i, 1);
        if (game.boss.health <= 0) {
          game.boss.health = 0;
          game.boss.explodeT = CONFIG.BOSS_EXPLODE_SECONDS;
          game.playerBullets.length = 0;
          game.bossShots.length = 0;
          tone(180, 0.35, "sawtooth", 0.08);
          tone(90, 0.5, "square", 0.06);
        }
        continue;
      }
      if (b.y < -40) game.playerBullets.splice(i, 1);
    }

    for (let i = game.bossShots.length - 1; i >= 0; i--) {
      const s = game.bossShots[i];
      s.y += s.vy * dt * (1 + (bossStageFromHealth() - 1) * 0.08);
      s.x += s.vx * dt;
      s.angle += s.spin * dt;
      if (s.kind === "big" && !s.split && s.y >= CONFIG.BOSS_BIG_SPLIT_Y) {
        s.split = true;
        const parts = 4;
        for (let p = 0; p < parts; p++) {
          game.bossShots.push({
            kind: "small",
            x: s.x + randRange(-20, 20),
            y: s.y,
            vy: randRange(160, 240),
            vx: randRange(-90, 90),
            w: 26,
            h: 26,
            angle: 0,
            spin: randRange(-3, 3),
            split: true,
            damage: CONFIG.BOSS_SHOT_SMALL_DAMAGE * 0.85,
          });
        }
        game.bossShots.splice(i, 1);
        continue;
      }
      if (
        rectsOverlap(
          game.rocket.x,
          game.rocket.y,
          CONFIG.ROCKET_W,
          CONFIG.ROCKET_H,
          s.x,
          s.y,
          s.w,
          s.h,
          CONFIG.ROCKET_PADDING
        )
      ) {
        applyBossHitDamage(s.damage * speedFactor());
        game.bossShots.splice(i, 1);
        continue;
      }
      if (s.y > CONFIG.WORLD_H + 80) game.bossShots.splice(i, 1);
    }

    game.starSpawnTimer -= dt;
    if (game.starSpawnTimer <= 0) {
      spawnPickup();
      game.starSpawnTimer = randRange(CONFIG.BOSS_STAR_SPAWN_EVERY[0], CONFIG.BOSS_STAR_SPAWN_EVERY[1]);
    }
    game.powerSpawnTimer -= dt;
    if (game.powerSpawnTimer <= 0) {
      spawnPowerBubble();
      game.powerSpawnTimer = randRange(CONFIG.BOSS_POWER_SPAWN_EVERY[0], CONFIG.BOSS_POWER_SPAWN_EVERY[1]);
    }

    if (game.fx.bubble > 0) game.fx.bubble = Math.max(0, game.fx.bubble - dt);
    if (game.fx.speed > 0) game.fx.speed = Math.max(0, game.fx.speed - dt);
    if (game.fx.magnet > 0) game.fx.magnet = Math.max(0, game.fx.magnet - dt);
    updateFxHud();

    const collectR = CONFIG.STAR_RADIUS + CONFIG.ROCKET_W * 0.34;
    for (let i = game.pickups.length - 1; i >= 0; i--) {
      const p = game.pickups[i];
      p.y += p.vy * dt;
      p.pulse += dt * 5;
      if (game.fx.magnet > 0) {
        const dxm = game.rocket.x - p.x;
        const dym = game.rocket.y - p.y;
        const dist = Math.sqrt(dxm * dxm + dym * dym);
        if (dist < CONFIG.MAGNET_RADIUS && dist > 4) {
          const pull = CONFIG.MAGNET_PULL * dt * (1 - dist / CONFIG.MAGNET_RADIUS);
          p.x += (dxm / dist) * pull;
          p.y += (dym / dist) * pull * 0.85;
        }
      }
      const dx = p.x - game.rocket.x;
      const dy = p.y - game.rocket.y;
      if (dx * dx + dy * dy < collectR * collectR) {
        collectPickup(p);
        game.pickups.splice(i, 1);
        continue;
      }
      if (p.y > CONFIG.WORLD_H + 60) game.pickups.splice(i, 1);
    }

    if (game.heartCooldown > 0) game.heartCooldown -= dt;
    const shieldLow = game.shield / CONFIG.MAX_SHIELD < CONFIG.HEART_LOW_SHIELD;
    if (shieldLow && !game.heartPickup && game.heartCooldown <= 0) {
      const hr = CONFIG.HEART_RADIUS;
      game.heartPickup = {
        x: randRange(hr + 30, worldW() - hr - 30),
        y: -hr - 40,
        vy: randRange(70, 120),
        pulse: 0,
      };
    }
    if (game.heartPickup) {
      const h = game.heartPickup;
      h.y += h.vy * dt;
      h.pulse += dt * 4;
      const dx = h.x - game.rocket.x;
      const dy = h.y - game.rocket.y;
      const cr = CONFIG.HEART_RADIUS + CONFIG.ROCKET_W * 0.32;
      if (dx * dx + dy * dy < cr * cr) {
        game.shield = clamp(game.shield + CONFIG.HEART_HEAL, 0, CONFIG.MAX_SHIELD);
        game.heartPickup = null;
        game.heartCooldown = CONFIG.HEART_COOLDOWN;
        playHeartHeal();
      } else if (h.y > CONFIG.WORLD_H + 80) {
        game.heartPickup = null;
      }
    }

    if (game.powerBubble) {
      const pb = game.powerBubble;
      pb.y += pb.vy * dt;
      pb.pulse += dt * 4.5;
      const dx = pb.x - game.rocket.x;
      const dy = pb.y - game.rocket.y;
      const pr = CONFIG.POWER_RADIUS + CONFIG.ROCKET_W * 0.3;
      if (dx * dx + dy * dy < pr * pr) {
        applyPowerUp(pb.type);
        game.powerBubble = null;
      } else if (pb.y > CONFIG.WORLD_H + 90) game.powerBubble = null;
    }

    if (game.invuln > 0) game.invuln -= dt;
    if (game.hitFlash > 0) game.hitFlash -= dt;
    if (game.shake > 0) game.shake -= dt;

    for (let i = 0; i < game.bgStars.length; i++) {
      const st = game.bgStars[i];
      st.y += 45 * st.spd * dt;
      st.twinkle += dt * 1.8;
      if (st.y > CONFIG.WORLD_H) {
        st.y = -4;
        st.x = Math.random() * worldW();
      }
    }

    updateHud();
  }

  function restartCurrentLevelAfterLifeLost() {
    if (phase === "boss" || game.bossActive) {
      game.pointerDown = false;
      game.pointerId = -1;
      game.shield = CONFIG.MAX_SHIELD;
      game.invuln = CONFIG.INVULN_TIME;
      game.hitFlash = 0;
      game.shake = 0;
      game.fx.bubble = 0;
      game.fx.speed = 0;
      game.fx.magnet = 0;
      updateFxHud();
      resetRocketToPlayPosition();
      resetBossFightCore();
      showLevelMessage("Try again — Galaxy Gate 👑", true);
      phase = "boss";
      pauseReason = "";
      lastTime = 0;
      updateHud();
      return;
    }
    const route = getRoute();
    game.pointerDown = false;
    game.pointerId = -1;
    game.distance = 0;
    game.shield = CONFIG.MAX_SHIELD;
    game.invuln = CONFIG.INVULN_TIME;
    game.hitFlash = 0;
    game.shake = 0;
    game.obstacles.length = 0;
    game.pickups.length = 0;
    game.heartPickup = null;
    game.heartCooldown = 4;
    game.powerBubble = null;
    game.powerUpsThisLevel = 0;
    game.powerSpawnTimer = randRange(8, 16);
    game.spawnTimer = 0.35;
    game.starSpawnTimer = 0.45;
    game.fx.bubble = 0;
    game.fx.speed = 0;
    game.fx.magnet = 0;
    updateFxHud();
    resetTwistState();
    resetRocketToPlayPosition();
    game.scrollSpeed = route.scrollSpeed;
    showLevelMessage("Try again — " + route.from + " → " + route.to, true);
    phase = "running";
    pauseReason = "";
    lastTime = 0;
    updateHud();
  }

  function showGameOver() {
    phase = "gameOver";
    game.pointerDown = false;
    if (gameOverStars) gameOverStars.textContent = String(game.starsCollected);
    if (gameOverOverlay) showOverlay(gameOverOverlay);
  }

  function playAgainFromGameOver() {
    if (gameOverOverlay) hideOverlay(gameOverOverlay);
    hideOverlay(endOverlay);
    hideOverlay(startOverlay);
    game.routeIndex = 0;
    resetLevelRun(false);
    beginRoute(0);
    phase = "running";
    pauseReason = "";
    lastTime = 0;
  }

  function loseLife() {
    game.lives -= 1;
    updateHud();
    if (game.lives <= 0) {
      showGameOver();
      return;
    }
    restartCurrentLevelAfterLifeLost();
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
    game.invuln = 0;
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
      startBossFight();
      return;
    }

    game.routeIndex += 1;
    const next = getRoute();
    game.distance = 0;
    game.scrollSpeed = next.scrollSpeed;
    game.spawnTimer = 0.3;
    game.powerUpsThisLevel = 0;
    game.powerSpawnTimer = randRange(6, 14);
    game.powerBubble = null;
    game.obstacles.length = 0;
    game.planetY = -320;
    distancePlanet.textContent = next.toEmoji;
    routeValue.textContent = String(next.level);
    updateHud();
    showLevelMessage(next.fromEmoji + " → " + next.toEmoji + " — Faster!", true);
    resetRocketToPlayPosition();
    resetTwistState();
    primeRouteTwist(next);
    game.invuln = 0;
    game.hitFlash = 0;
    game.lastLevelLandAt = performance.now();
    phase = "running";
    lastTime = 0;
  }

  function update(dt) {
    if (phase === "boss") {
      if (hasModalOpen()) return;
      updateBossFight(dt);
      return;
    }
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

    if (E2E_MODE && game.journeyKeepAlive) {
      game.shield = CONFIG.MAX_SHIELD;
      game.invuln = 0;
    }

    const route = getRoute();
    const accel = E2E_ACCEL;
    let routeSpeed = route.scrollSpeed;
    if (route.twist === "junkField") routeSpeed *= 1.06;
    if (route.twist === "icySides") routeSpeed *= 1.04;
    if (route.twist === "finalRun") routeSpeed *= 1.1;
    const ramp = CONFIG.LEVEL_DISTANCE_RAMP;
    const distFrac = route.distance > 0 ? game.distance / route.distance : 0;
    game.scrollSpeed = routeSpeed * ((1 + distFrac) * ramp + (1 - ramp));
    const speedMult = game.fx.speed > 0 ? CONFIG.SPEED_BOOST_MULT : 1;
    game.scroll += game.scrollSpeed * dt * accel * speedMult;
    game.distance += game.scrollSpeed * dt * accel * speedMult;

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

    updateRouteTwist(dt, route);

    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0 && game.wavePhase !== "warn") {
      if (route.twist === "ringGap") {
        spawnRingGapRow();
      } else if (route.twist === "junkLanes") {
        spawnJunkLanes();
      } else if (route.twist === "icySides") {
        spawnObstacle();
      } else if (route.twist === "meteorShower" && game.wavePhase === "burst") {
        /* shower handled in warn callback */
      } else {
        spawnObstacle();
      }
      const span = route.spawnEvery;
      game.spawnTimer = randRange(span[0], span[1]);
    }

    game.starSpawnTimer -= dt;
    if (game.starSpawnTimer <= 0) {
      spawnPickup();
      game.starSpawnTimer = randRange(CONFIG.STAR_SPAWN_EVERY[0], CONFIG.STAR_SPAWN_EVERY[1]);
    }

    game.powerSpawnTimer -= dt;
    if (game.powerSpawnTimer <= 0 && phase === "running") {
      spawnPowerBubble();
      game.powerSpawnTimer = randRange(CONFIG.POWER_SPAWN_EVERY[0], CONFIG.POWER_SPAWN_EVERY[1]);
    }

    if (game.fx.bubble > 0) game.fx.bubble = Math.max(0, game.fx.bubble - dt);
    if (game.fx.speed > 0) game.fx.speed = Math.max(0, game.fx.speed - dt);
    if (game.fx.magnet > 0) game.fx.magnet = Math.max(0, game.fx.magnet - dt);
    updateFxHud();

    const collectR = CONFIG.STAR_RADIUS + CONFIG.ROCKET_W * 0.34;
    for (let i = game.pickups.length - 1; i >= 0; i--) {
      const p = game.pickups[i];
      p.y += (p.vy + game.scrollSpeed * 0.18) * dt;
      p.pulse += dt * 5;
      if (game.fx.magnet > 0) {
        const dxm = game.rocket.x - p.x;
        const dym = game.rocket.y - p.y;
        const dist = Math.sqrt(dxm * dxm + dym * dym);
        if (dist < CONFIG.MAGNET_RADIUS && dist > 4) {
          const pull = CONFIG.MAGNET_PULL * dt * (1 - dist / CONFIG.MAGNET_RADIUS);
          p.x += (dxm / dist) * pull;
          p.y += (dym / dist) * pull * 0.85;
        }
      }
      const dx = p.x - game.rocket.x;
      const dy = p.y - game.rocket.y;
      if (dx * dx + dy * dy < collectR * collectR) {
        collectPickup(p);
        game.pickups.splice(i, 1);
        continue;
      }
      if (p.y > CONFIG.WORLD_H + 60) game.pickups.splice(i, 1);
    }

    if (game.heartCooldown > 0) game.heartCooldown -= dt;
    const shieldLow = game.shield / CONFIG.MAX_SHIELD < CONFIG.HEART_LOW_SHIELD;
    if (shieldLow && !game.heartPickup && game.heartCooldown <= 0) {
      const hr = CONFIG.HEART_RADIUS;
      game.heartPickup = {
        x: randRange(hr + 30, worldW() - hr - 30),
        y: -hr - 40,
        vy: randRange(90, 140) + game.scrollSpeed * 0.15,
        pulse: 0,
      };
    }
    if (game.heartPickup) {
      const h = game.heartPickup;
      h.y += (h.vy + game.scrollSpeed * 0.15) * dt;
      h.pulse += dt * 4;
      const dx = h.x - game.rocket.x;
      const dy = h.y - game.rocket.y;
      const collectR = CONFIG.HEART_RADIUS + CONFIG.ROCKET_W * 0.32;
      if (dx * dx + dy * dy < collectR * collectR) {
        game.shield = clamp(game.shield + CONFIG.HEART_HEAL, 0, CONFIG.MAX_SHIELD);
        game.heartPickup = null;
        game.heartCooldown = CONFIG.HEART_COOLDOWN;
        playHeartHeal();
        updateHud();
      } else if (h.y > CONFIG.WORLD_H + 80) {
        game.heartPickup = null;
        game.heartCooldown = CONFIG.HEART_COOLDOWN * 0.5;
      }
    }

    if (game.powerBubble) {
      const pb = game.powerBubble;
      pb.y += (pb.vy + game.scrollSpeed * 0.14) * dt;
      pb.pulse += dt * 4.5;
      const dx = pb.x - game.rocket.x;
      const dy = pb.y - game.rocket.y;
      const pr = CONFIG.POWER_RADIUS + CONFIG.ROCKET_W * 0.3;
      if (dx * dx + dy * dy < pr * pr) {
        applyPowerUp(pb.type);
        game.powerBubble = null;
      } else if (pb.y > CONFIG.WORLD_H + 90) {
        game.powerBubble = null;
      }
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
      if (o.vx) o.x += o.vx * dt;
      else {
        o.x += o.drift * dt;
        if (o.x < 20 || o.x > worldW() - 20) o.drift *= -1;
      }
      o.angle += o.spin * dt;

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
        if (game.fx.speed > 0 && o.type === "junk") {
          smashJunk(o, i);
          continue;
        }
        applyHit(spec);
        game.obstacles.splice(i, 1);
        continue;
      }
      if (oy > CONFIG.WORLD_H + 80 || (o.vx && (o.x < -100 || o.x > worldW() + 100))) game.obstacles.splice(i, 1);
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

  function rocketPalette(id) {
    if (id === "comet")
      return {
        fin: "#1a4a8a",
        body: "#2ce8f0",
        stripe: "#ffffff",
        nose: "#5ef0ff",
        window: "#e8ffff",
        flameA: "#fff9c4",
        flameB: "#29b6f6",
      };
    if (id === "nebula")
      return {
        fin: "#c2185b",
        body: "#7e57c2",
        stripe: "#f8bbd0",
        nose: "#9575cd",
        window: "#ffe082",
        flameA: "#f8bbd0",
        flameB: "#9c27b0",
      };
    if (id === "streak")
      return {
        fin: "#1b5e20",
        body: "#76ff03",
        stripe: "#ffff00",
        nose: "#aed581",
        window: "#e8f5e9",
        flameA: "#ffff8d",
        flameB: "#f9a825",
      };
    if (id === "golden")
      return {
        fin: "#b8860b",
        body: "#ffd54f",
        stripe: "#fff8e1",
        nose: "#ffca28",
        window: "#fffde7",
        flameA: "#fff9c4",
        flameB: "#ffb300",
      };
    return {
      fin: "#e85a10",
      body: "#ff7a22",
      stripe: "#d91f1f",
      nose: "#ff6b1a",
      window: "#9edfff",
      flameA: "#fff4a8",
      flameB: "#ff9f1c",
    };
  }

  function paintRocketSkin(targetCtx, skinId, x, y, flash, flameScale) {
    flameScale = flameScale || 1;
    if (game.fx.speed > 0) flameScale *= 1.75;
    const pal = rocketPalette(skinId);
    const w = CONFIG.ROCKET_W;
    const h = CONFIG.ROCKET_H;
    const flicker = Math.sin(performance.now() / 70) * 4;
    const finStyle = skinId === "streak" ? "sharp" : skinId === "nebula" ? "round" : "classic";

    targetCtx.save();
    targetCtx.translate(x, y);
    if (targetCtx === ctx && game.shake > 0)
      targetCtx.translate((Math.random() - 0.5) * 8 * game.shake, (Math.random() - 0.5) * 6 * game.shake);
    if (flash) targetCtx.globalAlpha = 0.55 + 0.45 * Math.sin(performance.now() / 40);

    targetCtx.fillStyle = pal.fin;
    if (finStyle === "sharp") {
      targetCtx.beginPath();
      targetCtx.moveTo(-w * 0.38, h * 0.15);
      targetCtx.lineTo(-w * 0.85, h * 0.55);
      targetCtx.lineTo(-w * 0.3, h * 0.38);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.beginPath();
      targetCtx.moveTo(w * 0.38, h * 0.15);
      targetCtx.lineTo(w * 0.85, h * 0.55);
      targetCtx.lineTo(w * 0.3, h * 0.38);
      targetCtx.closePath();
      targetCtx.fill();
    } else if (finStyle === "round") {
      targetCtx.beginPath();
      targetCtx.ellipse(-w * 0.55, h * 0.35, w * 0.22, h * 0.2, 0.4, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.beginPath();
      targetCtx.ellipse(w * 0.55, h * 0.35, w * 0.22, h * 0.2, -0.4, 0, Math.PI * 2);
      targetCtx.fill();
    } else {
      targetCtx.beginPath();
      targetCtx.moveTo(-w * 0.42, h * 0.18);
      targetCtx.lineTo(-w * 0.78, h * 0.48);
      targetCtx.lineTo(-w * 0.34, h * 0.42);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.beginPath();
      targetCtx.moveTo(w * 0.42, h * 0.18);
      targetCtx.lineTo(w * 0.78, h * 0.48);
      targetCtx.lineTo(w * 0.34, h * 0.42);
      targetCtx.closePath();
      targetCtx.fill();
    }

    targetCtx.fillStyle = pal.body;
    targetCtx.fillRect(-w * 0.32, -h * 0.46, w * 0.64, h * 0.92);
    targetCtx.fillStyle = pal.stripe;
    const stripeW = w * 0.12;
    if (skinId === "blaze") {
      targetCtx.fillRect(-stripeW / 2, -h * 0.28, stripeW, h * 0.62);
      targetCtx.fillRect(-w * 0.28, -h * 0.1, stripeW, h * 0.42);
      targetCtx.fillRect(w * 0.28 - stripeW, -h * 0.1, stripeW, h * 0.42);
    } else if (skinId === "comet") {
      targetCtx.fillRect(-stripeW / 2, -h * 0.32, stripeW, h * 0.55);
      targetCtx.fillStyle = "#ffffff";
      targetCtx.fillRect(-w * 0.18, -h * 0.05, w * 0.36, h * 0.08);
    } else if (skinId === "nebula") {
      targetCtx.fillRect(-stripeW / 2, -h * 0.3, stripeW, h * 0.58);
      targetCtx.fillRect(-w * 0.22, h * 0.02, stripeW * 0.85, h * 0.22);
      targetCtx.fillRect(w * 0.22 - stripeW * 0.85, h * 0.02, stripeW * 0.85, h * 0.22);
    } else if (skinId === "streak") {
      targetCtx.fillRect(-stripeW / 2, -h * 0.26, stripeW, h * 0.5);
      targetCtx.fillStyle = pal.stripe;
      targetCtx.fillRect(-w * 0.3, h * 0.08, stripeW, h * 0.28);
      targetCtx.fillRect(w * 0.3 - stripeW, h * 0.08, stripeW, h * 0.28);
    } else if (skinId === "golden") {
      targetCtx.fillStyle = "#fff8e1";
      targetCtx.fillRect(-stripeW / 2, -h * 0.3, stripeW, h * 0.6);
      targetCtx.fillStyle = "#ffb300";
      targetCtx.fillRect(-w * 0.26, -h * 0.02, stripeW, h * 0.35);
    } else {
      targetCtx.fillRect(-stripeW / 2, -h * 0.28, stripeW, h * 0.62);
    }

    targetCtx.fillStyle = pal.nose;
    targetCtx.beginPath();
    targetCtx.moveTo(0, -h * 0.56);
    targetCtx.lineTo(w * 0.32, -h * 0.32);
    targetCtx.lineTo(-w * 0.32, -h * 0.32);
    targetCtx.closePath();
    targetCtx.fill();

    targetCtx.fillStyle = pal.window;
    targetCtx.strokeStyle = "#ffffff";
    targetCtx.lineWidth = 2.5;
    targetCtx.beginPath();
    targetCtx.ellipse(0, -h * 0.12, w * 0.18, h * 0.14, 0, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.stroke();

    const flameH = (20 + flicker) * flameScale;
    const grad = targetCtx.createLinearGradient(0, h * 0.42, 0, h * 0.42 + flameH);
    grad.addColorStop(0, pal.flameA);
    grad.addColorStop(0.45, pal.flameB);
    grad.addColorStop(1, "rgba(255, 77, 0, 0.08)");
    targetCtx.fillStyle = grad;
    targetCtx.beginPath();
    targetCtx.moveTo(-w * 0.22, h * 0.42);
    targetCtx.quadraticCurveTo(0, h * 0.42 + flameH, w * 0.22, h * 0.42);
    targetCtx.closePath();
    targetCtx.fill();

    targetCtx.restore();
  }

  function drawRocketPreview(targetCtx, skinId, x, y) {
    const scale = 0.55;
    targetCtx.save();
    targetCtx.translate(x, y);
    targetCtx.scale(scale, scale);
    paintRocketSkin(targetCtx, skinId, 0, 0, false, 1.2);
    targetCtx.restore();
  }

  function drawRocket(x, y, flash, flameScale) {
    const skin = game.selectedRocket || "blaze";
    if (game.fx.bubble > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(160, 220, 255, 0.85)";
      ctx.fillStyle = "rgba(120, 200, 255, 0.12)";
      ctx.lineWidth = 4;
      const pulse = 1 + Math.sin(performance.now() / 120) * 0.04;
      ctx.beginPath();
      ctx.ellipse(x, y, CONFIG.ROCKET_W * 0.72 * pulse, CONFIG.ROCKET_H * 0.62 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    paintRocketSkin(ctx, skin, x, y, flash, flameScale);
  }

  function drawPowerBubble(pb) {
    const spec = POWERUP_TYPES[pb.type];
    if (!spec) return;
    const r = CONFIG.POWER_RADIUS;
    const pulse = 1 + Math.sin(pb.pulse) * 0.07;
    ctx.save();
    ctx.translate(pb.x, pb.y);
    ctx.scale(pulse, pulse);
    const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.9);
    g.addColorStop(0, spec.bubble[0]);
    g.addColorStop(0.55, spec.bubble[1]);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spec.icon, 0, -2);
    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = "#0a1840";
    ctx.fillText(spec.label.split(" ")[0], 0, r * 0.55);
    ctx.restore();
  }

  function drawObstacleShape(type, w, h) {
    const spec = OBSTACLE_TYPES[type];
    if (!spec) return;
    if (type === "junk") {
      ctx.fillStyle = "#c8d4e8";
      ctx.strokeStyle = "#5a6d8a";
      ctx.lineWidth = 2;
      ctx.fillRect(-w * 0.45, -h * 0.4, w * 0.9, h * 0.8);
      ctx.strokeRect(-w * 0.45, -h * 0.4, w * 0.9, h * 0.8);
      ctx.fillStyle = "#ff6b4a";
      ctx.fillRect(-w * 0.12, -h * 0.15, w * 0.24, h * 0.3);
    } else if (type === "satellite") {
      ctx.fillStyle = "#dfe8f5";
      ctx.fillRect(-w * 0.42, -h * 0.22, w * 0.84, h * 0.44);
      ctx.fillStyle = "#4fd1ff";
      ctx.fillRect(-w * 0.08, -h * 0.35, w * 0.16, h * 0.7);
      ctx.strokeStyle = "#7a8faa";
      ctx.lineWidth = 2;
      ctx.strokeRect(-w * 0.42, -h * 0.22, w * 0.84, h * 0.44);
    } else if (type === "ringIce" || type === "icyChunk") {
      ctx.fillStyle = type === "icyChunk" ? "#dff6ff" : "#e8f8ff";
      ctx.strokeStyle = "#7ec8e8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.46);
      ctx.lineTo(w * 0.4, 0);
      ctx.lineTo(0, h * 0.46);
      ctx.lineTo(-w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.arc(-w * 0.12, -h * 0.08, w * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "meteorStreak" || type === "meteorSmall") {
      ctx.fillStyle = "#ffb347";
      ctx.strokeStyle = "#8a4a18";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.42, h * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 220, 150, 0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.5);
      ctx.lineTo(0, h * 0.45);
      ctx.stroke();
    } else if (type === "meteorMed" || type === "asteroidBig") {
      ctx.fillStyle = type === "asteroidBig" ? "#a89888" : "#b8a090";
      ctx.strokeStyle = "#5c4a3a";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const r = Math.max(w, h) * 0.46;
      for (let i = 0; i < 7; i++) {
        const a = (Math.PI * 2 * i) / 7;
        const rr = r * (0.82 + (i % 3) * 0.08);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.15, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#ddd";
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
  }

  function drawHeartPickup(x, y, pulse) {
    const s = 1 + Math.sin(pulse) * 0.06;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, CONFIG.HEART_RADIUS * 1.8);
    g.addColorStop(0, "rgba(255, 120, 150, 0.5)");
    g.addColorStop(1, "rgba(255, 80, 120, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, CONFIG.HEART_RADIUS * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff4d7a";
    ctx.strokeStyle = "#fff0f4";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.HEART_RADIUS * 0.55);
    ctx.bezierCurveTo(-CONFIG.HEART_RADIUS, -CONFIG.HEART_RADIUS * 0.15, -CONFIG.HEART_RADIUS * 0.55, -CONFIG.HEART_RADIUS * 0.85, 0, -CONFIG.HEART_RADIUS * 0.35);
    ctx.bezierCurveTo(CONFIG.HEART_RADIUS * 0.55, -CONFIG.HEART_RADIUS * 0.85, CONFIG.HEART_RADIUS, -CONFIG.HEART_RADIUS * 0.15, 0, CONFIG.HEART_RADIUS * 0.55);
    ctx.fill();
    ctx.stroke();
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

  function drawPlanet(y, route) {
    const kind = route.toPlanet || "moon";
    const r = 62;
    ctx.save();
    ctx.translate(worldW() / 2, y);

    if (kind === "moon") {
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.2, 0, 0, r);
      g.addColorStop(0, "#f0f0f5");
      g.addColorStop(1, "#8b8e98");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(80,80,90,0.35)";
      for (let i = 0; i < 6; i++) ctx.beginPath(), ctx.arc((i - 2) * 18, (i % 3) * 12 - 8, 6 + (i % 2) * 3, 0, Math.PI * 2), ctx.fill();
    } else if (kind === "mars") {
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.15, 0, 0, r);
      g.addColorStop(0, "#ff8a65");
      g.addColorStop(0.55, "#c62828");
      g.addColorStop(1, "#5d1a14");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "jupiter") {
      for (let i = -3; i <= 3; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#c9a86c" : "#e8d2a8";
        ctx.beginPath();
        ctx.ellipse(0, i * 16, r * 0.95, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#8b5e34";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (kind === "saturn") {
      ctx.fillStyle = "#e8c872";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,240,200,0.7)";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.45, r * 0.38, 0.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#d4b45a";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "uranus") {
      ctx.fillStyle = "#b8f0f8";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e8ffff";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.2, r * 0.28, -0.65, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === "neptune") {
      const g = ctx.createRadialGradient(0, -r * 0.35, r * 0.15, 0, 0, r);
      g.addColorStop(0, "#3d8cff");
      g.addColorStop(1, "#0a2060");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1a52b0";
      ctx.beginPath();
      ctx.ellipse(r * 0.15, r * 0.2, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "pluto") {
      const g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.1, 0, 0, r * 0.65);
      g.addColorStop(0, "#f5f0e8");
      g.addColorStop(1, "#9a8b7a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "haumea") {
      const t = performance.now() / 95;
      ctx.rotate(t);
      ctx.strokeStyle = "rgba(200, 230, 255, 0.45)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.15, r * 0.34, 0.2, 0, Math.PI * 2);
      ctx.stroke();
      const g = ctx.createRadialGradient(-r * 0.15, -r * 0.2, r * 0.1, 0, 0, r * 0.72);
      g.addColorStop(0, "#f8fcff");
      g.addColorStop(0.5, "#c8e0f0");
      g.addColorStop(1, "#8aa8c0");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6a88a0";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (kind === "makemake") {
      const g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.12, 0, 0, r * 0.7);
      g.addColorStop(0, "#c4865c");
      g.addColorStop(1, "#6b3d28");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a0a8b8";
      ctx.beginPath();
      ctx.arc(r * 0.85, -r * 0.35, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "eris") {
      const g = ctx.createRadialGradient(0, -r * 0.35, r * 0.12, 0, 0, r * 0.85);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.45, "#e8f4ff");
      g.addColorStop(1, "#9cb8d8");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(220,240,255,0.7)";
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.font = "120px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(route.toEmoji, 0, 0);
    }
    ctx.restore();
  }

  function drawBossHealthBar() {
    if (!game.boss || phase !== "boss") return;
    const pct = clamp(game.boss.health / game.boss.maxHealth, 0, 1);
    const w = worldW() - 48;
    const x = 24;
    const y = 18;
    const h = 18;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    ctx.fillStyle = "rgba(40,40,50,0.9)";
    ctx.fillRect(x, y, w, h);
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, "#ff6b35");
    grad.addColorStop(0.5, "#ffcc33");
    grad.addColorStop(1, "#e53935");
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w * pct, h);
    ctx.strokeStyle = "rgba(255,240,200,0.85)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#fff8e1";
    ctx.font = "bold 13px system-ui,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Asteroid King", worldW() / 2, y + 14);
    ctx.restore();
  }

  function drawAsteroidKing() {
    if (!game.boss) return;
    const cx = game.boss.x;
    const cy = CONFIG.BOSS_BODY_Y;
    const explode = game.boss.explodeT > 0;
    const t = performance.now() / 1000;
    ctx.save();
    ctx.translate(cx, cy);
    if (explode) {
      const k = 1 + (CONFIG.BOSS_EXPLODE_SECONDS - game.boss.explodeT) * 1.8;
      ctx.globalAlpha = clamp(game.boss.explodeT / CONFIG.BOSS_EXPLODE_SECONDS, 0, 1);
      ctx.rotate(Math.sin(t * 18) * 0.15);
      ctx.scale(k, k);
    }

    ctx.fillStyle = "#6b5a48";
    ctx.beginPath();
    ctx.moveTo(-130, 30);
    ctx.lineTo(-150, -80);
    ctx.lineTo(-60, -130);
    ctx.lineTo(40, -120);
    ctx.lineTo(130, -70);
    ctx.lineTo(140, 40);
    ctx.lineTo(70, 90);
    ctx.lineTo(-90, 85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#3e3428";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = "#8a7460";
    for (let i = 0; i < 8; i++) {
      const ang = i * 0.9 + t * 0.2;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * 90, Math.sin(ang) * 55 - 20, 14 + (i % 2) * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#ffd54f";
    ctx.beginPath();
    ctx.moveTo(-55, -145);
    ctx.lineTo(0, -195);
    ctx.lineTo(55, -145);
    ctx.lineTo(40, -125);
    ctx.lineTo(-40, -125);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#f9a825";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-42, -35, 22, 0, Math.PI * 2);
    ctx.arc(42, -35, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1a2e";
    ctx.beginPath();
    ctx.arc(-38, -32, 10, 0, Math.PI * 2);
    ctx.arc(46, -32, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#2d2418";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 18, 45, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    const glow = game.boss.mouthGlow;
    if (glow > 0.08 && !explode) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 22);
      ctx.fillStyle = "rgba(255, 220, 80, " + (glow * pulse * 0.95) + ")";
      ctx.beginPath();
      ctx.arc(0, 52, 18 + glow * 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 120, 40, " + (glow * 0.7) + ")";
      ctx.beginPath();
      ctx.arc(-28, 8, 10 + glow * 8, 0, Math.PI * 2);
      ctx.arc(28, 8, 10 + glow * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (explode) {
      for (let i = 0; i < 22; i++) {
        const ang = (i / 22) * Math.PI * 2 + t * 5;
        const r = 80 + (CONFIG.BOSS_EXPLODE_SECONDS - game.boss.explodeT) * 180;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,200,80,0.8)" : "rgba(200,120,60,0.7)";
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.7, 8 + (i % 3) * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawBossShots() {
    for (let i = 0; i < game.bossShots.length; i++) {
      const s = game.bossShots[i];
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = s.kind === "big" ? "#7a6a58" : "#9a8870";
      const w = s.w;
      const h = s.h;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.45);
      ctx.lineTo(w * 0.4, 0);
      ctx.lineTo(0, h * 0.5);
      ctx.lineTo(-w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#4a3f32";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPlayerBullets() {
    ctx.save();
    ctx.fillStyle = "#ffe566";
    for (let i = 0; i < game.playerBullets.length; i++) {
      const b = game.playerBullets[i];
      ctx.shadowColor = "#ff9900";
      ctx.shadowBlur = 8;
      ctx.fillRect(b.x - 3, b.y - 14, 6, 18);
    }
    ctx.restore();
  }

  function drawWaveWarning() {
    if (game.warnFlash <= 0) return;
    const pulse = 0.22 + 0.18 * Math.sin(performance.now() / 60);
    ctx.save();
    ctx.fillStyle = "rgba(255, 90, 40, " + pulse * clamp(game.warnFlash / 0.72, 0, 1) + ")";
    ctx.fillRect(0, 0, worldW(), CONFIG.WORLD_H);
    ctx.strokeStyle = "rgba(255, 240, 160, 0.75)";
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, worldW() - 16, CONFIG.WORLD_H - 16);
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
    if (phase === "boss" || game.bossActive) {
      drawBossHealthBar();
      drawAsteroidKing();
      for (let i = 0; i < game.pickups.length; i++) {
        const p = game.pickups[i];
        drawPickupStar(p.x, p.y, p.pulse);
      }
      if (game.heartPickup) drawHeartPickup(game.heartPickup.x, game.heartPickup.y, game.heartPickup.pulse);
      if (game.powerBubble) drawPowerBubble(game.powerBubble);
      drawBossShots();
      const flash = game.invuln > 0 && game.hitFlash > 0;
      drawPlayerBullets();
      drawRocket(game.rocket.x, game.rocket.y, flash, 1);
      return;
    }

    if (phase === "landing" || phase === "dash" || game.planetY > -400) {
      drawPlanet(game.planetY, route);
    }

    drawWaveWarning();

    for (let i = 0; i < game.pickups.length; i++) {
      const p = game.pickups[i];
      drawPickupStar(p.x, p.y, p.pulse);
    }

    for (let i = 0; i < game.sparkles.length; i++) {
      const sp = game.sparkles[i];
      ctx.fillStyle = "rgba(255, 245, 150, " + clamp(sp.life * 2, 0, 1) + ")";
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }

    if (game.heartPickup) {
      drawHeartPickup(game.heartPickup.x, game.heartPickup.y, game.heartPickup.pulse);
    }

    if (game.powerBubble) drawPowerBubble(game.powerBubble);

    for (let i = 0; i < game.obstacles.length; i++) {
      const o = game.obstacles[i];
      const oy = o.y;
      ctx.save();
      ctx.translate(o.x, oy);
      if (o.spin) ctx.rotate(o.angle);
      drawObstacleShape(o.type, o.w, o.h);
      ctx.restore();
    }

    const flash = game.invuln > 0 && game.hitFlash > 0;
    const flameScale = phase === "dash" ? 2.4 : 1;
    drawRocket(game.rocket.x, game.rocket.y, flash, flameScale);
  }

  function openHangar() {
    rebuildHangar();
    if (hangarStarTotal) hangarStarTotal.textContent = loadTotalStars() + " ⭐ collected (all games)";
    showOverlay(hangarOverlay);
  }

  function closeHangarOverlay() {
    hideOverlay(hangarOverlay);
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
    if (phase === "running" || phase === "boss") applyPointerTarget(pointerWorld(e));
  }

  function applyPointerTarget(p) {
    if (phase !== "running" && phase !== "boss") return;
    game.rocket.x = p.x;
    const targetY = p.y - CONFIG.TOUCH_LIFT;
    game.rocket.y = clamp(targetY, CONFIG.ROCKET_Y - CONFIG.ROCKET_Y_FLEX, CONFIG.ROCKET_Y + 12);
  }

  function onPointerMove(e) {
    if (!game.pointerDown) return;
    if (phase !== "running" && phase !== "boss") return;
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
      if (phase === "running" || phase === "landing" || phase === "dash" || phase === "boss") pauseRun("key");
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
  if (hangarButton) {
    hangarButton.addEventListener("click", function () {
      resumeAudio();
      openHangar();
    });
  }
  if (closeHangar) {
    closeHangar.addEventListener("click", function () {
      closeHangarOverlay();
    });
  }
  document.getElementById("resumeButton").addEventListener("click", function () {
    resumeAudio();
    resumeRun();
  });
  document.getElementById("pauseButton").addEventListener("click", function () {
    if (phase === "running" || phase === "landing" || phase === "dash" || phase === "boss") pauseRun("button");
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
  const gameOverPlayAgain = document.getElementById("gameOverPlayAgain");
  if (gameOverPlayAgain) {
    gameOverPlayAgain.addEventListener("click", function () {
      resumeAudio();
      playAgainFromGameOver();
    });
  }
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
        return phase === "running" || phase === "landing" || phase === "dash" || phase === "boss";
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

  function playHeartHeal() {
    tone(320, 0.14, "sine", 0.07);
    tone(480, 0.18, "triangle", 0.05);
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
        bossActive: game.bossActive,
        bossStage: game.boss ? bossStageFromHealth() : 0,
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
      if (phase !== "running" && phase !== "boss") return false;
      const dy = Math.abs(game.rocket.y - CONFIG.ROCKET_Y);
      return dy <= 28 && game.rocket.y > CONFIG.WORLD_H * 0.68;
    },
    getLastLevelLandAt: function () {
      return game.lastLevelLandAt;
    },
    getObstacles: function () {
      return game.obstacles.map(function (o) {
        return { type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, spin: o.spin, vx: o.vx || 0 };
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
    getTwistState: function () {
      const route = getRoute();
      return {
        twist: route.twist,
        wavePhase: game.wavePhase,
        warnFlash: game.warnFlash,
        showerCooldown: game.showerCooldown,
      };
    },
    getLevelTiming: function () {
      return ROUTES.map(function (route, i) {
        return {
          level: route.level,
          targetSeconds: CONFIG.LEVEL_TARGET_SECONDS[i],
          distance: route.distance,
          scrollSpeed: route.scrollSpeed,
          estimatedSeconds: Math.round(estimateLevelSeconds(route.distance, route.scrollSpeed) * 10) / 10,
        };
      });
    },
    forceLoseLifeForTest: function () {
      if (!E2E_MODE) return false;
      game.shield = 0;
      loseLife();
      return true;
    },
    forceGameOverForTest: function () {
      if (!E2E_MODE) return false;
      game.lives = 1;
      game.shield = 0;
      loseLife();
      return phase === "gameOver";
    },
    getRouteCount: function () {
      return ROUTES.length;
    },
    getPlanetStarts: function () {
      return PLANET_STARTS.map(function (p) {
        return p.name;
      });
    },
    getHeart: function () {
      return game.heartPickup ? { x: game.heartPickup.x, y: game.heartPickup.y } : null;
    },
    launchRoute: function (index) {
      if (!E2E_MODE) return false;
      launchFromRoute(clamp(index, 0, ROUTES.length - 1));
      return true;
    },
    setShieldForTest: function (value) {
      if (!E2E_MODE) return;
      game.shield = clamp(value, 0, CONFIG.MAX_SHIELD);
      game.invuln = 0;
      game.hitFlash = 0;
      game.heartCooldown = 0;
      game.powerBubble = null;
      game.powerSpawnTimer = 28;
      updateHud();
    },
    clearPowerForTest: function () {
      if (!E2E_MODE) return;
      game.powerBubble = null;
      game.powerSpawnTimer = 30;
    },
    canTakeDamage: function () {
      return canTakeDamage();
    },
    getTotalStars: function () {
      return loadTotalStars();
    },
    setTotalStars: function (n) {
      if (!E2E_MODE) return;
      saveTotalStars(n);
    },
    addLifetimeStarForTest: function () {
      if (!E2E_MODE) return 0;
      return addLifetimeStar();
    },
    getFx: function () {
      return { bubble: game.fx.bubble, speed: game.fx.speed, magnet: game.fx.magnet };
    },
    getPowerBubble: function () {
      return game.powerBubble ? { type: game.powerBubble.type, x: game.powerBubble.x, y: game.powerBubble.y } : null;
    },
    spawnPowerForTest: function (type) {
      if (!E2E_MODE) return false;
      game.powerBubble = {
        type: type || "repair",
        x: game.rocket.x,
        y: game.rocket.y - 80,
        vy: 40,
        pulse: 0,
      };
      return true;
    },
    grantPowerForTest: function (type) {
      if (!E2E_MODE) return false;
      applyPowerUp(type);
      return true;
    },
    clearFxForTest: function () {
      if (!E2E_MODE) return;
      game.fx.bubble = 0;
      game.fx.speed = 0;
      game.fx.magnet = 0;
      updateFxHud();
    },
    getHangar: function () {
      return {
        selected: loadHangar().selected,
        totalStars: loadTotalStars(),
        unlocked: ROCKET_UNLOCKS.filter(function (r) {
          return isRocketUnlocked(r.id);
        }).map(function (r) {
          return r.id;
        }),
      };
    },
    selectRocketForTest: function (id) {
      if (!E2E_MODE) return false;
      return selectRocket(id);
    },
    getSelectedRocket: function () {
      return game.selectedRocket;
    },
    spawnObstacleForTest: function (type) {
      if (!E2E_MODE) return false;
      const obs = spawnObstacle(type || "junk", { y: game.rocket.y + 8, x: game.rocket.x, vyBoost: -40 });
      return !!obs;
    },
    spawnStarForTest: function () {
      if (!E2E_MODE) return false;
      game.pickups.push({
        x: game.rocket.x + 100,
        y: game.rocket.y - 30,
        vy: 60,
        pulse: 0,
      });
      return true;
    },
    clearObstaclesForTest: function () {
      if (!E2E_MODE) return;
      game.obstacles.length = 0;
    },
    setDistanceForTest: function (d) {
      if (!E2E_MODE) return;
      game.distance = Math.max(0, d);
    },
    getBossConfig: function () {
      return {
        maxHealth: CONFIG.BOSS_MAX_HEALTH,
        bulletDamage: CONFIG.BOSS_PLAYER_BULLET_DAMAGE,
        fireEvery: CONFIG.BOSS_PLAYER_FIRE_EVERY,
        estimatedSeconds: Math.round(CONFIG.BOSS_MAX_HEALTH / (CONFIG.BOSS_PLAYER_BULLET_DAMAGE / CONFIG.BOSS_PLAYER_FIRE_EVERY)),
      };
    },
    getBossState: function () {
      if (!game.boss) return null;
      return {
        health: game.boss.health,
        maxHealth: game.boss.maxHealth,
        stage: bossStageFromHealth(),
        mouthGlow: game.boss.mouthGlow,
        attackPhase: game.boss.attackPhase,
        bossShots: game.bossShots.length,
        explodeT: game.boss.explodeT,
      };
    },
    isBossBeat: function () {
      return loadBossBeat();
    },
    clearBossBeatForTest: function () {
      if (!E2E_MODE) return;
      try {
        window.localStorage.removeItem(CONFIG.STORAGE_BOSS_BEAT);
      } catch (e) {}
    },
    startBossForTest: function () {
      if (!E2E_MODE) return false;
      hideOverlay(startOverlay);
      hideOverlay(endOverlay);
      if (gameOverOverlay) hideOverlay(gameOverOverlay);
      game.routeIndex = ROUTES.length - 1;
      game.lives = CONFIG.MAX_LIVES;
      game.shield = CONFIG.MAX_SHIELD;
      game.starsCollected = game.starsCollected || 0;
      startBossFight();
      return true;
    },
    setBossHealthForTest: function (hp) {
      if (!E2E_MODE || !game.boss) return;
      game.boss.health = clamp(hp, 0, game.boss.maxHealth);
    },
    setBossStageForTest: function (stage) {
      if (!E2E_MODE || !game.boss) return;
      const s = clamp(stage, 1, 3);
      if (s === 1) game.boss.health = game.boss.maxHealth * 0.9;
      else if (s === 2) game.boss.health = game.boss.maxHealth * 0.5;
      else game.boss.health = game.boss.maxHealth * 0.2;
    },
    forceBossWinForTest: function () {
      if (!E2E_MODE || !game.boss) return false;
      game.boss.health = 0;
      game.boss.explodeT = 0.05;
      return true;
    },
    spawnBossShotForTest: function () {
      if (!E2E_MODE || !game.boss) return false;
      spawnBossProjectile("small", game.boss.x, CONFIG.BOSS_BODY_Y + 60);
      return true;
    },
    getBossShots: function () {
      return game.bossShots.map(function (s) {
        return { kind: s.kind, x: s.x, y: s.y, w: s.w, h: s.h };
      });
    },
    setRocketPosForTest: function (x, y) {
      if (!E2E_MODE) return;
      game.rocket.x = x;
      if (y !== undefined) game.rocket.y = y;
      game.invuln = 0;
    },
    triggerBossWarnForTest: function () {
      if (!E2E_MODE || !game.boss) return false;
      beginBossWarn();
      return true;
    },
    setJourneyKeepAliveForTest: function (on) {
      if (!E2E_MODE) return;
      game.journeyKeepAlive = !!on;
    },
    fireBossBigShotForTest: function () {
      if (!E2E_MODE || !game.boss) return false;
      spawnBossProjectile("big", game.boss.x, CONFIG.BOSS_BODY_Y + 52);
      return true;
    },
  };

  game.selectedRocket = loadHangar().selected;
  if (!isRocketUnlocked(game.selectedRocket)) saveHangar("blaze");
  configureStartCard();
  resetLevelRun(false);
  renderSoundButton();
  resizeCanvas();
  requestAnimationFrame(loop);
})();