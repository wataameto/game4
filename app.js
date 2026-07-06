// --- game4: Bouncy Ball Arena 3D ---

const state = {
  gameState: 'lobby', // 'lobby' | 'playing' | 'gameover'
  score: 0,
  time: 60,
  bestScore: 0,
  muted: false,
  startTime: 0,
  
  // Three.js
  scene: null,
  camera: null,
  renderer: null,
  player: null,
  balls: [],
  monsters: [],
  particles: [],
  
  // Arena Size
  arenaWidth: 60,
  arenaDepth: 60,
  arenaHeight: 30,
  gravity: -0.015,
  
  // Player Controls
  keys: {
    forward: false,
    backward: false,
    left: false,
    right: false,
    action: false
  },
  playerPhysics: {
    x: 0,
    y: 1.0,
    z: 0,
    vx: 0,
    vz: 0,
    angle: 0,
    speed: 0,
    maxSpeed: 0.45,
    accel: 0.04,
    decel: 0.88,
    radius: 1.2,
    heldBall: null, // ホールド中のBouncyBall
    actionCooldown: 0,
    stunTimer: 0
  },
  
  // Audio
  audioCtx: null
};

// --- Keyboard input setup ---
function setupControls() {
  window.addEventListener('keydown', e => {
    switch (e.key.toLowerCase()) {
      case 'arrowup':
      case 'w':
        state.keys.forward = true;
        break;
      case 'arrowdown':
      case 's':
        state.keys.backward = true;
        break;
      case 'arrowleft':
      case 'a':
        state.keys.left = true;
        break;
      case 'arrowright':
      case 'd':
        state.keys.right = true;
        break;
      case ' ':
        state.keys.action = true;
        break;
    }
  });

  window.addEventListener('keyup', e => {
    switch (e.key.toLowerCase()) {
      case 'arrowup':
      case 'w':
        state.keys.forward = false;
        break;
      case 'arrowdown':
      case 's':
        state.keys.backward = false;
        break;
      case 'arrowleft':
      case 'a':
        state.keys.left = false;
        break;
      case 'arrowright':
      case 'd':
        state.keys.right = false;
        break;
      case ' ':
        state.keys.action = false;
        break;
    }
  });
}

// --- Web Audio Synthesizer (SE & BGM) ---
function initAudio() {
  if (state.audioCtx) return;
  state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playSound(type, pitch = 1.0) {
  if (state.muted || !state.audioCtx) return;
  
  const ctx = state.audioCtx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  
  const now = ctx.currentTime;
  
  if (type === 'bounce') {
    // びよんびよん弾む「ボヨ〜ン」音
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(80 * pitch, now + 0.25);
    
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.25);
    
    osc.start(now);
    osc.stop(now + 0.25);
  } else if (type === 'catch') {
    // キャッチ時の「キュイン」という上昇音
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(800 * pitch, now + 0.15);
    
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.15);
    
    osc.start(now);
    osc.stop(now + 0.15);
  } else if (type === 'throw') {
    // 投げる時の「シュッ」というノイズ風スイープ
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(600 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(100 * pitch, now + 0.2);
    
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.2);
    
    osc.start(now);
    osc.stop(now + 0.2);
  } else if (type === 'hit') {
    // 敵を撃破した時の「パキーン！」という爽快な和音
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(440 * pitch, now + 0.35);
    
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1200 * pitch, now);
    osc2.frequency.exponentialRampToValueAtTime(600 * pitch, now + 0.25);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.35);
    gain2.gain.setValueAtTime(0.2, now);
    gain2.gain.linearRampToValueAtTime(0.01, now + 0.25);
    
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.35);
    osc2.stop(now + 0.25);
  } else if (type === 'stun') {
    // スタンした時の「ピヨピヨ」ピッチモジュレーション音
    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, now);
    gain.gain.setValueAtTime(0.3, now);
    
    // ピヨピヨビブラート
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(500, t);
      osc.frequency.setValueAtTime(300, t + 0.04);
    }
    gain.gain.linearRampToValueAtTime(0.01, now + 0.48);
    
    osc.start(now);
    osc.stop(now + 0.48);
  }
}

