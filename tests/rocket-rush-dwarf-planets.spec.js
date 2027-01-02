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

async function gotoRocket(page) {
  await page.goto("/games/rocket-rush/index.html?e2e=1&e2eAccel=4");
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
    } catch (e) {}
  });
  await page.reload();
}

test.describe("Rocket Rush — dwarf planets (8–10)", () => {
  test("Haumea, Makemake, Eris twists and boss after Eris", async ({ page }, testInfo) => {
    test.setTimeout(1500000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;
    const midShots = { 8: false, 9: false, 10: false };

    await gotoRocket(page);
    await page.evaluate(() => window.__rocketRushTestApi.setJourneyKeepAliveForTest(true));
    await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getRouteCount())).toBe(10);

    const deadline = Date.now() + 1250000;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const st = api.getState();
        const twist = api.getTwistState();
        const types = api.getObstacles().map((o) => o.type);
        const distFrac = st.distanceGoal > 0 ? st.distance / st.distanceGoal : 0;
        return {
          phase: api.getPhase(),
          routeLevel: st.routeLevel,
          twist: twist.twist,
          types,
          distFrac,
          hasVx: api.getObstacles().some((o) => o.vx !== undefined && o.vx !== 0),
        };
      });

      if (snap.phase === "boss") break;

      if (snap.phase === "running" && snap.distFrac > 0.32 && snap.distFrac < 0.72) {
        if (snap.routeLevel === 8 && !midShots[8]) {
          expect(snap.twist).toBe("icySides");
          await saveStageShot(page, "rocket-mid-level8-haumea", projectName);
          midShots[8] = true;
        }
        if (snap.routeLevel === 9 && !midShots[9]) {
          expect(snap.twist).toBe("junkLanes");
          await saveStageShot(page, "rocket-mid-level9-makemake", projectName);
          midShots[9] = true;
        }
        if (snap.routeLevel === 10 && !midShots[10]) {
          expect(snap.twist).toBe("finalRun");
          await saveStageShot(page, "rocket-mid-level10-eris", projectName);
          midShots[10] = true;
        }
      }

      await page.waitForTimeout(300);
    }

    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase()), { timeout: 12000 }).toBe("boss");
    const beforeBoss = await page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel);
    expect(beforeBoss).toBe(10);
    for (const lv of [8, 9, 10]) expect(midShots[lv]).toBeTruthy();
    await saveStageShot(page, "rocket-boss-after-eris", projectName);
  });
});