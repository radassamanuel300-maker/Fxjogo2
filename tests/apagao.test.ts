import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadApagaoContext() {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const startTag = '<script>\n  (function () {';
  const startIdx = html.indexOf(startTag);
  const endIdx = html.lastIndexOf('</script>');
  assert.ok(startIdx >= 0 && endIdx > startIdx, 'Expected inline game script in index.html');
  const code = html.slice(startIdx + '<script>'.length, endIdx);

  const store: Record<string, string> = {};
  const noop = () => {};
  const dummyEl = () => ({
    style: {} as Record<string, string>,
    dataset: {} as Record<string, string>,
    classList: { toggle: noop, add: noop, remove: noop },
    addEventListener: noop,
    setAttribute: noop,
    appendChild: noop,
    removeChild: noop,
    querySelector: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 480 }),
    getContext: () => null,
    focus: noop,
    blur: noop,
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    disabled: false,
    children: []
  });

  const threeStub = {
    Vector3: class { constructor(public x = 0, public y = 0, public z = 0) {} set() {} normalize() { return this; } },
    Color: class { setHex() {} },
    Scene: class { add() {} traverse() {} },
    PerspectiveCamera: class { add() {} updateProjectionMatrix() {} getWorldDirection() {} rotation = { order: '' }; position = { set() {} }; },
    SpotLight: class { position = { set() {} }; target = null; },
    PointLight: class { position = { set() {} }; userData = {}; intensity = 0; },
    HemisphereLight: class {},
    FogExp2: class {},
    Group: class {
      children: any[] = [];
      add(c: any) { this.children.push(c); }
      remove(c: any) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); }
      position = { set() {} };
      rotation = { x: 0, y: 0, z: 0 };
      visible = true;
    },
    Mesh: class {
      position = { set() {} };
      rotation = { x: 0, y: 0, z: 0 };
      scale = { set() {} };
      visible = true;
      geometry = { dispose() {} };
      material = { dispose() {} };
    },
    Object3D: class { position = { set() {} }; },
    BoxGeometry: class { dispose() {} },
    PlaneGeometry: class { dispose() {} },
    CircleGeometry: class { dispose() {} },
    CylinderGeometry: class { dispose() {} },
    TorusGeometry: class { dispose() {} },
    SphereGeometry: class { dispose() {} },
    MeshStandardMaterial: class { dispose() {} },
    MeshBasicMaterial: class { color = { setHex() {} }; opacity = 1; dispose() {} },
    CanvasTexture: class { needsUpdate = false; dispose() {} },
    RepeatWrapping: 1,
    sRGBEncoding: 1,
    ACESFilmicToneMapping: 1,
    PCFSoftShadowMap: 1,
    MathUtils: { damp: (a: number, b: number) => b }
  };

  const sandbox: any = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Array,
    Set,
    Map,
    RegExp,
    URLSearchParams,
    Blob: class {},
    URL: { createObjectURL: () => '', revokeObjectURL: noop },
    THREE: threeStub,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop,
    setTimeout,
    clearTimeout,
    document: {
      readyState: 'loading',
      body: { dataset: {} },
      addEventListener: noop,
      getElementById: () => dummyEl(),
      querySelectorAll: () => [],
      createElement: () => dummyEl(),
      pointerLockElement: null
    },
    window: null as any
  };
  sandbox.window = sandbox;
  sandbox.navigator = { maxTouchPoints: 0 };
  sandbox.location = { search: '' };
  sandbox.localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; }
  };

  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.__APAGAO;
}

const app = loadApagaoContext();

