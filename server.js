const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 15000,
  pingTimeout: 25000
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.status(200).send('OK'));

// ==================== GAME CONSTANTS ====================
const WORLD_W = 3200;
const WORLD_H = 720;
const GRAVITY = 290;
const TANK_RADIUS = 14;
const CRATE_RADIUS = 16;
const MAX_PLAYERS = 24;

const TANKS = {
  cannon:  { id: 'cannon',  name: '캐논',     hp: 100, fuel: 110, dmg: 32, blast: 36, windMul: 1.0,  shots: 1, spread: 0, color: '#38bdf8' },
  missile: { id: 'missile', name: '미사일',   hp: 95,  fuel: 95,  dmg: 42, blast: 26, windMul: 0.4,  shots: 1, spread: 0, color: '#f43f5e' },
  multi:   { id: 'multi',   name: '멀티',     hp: 95,  fuel: 105, dmg: 16, blast: 22, windMul: 1.0,  shots: 3, spread: 7, color: '#a855f7' },
  bigfoot: { id: 'bigfoot', name: '빅풋',     hp: 115, fuel: 85,  dmg: 22, blast: 62, windMul: 1.1,  shots: 1, spread: 0, color: '#f59e0b' },
  sniper:  { id: 'sniper',  name: '스나이퍼', hp: 85,  fuel: 160, dmg: 38, blast: 20, windMul: 0.55, shots: 1, spread: 0, color: '#10b981' },
  // 땅 파기 전문: 피해는 작지만 땅을 아주 깊게 판다 (밑이 뚫리면 탱크가 떨어져 탈락)
  driller: { id: 'driller', name: '드릴',     hp: 105, fuel: 100, dmg: 12, blast: 46, dig: 3.2, windMul: 0.9, shots: 1, spread: 0, color: '#eab308' },
  // 유도 미사일: 착탄 지점 근처 적에게 자동으로 꺾여 들어가지만 피해는 작다
  homing:  { id: 'homing',  name: '유도',     hp: 90,  fuel: 110, dmg: 17, blast: 22, windMul: 0.8, shots: 1, spread: 0, homing: true, color: '#22d3ee' }
};
const HOMING_RADIUS = 190;
const HOMING_ACCEL = 1100;

const ITEM_KEYS = ['double', 'powerup', 'heal', 'teleport', 'shield', 'nowind'];
const MAP_IDS = ['meadow', 'cliffs', 'islands', 'volcano'];

const rooms = new Map();

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function makeToken() {
  return crypto.randomBytes(8).toString('hex');
}

function generateTerrain(mapId) {
  const h = new Array(WORLD_W);
  for (let x = 0; x < WORLD_W; x++) {
    const nx = x / WORLD_W;
    let y = 480;
    if (mapId === 'meadow') {
      y = 470 + Math.sin(nx * Math.PI * 6) * 55 + Math.cos(nx * Math.PI * 13) * 24;
    } else if (mapId === 'cliffs') {
      const valley = Math.exp(-Math.pow((nx - 0.5) / 0.18, 2));
      y = 330 + valley * 260 + Math.sin(nx * Math.PI * 20) * 16;
    } else if (mapId === 'islands') {
      let lift = 0;
      [0.1, 0.3, 0.5, 0.7, 0.9].forEach(c => { lift = Math.max(lift, Math.exp(-Math.pow((nx - c) / 0.075, 2))); });
      y = 665 - lift * 290 + Math.sin(nx * Math.PI * 26) * 10;
    } else if (mapId === 'volcano') {
      const peak = Math.exp(-Math.pow((nx - 0.5) / 0.22, 2));
      const crater = Math.exp(-Math.pow((nx - 0.5) / 0.06, 2));
      y = 540 - peak * 270 + crater * 95 + Math.cos(nx * Math.PI * 16) * 14;
    }
    h[x] = Math.round(Math.max(210, Math.min(WORLD_H - 18, y)));
  }
  return h;
}

function getTerrainY(terrain, x) {
  const ix = Math.max(0, Math.min(WORLD_W - 1, Math.round(x)));
  return terrain[ix];
}

function deformTerrain(terrain, cx, cy, radius, digMul = 1) {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(WORLD_W - 1, Math.ceil(cx + radius));
  for (let x = minX; x <= maxX; x++) {
    const dx = x - cx;
    const dy = Math.sqrt(Math.max(0, radius * radius - dx * dx)) * digMul;
    const craterBottom = Math.round(cy + dy);
    if (craterBottom > terrain[x]) {
      terrain[x] = Math.min(WORLD_H + 30, craterBottom);
    }
  }
}

