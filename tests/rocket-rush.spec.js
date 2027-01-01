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
  if (!SNAPSHOT_PROJECTS.has(projectName)) return null;
  ensureDirs();
  const safe = projectName.replace(/\s+/g, "-");
  const file = `${name}-${safe}.png`;
  const stage = page.getByTestId("rocket-stage");
  await stage.screenshot({ path: path.join(ARTIFACT_DIR, "screenshots", file) });
  await stage.screenshot({ path: path.join(QA_DIR, file) });
  return {
    artifact: path.join(ARTIFACT_DIR, "screenshots", file),
    qa: path.join(QA_DIR, file),
  };
}

async function activate(page, locator, isTouch) {
  await expect(locator).toBeVisible();
  if (isTouch) await locator.tap();
  else await locator.click();
}

async function dismissBlockingOverlays(page, isTouch) {
  if (await page.getByTestId("game-over-overlay").isVisible()) {
    await activate(page, page.locator('[data-testid="game-over-play-again"]'), isTouch);
  }
  if (await page.getByTestId("pause-overlay").isVisible()) {
    await activate(page, page.locator('[data-testid="resume-button"]'), isTouch);
  }
}

async function startRunning(page, isTouch, opts) {
  const accel = opts?.accel ? `&e2eAccel=${opts.accel}` : "";
  await page.goto(`/games/rocket-rush/index.html${accel ? "?e2e=1" + accel : ""}`);
  if (opts?.skipHowto) {
    await page.evaluate(() => {
      try {
        window.localStorage.setItem("badri.rocket-rush.howto", "1");
      } catch (e) {}
    });
    await page.reload();
  }
  await activate(page, page.locator('[data-testid="start-button"]'), isTouch);
  await expect(page.getByTestId("start-overlay")).toBeHidden();
  await expect.poll(async () => page.evaluate(() => window.__rocketRushTestApi.getPhase())).toBe("running");
}

/** Real pointer drag on the stage (touch or mouse). */
async function dragOnStage(page, fromFrac, toFrac, isTouch) {
  const box = await page.getByTestId("rocket-stage").boundingBox();
  expect(box).toBeTruthy();
  const x1 = box.x + box.width * fromFrac.x;
  const y1 = box.y + box.height * fromFrac.y;
  const x2 = box.x + box.width * toFrac.x;
  const y2 = box.y + box.height * toFrac.y;

  if (isTouch) {
    await page.evaluate(
      async ({ x1, y1, x2, y2 }) => {
        const stage = document.getElementById("stage");
        const mk = (type, x, y) =>
          new PointerEvent(type, {
            bubbles: true,
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            buttons: type === "pointerup" ? 0 : 1,
          });
        stage.dispatchEvent(mk("pointerdown", x1, y1));
        await new Promise((r) => setTimeout(r, 30));
        stage.dispatchEvent(mk("pointermove", x2, y2));
        await new Promise((r) => setTimeout(r, 30));
        stage.dispatchEvent(mk("pointerup", x2, y2));
      },
      { x1, y1, x2, y2 }
    );
  } else {
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 8 });
    await page.mouse.up();
  }
}

async function steerRocketToWorld(page, wx, wy, isTouch) {
  const target = await page.evaluate(
    ({ wx, wy }) => window.__rocketRushTestApi.worldToClient(wx, wy),
    { wx, wy }
  );
  const box = await page.getByTestId("rocket-stage").boundingBox();
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  if (isTouch) {
    await page.evaluate(
      async ({ cx, cy, tx, ty }) => {
        const stage = document.getElementById("stage");
        const mk = (type, x, y) =>
          new PointerEvent(type, {
            bubbles: true,
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            buttons: type === "pointerup" ? 0 : 1,
          });
        stage.dispatchEvent(mk("pointerdown", cx, cy));
        await new Promise((r) => setTimeout(r, 20));
        stage.dispatchEvent(mk("pointermove", tx, ty));
        await new Promise((r) => setTimeout(r, 120));
      },
      { cx, cy, tx: target.x, ty: target.y }
    );
  } else {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 10 });
    await page.mouse.move(target.x, target.y);
    await page.waitForTimeout(100);
    await page.mouse.up();
  }
}