// --- Particles (跳ね返りや撃破時のエフェクト) ---
class GameParticle extends THREE.Mesh {
  constructor(x, y, z, color = 0xffffff, size = 0.25) {
    const geo = new THREE.BoxGeometry(size, size, size);
    const mat = new THREE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.8
    });
    super(geo, mat);
    this.position.set(x, y, z);
    
    this.vx = (Math.random() - 0.5) * 0.25;
    this.vy = Math.random() * 0.2 + 0.05;
    this.vz = (Math.random() - 0.5) * 0.25;
    this.decay = 0.94;
  }
  
  update() {
    this.position.x += this.vx;
    this.position.y += this.vy;
    this.position.z += this.vz;
    this.vy += state.gravity * 0.5; // 少し軽めの重力
    
    this.scale.multiplyScalar(this.decay);
    this.material.opacity -= 0.02;
    
    return this.material.opacity > 0 && this.scale.x > 0.02;
  }
}

// --- Bouncy Ball (びよんびよん跳ねるでっかいボール) ---
class BouncyBall {
  constructor(x, y, z, radius = 2.0, colorHex = 0xff4d6d) {
    this.radius = radius;
    this.color = colorHex;
    this.isHeld = false;
    this.isThrown = false;
    
    this.mesh = new THREE.Group();
    
    // でっかいボール本体 (光沢クリアコート)
    const geo = new THREE.SphereGeometry(radius, 32, 32);
    const mat = new THREE.MeshPhysicalMaterial({
      color: this.color,
      roughness: 0.1,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1
    });
    this.sphere = new THREE.Mesh(geo, mat);
    this.sphere.castShadow = true;
    this.sphere.receiveShadow = true;
    this.mesh.add(this.sphere);
    
    // バンドや模様を入れておもちゃ感を出す
    const ringGeo = new THREE.TorusGeometry(radius * 1.01, radius * 0.08, 8, 32);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xfffcf2, roughness: 0.3 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    this.mesh.add(ring);
    
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = (Math.random() - 0.5) * 0.6;
    this.vy = Math.random() * 0.3 + 0.1;
    this.vz = (Math.random() - 0.5) * 0.6;
    
    // びよんびよん変形係数
    this.scaleX = 1.0;
    this.scaleY = 1.0;
    this.scaleZ = 1.0;
    
    this.mesh.position.set(x, y, z);
    state.scene.add(this.mesh);
  }
  
  // びよんびよん変形発動
  bounce(dir) {
    playSound('bounce', 0.8 + Math.random() * 0.3);
    if (dir === 'y') {
      this.scaleY = 0.48;
      this.scaleX = 1.35;
      this.scaleZ = 1.35;
    } else if (dir === 'x') {
      this.scaleX = 0.48;
      this.scaleY = 1.35;
      this.scaleZ = 1.35;
    } else if (dir === 'z') {
      this.scaleZ = 0.48;
      this.scaleY = 1.35;
      this.scaleX = 1.35;
    }
  }
  