function createRoom(hostName, tankId) {
  const code = makeRoomCode();
  const token = makeToken();
  const player = {
    token,
    socketId: null,
    name: (hostName || '교사').slice(0, 14),
    tankId: TANKS[tankId] ? tankId : 'cannon',
    team: 0,
    ready: false,
    connected: true,
    // In-game fields
    x: 200,
    y: 400,
    hp: 100,
    maxHp: 100,
    fuel: 100,
    angle: 45,
    power: 55,
    alive: true,
    locked: false,
    items: [],
    activeItem: null,
    shieldActive: false,
    kills: 0,
    teamKills: 0
  };

  const room = {
    code,
    creatorToken: token,
    hostToken: token,
    settings: {
      mode: 'team',      // 'team' | 'ffa'
      teamCount: 2,      // 2 | 4
      mapId: 'meadow',
      turnTime: 20       // default 20s
    },
    status: 'lobby',     // 'lobby' | 'aiming' | 'firing' | 'gameover'
    round: 0,
    wind: 0,
    aimDeadline: 0,
    playbackSpeed: 1,
    terrain: [],
    crates: [],
    players: new Map([[token, player]]),
    aimTimeout: null,
    replayTimeout: null,
    cleanupTimeout: null
  };

  rooms.set(code, room);
  return { room, player };
}

function serializeLobby(room) {
  return {
    code: room.code,
    creatorToken: room.creatorToken,
    hostToken: room.hostToken,
    settings: room.settings,
    status: room.status,
    players: Array.from(room.players.values()).map(p => ({
      token: p.token,
      name: p.name,
      tankId: p.tankId,
      team: p.team,
      ready: p.ready,
      connected: p.connected,
      isBot: !!p.isBot,
      botLevel: p.botLevel || null
    }))
  };
}

function serializeGameState(room) {
  return {
    code: room.code,
    creatorToken: room.creatorToken,
    hostToken: room.hostToken,
    settings: room.settings,
    status: room.status,
    round: room.round,
    wind: room.wind,
    aimRemainingMs: Math.max(0, room.aimDeadline - Date.now()),
    playbackSpeed: room.playbackSpeed,
    terrain: room.terrain,
    crates: room.crates,
    players: Array.from(room.players.values()).map(p => ({
      token: p.token,
      name: p.name,
      tankId: p.tankId,
      team: p.team,
      connected: p.connected,
      x: p.x,
      y: p.y,
      hp: p.hp,
      maxHp: p.maxHp,
      fuel: p.fuel,
      angle: p.angle,
      power: p.power,
      alive: p.alive,
      locked: p.locked,
      items: p.items,
      activeItem: p.activeItem,
      shieldActive: p.shieldActive,
      kills: p.kills,
      teamKills: p.teamKills
    }))
  };
}

function broadcastLobby(room) {
  io.to(room.code).emit('lobby:update', serializeLobby(room));
}

function spawnCrates(room, count) {
  for (let i = 0; i < count; i++) {
    const cx = Math.round(120 + Math.random() * (WORLD_W - 240));
    const itemId = ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
    const gy = getTerrainY(room.terrain, cx) - CRATE_RADIUS;
    room.crates.push({
      id: 'cr_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      x: cx,
      y: gy,
      itemId
    });
  }
}

// ==================== 컴퓨터 플레이어(연습용) ====================
const BOT_LEVELS = {
  easy:   { name: '쉬움',   angleErr: 7,   powerErr: 11 },
  normal: { name: '보통',   angleErr: 3,   powerErr: 5 },
  hard:   { name: '어려움', angleErr: 0.8, powerErr: 1.6 }
};

function createBot(room, level) {
  const lv = BOT_LEVELS[level] ? level : 'normal';
  const n = Array.from(room.players.values()).filter(p => p.isBot).length + 1;
  const ids = Object.keys(TANKS);
  const tankId = ids[Math.floor(Math.random() * ids.length)];
  const teamCounts = new Array(room.settings.teamCount).fill(0);
  for (const p of room.players.values()) teamCounts[p.team % room.settings.teamCount]++;
  const team = teamCounts.indexOf(Math.min(...teamCounts));
  const token = 'bot_' + makeToken();
  const bot = {
    token, socketId: null, name: `🤖컴퓨터${n}`, tankId, team,
    ready: true, connected: true, isBot: true, botLevel: lv,
    x: 200, y: 400, hp: 100, maxHp: 100, fuel: 100, angle: 45, power: 55,
    alive: true, locked: false, items: [], activeItem: null, shieldActive: false, kills: 0, teamKills: 0
  };
  room.players.set(token, bot);
  return bot;
}

// 포탄이 떨어질 x 위치 계산 (피해·지형 변화 없이 궤적만)
function botLandingX(room, bot, angleDeg, power) {
  const spec = TANKS[bot.tankId];
  const rad = (angleDeg * Math.PI) / 180;
  const speed = 175 + power * 5.6;
  let x = bot.x + Math.cos(rad) * 18, y = bot.y - Math.sin(rad) * 18;
  let vx = Math.cos(rad) * speed, vy = -Math.sin(rad) * speed;
  const dt = 0.025;
  for (let i = 0; i < 450; i++) {
    vx += room.wind * spec.windMul * dt;
    vy += GRAVITY * dt;
    x += vx * dt; y += vy * dt;
    if (x < -50 || x > WORLD_W + 50) return x;
    if (y >= getTerrainY(room.terrain, Math.max(0, Math.min(WORLD_W - 1, Math.round(x))))) return x;
  }
  return x;
}