test.describe("Rocket Rush — real play", () => {
  test("E2E: input, collisions, levels, how-to, aspect ratio", async ({ page }, testInfo) => {
    test.setTimeout(900000);
    const isTouch = !!testInfo.project.use.hasTouch;
    const projectName = testInfo.project.name;

    // First-visit how-to card, then brief-only on return
    await page.goto("/games/rocket-rush/index.html");
    await page.evaluate(() => {
      try {
        window.localStorage.removeItem("badri.rocket-rush.howto");
      } catch (e) {}
    });
    await page.reload();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const howto = document.getElementById("startHowto");
          const brief = document.getElementById("startBrief");
          return (
            howto && !howto.classList.contains("is-hidden") && brief && brief.classList.contains("is-hidden")
          );
        })
      )
      .toBeTruthy();
    await page.evaluate(() => window.localStorage.setItem("badri.rocket-rush.howto", "1"));
    await page.reload();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const howto = document.getElementById("startHowto");
          const brief = document.getElementById("startBrief");
          return (
            brief && !brief.classList.contains("is-hidden") && howto && howto.classList.contains("is-hidden")
          );
        })
      )
      .toBeTruthy();

    await startRunning(page, isTouch, { skipHowto: true, accel: 2 });

    let sawDash = false;
    const dashShot = page
      .waitForFunction(
        () => {
          const api = window.__rocketRushTestApi;
          if (!api || api.getPhase() !== "dash") return false;
          return api.getRocket().y < 528;
        },
        { timeout: 240000, polling: 25 }
      )
      .then(async () => {
        sawDash = true;
        await saveStageShot(page, "rocket-mid-dash", projectName);
      })
      .catch(() => {});

    const view = await page.evaluate(() => window.__rocketRushTestApi.getView());
    expect(view.uniformScale).toBeTruthy();
    if (projectName === "Tesla Touchscreen") {
      expect(view.worldW).toBeGreaterThan(view.worldH);
    }

    const rocketSize = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
    expect(rocketSize.w).toBeGreaterThanOrEqual(48);
    expect(rocketSize.w).toBeLessThanOrEqual(54);
    expect(rocketSize.h).toBeGreaterThanOrEqual(72);
    expect(rocketSize.h).toBeLessThanOrEqual(82);
    expect(rocketSize.padding).toBeGreaterThanOrEqual(8);

    const bigSpec = await page.evaluate(() => window.__rocketRushTestApi.getObstacleSpec("asteroidBig"));
    expect(bigSpec.w).toBeGreaterThanOrEqual(90);
    expect(bigSpec.h).toBeGreaterThanOrEqual(90);

    const level1Speed = await page.evaluate(() => window.__rocketRushTestApi.getState().scrollSpeed);

    await expect
      .poll(async () => page.evaluate(() => window.__rocketRushTestApi.getState().obstacleCount), {
        timeout: 12000,
      })
      .toBeGreaterThan(1);

    await saveStageShot(page, "rocket-level1-obstacles", projectName);

    await expect
      .poll(async () => page.evaluate(() => window.__rocketRushTestApi.getPickups().length), {
        timeout: 45000,
      })
      .toBeGreaterThan(0);

    let starsShot = false;
    const hasStarsAndJunk = await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      return api.getPickups().length > 0 && api.getState().obstacleCount > 0;
    });
    if (hasStarsAndJunk) {
      await saveStageShot(page, "rocket-stars-level1", projectName);
      starsShot = true;
    }

    const shieldBeforeStar = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    const scoreBeforeStar = await page.evaluate(() => window.__rocketRushTestApi.getState().score);
    let collected = false;
    for (let attempt = 0; attempt < 45 && !collected; attempt++) {
      const pick = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const list = api.getPickups();
        if (!list.length) return null;
        let best = list[0];
        let bestY = best.y;
        for (const p of list) {
          if (p.y > bestY) {
            bestY = p.y;
            best = p;
          }
        }
        return best;
      });
      if (pick && pick.y > WORLD_H * 0.35 && pick.y < WORLD_H * 0.92) {
        await steerRocketToWorld(page, pick.x, pick.y + 40, isTouch);
        await page.waitForTimeout(220);
      } else {
        await page.waitForTimeout(150);
      }
      const st = await page.evaluate(() => window.__rocketRushTestApi.getState());
      if (st.score > scoreBeforeStar && st.starsCollected >= 1) collected = true;
    }
    expect(collected).toBeTruthy();
    const afterStar = await page.evaluate(() => window.__rocketRushTestApi.getState());
    expect(afterStar.score).toBeGreaterThan(scoreBeforeStar);
    expect(afterStar.shield).toBeGreaterThan(0);

    const scoreAfterFirst = afterStar.score;
    await expect
      .poll(
        async () => {
          const pick = await page.evaluate(() => {
            const list = window.__rocketRushTestApi.getPickups();
            if (!list.length) return null;
            return list.reduce((a, b) => (a.y > b.y ? a : b));
          });
          if (pick) await steerRocketToWorld(page, pick.x, pick.y + 35, isTouch);
          if (!isTouch) await page.mouse.up();
          await page.waitForTimeout(180);
          const st = await page.evaluate(() => window.__rocketRushTestApi.getState());
          return (
            (st.combo >= 2 && st.score > scoreAfterFirst + 40) ||
            (st.starsCollected >= 2 && st.score >= scoreAfterFirst + 40)
          );
        },
        { timeout: 90000, intervals: [200, 250, 300] }
      )
      .toBeTruthy();

    // Rocket should sit above the finger on touch / drag
    const box = await page.getByTestId("rocket-stage").boundingBox();
    const fx = box.x + box.width * 0.5;
    const fy = box.y + box.height * 0.82;
    await page.evaluate(
      ({ fx, fy, isTouch }) => {
        const stage = document.getElementById("stage");
        const mk = (type) =>
          new PointerEvent(type, {
            clientX: fx,
            clientY: fy,
            pointerId: 1,
            pointerType: isTouch ? "touch" : "mouse",
            bubbles: true,
            buttons: type === "pointerup" ? 0 : 1,
          });
        stage.dispatchEvent(mk("pointerdown"));
        stage.dispatchEvent(mk("pointermove"));
      },
      { fx, fy, isTouch }
    );
    await page.waitForTimeout(isTouch ? 120 : 50);
    await expect
      .poll(
        async () =>
          page.evaluate(({ fy }) => {
            const api = window.__rocketRushTestApi;
            const lift = api.getTouchLift();
            const rect = document.getElementById("gameCanvas").getBoundingClientRect();
            const fingerY = ((fy - rect.top) / rect.height) * api.getView().worldH;
            const rocket = api.getRocket();
            const gap = fingerY - rocket.y;
            return rocket.y < fingerY && gap >= Math.min(lift * 0.2, 8);
          }, { fy }),
        { timeout: 3000 }
      )
      .toBeTruthy();
    await page.evaluate(
      ({ fx, fy, isTouch }) =>
        document.getElementById("stage").dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: fx,
            clientY: fy,
            pointerId: 1,
            pointerType: isTouch ? "touch" : "mouse",
            bubbles: true,
          })
        ),
      { fx, fy, isTouch }
    );

    await dragOnStage(page, { x: 0.25, y: 0.8 }, { x: 0.75, y: 0.8 }, isTouch);
    if (!isTouch) await page.mouse.up();
    const afterDrag = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
    expect(afterDrag.x).toBeGreaterThan(200);

    if (!isTouch) {
      await page.mouse.up();
      await steerRocketToWorld(page, 180, WORLD_H * 0.82, false);
      await page.mouse.up();
      const beforeKey = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
      const maxX = await page.evaluate(() => window.__rocketRushTestApi.getView().worldW * 0.85);
      expect(beforeKey.x).toBeLessThan(maxX);
      await page.getByTestId("rocket-stage").click({ position: { x: 40, y: 200 } });
      await page.keyboard.down("ArrowRight");
      await page.waitForTimeout(600);
      await page.keyboard.up("ArrowRight");
      const afterKey = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
      expect(afterKey.x - beforeKey.x).toBeGreaterThan(1);
    }

    // Real collision — hold the rocket under a falling obstacle
    await page.evaluate(() => window.__rocketRushTestApi.setShieldForTest(100));
    const shieldBeforeHit = 100;
    let collided = false;
    for (let attempt = 0; attempt < 100 && !collided; attempt++) {
      const obs = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        const rocket = api.getRocket();
        let best = null;
        let bestScore = 1e9;
        for (const o of api.getObstacles()) {
          const dy = Math.abs(o.y + 30 - rocket.y);
          if (dy < bestScore) {
            bestScore = dy;
            best = o;
          }
        }
        return best;
      });
      if (obs) {
        const client = await page.evaluate(
          ({ ox, oy }) => window.__rocketRushTestApi.worldToClient(ox, oy),
          { ox: obs.x, oy: WORLD_H * 0.82 }
        );
        await page.evaluate(
          async ({ tx, ty, isTouch }) => {
            const stage = document.getElementById("stage");
            const mk = (type, buttons) =>
              new PointerEvent(type, {
                clientX: tx,
                clientY: ty,
                pointerId: 1,
                pointerType: isTouch ? "touch" : "mouse",
                bubbles: true,
                buttons,
              });
            stage.dispatchEvent(mk("pointerdown", 1));
            await new Promise((r) => setTimeout(r, 180));
            stage.dispatchEvent(mk("pointermove", 1));
            await new Promise((r) => setTimeout(r, 180));
            stage.dispatchEvent(mk("pointerup", 0));
          },
          { tx: client.x, ty: client.y, isTouch }
        );
      } else {
        await page.waitForTimeout(120);
      }
      const sh = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
      if (sh < shieldBeforeHit - 2) collided = true;
    }
    expect(collided).toBeTruthy();
    const afterHit = await page.evaluate(() => window.__rocketRushTestApi.getState());
    const dmgTaken = shieldBeforeHit - afterHit.shield;
    const hitType = afterHit.lastHitType || "junk";
    const expectedHit = await page.evaluate((t) => window.__rocketRushTestApi.expectedDamage(t), hitType);
    expect(dmgTaken).toBeGreaterThanOrEqual(Math.min(expectedHit, 8) - 2);
    expect(dmgTaken).toBeLessThanOrEqual(expectedHit * 2.5 + 2);
    expect(afterHit.invuln).toBeGreaterThan(0.35);

    const shieldMid = afterHit.shield;
    await page.waitForTimeout(400);
    const stillInvuln = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(stillInvuln).toBe(shieldMid);

    // Dodge: hold far from next threat (clear debris so we're testing intentional steering, not random hits)
    await page.evaluate(() => window.__rocketRushTestApi.clearObstaclesForTest());
    const shieldBeforeDodge = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    const wide = await page.evaluate(() => window.__rocketRushTestApi.getView().worldW);
    await steerRocketToWorld(page, wide * 0.12, WORLD_H * 0.78, isTouch);
    await page.waitForTimeout(800);
    await steerRocketToWorld(page, wide * 0.88, WORLD_H * 0.78, isTouch);
    await page.waitForTimeout(900);
    const afterDodge = await page.evaluate(() => window.__rocketRushTestApi.getState().shield);
    expect(afterDodge).toBeGreaterThanOrEqual(shieldBeforeDodge - 1);

    if (isTouch) await activate(page, page.locator('[data-testid="pause-button"]'), isTouch);
    else await page.keyboard.press(" ");
    await expect(page.getByTestId("pause-overlay")).toBeVisible();
    const frozenDist = await page.evaluate(() => window.__rocketRushTestApi.getState().distance);
    await page.waitForTimeout(600);
    const stillDist = await page.evaluate(() => window.__rocketRushTestApi.getState().distance);
    expect(stillDist).toBe(frozenDist);
    await activate(page, page.locator('[data-testid="resume-button"]'), isTouch);

    if (isTouch) {
      await page.evaluate(() => window.__rocketRushTestApi.setJourneyKeepAliveForTest(true));
    }

    // Play level 1 through real time until Moon landing (route level >= 2)
    await expect
      .poll(async () => {
        await dismissBlockingOverlays(page, isTouch);
        const lv = await page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel);
        return lv >= 2;
      }, { timeout: 300000 })
      .toBeTruthy();

    await dashShot;
    const dashCount = await page.evaluate(() => window.__rocketRushTestApi.getState().dashCount);
    expect(sawDash || dashCount >= 1).toBeTruthy();

    await expect
      .poll(
        async () => {
          const s = await page.evaluate(() => window.__rocketRushTestApi.getState());
          if (s.routeLevel < 2) return 0;
          return s.scrollSpeed;
        },
        { timeout: 15000 }
      )
      .toBeGreaterThan(level1Speed * 1.05);

    await expect
      .poll(
        async () => {
          await dismissBlockingOverlays(page, isTouch);
          return page.evaluate(() => {
            const s = window.__rocketRushTestApi.getState();
            if (s.routeLevel < 2) return false;
            if (s.routeLevel > 2) return true;
            const types = window.__rocketRushTestApi.getObstacles().map((o) => o.type);
            return types.includes("satellite") || types.includes("meteorMed");
          });
        },
        { timeout: 55000 }
      )
      .toBeTruthy();
    await saveStageShot(page, "rocket-level2-obstacles", projectName);

    await expect
      .poll(async () => {
        await dismissBlockingOverlays(page, isTouch);
        const lv = await page.evaluate(() => window.__rocketRushTestApi.getState().routeLevel);
        return lv >= 3;
      }, { timeout: isTouch ? 480000 : 240000 })
      .toBeTruthy();

    await expect
      .poll(
        async () => {
          await dismissBlockingOverlays(page, isTouch);
          return page.evaluate(() => {
            const s = window.__rocketRushTestApi.getState();
            if (s.routeLevel < 3) return false;
            const types = window.__rocketRushTestApi.getObstacles().map((o) => o.type);
            return types.includes("asteroidBig");
          });
        },
        { timeout: isTouch ? 90000 : 55000 }
      )
      .toBeTruthy();
    await expect
      .poll(
        async () => {
          await dismissBlockingOverlays(page, isTouch);
          return page.evaluate(() => {
            const api = window.__rocketRushTestApi;
            const big = api.getObstacles().find((o) => o.type === "asteroidBig");
            return big && big.w >= 90;
          });
        },
        { timeout: 15000 }
      )
      .toBeTruthy();

    const starsOnL3 = await page.evaluate(() => {
      const api = window.__rocketRushTestApi;
      return api.getPickups().length > 0 && api.getObstacles().some((o) => o.type === "asteroidBig");
    });
    try {
      if (starsOnL3 || !starsShot) {
        await saveStageShot(page, "rocket-stars-level3", projectName);
      } else {
        await saveStageShot(page, "rocket-level3-obstacles", projectName);
      }
    } catch (e) {
      await saveStageShot(page, "rocket-level3-obstacles", projectName);
    }
  });
});

