(() => {
  const socket = io();
  const $ = (id) => document.getElementById(id);

  // ==================== CONSTANTS ====================
  const WORLD_W = 3200;
  const WSCALE = WORLD_W / 1600;
  const WORLD_H = 720;
  const GRAVITY = 290;
  const TANK_RADIUS = 14;
  const PIXEL_STEP = 6; // Chunky 16-bit pixel block step for terrain

  const TANKS = {
    cannon:  { id: 'cannon',  name: '캐논',     desc: '밸런스형',     hp: 100, fuel: 110, windMul: 1.0,  color: '#38bdf8' },
    missile: { id: 'missile', name: '미사일',   desc: '바람↓ 고화력', hp: 95,  fuel: 95,  windMul: 0.4,  color: '#f43f5e' },
    multi:   { id: 'multi',   name: '멀티',     desc: '3발 확산탄',   hp: 95,  fuel: 105, windMul: 1.0,  color: '#a855f7' },
    bigfoot: { id: 'bigfoot', name: '빅풋',     desc: '광역 지형파괴', hp: 115, fuel: 85,  windMul: 1.1,  color: '#f59e0b' },
    sniper:  { id: 'sniper',  name: '스나이퍼', desc: '긴 연료·정밀', hp: 85,  fuel: 160, windMul: 0.55, color: '#10b981' }
  };

  const MAPS = {
    meadow:  { id: 'meadow',  name: '초원 언덕',   skyTop: '#2563eb', skyBot: '#7dd3fc', mtn: '#1e40af', topCol: '#22c55e', topHi: '#86efac', dirt: '#78350f', rock: '#57280a' },
    cliffs:  { id: 'cliffs',  name: '쌍둥이 절벽', skyTop: '#312e81', skyBot: '#818cf8', mtn: '#1e1b4b', topCol: '#4ade80', topHi: '#bbf7d0', dirt: '#475569', rock: '#334155' },
    islands: { id: 'islands', name: '하늘 섬',     skyTop: '#0369a1', skyBot: '#bae6fd', mtn: '#0284c7', topCol: '#34d399', topHi: '#a7f3d0', dirt: '#64748b', rock: '#475569' },
    volcano: { id: 'volcano', name: '화산 분화구', skyTop: '#450a0a', skyBot: '#dc2626', mtn: '#290d0d', topCol: '#f97316', topHi: '#fde047', dirt: '#292524', rock: '#1c1917' }
  };

  const ITEMS = {
    double:   { id: 'double',   name: '더블샷',   icon: 'x2', desc: '2발 연속 발사' },
    powerup:  { id: 'powerup',  name: '파워업',   icon: 'UP', desc: '공격력 +35%' },
    heal:     { id: 'heal',     name: '회복',     icon: '+HP', desc: 'HP +30 회복' },
    teleport: { id: 'teleport', name: '순간이동', icon: 'TP', desc: '착탄지로 이동' },
    shield:   { id: 'shield',   name: '방어막',   icon: 'SH', desc: '피해 50% 감소' },
    nowind:   { id: 'nowind',   name: '바람무시', icon: 'NW', desc: '바람 영향 0' }
  };

  const TEAM_META = [
    { name: '레드팀',   color: '#ef4444', dark: '#991b1b', badge: 'bg-red-500/25 text-red-300 border-red-500' },
    { name: '블루팀',   color: '#3b82f6', dark: '#1e3a8a', badge: 'bg-blue-500/25 text-blue-300 border-blue-500' },
    { name: '그린팀',   color: '#22c55e', dark: '#14532d', badge: 'bg-emerald-500/25 text-emerald-300 border-emerald-500' },
    { name: '옐로우팀', color: '#eab308', dark: '#854d0e', badge: 'bg-yellow-500/25 text-yellow-300 border-yellow-500' }
  ];

  // ==================== 8-BIT CHIPTUNE WEB AUDIO ====================
  let audioCtx = null;
  let isMuted = false;

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playSfx(type) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'fire') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.16);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.start(now); osc.stop(now + 0.18);
    } else if (type === 'boom') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.34);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now); osc.stop(now + 0.36);
    } else if (type === 'reflect') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.setValueAtTime(310, now + 0.08);
      osc.frequency.setValueAtTime(740, now + 0.16);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now); osc.stop(now + 0.33);
    } else if (type === 'pickup') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.06);
      osc.frequency.setValueAtTime(784, now + 0.12);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now); osc.stop(now + 0.25);
    } else if (type === 'click') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.start(now); osc.stop(now + 0.05);
    }
  }

  // ==================== CLIENT STATE ====================
  const state = {
    roomCode: null,
    myToken: null,
    lobby: null,
    inGame: false,
    phase: 'aiming',
    round: 1,
    wind: 0,
    aimEndsAt: 0,
    playbackSpeed: 1,
    settings: { mode: 'team', teamCount: 2, mapId: 'meadow', turnTime: 20 },
    hostToken: null,
    creatorToken: null,
    terrain: new Array(WORLD_W).fill(480),
    players: [],
    crates: [],
    // Replay / visual objects
    replayShots: [],
    replayIdx: 0,
    activeProjectiles: [],
    replayWait: 0,
    particles: [],
    floatTexts: [],
    beams: [],
    // Camera & input
    camX: 0,
    camZoom: 1,
    camOverview: false,
    keys: {},
    spaceCharging: false,
    spaceDir: 1,
    lastMoveEmit: 0,
    lastFrame: 0,
    rafId: null
  };

  const canvas = $('gameCanvas');
  let ctx = canvas.getContext('2d');

  // ==================== SESSION STORAGE (RECONNECT) ====================
  function saveSession(roomCode, token, name) {
    try {
      localStorage.setItem('fp20_session', JSON.stringify({ roomCode, token, name, savedAt: Date.now() }));
    } catch (_e) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem('fp20_session');
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (Date.now() - (obj.savedAt || 0) > 6 * 3600 * 1000) return null;
      return obj;
    } catch (_e) { return null; }
  }

  function clearSession() {
    try { localStorage.removeItem('fp20_session'); } catch (_e) {}
  }

  function checkSavedSessionBanner() {
    const saved = loadSession();
    if (saved && saved.roomCode && saved.token) {
      $('reconnectInfo').textContent = `방 코드 [${saved.roomCode}] · 닉네임: ${saved.name}`;
      $('reconnectBanner').classList.remove('hidden');
    } else {
      $('reconnectBanner').classList.add('hidden');
    }
  }

  // ==================== VIEW SWITCHING ====================
  function showView(name) {
    $('entryView').classList.toggle('hidden', name !== 'entry');
    $('lobbyView').classList.toggle('hidden', name !== 'lobby');
    $('gameView').classList.toggle('hidden', name !== 'game');
    if (state.roomCode && name !== 'entry') {
      $('headerRoomBadge').textContent = `ROOM: ${state.roomCode}`;
      $('headerRoomBadge').classList.remove('hidden');
    } else {
      $('headerRoomBadge').classList.add('hidden');
    }
  }

  // ==================== LOBBY RENDERING ====================
  function renderLobby() {
    const lb = state.lobby;
    if (!lb) return;
    state.hostToken = lb.hostToken;
    state.creatorToken = lb.creatorToken;
    state.settings = lb.settings;

    const isHost = state.myToken === lb.hostToken;
    const isCreator = state.myToken === lb.creatorToken;
    const me = lb.players.find(p => p.token === state.myToken);
    const hostP = lb.players.find(p => p.token === lb.hostToken);

    $('lobbyCodeBig').textContent = lb.code;
    $('lobbyHostBadge').textContent = `👑 방장: ${hostP ? hostP.name : '-'}`;
    $('btnReclaimHost').classList.toggle('hidden', !(isCreator && !isHost));

    // Mode & settings
    $('btnModeTeam').className = `pixel-btn py-1.5 text-xs font-extrabold ${lb.settings.mode === 'team' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
    $('btnModeFfa').className = `pixel-btn py-1.5 text-xs font-extrabold ${lb.settings.mode === 'ffa' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
    $('btnModeTeam').disabled = !isHost;
    $('btnModeFfa').disabled = !isHost;
    $('teamCountBox').classList.toggle('hidden', lb.settings.mode !== 'team');

    document.querySelectorAll('.teamCountBtn').forEach(b => {
      b.disabled = !isHost;
      b.className = `teamCountBtn pixel-btn py-1.5 text-xs font-extrabold ${Number(b.dataset.teams) === lb.settings.teamCount ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
    });
    document.querySelectorAll('.turnTimeBtn').forEach(b => {
      b.disabled = !isHost;
      b.className = `turnTimeBtn pixel-btn py-1.5 text-xs font-extrabold ${Number(b.dataset.time) === lb.settings.turnTime ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
    });

    // Tanks
    const tg = $('tankGrid');
    tg.innerHTML = '';
    Object.values(TANKS).forEach(t => {
      const sel = me && me.tankId === t.id;
      const btn = document.createElement('button');
      btn.className = `pixel-btn p-2 text-left flex flex-col gap-1 ${sel ? 'bg-indigo-600/35 border-amber-400' : 'bg-slate-900 border-slate-700 hover:border-slate-500'}`;
      btn.innerHTML = `
        <img src="${tankPortrait(t.id, t.color)}" alt="" class="w-full h-auto" style="image-rendering:auto" />
        <span class="text-sm text-white">${t.name}</span>
        <span class="text-[10px] text-slate-300">${t.desc}</span>
        <span class="text-[10px] text-amber-300 font-bold">HP ${t.hp}</span>
      `;
      btn.addEventListener('click', () => {
        playSfx('click');
        socket.emit('player:selectTank', { tankId: t.id });
      });
      tg.appendChild(btn);
    });

    // Maps
    const mg = $('mapGrid');
    mg.innerHTML = '';
    Object.values(MAPS).forEach(m => {
      const sel = lb.settings.mapId === m.id;
      const btn = document.createElement('button');
      btn.disabled = !isHost;
      btn.className = `pixel-btn p-2 text-left flex flex-col gap-1 ${sel ? 'bg-cyan-500/25 border-cyan-400' : 'bg-slate-900 border-slate-700'}`;
      btn.innerHTML = `
        <div class="w-full h-10 border-2 rounded-xl" style="border-color:#3b2a4a;background:linear-gradient(180deg, ${m.skyTop}, ${m.skyBot} 55%, ${m.topCol} 58%, ${m.topCol} 66%, ${m.dirt})"></div>
        <span class="text-xs font-extrabold text-white">${m.name}</span>
      `;
      btn.addEventListener('click', () => {
        playSfx('click');
        socket.emit('room:updateSettings', { mapId: m.id });
      });
      mg.appendChild(btn);
    });

    // Roster
    const connected = lb.players.filter(p => p.connected);
    const readyCnt = connected.filter(p => p.ready).length;
    $('rosterCount').textContent = `(${connected.length}명 접속)`;
    $('readySummary').textContent = `READY: ${readyCnt} / ${connected.length}`;
    $('btnToggleReady').textContent = me && me.ready ? 'READY 취소' : 'READY 준비 완료';
    $('btnToggleReady').className = `pixel-btn px-3 py-1 font-extrabold ${me && me.ready ? 'bg-slate-600 text-white' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'}`;

    const list = $('rosterList');
    list.innerHTML = '';
    lb.players.forEach(p => {
      const tm = TEAM_META[p.team % lb.settings.teamCount];
      const pIsHost = p.token === lb.hostToken;
      const pIsMe = p.token === state.myToken;
      const row = document.createElement('div');
      row.className = `flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-900 border-2 border-slate-800 text-xs ${!p.connected ? 'opacity-50' : ''}`;
      row.innerHTML = `
        <div class="flex items-center gap-2 min-w-0">
          ${lb.settings.mode === 'team' ? `<button ${pIsMe ? `data-switch-team="1"` : 'disabled'} class="px-1.5 py-0.5 border text-[10px] font-extrabold ${tm.badge}" title="${pIsMe ? '클릭해 팀 변경' : ''}">${tm.name}</button>` : ''}
          <span class="font-bold truncate ${pIsMe ? 'text-amber-300' : 'text-slate-100'}">${pIsHost ? '👑 ' : ''}${p.name}</span>
          <span class="text-[10px] text-slate-400">${TANKS[p.tankId].name}${!p.connected ? ' (오프라인)' : ''}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${(isHost && !pIsHost && p.connected) ? `<button data-give-host="${p.token}" class="px-1.5 py-0.5 bg-slate-800 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-[10px] font-bold">방장 넘기기</button>` : ''}
          <span class="px-2 py-0.5 border text-[10px] font-extrabold ${p.ready ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500' : 'bg-slate-800 text-slate-400 border-slate-700'}">
            ${p.ready ? 'READY' : '대기'}
          </span>
        </div>
      `;
      list.appendChild(row);
    });

    list.querySelectorAll('[data-switch-team]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!me) return;
        playSfx('click');
        socket.emit('player:switchTeam', { team: (me.team + 1) % lb.settings.teamCount });
      });
    });
    list.querySelectorAll('[data-give-host]').forEach(btn => {
      btn.addEventListener('click', () => {
        playSfx('click');
        socket.emit('room:transferHost', { targetToken: btn.dataset.giveHost });
      });
    });

    // Start button state
    const allReady = connected.length >= 2 && readyCnt === connected.length;
    const canStart = isHost && connected.length >= 2 && (lb.settings.mode === 'ffa' || allReady);
    $('btnStartGame').disabled = !canStart;
    if (!isHost) {
      $('lobbyHint').textContent = `방장(${hostP ? hostP.name : '-'})이 게임을 시작할 때까지 대기 중...`;
    } else if (connected.length < 2) {
      $('lobbyHint').textContent = '최소 2명 이상 접속해야 게임을 시작할 수 있습니다.';
    } else if (lb.settings.mode === 'team' && !allReady) {
      $('lobbyHint').textContent = `팀전은 접속자 전원 READY 완료 시 시작됩니다 (${connected.length - readyCnt}명 대기).`;
    } else {
      $('lobbyHint').textContent = '준비 완료! 게임 시작 버튼을 눌러주세요.';
    }
  }

  // ==================== GAME SYNC & REPLAY ====================
  function applyServerState(s) {
    state.inGame = true;
    state.hostToken = s.hostToken;
    state.creatorToken = s.creatorToken;
    state.settings = s.settings;
    state.phase = s.status;
    state.round = s.round;
    state.wind = s.wind;
    state.playbackSpeed = s.playbackSpeed || 1;
    state.aimEndsAt = Date.now() + (s.aimRemainingMs || 0);
    state.terrain = s.terrain;
    state.players = s.players;
    state.crates = s.crates;

    showView('game');
    resizeCanvas();

    $('gameOverModal').classList.add('hidden');
    $('aimGuideBanner').classList.toggle('hidden', state.phase !== 'aiming');
    $('firingControls').classList.toggle('hidden', state.phase !== 'firing');
    $('camControls').classList.toggle('hidden', state.phase !== 'aiming');
    $('btnHostNextRound').classList.toggle('hidden', state.myToken !== state.hostToken);
    $('shooterBanner').classList.add('hidden');

    const me = getMyTank();
    if (me && me.alive && state.phase === 'aiming') {
      state.camOverview = false;
      centerCameraOn(me.x, 1);
    }
    updateSpeedButtons();
    updateHud();

    if (!state.rafId) {
      state.lastFrame = performance.now();
      state.rafId = requestAnimationFrame(loop);
    }
  }

  function getMyTank() {
    return state.players.find(p => p.token === state.myToken);
  }

  function getTerrainY(x) {
    const ix = Math.max(0, Math.min(WORLD_W - 1, Math.round(x)));
    return state.terrain[ix] ?? 480;
  }

  function deformTerrainClient(cx, cy, radius) {
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(WORLD_W - 1, Math.ceil(cx + radius));
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = Math.sqrt(Math.max(0, radius * radius - dx * dx));
      const bot = Math.round(cy + dy);
      if (bot > state.terrain[x]) state.terrain[x] = Math.min(WORLD_H + 30, bot);
    }
  }

  function launchReplayShot(shot) {
    const shooter = state.players.find(p => p.token === shot.shooterToken);
    if (shooter) {
      shooter.angle = shot.angle;
      centerCameraOn(shooter.x, 0.45);
    }
    const tmTag = state.settings.mode === 'team' ? ` [${TEAM_META[shot.team].name}]` : '';
    $('shooterBanner').textContent = `[${state.replayIdx}/${state.replayShots.length}] ${shot.shooterName}${tmTag} 발사!`;
    $('shooterBanner').classList.remove('hidden');

    playSfx('fire');
    shot.projectiles.forEach(p => {
      state.activeProjectiles.push({
        ...p,
        x: p.startX,
        y: p.startY,
        curVx: p.vx,
        curVy: p.vy,
        trail: [],
        shooterToken: shot.shooterToken,
        shooterName: shot.shooterName
      });
    });
  }

  function resolveProjectileImpactClient(p) {
    const shooter = state.players.find(t => t.token === p.shooterToken);

    if (p.isTeleport && p.teleportPos && shooter) {
      shooter.x = p.teleportPos.x;
      shooter.y = p.teleportPos.y;
      spawnPixelParticles(shooter.x, shooter.y, '#22d3ee', 18);
      addFloatText(shooter.x, shooter.y - 26, 'TP 순간이동!', '#22d3ee');
      playSfx('pickup');
      return;
    }

    if (!p.hit) return;
    playSfx('boom');
    deformTerrainClient(p.impactX, p.impactY, p.blast);
    spawnPixelParticles(p.impactX, p.impactY, p.color, 26);

    (p.hits || []).forEach(h => {
      const target = state.players.find(t => t.token === h.targetToken);
      if (target) {
        target.hp = h.hpAfter;
        if (h.died) target.alive = false;
        addFloatText(target.x, target.y - 22, `-${h.dmg}`, '#f87171');
        if (h.died) spawnPixelParticles(target.x, target.y, '#ef4444', 32);
      }

      if (h.isFriendly && h.reflectDmg > 0 && shooter) {
        shooter.hp = h.shooterHpAfter;
        if (h.shooterDied) shooter.alive = false;
        playSfx('reflect');
        if (target) {
          state.beams.push({ x1: target.x, y1: target.y, x2: shooter.x, y2: shooter.y, life: 1.0 });
        }
        addFloatText(shooter.x, shooter.y - 38, `⚡ 팀킬 2배 반사 -${h.reflectDmg}`, '#fde047');
        addLog(`⚡ [팀킬 반사] ${p.shooterName} → 아군 ${h.targetName} (-${h.dmg}) · 본인 2배 반사 (-${h.reflectDmg})!`, 'text-amber-300');
        if (h.shooterDied) spawnPixelParticles(shooter.x, shooter.y, '#fde047', 30);
      } else if (h.died) {
        addLog(`💥 ${p.shooterName}님이 ${h.targetName}님을 격파!`, 'text-rose-300');
      }
    });

    (p.drops || []).forEach(d => {
      const t = state.players.find(x => x.token === d.token);
      if (!t) return;
      if (d.fellOut) {
        t.hp = 0;
        t.alive = false;
        addFloatText(t.x, WORLD_H - 36, '낙사!', '#f43f5e');
        addLog(`💀 ${t.name}님이 협곡 아래로 추락했습니다!`, 'text-slate-300');
      } else {
        t.y = d.y;
      }
    });

    state.crates.forEach(c => { c.y = getTerrainY(c.x) - 16; });
    updateHud();
  }

  // ==================== LOOP & INPUT ====================
  function loop(now) {
    const dt = Math.min(0.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    if (state.inGame) {
      update(dt, now);
      draw();
    }
    state.rafId = requestAnimationFrame(loop);
  }

  function update(dt, now) {
    // Particles / texts / beams
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      if (pt.kind === 'burst') {
        pt.life -= dt * 3.2;
      } else if (pt.kind === 'smoke') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.r += 22 * dt;
        pt.life -= dt * 0.9;
      } else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt;
        pt.life -= dt * 1.4;
      }
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.y -= 26 * dt;
      ft.life -= dt * 0.72;
      if (ft.life <= 0) state.floatTexts.splice(i, 1);
    }
    for (let i = state.beams.length - 1; i >= 0; i--) {
      state.beams[i].life -= dt * 1.1;
      if (state.beams[i].life <= 0) state.beams.splice(i, 1);
    }

    if (state.phase === 'aiming') {
      const rem = Math.max(0, (state.aimEndsAt - Date.now()) / 1000);
      $('timerText').textContent = rem.toFixed(1) + 's';

      const me = getMyTank();
      if (me && me.alive && !me.locked) {
        let changed = false;
        let movedPos = false;
        if ((state.keys['KeyA'] || state.keys['ArrowLeft']) && me.fuel > 0) {
          const nx = Math.max(24, me.x - 95 * dt);
          if (getTerrainY(me.x) - getTerrainY(nx) < 18) {
            me.x = nx;
            me.y = getTerrainY(me.x) - TANK_RADIUS;
            me.fuel = Math.max(0, me.fuel - 38 * dt);
            changed = true;
            movedPos = true;
          }
        }
        // A/D를 누르면 그 방향으로 탱크가 돌아섬 (포신 각도는 좌우 대칭으로 유지)
        if (state.keys['KeyA'] || state.keys['ArrowLeft']) state.myFacingLeft = true;
        if (state.keys['KeyD'] || state.keys['ArrowRight']) state.myFacingLeft = false;
        if ((state.keys['KeyA'] || state.keys['ArrowLeft']) && me.angle < 90) {
          me.angle = 180 - me.angle;
          changed = true;
        }
        if ((state.keys['KeyD'] || state.keys['ArrowRight']) && me.angle > 90) {
          me.angle = 180 - me.angle;
          changed = true;
        }
        if ((state.keys['KeyD'] || state.keys['ArrowRight']) && me.fuel > 0) {
          const nx = Math.min(WORLD_W - 24, me.x + 95 * dt);
          if (getTerrainY(me.x) - getTerrainY(nx) < 18) {
            me.x = nx;
            me.y = getTerrainY(me.x) - TANK_RADIUS;
            me.fuel = Math.max(0, me.fuel - 38 * dt);
            changed = true;
            movedPos = true;
          }
        }
        const facingLeft = me.angle > 90 || (me.angle === 90 && state.myFacingLeft);
        state.myFacingLeft = facingLeft;
        if (state.keys['KeyW'] || state.keys['ArrowUp']) {
          me.angle = facingLeft ? Math.max(90, me.angle - 60 * dt) : Math.min(90, me.angle + 60 * dt);
          changed = true;
        }
        if (state.keys['KeyS'] || state.keys['ArrowDown']) {
          me.angle = facingLeft ? Math.min(180, me.angle + 60 * dt) : Math.max(0, me.angle - 60 * dt);
          if (me.angle === 90) me.angle = facingLeft ? 90.01 : 89.99;
          changed = true;
        }
        if (state.spaceCharging) {
          me.power += state.spaceDir * 78 * dt;
          if (me.power >= 100) { me.power = 100; state.spaceDir = -1; }
          if (me.power <= 10)  { me.power = 10;  state.spaceDir = 1; }
          changed = true;
        }
        if (changed) {
          if (!state.camOverview) centerCameraOn(me.x, 0.14);
          updateHud();
        }
        // 이동뿐 아니라 각도·파워가 바뀔 때도 서버에 바로 알림 (시간 초과로 자동 발사될 때 대비)
        if (changed && now - state.lastMoveEmit > 90) {
          state.lastMoveEmit = now;
          socket.emit('player:move', { x: me.x, angle: me.angle, fuel: me.fuel, power: me.power });
        }
        // 엔터를 안 눌러도 시간이 끝나기 직전에 현재 조준값으로 자동 확정
        if (rem < 0.5) lockMyShot();
      }
    } else if (state.phase === 'firing') {
      const sdt = dt * state.playbackSpeed;
      if (state.activeProjectiles.length > 0) {
        if (!state.camOverview) centerCameraOn(state.activeProjectiles[0].x, 0.15);

        for (let i = state.activeProjectiles.length - 1; i >= 0; i--) {
          const p = state.activeProjectiles[i];
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 18) p.trail.shift();

          p.curVx += state.wind * p.windMul * sdt;
          p.curVy += GRAVITY * sdt;
          p.x += p.curVx * sdt;
          p.y += p.curVy * sdt;

          const reachedImpact = p.hit && Math.hypot(p.x - p.impactX, p.y - p.impactY) < 18;
          const pastGround = p.y >= getTerrainY(p.x);
          const outBounds = p.x < -60 || p.x > WORLD_W + 60 || p.y > WORLD_H + 60;

          if (reachedImpact || pastGround || outBounds) {
            resolveProjectileImpactClient(p);
            state.activeProjectiles.splice(i, 1);
          }
        }
      } else if (state.replayIdx < state.replayShots.length) {
        state.replayWait -= sdt;
        if (state.replayWait <= 0) {
          const shot = state.replayShots[state.replayIdx++];
          launchReplayShot(shot);
          state.replayWait = 0.6;
        }
      }
    }
  }

  // ==================== CARTOON RENDERER ====================
  function resizeCanvas() {
    const rect = $('canvasWrap').getBoundingClientRect();
    canvas.width = Math.max(320, Math.floor(rect.width));
    canvas.height = Math.max(280, Math.floor(rect.height));
    ctx.imageSmoothingEnabled = false;
    draw();
  }

  function centerCameraOn(worldX, lerp = 1) {
    const viewW = canvas.width / state.camZoom;
    const target = Math.max(0, Math.min(WORLD_W - viewW, worldX - viewW / 2));
    state.camX += (target - state.camX) * lerp;
  }

  // ==================== RENDER HELPERS (upgraded) ====================
  const TANK_SCALE = 1.9;
  const OUT = '#3b2a4a';
  const CFONT = '"Jua", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
  function hash01(i) {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function terrainAt(x) {
    const ix = Math.max(0, Math.min(WORLD_W - 1, Math.round(x)));
    return state.terrain[ix];
  }

  const SCENES = {
    meadow: {
      sky: ['#5aa9ff', '#9fd4ff', '#e9f7ff'],
      sun: { x: WORLD_W * 0.83, y: 120, r: 46, col: '#ffe680', glow: 'rgba(255,236,150,0.5)', face: true },
      far: { col: '#b4c6f2', cap: '#ffffff', base: 430, amp: 150, seed: 1 },
      mid: { col: '#86d69a', base: 520, amp: 60, seed: 7, trees: '#55b872' },
      clouds: 6, cloudCol: 'rgba(255,255,255,0.92)', cloudShade: 'rgba(203,222,240,0.9)',
      grass: '#7be495', grassDark: '#3fae6a', grassHi: '#dcfce7',
      soil: ['#d6a06c', '#b9824f', '#93623b'], stone: '#f0d2ad'
    },
    cliffs: {
      sky: ['#3a2f7a', '#8b6fd1', '#ffb59e'],
      moon: { x: 300, y: 110, r: 34, face: true },
      stars: 70,
      far: { col: '#6a58ae', cap: null, base: 420, amp: 210, seed: 3, jag: true },
      mid: { col: '#52438f', base: 520, amp: 110, seed: 11, jag: true },
      clouds: 3, cloudCol: 'rgba(255,214,200,0.55)', cloudShade: 'rgba(190,140,160,0.5)',
      grass: '#8ee6b0', grassDark: '#47a978', grassHi: '#e3fcef',
      soil: ['#b3b0d6', '#908db8', '#6d6a96'], stone: '#e4e2f7'
    },
    islands: {
      sky: ['#0ea5e9', '#7dd3fc', '#e0f7ff'],
      sun: { x: WORLD_W * 0.78, y: 95, r: 40, col: '#ffffff', glow: 'rgba(255,255,255,0.5)' },
      sea: { y: 640, col: '#1d72c4', deep: '#0b3d7a', foam: 'rgba(255,255,255,0.7)' },
      floaters: true,
      clouds: 9, cloudCol: 'rgba(255,255,255,0.95)', cloudShade: 'rgba(200,230,250,0.9)',
      grass: '#6ee7b7', grassDark: '#2fb383', grassHi: '#e0fff2',
      soil: ['#ecc9a0', '#d2a97e', '#ad8459'], stone: '#fff1dc'
    },
    volcano: {
      sky: ['#2a0d1a', '#7a1d2b', '#ff7a3d'],
      far: { col: '#2b0f0f', cap: '#ff6b2c', base: 470, amp: 230, seed: 5, volcano: true },
      mid: { col: '#190808', base: 560, amp: 70, seed: 13, jag: true },
      smoke: true, embers: true, lava: { y: 690 },
      clouds: 0,
      grass: '#f97316', grassDark: '#9a3412', grassHi: '#fde047',
      soil: ['#5c4b52', '#46393f', '#2f2529'], stone: '#86757b', cracks: '#ff8a2a'
    }
  };

  function drawFace(cx, cy, s, happy) {
    ctx.save();
    ctx.strokeStyle = OUT; ctx.fillStyle = OUT;
    ctx.lineWidth = 3 * s; ctx.lineCap = 'round';
    if (happy) {
      ctx.beginPath(); ctx.arc(cx - 13 * s, cy - 6 * s, 5 * s, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 13 * s, cy - 6 * s, 5 * s, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(cx - 10 * s, cy - 6 * s, 3 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 10 * s, cy - 6 * s, 3 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 7 * s, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,150,0.55)';
    ctx.beginPath(); ctx.ellipse(cx - 21 * s, cy + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 21 * s, cy + 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawCloud(cx, cy, s, col, shadeCol, outline, face) {
    const blobs = () => {
      ctx.beginPath(); ctx.arc(cx - 20 * s, cy, 14 * s, 0, Math.PI * 2);
      ctx.moveTo(cx + 19 * s, cy - 9 * s); ctx.arc(cx, cy - 9 * s, 19 * s, 0, Math.PI * 2);
      ctx.moveTo(cx + 36 * s, cy - 1 * s); ctx.arc(cx + 21 * s, cy - 1 * s, 15 * s, 0, Math.PI * 2);
      ctx.moveTo(cx + 36 * s, cy + 4 * s); ctx.ellipse(cx, cy + 4 * s, 36 * s, 10 * s, 0, 0, Math.PI * 2);
    };
    ctx.lineWidth = 5;
    ctx.strokeStyle = outline || 'rgba(60,90,140,0.55)';
    blobs(); ctx.stroke();
    ctx.fillStyle = col; blobs(); ctx.fill();
    ctx.fillStyle = shadeCol;
    ctx.beginPath(); ctx.ellipse(cx + 4 * s, cy + 7 * s, 30 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(cx - 6 * s, cy - 16 * s, 7 * s, 3.5 * s, -0.3, 0, Math.PI * 2); ctx.fill();
    if (face) drawFace(cx + 2 * s, cy + 1 * s, 0.42 * s, false);
  }

  function ridgeY(x, base, amp, seed, jag) {
    let y = base - amp * (0.55 + 0.45 * Math.sin(x * 0.0042 + seed) * Math.cos(x * 0.0017 + seed * 2));
    y -= amp * 0.22 * Math.sin(x * 0.011 + seed * 3);
    if (jag) y -= amp * 0.18 * Math.abs(Math.sin(x * 0.027 + seed));
    return y;
  }

  function drawRidge(layer, step, now) {
    ctx.fillStyle = layer.col;
    ctx.beginPath();
    ctx.moveTo(-50, WORLD_H + 50);
    for (let x = -50; x <= WORLD_W + 50; x += step) {
      ctx.lineTo(x, ridgeY(x, layer.base, layer.amp, layer.seed, layer.jag));
    }
    ctx.lineTo(WORLD_W + 50, WORLD_H + 50);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,45,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (layer.cap && !layer.volcano) {
      // soft snow caps that follow the ridge line
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-50, WORLD_H + 50);
      for (let x = -50; x <= WORLD_W + 50; x += step) ctx.lineTo(x, ridgeY(x, layer.base, layer.amp, layer.seed, layer.jag));
      ctx.lineTo(WORLD_W + 50, WORLD_H + 50);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = layer.cap;
      ctx.beginPath(); ctx.moveTo(-50, 0);
      for (let x = -50; x <= WORLD_W + 50; x += 10) ctx.lineTo(x, layer.base - layer.amp * 0.92 + Math.sin(x * 0.09) * 7 + hash01(Math.floor(x / 10)) * 6);
      ctx.lineTo(WORLD_W + 50, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (layer.volcano) {
      // glowing distant crater on the tallest peak
      let bx = 0, by = 1e9;
      for (let x = 300; x <= WORLD_W - 300; x += step) { const y = ridgeY(x, layer.base, layer.amp, layer.seed, layer.jag); if (y < by) { by = y; bx = x; } }
      const g = ctx.createRadialGradient(bx, by, 4, bx, by, 90);
      g.addColorStop(0, 'rgba(255,140,40,0.9)');
      g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(bx - 100, by - 100, 200, 200);
    }
  }

  function drawBackground(W, H, m, sc, now) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, sc.sky[0]);
    sky.addColorStop(0.6, sc.sky[1]);
    sky.addColorStop(1, sc.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
  }

  function drawWorldBackdrop(sc, now, parallaxCam) {
    // sky objects
    if (sc.stars) {
      for (let i = 0; i < sc.stars * WSCALE; i++) {
        const tw = 0.5 + 0.5 * Math.sin(now * 0.002 + i);
        ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * tw * hash01(i + 9)})`;
        const s = hash01(i + 3) > 0.85 ? 3 : 2;
        ctx.fillRect(hash01(i) * WORLD_W, hash01(i + 50) * 300, s, s);
      }
    }
    if (sc.moon) {
      ctx.fillStyle = 'rgba(255,240,210,0.18)';
      ctx.beginPath(); ctx.arc(sc.moon.x, sc.moon.y, sc.moon.r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff4dc';
      ctx.beginPath(); ctx.arc(sc.moon.x, sc.moon.y, sc.moon.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(200,180,150,0.45)';
      ctx.beginPath(); ctx.arc(sc.moon.x - 10, sc.moon.y - 6, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sc.moon.x + 13, sc.moon.y - 14, 5, 0, Math.PI * 2); ctx.fill();
      if (sc.moon.face) drawFace(sc.moon.x, sc.moon.y + 4, 0.7, true);
    }
    if (sc.sun) {
      const g = ctx.createRadialGradient(sc.sun.x, sc.sun.y, sc.sun.r * 0.6, sc.sun.x, sc.sun.y, sc.sun.r * 3.2);
      g.addColorStop(0, sc.sun.glow);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sc.sun.x - sc.sun.r * 4, sc.sun.y - sc.sun.r * 4, sc.sun.r * 8, sc.sun.r * 8);
      ctx.fillStyle = sc.sun.col;
      ctx.strokeStyle = 'rgba(200,130,40,0.7)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(sc.sun.x, sc.sun.y, sc.sun.r, 0, Math.PI * 2); ctx.fill(); if (sc.sun.face) ctx.stroke();
      if (sc.sun.face) drawFace(sc.sun.x, sc.sun.y + 4, sc.sun.r / 46, true);
    }
    for (let i = 0; i < sc.clouds * WSCALE; i++) {
      const drift = (now * 0.006 * (0.5 + hash01(i + 77))) % (WORLD_W + 300);
      const cx = ((hash01(i + 21) * (WORLD_W + 300) + drift) % (WORLD_W + 300)) - 150;
      const cy = 70 + hash01(i + 33) * 200;
      drawCloud(cx, cy, 1.1 + hash01(i + 41) * 1.3, sc.cloudCol, sc.cloudShade, null, i % 2 === 0);
    }
    if (sc.smoke) {
      for (let i = 0; i < 7; i++) {
        const t = ((now * 0.00004 + i / 7) % 1);
        const x = WORLD_W * 0.33 + i * 90 * WSCALE + Math.sin(now * 0.0004 + i) * 30;
        const y = 260 - t * 240;
        ctx.fillStyle = `rgba(40,20,20,${0.45 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(x, y, 40 + t * 90, 0, Math.PI * 2); ctx.fill();
      }
    }
    // far + mid ridges (parallax)
    ctx.save();
    ctx.translate(parallaxCam * 0.55, 0);
    if (sc.far) drawRidge(sc.far, 12, now);
    if (sc.floaters) {
      [[250, 250, 1.0], [700, 190, 0.75], [1150, 270, 0.9], [1480, 200, 0.6]].flatMap(([fx, fy, s]) => Array.from({ length: Math.ceil(WSCALE) }, (_, k) => [fx + k * 1600, fy + (k % 2) * 30, s])).forEach(([fx, fy, s], i) => {
        const y0 = fy + Math.sin(now * 0.0012 + i) * 6;
        // rocky underside
        const rg = ctx.createLinearGradient(0, y0, 0, y0 + 90 * s);
        rg.addColorStop(0, '#a98b6a');
        rg.addColorStop(1, '#6b5a4a');
        ctx.fillStyle = rg;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(fx - 64 * s, y0 + 4 * s);
        const pts = [[-50, 22], [-38, 30], [-28, 52], [-14, 60], [-6, 88], [4, 70], [16, 64], [30, 40], [46, 30], [60, 12], [64, 4]];
        pts.forEach(([dx, dy]) => ctx.lineTo(fx + dx * s, y0 + dy * s));
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.beginPath();
        ctx.moveTo(fx + 4 * s, y0 + 8 * s); ctx.lineTo(fx + 30 * s, y0 + 40 * s); ctx.lineTo(fx + 16 * s, y0 + 64 * s); ctx.lineTo(fx + 4 * s, y0 + 70 * s);
        ctx.closePath(); ctx.fill();
        // grassy top
        ctx.fillStyle = '#6fd39e';
        ctx.beginPath(); ctx.ellipse(fx, y0 + 4 * s, 66 * s, 9 * s, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath(); ctx.ellipse(fx - 6 * s, y0 + 1 * s, 52 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
        // little tree
        ctx.fillStyle = '#6b4a2f';
        ctx.fillRect(fx + 18 * s, y0 - 14 * s, 4 * s, 16 * s);
        ctx.fillStyle = '#3fa36f';
        ctx.beginPath(); ctx.arc(fx + 20 * s, y0 - 20 * s, 12 * s, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      });
    }
    ctx.restore();
    ctx.save();
    ctx.translate(parallaxCam * 0.3, 0);
    if (sc.mid) {
      drawRidge(sc.mid, 8, now);
      if (sc.mid.trees) {
        for (let x = 20; x < WORLD_W; x += 46) {
          if (hash01(x) < 0.45) continue;
          const y = ridgeY(x, sc.mid.base, sc.mid.amp, sc.mid.seed, false);
          const s = 0.8 + hash01(x + 5) * 0.6;
          ctx.fillStyle = '#4a3423';
          ctx.fillRect(x - 2, y - 10 * s, 4, 12 * s);
          ctx.fillStyle = sc.mid.trees;
          ctx.beginPath(); ctx.arc(x, y - 18 * s, 13 * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath(); ctx.arc(x - 4 * s, y - 22 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
    if (sc.sea) {
      const sg = ctx.createLinearGradient(0, sc.sea.y, 0, WORLD_H);
      sg.addColorStop(0, sc.sea.col);
      sg.addColorStop(1, sc.sea.deep);
      ctx.fillStyle = sg;
      ctx.fillRect(-60, sc.sea.y, WORLD_W + 120, WORLD_H - sc.sea.y + 80);
      ctx.fillStyle = sc.sea.foam;
      for (let x = -40; x < WORLD_W + 40; x += 36) {
        const wy = sc.sea.y + 4 + Math.sin(now * 0.002 + x * 0.05) * 3;
        ctx.fillRect(x + ((now * 0.02) % 36), wy, 16, 3);
      }
    }
  }

  function drawTerrain(sc, now) {
    const T = state.terrain;
    const top = (x) => T[Math.max(0, Math.min(WORLD_W - 1, x))];
    const bottom = WORLD_H + 60;
    // soil body with depth gradient
    ctx.beginPath();
    ctx.moveTo(0, bottom);
    for (let x = 0; x < WORLD_W; x += 3) ctx.lineTo(x, top(x));
    ctx.lineTo(WORLD_W, top(WORLD_W - 1));
    ctx.lineTo(WORLD_W, bottom);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, 220, 0, WORLD_H);
    sg.addColorStop(0, sc.soil[0]);
    sg.addColorStop(0.45, sc.soil[1]);
    sg.addColorStop(1, sc.soil[2]);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // strata that follow the surface
    [[34, 0.12, 6], [84, 0.14, 9], [160, 0.14, 12]].forEach(([d, a, w], li) => {
      ctx.strokeStyle = `rgba(0,0,0,${a})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let x = 0; x <= WORLD_W; x += 6) {
        const y = top(x) + d + Math.sin(x * 0.03 + li * 2) * 4;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
    // stones
    for (let i = 0; i < 80 * WSCALE; i++) {
      const x = Math.floor(hash01(i) * WORLD_W);
      const y = top(x) + 30 + hash01(i + 400) * 220;
      if (y > WORLD_H + 20) continue;
      const r = 4 + hash01(i + 800) * 6;
      ctx.fillStyle = sc.stone;
      ctx.strokeStyle = 'rgba(20,15,30,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.35, r, hash01(i + 3) - 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.4, y - r * 0.4, r * 0.45, r * 0.25, -0.3, 0, Math.PI * 2); ctx.fill();
    }
    // glowing lava cracks (volcano)
    if (sc.cracks) {
      const pulse = 0.6 + 0.4 * Math.sin(now * 0.004);
      ctx.strokeStyle = sc.cracks;
      ctx.shadowColor = sc.cracks;
      ctx.shadowBlur = 10 * pulse;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 26 * WSCALE; i++) {
        let x = hash01(i + 1200) * WORLD_W;
        let y = top(Math.floor(x)) + 22 + hash01(i + 1300) * 90;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (hash01(i * 7 + k) - 0.5) * 34;
          y += 8 + hash01(i * 5 + k) * 14;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }
    ctx.restore();
    // cartoon grass/crust band with wavy lower edge and bold outline
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 3) { const y = top(Math.min(WORLD_W - 1, x)); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    for (let x = WORLD_W; x >= 0; x -= 3) ctx.lineTo(x, top(Math.min(WORLD_W - 1, x)) + 13 + Math.sin(x * 0.21) * 3.5);
    ctx.closePath();
    ctx.fillStyle = sc.grass;
    ctx.fill();
    ctx.strokeStyle = sc.grassDark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 3) { const y = top(Math.min(WORLD_W - 1, x)) + 13 + Math.sin(x * 0.21) * 3.5; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = sc.grassHi;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 3) { const y = top(Math.min(WORLD_W - 1, x)) + 4; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 3) { const y = top(Math.min(WORLD_W - 1, x)); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    // flowers / grass blades
    if (!sc.cracks) {
      for (let x = 10; x < WORLD_W; x += 17) {
        const y = top(x);
        if (y >= WORLD_H - 2) continue;
        const h = 6 + hash01(x) * 6;
        ctx.fillStyle = sc.grass;
        ctx.strokeStyle = OUT;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 1); ctx.quadraticCurveTo(x - 3, y - h * 0.6, x - 1, y - h); ctx.quadraticCurveTo(x, y - h * 0.4, x + 1, y + 1);
        ctx.moveTo(x + 1, y + 1); ctx.quadraticCurveTo(x + 3, y - h * 0.5, x + 5, y - h * 0.75); ctx.quadraticCurveTo(x + 4, y - h * 0.2, x + 5, y + 1);
        ctx.fill(); ctx.stroke();
        if (hash01(x + 3) > 0.9) {
          const fx = x + 8, fy = y - 7;
          ctx.strokeStyle = '#166534'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(fx, fy); ctx.stroke();
          ctx.fillStyle = hash01(x + 9) > 0.5 ? '#fde047' : '#f9a8d4';
          ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
          for (let k = 0; k < 5; k++) { const a = k * 1.2566; ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
          ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  function drawVolcanoFx(sc, now) {
    if (sc.lava) {
      const g = ctx.createLinearGradient(0, sc.lava.y - 40, 0, WORLD_H);
      g.addColorStop(0, 'rgba(255,120,20,0)');
      g.addColorStop(0.5, 'rgba(255,110,20,0.55)');
      g.addColorStop(1, 'rgba(255,200,60,0.9)');
      ctx.fillStyle = g;
      ctx.fillRect(-40, sc.lava.y - 40, WORLD_W + 80, WORLD_H - sc.lava.y + 100);
    }
    if (sc.embers) {
      for (let i = 0; i < 40 * WSCALE; i++) {
        const t = ((now * 0.00012 * (0.6 + hash01(i))) + hash01(i + 5)) % 1;
        const x = hash01(i + 60) * WORLD_W + Math.sin(now * 0.002 + i) * 12;
        const y = WORLD_H - t * WORLD_H * 0.9;
        ctx.fillStyle = `rgba(255,${150 + Math.floor(hash01(i) * 90)},60,${1 - t})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }

  function drawTankBody(type, col) {
    const hi = shade(col, 0.45);
    const lo = shade(col, -0.22);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = OUT;
    ctx.lineJoin = 'round';
    // running gear
    if (type === 'bigfoot') {
      [-10, 10].forEach(wx => {
        ctx.fillStyle = '#4b4560';
        ctx.beginPath(); ctx.arc(wx, 6, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#6b6485';
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          ctx.beginPath(); ctx.arc(wx + Math.cos(a) * 8.2, 6 + Math.sin(a) * 8.2, 1.7, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath(); ctx.arc(wx, 6, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
    } else {
      ctx.fillStyle = '#5b5476';
      rrect(-18, 2, 36, 12, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      for (let wx = -12; wx <= 12; wx += 8) {
        ctx.beginPath(); ctx.arc(wx, 8, 3.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // chubby hull
    const hullTop = type === 'bigfoot' ? -8 : (type === 'sniper' ? -1 : -3);
    const hullBot = type === 'bigfoot' ? 0 : 4;
    const hw = type === 'sniper' ? 18 : 17;
    ctx.fillStyle = col;
    rrect(-hw, hullTop - 4, hw * 2, hullBot - hullTop + 4, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rrect(-hw + 4, hullTop - 2, hw * 2 - 14, 2.6, 1.3); ctx.fill();
    // big round head / turret
    const r = type === 'bigfoot' ? 12 : (type === 'sniper' ? 10 : 11.5);
    const hx = type === 'sniper' ? -2 : 0;
    const hy = hullTop - 4;
    if (type === 'missile') {
      ctx.fillStyle = col;
      rrect(-12, hy - 15, 22, 17, 8); ctx.fill(); ctx.stroke();
      // antenna
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, hy - 15); ctx.quadraticCurveTo(-11, hy - 19, -9, hy - 21); ctx.stroke();
      ctx.fillStyle = '#fde047'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(-9, hy - 22, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(hx, hy, r, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(hx - r * 0.45, hy - r * 0.62, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
    // accessories
    if (type === 'multi') {
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let j = 0; j < 10; j++) {
        const a = -Math.PI / 2 + j * Math.PI / 5;
        const rr = j % 2 === 0 ? 4 : 1.8;
        ctx.lineTo(11 + Math.cos(a) * rr, hullBot - 4 + Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (type === 'sniper') {
      ctx.fillStyle = '#3b2a4a';
      rrect(-6, hy - r - 5, 11, 5, 2); ctx.fill();
      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath(); ctx.arc(4, hy - r - 2.5, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'bigfoot') {
      // little hard hat
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(0, hy - r + 3, 7.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      rrect(-10, hy - r + 2, 20, 3, 1.5); ctx.fill(); ctx.stroke();
    }
    // face
    const ex = type === 'missile' ? -1 : hx;
    const ey = type === 'missile' ? hy - 7 : hy - r * 0.42;
    const look = drawTankBody.look || [1, 0];
    [-4.2, 4.2].forEach(dx => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(ex + dx, ey, 3.4, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const px = ex + dx + look[0] * 1.2;
      const py = ey + 0.4 + look[1] * 1.3;
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(px, py, 2.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(px - 0.8, py - 0.9, 0.8, 0, Math.PI * 2); ctx.fill();
    });
    // blush + smile
    ctx.fillStyle = 'rgba(255,120,150,0.55)';
    ctx.beginPath(); ctx.ellipse(ex - 8.3, ey + 3.6, 2.4, 1.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(ex + 8.3, ey + 3.6, 2.4, 1.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(ex, ey + 3.4, 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.lineCap = 'butt';
    return hullTop;
  }

  function drawTankBarrel(type, rad, pivotY, col) {
    ctx.save();
    ctx.translate(0, pivotY);
    ctx.rotate(-rad);
    ctx.lineWidth = 2;
    ctx.strokeStyle = OUT;
    ctx.lineJoin = 'round';
    const light = shade(col, 0.55);
    if (type === 'missile') {
      ctx.fillStyle = light;
      rrect(2, -5, 17, 10, 4); ctx.fill(); ctx.stroke();
      [-2.4, 2.4].forEach(dy => {
        ctx.fillStyle = '#ffffff';
        rrect(17, dy - 1.9, 5, 3.8, 1.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath(); ctx.moveTo(22, dy - 1.9); ctx.quadraticCurveTo(26, dy, 22, dy + 1.9); ctx.closePath(); ctx.fill(); ctx.stroke();
      });
    } else if (type === 'multi') {
      [-0.2, 0, 0.2].forEach(a => {
        ctx.save(); ctx.rotate(a);
        ctx.fillStyle = light; rrect(2, -2, 18, 4, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(20, 0, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      });
    } else if (type === 'bigfoot') {
      ctx.fillStyle = light; rrect(2, -4, 14, 8, 3.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; rrect(14, -5.5, 6, 11, 3); ctx.fill(); ctx.stroke();
    } else if (type === 'sniper') {
      ctx.fillStyle = light; rrect(2, -1.7, 30, 3.4, 1.7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; rrect(29, -3, 5, 6, 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = light; rrect(2, -3, 19, 6, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; rrect(18, -4.2, 5, 8.4, 2.5); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  const portraitCache = {};
  function tankPortrait(type, col) {
    const key = type + col;
    if (portraitCache[key]) return portraitCache[key];
    const pc = document.createElement('canvas');
    pc.width = 120; pc.height = 84;
    const saved = ctx;
    ctx = pc.getContext('2d');
    ctx.translate(60, 52);
    ctx.scale(2.1, 2.1);
    drawTankBody.look = [0.7, -0.4];
    const pivot = type === 'bigfoot' ? -12 : (type === 'missile' ? -10 : -7);
    drawTankBarrel(type, 0.6, pivot, col);
    drawTankBody(type, col);
    ctx = saved;
    portraitCache[key] = pc.toDataURL();
    return portraitCache[key];
  }

  function drawPixelTank(t) {
    const x = t.x;
    const y = t.y;
    const bodyCol = state.settings.mode === 'team' ? TEAM_META[t.team].color : TANKS[t.tankId].color;
    const isMe = t.token === state.myToken;
    const now = performance.now();

    // Aim trajectory preview for my tank
    if (isMe && state.phase === 'aiming') {
      const rad = (t.angle * Math.PI) / 180;
      const spd = 175 + t.power * 5.6;
      const wMul = t.activeItem === 'nowind' ? 0 : TANKS[t.tankId].windMul;
      for (let step = 1; step <= 11; step++) {
        const st = step * 0.085;
        const px = x + Math.cos(rad) * spd * st + 0.5 * state.wind * wMul * st * st;
        const py = y - Math.sin(rad) * spd * st + 0.5 * GRAVITY * st * st;
        ctx.fillStyle = `rgba(255,255,255,${1 - step * 0.07})`;
        ctx.beginPath(); ctx.arc(px, py, 3.2 - step * 0.15, 0, Math.PI * 2); ctx.fill();
      }
    }

    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + TANK_RADIUS + 1, 26, 5, 0, 0, Math.PI * 2); ctx.fill();

    const tilt = Math.max(-0.4, Math.min(0.4, Math.atan2(terrainAt(x + 12) - terrainAt(x - 12), 24)));
    ctx.save();
    ctx.translate(x, y + TANK_RADIUS - 14 * TANK_SCALE);
    ctx.scale(TANK_SCALE, TANK_SCALE);
    ctx.rotate(tilt);
    const pivot = t.tankId === 'bigfoot' ? -14 : (t.tankId === 'missile' ? -13 : (t.tankId === 'sniper' ? -7 : -9));
    ctx.save(); ctx.rotate(-tilt);
    drawTankBarrel(t.tankId, (t.angle * Math.PI) / 180, pivot, bodyCol);
    ctx.restore();
    drawTankBody.look = [Math.cos((t.angle * Math.PI) / 180), -Math.sin((t.angle * Math.PI) / 180)];
    drawTankBody(t.tankId, bodyCol);
    ctx.restore();

    if (t.shieldActive) {
      ctx.strokeStyle = 'rgba(96,165,250,0.9)';
      ctx.fillStyle = 'rgba(96,165,250,0.15)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y - 4, 34 + Math.sin(now * 0.008) * 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // name plate + HP
    const label = t.name + (t.locked && state.phase === 'aiming' ? ' ✔' : '');
    ctx.font = '14px ' + CFONT;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(label).width + 14;
    const ny = y - 72;
    ctx.fillStyle = isMe ? 'rgba(250,204,21,0.95)' : 'rgba(15,23,42,0.78)';
    rrect(x - tw / 2, ny - 13, tw, 19, 9.5); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = isMe ? '#1c1917' : '#ffffff';
    ctx.fillText(label, x, ny + 1);
    const bw = 40;
    const hpY = ny + 8;
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    rrect(x - bw / 2 - 1.5, hpY - 1, bw + 3, 7, 3.5); ctx.fill();
    const frac = Math.max(0, t.hp / t.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#22c55e' : (frac > 0.25 ? '#facc15' : '#ef4444');
    rrect(x - bw / 2, hpY + 0.5, Math.max(3, bw * frac), 4, 2); ctx.fill();

    if (isMe) {
      const bob = Math.sin(now * 0.006) * 3;
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 8, ny - 26 + bob); ctx.lineTo(x + 8, ny - 26 + bob); ctx.lineTo(x, ny - 16 + bob);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function drawItemIcon(id, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineWidth = 2;
    if (id === 'heal') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-2.5, -7, 5, 14); ctx.fillRect(-7, -2.5, 14, 5);
    } else if (id === 'powerup') {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(2.5, 0); ctx.lineTo(2.5, 7); ctx.lineTo(-2.5, 7); ctx.lineTo(-2.5, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    } else if (id === 'shield') {
      ctx.fillStyle = '#2563eb';
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, -5); ctx.lineTo(6, 2); ctx.lineTo(0, 8); ctx.lineTo(-6, 2); ctx.lineTo(-7, -5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#93c5fd'; ctx.fillRect(-1, -5, 2, 9);
    } else if (id === 'teleport') {
      ctx.strokeStyle = '#7c3aed';
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0.3, Math.PI * 1.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 3, Math.PI, Math.PI * 2.6); ctx.stroke();
    } else if (id === 'nowind') {
      ctx.strokeStyle = '#0f766e';
      ctx.beginPath(); ctx.moveTo(-7, -3); ctx.quadraticCurveTo(2, -6, 5, -3); ctx.moveTo(-7, 2); ctx.quadraticCurveTo(3, -1, 6, 3); ctx.stroke();
      ctx.strokeStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(7, -7); ctx.stroke();
    } else if (id === 'double') {
      ctx.fillStyle = '#1f2937';
      [-3.5, 3.5].forEach(dx => { ctx.beginPath(); ctx.arc(dx, 1, 3.6, 0, Math.PI * 2); ctx.fill(); });
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-4.5, -6, 2, 3); ctx.fillRect(2.5, -6, 2, 3);
    } else {
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.fillText('?', 0, 4);
    }
    ctx.restore();
  }

  function drawCrate(c, now) {
    const cx = c.x;
    const cy = c.y + Math.sin(now * 0.004 + c.x) * 2;
    ctx.fillStyle = 'rgba(255,240,140,0.35)';
    ctx.beginPath(); ctx.arc(cx, cy, 24 + Math.sin(now * 0.006) * 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = OUT; ctx.lineJoin = 'round';
    // box
    ctx.fillStyle = '#f9a8d4';
    rrect(cx - 13, cy - 9, 26, 22, 5); ctx.fill(); ctx.stroke();
    // lid
    ctx.fillStyle = '#f472b6';
    rrect(cx - 15, cy - 14, 30, 8, 3.5); ctx.fill(); ctx.stroke();
    // ribbon
    ctx.fillStyle = '#fde047';
    ctx.fillRect(cx - 3, cy - 13, 6, 25);
    ctx.strokeRect(cx - 3, cy - 13, 6, 25);
    // bow
    ctx.beginPath(); ctx.ellipse(cx - 6, cy - 18, 5.5, 3.6, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + 6, cy - 18, 5.5, 3.6, 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - 16, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // item badge
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 14, cy + 9, 9, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.translate(cx + 14, cy + 9); ctx.scale(0.85, 0.85);
    drawItemIcon(c.itemId, 0, 0);
    ctx.restore();
  }

  function draw() {
    const W = canvas.width;
    const H = canvas.height;
    const m = MAPS[state.settings.mapId] || MAPS.meadow;
    const sc = SCENES[state.settings.mapId] || SCENES.meadow;
    const now = performance.now();
    ctx.imageSmoothingEnabled = true;

    drawBackground(W, H, m, sc, now);

    // Camera zoom
    const scaleY = H / WORLD_H;
    if (state.camOverview) {
      state.camZoom = Math.min(W / WORLD_W, scaleY);
      state.camX = 0;
    } else {
      state.camZoom = Math.max(scaleY, Math.min(1.08, W / 960));
      const maxCam = Math.max(0, WORLD_W - W / state.camZoom);
      state.camX = Math.max(0, Math.min(maxCam, state.camX));
    }

    ctx.save();
    const offsetY = Math.max(0, (H - WORLD_H * state.camZoom) * 0.5);
    ctx.translate(-state.camX * state.camZoom, offsetY);
    ctx.scale(state.camZoom, state.camZoom);

    drawWorldBackdrop(sc, now, state.camX);
    drawTerrain(sc, now);
    drawVolcanoFx(sc, now);

    state.crates.forEach(c => drawCrate(c, now));

    state.players.forEach(t => {
      if (t.alive) drawPixelTank(t);
    });

    // Team-kill 2x reflection lightning beams
    state.beams.forEach(b => {
      ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, b.life)})`;
      ctx.lineWidth = 5;
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo((b.x1 + b.x2) / 2, Math.min(b.y1, b.y2) - 55);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    // Projectiles with glowing trails
    state.activeProjectiles.forEach(p => {
      const n = p.trail.length;
      p.trail.forEach((pt, idx) => {
        const a = (idx + 1) / Math.max(1, n);
        ctx.fillStyle = `rgba(255,200,120,${0.55 * a})`;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.5 + 3.5 * a, 0, Math.PI * 2); ctx.fill();
      });
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(p.x - 1.5, p.y - 1.5, 1.8, 0, Math.PI * 2); ctx.fill();
    });

    // Explosion particles
    state.particles.forEach(pt => {
      if (pt.kind === 'smoke') {
        ctx.globalAlpha = Math.max(0, pt.life) * 0.75;
        ctx.fillStyle = '#d1d5db';
        ctx.strokeStyle = '#6b7280';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (pt.kind === 'burst') {
        const k = 1 - Math.max(0, pt.life);
        const R = pt.r * (0.6 + k * 1.1);
        ctx.globalAlpha = Math.min(1, pt.life * 1.6);
        const star = (rOut, rIn, col) => {
          ctx.beginPath();
          for (let j = 0; j < 20; j++) {
            const a = (j / 20) * Math.PI * 2 + 0.2;
            const rr = j % 2 === 0 ? rOut : rIn;
            ctx.lineTo(pt.x + Math.cos(a) * rr, pt.y + Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fillStyle = col; ctx.fill();
        };
        ctx.lineWidth = 4; ctx.strokeStyle = OUT;
        star(R, R * 0.62, '#f97316'); ctx.stroke();
        star(R * 0.7, R * 0.42, '#fde047');
        if (pt.life > 0.25) {
          ctx.font = Math.round(R * 0.62) + 'px ' + CFONT;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.strokeText('쾅!', pt.x, pt.y);
          ctx.fillStyle = '#ffffff'; ctx.fillText('쾅!', pt.x, pt.y);
          ctx.textBaseline = 'alphabetic';
        }
      } else {
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = OUT;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * (0.6 + pt.life * 0.6), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;

    // Floating Texts
    state.floatTexts.forEach(ft => {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = '20px ' + CFONT;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // ==================== HUD & HELPERS ====================
  function spawnPixelParticles(x, y, color, count) {
    state.particles.push({ kind: 'burst', x, y, vx: 0, vy: 0, r: 14 + count * 0.9, color: '#fde047', life: 1 });
    for (let i = 0; i < 5; i++) {
      state.particles.push({ kind: 'smoke', x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 10, vx: (Math.random() - 0.5) * 30, vy: -25 - Math.random() * 30, r: 8 + Math.random() * 8, color: '#9ca3af', life: 1 });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 180;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        r: 3 + Math.random() * 4,
        color: i % 3 === 0 ? '#fde047' : (i % 3 === 1 ? '#f97316' : color),
        life: 0.7 + Math.random() * 0.5
      });
    }
  }

  function addFloatText(x, y, text, color) {
    state.floatTexts.push({ x, y, text, color, life: 1.5 });
  }

  function addLog(msg, colClass = 'text-slate-100') {
    const log = $('eventLog');
    const div = document.createElement('div');
    div.className = `px-2.5 py-1 bg-slate-950/90 border-2 border-slate-700 text-[11px] font-bold shadow ${colClass}`;
    div.textContent = msg;
    log.prepend(div);
    while (log.children.length > 5) log.lastChild.remove();
  }

  let toastTimer = null;
  function showToast(msg) {
    const box = $('toastBox');
    box.textContent = msg;
    box.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.add('hidden'), 2600);
  }

  function updateSpeedButtons() {
    const isHost = state.myToken === state.hostToken;
    document.querySelectorAll('.speedBtn').forEach(b => {
      b.disabled = !isHost;
      b.className = `speedBtn pixel-btn px-2 py-0.5 text-xs font-extrabold ${Number(b.dataset.speed) === state.playbackSpeed ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
    });
  }

  function updateHud() {
    $('phaseBadge').textContent = state.phase === 'aiming'
      ? `ROUND ${state.round} · 동시 조준`
      : `ROUND ${state.round} · 순차 발사 관람`;
    const wDir = state.wind > 3 ? '→' : (state.wind < -3 ? '←' : '•');
    $('windText').textContent = `${wDir} ${Math.abs(state.wind)}`;
    const alive = state.players.filter(p => p.alive).length;
    $('aliveText').textContent = `생존 ${alive} / ${state.players.length}명`;

    const me = getMyTank();
    if (!me) return;

    const tmStr = state.settings.mode === 'team' ? ` [${TEAM_META[me.team].name}]` : '';
    $('myTankTitle').textContent = `${me.name}${tmStr} · ${TANKS[me.tankId].name}`;
    $('myHpText').textContent = `HP ${me.hp}/${me.maxHp}`;
    $('myHpBar').style.width = `${Math.max(0, (me.hp / me.maxHp) * 100)}%`;

    const maxFuel = TANKS[me.tankId].fuel;
    const fuelPct = Math.round((me.fuel / maxFuel) * 100);
    $('myFuelText').textContent = `${fuelPct}%`;
    $('myFuelBar').style.width = `${fuelPct}%`;

    $('angleReadout').textContent = `${me.angle > 90 ? '◀ ' : '▶ '}${Math.round(me.angle > 90 ? 180 - me.angle : me.angle)}°`;
    $('powerReadout').textContent = `${Math.round(me.power)}%`;
    $('powerSlider').value = Math.round(me.power);

    $('btnLockShot').disabled = state.phase !== 'aiming' || !me.alive || me.locked;
    $('btnLockShot').textContent = !me.alive
      ? '관전 중'
      : (me.locked ? '다른 학생 대기 중...' : '조준 완료 (Enter)');

    $('activeItemText').textContent = me.activeItem
      ? `장착: ${ITEMS[me.activeItem].name}`
      : (me.shieldActive ? '🛡️ 방어막 활성' : '장착 없음');

    const slots = $('itemSlots');
    slots.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const itemId = me.items[i];
      const btn = document.createElement('button');
      if (itemId) {
        const it = ITEMS[itemId];
        btn.className = 'pixel-btn p-1.5 bg-slate-800 hover:bg-indigo-600/40 flex flex-col items-center justify-center text-center';
        btn.innerHTML = `<span class="text-xs font-extrabold text-amber-300">${it.icon}</span><span class="text-[10px] font-bold text-white truncate w-full">${i + 1}.${it.name}</span>`;
        btn.title = it.desc;
        btn.addEventListener('click', () => {
          if (state.phase === 'aiming' && me.alive && !me.locked) {
            playSfx('click');
            socket.emit('player:useItem', { slotIdx: i });
          }
        });
      } else {
        btn.className = 'p-1.5 bg-slate-900 border-2 border-dashed border-slate-700 flex flex-col items-center justify-center text-[10px] text-slate-600';
        btn.innerHTML = `<span>${i + 1}</span><span>빈 칸</span>`;
        btn.disabled = true;
      }
      slots.appendChild(btn);
    }
  }

  // ==================== SOCKET EVENTS ====================
  socket.on('lobby:update', (lb) => {
    state.lobby = lb;
    state.inGame = false;
    showView('lobby');
    renderLobby();
  });

  socket.on('round:aiming', (gameState) => {
    state.replayShots = [];
    state.activeProjectiles = [];
    applyServerState(gameState);
    if (gameState.round === 1) {
      addLog('📦 보급 상자가 맵에 떨어졌습니다! A/D로 이동해 획득하세요.', 'text-amber-300');
    }
  });

  socket.on('player:moved', ({ token, x, y, angle }) => {
    const p = state.players.find(t => t.token === token);
    if (p && token !== state.myToken) {
      p.x = x; p.y = y; p.angle = angle;
    }
  });

  socket.on('crate:picked', ({ crateId, token, name, itemId, items }) => {
    state.crates = state.crates.filter(c => c.id !== crateId);
    const p = state.players.find(t => t.token === token);
    if (p) {
      p.items = items;
      addFloatText(p.x, p.y - 26, `+${ITEMS[itemId].name}`, '#34d399');
    }
    if (token === state.myToken) {
      playSfx('pickup');
      showToast(`📦 보급 획득! [${ITEMS[itemId].name}] — ${ITEMS[itemId].desc}`);
      updateHud();
    } else {
      addLog(`📦 ${name}님이 보급 상자를 획득했습니다!`, 'text-emerald-300');
    }
  });

  socket.on('player:itemUsed', ({ token, itemId, hp, shieldActive, activeItem, items }) => {
    const p = state.players.find(t => t.token === token);
    if (!p) return;
    p.hp = hp;
    p.shieldActive = shieldActive;
    p.activeItem = activeItem;
    p.items = items;
    if (token === state.myToken) {
      playSfx('pickup');
      showToast(`아이템 사용: [${ITEMS[itemId].name}]`);
      updateHud();
    }
  });

  socket.on('player:locked', ({ token }) => {
    const p = state.players.find(t => t.token === token);
    if (p) p.locked = true;
    updateHud();
  });

  socket.on('player:connection', ({ token, name, connected }) => {
    const p = state.players.find(t => t.token === token);
    if (p) p.connected = connected;
    addLog(connected ? `🔄 ${name}님이 재접속했습니다!` : `🔌 ${name}님의 연결이 잠시 끊어졌습니다.`, connected ? 'text-emerald-300' : 'text-slate-400');
  });

  socket.on('round:resolve', ({ wind, playbackSpeed, shots }) => {
    state.phase = 'firing';
    state.wind = wind;
    state.playbackSpeed = playbackSpeed || 1;
    state.replayShots = shots || [];
    state.replayIdx = 0;
    state.activeProjectiles = [];
    state.replayWait = 0.4;
    $('aimGuideBanner').classList.add('hidden');
    $('firingControls').classList.remove('hidden');
    $('camControls').classList.add('hidden');
    $('btnHostNextRound').classList.toggle('hidden', state.myToken !== state.hostToken);
    updateSpeedButtons();
    updateHud();
  });

  socket.on('game:speedChanged', ({ speed }) => {
    state.playbackSpeed = speed;
    updateSpeedButtons();
  });

  socket.on('game:over', ({ winnerTitle, state: finalState }) => {
    state.phase = 'gameover';
    state.players = finalState.players;
    $('winnerTitle').textContent = winnerTitle;
    const sorted = [...state.players].sort((a, b) => (b.alive - a.alive) || (b.kills - a.kills) || (b.hp - a.hp));
    $('finalRanking').innerHTML = sorted.map((t, i) => `
      <div class="flex justify-between py-0.5 border-b border-slate-800">
        <span class="${t.token === state.myToken ? 'text-amber-300 font-extrabold' : 'text-slate-200'}">${i + 1}. ${t.name} (${TANKS[t.tankId].name})</span>
        <span class="text-slate-400">처치 ${t.kills} · 팀킬 ${t.teamKills}</span>
      </div>
    `).join('');
    $('btnOverReturnLobby').disabled = state.myToken !== state.hostToken;
    $('gameOverModal').classList.remove('hidden');
  });

  // ==================== DOM HANDLERS ====================
  $('btnMute').addEventListener('click', () => {
    isMuted = !isMuted;
    $('btnMute').textContent = isMuted ? '🔇 효과음 OFF' : '🔊 효과음 ON';
  });

  $('btnCreateRoom').addEventListener('click', () => {
    ensureAudio(); playSfx('click');
    const name = $('inputNickname').value.trim() || '교사';
    socket.emit('room:create', { name, tankId: 'cannon' }, (res) => {
      if (!res || !res.ok) return showEntryError(res?.error || '방 생성 실패');
      state.roomCode = res.roomCode;
      state.myToken = res.token;
      state.lobby = res.lobby;
      saveSession(res.roomCode, res.token, name);
      showView('lobby');
      renderLobby();
    });
  });

  $('btnJoinRoom').addEventListener('click', () => {
    ensureAudio(); playSfx('click');
    const name = $('inputNickname').value.trim() || '학생';
    const roomCode = $('inputRoomCode').value.trim().toUpperCase();
    if (roomCode.length < 4) return showEntryError('4자리 방 코드를 입력해 주세요.');
    socket.emit('room:join', { roomCode, name, tankId: 'cannon' }, (res) => {
      if (!res || !res.ok) return showEntryError(res?.error || '입장 실패');
      state.roomCode = res.roomCode;
      state.myToken = res.token;
      state.lobby = res.lobby;
      saveSession(res.roomCode, res.token, name);
      showView('lobby');
      renderLobby();
    });
  });

  $('btnRejoinSaved').addEventListener('click', () => {
    ensureAudio(); playSfx('pickup');
    const saved = loadSession();
    if (!saved) return;
    socket.emit('room:rejoin', { roomCode: saved.roomCode, token: saved.token }, (res) => {
      if (!res || !res.ok) {
        clearSession();
        checkSavedSessionBanner();
        return showEntryError(res?.error || '재접속 실패');
      }
      state.roomCode = res.roomCode;
      state.myToken = res.token;
      if (res.status === 'lobby') {
        state.lobby = res.lobby;
        showView('lobby');
        renderLobby();
      } else {
        applyServerState(res.state);
        showToast('🔄 기존 탱크와 아이템 상태로 복구되었습니다!');
      }
    });
  });

  $('btnClearSaved').addEventListener('click', () => {
    clearSession();
    checkSavedSessionBanner();
  });

  function showEntryError(msg) {
    const el = $('entryError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  $('btnCopyCode').addEventListener('click', () => {
    if (!state.roomCode) return;
    if (navigator.clipboard) navigator.clipboard.writeText(state.roomCode).catch(() => {});
    playSfx('click');
    $('btnCopyCode').textContent = '복사됨!';
    setTimeout(() => { $('btnCopyCode').textContent = '복사'; }, 1500);
  });

  $('btnModeTeam').addEventListener('click', () => socket.emit('room:updateSettings', { mode: 'team' }));
  $('btnModeFfa').addEventListener('click', () => socket.emit('room:updateSettings', { mode: 'ffa' }));
  document.querySelectorAll('.teamCountBtn').forEach(b => {
    b.addEventListener('click', () => socket.emit('room:updateSettings', { teamCount: Number(b.dataset.teams) }));
  });
  document.querySelectorAll('.turnTimeBtn').forEach(b => {
    b.addEventListener('click', () => socket.emit('room:updateSettings', { turnTime: Number(b.dataset.time) }));
  });
  $('btnToggleReady').addEventListener('click', () => { playSfx('click'); socket.emit('player:toggleReady'); });
  $('btnReclaimHost').addEventListener('click', () => { playSfx('click'); socket.emit('room:reclaimHost'); });
  $('btnStartGame').addEventListener('click', () => {
    playSfx('pickup');
    socket.emit('game:start', {}, (res) => {
      if (res && !res.ok) $('lobbyHint').textContent = res.error;
    });
  });

  $('powerSlider').addEventListener('input', (e) => {
    const me = getMyTank();
    if (me && state.phase === 'aiming' && !me.locked) {
      me.power = Number(e.target.value);
      updateHud();
    }
  });

  $('btnLockShot').addEventListener('click', lockMyShot);
  function lockMyShot() {
    const me = getMyTank();
    if (!me || state.phase !== 'aiming' || !me.alive || me.locked) return;
    me.locked = true;
    playSfx('click');
    socket.emit('player:lock', { x: me.x, angle: me.angle, power: me.power });
    updateHud();
  }

  document.querySelectorAll('.speedBtn').forEach(b => {
    b.addEventListener('click', () => socket.emit('game:setSpeed', { speed: Number(b.dataset.speed) }));
  });
  $('btnHostNextRound').addEventListener('click', () => socket.emit('game:nextRound'));
  $('btnOverReturnLobby').addEventListener('click', () => socket.emit('game:returnLobby'));

  $('btnCamMe').addEventListener('click', () => {
    state.camOverview = false;
    const me = getMyTank();
    if (me) centerCameraOn(me.x, 1);
  });
  $('btnCamAll').addEventListener('click', () => {
    state.camOverview = !state.camOverview;
    $('btnCamAll').textContent = state.camOverview ? '🎯 확대 보기' : '🗺️ 전체 맵';
  });

  function bindHold(elId, code) {
    const el = $(elId);
    const down = (e) => { e.preventDefault(); state.keys[code] = true; ensureAudio(); };
    const up = () => { state.keys[code] = false; };
    el.addEventListener('mousedown', down);
    el.addEventListener('touchstart', down, { passive: false });
    window.addEventListener('mouseup', up);
    window.addEventListener('touchend', up);
  }
  bindHold('btnMoveL', 'KeyA');
  bindHold('btnMoveR', 'KeyD');
  bindHold('btnAngUp', 'KeyW');
  bindHold('btnAngDn', 'KeyS');

  window.addEventListener('keydown', (e) => {
    if (!state.inGame) return;
    ensureAudio();
    if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      if (document.activeElement.tagName !== 'INPUT') e.preventDefault();
    }
    state.keys[e.code] = true;
    if (e.code === 'Space' && state.phase === 'aiming') state.spaceCharging = true;
    if (e.code === 'Enter' && state.phase === 'aiming') lockMyShot();
    if (e.code === 'Digit1') socket.emit('player:useItem', { slotIdx: 0 });
    if (e.code === 'Digit2') socket.emit('player:useItem', { slotIdx: 1 });
    if (e.code === 'Digit3') socket.emit('player:useItem', { slotIdx: 2 });
    if (e.code === 'Digit4') socket.emit('player:useItem', { slotIdx: 3 });
  });

  window.addEventListener('keyup', (e) => {
    state.keys[e.code] = false;
    if (e.code === 'Space') state.spaceCharging = false;
  });

  window.addEventListener('resize', () => {
    if (state.inGame) resizeCanvas();
  });

  window.onload = () => {
    checkSavedSessionBanner();
  };
})();
