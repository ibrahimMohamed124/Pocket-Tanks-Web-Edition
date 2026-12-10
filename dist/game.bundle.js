(() => {
  // src/core/EventBus.js
  var EventBus = class {
    constructor() {
      this._listeners = /* @__PURE__ */ new Map();
    }
    on(event, handler) {
      if (!this._listeners.has(event)) {
        this._listeners.set(event, /* @__PURE__ */ new Set());
      }
      this._listeners.get(event).add(handler);
      return () => this.off(event, handler);
    }
    off(event, handler) {
      const set = this._listeners.get(event);
      if (set) set.delete(handler);
    }
    emit(event, data) {
      const set = this._listeners.get(event);
      if (!set) return;
      for (const handler of set) {
        try {
          handler(data);
        } catch (err) {
          console.error(`EventBus error on "${event}":`, err);
        }
      }
    }
    // One-time listener
    once(event, handler) {
      const wrapper = (data) => {
        this.off(event, wrapper);
        handler(data);
      };
      this.on(event, wrapper);
    }
    clear() {
      this._listeners.clear();
    }
  };

  // src/core/StateManager.js
  var VALID_TRANSITIONS = {
    "menu": ["playing"],
    "playing": ["animating", "gameover", "menu"],
    "animating": ["playing", "gameover", "menu"],
    "gameover": ["menu", "playing"]
  };
  var StateManager = class {
    constructor(eventBus) {
      this._eventBus = eventBus;
      this._state = "menu";
      this._prevState = null;
    }
    get state() {
      return this._state;
    }
    get prevState() {
      return this._prevState;
    }
    canTransition(to) {
      return VALID_TRANSITIONS[this._state]?.includes(to) ?? false;
    }
    transition(to, data = null) {
      if (!this.canTransition(to)) {
        console.warn(`Invalid state transition: ${this._state} \u2192 ${to}`);
        return false;
      }
      this._prevState = this._state;
      this._state = to;
      this._eventBus.emit("state:changed", { from: this._prevState, to: this._state, data });
      return true;
    }
    is(state) {
      return this._state === state;
    }
    isAny(...states) {
      return states.includes(this._state);
    }
  };

  // src/core/CanvasManager.js
  var CanvasManager = class {
    constructor(canvasId) {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) throw new Error(`Canvas #${canvasId} not found`);
      this.ctx = this.canvas.getContext("2d", { alpha: false });
      this.width = 0;
      this.height = 0;
      this._onResize = null;
      this.ctx.imageSmoothingEnabled = true;
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }
    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.ctx.imageSmoothingEnabled = true;
      if (this._onResize) this._onResize(this.width, this.height);
    }
    setResizeCallback(cb) {
      this._onResize = cb;
    }
    clear() {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
    getContext() {
      return this.ctx;
    }
  };

  // src/utils/constants.js
  var GRAVITY = 0.2;
  var MAX_HP = 50;
  var MAX_SHIELD = 30;
  var MAX_FUEL = 100;
  var FUEL_PER_STEP = 10;
  var MOVE_STEP = 15;
  var TANK_WIDTH = 40;
  var TANK_HEIGHT = 15;
  var MAX_PARTICLES = 300;
  var MAX_TEXTS = 24;
  var TERRAIN_SMOOTHING_PASSES = 3;
  var TERRAIN_SLOPE_PASSES = 3;
  var MAX_TERRAIN_STEP = 9;
  var TERRAIN_RELAX_MARGIN = 36;
  var TERRAIN_MELT_ACCEL = 0.035;
  var TERRAIN_MELT_PULL = 9e-3;
  var TERRAIN_MELT_MAX_SPEED = 1.4;
  var TERRAIN_MELT_EPSILON = 0.05;
  var GRASS_DEPTH = 22;
  var TANK_SLIDE_START_DEG = 52;
  var TANK_WALL_DETACH_DEG = 74;
  var TANK_AIR_DRIFT_DEG = 58;

  // src/systems/TerrainSystem.js
  var TerrainSystem = class {
    constructor(canvasManager) {
      this._canvasManager = canvasManager;
      this._dirtCanvas = null;
      this._grassCanvas = null;
      this._skyCanvas = null;
      this._terrainCanvas = null;
      this._terrainCtx = null;
      this._terrainDirty = true;
      this._stars = [];
      this._lastHeight = 0;
    }
    init() {
      this._buildStars();
      this._buildTextures();
    }
    markDirty() {
      this._terrainDirty = true;
    }
    _ensureCacheCanvas(width, height) {
      if (!this._terrainCanvas) {
        this._terrainCanvas = document.createElement("canvas");
        this._terrainCtx = this._terrainCanvas.getContext("2d", { alpha: false });
      }
      if (this._terrainCanvas.width !== width || this._terrainCanvas.height !== height) {
        this._terrainCanvas.width = width;
        this._terrainCanvas.height = height;
        this._terrainDirty = true;
      }
    }
    _buildStars() {
      this._stars = Array.from({ length: 120 }, () => ({
        x: Math.random(),
        y: Math.random() * 0.65,
        s: Math.random() * 1.5 + 0.4,
        b: Math.random() * 0.7 + 0.3
      }));
    }
    _buildTextures() {
      const h = Math.max(256, this._canvasManager.height);
      this._dirtCanvas = document.createElement("canvas");
      this._dirtCanvas.width = 256;
      this._dirtCanvas.height = h;
      const dc = this._dirtCanvas.getContext("2d");
      dc.fillStyle = "#3a2414";
      dc.fillRect(0, 0, 256, h);
      for (let i = 0; i < Math.floor(260 * (h / 256)); i++) {
        const bx = Math.random() * 256, by = Math.random() * h, br = Math.random() * 18 + 6;
        dc.fillStyle = Math.random() > 0.5 ? `rgba(82,50,26,${Math.random() * 0.12})` : `rgba(18,10,6,${Math.random() * 0.18})`;
        dc.beginPath();
        dc.arc(bx, by, br, 0, Math.PI * 2);
        dc.fill();
      }
      for (let i = 0; i < Math.floor(3200 * (h / 256)); i++) {
        const nx = Math.random() * 256, ny = Math.random() * h;
        const bright = Math.random();
        dc.fillStyle = bright > 0.85 ? `rgba(120,80,40,${Math.random() * 0.35})` : `rgba(0,0,0,${Math.random() * 0.25})`;
        dc.fillRect(nx, ny, Math.random() * 3 + 1, Math.random() * 2 + 1);
      }
      for (let y = 16; y < h; y += 16 + Math.floor(Math.random() * 10)) {
        for (let s = 0; s < 3 + Math.floor(Math.random() * 3); s++) {
          const x0 = Math.random() * 220, len = 24 + Math.random() * 60;
          dc.strokeStyle = `rgba(80,45,20,${0.06 + Math.random() * 0.1})`;
          dc.lineWidth = 0.7 + Math.random() * 0.7;
          dc.beginPath();
          dc.moveTo(x0, y + (Math.random() - 0.5) * 2);
          dc.lineTo(x0 + len, y + (Math.random() - 0.5) * 3);
          dc.stroke();
        }
      }
      for (let i = 0; i < Math.floor(80 * (h / 256)); i++) {
        const px = Math.random() * 256, py = Math.random() * h, r = Math.random() * 3 + 1;
        dc.fillStyle = `rgba(${60 + Math.random() * 40},${35 + Math.random() * 25},${15 + Math.random() * 10},0.6)`;
        dc.beginPath();
        dc.ellipse(px, py, r, r * 0.7, Math.random() * Math.PI, 0, Math.PI * 2);
        dc.fill();
      }
      this._grassCanvas = document.createElement("canvas");
      this._grassCanvas.width = 256;
      this._grassCanvas.height = 64;
      const gc = this._grassCanvas.getContext("2d");
      const gg = gc.createLinearGradient(0, 0, 0, 64);
      gg.addColorStop(0, "#6ed630");
      gg.addColorStop(0.5, "#4db520");
      gg.addColorStop(1, "#2d7810");
      gc.fillStyle = gg;
      gc.fillRect(0, 0, 256, 64);
      for (let i = 0; i < 1800; i++) {
        const gx = Math.random() * 256, gy = Math.random() * 64;
        gc.fillStyle = Math.random() > 0.5 ? `rgba(120,220,40,${Math.random() * 0.3})` : `rgba(20,80,10,${Math.random() * 0.3})`;
        gc.fillRect(gx, gy, 1, Math.random() * 4 + 1);
      }
      const skyH = Math.max(512, this._canvasManager.height);
      this._skyCanvas = document.createElement("canvas");
      this._skyCanvas.width = 4;
      this._skyCanvas.height = skyH;
      const sc = this._skyCanvas.getContext("2d");
      const sg = sc.createLinearGradient(0, 0, 0, skyH);
      sg.addColorStop(0, "#06081a");
      sg.addColorStop(0.5, "#12083a");
      sg.addColorStop(1, "#3a1060");
      sc.fillStyle = sg;
      sc.fillRect(0, 0, 4, skyH);
    }
    handleResize() {
      this._buildTextures();
      this.markDirty();
    }
    rebuildCache(terrain) {
      const width = this._canvasManager.width;
      const height = this._canvasManager.height;
      this._ensureCacheCanvas(width, height);
      if (!terrain.heightMap.length) return;
      this._drawScene(this._terrainCtx, terrain, width, height);
      this._terrainDirty = false;
    }
    render(terrain) {
      const ctx = this._canvasManager.ctx;
      const width = this._canvasManager.width;
      const height = this._canvasManager.height;
      if (this._terrainDirty) this.rebuildCache(terrain);
      if (this._terrainCanvas) ctx.drawImage(this._terrainCanvas, 0, 0);
    }
    _drawScene(tctx, terrain, width, height) {
      if (!this._dirtCanvas) this._buildTextures();
      tctx.save();
      const skyPat = tctx.createPattern(this._skyCanvas, "repeat-x");
      const sm = new DOMMatrix();
      sm.a = width / 4;
      skyPat.setTransform(sm);
      tctx.fillStyle = skyPat;
      tctx.fillRect(0, 0, width, height);
      this._stars.forEach((st) => {
        tctx.fillStyle = `rgba(255,255,255,${st.b})`;
        tctx.beginPath();
        tctx.arc(st.x * width, st.y * height, st.s, 0, Math.PI * 2);
        tctx.fill();
      });
      const dirtPat = tctx.createPattern(this._dirtCanvas, "repeat-x");
      tctx.beginPath();
      tctx.moveTo(0, height);
      for (let x = 0; x < width; x++) tctx.lineTo(x, terrain.heightMap[x] + GRASS_DEPTH);
      tctx.lineTo(width, height);
      tctx.closePath();
      tctx.fillStyle = dirtPat;
      tctx.fill();
      const dg2 = tctx.createLinearGradient(0, 0, 0, height);
      dg2.addColorStop(0, "rgba(0,0,0,0.04)");
      dg2.addColorStop(0.55, "rgba(0,0,0,0.14)");
      dg2.addColorStop(1, "rgba(0,0,0,0.55)");
      tctx.fillStyle = dg2;
      tctx.beginPath();
      tctx.moveTo(0, height);
      for (let x = 0; x < width; x++) tctx.lineTo(x, terrain.heightMap[x] + GRASS_DEPTH);
      tctx.lineTo(width, height);
      tctx.closePath();
      tctx.fill();
      const hm = terrain.heightMap;
      const gl = terrain.grassLine && terrain.grassLine.length === hm.length ? terrain.grassLine : hm;
      const PILE_MIN = 2.5;
      const isPile = (x) => gl[x] - hm[x] > PILE_MIN;
      const grassPat = tctx.createPattern(this._grassCanvas, "repeat");
      const runs = (pred) => {
        const out = [];
        let a = -1;
        for (let x = 0; x < width; x++) {
          if (pred(x)) {
            if (a < 0) a = x;
          } else if (a >= 0) {
            out.push([a, x - 1]);
            a = -1;
          }
        }
        if (a >= 0) out.push([a, width - 1]);
        return out;
      };
      const grassRuns = runs((x) => !isPile(x));
      const pathRun = (a, b, dy) => {
        tctx.beginPath();
        tctx.moveTo(a, hm[a] + dy);
        for (let x = a + 1; x <= b; x++) tctx.lineTo(x, hm[x] + dy);
      };
      tctx.save();
      tctx.lineCap = "butt";
      tctx.lineJoin = "round";
      for (const [a, b] of grassRuns) {
        pathRun(a, b, GRASS_DEPTH * 0.5);
        tctx.lineWidth = GRASS_DEPTH;
        tctx.strokeStyle = grassPat;
        tctx.stroke();
      }
      tctx.restore();
      for (const [a, b] of grassRuns) {
        pathRun(a, b, 0);
        tctx.lineWidth = 3;
        tctx.strokeStyle = "#90ef50";
        tctx.stroke();
        pathRun(a, b, 3);
        tctx.lineWidth = 1.5;
        tctx.strokeStyle = "rgba(30,120,10,0.6)";
        tctx.stroke();
      }
      tctx.save();
      for (let x = 8; x < width - 8; x += 7 + Math.floor((Math.sin(x * 0.3) + 1) * 4)) {
        if (isPile(x)) continue;
        const ty = hm[x];
        const tuftH = 4 + Math.sin(x * 0.7) * 2;
        tctx.strokeStyle = Math.sin(x) > 0 ? "#7de035" : "#5ab525";
        tctx.lineWidth = 1.2;
        tctx.beginPath();
        tctx.moveTo(x, ty);
        tctx.lineTo(x - 2, ty - tuftH);
        tctx.stroke();
        tctx.beginPath();
        tctx.moveTo(x, ty);
        tctx.lineTo(x + 2, ty - tuftH - 1);
        tctx.stroke();
      }
      tctx.restore();
      const pilePat = tctx.createPattern(this._dirtCanvas, "repeat");
      for (const [a, b] of runs(isPile)) {
        const a0 = Math.max(0, a - 1), b0 = Math.min(width - 1, b + 1);
        tctx.beginPath();
        tctx.moveTo(a0, hm[a0]);
        for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x]);
        for (let x = b0; x >= a0; x--) tctx.lineTo(x, Math.max(gl[x], hm[x]) + GRASS_DEPTH);
        tctx.closePath();
        tctx.fillStyle = pilePat;
        tctx.fill();
        tctx.fillStyle = "rgba(150,95,48,0.42)";
        tctx.fill();
        tctx.lineJoin = "round";
        tctx.beginPath();
        tctx.moveTo(a0, hm[a0]);
        for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x] + (x % 5 === 0 ? 1 : 0));
        tctx.lineWidth = 3;
        tctx.strokeStyle = "#a8713b";
        tctx.stroke();
        tctx.beginPath();
        tctx.moveTo(a0, hm[a0] + 3);
        for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x] + 3);
        tctx.lineWidth = 1.5;
        tctx.strokeStyle = "rgba(40,22,10,0.55)";
        tctx.stroke();
      }
      tctx.restore();
    }
  };

  // src/systems/RenderSystem.js
  var RenderSystem = class {
    constructor(canvasManager) {
      this._canvasManager = canvasManager;
      this.cameraShake = 0;
    }
    clear() {
      this._canvasManager.clear();
    }
    applyCameraShake() {
      const ctx = this._canvasManager.ctx;
      let cx = 0, cy = 0;
      if (this.cameraShake > 0) {
        cx = (Math.random() - 0.5) * this.cameraShake;
        cy = (Math.random() - 0.5) * this.cameraShake;
        this.cameraShake *= 0.9;
        if (this.cameraShake < 0.5) this.cameraShake = 0;
      }
      ctx.save();
      ctx.translate(cx, cy);
    }
    restoreCamera() {
      this._canvasManager.ctx.restore();
    }
    drawEntities(entities, drawFn) {
      const ctx = this._canvasManager.ctx;
      for (const e of entities) {
        if (e.draw) e.draw(ctx);
      }
    }
  };

  // src/systems/InputSystem.js
  var InputSystem = class {
    constructor(eventBus) {
      this._eventBus = eventBus;
      this._enabled = true;
      this._domHandlers = [];
      this._bindKeyboard();
    }
    _bindKeyboard() {
      const keyMap = {
        "Space": "fire",
        "ArrowUp": "angleUp",
        "ArrowDown": "angleDown",
        "ArrowRight": "powerUp",
        "ArrowLeft": "powerDown",
        "KeyA": "moveLeft",
        "KeyD": "moveRight"
      };
      const down = (e) => {
        if (!this._enabled) return;
        const action = keyMap[e.code];
        if (!action) return;
        e.preventDefault();
        this._eventBus.emit("input:" + action, { source: "keyboard" });
      };
      window.addEventListener("keydown", down);
    }
    bindDOMButtons() {
      for (const unbind of this._domHandlers) unbind();
      this._domHandlers = [];
      const map = {
        "fire-btn": "fire",
        "move-left": "moveLeft",
        "move-right": "moveRight"
      };
      for (const [id, action] of Object.entries(map)) {
        const el = document.getElementById(id);
        if (!el) continue;
        const onClick = () => {
          if (this._enabled) this._eventBus.emit("input:" + action, { source: "ui" });
        };
        el.addEventListener("click", onClick);
        this._domHandlers.push(() => el.removeEventListener("click", onClick));
      }
      const sel = document.getElementById("weapon-select");
      if (sel) {
        const onChange = () => this._eventBus.emit("input:weaponChanged", { weapon: sel.value, source: "ui" });
        sel.addEventListener("change", onChange);
        this._domHandlers.push(() => sel.removeEventListener("change", onChange));
      }
      const angleInput = document.getElementById("angle");
      const powerInput = document.getElementById("power");
      if (angleInput) {
        const onAngle = () => this._eventBus.emit("input:angleChanged", { value: parseInt(angleInput.value), source: "ui" });
        angleInput.addEventListener("input", onAngle);
        this._domHandlers.push(() => angleInput.removeEventListener("input", onAngle));
      }
      if (powerInput) {
        const onPower = () => this._eventBus.emit("input:powerChanged", { value: parseInt(powerInput.value), source: "ui" });
        powerInput.addEventListener("input", onPower);
        this._domHandlers.push(() => powerInput.removeEventListener("input", onPower));
      }
    }
    setEnabled(v) {
      this._enabled = v;
    }
    dispose() {
      for (const unbind of this._domHandlers) unbind();
      this._domHandlers = [];
    }
  };

  // src/systems/UISystem.js
  var UISystem = class {
    constructor(eventBus) {
      this._eventBus = eventBus;
      this._unsubs = [];
      this._bindEvents();
    }
    _bindEvents() {
      this._unsubs.push(this._eventBus.on("tank:damaged", ({ tank }) => this._updateHealth()));
      this._unsubs.push(this._eventBus.on("tank:shieldHit", ({ tank }) => this._updateHealth()));
      this._unsubs.push(this._eventBus.on("tank:destroyed", () => this._updateHealth()));
      this._unsubs.push(this._eventBus.on("turn:started", ({ playerIndex }) => this._showTurn(playerIndex)));
      this._unsubs.push(this._eventBus.on("ui:weaponChanged", ({ weaponName }) => this._setWeaponName(weaponName)));
      this._unsubs.push(this._eventBus.on("ui:controlsSynced", ({ angle, power }) => this._syncControls(angle, power)));
      this._unsubs.push(this._eventBus.on("ui:fuelChanged", ({ fuel }) => this._updateFuel(fuel)));
      this._unsubs.push(this._eventBus.on("game:over", ({ winner }) => this._showGameOver(winner)));
      this._unsubs.push(this._eventBus.on("game:started", () => this._hideOverlay()));
    }
    _updateHealth() {
    }
    updateHealthBars(tanks) {
      const h1 = document.getElementById("p1-health");
      const h2 = document.getElementById("p2-health");
      if (h1 && tanks[0]) h1.style.width = `${tanks[0].hp / MAX_HP * 100}%`;
      if (h2 && tanks[1]) h2.style.width = `${tanks[1].hp / MAX_HP * 100}%`;
      const s1 = document.getElementById("p1-shield");
      const s2 = document.getElementById("p2-shield");
      if (s1 && tanks[0]) s1.style.display = tanks[0].shield > 0 ? "block" : "none";
      if (s2 && tanks[1]) s2.style.display = tanks[1].shield > 0 ? "block" : "none";
    }
    _showTurn(playerIndex) {
      const ind = document.getElementById("turn-indicator");
      if (!ind) return;
      ind.innerText = playerIndex === 0 ? "PLAYER 1'S TURN" : "PLAYER 2'S TURN";
      ind.style.color = playerIndex === 0 ? "#ff5555" : "#55aaff";
      ind.style.opacity = 1;
      setTimeout(() => {
        ind.style.opacity = 0;
      }, 1500);
    }
    _setWeaponName(name) {
      const wd = document.getElementById("weapon-display");
      if (wd) wd.innerText = name;
    }
    _syncControls(angle, power) {
      const a = document.getElementById("angle-val");
      const p = document.getElementById("power-val");
      const ai = document.getElementById("angle");
      const pi = document.getElementById("power");
      if (a) a.innerText = angle;
      if (p) p.innerText = power;
      if (ai) ai.value = angle;
      if (pi) pi.value = power;
    }
    _updateFuel(fuel) {
      const pct = Math.round(fuel / MAX_FUEL * 100);
      const fill = document.getElementById("fuel-bar-fill");
      if (fill) {
        fill.style.width = pct + "%";
        fill.style.background = pct > 50 ? "linear-gradient(90deg,#2a9a10,#6adf30)" : pct > 25 ? "linear-gradient(90deg,#8a7010,#e0c030)" : "linear-gradient(90deg,#8a1010,#e03030)";
      }
    }
    setMoveButtonsEnabled(enabled, fuel) {
      const leftBtn = document.getElementById("move-left");
      const rightBtn = document.getElementById("move-right");
      const disabled = !enabled || fuel <= 0;
      if (leftBtn) leftBtn.disabled = disabled;
      if (rightBtn) rightBtn.disabled = disabled;
    }
    buildWeaponSelect(weapons) {
      const sel = document.getElementById("weapon-select");
      if (!sel) return;
      sel.innerHTML = "";
      for (const w of weapons) {
        if (w.id.startsWith("_")) continue;
        const opt = document.createElement("option");
        opt.value = w.id;
        opt.textContent = w.name;
        sel.appendChild(opt);
      }
    }
    setWeaponSelectValue(value) {
      const sel = document.getElementById("weapon-select");
      if (sel) sel.value = value;
    }
    _showGameOver(winner) {
      const overlay = document.getElementById("overlay");
      if (!overlay) return;
      overlay.style.display = "flex";
      overlay.innerHTML = `
            <h1 style="color:${winner.color}">${winner.text} WINS!</h1>
            <button id="start-btn" style="font-size:24px;padding:15px 40px;margin-top:20px;">PLAY AGAIN</button>
        `;
      const btn = document.getElementById("start-btn");
      if (btn) {
        btn.addEventListener("click", () => {
          this._eventBus.emit("game:restartRequested");
        }, { once: true });
      }
    }
    _hideOverlay() {
      const overlay = document.getElementById("overlay");
      if (overlay) overlay.style.display = "none";
    }
    showStartScreen() {
      const overlay = document.getElementById("overlay");
      if (overlay) overlay.style.display = "flex";
      const btn = document.getElementById("start-btn");
      if (btn) {
        btn.addEventListener("click", () => {
          this._eventBus.emit("game:startRequested");
        }, { once: true });
      }
    }
    dispose() {
      for (const unsub of this._unsubs) unsub();
      this._unsubs = [];
    }
  };

  // src/core/AssetLoader.js
  var AssetLoader = class {
    constructor() {
      this._cache = /* @__PURE__ */ new Map();
      this._promises = /* @__PURE__ */ new Map();
    }
    loadAudio(src) {
      if (this._cache.has(src)) return Promise.resolve(this._cache.get(src));
      if (this._promises.has(src)) return this._promises.get(src);
      const promise = new Promise((resolve, reject) => {
        const audio = new Audio(src);
        audio.preload = "auto";
        audio.addEventListener("canplaythrough", () => {
          this._cache.set(src, audio);
          this._promises.delete(src);
          resolve(audio);
        }, { once: true });
        audio.addEventListener("error", (e) => {
          this._promises.delete(src);
          reject(e);
        }, { once: true });
        audio.load();
      });
      this._promises.set(src, promise);
      return promise;
    }
    getAudio(src) {
      return this._cache.get(src);
    }
    isLoaded(src) {
      return this._cache.has(src);
    }
    preloadAll(urls, timeoutMs = 3e3) {
      const withTimeout = (p) => Promise.race([
        p,
        new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
      ]);
      return Promise.all(urls.map((url) => withTimeout(this.loadAudio(url)).catch((err) => {
        console.warn(`Failed to load audio: ${url}`, err);
        return null;
      })));
    }
  };

  // src/systems/AudioSystem.js
  var SFX_PATHS = {
    pew: "sounds/pew.mp3",
    thud: "sounds/thud.mp3",
    ding: "sounds/ding.mp3",
    turn: "sounds/turn.mp3",
    win: "sounds/win.mp3"
  };
  var MUSIC_PATH = "sounds/ingame.mp3";
  var AudioSystem = class {
    constructor(eventBus) {
      this._eventBus = eventBus;
      this._loader = new AssetLoader();
      this._sfxBuffers = {};
      this._music = null;
      this._musicPlaying = false;
      this._weaponSoundCache = {};
      this._missingWeaponSounds = /* @__PURE__ */ new Set();
    }
    async init() {
      await this._loader.preloadAll(Object.values(SFX_PATHS));
      for (const [name, path] of Object.entries(SFX_PATHS)) {
        const audio = this._loader.getAudio(path);
        if (audio) this._sfxBuffers[name] = audio;
      }
    }
    playSFX(name) {
      const original = this._sfxBuffers[name];
      if (!original) {
        console.warn(`SFX "${name}" not found.`);
        return;
      }
      const audio = original.cloneNode();
      audio.volume = 0.7;
      audio.play().catch((e) => console.warn(`SFX "${name}" play failed:`, e));
    }
    startMusic() {
      if (this._musicPlaying) return;
      if (!this._music) {
        this._music = new Audio(MUSIC_PATH);
        this._music.preload = "auto";
        this._music.loop = true;
        this._music.volume = 0.5;
      }
      this._music.play().catch((e) => console.warn("Music play failed:", e));
      this._musicPlaying = true;
    }
    stopMusic() {
      if (this._music) {
        this._music.pause();
        this._music.currentTime = 0;
      }
      this._musicPlaying = false;
    }
    playWeaponSound(weapon, key) {
      const path = weapon?.sounds?.[key];
      if (!path || this._missingWeaponSounds.has(path)) {
        this._playFallback(key);
        return;
      }
      if (!this._weaponSoundCache[path]) {
        const audio2 = new Audio(path);
        audio2.preload = "auto";
        audio2.addEventListener("error", () => this._missingWeaponSounds.add(path), { once: true });
        audio2.load();
        this._weaponSoundCache[path] = audio2;
      }
      const audio = this._weaponSoundCache[path].cloneNode();
      audio.volume = 0.7;
      audio.play().catch(() => {
        this._missingWeaponSounds.add(path);
        this._playFallback(key);
      });
    }
    _playFallback(key) {
      if (key === "explosion") this.playSFX("thud");
      if (key === "fire") this.playSFX("pew");
      if (key === "bounce") this.playSFX("ding");
    }
    dispose() {
      this.stopMusic();
    }
  };

  // src/entities/Projectile.js
  var SWEEP_STEP = 3;
  function touchesTank(t, px, py, r) {
    const c = Math.cos(t.tilt), s = Math.sin(t.tilt);
    const dx = px - t.x, dy = py - t.y;
    const lx = dx * c + dy * s;
    const ly = -dx * s + dy * c;
    const cx = Math.max(-TANK_WIDTH / 2, Math.min(TANK_WIDTH / 2, lx));
    const cy = Math.max(-TANK_HEIGHT - 7, Math.min(5, ly));
    return Math.hypot(lx - cx, ly - cy) <= Math.max(r, 2);
  }
  var Projectile = class {
    constructor(x, y, angle, power, typeId, weaponConfig, ownerTank = null, options = {}) {
      this.x = x;
      this.y = y;
      this.prevX = x;
      this.prevY = y;
      this.typeId = typeId;
      this.weapon = weaponConfig;
      this.active = true;
      this._bounces = 0;
      this.owner = ownerTank;
      this.launchAngle = angle;
      this.launchPower = power;
      this._spawnX = x;
      this._spawnY = y;
      this._minTravel = options.minTravel ?? 34;
      this.age = 0;
      this.distance = 0;
      const rad = -angle * Math.PI / 180;
      const force = power * (weaponConfig?.forceScale ?? 0.25);
      let vx = options.vx ?? Math.cos(rad) * force;
      let vy = options.vy ?? Math.sin(rad) * force;
      if (weaponConfig?.initVelocity) {
        const v = weaponConfig.initVelocity(vx, vy, power, options);
        vx = v.vx;
        vy = v.vy;
      }
      this.vx = vx;
      this.vy = vy;
      this.radius = options.radius ?? weaponConfig?.radius ?? 4;
      this.color = options.color ?? weaponConfig?.color ?? "#fff";
      this.trailColor = options.trailColor ?? weaponConfig?.trailColor ?? "#888";
      this.gravityScale = options.gravityScale ?? weaponConfig?.gravityScale ?? 1;
      this.drag = options.drag ?? weaponConfig?.drag ?? 1;
    }
    update(terrain, tanks, eventBus, spawnParticle) {
      if (!this.active) return null;
      if (this.weapon?.onUpdate) {
        const result2 = this.weapon.onUpdate(this, eventBus, terrain, tanks);
        if (result2 === false) return { type: "customHandled" };
      }
      this.prevX = this.x;
      this.prevY = this.y;
      this.age++;
      this.vx *= this.drag;
      this.vy *= this.drag;
      this.vy += GRAVITY * this.gravityScale;
      const startX = this.x, startY = this.y;
      const stepDist = Math.hypot(this.vx, this.vy);
      const steps = Math.max(1, Math.ceil(stepDist / SWEEP_STEP));
      const baseDistance = this.distance;
      const sx0 = Math.floor(startX);
      const startedInside = this.age <= 1 && sx0 >= 0 && sx0 < terrain.width && startY >= terrain.heightMap[sx0];
      let result = null;
      for (let s = 1; s <= steps; s++) {
        this.x = startX + this.vx * s / steps;
        this.y = startY + this.vy * s / steps;
        this.distance = baseDistance + stepDist * s / steps;
        if (this.x < -120 || this.x > terrain.width + 120 || this.y > terrain.height + 80) {
          this.active = false;
          result = { type: "outOfBounds" };
          break;
        }
        let hitTank = null;
        for (const t of tanks) {
          if (t.hp <= 0) continue;
          if (t === this.owner && this.distance < this._minTravel) continue;
          if (touchesTank(t, this.x, this.y, this.radius)) {
            hitTank = t;
            break;
          }
        }
        if (hitTank) {
          result = this._handleCollision(eventBus, hitTank);
          break;
        }
        const tx = Math.floor(this.x);
        if (tx >= 0 && tx < terrain.width && this.y >= terrain.heightMap[tx]) {
          if (!startedInside) this.y = terrain.heightMap[tx];
          result = this._handleCollision(eventBus);
          break;
        }
      }
      this.distance = baseDistance + Math.hypot(this.x - startX, this.y - startY);
      if (this.active && Math.random() < (this.weapon?.trailChance ?? 0.42)) {
        spawnParticle?.(this.x, this.y, this.trailColor, this.weapon?.trailSize ?? 1.5, 0, 0);
      }
      return result;
    }
    _handleCollision(eventBus, hitTank = null) {
      if (!this.active) return null;
      if (this.weapon?.onCollision) {
        const proceed = this.weapon.onCollision(this, eventBus, hitTank);
        if (proceed === false) return { type: "customHandled" };
      }
      this.active = false;
      return {
        type: "explode",
        x: this.x,
        y: this.y,
        hitTank,
        weaponId: this.typeId,
        terrainEffect: this.weapon?.terrainEffect || "destroy",
        replaceDirt: !!this.weapon?.replaceDirt,
        // `??` not `||`: a weapon with damage 0 (Tracer, Dirtball) must really deal 0.
        expRadius: this.weapon?.expRadius ?? 30,
        damage: this.weapon?.damage ?? 15,
        launchAngle: this.launchAngle,
        launchPower: this.launchPower,
        cameraShake: this.weapon?.cameraShake || 0
      };
    }
    draw(ctx) {
      if (!this.active || this.radius === 0) return;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = this.color;
      ctx.shadowBlur = this.weapon?.glow ?? 10;
      ctx.shadowColor = this.color;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  };

  // src/systems/WeaponSystem.js
  function nearestEnemyFrom(x, y, owner, tanks) {
    let best = null;
    let bestDist = Infinity;
    for (const t of tanks) {
      if (t.hp <= 0 || t === owner) continue;
      const dist = Math.hypot(t.x - x, t.y - y);
      if (dist < bestDist) {
        best = t;
        bestDist = dist;
      }
    }
    return { tank: best, dist: bestDist };
  }
  var WEAPONS = {
    singleshot: {
      id: "singleshot",
      name: "Single Shot",
      color: "#f3f3d0",
      radius: 4,
      expRadius: 28,
      damage: 24,
      cameraShake: 5,
      trailColor: "#ddd8a8",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" }
    },
    bigshot: {
      id: "bigshot",
      name: "Big Shot",
      color: "#ffb13b",
      radius: 6,
      expRadius: 54,
      damage: 17,
      cameraShake: 12,
      trailColor: "#ff8a24",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_medium.mp3" }
    },
    threeshot: {
      id: "threeshot",
      name: "3 Shot",
      color: "#f6f6f6",
      radius: 3,
      expRadius: 18,
      damage: 13,
      cameraShake: 3,
      trailColor: "#d8d8d8",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" },
      onFire(tank, eventBus) {
        eventBus.emit("weapon:fireBurst", {
          tank,
          weapon: this,
          shots: [-5, 0, 5].map((offset) => ({ weaponId: "threeshot", angle: tank.angle + offset, power: tank.power * 0.98 }))
        });
        return false;
      }
    },
    fiveshot: {
      id: "fiveshot",
      name: "5 Shot",
      color: "#f6f6f6",
      radius: 3,
      expRadius: 15,
      damage: 10,
      cameraShake: 2,
      trailColor: "#d8d8d8",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" },
      onFire(tank, eventBus) {
        eventBus.emit("weapon:fireBurst", {
          tank,
          weapon: this,
          shots: [-9, -4, 0, 4, 9].map((offset) => ({ weaponId: "fiveshot", angle: tank.angle + offset, power: tank.power * 0.96 }))
        });
        return false;
      }
    },
    jackhammer: {
      id: "jackhammer",
      name: "Jackhammer",
      color: "#d9d9d9",
      radius: 5,
      expRadius: 18,
      damage: 7,
      cameraShake: 4,
      trailColor: "#aaa",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_medium.mp3", bounce: "sounds/weapons/bounce.mp3" },
      onCollision(proj, eventBus, hitTank) {
        if (!hitTank && proj._bounces < 5) {
          proj._bounces++;
          proj.vx = 0;
          proj.vy = -8.5 + proj._bounces * 0.8;
          eventBus.emit("weapon:jackhammerBounce", { projectile: proj, weapon: this });
          return false;
        }
        return true;
      }
    },
    heatseeker: {
      id: "heatseeker",
      name: "Heatseeker",
      color: "#ff3636",
      radius: 4,
      expRadius: 28,
      damage: 22,
      cameraShake: 5,
      trailColor: "#ff7b36",
      sounds: { fire: "sounds/weapons/fire_rocket.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onUpdate(proj, eventBus, terrain, tanks) {
        const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
        if (!target.tank || target.dist > 175 || proj.age < 8) return true;
        const desired = Math.atan2(target.tank.y - 15 - proj.y, target.tank.x - proj.x);
        const speed = Math.max(5.5, Math.hypot(proj.vx, proj.vy));
        proj.vx = proj.vx * 0.88 + Math.cos(desired) * speed * 0.12;
        proj.vy = proj.vy * 0.88 + Math.sin(desired) * speed * 0.12;
        return true;
      }
    },
    tracer: {
      id: "tracer",
      name: "Tracer",
      color: "#93e7ff",
      radius: 2,
      expRadius: 8,
      damage: 0,
      cameraShake: 0,
      trailChance: 0.05,
      trailColor: "#93e7ff",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_sniper.mp3" },
      onFire(tank, eventBus) {
        eventBus.emit("weapon:fireBurst", {
          tank,
          weapon: this,
          label: "TRACE",
          shots: [-10, -5, 0, 5, 10].map((offset) => ({ weaponId: "tracer", angle: tank.angle + offset, power: tank.power * 1.02 }))
        });
        return false;
      }
    },
    piledriver: {
      id: "piledriver",
      name: "Pile Driver",
      color: "#a8a8a8",
      radius: 5,
      expRadius: 15,
      damage: 8,
      cameraShake: 8,
      trailColor: "#777",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:pileDriver", { projectile: proj, weapon: this });
        return false;
      }
    },
    dirtball: {
      id: "dirtball",
      name: "Dirtball",
      color: "#8b5a2b",
      radius: 5,
      expRadius: 46,
      damage: 0,
      cameraShake: 0,
      terrainEffect: "build",
      trailColor: "#6b3a1b",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" }
    },
    dirtmover: {
      id: "dirtmover",
      name: "Dirt Mover",
      color: "#b98045",
      radius: 5,
      expRadius: 18,
      damage: 2,
      cameraShake: 5,
      trailColor: "#7a4a25",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:dirtMover", { projectile: proj, weapon: this });
        return false;
      }
    },
    crazyivan: {
      id: "crazyivan",
      name: "Crazy Ivan",
      color: "#ff66cc",
      radius: 5,
      expRadius: 16,
      damage: 8,
      cameraShake: 6,
      trailColor: "#ff99df",
      sounds: {
        fire: "sounds/weapons/fire_mortar.mp3",
        explosion: "sounds/weapons/explosion_cluster.mp3",
        special: "sounds/weapons/cluster_split.mp3"
      },
      onUpdate(proj, eventBus, terrain, tanks) {
        if (proj._split || proj.age < 14) return true;
        const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
        if (!target.tank || target.dist > 125) return true;
        proj._split = true;
        proj.active = false;
        eventBus.emit("weapon:crazyIvan", { projectile: proj, target: target.tank, weapon: this });
        return false;
      }
    },
    _ivanbit: {
      id: "_ivanbit",
      name: "",
      color: "#ff3faa",
      radius: 3,
      expRadius: 13,
      damage: 7,
      cameraShake: 2,
      gravityScale: 0.65,
      trailColor: "#ff9bd8",
      sounds: { fire: "", explosion: "sounds/weapons/explosion_small.mp3" }
    },
    spider: {
      id: "spider",
      name: "Spider",
      color: "#d7f2ff",
      radius: 4,
      expRadius: 0,
      damage: 0,
      cameraShake: 4,
      trailColor: "#c7ecff",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_sniper.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:spider", { projectile: proj, weapon: this });
        return false;
      }
    },
    hailstorm: {
      id: "hailstorm",
      name: "Hail Storm",
      color: "#b8f2ff",
      radius: 5,
      expRadius: 8,
      damage: 4,
      cameraShake: 5,
      trailColor: "#e8fbff",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_cluster.mp3", special: "sounds/weapons/cluster_split.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:hailStorm", { projectile: proj, weapon: this });
        return false;
      }
    },
    _hailbit: {
      id: "_hailbit",
      name: "",
      color: "#d9fbff",
      radius: 2,
      expRadius: 6,
      damage: 3,
      cameraShake: 0,
      gravityScale: 0.8,
      trailChance: 0.15,
      trailColor: "#d9fbff",
      sounds: { fire: "", explosion: "sounds/weapons/explosion_small.mp3" },
      onCollision(proj, eventBus, hitTank) {
        if (!hitTank && proj._bounces < 2) {
          proj._bounces++;
          proj.vx *= 0.7;
          proj.vy = -Math.abs(proj.vy) * 0.45;
          eventBus.emit("weapon:hailBounce", { projectile: proj });
          return false;
        }
        return true;
      }
    },
    groundhog: {
      id: "groundhog",
      name: "Ground Hog",
      color: "#b7824b",
      radius: 5,
      expRadius: 13,
      damage: 5,
      cameraShake: 5,
      trailColor: "#7a4a25",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:tunnel", { projectile: proj, weapon: this, mode: "groundhog" });
        return false;
      }
    },
    worm: {
      id: "worm",
      name: "Worm",
      color: "#dd9f68",
      radius: 5,
      expRadius: 15,
      damage: 9,
      cameraShake: 6,
      trailColor: "#a2683a",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:tunnel", { projectile: proj, weapon: this, mode: "worm" });
        return false;
      }
    },
    homingworm: {
      id: "homingworm",
      name: "Homing Worm",
      color: "#f0b56d",
      radius: 5,
      expRadius: 16,
      damage: 11,
      cameraShake: 6,
      trailColor: "#bf7436",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:tunnel", { projectile: proj, weapon: this, mode: "homingworm" });
        return false;
      }
    },
    sniper: {
      id: "sniper",
      name: "Sniper Rifle",
      color: "#00ffff",
      radius: 2,
      expRadius: 0,
      damage: 38,
      cameraShake: 5,
      forceScale: 0.58,
      gravityScale: 0.12,
      drag: 0.999,
      trailChance: 0.1,
      trailColor: "#00ffff",
      sounds: { fire: "sounds/weapons/fire_sniper.mp3", explosion: "sounds/weapons/explosion_sniper.mp3" },
      onCollision(proj, eventBus, hitTank) {
        proj.active = false;
        eventBus.emit("weapon:sniper", { projectile: proj, hitTank, weapon: this });
        return false;
      }
    },
    magicwall: {
      id: "magicwall",
      name: "Magic Wall",
      color: "#8df6ff",
      radius: 4,
      expRadius: 0,
      damage: 0,
      cameraShake: 0,
      trailColor: "#8df6ff",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:magicWall", { projectile: proj, weapon: this });
        return false;
      }
    },
    dirtslinger: {
      id: "dirtslinger",
      name: "Dirt Slinger",
      color: "#9c6a38",
      radius: 5,
      expRadius: 22,
      damage: 0,
      cameraShake: 0,
      trailColor: "#76502a",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:dirtSlinger", { projectile: proj, weapon: this });
        return false;
      }
    },
    zapper: {
      id: "zapper",
      name: "Zapper",
      color: "#fff45c",
      radius: 4,
      expRadius: 12,
      damage: 10,
      cameraShake: 3,
      trailColor: "#fff45c",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_sniper.mp3" },
      onUpdate(proj, eventBus, terrain, tanks) {
        if (proj._zapped || proj.age < 8) return true;
        const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
        if (!target.tank || target.dist > 85) return true;
        proj._zapped = true;
        eventBus.emit("weapon:zapper", { projectile: proj, target: target.tank, weapon: this });
        return true;
      }
    },
    chainreaction: {
      id: "chainreaction",
      name: "Chain Reaction",
      color: "#ffdd55",
      radius: 5,
      expRadius: 16,
      damage: 5,
      cameraShake: 9,
      trailColor: "#ffdd55",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_cluster.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:chainReaction", { projectile: proj, weapon: this });
        return false;
      }
    },
    firecracker: {
      id: "firecracker",
      name: "Firecracker",
      color: "#ff3333",
      radius: 4,
      expRadius: 12,
      damage: 4,
      cameraShake: 6,
      trailColor: "#ffbb55",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_cluster.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:firecracker", { projectile: proj, weapon: this });
        return false;
      }
    },
    homingmissile: {
      id: "homingmissile",
      name: "Homing Missile",
      color: "#ff6f2f",
      radius: 5,
      expRadius: 30,
      damage: 23,
      cameraShake: 7,
      trailColor: "#ffaa33",
      sounds: { fire: "sounds/weapons/fire_rocket.mp3", explosion: "sounds/weapons/explosion_medium.mp3" },
      onUpdate(proj, eventBus, terrain, tanks) {
        const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks).tank;
        if (!target || proj.age < 8) return true;
        const crossed = proj.vx > 0 && proj.x >= target.x || proj.vx < 0 && proj.x <= target.x;
        if (!proj._diving && (crossed || Math.abs(proj.x - target.x) < 16)) {
          proj._diving = true;
          proj.vx *= 0.1;
          proj.vy = Math.max(2.5, Math.abs(proj.vy));
        }
        if (proj._diving) {
          proj.vx += (target.x - proj.x) * 6e-3;
          proj.vy += 0.18;
        }
        return true;
      }
    },
    tommygun: {
      id: "tommygun",
      name: "Tommy Gun",
      color: "#f9f4d8",
      radius: 2,
      expRadius: 7,
      damage: 3,
      cameraShake: 1,
      forceScale: 0.34,
      gravityScale: 0.55,
      trailChance: 0.12,
      trailColor: "#f9f4d8",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_small.mp3" },
      onFire(tank, eventBus) {
        eventBus.emit("weapon:fireBurst", {
          tank,
          weapon: this,
          shots: Array.from({ length: 12 }, (_, i) => ({
            weaponId: "tommygun",
            angle: tank.angle + (Math.random() - 0.5) * 8,
            power: tank.power * (0.86 + Math.random() * 0.24),
            delay: i * 45
          }))
        });
        return false;
      }
    },
    mountainmover: {
      id: "mountainmover",
      name: "Mountain Mover",
      color: "#c49a62",
      radius: 7,
      expRadius: 68,
      damage: 0,
      cameraShake: 12,
      trailColor: "#8c683c",
      sounds: { fire: "sounds/weapons/fire_mortar.mp3", explosion: "sounds/weapons/explosion_huge.mp3" }
    },
    scattershot: {
      id: "scattershot",
      name: "Scatter Shot",
      color: "#f6f6f6",
      radius: 4,
      expRadius: 11,
      damage: 6,
      cameraShake: 3,
      trailColor: "#e0e0e0",
      sounds: { fire: "sounds/weapons/fire_default.mp3", explosion: "sounds/weapons/explosion_cluster.mp3", special: "sounds/weapons/cluster_split.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:scatterShot", { projectile: proj, weapon: this });
        return false;
      }
    },
    _scatterbit: {
      id: "_scatterbit",
      name: "",
      color: "#f6f6f6",
      radius: 2,
      expRadius: 9,
      damage: 5,
      cameraShake: 1,
      gravityScale: 0.85,
      trailColor: "#f6f6f6",
      sounds: { fire: "", explosion: "sounds/weapons/explosion_small.mp3" }
    },
    napalm: {
      id: "napalm",
      name: "Napalm",
      color: "#ff4400",
      radius: 6,
      expRadius: 20,
      damage: 7,
      cameraShake: 8,
      trailColor: "#ff8800",
      sounds: { fire: "sounds/weapons/fire_rocket.mp3", explosion: "sounds/weapons/explosion_napalm.mp3" },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:napalm", { x: proj.x, y: proj.y, weapon: this });
        return false;
      }
    },
    skipper: {
      id: "skipper",
      name: "Skipper",
      color: "#00ff70",
      radius: 4,
      expRadius: 22,
      damage: 12,
      cameraShake: 2,
      trailColor: "#00cc55",
      sounds: {
        fire: "sounds/weapons/fire_default.mp3",
        explosion: "sounds/weapons/explosion_small.mp3",
        bounce: "sounds/weapons/bounce.mp3"
      },
      maxBounces: 4,
      onCollision(proj, eventBus, hitTank) {
        if (!hitTank && proj._bounces < this.maxBounces && Math.abs(proj.vy) > 1.8) {
          proj._bounces++;
          proj.vx *= 0.88;
          proj.vy = -Math.abs(proj.vy) * 0.72 - 0.8;
          eventBus.emit("weapon:bounce", { projectile: proj, weapon: this });
          return false;
        }
        return true;
      }
    },
    pineapple: {
      id: "pineapple",
      name: "Pineapple",
      color: "#9bf542",
      radius: 5,
      expRadius: 11,
      damage: 5,
      cameraShake: 4,
      trailColor: "#c8ff6a",
      sounds: {
        fire: "sounds/weapons/fire_mortar.mp3",
        explosion: "sounds/weapons/explosion_cluster.mp3",
        special: "sounds/weapons/cluster_split.mp3"
      },
      onCollision(proj, eventBus) {
        proj.active = false;
        eventBus.emit("weapon:pineapple", { projectile: proj, weapon: this });
        return false;
      }
    },
    _pinebit: {
      id: "_pinebit",
      name: "",
      color: "#c8ff6a",
      radius: 2,
      expRadius: 9,
      damage: 4,
      cameraShake: 1,
      gravityScale: 0.8,
      trailColor: "#c8ff6a",
      sounds: { fire: "", explosion: "sounds/weapons/explosion_small.mp3" }
    },
    cruiser: {
      id: "cruiser",
      name: "Cruiser",
      color: "#64d6ff",
      radius: 4,
      expRadius: 27,
      damage: 18,
      cameraShake: 6,
      trailColor: "#64d6ff",
      sounds: { fire: "sounds/weapons/fire_rocket.mp3", explosion: "sounds/weapons/explosion_medium.mp3", bounce: "sounds/weapons/bounce.mp3" },
      onCollision(proj, eventBus, hitTank) {
        if (hitTank || proj._cruising) return true;
        proj._cruising = true;
        proj._cruiseAge = 0;
        proj.vx = (Math.sign(proj.vx) || 1) * 2.4;
        proj.vy = 0;
        eventBus.emit("weapon:cruiserStart", { projectile: proj, weapon: this });
        return false;
      },
      onUpdate(proj, eventBus, terrain, tanks) {
        if (!proj._cruising) return true;
        proj.age++;
        proj._cruiseAge++;
        proj.x += proj.vx;
        if (proj.x < 0 || proj.x >= terrain.width) {
          proj.active = false;
          eventBus.emit("weapon:cruiserDone", { projectile: proj, weapon: this, explode: false });
          return false;
        }
        proj.y = terrain.getHeightAt(proj.x) - proj.radius - 1;
        for (const t of tanks) {
          if (t.hp <= 0 || t === proj.owner) continue;
          if (Math.hypot(proj.x - t.x, proj.y - (t.y - 15 / 2)) < 20) {
            proj.active = false;
            eventBus.emit("weapon:cruiserDone", { projectile: proj, weapon: this, explode: true, target: t });
            return false;
          }
        }
        if (proj._cruiseAge > 160) {
          proj.active = false;
          eventBus.emit("weapon:cruiserDone", { projectile: proj, weapon: this, explode: true });
        }
        return false;
      }
    },
    shield: {
      id: "shield",
      name: "Shield",
      color: "#00ccff",
      radius: 0,
      expRadius: 0,
      damage: 0,
      cameraShake: 0,
      trailColor: "#00ccff",
      sounds: { fire: "sounds/weapons/shield_activate.mp3", explosion: "" },
      onFire(tank, eventBus) {
        tank.shield = Math.min(MAX_SHIELD, tank.shield + MAX_SHIELD);
        eventBus.emit("weapon:shield", { tank, weapon: this });
        return false;
      }
    }
  };
  var WEAPON_ALIASES = {
    mortar: "singleshot",
    rocket: "dirtmover",
    bigdaddy: "bigshot",
    bouncy: "skipper",
    airstrike: "pineapple",
    cluster: "crazyivan"
  };
  var WeaponSystem = class {
    constructor(eventBus, audioSystem) {
      this._eventBus = eventBus;
      this._audio = audioSystem;
    }
    getWeapon(id) {
      return WEAPONS[id] || WEAPONS[WEAPON_ALIASES[id]] || WEAPONS["singleshot"];
    }
    getAllVisible() {
      return Object.values(WEAPONS).filter((w) => !w.id.startsWith("_"));
    }
    fire(tank, sceneCallbacks) {
      const weapon = this.getWeapon(tank.weapon);
      if (weapon.onFire) {
        const result = weapon.onFire(tank, this._eventBus);
        if (result === false) return { custom: true, weapon };
      }
      const rad = -tank.angle * Math.PI / 180;
      const pivotX = tank.x + Math.cos(tank.tilt) * 0 - Math.sin(tank.tilt) * -(15 - 2);
      const pivotY = tank.y + Math.sin(tank.tilt) * 0 + Math.cos(tank.tilt) * -(15 - 2);
      const bx = pivotX + Math.cos(rad) * 25;
      const by = pivotY + Math.sin(rad) * 25;
      sceneCallbacks.spawnParticle(bx, by, weapon.color || "#ffffaa", 8);
      const proj = new Projectile(bx, by, tank.angle, tank.power, tank.weapon, weapon, tank);
      return { projectile: proj, weapon };
    }
    playFire(weapon) {
      this._audio.playWeaponSound(weapon, "fire");
    }
    playExplosion(weapon) {
      this._audio.playWeaponSound(weapon, "explosion");
    }
    playBounce(weapon) {
      this._audio.playWeaponSound(weapon, "bounce");
    }
    playSpecial(weapon) {
      this._audio.playWeaponSound(weapon, "special");
    }
  };

  // src/entities/Terrain.js
  var Terrain = class {
    constructor(eventBus) {
      this._eventBus = eventBus;
      this.heightMap = [];
      this.target = [];
      this.velocity = [];
      this.grassLine = [];
      this.meltActive = false;
      this.meltStart = 0;
      this.meltEnd = -1;
      this.width = 0;
      this.height = 0;
    }
    clampY(y) {
      return Math.max(this.height * 0.15, Math.min(this.height - GRASS_DEPTH - 2, y));
    }
    generate(viewWidth, viewHeight) {
      this.width = viewWidth;
      this.height = viewHeight;
      this.heightMap = new Array(viewWidth);
      const base = viewHeight * 0.6;
      const o1 = Math.random() * 1e3, o2 = Math.random() * 1e3, o3 = Math.random() * 1e3;
      for (let x = 0; x < viewWidth; x++) {
        let y = Math.sin((x + o1) / 300) * 150 + Math.sin((x + o2) / 100) * 50 + Math.sin((x + o3) / 20) * 5;
        this.heightMap[x] = this.clampY(base + y);
      }
      this.target = this.heightMap.slice();
      this.grassLine = this.heightMap.slice();
      this.velocity = new Array(viewWidth).fill(0);
      this.meltActive = false;
      this.meltStart = 0;
      this.meltEnd = -1;
      this._eventBus.emit("terrain:generated", { width: viewWidth, height: viewHeight });
    }
    // Resample the height map when the viewport changes so it always matches the canvas.
    resize(newWidth, newHeight) {
      if (!this.heightMap.length || newWidth === this.width && newHeight === this.height) return;
      const scaleY = this.height ? newHeight / this.height : 1;
      const resample = (arr) => {
        const out = new Array(newWidth);
        const n = arr.length;
        for (let x = 0; x < newWidth; x++) {
          const s = n > 1 ? x / Math.max(1, newWidth - 1) * (n - 1) : 0;
          const i0 = Math.floor(s);
          const i1 = Math.min(n - 1, i0 + 1);
          const f = s - i0;
          out[x] = (arr[i0] * (1 - f) + arr[i1] * f) * scaleY;
        }
        return out;
      };
      const oldWidth = this.width;
      this.width = newWidth;
      this.height = newHeight;
      this.heightMap = resample(this.heightMap).map((y) => this.clampY(y));
      this.target = resample(this.target.length ? this.target : this.heightMap).map((y) => this.clampY(y));
      const oldGrass = this.grassLine.length ? this.grassLine : null;
      this.grassLine = oldGrass ? resample(oldGrass).map((y, x) => Math.max(this.heightMap[x], this.clampY(y))) : this.heightMap.slice();
      this.velocity = new Array(newWidth).fill(0);
      this.meltActive = false;
      this.meltEnd = -1;
      return newWidth / (oldWidth || newWidth);
    }
    getHeightAt(x) {
      const tx = Math.round(x);
      if (tx < 0) return this.heightMap[0] ?? this.height;
      if (tx >= this.width) return this.heightMap[this.width - 1] ?? this.height;
      return this.heightMap[tx];
    }
    // --- Build (dirt mound) — opposite of destroy, pushes terrain UP ---
    build(cx, cy, radius) {
      if (!this.target.length) this.target = this.heightMap.slice();
      if (!this.velocity.length || this.velocity.length !== this.width) this.velocity = new Array(this.width).fill(0);
      const startX = Math.max(0, Math.floor(cx - radius));
      const endX = Math.min(this.width - 1, Math.ceil(cx + radius));
      for (let x = startX; x <= endX; x++) {
        const dx = x - cx;
        const h = Math.sqrt(Math.max(0, radius * radius - dx * dx));
        const upperY = this.clampY(cy - h);
        if (this.target[x] > upperY) this.target[x] = upperY;
      }
      this._stabilizeRange(startX, endX, this.target);
      this._queueMeltRange(startX - TERRAIN_RELAX_MARGIN, endX + TERRAIN_RELAX_MARGIN);
      this._eventBus.emit("terrain:built", { cx, cy, radius });
    }
    destroy(cx, cy, radius) {
      if (!this.target.length) this.target = this.heightMap.slice();
      if (!this.velocity.length || this.velocity.length !== this.width) this.velocity = new Array(this.width).fill(0);
      const startX = Math.max(0, Math.floor(cx - radius));
      const endX = Math.min(this.width - 1, Math.ceil(cx + radius));
      for (let x = startX; x <= endX; x++) {
        const dx = x - cx;
        const h = Math.sqrt(Math.max(0, radius * radius - dx * dx));
        const lowerY = this.clampY(cy + h);
        if (this.target[x] < lowerY) this.target[x] = lowerY;
      }
      this._stabilizeRange(startX, endX, this.target);
      this._queueMeltRange(startX - TERRAIN_RELAX_MARGIN, endX + TERRAIN_RELAX_MARGIN);
      this._eventBus.emit("terrain:destroyed", { cx, cy, radius });
    }
    // Moves the surface toward `target` (down for craters, up for mounds).
    // Returns true if any column changed this frame so the caller can redraw the cache.
    // NOTE: no extra smoothing happens here. `target` is already stabilised when it is
    // written (see _stabilizeRange); re-smoothing the live heightMap every frame fought
    // the melt and kept it from ever converging.
    updateMelt(deltaMs) {
      if (!this.meltActive || !this.heightMap.length || !this.target.length) return false;
      const frameScale = Math.min(2.5, Math.max(0.2, deltaMs / 16.67));
      const from = Math.max(0, this.meltStart - 2);
      const to = Math.min(this.width - 1, this.meltEnd + 2);
      let changed = false;
      let nextStart = this.width;
      let nextEnd = -1;
      for (let x = from; x <= to; x++) {
        const diff = this.target[x] - this.heightMap[x];
        const dist = Math.abs(diff);
        if (dist <= TERRAIN_MELT_EPSILON) {
          if (this.heightMap[x] !== this.target[x]) {
            this.heightMap[x] = this.target[x];
            changed = true;
          }
          this.velocity[x] = 0;
          this._syncGrass(x);
          continue;
        }
        const dir = diff > 0 ? 1 : -1;
        if (Math.sign(this.velocity[x]) !== dir) this.velocity[x] = 0;
        const speed = Math.min(TERRAIN_MELT_MAX_SPEED, Math.abs(this.velocity[x]) + (TERRAIN_MELT_ACCEL + dist * TERRAIN_MELT_PULL) * frameScale);
        this.velocity[x] = dir * speed;
        const step = Math.min(dist, speed * frameScale);
        this.heightMap[x] = this.clampY(this.heightMap[x] + dir * step);
        this._syncGrass(x);
        changed = true;
        if (Math.abs(this.target[x] - this.heightMap[x]) > TERRAIN_MELT_EPSILON) {
          if (x < nextStart) nextStart = x;
          if (x > nextEnd) nextEnd = x;
        } else {
          this.heightMap[x] = this.target[x];
          this.velocity[x] = 0;
          this._syncGrass(x);
        }
      }
      if (changed) this._eventBus.emit("terrain:changed", { from, to });
      if (nextEnd >= nextStart) {
        this.meltStart = nextStart;
        this.meltEnd = nextEnd;
      } else {
        this.meltActive = false;
      }
      return changed;
    }
    // --- Internal helpers ---
    // Grass can only ever sit on the surface or be buried under dirt; once the surface drops
    // below the old grass line (a crater), the grass line drops with it.
    _syncGrass(x) {
      if (this.grassLine.length !== this.heightMap.length) this.grassLine = this.heightMap.slice();
      if (this.heightMap[x] > this.grassLine[x]) this.grassLine[x] = this.heightMap[x];
    }
    _smoothRange(startX, endX, surface) {
      const from = Math.max(2, startX);
      const to = Math.min(this.width - 3, endX);
      if (from > to) return;
      for (let pass = 0; pass < TERRAIN_SMOOTHING_PASSES; pass++) {
        const snapshot = surface.slice(from - 2, to + 3);
        for (let x = from; x <= to; x++) {
          const idx = x - from + 2;
          const smoothed = (snapshot[idx - 2] + snapshot[idx - 1] * 2 + snapshot[idx] * 3 + snapshot[idx + 1] * 2 + snapshot[idx + 2]) / 9;
          surface[x] = this.clampY(smoothed);
        }
      }
    }
    _limitSlopeRange(startX, endX, surface) {
      const from = Math.max(1, startX);
      const to = Math.min(this.width - 2, endX);
      if (from > to) return;
      for (let pass = 0; pass < TERRAIN_SLOPE_PASSES; pass++) {
        for (let x = from + 1; x <= to; x++) {
          const maxY = surface[x - 1] + MAX_TERRAIN_STEP;
          const minY = surface[x - 1] - MAX_TERRAIN_STEP;
          if (surface[x] > maxY) surface[x] = maxY;
          if (surface[x] < minY) surface[x] = minY;
          surface[x] = this.clampY(surface[x]);
        }
        for (let x = to - 1; x >= from; x--) {
          const maxY = surface[x + 1] + MAX_TERRAIN_STEP;
          const minY = surface[x + 1] - MAX_TERRAIN_STEP;
          if (surface[x] > maxY) surface[x] = maxY;
          if (surface[x] < minY) surface[x] = minY;
          surface[x] = this.clampY(surface[x]);
        }
      }
    }
    _stabilizeRange(startX, endX, surface) {
      const from = Math.max(2, startX - TERRAIN_RELAX_MARGIN);
      const to = Math.min(this.width - 3, endX + TERRAIN_RELAX_MARGIN);
      this._limitSlopeRange(from, to, surface);
      this._smoothRange(from, to, surface);
      this._limitSlopeRange(from, to, surface);
      this._smoothRange(from, to, surface);
    }
    _queueMeltRange(startX, endX) {
      const from = Math.max(0, startX);
      const to = Math.min(this.width - 1, endX);
      if (from > to) return;
      if (!this.meltActive) {
        this.meltStart = from;
        this.meltEnd = to;
        this.meltActive = true;
        return;
      }
      this.meltStart = Math.min(this.meltStart, from);
      this.meltEnd = Math.max(this.meltEnd, to);
    }
  };

  // src/entities/Tank.js
  var Tank = class {
    constructor(x, color, isP1, eventBus) {
      this.x = x;
      this.y = 0;
      this.color = color;
      this.isP1 = isP1;
      this.hp = MAX_HP;
      this.angle = isP1 ? 45 : 135;
      this.power = 50;
      this.weapon = "dirtball";
      this.fuel = MAX_FUEL;
      this.shield = 0;
      this.vx = 0;
      this.vy = 0;
      this.tilt = 0;
      this.grounded = true;
      this.buried = false;
      this._eventBus = eventBus;
      this._terrain = null;
    }
    setTerrain(terrain) {
      this._terrain = terrain;
    }
    // Final (post-melt) surface height at the tank's centre column.
    _coverY() {
      const t = this._terrain;
      const x = Math.max(0, Math.min(t.width - 1, Math.round(this.x)));
      return t.target?.length ? t.target[x] : t.getHeightAt(this.x);
    }
    // Called when new dirt is piled on the tank. If the pile ends up above the hull the tank
    // stays exactly where it is and gets buried, instead of being lifted onto the new surface.
    buryIfCovered() {
      if (this.hp <= 0 || !this._terrain || this.buried) return this.buried;
      if (this._coverY() < this.y - TANK_HEIGHT * 0.5) {
        this.buried = true;
        this.vx = 0;
        this.vy = 0;
        this.grounded = true;
      }
      return this.buried;
    }
    settleOnTerrain() {
      if (!this._terrain || this.buried) return;
      const lx = this.x - TANK_WIDTH / 2 + 4;
      const rx = this.x + TANK_WIDTH / 2 - 4;
      const ly = this._terrain.getHeightAt(lx);
      const ry = this._terrain.getHeightAt(rx);
      const tilt = Math.atan2(ry - ly, rx - lx);
      if (Math.abs(tilt) > TANK_WALL_DETACH_DEG * Math.PI / 180) {
        this.y = this._terrain.getHeightAt(this.x);
        this.tilt = tilt;
        this.grounded = false;
        return;
      }
      this.y = (ly + ry) / 2;
      this.tilt = tilt;
      this.grounded = true;
      this.vy = 0;
    }
    _terrainAt(x) {
      if (!this._terrain) return 0;
      return this._terrain.getHeightAt(x);
    }
    _computeTilt() {
      const lx = this.x - TANK_WIDTH / 2 + 4;
      const rx = this.x + TANK_WIDTH / 2 - 4;
      return Math.atan2(this._terrainAt(rx) - this._terrainAt(lx), rx - lx);
    }
    _supportedFraction() {
      const left = Math.floor(this.x - TANK_WIDTH / 2);
      const right = Math.ceil(this.x + TANK_WIDTH / 2);
      let supported = 0, total = 0;
      for (let tx = left; tx <= right; tx++) {
        total++;
        const ty = this._terrainAt(tx);
        if (this.y >= ty - 4) supported++;
      }
      return total > 0 ? supported / total : 0;
    }
    update() {
      if (this.hp <= 0 || !this._terrain) return;
      if (this.buried) {
        if (this._coverY() >= this.y - 2) {
          this.buried = false;
        } else {
          this.vx = 0;
          this.vy = 0;
          this.grounded = true;
          return;
        }
      }
      const supportFrac = this._supportedFraction();
      const slope = this._computeTilt();
      const slopeDeg = Math.abs(slope) * 180 / Math.PI;
      const steepWall = slopeDeg > TANK_WALL_DETACH_DEG;
      const wellSupported = supportFrac > 0.5;
      const canvasWidth = this._terrain.width;
      if (wellSupported && !steepWall) {
        this.grounded = true;
        this.vy = 0;
        const downhillDir = slope > 0 ? 1 : -1;
        if (slopeDeg > TANK_SLIDE_START_DEG) {
          const slideFactor = Math.min(1, (slopeDeg - TANK_SLIDE_START_DEG) / (TANK_WALL_DETACH_DEG - TANK_SLIDE_START_DEG));
          this.vx += downhillDir * (0.03 + slideFactor * 0.22);
        }
        this.vx *= slopeDeg > TANK_SLIDE_START_DEG ? 0.975 : 0.72;
        if (Math.abs(this.vx) < 0.03) this.vx = 0;
        this.vx = Math.max(-3.6, Math.min(3.6, this.vx));
        this.x += this.vx;
        const clampedX = Math.max(TANK_WIDTH / 2, Math.min(canvasWidth - TANK_WIDTH / 2, this.x));
        if (clampedX !== this.x) this.vx = 0;
        this.x = clampedX;
        this.settleOnTerrain();
      } else {
        this.grounded = false;
        const downhillDir = slope > 0 ? 1 : -1;
        if (slopeDeg > TANK_AIR_DRIFT_DEG) this.vx += downhillDir * 0.05;
        this.vy += GRAVITY * 1.7;
        this.vx *= 0.995;
        this.vx = Math.max(-4.2, Math.min(4.2, this.vx));
        this.x += this.vx;
        this.y += this.vy;
        const clampedX = Math.max(TANK_WIDTH / 2, Math.min(canvasWidth - TANK_WIDTH / 2, this.x));
        if (clampedX !== this.x) this.vx = 0;
        this.x = clampedX;
        const centerTerrain = this._terrainAt(this.x);
        const landedTilt = this._computeTilt();
        const landedSupport = this._supportedFraction();
        if (this.y >= centerTerrain - 1 && landedSupport > 0.45 && Math.abs(landedTilt) < TANK_WALL_DETACH_DEG * Math.PI / 180) {
          this.vy = 0;
          this.vx *= 0.75;
          this.settleOnTerrain();
        } else {
          this.tilt = landedTilt;
        }
      }
    }
    move(dir) {
      if (this.buried || this.fuel <= 0) return false;
      const step = dir * MOVE_STEP;
      const newX = this.x + step;
      if (!this._terrain) return false;
      if (newX < TANK_WIDTH / 2 || newX > this._terrain.width - TANK_WIDTH / 2) return false;
      const prev = { x: this.x, y: this.y, tilt: this.tilt, grounded: this.grounded, vy: this.vy };
      this.x = newX;
      this.settleOnTerrain();
      const climbing = this.y < prev.y;
      if (climbing && Math.abs(this.tilt) > TANK_SLIDE_START_DEG * Math.PI / 180) {
        Object.assign(this, prev);
        return false;
      }
      this.vx = 0;
      this.fuel = Math.max(0, this.fuel - FUEL_PER_STEP);
      this._eventBus.emit("tank:moved", { tank: this, dir });
      return true;
    }
    takeDamage(amount) {
      if (this.hp <= 0) return;
      let absorbed = 0;
      if (this.shield > 0) {
        absorbed = Math.min(this.shield, amount);
        this.shield -= absorbed;
        amount -= absorbed;
        this._eventBus.emit("tank:shieldHit", { tank: this, absorbed });
      }
      if (amount <= 0) return;
      this.hp = Math.max(0, this.hp - amount);
      this._eventBus.emit("tank:damaged", { tank: this, amount });
      if (this.hp <= 0) {
        this._eventBus.emit("tank:destroyed", { tank: this });
      }
    }
    resetFuel() {
      this.fuel = MAX_FUEL;
    }
    draw(ctx, isCurrentPlayer, gameStatePlaying) {
      if (this.hp <= 0) return;
      ctx.save();
      if (this.buried && this._terrain) {
        const hm = this._terrain.heightMap;
        const w = Math.min(this._terrain.width, hm.length);
        ctx.beginPath();
        ctx.moveTo(0, -2e3);
        ctx.lineTo(w, -2e3);
        ctx.lineTo(w, hm[w - 1]);
        for (let x = w - 1; x >= 0; x--) ctx.lineTo(x, hm[x]);
        ctx.closePath();
        ctx.clip();
      }
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.tilt);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(0, 6, TANK_WIDTH / 2 + 4, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.tilt);
      if (this.shield > 0) {
        ctx.save();
        ctx.globalAlpha = 0.3 + this.shield / MAX_SHIELD * 0.3;
        ctx.strokeStyle = "#00ccff";
        ctx.lineWidth = 3;
        ctx.shadowBlur = 10;
        ctx.shadowColor = "#00ccff";
        ctx.beginPath();
        ctx.ellipse(0, -TANK_HEIGHT / 2, TANK_WIDTH / 2 + 12, TANK_HEIGHT + 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = "#00ccff";
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = "#222";
      ctx.fillRect(-TANK_WIDTH / 2, -5, TANK_WIDTH, 10);
      const grad = ctx.createLinearGradient(0, -TANK_HEIGHT, 0, 0);
      grad.addColorStop(0, this.color);
      grad.addColorStop(1, "#333");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-TANK_WIDTH / 2 + 5, -5);
      ctx.lineTo(TANK_WIDTH / 2 - 5, -5);
      ctx.lineTo(TANK_WIDTH / 2 - 10, -TANK_HEIGHT);
      ctx.lineTo(-TANK_WIDTH / 2 + 10, -TANK_HEIGHT);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.translate(0, -TANK_HEIGHT + 2);
      ctx.rotate(-this.tilt);
      ctx.rotate(-this.angle * Math.PI / 180);
      ctx.fillStyle = "#555";
      ctx.fillRect(0, -3, 25, 6);
      if (isCurrentPlayer && gameStatePlaying) {
        ctx.beginPath();
        ctx.moveTo(25, 0);
        ctx.lineTo(800, 0);
        ctx.strokeStyle = `rgba(255,0,0,${this.power / 200})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      ctx.restore();
      ctx.save();
      ctx.translate(this.x, this.y - TANK_HEIGHT - 18);
      const fuelPct = this.fuel / MAX_FUEL;
      const barW = 40, barH = 4;
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(-barW / 2, 0, barW, barH);
      ctx.fillStyle = fuelPct > 0.5 ? "#00cc44" : fuelPct > 0.25 ? "#ffaa00" : "#ff3300";
      ctx.fillRect(-barW / 2, 0, barW * fuelPct, barH);
      ctx.strokeStyle = "#444";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-barW / 2, 0, barW, barH);
      ctx.restore();
    }
  };

  // src/entities/Particle.js
  var Particle = class {
    constructor(x, y, color, size, vx = null, vy = null) {
      this.x = x;
      this.y = y;
      this.vx = vx !== null ? vx : (Math.random() - 0.5) * 10;
      this.vy = vy !== null ? vy : (Math.random() - 0.5) * 10 - 2;
      this.color = color;
      this.size = size;
      this.life = 1;
    }
    update(gravity) {
      this.x += this.vx;
      this.y += this.vy;
      this.vy += gravity * 0.5;
      this.life -= 0.02;
    }
    draw(ctx) {
      if (this.life <= 0) return;
      ctx.globalAlpha = this.life;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };
  var FloatingText = class _FloatingText {
    constructor(x, y, text, color) {
      this.x = x;
      this.y = y;
      this.text = text;
      this.color = color;
      this.age = 0;
      this.isRing = false;
      this.radius = 0;
      this.rate = 0.02;
      this.rise = 30;
      this.outline = false;
    }
    static ring(x, y, radius) {
      const ft = new _FloatingText(x, y, "", "#ffaa00");
      ft.isRing = true;
      ft.radius = radius;
      return ft;
    }
    update() {
      this.age += this.rate;
    }
    draw(ctx) {
      if (this.age >= 1) return;
      ctx.globalAlpha = 1 - this.age;
      if (this.isRing) {
        ctx.strokeStyle = "#ffaa00";
        ctx.lineWidth = 4 * (1 - this.age);
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * Math.sqrt(this.age), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = this.color;
        ctx.font = "bold 20px Arial";
        const ty = this.y - this.age * this.rise;
        if (this.outline) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,0.75)";
          ctx.strokeText(this.text, this.x - 10, ty);
        }
        ctx.fillText(this.text, this.x - 10, ty);
      }
      ctx.globalAlpha = 1;
    }
  };

  // src/scenes/GameScene.js
  var FIXED_STEP_MS = 1e3 / 60;
  var GameScene = class {
    constructor(canvasManager, eventBus, stateManager, terrainSystem, renderSystem, inputSystem, uiSystem, audioSystem, weaponSystem) {
      this.canvasManager = canvasManager;
      this.eventBus = eventBus;
      this.stateManager = stateManager;
      this.terrainSystem = terrainSystem;
      this.renderSystem = renderSystem;
      this.inputSystem = inputSystem;
      this.uiSystem = uiSystem;
      this.audioSystem = audioSystem;
      this.weaponSystem = weaponSystem;
      this.terrain = new Terrain(eventBus);
      this.tanks = [];
      this.projectiles = [];
      this.particles = [];
      this.texts = [];
      this.currentPlayer = 0;
      this._inputUnsubs = [];
      this._weaponUnsubs = [];
      this._timeouts = [];
      this._accumulator = 0;
      this._turnEndRequested = false;
      this._turnAdvanceScheduled = false;
      this.canvasManager.setResizeCallback((w, h) => {
        const oldH = this.terrain.height || h;
        const ratio = this.terrain.resize(w, h);
        if (ratio) {
          this.tanks.forEach((t) => {
            t.x = Math.max(TANK_WIDTH / 2, Math.min(w - TANK_WIDTH / 2, t.x * ratio));
            t.vx = 0;
            if (t.buried) t.y = t.y * h / oldH;
            t.settleOnTerrain();
          });
        }
        this.terrainSystem.handleResize();
      });
    }
    async start() {
      this.dispose();
      this._accumulator = 0;
      this.uiSystem.buildWeaponSelect(this.weaponSystem.getAllVisible());
      await this.audioSystem.init();
      this.terrainSystem.init();
      this.terrain.generate(this.canvasManager.width, this.canvasManager.height);
      this.terrainSystem.markDirty();
      this.tanks = [
        new Tank(this.canvasManager.width * 0.15, "#ff2222", true, this.eventBus),
        new Tank(this.canvasManager.width * 0.85, "#2266ff", false, this.eventBus)
      ];
      this.tanks.forEach((t) => t.setTerrain(this.terrain));
      this.tanks.forEach((t) => t.settleOnTerrain());
      this.uiSystem.updateHealthBars(this.tanks);
      this.currentPlayer = 0;
      this.projectiles = [];
      this.particles = [];
      this.texts = [];
      this._fireZones = [];
      this._turnEndRequested = false;
      this._turnAdvanceScheduled = false;
      this.stateManager.transition("playing");
      this.audioSystem.stopMusic();
      this.audioSystem.startMusic();
      this._bindInput();
      this._bindWeaponEvents();
      this.eventBus.emit("game:started");
      this.startTurn();
    }
    _bindInput() {
      this.inputSystem.bindDOMButtons();
      this._inputUnsubs = [
        this.eventBus.on("input:fire", () => this._onFire()),
        this.eventBus.on("input:moveLeft", () => this._onMove(-1)),
        this.eventBus.on("input:moveRight", () => this._onMove(1)),
        this.eventBus.on("input:angleUp", () => this._adjustAngle(1)),
        this.eventBus.on("input:angleDown", () => this._adjustAngle(-1)),
        this.eventBus.on("input:powerUp", () => this._adjustPower(1)),
        this.eventBus.on("input:powerDown", () => this._adjustPower(-1)),
        this.eventBus.on("input:weaponChanged", ({ weapon }) => this._setWeapon(weapon)),
        this.eventBus.on("input:angleChanged", ({ value }) => this._setAngle(value)),
        this.eventBus.on("input:powerChanged", ({ value }) => this._setPower(value))
      ];
    }
    _bindWeaponEvents() {
      this._weaponUnsubs = [
        this.eventBus.on("weapon:fireBurst", ({ tank, weapon, shots, label }) => {
          this.weaponSystem.playFire(weapon);
          shots.forEach((shot) => {
            if (shot.delay) {
              const id = setTimeout(() => this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {}), shot.delay);
              this._timeouts.push(id);
            } else {
              this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {});
            }
          });
          if (label) this.texts.push(new FloatingText(tank.x, tank.y - 50, label, weapon.color || "#ffffff"));
        }),
        this.eventBus.on("weapon:jackhammerBounce", ({ projectile, weapon }) => {
          projectile.x = Math.max(0, Math.min(this.terrain.width - 1, projectile.x));
          projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
          this._createExplosion(projectile.x, projectile.y + 7, 10, 0, false);
          this.weaponSystem.playBounce(weapon);
        }),
        this.eventBus.on("weapon:bounce", ({ projectile, weapon }) => {
          projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
          this.weaponSystem.playBounce(weapon);
          for (let i = 0; i < 4; i++) this._spawnParticle(projectile.x, projectile.y, "#00ff70", 2);
        }),
        this.eventBus.on("weapon:pileDriver", ({ projectile, weapon }) => {
          this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
          this.weaponSystem.playExplosion(weapon);
          for (let i = 0; i < 7; i++) {
            this._createExplosion(projectile.x, projectile.y + i * 14, 15, i === 0 ? weapon.damage : 0, false);
          }
          this._requestTurnEnd(950);
        }),
        this.eventBus.on("weapon:dirtMover", ({ projectile, weapon }) => {
          this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
          this.weaponSystem.playExplosion(weapon);
          this._carveDirectionalLine(projectile.x, projectile.y, projectile.vx, projectile.vy, weapon.expRadius, 9, weapon.damage);
          this._requestTurnEnd(1e3);
        }),
        this.eventBus.on("weapon:crazyIvan", ({ projectile, target, weapon }) => {
          this.weaponSystem.playSpecial(weapon);
          const base = Math.atan2(target.y - 12 - projectile.y, target.x - projectile.x);
          for (let i = 0; i < 8; i++) {
            const a = base + (Math.random() - 0.5) * Math.PI * 1.45;
            const speed = 4.2 + Math.random() * 3.2;
            this._spawnFreeProjectile(projectile.x, projectile.y, "_ivanbit", projectile.owner, {
              vx: Math.cos(a) * speed,
              vy: Math.sin(a) * speed,
              minTravel: 0
            });
          }
        }),
        this.eventBus.on("weapon:spider", ({ projectile, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          const target = this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
          if (target) {
            for (let i = 0; i < 9; i++) {
              const tx = target.x + (Math.random() - 0.5) * 52;
              const ty = target.y - 16 + (Math.random() - 0.5) * 32;
              this._drawParticleLine(projectile.x, projectile.y, tx, ty, "#d7f2ff", 10);
              this._createExplosion(tx, ty, 8, 4, false);
            }
          }
          this.texts.push(FloatingText.ring(projectile.x, projectile.y, 38));
          this._requestTurnEnd(1100);
        }),
        this.eventBus.on("weapon:hailStorm", ({ projectile, weapon }) => {
          this.weaponSystem.playSpecial(weapon);
          for (let i = 0; i < 18; i++) {
            this._spawnFreeProjectile(projectile.x, projectile.y, "_hailbit", projectile.owner, {
              vx: (Math.random() - 0.5) * 9,
              vy: -(2 + Math.random() * 7),
              minTravel: 0
            });
          }
        }),
        this.eventBus.on("weapon:hailBounce", ({ projectile }) => {
          projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
        }),
        this.eventBus.on("weapon:tunnel", ({ projectile, weapon, mode }) => {
          this.weaponSystem.playExplosion(weapon);
          if (mode === "groundhog") {
            const dir = Math.sign(projectile.vx) || (projectile.owner?.isP1 ? 1 : -1);
            for (let i = 0; i < 12; i++) {
              this._createExplosion(projectile.x + dir * i * 12, projectile.y + Math.sin(i * 0.7) * 10 + 8, 12, i === 11 ? weapon.damage : 0, false);
            }
            this._requestTurnEnd(1100);
            return;
          }
          if (mode === "worm") {
            const dir = Math.sign(projectile.vx) || 1;
            let lastX = projectile.x;
            let lastY = projectile.y;
            for (let i = 0; i < 11; i++) {
              lastX = projectile.x + dir * i * 11;
              lastY = projectile.y + Math.sin(i * 0.9) * 18 - i * 3;
              this._createExplosion(lastX, lastY, 11, 0, false);
            }
            this._createExplosion(lastX, lastY, weapon.expRadius, weapon.damage, false);
            this._requestTurnEnd(1150);
            return;
          }
          const target = this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
          const tx = target ? target.x : projectile.x + Math.sign(projectile.vx || 1) * 120;
          const steps = 12;
          for (let i = 0; i < steps; i++) {
            const pct = i / (steps - 1);
            const x = projectile.x + (tx - projectile.x) * pct;
            const y = this.terrain.getHeightAt(x) + 8 - Math.sin(pct * Math.PI) * 36;
            this._createExplosion(x, y, 11, 0, false);
          }
          this._createExplosion(tx, target ? target.y - TANK_HEIGHT : this.terrain.getHeightAt(tx) - 10, weapon.expRadius, weapon.damage, false);
          this._requestTurnEnd(1250);
        }),
        this.eventBus.on("weapon:sniper", ({ projectile, hitTank, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          if (hitTank) {
            const dir = Math.sign(projectile.vx) || 1;
            hitTank.vx += dir * 3.4;
            hitTank.vy -= 2.2;
            hitTank.takeDamage(weapon.damage);
            this._spawnParticle(hitTank.x, hitTank.y - TANK_HEIGHT, "#00ffff", 6, dir * 3, -2);
          } else {
            for (let i = 0; i < 5; i++) this._spawnParticle(projectile.x, projectile.y, "#bfefff", 2);
          }
          this._requestTurnEnd(700);
        }),
        this.eventBus.on("weapon:magicWall", ({ projectile, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          for (let i = 0; i < 9; i++) {
            this._createDirtMound(projectile.x, projectile.y - i * 13, 20, 0);
          }
          this._requestTurnEnd(900);
        }),
        this.eventBus.on("weapon:dirtSlinger", ({ projectile, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          for (let i = 0; i < 6; i++) {
            const offset = (i + 1) * 16;
            this._createDirtMound(projectile.x - offset, projectile.y - offset * 0.7, weapon.expRadius, 0);
            this._createDirtMound(projectile.x + offset, projectile.y - offset * 0.7, weapon.expRadius, 0);
          }
          this._requestTurnEnd(1100);
        }),
        this.eventBus.on("weapon:zapper", ({ projectile, target, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          target.takeDamage(16);
          this._drawParticleLine(projectile.x, projectile.y, target.x, target.y - TANK_HEIGHT, "#fff45c", 10);
        }),
        this.eventBus.on("weapon:chainReaction", ({ projectile, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
          for (let i = 0; i < 11; i++) {
            const id = setTimeout(() => {
              const angle = Math.random() * Math.PI * 2;
              const dist = 12 + Math.random() * 78;
              this._createExplosion(projectile.x + Math.cos(angle) * dist, projectile.y + Math.sin(angle) * dist, weapon.expRadius, i < 4 ? weapon.damage : 0, false);
            }, i * 90);
            this._timeouts.push(id);
          }
          this._requestTurnEnd(1600);
        }),
        this.eventBus.on("weapon:firecracker", ({ projectile, weapon }) => {
          this.weaponSystem.playExplosion(weapon);
          for (let i = -5; i <= 5; i++) {
            const id = setTimeout(() => {
              this._createExplosion(projectile.x + i * 14, projectile.y - Math.abs(i) * 2, weapon.expRadius, Math.abs(i) < 3 ? weapon.damage : 0, false);
            }, (i + 5) * 45);
            this._timeouts.push(id);
          }
          this._requestTurnEnd(1100);
        }),
        this.eventBus.on("weapon:shield", ({ tank, weapon }) => {
          this.audioSystem.playWeaponSound(weapon, "fire");
          this.texts.push(new FloatingText(tank.x, tank.y - 40, "SHIELD UP!", "#00ccff"));
          this.uiSystem.updateHealthBars(this.tanks);
          this.stateManager.transition("animating");
          this._requestTurnEnd(700);
        }),
        this.eventBus.on("weapon:scatterShot", ({ projectile, weapon }) => {
          this.weaponSystem.playSpecial(weapon);
          for (let i = -2; i <= 2; i++) {
            this._spawnFreeProjectile(projectile.x, projectile.y, "_scatterbit", projectile.owner, {
              vx: i * 1.9,
              vy: -6.4 + Math.abs(i) * 0.8,
              minTravel: 0
            });
          }
        }),
        this.eventBus.on("weapon:pineapple", ({ projectile, weapon }) => {
          this.weaponSystem.playSpecial(weapon);
          this._createExplosion(projectile.x, projectile.y, 12, 4, false);
          this._spawnRadialFragments(projectile, "_pinebit", 12, 4.8, 0.7);
        }),
        this.eventBus.on("weapon:cruiserStart", ({ projectile, weapon }) => {
          projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
          this.weaponSystem.playBounce(weapon);
        }),
        this.eventBus.on("weapon:cruiserDone", ({ projectile, weapon, explode, target }) => {
          if (explode) {
            this.weaponSystem.playExplosion(weapon);
            this._createExplosion(target ? target.x : projectile.x, target ? target.y - TANK_HEIGHT / 2 : projectile.y, weapon.expRadius, weapon.damage, false);
          }
          this._requestTurnEnd(explode ? 900 : 450);
        }),
        this.eventBus.on("weapon:napalm", ({ x, y, weapon }) => {
          this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
          this.weaponSystem.playExplosion(weapon);
          this._createExplosion(x, y, weapon.expRadius, weapon.damage, false);
          for (let i = 0; i < 22; i++) {
            const fx = Math.max(0, Math.min(this.terrain.width - 1, Math.round(x + (Math.random() - 0.5) * 140)));
            const fy = this.terrain.getHeightAt(fx) - 3 - Math.random() * 16;
            this._spawnFireParticle(fx, fy);
            this._fireZones.push({ x: fx, y: fy, radius: 11 + Math.random() * 8, damage: 1.3, duration: 2.4, age: 0, tick: 0.28, nextTick: 0 });
          }
          this._requestTurnEnd(1750);
        }),
        this.eventBus.on("tank:damaged", ({ tank, amount }) => {
          this.texts.push(new FloatingText(tank.x, tank.y - 30, `-${Math.round(amount)}`, amount > 10 ? "#ff0000" : "#ffff00"));
          this.uiSystem.updateHealthBars(this.tanks);
        }),
        this.eventBus.on("tank:shieldHit", ({ tank, absorbed }) => {
          this.texts.push(new FloatingText(tank.x, tank.y - 45, `SHIELD -${Math.round(absorbed)}`, "#00ccff"));
          this.uiSystem.updateHealthBars(this.tanks);
        }),
        this.eventBus.on("tank:destroyed", ({ tank }) => {
          for (let i = 0; i < 30; i++) this._spawnParticle(tank.x, tank.y, tank.color, 5);
          this.audioSystem.playSFX("thud");
          this.renderSystem.cameraShake = 30;
          const id = setTimeout(() => {
            this.audioSystem.stopMusic();
            this.audioSystem.playSFX("win");
            this._endGame();
          }, 1200);
          this._timeouts.push(id);
        })
      ];
    }
    startTurn() {
      this.audioSystem.playSFX("turn");
      this.tanks[this.currentPlayer].resetFuel();
      this.uiSystem.updateHealthBars(this.tanks);
      this._syncUI();
      this.eventBus.emit("turn:started", { playerIndex: this.currentPlayer });
    }
    _requestTurnEnd(delay = 1e3) {
      this._turnEndRequested = true;
      this._maybeAdvanceTurn(delay);
    }
    _maybeAdvanceTurn(delay = 1e3) {
      if (!this.stateManager.is("animating") || !this._turnEndRequested || this._turnAdvanceScheduled) return;
      if (this.projectiles.some((p) => p.active)) return;
      if (this._fireZones.length > 0) return;
      this._nextTurnDelayed(delay);
    }
    _nextTurnDelayed(delay = 1e3) {
      if (this._turnAdvanceScheduled) return;
      this._turnAdvanceScheduled = true;
      const id = setTimeout(() => {
        this._turnAdvanceScheduled = false;
        this._turnEndRequested = false;
        if (this.tanks[0].hp <= 0 || this.tanks[1].hp <= 0) return;
        this.currentPlayer = (this.currentPlayer + 1) % 2;
        this.stateManager.transition("playing");
        this.startTurn();
      }, delay);
      this._timeouts.push(id);
    }
    _onFire() {
      if (!this.stateManager.is("playing")) return;
      const tank = this.tanks[this.currentPlayer];
      const result = this.weaponSystem.fire(tank, {
        spawnParticle: (x, y, c, s) => this._spawnParticle(x, y, c, s)
      });
      if (result.custom) {
        this.stateManager.transition("animating");
        return;
      }
      this.stateManager.transition("animating");
      this.weaponSystem.playFire(result.weapon);
      if (result.projectile) this.projectiles.push(result.projectile);
    }
    _onMove(dir) {
      if (!this.stateManager.is("playing")) return;
      const moved = this.tanks[this.currentPlayer].move(dir);
      if (moved) this._updateMoveButtons();
    }
    _adjustAngle(delta) {
      if (!this.stateManager.is("playing")) return;
      const t = this.tanks[this.currentPlayer];
      t.angle = Math.max(0, Math.min(180, t.angle + delta));
      this._syncUI();
    }
    _adjustPower(delta) {
      if (!this.stateManager.is("playing")) return;
      const t = this.tanks[this.currentPlayer];
      t.power = Math.max(10, Math.min(100, t.power + delta));
      this._syncUI();
    }
    _setWeapon(id) {
      this.tanks[this.currentPlayer].weapon = id;
      this._syncUI();
    }
    _setAngle(value) {
      this.tanks[this.currentPlayer].angle = value;
      this._syncUI();
    }
    _setPower(value) {
      this.tanks[this.currentPlayer].power = value;
      this._syncUI();
    }
    _syncUI() {
      const t = this.tanks[this.currentPlayer];
      this.uiSystem._syncControls(t.angle, t.power);
      this.uiSystem._setWeaponName(this.weaponSystem.getWeapon(t.weapon).name);
      this.uiSystem.setWeaponSelectValue(t.weapon);
      this._updateMoveButtons();
    }
    _updateMoveButtons() {
      const fuel = this.tanks[this.currentPlayer].fuel;
      this.uiSystem.setMoveButtonsEnabled(this.stateManager.is("playing"), fuel);
      this.uiSystem._updateFuel(fuel);
    }
    _barrelTip(tank, length = 25) {
      const rad = -tank.angle * Math.PI / 180;
      const pivotX = tank.x + Math.cos(tank.tilt) * 0 - Math.sin(tank.tilt) * -(TANK_HEIGHT - 2);
      const pivotY = tank.y + Math.sin(tank.tilt) * 0 + Math.cos(tank.tilt) * -(TANK_HEIGHT - 2);
      return {
        x: pivotX + Math.cos(rad) * length,
        y: pivotY + Math.sin(rad) * length
      };
    }
    _spawnProjectileFromTank(tank, weaponId, angle = tank.angle, power = tank.power, options = {}) {
      const tip = this._barrelTip(tank);
      const weapon = this.weaponSystem.getWeapon(weaponId);
      this._spawnParticle(tip.x, tip.y, weapon.color || "#ffffaa", 8);
      this.projectiles.push(new Projectile(tip.x, tip.y, angle, power, weaponId, weapon, tank, options));
    }
    _spawnFreeProjectile(x, y, weaponId, owner, options = {}) {
      const weapon = this.weaponSystem.getWeapon(weaponId);
      this.projectiles.push(new Projectile(x, y, 0, 1, weaponId, weapon, owner, options));
    }
    _carveDirectionalLine(x, y, vx, vy, radius, steps, damage) {
      const mag = Math.hypot(vx, vy) || 1;
      const nx = vx / mag;
      const ny = vy / mag;
      for (let i = 0; i < steps; i++) {
        this._createExplosion(x + nx * i * radius * 0.9, y + ny * i * radius * 0.9, radius, i === 0 ? damage : 0, false);
      }
    }
    _spawnRadialFragments(projectile, weaponId, count, speed, jitter = 0) {
      for (let i = 0; i < count; i++) {
        const a = Math.PI * 2 * i / count + (Math.random() - 0.5) * jitter;
        this._spawnFreeProjectile(projectile.x, projectile.y, weaponId, projectile.owner, {
          vx: Math.cos(a) * (speed * (0.75 + Math.random() * 0.5)),
          vy: Math.sin(a) * (speed * (0.75 + Math.random() * 0.5)),
          minTravel: 0
        });
      }
    }
    _nearestEnemyFrom(x, y, owner) {
      let best = null;
      let bestDist = Infinity;
      for (const t of this.tanks) {
        if (t.hp <= 0 || t === owner) continue;
        const dist = Math.hypot(t.x - x, t.y - y);
        if (dist < bestDist) {
          best = t;
          bestDist = dist;
        }
      }
      return { tank: best, dist: bestDist };
    }
    _drawParticleLine(x1, y1, x2, y2, color, points = 10) {
      for (let i = 0; i < points; i++) {
        const pct = points <= 1 ? 1 : i / (points - 1);
        this._spawnParticle(x1 + (x2 - x1) * pct, y1 + (y2 - y1) * pct, color, 2, 0, 0);
      }
    }
    // Tracer: print the angle and power of the shot where it landed (like the original).
    _showTracerReadout(x, y, angle, power) {
      const ft = new FloatingText(x, y - 14, `${Math.round(angle)}\xB0 / ${Math.round(power)}`, "#93e7ff");
      ft.rate = 4e-3;
      ft.rise = 12;
      ft.outline = true;
      this.texts.push(ft);
      if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
    }
    _createDirtMound(x, y, radius, damage, playSound = true) {
      if (playSound) this.audioSystem.playSFX("thud");
      this.terrain.build(x, y, radius);
      this.terrainSystem.markDirty();
      this.tanks.forEach((t) => {
        if (t.hp <= 0 || Math.abs(t.x - x) > radius + TANK_WIDTH / 2) return;
        t.buryIfCovered();
      });
      for (let i = 0; i < 16; i++) {
        this._spawnParticle(x, y, Math.random() > 0.5 ? "#8b5a2b" : "#5c3a1b", Math.random() * 4 + 2);
      }
      this.texts.push(FloatingText.ring(x, y, radius));
      if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
      if (damage <= 0) return;
      this.tanks.forEach((t) => {
        if (t.hp <= 0) return;
        const dist = Math.hypot(t.x - x, t.y - TANK_HEIGHT / 2 - y);
        if (dist < radius + TANK_WIDTH / 2) {
          t.takeDamage(Math.max(1, damage * (1 - dist / (radius + TANK_WIDTH / 2))));
        }
      });
    }
    _createExplosion(x, y, radius, maxDamage, playSound = true) {
      if (playSound) this.audioSystem.playSFX("thud");
      this.terrain.destroy(x, y, radius);
      this.terrainSystem.markDirty();
      for (let i = 0; i < Math.min(24, Math.max(8, Math.floor(radius / 3))); i++) {
        this._spawnParticle(x, y, Math.random() > 0.5 ? "#ff5500" : "#ffff00", Math.random() * 5 + 2);
      }
      this.texts.push(FloatingText.ring(x, y, radius));
      if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
      if (maxDamage <= 0) return;
      this.tanks.forEach((t) => {
        if (t.hp <= 0) return;
        const dist = Math.hypot(t.x - x, t.y - TANK_HEIGHT / 2 - y);
        if (dist < radius + TANK_WIDTH / 2) {
          t.takeDamage(Math.max(1, maxDamage * (1 - dist / (radius + TANK_WIDTH / 2))));
        }
      });
    }
    _spawnParticle(x, y, color, size, vx = null, vy = null) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES + 1);
      this.particles.push(new Particle(x, y, color, size, vx, vy));
    }
    _spawnFireParticle(x, y) {
      this.particles.push(new Particle(
        x,
        y,
        Math.random() > 0.5 ? "#ff4400" : "#ffaa00",
        Math.random() * 5 + 2,
        (Math.random() - 0.5) * 4,
        -(Math.random() * 3 + 1)
      ));
    }
    _endGame() {
      this.stateManager.transition("gameover");
      const winner = this.tanks[0].hp > 0 ? { text: "PLAYER 1", color: "#ff5555" } : { text: "PLAYER 2", color: "#55aaff" };
      this.eventBus.emit("game:over", { winner });
    }
    // Physics runs at a fixed 60 Hz regardless of display refresh rate (previously every
    // update advanced one frame's worth of motion, so 144 Hz screens played 2.4x faster).
    update(deltaMs) {
      if (this.stateManager.is("menu")) return;
      this._accumulator = Math.min((this._accumulator || 0) + deltaMs, FIXED_STEP_MS * 5);
      while (this._accumulator >= FIXED_STEP_MS - 0.5) {
        this._step(FIXED_STEP_MS);
        this._accumulator -= FIXED_STEP_MS;
      }
    }
    _step(deltaMs) {
      if (this.terrain.updateMelt(deltaMs)) this.terrainSystem.markDirty();
      this.tanks.forEach((t) => t.update());
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        const result = p.update(this.terrain, this.tanks, this.eventBus, (x, y, c, s, vx, vy) => this._spawnParticle(x, y, c, s, vx, vy));
        if (!p.active) {
          this.projectiles.splice(i, 1);
          if (result) this._handleProjectileResult(result);
        }
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.update(0.2);
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        this.texts[i].update();
        if (this.texts[i].age >= 1) this.texts.splice(i, 1);
      }
      const dt = deltaMs / 1e3;
      for (let i = this._fireZones.length - 1; i >= 0; i--) {
        const fz = this._fireZones[i];
        fz.age += dt;
        if (fz.age >= fz.duration) {
          this._fireZones.splice(i, 1);
          continue;
        }
        if (fz.age >= (fz.nextTick ?? 0)) {
          fz.nextTick = (fz.nextTick ?? 0) + (fz.tick ?? 0.3);
          this.tanks.forEach((t) => {
            if (t.hp <= 0) return;
            const dist = Math.hypot(t.x - fz.x, t.y - fz.y);
            if (dist < fz.radius + TANK_WIDTH / 2) {
              t.takeDamage(fz.damage);
            }
          });
        }
        if (Math.random() > 0.3) {
          this._spawnFireParticle(
            fz.x + (Math.random() - 0.5) * fz.radius,
            fz.y + (Math.random() - 0.5) * fz.radius * 0.4
          );
        }
      }
      this._maybeAdvanceTurn(900);
    }
    _handleProjectileResult(result) {
      if (result.type === "explode") {
        if (result.cameraShake) this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, result.cameraShake);
        const weapon = this.weaponSystem.getWeapon(result.weaponId || "dirtball");
        this.weaponSystem.playExplosion(weapon);
        const expX = result.hitTank ? result.hitTank.x : result.x;
        const expY = result.hitTank ? result.hitTank.y - TANK_HEIGHT / 2 : result.y;
        if (result.terrainEffect === "build") {
          this._createDirtMound(expX, expY, result.expRadius, result.damage, false);
        } else {
          this._createExplosion(expX, expY, result.expRadius, result.damage, false);
        }
        if (result.weaponId === "tracer") this._showTracerReadout(expX, expY, result.launchAngle, result.launchPower);
        this._requestTurnEnd(900);
      } else if (result.type === "outOfBounds") {
        this._requestTurnEnd(450);
      }
    }
    draw() {
      this.renderSystem.clear();
      this.renderSystem.applyCameraShake();
      this.terrainSystem.render(this.terrain);
      this.tanks.forEach((t) => t.draw(this.canvasManager.ctx, t === this.tanks[this.currentPlayer], this.stateManager.is("playing")));
      this.projectiles.forEach((p) => p.draw(this.canvasManager.ctx));
      this.particles.forEach((p) => p.draw(this.canvasManager.ctx));
      this.texts.forEach((t) => t.draw(this.canvasManager.ctx));
      this.renderSystem.restoreCamera();
    }
    dispose() {
      for (const id of this._timeouts) clearTimeout(id);
      this._timeouts = [];
      for (const u of this._inputUnsubs) u();
      for (const u of this._weaponUnsubs) u();
      this.inputSystem.dispose();
    }
  };

  // src/main.js
  async function main() {
    const eventBus = new EventBus();
    const stateManager = new StateManager(eventBus);
    const canvasManager = new CanvasManager("gameCanvas");
    const terrainSystem = new TerrainSystem(canvasManager);
    const renderSystem = new RenderSystem(canvasManager);
    const inputSystem = new InputSystem(eventBus);
    const uiSystem = new UISystem(eventBus);
    const audioSystem = new AudioSystem(eventBus);
    const weaponSystem = new WeaponSystem(eventBus, audioSystem);
    const gameScene = new GameScene(
      canvasManager,
      eventBus,
      stateManager,
      terrainSystem,
      renderSystem,
      inputSystem,
      uiSystem,
      audioSystem,
      weaponSystem
    );
    eventBus.on("game:startRequested", () => gameScene.start());
    eventBus.on("game:restartRequested", () => gameScene.start());
    uiSystem.showStartScreen();
    let lastFrameTime = performance.now();
    function loop(now = performance.now()) {
      requestAnimationFrame(loop);
      const deltaMs = Math.min(40, Math.max(8, now - lastFrameTime));
      lastFrameTime = now;
      gameScene.update(deltaMs);
      gameScene.draw();
    }
    loop();
  }
  main().catch(console.error);
})();