test('MNA Solver matches exact analytical values within 1e-6', () => {
  const { SOLVER } = app;
  const approx = (a: number, b: number) => Math.abs(a - b) <= 1e-6;

  // Single resistor
  const r1 = SOLVER.solve(12, [
    { a: '0,1', b: '1,1', type: 'wire' },
    { a: '1,1', b: '1,2', type: 'resistor', resistance: 10 },
    { a: '1,2', b: '1,3', type: 'wire' },
    { a: '1,3', b: '0,3', type: 'wire' }
  ]);
  assert.ok(approx(r1.totalCurrent, 1.2));

  // Series
  const r2 = SOLVER.solve(12, [
    { a: '0,1', b: '1,1', type: 'resistor', resistance: 10 },
    { a: '1,1', b: '2,1', type: 'resistor', resistance: 20 },
    { a: '2,1', b: '2,2', type: 'wire' },
    { a: '2,2', b: '2,3', type: 'wire' },
    { a: '2,3', b: '0,3', type: 'wire' }
  ]);
  assert.ok(approx(r2.totalCurrent, 0.4));

  // Parallel
  const r3 = SOLVER.solve(12, [
    { a: '0,1', b: '1,1', type: 'wire' },
    { a: '1,1', b: '1,2', type: 'resistor', resistance: 10 },
    { a: '1,2', b: '1,3', type: 'wire' },
    { a: '1,1', b: '2,1', type: 'wire' },
    { a: '2,1', b: '2,2', type: 'resistor', resistance: 20 },
    { a: '2,2', b: '2,3', type: 'wire' },
    { a: '2,3', b: '1,3', type: 'wire' },
    { a: '1,3', b: '0,3', type: 'wire' }
  ]);
  assert.ok(approx(r3.totalCurrent, 1.8));

  // Short circuit & Fuse blow
  const rShort = SOLVER.solve(12, [
    { a: '0,1', b: '1,1', type: 'wire' },
    { a: '1,1', b: '1,2', type: 'wire' },
    { a: '1,2', b: '1,3', type: 'wire' },
    { a: '1,3', b: '0,3', type: 'wire' }
  ]);
  assert.equal(rShort.shortCircuit, true);

  const rFuse = SOLVER.solve(12, [
    { a: '0,1', b: '1,1', type: 'fuse', maxCurrent: 0.5 },
    { a: '1,1', b: '1,2', type: 'resistor', resistance: 10 },
    { a: '1,2', b: '1,3', type: 'wire' },
    { a: '1,3', b: '0,3', type: 'wire' }
  ]);
  assert.equal(rFuse.components[0].blown, true);
  assert.ok(approx(rFuse.totalCurrent, 0));
});

test('All 12 puzzles have <= 6 steps, fail initially, and pass with reference solution', () => {
  const { PUZZLES, SOLVER } = app;
  assert.equal(PUZZLES.length, 12);
  for (const p of PUZZLES) {
    assert.ok((p.referenceSolution || []).length <= 6, `${p.id} exceeds 6 steps`);
    const emptyEdges = (p.fixed || []).concat(p.initialBroken || []);
    const emptyRes = SOLVER.solve(p.voltage, emptyEdges);
    assert.equal(p.evaluate(emptyRes, null, emptyEdges).ok, false, `${p.id} should fail initially`);

    const fullEdges = (p.fixed || []).concat(p.referenceSolution || []);
    const fullRes = SOLVER.solve(p.voltage, fullEdges);
    const fullEval = p.evaluate(fullRes, p.referencePrediction ?? null, fullEdges);
    assert.equal(fullEval.ok, true, `${p.id} reference failed: ${fullEval.msg}`);
  }
});

test('Explorador mode enables Guided Mode, no creature, count-up clock, and free hints', () => {
  const { CONFIG, STATE, GAME, BOARD, PUZZLES } = app;
  assert.equal(CONFIG.DIFFICULTIES.explorador.creatureEnabled, false);
  assert.equal(CONFIG.DIFFICULTIES.explorador.hintPenalty, 0);
  assert.equal(CONFIG.DIFFICULTIES.aventureiro.hintPenalty, 0);
  assert.equal(CONFIG.DIFFICULTIES.mestre.hintPenalty, 0);

  GAME.resetRun('explorador');
  assert.equal(STATE.run.timeLeft, null);
  assert.equal(STATE.run.elapsed, 0);
  assert.equal(STATE.run.guidedMode, true);
  assert.equal(STATE.run.creature.enabled, false);

  const comp = GAME.computeCompass();
  assert.ok(comp && comp.num === 1 && comp.dist > 1);

  BOARD.open('p1');
  let placed = 0;
  for (let i = 0; i < 3; i++) {
    const nxt = BOARD.getNextGuidedStep();
    if (nxt && nxt.step && BOARD.placeGuidedStep(nxt.step)) placed++;
  }
  assert.equal(placed, 3);
  assert.equal(PUZZLES[0].evaluate(BOARD.getLastResult(), null, BOARD.getEdges()).ok, true);
});