  update() {
    if (this.isHeld) {
      // プレイヤーが持っている時はプレイヤーの頭上に追従
      const p = state.playerPhysics;
      this.x = p.x;
      this.y = p.y + 2.5 + Math.sin(performance.now() * 0.015) * 0.15; // ゆらゆら
      this.z = p.z;
      this.vx = 0;
      this.vy = 0;
      this.vz = 0;
      
      // スケールを少しホールド用に小さくイージング
      this.scaleX += (0.75 - this.scaleX) * 0.15;
      this.scaleY += (0.75 - this.scaleY) * 0.15;
      this.scaleZ += (0.75 - this.scaleZ) * 0.15;
      this.sphere.scale.set(this.scaleX, this.scaleY, this.scaleZ);
      
      this.mesh.position.set(this.x, this.y, this.z);
      return;
    }
    
    // 物理移動
    this.vy += state.gravity;
    this.x += this.vx;
    this.y += this.vy;
    this.z += this.vz;
    
    // アリーナ境界衝突判定
    const w = state.arenaWidth / 2 - this.radius;
    const d = state.arenaDepth / 2 - this.radius;
    const ceil = state.arenaHeight - this.radius;
    const floor = this.radius;
    
    // 床
    if (this.y < floor) {
      this.y = floor;
      this.vy = -this.vy * 0.94; // 高反発
      this.vx *= 0.98;
      this.vz *= 0.98;
      if (Math.abs(this.vy) > 0.04) this.bounce('y');
    }
    // 天井
    if (this.y > ceil) {
      this.y = ceil;
      this.vy = -this.vy * 0.94;
      if (Math.abs(this.vy) > 0.04) this.bounce('y');
    }
    // 壁 X
    if (this.x < -w) {
      this.x = -w;
      this.vx = -this.vx * 0.94;
      if (Math.abs(this.vx) > 0.04) this.bounce('x');
    }
    if (this.x > w) {
      this.x = w;
      this.vx = -this.vx * 0.94;
      if (Math.abs(this.vx) > 0.04) this.bounce('x');
    }
    // 壁 Z
    if (this.z < -d) {
      this.z = -d;
      this.vz = -this.vz * 0.94;
      if (Math.abs(this.vz) > 0.04) this.bounce('z');
    }
    if (this.z > d) {
      this.z = d;
      this.vz = -this.vz * 0.94;
      if (Math.abs(this.vz) > 0.04) this.bounce('z');
    }
    
    // 投げられた時の速度減衰チェック (遅くなったら投げフラグを消す)
    if (this.isThrown && Math.hypot(this.vx, this.vz) < 0.2) {
      this.isThrown = false;
    }
    
    // びよんびよん復元イージング (スケールを1.0に戻す)
    this.scaleX += (1.0 - this.scaleX) * 0.12;
    this.scaleY += (1.0 - this.scaleY) * 0.12;
    this.scaleZ += (1.0 - this.scaleZ) * 0.12;
    
    this.sphere.scale.set(this.scaleX, this.scaleY, this.scaleZ);
    this.mesh.position.set(this.x, this.y, this.z);
    
    // バウンド時の火花
    if ((this.scaleX < 0.75 || this.scaleY < 0.75 || this.scaleZ < 0.75) && Math.random() < 0.3) {
      const sp = new GameParticle(this.x, this.y - this.radius * 0.8, this.z, this.color, 0.2);
      state.scene.add(sp);
      state.particles.push(sp);
    }
  }
}

// --- Jelly Monster (ぷにぷにターゲットのモンスター) ---
class JellyMonster {
  constructor(x, z, size = 1.8) {
    this.size = size;
    this.mesh = new THREE.Group();
    
    // 半透明のぷにぷにドームボディ
    const geo = new THREE.CylinderGeometry(size * 0.8, size, size, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x80ed99, // メロングリーン
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85
    });
    this.body = new THREE.Mesh(geo, mat);
    this.body.position.y = size / 2;
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.mesh.add(this.body);
    
    // 大きな目玉
    const eyeGeo = new THREE.SphereGeometry(0.35, 12, 12);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.5, size * 0.7, size * 0.8);
    const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), pupilMat);
    pupilL.position.set(-0.5, size * 0.7, size * 0.8 + 0.25);
    this.mesh.add(eyeL);
    this.mesh.add(pupilL);
    
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.5, size * 0.7, size * 0.8);
    const pupilR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), pupilMat);
    pupilR.position.set(0.5, size * 0.7, size * 0.8 + 0.25);
    this.mesh.add(eyeR);
    this.mesh.add(pupilR);
    
    this.x = x;
    this.y = 0; // 地面直上
    this.z = z;
    this.angle = Math.random() * Math.PI * 2;
    this.speed = 0.05 + Math.random() * 0.04;
    
    this.mesh.position.set(x, this.y, z);
    state.scene.add(this.mesh);
  }
  
  update(px, pz) {
    // プレイヤーの方向にじわじわ歩く
    const dx = px - this.x;
    const dz = pz - this.z;
    const dist = Math.hypot(dx, dz);
    
    if (dist > 1.0) {
      this.angle = Math.atan2(dx, dz);
      this.x += Math.sin(this.angle) * this.speed;
      this.z += Math.cos(this.angle) * this.speed;
    }
    
    // ぷにぷに歩行アニメーション (縦揺れ)
    this.body.scale.y = 1.0 + Math.sin(performance.now() * 0.02) * 0.12;
    this.body.scale.x = 1.0 - Math.sin(performance.now() * 0.02) * 0.06;
    this.body.scale.z = 1.0 - Math.sin(performance.now() * 0.02) * 0.06;
    
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.angle;
  }
}

