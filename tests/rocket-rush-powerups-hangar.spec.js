const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const QA_DIR = path.join(process.cwd(), "qa-artifacts/rocket-rush");
const SNAPSHOT_PROJECTS = new Set(["Desktop Chrome", "iPhone 17 Pro Safari", "Tesla Touchscreen"]);
const WORLD_H = 960;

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

async function gotoE2E(page) {
  await page.goto("/games/rocket-rush/index.html?e2e=1&e2eAccel=3");
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
      window.localStorage.removeItem("badri.game-zone.totalStars");
      window.localStorage.removeItem("badri.rocket-rush.hangar");
      window.localStorage.removeItem("badri.rocket-rush.hangar.seen");
    } catch (e) {}
  });
  await page.reload();
}

async function startFlight(page, isTouch) {
  await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
  await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
}

test.describe("Rocket Rush — power-ups & hangar", () => {
  test("power-ups, timers, hangar unlocks, persistence", async ({ page }, testInfo) => {
    test.setTimeout(420000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await gotoE2E(page);
    await activate(page, page.locator('[data-testid="hangar-button"]'), isTouch);
    await expect(page.getByTestId("hangar-overlay")).toBeVisible();
    await saveStageShot(page, "rocket-hangar", projectName);
    await expect(page.getByTestId("hangar-rocket-golden")).toContainText(/Asteroid King/i);
    await expect(page.getByTestId("hangar-rocket-blaze")).toContainText(/Selected|Unlocked/);
    await expect(page.getByTestId("hangar-rocket-comet")).toContainText(/\/ 22 stars/);
    await activate(page, page.locator('[data-testid="close-hangar"]'), isTouch);

    await startFlight(page, isTouch);
    await page.waitForTimeout(400);
    await saveStageShot(page, "rocket-blaze-ingame", projectName);

    const shieldBeforeRepair = await page.evaluate(() => {
      window.__rocketRushTestApi.setShieldForTest(45);
      return 45;
    });

    await page.evaluate(() => {
      window.__rocketRushTestApi.spawnPowerForTest("repair");
    });
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(80);
      const sh = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
      if (sh > shieldBeforeRepair + 30) break;
    }
    const afterRepair = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(afterRepair).toBeGreaterThanOrEqual(shieldBeforeRepair + 35);
    await saveStageShot(page, "rocket-power-repair", projectName);

    await page.evaluate(() => {
      window.__rocketRushTestApi.setShieldForTest(80);
      window.__rocketRushTestApi.grantPowerForTest("bubble");
    });
    await expect(page.getByTestId("power-fx-hud")).toBeVisible();
    const shieldWithBubble = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    await page.evaluate(() => {
      for (let i = 0; i < 8; i++) window.__rocketRushTestApi.spawnObstacleForTest("meteorSmall");
    });
    await page.evaluate(({ isTouch }) => {
      const api = window.__rocketRushTestApi;
      const obs = api.getObstacles()[0];
      if (!obs) return;
      const stage = document.getElementById("stage");
      const r = api.getRocket();
      const c = api.worldToClient(r.x, r.y);
      stage.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: c.x,
          clientY: c.y,
          pointerId: 1,
          pointerType: isTouch ? "touch" : "mouse",
          bubbles: true,
          buttons: 1,
        })
      );
    }, { isTouch });
    await page.waitForTimeout(400);
    const shieldAfterHits = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(shieldAfterHits).toBeGreaterThanOrEqual(shieldWithBubble - 1);
    await saveStageShot(page, "rocket-power-bubble", projectName);

    await page.evaluate(() => {
      window.__rocketRushTestApi.setShieldForTest(100);
      window.__rocketRushTestApi.grantPowerForTest("speed");
    });
    const distBefore = await page.evaluate(() => window.__rocketRushTestApi.getState().distance);
    await page.waitForTimeout(700);
    const distAfter = await page.evaluate(() => window.__rocketRushTestApi.getState().distance);
    expect(distAfter - distBefore).toBeGreaterThan(80);
    const smashResult = await page.evaluate(async () => {
      const api = window.__rocketRushTestApi;
      api.clearFxForTest();
      api.setShieldForTest(100);
      api.grantPowerForTest("speed");
      api.spawnObstacleForTest("junk");
      const beforeJunk = api.getObstacles().filter((o) => o.type === "junk").length;
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        if (api.getFx().speed <= 0) break;
        const junkNow = api.getObstacles().filter((o) => o.type === "junk").length;
        if (junkNow < beforeJunk) {
          return { ok: true, shield: api.getState().shield };
        }
      }
      return {
        ok: false,
        shield: api.getState().shield,
        fx: api.getFx(),
        junk: api.getObstacles().filter((o) => o.type === "junk").length,
      };
    });
    expect(smashResult.ok).toBeTruthy();
    expect(smashResult.shield).toBeGreaterThanOrEqual(98);
    await saveStageShot(page, "rocket-power-speed", projectName);

    await page.evaluate(() => window.__rocketRushTestApi.grantPowerForTest("magnet"));
    await page.waitForTimeout(200);
    await expect.poll(async () => page.evaluate(() => window.__rocketRushTestApi.getFx().magnet)).toBeGreaterThan(0);
    await page.evaluate(() => window.__rocketRushTestApi.spawnStarForTest());
    await page.waitForTimeout(750);
    const pulled = await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      const p = api.getPickups()[0];
      if (!p) return api.getState().score > 0;
      const r = api.getRocket();
      return Math.abs(p.x - r.x) < 95 || api.getState().starsCollected > 0;
    });
    expect(pulled).toBeTruthy();
    await saveStageShot(page, "rocket-power-magnet", projectName);

    await page.evaluate(() => {
      window.__rocketRushTestApi.clearFxForTest();
      window.__rocketRushTestApi.grantPowerForTest("bubble");
    });
    const fx1 = await page.evaluate(() => window.__rocketRushTestApi.getFx().bubble);
    await page.evaluate(() => window.__rocketRushTestApi.grantPowerForTest("bubble"));
    const fx2 = await page.evaluate(() => window.__rocketRushTestApi.getFx().bubble);
    expect(fx1).toBeGreaterThan(4);
    expect(Math.abs(fx2 - fx1)).toBeLessThan(0.2);

    await page.evaluate(() => {
      window.__rocketRushTestApi.spawnStarForTest();
      const api = window.__rocketRushTestApi;
      const p = api.getPickups()[api.getPickups().length - 1];
      const r = api.getRocket();
      p.x = r.x;
      p.y = r.y;
    });
    await page.waitForTimeout(350);
    const total1 = await page.evaluate(() => window.__rocketRushTestApi.getTotalStars());
    expect(total1).toBeGreaterThanOrEqual(1);
    await page.reload();
    await page.evaluate(() => window.localStorage.setItem("badri.rocket-rush.howto", "1"));
    const totalAfterReload = await page.evaluate(() => window.__rocketRushTestApi.getTotalStars());
    expect(totalAfterReload).toBe(total1);

    await page.evaluate(() => window.__rocketRushTestApi.setTotalStars(25));
    await activate(page, page.locator('[data-testid="hangar-button"]'), isTouch);
    await expect(page.getByTestId("hangar-rocket-comet")).toContainText(/Unlocked|Selected/);
    await activate(page, page.locator('[data-testid="close-hangar"]'), isTouch);
    await activate(page, page.locator('[data-testid="hangar-button"]'), isTouch);
    await activate(page, page.getByTestId("hangar-rocket-comet"), isTouch);
    await activate(page, page.locator('[data-testid="close-hangar"]'), isTouch);
    await startFlight(page, isTouch);
    const selected = await page.evaluate(() => window.__rocketRushTestApi.getSelectedRocket());
    expect(selected).toBe("comet");
    await saveStageShot(page, "rocket-flying-comet", projectName);
  });
});