function botAimAndLock(room, bot) {
  if (room.status !== 'aiming' || !bot.alive || bot.locked || !room.players.has(bot.token)) return;
  const enemies = Array.from(room.players.values()).filter(t =>
    t.alive && t.token !== bot.token && !(room.settings.mode === 'team' && t.team === bot.team));
  if (enemies.length) {
    // 가까운 적 위주로, 가끔은 다른 적도 노림
    enemies.sort((a, b) => Math.abs(a.x - bot.x) - Math.abs(b.x - bot.x));
    const target = enemies[Math.random() < 0.7 ? 0 : Math.floor(Math.random() * Math.min(3, enemies.length))];
    const dir = target.x >= bot.x ? 1 : -1;
    let best = { err: Infinity, angle: 45, power: 55 };
    for (let a = 25; a <= 75; a += 5) {
      const ang = dir > 0 ? a : 180 - a;
      for (let pw = 10; pw <= 100; pw += 2) {
        const err = Math.abs(botLandingX(room, bot, ang, pw) - target.x);
        if (err < best.err) best = { err, angle: ang, power: pw };
      }
    }
    const lv = BOT_LEVELS[bot.botLevel] || BOT_LEVELS.normal;
    const rnd = () => (Math.random() * 2 - 1);
    bot.angle = Math.max(0, Math.min(180, Math.round(best.angle + rnd() * lv.angleErr)));
    bot.power = Math.max(10, Math.min(100, Math.round(best.power + rnd() * lv.powerErr)));
  }
  bot.locked = true;
  io.to(room.code).emit('player:locked', { token: bot.token });
  checkAllLocked(room);
}

function scheduleBotAiming(room) {
  const turnMs = room.settings.turnTime * 1000;
  for (const p of room.players.values()) {
    if (!p.isBot || !p.alive) continue;
    const delay = Math.min(turnMs - 1500, 1500 + Math.random() * 4000);
    setTimeout(() => botAimAndLock(room, p), Math.max(500, delay));
  }
}

function startAimingPhase(room) {
  if (room.aimTimeout) clearTimeout(room.aimTimeout);
  if (room.replayTimeout) clearTimeout(room.replayTimeout);

  room.status = 'aiming';
  room.round += 1;
  room.wind = Math.round(Math.random() * 70 - 35);
  room.aimDeadline = Date.now() + room.settings.turnTime * 1000;

  for (const p of room.players.values()) {
    if (!p.alive) continue;
    const spec = TANKS[p.tankId];
    p.fuel = spec.fuel;
    p.locked = !p.connected; // Disconnected players auto-pass so class doesn't stall
    p.activeItem = null;
    p.shieldActive = false;
  }

  // Drop supply crates (start with 0 items, obtain only by moving to crates)
  if (room.crates.length < 4) {
    spawnCrates(room, room.round === 1 ? 3 : 2);
  }

  io.to(room.code).emit('round:aiming', serializeGameState(room));
  scheduleBotAiming(room);

  room.aimTimeout = setTimeout(() => {
    if (room.status === 'aiming') resolveFiringPhase(room);
  }, room.settings.turnTime * 1000 + 250);
}

function checkAllLocked(room) {
  if (room.status !== 'aiming') return;
  const aliveConnected = Array.from(room.players.values()).filter(p => p.alive && p.connected);
  if (aliveConnected.length === 0) return;
  if (aliveConnected.every(p => p.locked)) {
    if (room.aimTimeout) clearTimeout(room.aimTimeout);
    resolveFiringPhase(room);
  }
}