// --- Player (トイロボット型の人) ---
function buildPlayer() {
  state.player = new THREE.Group();
  
  // 1. 胴体
  const bodyGeo = new THREE.BoxGeometry(1.6, 1.8, 1.2);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 1.8;
  body.castShadow = true;
  body.receiveShadow = true;
  state.player.add(body);
  
  // 2. 頭 (丸いドーム)
  const headGeo = new THREE.SphereGeometry(0.7, 16, 16);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfffcf2, roughness: 0.3 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 3.0;
  head.castShadow = true;
  state.player.add(head);
  
  // 3. 目 (ゴーグル風)
  const goggleGeo = new THREE.BoxGeometry(1.0, 0.3, 0.2);
  const goggleMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  const goggles = new THREE.Mesh(goggleGeo, goggleMat);
  goggles.position.set(0, 3.0, 0.6);
  state.player.add(goggles);
  
  // 4. 足 (2本)
  const legGeo = new THREE.CylinderGeometry(0.2, 0.2, 1.0, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x4a5568 });
  
  const legL = new THREE.Mesh(legGeo, legMat);
  legL.position.set(-0.45, 0.5, 0);
  legL.castShadow = true;
  state.player.add(legL);
  
  const legR = new THREE.Mesh(legGeo, legMat);
  legR.position.set(0.45, 0.5, 0);
  legR.castShadow = true;
  state.player.add(legR);
  
  state.scene.add(state.player);
}

// --- Setup アリーナ (ビスケット空間) ---
function buildArena() {
  const arenaGroup = new THREE.Group();
  
  // 1. 床 (ビスケットアイボリー)
  const floorGeo = new THREE.BoxGeometry(state.arenaWidth, 1.0, state.arenaDepth);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xfdf8eb, roughness: 0.7 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.5;
  floor.receiveShadow = true;
  arenaGroup.add(floor);
  
  // 2. 周囲の壁 (ビスケットのふち - キャラメル色)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.6 });
  const w = state.arenaWidth;
  const d = state.arenaDepth;
  const h = state.arenaHeight;
  
  // 奥の壁
  const wallB = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.0), wallMat);
  wallB.position.set(0, h / 2, -d / 2 - 1.0);
  wallB.receiveShadow = true;
  arenaGroup.add(wallB);
  
  // 手前の壁
  const wallF = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.0), wallMat);
  wallF.position.set(0, h / 2, d / 2 + 1.0);
  wallF.receiveShadow = true;
  arenaGroup.add(wallF);
  
  // 左の壁
  const wallL = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, d), wallMat);
  wallL.position.set(-w / 2 - 1.0, h / 2, 0);
  wallL.receiveShadow = true;
  arenaGroup.add(wallL);
  
  // 右の壁
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, d), wallMat);
  wallR.position.set(w / 2 + 1.0, h / 2, 0);
  wallR.receiveShadow = true;
  arenaGroup.add(wallR);
  
  // アリーナの格子線 (グリッド模様)
  const gridHelper = new THREE.GridHelper(w, 20, 0xe76f51, 0xe76f51);
  gridHelper.position.y = 0.05;
  arenaGroup.add(gridHelper);
  
  state.scene.add(arenaGroup);
}

