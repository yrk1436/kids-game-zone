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

async function gotoBossE2E(page, accel) {
  const a = accel ? `&e2eAccel=${accel}` : "";
  await page.goto(`/games/rocket-rush/index.html?e2e=1${a}`);
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("badri.rocket-rush.howto", "1");
      window.localStorage.removeItem("badri.rocket-rush.progress");
      window.localStorage.removeItem("badri.rocket-rush.bossBeat");
    } catch (e) {}
  });
  await page.reload();
}

test.describe("Rocket Rush — Asteroid King boss", () => {
  test("galaxy gate fight, stages, lives, victory, golden unlock", async ({ page }, testInfo) => {
    test.setTimeout(360000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await gotoBossE2E(page, 2);
    await page.evaluate(() => window.__rocketRushTestApi.startBossForTest());
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("boss");

    const cfg = await page.evaluate(() => window.__rocketRushTestApi.getBossConfig());
    expect(cfg.maxHealth).toBe(1500);
    expect(cfg.estimatedSeconds).toBeGreaterThanOrEqual(110);
    expect(cfg.estimatedSeconds).toBeLessThanOrEqual(200);

    const hp0 = (await page.evaluate(() => window.__rocketRushTestApi.getBossState())).health;

    await page.evaluate(() => window.__rocketRushTestApi.triggerBossWarnForTest());
    await expect
      .poll(() => page.evaluate(() => (window.__rocketRushTestApi.getBossState() || {}).mouthGlow || 0), {
        timeout: 5000,
      })
      .toBeGreaterThan(0.15);
    await saveStageShot(page, "rocket-boss-warn-glow", projectName);

    await page.evaluate(() => window.__rocketRushTestApi.setBossStageForTest(1));
    await saveStageShot(page, "rocket-boss-stage1", projectName);

    let tookDamage = false;
    const damageDeadline = Date.now() + 25000;
    while (Date.now() < damageDeadline && !tookDamage) {
      await page.evaluate(() => {
        if (window.__rocketRushTestApi.getBossShots().length === 0) {
          window.__rocketRushTestApi.spawnBossShotForTest();
        }
      });
      await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const shots = api.getBossShots();
        if (shots.length) {
          const s = shots[0];
          api.setRocketPosForTest(s.x, s.y + s.h * 0.55);
        }
      });
      await page.waitForTimeout(120);
      const sh = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
      if (sh < 99) tookDamage = true;
    }
    expect(tookDamage).toBeTruthy();

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const b = window.__rocketRushTestApi.getBossState();
            return b ? b.health : hp0;
          }),
        { timeout: 20000 }
      )
      .toBeLessThan(hp0);

    await page.evaluate(() => window.__rocketRushTestApi.setBossStageForTest(2));
    await saveStageShot(page, "rocket-boss-stage2", projectName);

    await page.evaluate(() => window.__rocketRushTestApi.setBossStageForTest(3));
    await page.evaluate(() => window.__rocketRushTestApi.fireBossBigShotForTest());
    await expect
      .poll(() => page.evaluate(() => window.__rocketRushTestApi.getBossShots().some((s) => s.kind === "big")), {
        timeout: 8000,
      })
      .toBeTruthy();

    await expect
      .poll(() => page.evaluate(() => window.__rocketRushTestApi.getBossShots().length), { timeout: 15000 })
      .toBeGreaterThanOrEqual(3);

    await saveStageShot(page, "rocket-boss-stage3-split", projectName);

    const beforeLife = await page.evaluate(() => window.__rocketRushTestApi.getBossState());
    await page.evaluate(() => window.__rocketRushTestApi.forceLoseLifeForTest());
    const afterLife = await page.evaluate(() => ({
      lives: window.__rocketRushTestApi.getState().lives,
      boss: window.__rocketRushTestApi.getBossState(),
    }));
    expect(afterLife.lives).toBe(2);
    expect(afterLife.boss.health).toBeGreaterThanOrEqual(beforeLife.maxHealth * 0.95);

    await page.evaluate(() => window.__rocketRushTestApi.forceBossWinForTest());
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase()), { timeout: 8000 }).toBe("victory");
    await expect(page.getByTestId("end-overlay")).toBeVisible();
    await expect(page.getByTestId("victory-stars")).toBeVisible();
    await saveStageShot(page, "rocket-boss-victory", projectName);

    const hangar = await page.evaluate(() => window.__rocketRushTestApi.getHangar());
    expect(hangar.unlocked).toContain("golden");
    expect(await page.evaluate(() => window.__rocketRushTestApi.isBossBeat())).toBeTruthy();

    await page.reload();
    await page.evaluate(() => window.localStorage.setItem("badri.rocket-rush.howto", "1"));
    const hangar2 = await page.evaluate(() => window.__rocketRushTestApi.getHangar());
    expect(hangar2.unlocked).toContain("golden");
  });

  test("reach boss after pluto with acceleration", async ({ page }, testInfo) => {
    test.setTimeout(900000);
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await gotoBossE2E(page, 4);
    await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
    await expect.poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");

    await page.evaluate(() => {
      const tick = () => {
        const api = window.__rocketRushTestApi;
        if (api.getPhase() !== "running" && api.getPhase() !== "dash" && api.getPhase() !== "landing") return;
        if (api.getState().shield < 35) {
          api.setShieldForTest(100);
          api.clearObstaclesForTest();
        }
      };
      window.__rrJourneyShield = setInterval(tick, 400);
    });
    await expect
      .poll(() => page.evaluate(() => window.__rocketRushTestApi.getPhase()), { timeout: 720000 })
      .toBe("boss");
    await page.evaluate(() => {
      if (window.__rrJourneyShield) clearInterval(window.__rrJourneyShield);
    });
    await saveStageShot(page, "rocket-reached-boss-journey", projectName);
  });
});