const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const QA_DIR = path.join(process.cwd(), "qa-artifacts/rocket-rush");

const SNAPSHOT_PROJECTS = new Set(["Desktop Chrome", "iPhone 17 Pro Safari", "Tesla Touchscreen"]);

function ensureDirs() {
  fs.mkdirSync(path.join(ARTIFACT_DIR, "screenshots"), { recursive: true });
  fs.mkdirSync(QA_DIR, { recursive: true });
}

async function saveStageShot(page, name, projectName) {
  if (!SNAPSHOT_PROJECTS.has(projectName)) return null;
  ensureDirs();
  const safe = projectName.replace(/\s+/g, "-");
  const file = `${name}-${safe}.png`;
  const stage = page.getByTestId("rocket-stage");
  await stage.screenshot({ path: path.join(ARTIFACT_DIR, "screenshots", file) });
  await stage.screenshot({ path: path.join(QA_DIR, file) });
  return file;
}

async function activate(page, locator, isTouch) {
  await expect(locator).toBeVisible();
  if (isTouch) await locator.tap();
  else await locator.click();
}

async function gotoRocket(page, accel) {
  const qs = accel ? `?e2e=1&e2eAccel=${accel}` : "";
  await page.goto(`/games/rocket-rush/index.html${qs}`);
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
    } catch (e) {}
  });
  await page.reload();
}

async function startFromOverlay(page, isTouch) {
  await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
  await expect(page.getByTestId("start-overlay")).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
}

test.describe("Rocket Rush — more worlds (step 3)", () => {
  test("progress, twists, all planets, boss screen, landing reset", async ({ page }, testInfo) => {
    test.setTimeout(1500000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;
    const levelShots = { 4: false, 5: false, 6: false, 7: false, 8: false, 9: false, 10: false };
    let sawWarn = false;
    let sawRingIce = false;
    let sawJunkField = false;
    let sawIcySide = false;
    let sawJunkLanes = false;
    let lastRouteLevel = 1;
    let landedAfterLevel1 = false;

    await gotoRocket(page, 4);
    await page.evaluate(() => window.__rocketRushTestApi.setJourneyKeepAliveForTest(true));
    await expect(page.locator('[data-testid="continue-button"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="planet-picker-button"]')).toHaveCount(0);
    await startFromOverlay(page, isTouch);

    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getRouteCount())).toBe(10);

    const deadline = Date.now() + 1300000;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const endVisible = !document.getElementById("endOverlay").classList.contains("is-hidden");
        const bossPhase = api.getPhase() === "boss";
        return {
          routeLevel: api.getState().routeLevel,
          phase: api.getPhase(),
          bossPhase,
          twist: api.getTwistState(),
          types: api.getObstacles().map((o) => o.type),
          shield: api.getState().shield,
          atPlay: api.isRocketAtPlayPosition(),
          endVisible,
        };
      });

      if (snap.bossPhase || snap.endVisible) break;

      if (snap.routeLevel > lastRouteLevel) {
        await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.isRocketAtPlayPosition()), {
          timeout: 4000,
        }).toBeTruthy();
        if (snap.routeLevel === 2 && !landedAfterLevel1) {
          await saveStageShot(page, "rocket-after-planet-landing", projectName);
          landedAfterLevel1 = true;
        }
        lastRouteLevel = snap.routeLevel;
      }

      if (snap.routeLevel === 4) {
        if (snap.twist.warnFlash > 0.15) sawWarn = true;
        if (snap.types.includes("meteorStreak") && !levelShots[4]) {
          await saveStageShot(page, "rocket-level4-meteor-shower", projectName);
          levelShots[4] = true;
        }
      }
      if (snap.routeLevel === 5) {
        if (snap.types.includes("ringIce")) sawRingIce = true;
        if (sawRingIce && snap.phase === "running" && !levelShots[5]) {
          await saveStageShot(page, "rocket-level5-ring-gaps", projectName);
          levelShots[5] = true;
        }
      }
      if (snap.routeLevel === 6 && snap.phase === "running") {
        if (snap.types.includes("junk")) sawJunkField = true;
        if ((sawJunkField || snap.twist.twist === "junkField") && !levelShots[6]) {
          await saveStageShot(page, "rocket-level6-junk-field", projectName);
          levelShots[6] = true;
        }
      }
      if (snap.routeLevel === 7 && snap.phase === "running" && !levelShots[7]) {
        await saveStageShot(page, "rocket-level7-pluto-run", projectName);
        levelShots[7] = true;
      }
      if (snap.routeLevel === 8 && snap.phase === "running") {
        if (snap.types.includes("icyChunk")) sawIcySide = true;
        if ((sawIcySide || snap.twist.twist === "icySides") && !levelShots[8]) {
          await saveStageShot(page, "rocket-level8-haumea-ice", projectName);
          levelShots[8] = true;
        }
      }
      if (snap.routeLevel === 9 && snap.phase === "running") {
        const junkCount = snap.types.filter((t) => t === "junk").length;
        if (junkCount >= 3) sawJunkLanes = true;
        if ((sawJunkLanes || snap.twist.twist === "junkLanes") && !levelShots[9]) {
          await saveStageShot(page, "rocket-level9-makemake-lanes", projectName);
          levelShots[9] = true;
        }
      }
      if (snap.routeLevel === 10 && snap.phase === "running" && !levelShots[10]) {
        await saveStageShot(page, "rocket-level10-eris-final", projectName);
        levelShots[10] = true;
      }

      await page.waitForTimeout(350);
    }

    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase()), { timeout: 8000 }).toBe("boss");
    await saveStageShot(page, "rocket-galaxy-gate-boss", projectName);
    expect(sawWarn).toBeTruthy();
    expect(sawRingIce).toBeTruthy();
    expect(sawIcySide).toBeTruthy();
    expect(sawJunkLanes).toBeTruthy();
    for (const lv of [4, 5, 6, 7, 8, 9, 10]) expect(levelShots[lv]).toBeTruthy();

    await page.reload();
    await expect(page.locator('[data-testid="continue-button"]')).toHaveCount(0);
    await expect(page.getByTestId("start-button")).toContainText(/Earth/i);
    const legacy = await page.evaluate(() => window.localStorage.getItem("badri.rocket-rush.progress"));
    expect(legacy).toBeNull();
  });
});