// --- Initialize 3D Engine ---
function init3D() {
  const container = document.getElementById('canvas-container');
  container.innerHTML = ''; // 既存をクリア
  
  // 1. Scene
  state.scene = new THREE.Scene();
  state.scene.background = new THREE.Color(0xcaf0f8); // ソーダブルー
  state.scene.fog = new THREE.FogExp2(0xcaf0f8, 0.012);
  
  // 2. Camera
  state.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 500);
  
  // 3. Renderer
  state.renderer = new THREE.WebGLRenderer({ antialias: true });
  state.renderer.setSize(window.innerWidth, window.innerHeight);
  state.renderer.shadowMap.enabled = true;
  state.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(state.renderer.domElement);
  
  // 4. Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
  state.scene.add(ambientLight);
  
  const sunLight = new THREE.DirectionalLight(0xfffcf2, 0.85);
  sunLight.position.set(40, 60, 30);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 200;
  const d = 50;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  state.scene.add(sunLight);
  
  // 5. Build Arena & Player
  buildArena();
  buildPlayer();
  
  // 6. Spawn Bouncy Balls (でっかいびよんびよんボール)
  state.balls = [
    new BouncyBall(-12, 15, -12, 2.2, 0xff4d6d), // いちごレッド
    new BouncyBall(0, 20, 15, 2.8, 0xffe53b),   // レモンイエロー
    new BouncyBall(15, 18, -10, 2.0, 0x8338ec)   // グレープパープル
  ];
  
  // モンスタークリア
  state.monsters = [];
  state.particles = [];
  
  // 初期カメラ位置
  state.camera.position.set(0, 22, 38);
  state.camera.lookAt(new THREE.Vector3(0, 0, 0));
  
  window.addEventListener('resize', onWindowResize);
}

