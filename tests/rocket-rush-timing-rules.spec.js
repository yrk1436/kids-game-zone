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
  if (!SNAPSHOT_PROJECTS.has(projectName)) return;
  ensureDirs();
  const safe = projectName.replace(/\s+/g, "-");
  const file = `${name}-${safe}.png`;
  const stage = page.getByTestId("rocket-stage");
  await stage.screenshot({ path: path.join(ARTIFACT_DIR, "screenshots", file) });
  await stage.screenshot({ path: path.join(QA_DIR, file) });
}

async function activate(page, locator, isTouch) {
  await expect(locator).toBeVisible();
  if (isTouch) await locator.tap();
  else await locator.click();
}

async function gotoE2E(page, qs) {
  await page.goto(`/games/rocket-rush/index.html?e2e=1${qs || ""}`);
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
    } catch (e) {}
  });
  await page.reload();
}

test.describe("Rocket Rush — level timing & rules", () => {
  test("timing config, start screen, lives, game over, stars persist", async ({ page }, testInfo) => {
    test.setTimeout(300000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await gotoE2E(page);
    await expect(page.getByTestId("start-button")).toContainText(/Earth/i);
    await expect(page.locator('[data-testid="continue-button"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="planet-picker-button"]')).toHaveCount(0);

    const timing = await page.evaluate(() => window.__rocketRushTestApi.getLevelTiming());
    const targets = [90, 105, 120, 135, 150, 165, 180];
    for (let i = 0; i < targets.length; i++) {
      const row = timing[i];
      expect(row.targetSeconds).toBe(targets[i]);
      expect(Math.abs(row.estimatedSeconds - targets[i])).toBeLessThanOrEqual(2);
      expect(row.distance).toBeGreaterThan(targets[i] * row.scrollSpeed * 0.75);
    }

    await gotoE2E(page, "&e2eAccel=1");
    await page.evaluate(() => window.__rocketRushTestApi.setJourneyKeepAliveForTest(true));
    await page.bringToFront();
    await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
    const t0 = Date.now();
    await expect
      .poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase()), { timeout: 200000 })
      .toMatch(/dash|landing/);
    await page.evaluate(() => window.__rocketRushTestApi.setJourneyKeepAliveForTest(false));
    const elapsed = (Date.now() - t0) / 1000;
    expect(elapsed).toBeGreaterThan(90 * 0.85);
    expect(elapsed).toBeLessThan(90 * 1.15);

    await gotoE2E(page, "&e2eAccel=3");
    await page.evaluate(() => window.__rocketRushTestApi.launchRoute(2));
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
    await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      api.setDistanceForTest(1200);
      api.clearObstaclesForTest();
      api.forceLoseLifeForTest();
    });
    const afterLife = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(afterLife.lives).toBe(2);
    expect(afterLife.shield).toBeGreaterThanOrEqual(99);
    expect(afterLife.distance).toBeLessThan(50);
    expect(afterLife.routeLevel).toBe(3);

    await page.evaluate(() => {
      window.__rocketRushTestApi.setTotalStars(41);
      window.__rocketRushTestApi.addLifetimeStarForTest();
    });
    const totalBefore = await page.evaluate(() => window.__rocketRushTestApi.getTotalStars());
    expect(totalBefore).toBeGreaterThanOrEqual(42);

    await page.evaluate(() => window.__rocketRushTestApi.forceGameOverForTest());
    await expect(page.getByTestId("game-over-overlay")).toBeVisible();
    await saveStageShot(page, "rocket-game-over", projectName);
    await activate(page, page.locator('[data-testid="game-over-play-again"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel)).toBe(1);
    const fresh = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(fresh.lives).toBe(3);
    expect(fresh.distance).toBeLessThan(5);

    await page.reload();
    await page.evaluate(() => window.localStorage.setItem("badri.rocket-rush.howto", "1"));
    const totalAfter = await page.evaluate(() => window.__rocketRushTestApi.getTotalStars());
    expect(totalAfter).toBe(totalBefore);
    const legacy = await page.evaluate(() => window.localStorage.getItem("badri.rocket-rush.progress"));
    expect(legacy).toBeNull();
  });
});