async function stageCenterClient(page) {
  const box = await page.getByTestId("rocket-stage").boundingBox();
  expect(box).toBeTruthy();
  return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.78 };
}

async function releaseStagePointer(page, isTouch) {
  const { x, y } = await stageCenterClient(page);
  if (isTouch) {
    await page.evaluate(
      ({ x, y }) =>
        document.getElementById("stage").dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            bubbles: true,
            buttons: 0,
          })
        ),
      { x, y }
    );
  } else {
    await page.mouse.up();
  }
}

async function pressStagePointer(page, isTouch) {
  const { x, y } = await stageCenterClient(page);
  if (isTouch) {
    await page.evaluate(
      ({ x, y }) =>
        document.getElementById("stage").dispatchEvent(
          new PointerEvent("pointerdown", {
            clientX: x,
            clientY: y,
            pointerId: 1,
            pointerType: "touch",
            bubbles: true,
            buttons: 1,
          })
        ),
      { x, y }
    );
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
  }
}

async function waitForLevelTwoNoFurtherInput(page, isTouch) {
  await dismissBlockingOverlays(page, isTouch);
  let landAt = 0;
  await expect
    .poll(async () => {
      await dismissBlockingOverlays(page, isTouch);
      const data = await page.evaluate(() => {
        const api = window.__rocketRushTestApi;
        return {
          routeLevel: api.getState().routeLevel,
          landAt: api.getLastLevelLandAt(),
          atPlay: api.isRocketAtPlayPosition(),
          phase: api.getPhase(),
        };
      });
      if (data.routeLevel >= 2 && data.landAt > 0) landAt = data.landAt;
      return data.routeLevel >= 2;
    }, { timeout: 90000 })
    .toBeTruthy();

  await expect
    .poll(async () => {
      return page.evaluate(({ landAt }) => {
        const api = window.__rocketRushTestApi;
        if (api.getState().routeLevel < 2) return false;
        if (!api.isRocketAtPlayPosition() || api.getPhase() !== "running") return false;
        if (landAt > 0) {
          return performance.now() - landAt <= 3000;
        }
        return true;
      }, { landAt });
    }, { timeout: 4000 })
    .toBeTruthy();

  return landAt;
}