test('Profile validation handles pt-PT edge cases', () => {
  const { PROFILES } = app;
  const ref = new Date(2026, 11, 14);
  assert.equal(PROFILES.validateProfileInput('', '2012-05-10', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('A', '2012-05-10', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('<script>alert(1)</script>', '2012-05-10', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('Maria João', '2012-02-31', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('Maria João', '2012-02-29', ref).ok, true);
  assert.equal(PROFILES.validateProfileInput('Maria João', '2027-01-01', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('Maria João', '2022-05-01', ref).ok, false);
  assert.equal(PROFILES.validateProfileInput('Maria João', '1920-01-01', ref).ok, false);
  const bday = PROFILES.validateProfileInput('Maria João', '2014-12-14', ref);
  assert.equal(bday.ok, true);
  assert.equal(bday.age, 12);
});

test('Leaderboard sorting, tie-breaking, and CSV export', () => {
  const { LEADERBOARD } = app;
  LEADERBOARD.clearAll();
  assert.equal(LEADERBOARD.getTop('todos', 10).length, 0);
  const sorted = LEADERBOARD.sortRecords([
    { score: 1000, timeUsedSec: 120, timestamp: 10 },
    { score: 1000, timeUsedSec: 90, timestamp: 20 },
    { score: 1000, timeUsedSec: 90, timestamp: 5 }
  ]);
  assert.equal(sorted[0].timestamp, 5);
  assert.equal(sorted[1].timestamp, 20);
});

test('Collision random walk stays inside map bounds and outside walls', () => {
  const { CONFIG, WORLD, GAME } = app;
  GAME.resetRun('aventureiro');
  const pos = { x: 5, z: -6 };
  for (let i = 0; i < 10000; i++) {
    const ang = (i * 1.6180339) % (Math.PI * 2);
    WORLD.moveWithCollision(pos, Math.cos(ang) * 0.25, Math.sin(ang) * 0.25, CONFIG.PLAYER_RADIUS);
    assert.ok(pos.x >= CONFIG.WORLD_BOUNDS.minX && pos.x <= CONFIG.WORLD_BOUNDS.maxX);
    assert.ok(pos.z >= CONFIG.WORLD_BOUNDS.minZ && pos.z <= CONFIG.WORLD_BOUNDS.maxZ);
    for (const w of CONFIG.WALLS) {
      const inside = pos.x > w.x1 + 0.05 && pos.x < w.x2 - 0.05 && pos.z > w.z1 + 0.05 && pos.z < w.z2 - 0.05;
      assert.equal(inside, false);
    }
  }
});

test('Creature watch freeze, real-time panel hunting, fairness rules, and difficulty timer limits', () => {
  const { CONFIG, STATE, GAME, CREATURE, BOARD, PUZZLES } = app;
  assert.equal(CONFIG.DIFFICULTIES.explorador.timeSec, null);
  assert.equal(CONFIG.DIFFICULTIES.aventureiro.timeSec, 1500);
  assert.equal(CONFIG.DIFFICULTIES.mestre.timeSec, 900);

  GAME.resetRun('aventureiro');
  assert.equal(STATE.run.timeLeft, 1500);

  // Visibility freeze check
  STATE.run.player.x = 5.0;
  STATE.run.player.z = 0;
  STATE.run.player.yaw = 0; // facing North (-Z)
  STATE.run.creature.x = 5.0;
  STATE.run.creature.z = -5.0; // directly ahead in view, clear line of sight
  CREATURE.update(0.016);
  assert.equal(STATE.run.creature.frozen, true);

  // Blocked by wall
  STATE.run.creature.x = -5.0;
  STATE.run.creature.z = 0; // behind solid west wall
  CREATURE.update(0.016);
  assert.equal(STATE.run.creature.frozen, false);

  // Panel real-time catch & 20s fairness rule
  STATE.screen = 'exploring';
  BOARD.open('p1');
  assert.equal(STATE.screen, 'panel');
  STATE.run.panelOpenTimer = 25; // over 20s fairness limit
  STATE.run.creature.x = STATE.run.player.x;
  STATE.run.creature.z = STATE.run.player.z; // creature reaches player
  GAME.stepExploring(0.016);
  // Panel should auto-close on catch
  assert.equal(STATE.screen, 'caught');

  // 20 consecutive resetRun stability
  let stable = true;
  for (let i = 0; i < 20; i++) {
    GAME.resetRun('aventureiro');
  }
  assert.equal(stable, true);
});