function onWindowResize() {
  if (state.camera && state.renderer) {
    state.camera.aspect = window.innerWidth / window.innerHeight;
    state.camera.updateProjectionMatrix();
    state.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

// --- Spawn Jelly Monsters (定期出現) ---
function spawnMonster() {
  if (state.gameState !== 'playing') return;
  
  // 壁際の外周にランダム配置
  const w = state.arenaWidth / 2 - 4.0;
  const d = state.arenaDepth / 2 - 4.0;
  
  let rx = (Math.random() - 0.5) * w * 2;
  let rz = (Math.random() - 0.5) * d * 2;
  
  // プレイヤーのすぐ側には出さない
  const p = state.playerPhysics;
  while (Math.hypot(rx - p.x, rz - p.z) < 15.0) {
    rx = (Math.random() - 0.5) * w * 2;
    rz = (Math.random() - 0.5) * d * 2;
  }
  
  const monster = new JellyMonster(rx, rz, 1.8 + Math.random() * 0.6);
  state.monsters.push(monster);
  
  // 出現時のココア煙
  for (let i = 0; i < 5; i++) {
    const sp = new GameParticle(rx, 0.5, rz, 0x80ed99, 0.25);
    state.scene.add(sp);
    state.particles.push(sp);
  }
}

// --- Game Engine Physics Updates ---

function updatePlayer() {
  const p = state.playerPhysics;
  const k = state.player;
  if (!k) return;
  
  // 1. スタン状態の処理
  if (p.stunTimer > 0) {
    p.stunTimer--;
    p.speed = 0;
    p.vx *= p.decel;
    p.vz *= p.decel;
    p.x += p.vx;
    p.z += p.vz;
    
    // スピン＆ガタガタ
    k.rotation.y += 0.25;
    k.children[0].scale.y = 1.0 + Math.sin(performance.now() * 0.1) * 0.25;
    
    k.position.set(p.x, 1.0, p.z);
    
    if (p.stunTimer === 0) {
      k.children[0].scale.y = 1.0; // 復元
    }
    
    // スタン時のひよこエフェクト
    if (Math.random() < 0.3) {
      const sp = new GameParticle(p.x, p.y + 3.2, p.z, 0xffd166, 0.18);
      state.scene.add(sp);
      state.particles.push(sp);
    }
    return;
  }
  
  // 2. 移動の物理計算
  let moveX = 0;
  let moveZ = 0;
  
  if (state.keys.forward) moveZ -= 1.0;
  if (state.keys.backward) moveZ += 1.0;
  if (state.keys.left) moveX -= 1.0;
  if (state.keys.right) moveX += 1.0;
  
  // 斜め移動時の速度の正規化
  const len = Math.hypot(moveX, moveZ);
  if (len > 0.01) {
    const dx = moveX / len;
    const dz = moveZ / len;
    
    p.vx += dx * p.accel;
    p.vz += dz * p.accel;
    
    // 進行方向に向ける
    p.angle = Math.atan2(dx, dz);
  } else {
    p.vx *= p.decel;
    p.vz *= p.decel;
  }
  
  // 速度制限
  const speed = Math.hypot(p.vx, p.vz);
  if (speed > p.maxSpeed) {
    p.vx = (p.vx / speed) * p.maxSpeed;
    p.vz = (p.vz / speed) * p.maxSpeed;
  }
  
  p.x += p.vx;
  p.z += p.vz;
  
  // 境界クランプ
  const w = state.arenaWidth / 2 - p.radius;
  const d = state.arenaDepth / 2 - p.radius;
  if (p.x < -w) { p.x = -w; p.vx = 0; }
  if (p.x > w) { p.x = w; p.vx = 0; }
  if (p.z < -d) { p.z = -d; p.vz = 0; }
  if (p.z > d) { p.z = d; p.vz = 0; }
  
  k.position.set(p.x, 1.0, p.z);
  k.rotation.y = p.angle;
  
  // 足の歩行アニメーション
  if (speed > 0.05) {
    k.children[3].rotation.x = Math.sin(performance.now() * 0.012) * 0.5; // 左足
    k.children[4].rotation.x = -Math.sin(performance.now() * 0.012) * 0.5; // 右足
  } else {
    k.children[3].rotation.x = 0;
    k.children[4].rotation.x = 0;
  }
  
  // 3. アクション（ボールのキャッチ / スロー）
  if (p.actionCooldown > 0) p.actionCooldown--;
  
  if (state.keys.action && p.actionCooldown === 0) {
    p.actionCooldown = 15; // 連打防止
    
    if (p.heldBall) {
      // ★ 投げつける！
      const ball = p.heldBall;
      ball.isHeld = false;
      ball.isThrown = true;
      p.heldBall = null;
      
      // プレイヤーの向いている方向に強烈な初速を与える
      ball.vx = Math.sin(p.angle) * 1.5;
      ball.vz = Math.cos(p.angle) * 1.5;
      ball.vy = 0.38; // 少し斜め上
      
      playSound('throw');
      showFloatMessage("アタック！ ☄️", '#ff4d6d');
      
      // 投射スパーク
      for (let i = 0; i < 6; i++) {
        const sp = new GameParticle(ball.x, ball.y, ball.z, ball.color, 0.22);
        state.scene.add(sp);
        state.particles.push(sp);
      }
    } else {
      // ★ キャッチ！
      // 最も近いボールを探す
      let closestBall = null;
      let minDist = Infinity;
      
      state.balls.forEach(ball => {
        const dist = Math.hypot(ball.x - p.x, ball.z - p.z);
        if (dist < minDist) {
          minDist = dist;
          closestBall = ball;
        }
      });
      
      // キャッチ判定範囲内 (プレイヤー半径 + ボール半径 + 余裕分)
      if (closestBall && minDist < p.radius + closestBall.radius + 2.5) {
        p.heldBall = closestBall;
        closestBall.isHeld = true;
        closestBall.isThrown = false;
        
        playSound('catch');
        showFloatMessage("キャッチ！ 🫴", '#38bdf8');
      }
    }
  }
}

function updateCamera() {
  if (!state.player) return;
  const p = state.playerPhysics;
  
  // プレイヤーの背後から追従する三人称カメラ
  const backX = p.x - Math.sin(p.angle) * 15;
  const backZ = p.z - Math.cos(p.angle) * 15;
  
  const targetPos = new THREE.Vector3(backX, 10, backZ);
  state.camera.position.lerp(targetPos, 0.08);
  
  const lookTarget = new THREE.Vector3(p.x, p.y + 1.2, p.z);
  state.camera.lookAt(lookTarget);
}

function checkCollisions() {
  const p = state.playerPhysics;
  const kp = state.player.position;
  
  // 1. ボール vs モンスターの衝突
  state.balls.forEach(ball => {
    if (ball.isHeld) return; // プレイヤーホールド中は無害
    
    state.monsters = state.monsters.filter(monster => {
      const bp = ball.mesh.position;
      const mp = monster.mesh.position;
      // 3D空間での距離
      const dist = bp.distanceTo(new THREE.Vector3(mp.x, mp.y + monster.size/2, mp.z));
      
      if (dist < ball.radius + monster.size) {
        // 撃破！
        playSound('hit', 1.0 + Math.random() * 0.2);
        state.scene.remove(monster.mesh);
        
        // 投げつけたボールでの撃破なら高スコア
        const addScore = ball.isThrown ? 100 : 30;
        state.score += addScore;
        showFloatMessage(`モンスター撃破！ +${addScore} pts`, '#80ed99');
        
        // 撃破時の紙吹雪エフェクト
        for (let i = 0; i < 15; i++) {
          const sp = new GameParticle(mp.x, mp.y + monster.size/2, mp.z, 0x80ed99, 0.24);
          state.scene.add(sp);
          state.particles.push(sp);
        }
        
        // ボールも跳ね返す
        const dx = bp.x - mp.x;
        const dz = bp.z - mp.z;
        const len = Math.hypot(dx, dz) || 1;
        ball.vx = (dx / len) * 0.6;
        ball.vz = (dz / len) * 0.6;
        ball.vy = 0.25;
        ball.bounce('y');
        
        return false; // リストから削除
      }
      return true;
    });
  });
  
  // 2. ボール vs ボール同士の弾き合い
  for (let i = 0; i < state.balls.length; i++) {
    for (let j = i + 1; j < state.balls.length; j++) {
      const bA = state.balls[i];
      const bB = state.balls[j];
      if (bA.isHeld || bB.isHeld) return;
      
      const posA = bA.mesh.position;
      const posB = bB.mesh.position;
      const dist = posA.distanceTo(posB);
      const minDistance = bA.radius + bB.radius;
      
      if (dist < minDistance) {
        // 弾き合い
        const dirX = posA.x - posB.x;
        const dirZ = posA.z - posB.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        const force = 0.25;
        
        bA.vx += (dirX / len) * force;
        bA.vz += (dirZ / len) * force;
        bB.vx -= (dirX / len) * force;
        bB.vz -= (dirZ / len) * force;
        
        bA.bounce('x');
        bB.bounce('z');
      }
    }
  }
  
  // 3. ボール vs プレイヤーの激突 (スタン要素)
  state.balls.forEach(ball => {
    if (ball.isHeld) return;
    
    const bp = ball.mesh.position;
    const dist = kp.distanceTo(bp);
    
    // ボールが十分高速で移動中にプレイヤーと衝突した場合
    const ballSpeed = Math.hypot(ball.vx, ball.vz);
    if (dist < p.radius + ball.radius && ballSpeed > 0.18 && p.stunTimer === 0) {
      p.stunTimer = 60; // 1秒スタン
      playSound('stun');
      showFloatMessage("ぶつかった！ スタン！ 😵💫", '#ffd166');
      
      // 反発でプレイヤーとボールが離れる
      const dx = p.x - ball.x;
      const dz = p.z - ball.z;
      const len = Math.hypot(dx, dz) || 1;
      p.vx = (dx / len) * 0.45;
      p.vz = (dz / len) * 0.45;
      
      // ボールも弾かれる
      ball.vx = -(dx / len) * 0.5;
      ball.vz = -(dz / len) * 0.5;
      ball.bounce('y');
    }
  });
}

function updateParticles() {
  state.particles = state.particles.filter(part => {
    const keep = part.update();
    if (!keep) {
      state.scene.remove(part);
    }
    return keep;
  });
}

// --- Float Message Banner ---
function showFloatMessage(text, color) {
  const container = document.getElementById('float-message');
  container.textContent = text;
  container.style.color = color;
  container.classList.add('show');
  
  // 既存をリセット
  if (state.msgTimeout) clearTimeout(state.msgTimeout);
  state.msgTimeout = setTimeout(() => {
    container.classList.remove('show');
  }, 1600);
}

// --- Game Control ---

function startGame() {
  initAudio();
  init3D();
  setupControls();
  
  state.gameState = 'playing';
  state.score = 0;
  state.time = 60.0;
  state.startTime = performance.now();
  
  // プレイヤー物理リセット
  const p = state.playerPhysics;
  p.x = 0; p.z = 0; p.vx = 0; p.vz = 0; p.angle = 0; p.speed = 0;
  p.heldBall = null; p.actionCooldown = 0; p.stunTimer = 0;
  
  document.getElementById('lobby-screen').classList.remove('active');
  document.getElementById('game-screen').classList.add('active');
  
  updateHUD();
  showFloatMessage("びよんびよんゲーム開始！ ☄️", '#ff4d6d');
  
  // モンスター出現ループ
  if (state.spawnInterval) clearInterval(state.spawnInterval);
  state.spawnInterval = setInterval(spawnMonster, 3200);
  
  animate();
}

function finishGame() {
  state.gameState = 'gameover';
  if (state.spawnInterval) clearInterval(state.spawnInterval);
  
  // ハイスコア更新
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    localStorage.setItem('game4_best_score', state.bestScore);
    document.getElementById('best-score').textContent = state.bestScore;
  }
  
  document.getElementById('result-score').textContent = state.score;
  const msg = document.getElementById('result-message');
  if (state.score >= 1000) {
    msg.innerHTML = `<span style="color: #ff85a2; font-weight: 900;">👑 ボールアタックスペシャリスト！ 👑</span><br>驚異のボールコントロールです！神技！`;
  } else if (state.score >= 500) {
    msg.textContent = '素晴らしいコントロール！ゼリーモンスターをたくさん撃破できました！';
  } else {
    msg.textContent = 'びよんびよん弾むボールをキャッチして、モンスターにうまく投げつけよう！';
  }
  
  document.getElementById('result-dialog').showModal();
}

function quitGame() {
  state.gameState = 'lobby';
  document.getElementById('result-dialog').close();
  document.getElementById('game-screen').classList.remove('active');
  document.getElementById('lobby-screen').classList.add('active');
  
  // リソース破棄
  const container = document.getElementById('canvas-container');
  container.innerHTML = '';
}

function toggleMute() {
  state.muted = !state.muted;
  document.getElementById('mute-btn').textContent = state.muted ? '🔇' : '🔊';
}

function updateHUD() {
  document.getElementById('score-val').textContent = state.score;
  document.getElementById('time-val').textContent = state.time.toFixed(2);
  
  // 残りボール数 (ホールド中以外のフリーなボール数)
  let freeBalls = 0;
  state.balls.forEach(b => { if(!b.isHeld) freeBalls++; });
  document.getElementById('balls-val').textContent = freeBalls;
}

// --- Animation Loop ---
function animate() {
  if (state.gameState !== 'playing') return;
  requestAnimationFrame(animate);
  
  // 1. タイマー更新
  const elapsed = (performance.now() - state.startTime) / 1000;
  state.time = Math.max(0, 60.0 - elapsed);
  
  if (state.time <= 0) {
    finishGame();
    return;
  }
  
  // 2. エンティティ物理更新
  updatePlayer();
  updateCamera();
  
  // ボール物理
  state.balls.forEach(ball => ball.update());
  
  // モンスター物理 (プレイヤーの位置を追う)
  state.monsters.forEach(m => m.update(state.playerPhysics.x, state.playerPhysics.z));
  
  // 衝突判定
  checkCollisions();
  
  // パーティクル
  updateParticles();
  
  // 3. レンダリング
  if (state.renderer && state.scene && state.camera) {
    state.renderer.render(state.scene, state.camera);
  }
  
  updateHUD();
}

// --- Setup Dialogue Event listeners ---
document.getElementById('restart-btn').addEventListener('click', () => {
  document.getElementById('result-dialog').close();
  startGame();
});

document.getElementById('quit-btn').addEventListener('click', () => {
  quitGame();
});

// ハイスコア読み込み
const savedBest = localStorage.getItem('game4_best_score');
if (savedBest) {
  state.bestScore = parseInt(savedBest, 10);
  document.getElementById('best-score').textContent = state.bestScore;
}
