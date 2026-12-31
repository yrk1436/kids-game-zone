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
    test.setTimeout(600000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;
    const levelShots = { 4: false, 5: false, 6: false, 7: false };
    let sawWarn = false;
    let sawRingIce = false;
    let sawSpinJunk = false;
    let sawSpinHit = false;
    let spinShieldBase = 100;
    let lastRouteLevel = 1;
    let landedAfterLevel1 = false;

    await gotoRocket(page, 4);
    await expect(page.locator('[data-testid="continue-button"]')).toBeHidden();
    await startFromOverlay(page, isTouch);

    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getRouteCount())).toBe(7);

    const deadline = Date.now() + 540000;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const endVisible = !document.getElementById("endOverlay").classList.contains("is-hidden");
        return {
          routeLevel: api.getState().routeLevel,
          phase: api.getPhase(),
          twist: api.getTwistState(),
          types: api.getObstacles().map((o) => o.type),
          shield: api.getState().shield,
          atPlay: api.isRocketAtPlayPosition(),
          endVisible,
        };
      });

      if (snap.endVisible) break;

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
      if (snap.routeLevel === 6) {
        const fastJunk = await page.evaluate(() =>
          window.__rocketRushTestApi.getObstacles().some((o) => o.type === "junk" && Math.abs(o.spin) > 6)
        );
        if (fastJunk) sawSpinJunk = true;
      }
      if (snap.routeLevel === 6 && lastRouteLevel === 6 && spinShieldBase >= 90) {
        spinShieldBase = snap.shield;
      }
      if (snap.routeLevel === 6 && !sawSpinHit) {
        if (snap.types.includes("junk")) {
          const junk = await page.evaluate(() => {
            const obs = window.__rocketRushTestApi.getObstacles().filter((o) => o.type === "junk");
            if (!obs.length) return null;
            return obs.reduce((a, b) => (a.y > b.y ? a : b));
          });
          if (junk && junk.y > 200 && junk.y < 900) {
            const client = await page.evaluate(
              ({ ox, oy }) => window.__rocketRushTestApi.worldToClient(ox, oy + 60),
              { ox: junk.x, oy: junk.y }
            );
            if (isTouch) {
              await page.evaluate(
                async ({ tx, ty }) => {
                  const stage = document.getElementById("stage");
                  const mk = (t, b) =>
                    new PointerEvent(t, {
                      clientX: tx,
                      clientY: ty,
                      pointerId: 1,
                      pointerType: "touch",
                      bubbles: true,
                      buttons: b,
                    });
                  stage.dispatchEvent(mk("pointerdown", 1));
                  await new Promise((r) => setTimeout(r, 220));
                  stage.dispatchEvent(mk("pointermove", 1));
                },
                { tx: client.x, ty: client.y }
              );
            } else {
              await page.mouse.move(client.x, client.y);
              await page.mouse.down();
              await page.waitForTimeout(250);
              await page.mouse.up();
            }
          }
        }
        if (snap.shield < spinShieldBase - 2) sawSpinHit = true;
        if ((sawSpinHit || sawSpinJunk) && !levelShots[6]) {
          await saveStageShot(page, "rocket-level6-spin-junk", projectName);
          levelShots[6] = true;
        }
      }
      if (snap.routeLevel === 7 && snap.phase === "running" && !levelShots[7]) {
        await saveStageShot(page, "rocket-level7-final-run", projectName);
        levelShots[7] = true;
      }

      await page.waitForTimeout(350);
    }

    await expect(page.getByTestId("end-overlay")).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#endTitle")).toContainText(/Boss coming soon/i);
    expect(sawWarn).toBeTruthy();
    expect(sawRingIce).toBeTruthy();
    expect(sawSpinJunk || sawSpinHit).toBeTruthy();
    for (const lv of [4, 5, 6, 7]) expect(levelShots[lv]).toBeTruthy();

    const prog = await page.evaluate(() => window.__rocketRushTestApi.getProgress());
    expect(prog.destinationsUnlocked).toBeGreaterThanOrEqual(7);

    await page.reload();
    await expect(page.locator('[data-testid="continue-button"]')).toBeVisible();
    await activate(page, page.locator('[data-testid="planet-picker-button"]'), isTouch);
    await expect(page.getByTestId("planet-picker-overlay")).toBeVisible();
    await saveStageShot(page, "rocket-planet-picker", projectName);
    await activate(page, page.locator('[data-testid="close-planet-picker"]'), isTouch);

    await page.evaluate(() => {
      try {
        window.localStorage.setItem(
          "badri.rocket-rush.progress",
          JSON.stringify({ destinationsUnlocked: 2, continueRoute: 2 })
        );
      } catch (e) {}
    });
    await page.reload();
    await expect(page.locator('[data-testid="continue-button"]')).toContainText(/Mars/i);
    await activate(page, page.locator('[data-testid="continue-button"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel)).toBe(3);

    await page.reload();
    await activate(page, page.locator('[data-testid="planet-picker-button"]'), isTouch);
    await activate(page, page.locator('[data-testid="planet-pick-0"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel)).toBe(1);
  });
});