function simulateProjectile(room, shooter, vx, vy, windMul, dmgBase, blast, isTeleport, color, opts = {}) {
  const digMul = opts.dig || 1;
  const homing = !!opts.homing && !isTeleport;
  let homingTarget = null;
  const path = homing ? [] : null;
  const rad = (shooter.angle * Math.PI) / 180;
  let x = shooter.x + Math.cos(rad) * 18;
  let y = shooter.y - Math.sin(rad) * 18;
  const startX = x;
  const startY = y;
  const dt = 0.025;
  let hit = false;
  let steps = 0;

  while (steps < 450) {
    steps++;
    vx += room.wind * windMul * dt;
    vy += GRAVITY * dt;
    if (homing && vy > 0) {
      // 내려오는 중에 가까운 적을 찾아 그쪽으로 꺾음
      if (!homingTarget || !homingTarget.alive) {
        let best = null, bestD = HOMING_RADIUS;
        for (const t of room.players.values()) {
          if (!t.alive || t.token === shooter.token) continue;
          if (room.settings.mode === 'team' && t.team === shooter.team) continue;
          const d = Math.hypot(t.x - x, t.y - y);
          if (d < bestD) { bestD = d; best = t; }
        }
        homingTarget = best;
      }
      if (homingTarget) {
        const dx = homingTarget.x - x, dy = homingTarget.y - y;
        const d = Math.max(1, Math.hypot(dx, dy));
        vx += (dx / d) * HOMING_ACCEL * dt;
        vy += (dy / d) * HOMING_ACCEL * dt - GRAVITY * dt * 0.7;
        const sp = Math.hypot(vx, vy);
        const maxSp = 520;
        if (sp > maxSp) { vx *= maxSp / sp; vy *= maxSp / sp; }
      }
    }
    x += vx * dt;
    y += vy * dt;
    if (path && steps % 2 === 0) path.push([Math.round(x), Math.round(y)]);

    if (x < -50 || x > WORLD_W + 50 || y > WORLD_H + 50) {
      break;
    }

    if (y >= getTerrainY(room.terrain, x)) {
      hit = true;
      break;
    }

    for (const t of room.players.values()) {
      if (!t.alive || t.token === shooter.token) continue;
      if (Math.hypot(t.x - x, t.y - y) <= TANK_RADIUS + 4) {
        hit = true;
        break;
      }
    }
    if (hit) break;
  }

  const result = {
    startX: Math.round(startX),
    startY: Math.round(startY),
    vx: Number((vx - room.wind * windMul * dt * steps).toFixed(2)), // initial vx restored below
    vy: 0,
    windMul,
    blast,
    isTeleport,
    color,
    hit,
    impactX: Math.round(x),
    impactY: Math.round(y),
    hits: [],
    drops: [],
    teleportPos: null,
    flightSec: steps * dt,
    dig: digMul,
    path,
    homed: !!homingTarget
  };
  if (path) path.push([Math.round(x), Math.round(y)]);

  if (!hit) return result;

  if (isTeleport) {
    if (shooter.alive) {
      shooter.x = Math.max(25, Math.min(WORLD_W - 25, Math.round(x)));
      shooter.y = getTerrainY(room.terrain, shooter.x) - TANK_RADIUS;
      result.teleportPos = { x: shooter.x, y: shooter.y };
    }
    return result;
  }

  deformTerrain(room.terrain, x, y, blast, digMul);

  for (const t of room.players.values()) {
    if (!t.alive) continue;
    const dist = Math.hypot(t.x - x, t.y - y);
    if (dist <= blast + TANK_RADIUS) {
      const falloff = 1 - (dist / (blast + TANK_RADIUS + 10)) * 0.65;
      let dmg = Math.max(5, Math.round(dmgBase * falloff));
      if (t.shieldActive) dmg = Math.round(dmg * 0.5);

      t.hp = Math.max(0, t.hp - dmg);
      const isFriendly = (
        room.settings.mode === 'team' &&
        t.token !== shooter.token &&
        t.team === shooter.team
      );

      let reflectDmg = 0;
      let shooterDied = false;
      if (isFriendly && shooter.alive) {
        reflectDmg = dmg * 2;
        shooter.hp = Math.max(0, shooter.hp - reflectDmg);
        shooter.teamKills += 1;
        if (shooter.hp <= 0) {
          shooter.alive = false;
          shooterDied = true;
        }
      }

      let died = false;
      if (t.hp <= 0) {
        t.alive = false;
        died = true;
        if (t.token !== shooter.token && !isFriendly) {
          shooter.kills += 1;
        }
      }

      result.hits.push({
        targetToken: t.token,
        targetName: t.name,
        dmg,
        hpAfter: t.hp,
        died,
        isFriendly,
        reflectDmg,
        shooterHpAfter: shooter.hp,
        shooterDied
      });
    }
  }

  // Apply gravity drop & fall-off death after crater
  for (const t of room.players.values()) {
    if (!t.alive) continue;
    const groundY = getTerrainY(room.terrain, t.x) - TANK_RADIUS;
    if (groundY > WORLD_H - 12) {
      t.hp = 0;
      t.alive = false;
      result.drops.push({ token: t.token, y: WORLD_H + 20, fellOut: true });
    } else if (groundY !== t.y) {
      t.y = groundY;
      result.drops.push({ token: t.token, y: t.y, fellOut: false });
    }
  }

  // Update crates resting heights
  room.crates.forEach(c => {
    c.y = getTerrainY(room.terrain, c.x) - CRATE_RADIUS;
  });

  return result;
}

function checkWinner(room) {
  const alive = Array.from(room.players.values()).filter(p => p.alive);
  if (room.settings.mode === 'ffa') {
    if (alive.length <= 1) {
      return alive[0] ? `${alive[0].name} 최후의 생존자 승리!` : '전원 탈락 · 무승부';
    }
  } else {
    const teams = [...new Set(alive.map(p => p.team))];
    const teamNames = ['레드팀', '블루팀', '그린팀', '옐로우팀'];
    if (teams.length <= 1) {
      return teams.length === 1 ? `${teamNames[teams[0]]} 승리!` : '전원 탈락 · 무승부';
    }
  }
  return null;
}