test.describe("Rocket Rush — level end rocket reset", () => {
  test("rocket returns to play position without tap after pointer released", async ({ page }, testInfo) => {
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await startRunning(page, isTouch, { skipHowto: true, accel: 4 });

    await pressStagePointer(page, isTouch);
    await page.waitForTimeout(200);
    await releaseStagePointer(page, isTouch);

    await expect
      .poll(async () => {
        const s = await page.evaluate(() => window.__rocketRushTestApi.getState());
        return s.distanceGoal > 0 && s.distance / s.distanceGoal >= 0.35;
      }, { timeout: 60000 })
      .toBeTruthy();

    await waitForLevelTwoNoFurtherInput(page, isTouch);

    const rocket = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
    expect(Math.abs(rocket.y - rocket.playY)).toBeLessThanOrEqual(28);
    await saveStageShot(page, "rocket-after-landing", projectName);
  });

  test("rocket returns to play position with pointer held through dash", async ({ page }, testInfo) => {
    const projectName = testInfo.project.name;
    if (!SNAPSHOT_PROJECTS.has(projectName)) {
      test.skip();
      return;
    }
    const isTouch = !!testInfo.project.use.hasTouch;

    await startRunning(page, isTouch, { skipHowto: true, accel: 4 });

    await expect
      .poll(async () => {
        const s = await page.evaluate(() => window.__rocketRushTestApi.getState());
        return s.distance / s.distanceGoal >= 0.55;
      }, { timeout: 55000 })
      .toBeTruthy();

    await pressStagePointer(page, isTouch);

    await waitForLevelTwoNoFurtherInput(page, isTouch);

    const rocket = await page.evaluate(() => window.__rocketRushTestApi.getRocket());
    expect(Math.abs(rocket.y - rocket.playY)).toBeLessThanOrEqual(28);

    await releaseStagePointer(page, isTouch);
    await saveStageShot(page, "rocket-after-landing-held", projectName);
  });
});

test.describe("Rocket Rush hub tile", () => {
  test("tile matches grid footprint", async ({ page }, testInfo) => {
    if (!SNAPSHOT_PROJECTS.has(testInfo.project.name)) {
      test.skip();
      return;
    }
    await page.goto("/index.html");
    const tile = page.locator('a.tile--playable[href="games/rocket-rush/index.html"]');
    await expect(tile).toBeVisible();
    const sizes = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll(".tile-grid .tile")];
      return tiles.map((t) => {
        const r = t.getBoundingClientRect();
        return { w: r.width, h: r.height, name: t.querySelector(".tile__name")?.textContent || "" };
      });
    });
    const rocket = sizes.find((s) => s.name === "Rocket Rush");
    expect(Math.abs(rocket.w - sizes[0].w)).toBeLessThanOrEqual(2);
    expect(Math.abs(rocket.h - sizes[0].h)).toBeLessThanOrEqual(2);
  });
});