function resolveFiringPhase(room) {
  if (room.aimTimeout) clearTimeout(room.aimTimeout);
  room.status = 'firing';

  // Shuffle alive connected shooters for fair sequential order
  const queue = Array.from(room.players.values()).filter(p => p.alive && p.connected);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }

  const shots = [];
  for (const shooter of queue) {
    if (!shooter.alive) continue; // Killed by an earlier shot in the same round!

    const spec = TANKS[shooter.tankId];
    const item = shooter.activeItem;
    const isTeleport = item === 'teleport';
    const isDouble = item === 'double';
    const isPowerup = item === 'powerup';
    const isNoWind = item === 'nowind';

    const rad = (shooter.angle * Math.PI) / 180;
    const speed = 175 + shooter.power * 5.6;
    const volleys = isDouble && !isTeleport ? 2 : 1;
    const count = isTeleport ? 1 : spec.shots;
    const projectiles = [];

    for (let v = 0; v < volleys; v++) {
      for (let s = 0; s < count; s++) {
        const offsetDeg = count > 1 ? (s - (count - 1) / 2) * spec.spread : 0;
        const a = rad + (offsetDeg * Math.PI) / 180;
        const vMul = v === 1 ? 0.94 : 1.0;
        const initVx = Math.cos(a) * speed * vMul;
        const initVy = -Math.sin(a) * speed * vMul;
        const color = isTeleport ? '#22d3ee' : (isPowerup ? '#f97316' : spec.color);
        const sim = simulateProjectile(
          room,
          shooter,
          initVx,
          initVy,
          isNoWind ? 0 : spec.windMul,
          Math.round(spec.dmg * (isPowerup ? 1.35 : 1.0)),
          spec.blast,
          isTeleport,
          color,
          { dig: spec.dig || 1, homing: !!spec.homing }
        );
        sim.vx = Number(initVx.toFixed(2));
        sim.vy = Number(initVy.toFixed(2));
        projectiles.push(sim);
      }
    }

    shots.push({
      shooterToken: shooter.token,
      shooterName: shooter.name,
      team: shooter.team,
      tankId: shooter.tankId,
      angle: shooter.angle,
      power: shooter.power,
      activeItem: item,
      projectiles
    });

    if (checkWinner(room)) break;
  }

  const winnerTitle = checkWinner(room);
  io.to(room.code).emit('round:resolve', {
    round: room.round,
    wind: room.wind,
    playbackSpeed: room.playbackSpeed,
    shots,
    winnerTitle,
    finalState: serializeGameState(room)
  });

  // 실제 포탄 비행시간을 더해 재생 시간을 계산 (학생 화면에서 마지막 순서까지 다 보이도록)
  // 한 발당: 가장 오래 나는 포탄 비행시간 + 다음 발사 전 대기 0.6초 + 여유 0.5초 (1배속 기준)
  room.replayWorkSec = shots.reduce((sum, sh) => {
    const flight = sh.projectiles.reduce((m, pr) => Math.max(m, pr.flightSec || 0), 0);
    return sum + flight + 1.1;
  }, 0);
  room.replayProgressSec = 0;
  room.replayLastTick = Date.now();
  room.replayWinnerTitle = winnerTitle;
  scheduleReplayAdvance(room);
}

function scheduleReplayAdvance(room) {
  if (room.replayTimeout) clearTimeout(room.replayTimeout);
  const remainSec = Math.max(0, room.replayWorkSec - room.replayProgressSec);
  const ms = Math.max(3500, Math.round((remainSec / room.playbackSpeed) * 1000) + 3000);
  room.replayTimeout = setTimeout(() => {
    advanceAfterReplay(room, room.replayWinnerTitle);
  }, ms);
}

function advanceAfterReplay(room, winnerTitle) {
  if (room.replayTimeout) clearTimeout(room.replayTimeout);
  if (room.status !== 'firing') return;

  const win = winnerTitle || checkWinner(room);
  if (win) {
    room.status = 'gameover';
    io.to(room.code).emit('game:over', {
      winnerTitle: win,
      state: serializeGameState(room)
    });
  } else {
    startAimingPhase(room);
  }
}

function scheduleCleanupIfEmpty(room) {
  const anyConnected = Array.from(room.players.values()).some(p => p.connected && !p.isBot);
  if (anyConnected) {
    if (room.cleanupTimeout) {
      clearTimeout(room.cleanupTimeout);
      room.cleanupTimeout = null;
    }
    return;
  }
  if (!room.cleanupTimeout) {
    room.cleanupTimeout = setTimeout(() => {
      const stillAny = Array.from(room.players.values()).some(p => p.connected && !p.isBot);
      if (!stillAny) {
        if (room.aimTimeout) clearTimeout(room.aimTimeout);
        if (room.replayTimeout) clearTimeout(room.replayTimeout);
        rooms.delete(room.code);
      }
    }, 10 * 60 * 1000);
  }
}

// ==================== SOCKET.IO HANDLERS ====================
io.on('connection', (socket) => {
  let currentRoomCode = null;
  let currentToken = null;

  function getCtx() {
    if (!currentRoomCode || !currentToken) return null;
    const room = rooms.get(currentRoomCode);
    if (!room) return null;
    const player = room.players.get(currentToken);
    if (!player) return null;
    return { room, player };
  }

  socket.on('room:create', ({ name, tankId }, cb) => {
    const { room, player } = createRoom(name, tankId);
    player.socketId = socket.id;
    currentRoomCode = room.code;
    currentToken = player.token;
    socket.join(room.code);
    cb && cb({ ok: true, token: player.token, roomCode: room.code, lobby: serializeLobby(room) });
  });

  socket.on('room:join', ({ roomCode, name, tankId }, cb) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: '존재하지 않는 방 코드입니다.' });
    if (room.status !== 'lobby') return cb && cb({ ok: false, error: '이미 게임이 진행 중입니다. 재접속 버튼을 이용해 주세요.' });
    if (room.players.size >= MAX_PLAYERS) return cb && cb({ ok: false, error: '방 인원이 가득 찼습니다.' });

    const token = makeToken();
    const idx = room.players.size;
    const player = {
      token,
      socketId: socket.id,
      name: (name || `학생${idx}`).slice(0, 14),
      tankId: TANKS[tankId] ? tankId : 'cannon',
      team: idx % room.settings.teamCount,
      ready: false,
      connected: true,
      x: 200,
      y: 400,
      hp: 100,
      maxHp: 100,
      fuel: 100,
      angle: 45,
      power: 55,
      alive: true,
      locked: false,
      items: [],
      activeItem: null,
      shieldActive: false,
      kills: 0,
      teamKills: 0
    };
    room.players.set(token, player);
    currentRoomCode = room.code;
    currentToken = token;
    socket.join(room.code);
    scheduleCleanupIfEmpty(room);

    cb && cb({ ok: true, token, roomCode: room.code, lobby: serializeLobby(room) });
    broadcastLobby(room);
  });

  // Reconnect mid-game or lobby
  socket.on('room:rejoin', ({ roomCode, token }, cb) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: '방이 이미 종료되었습니다.' });
    const player = room.players.get(token);
    if (!player) return cb && cb({ ok: false, error: '기존 참가 기록을 찾을 수 없습니다.' });

    player.socketId = socket.id;
    player.connected = true;
    currentRoomCode = room.code;
    currentToken = token;
    socket.join(room.code);
    scheduleCleanupIfEmpty(room);

    if (room.status === 'lobby') {
      cb && cb({ ok: true, status: 'lobby', token, roomCode: room.code, lobby: serializeLobby(room) });
      broadcastLobby(room);
    } else {
      cb && cb({ ok: true, status: room.status, token, roomCode: room.code, state: serializeGameState(room) });
      io.to(room.code).emit('player:connection', { token, name: player.name, connected: true });
    }
  });

  socket.on('room:updateSettings', (patch) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'lobby') return;
    if (ctx.room.hostToken !== ctx.player.token) return;

    const s = ctx.room.settings;
    if (patch.mode === 'team' || patch.mode === 'ffa') s.mode = patch.mode;
    if (patch.teamCount === 2 || patch.teamCount === 4) {
      s.teamCount = patch.teamCount;
      let i = 0;
      for (const p of ctx.room.players.values()) {
        p.team = i++ % s.teamCount;
      }
    }
    if (MAP_IDS.includes(patch.mapId)) s.mapId = patch.mapId;
    if ([15, 20, 30].includes(Number(patch.turnTime))) s.turnTime = Number(patch.turnTime);
    broadcastLobby(ctx.room);
  });

  socket.on('player:selectTank', ({ tankId }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'lobby' || !TANKS[tankId]) return;
    ctx.player.tankId = tankId;
    broadcastLobby(ctx.room);
  });

  socket.on('player:switchTeam', ({ team }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'lobby') return;
    const t = Number(team);
    if (t >= 0 && t < ctx.room.settings.teamCount) {
      ctx.player.team = t;
      broadcastLobby(ctx.room);
    }
  });

  socket.on('player:toggleReady', () => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'lobby') return;
    ctx.player.ready = !ctx.player.ready;
    broadcastLobby(ctx.room);
  });

  socket.on('room:transferHost', ({ targetToken }) => {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.room.hostToken !== ctx.player.token) return;
    const tgt = ctx.room.players.get(targetToken);
    if (!tgt || tgt.isBot) return;
    ctx.room.hostToken = targetToken;
    broadcastLobby(ctx.room);
  });

  // 방장이 컴퓨터 플레이어 추가 (연습용)
  socket.on('room:addBot', ({ level, count } = {}, cb) => {
    const ctx = getCtx();
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.hostToken !== player.token) return cb && cb({ ok: false, error: '방장만 컴퓨터를 추가할 수 있습니다.' });
    if (room.status !== 'lobby') return cb && cb({ ok: false, error: '대기실에서만 추가할 수 있습니다.' });
    const n = Math.max(1, Math.min(10, Number(count) || 1));
    let added = 0;
    for (let i = 0; i < n && room.players.size < MAX_PLAYERS; i++) { createBot(room, level); added++; }
    if (!added) return cb && cb({ ok: false, error: '방 인원이 가득 찼습니다.' });
    broadcastLobby(room);
    cb && cb({ ok: true, added });
  });

  // 방장이 대기실에서 학생을 강퇴
  socket.on('room:kick', ({ targetToken }, cb) => {
    const ctx = getCtx();
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.hostToken !== player.token) return cb && cb({ ok: false, error: '방장만 강퇴할 수 있습니다.' });
    if (room.status !== 'lobby') return cb && cb({ ok: false, error: '대기실에서만 강퇴할 수 있습니다.' });
    if (targetToken === player.token) return cb && cb({ ok: false, error: '자기 자신은 강퇴할 수 없습니다.' });
    if (targetToken === room.creatorToken) return cb && cb({ ok: false, error: '방을 만든 사람은 강퇴할 수 없습니다.' });
    const target = room.players.get(targetToken);
    if (!target) return cb && cb({ ok: false, error: '이미 나간 참가자입니다.' });
    room.players.delete(targetToken);
    if (target.socketId) {
      const s = io.sockets.sockets.get(target.socketId);
      if (s) {
        s.emit('room:kicked', { roomCode: room.code });
        s.leave(room.code);
      }
    }
    broadcastLobby(room);
    cb && cb({ ok: true, name: target.name });
  });

  socket.on('room:reclaimHost', () => {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.room.creatorToken !== ctx.player.token) return;
    ctx.room.hostToken = ctx.player.token;
    broadcastLobby(ctx.room);
  });

  socket.on('game:start', (_data, cb) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'lobby') return;
    const { room, player } = ctx;
    if (room.hostToken !== player.token) return cb && cb({ ok: false, error: '방장만 시작할 수 있습니다.' });

    const connectedPlayers = Array.from(room.players.values()).filter(p => p.connected);
    if (connectedPlayers.length < 2) {
      return cb && cb({ ok: false, error: '최소 2명 이상 접속해야 게임을 시작할 수 있습니다.' });
    }
    if (room.settings.mode === 'team') {
      const unready = connectedPlayers.filter(p => !p.ready);
      if (unready.length > 0) {
        return cb && cb({ ok: false, error: `팀전은 접속자 전원 Ready가 필요합니다 (${unready.length}명 대기 중).` });
      }
    }

    // Initialize game world
    room.terrain = generateTerrain(room.settings.mapId);
    room.crates = [];
    room.round = 0;

    const list = Array.from(room.players.values());
    const margin = 90;
    list.forEach((p, idx) => {
      const spec = TANKS[p.tankId];
      let sx;
      if (room.settings.mode === 'team' && room.settings.teamCount === 2) {
        const half = (WORLD_W - margin * 2) * 0.42;
        const perTeam = Math.max(1, Math.ceil(list.length / 2));
        const tIdx = Math.floor(idx / 2);
        const frac = perTeam > 1 ? tIdx / (perTeam - 1) : 0.5;
        sx = p.team === 0 ? margin + frac * half : WORLD_W - margin - frac * half;
      } else {
        sx = margin + (idx / Math.max(1, list.length - 1)) * (WORLD_W - margin * 2);
      }
      sx = Math.round(Math.max(40, Math.min(WORLD_W - 40, sx)));
      p.x = sx;
      p.y = getTerrainY(room.terrain, sx) - TANK_RADIUS;
      p.hp = spec.hp;
      p.maxHp = spec.hp;
      p.fuel = spec.fuel;
      p.angle = sx < WORLD_W / 2 ? 45 : 135;
      p.power = 55;
      p.alive = true;
      p.locked = false;
      p.items = []; // Start with ZERO items!
      p.activeItem = null;
      p.shieldActive = false;
      p.kills = 0;
      p.teamKills = 0;
    });

    cb && cb({ ok: true });
    startAimingPhase(room);
  });

  socket.on('player:move', ({ x, angle, fuel, power }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'aiming') return;
    const { room, player } = ctx;
    if (!player.alive || player.locked) return;

    const nx = Math.max(24, Math.min(WORLD_W - 24, Number(x)));
    if (Math.abs(nx - player.x) > 120) return; // basic anti-teleport guard
    player.x = Math.round(nx);
    player.y = getTerrainY(room.terrain, player.x) - TANK_RADIUS;
    if (Number.isFinite(Number(angle))) player.angle = Math.max(0, Math.min(180, Math.round(Number(angle))));
    if (Number.isFinite(Number(power))) player.power = Math.max(10, Math.min(100, Math.round(Number(power))));
    if (Number.isFinite(Number(fuel))) player.fuel = Math.max(0, Math.min(TANKS[player.tankId].fuel, Number(fuel)));

    // Authoritative crate pickup
    if (player.items.length < 4) {
      for (let i = room.crates.length - 1; i >= 0; i--) {
        const c = room.crates[i];
        if (Math.hypot(player.x - c.x, player.y - c.y) <= TANK_RADIUS + CRATE_RADIUS + 10) {
          player.items.push(c.itemId);
          room.crates.splice(i, 1);
          io.to(room.code).emit('crate:picked', {
            crateId: c.id,
            token: player.token,
            name: player.name,
            itemId: c.itemId,
            items: player.items
          });
          if (player.items.length >= 4) break;
        }
      }
    }

    socket.to(room.code).emit('player:moved', {
      token: player.token,
      x: player.x,
      y: player.y,
      angle: player.angle
    });
  });

  socket.on('player:useItem', ({ slotIdx }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'aiming') return;
    const { room, player } = ctx;
    if (!player.alive || player.locked) return;
    const idx = Number(slotIdx);
    if (idx < 0 || idx >= player.items.length) return;

    const itemId = player.items.splice(idx, 1)[0];
    if (itemId === 'heal') {
      player.hp = Math.min(player.maxHp, player.hp + 30);
    } else if (itemId === 'shield') {
      player.shieldActive = true;
    } else {
      player.activeItem = itemId;
    }

    io.to(room.code).emit('player:itemUsed', {
      token: player.token,
      itemId,
      hp: player.hp,
      shieldActive: player.shieldActive,
      activeItem: player.activeItem,
      items: player.items
    });
  });

  socket.on('player:lock', ({ x, angle, power }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'aiming') return;
    const { room, player } = ctx;
    if (!player.alive || player.locked) return;

    if (typeof x === 'number') {
      player.x = Math.max(24, Math.min(WORLD_W - 24, Math.round(x)));
      player.y = getTerrainY(room.terrain, player.x) - TANK_RADIUS;
    }
    if (Number.isFinite(Number(angle))) player.angle = Math.max(0, Math.min(180, Math.round(Number(angle))));
    if (Number.isFinite(Number(power))) player.power = Math.max(10, Math.min(100, Math.round(Number(power))));
    player.locked = true;

    io.to(room.code).emit('player:locked', { token: player.token });
    checkAllLocked(room);
  });

  socket.on('game:setSpeed', ({ speed }) => {
    const ctx = getCtx();
    if (!ctx || ctx.room.hostToken !== ctx.player.token) return;
    if ([1, 2, 3].includes(Number(speed))) {
      const room = ctx.room;
      if (room.status === 'firing' && room.replayLastTick) {
        // 배속을 바꾸면 남은 재생 시간을 다시 계산
        const now = Date.now();
        room.replayProgressSec += ((now - room.replayLastTick) / 1000) * room.playbackSpeed;
        room.replayLastTick = now;
        room.playbackSpeed = Number(speed);
        scheduleReplayAdvance(room);
      }
      ctx.room.playbackSpeed = Number(speed);
      io.to(ctx.room.code).emit('game:speedChanged', { speed: ctx.room.playbackSpeed });
    }
  });

  socket.on('game:nextRound', () => {
    const ctx = getCtx();
    if (!ctx || ctx.room.status !== 'firing') return;
    if (ctx.room.hostToken !== ctx.player.token) return;
    advanceAfterReplay(ctx.room, null);
  });

  socket.on('game:returnLobby', () => {
    const ctx = getCtx();
    if (!ctx || ctx.room.hostToken !== ctx.player.token) return;
    const { room } = ctx;
    if (room.aimTimeout) clearTimeout(room.aimTimeout);
    if (room.replayTimeout) clearTimeout(room.replayTimeout);
    room.status = 'lobby';
    for (const p of room.players.values()) p.ready = false;
    broadcastLobby(room);
  });

  socket.on('disconnect', () => {
    const ctx = getCtx();
    if (!ctx) return;
    const { room, player } = ctx;
    player.connected = false;
    player.socketId = null;

    if (room.status === 'lobby') {
      broadcastLobby(room);
    } else {
      io.to(room.code).emit('player:connection', {
        token: player.token,
        name: player.name,
        connected: false
      });
      if (room.status === 'aiming' && player.alive && !player.locked) {
        player.locked = true;
        checkAllLocked(room);
      }
    }
    scheduleCleanupIfEmpty(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Classroom Fortress Pixel Server listening on port ${PORT}`);
});
