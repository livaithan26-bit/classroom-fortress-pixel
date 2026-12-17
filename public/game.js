(() => {
  const socket = io();
  const $ = (id) => document.getElementById(id);

  // ==================== CONSTANTS ====================
  const WORLD_W = 1600;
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
  const ctx = canvas.getContext('2d');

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
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold text-white">${t.name}</span>
          <span class="w-3 h-3 inline-block border border-black" style="background:${t.color}"></span>
        </div>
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
        <div class="w-full h-4 border border-black" style="background:linear-gradient(180deg, ${m.skyTop}, ${m.skyBot} 55%, ${m.topCol} 60%, ${m.dirt})"></div>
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
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt * 1.4;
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
        if (state.keys['KeyW'] || state.keys['ArrowUp']) {
          me.angle = Math.min(180, me.angle + 72 * dt);
          changed = true;
        }
        if (state.keys['KeyS'] || state.keys['ArrowDown']) {
          me.angle = Math.max(0, me.angle - 72 * dt);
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
        if (movedPos && now - state.lastMoveEmit > 90) {
          state.lastMoveEmit = now;
          socket.emit('player:move', { x: me.x, angle: me.angle, fuel: me.fuel });
        }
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

  // ==================== 16-BIT PIXEL ART RENDERER ====================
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

  function drawPixelCloud(cx, cy, s) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(cx - 20 * s, cy, 40 * s, 10 * s);
    ctx.fillRect(cx - 12 * s, cy - 8 * s, 24 * s, 10 * s);
    ctx.fillStyle = 'rgba(203,213,225,0.75)';
    ctx.fillRect(cx - 20 * s, cy + 8 * s, 40 * s, 4 * s);
  }

  function drawPixelTank(t) {
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    const bodyCol = state.settings.mode === 'team' ? TEAM_META[t.team].color : TANKS[t.tankId].color;
    const darkCol = state.settings.mode === 'team' ? TEAM_META[t.team].dark : '#0f172a';
    const isMe = t.token === state.myToken;

    // Shield pixel ring
    if (t.shieldActive) {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 3;
      ctx.strokeRect(x - 20, y - 20, 40, 32);
    }

    // Aim trajectory preview for my tank
    if (isMe && state.phase === 'aiming') {
      const rad = (t.angle * Math.PI) / 180;
      const spd = 175 + t.power * 5.6;
      const wMul = t.activeItem === 'nowind' ? 0 : TANKS[t.tankId].windMul;
      for (let step = 1; step <= 11; step++) {
        const st = step * 0.085;
        const px = Math.round(x + Math.cos(rad) * spd * st + 0.5 * state.wind * wMul * st * st);
        const py = Math.round(y - Math.sin(rad) * spd * st + 0.5 * GRAVITY * st * st);
        ctx.fillStyle = step % 2 === 0 ? '#fde047' : '#ffffff';
        ctx.fillRect(px - 2, py - 2, 4, 4);
      }
    }

    // Pixel Barrel
    const rad = (t.angle * Math.PI) / 180;
    for (let d = 4; d <= 20; d += 3) {
      const bx = Math.round(x + Math.cos(rad) * d);
      const by = Math.round(y - 5 - Math.sin(rad) * d);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - 3, by - 3, 6, 6);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(bx - 2, by - 2, 4, 4);
    }

    // Pixel Treads (chunky black + gray wheels)
    ctx.fillStyle = '#020617';
    ctx.fillRect(x - 16, y + 1, 32, 9);
    ctx.fillStyle = '#64748b';
    for (let wx = -12; wx <= 10; wx += 6) {
      ctx.fillRect(x + wx, y + 3, 4, 5);
    }

    // Pixel Chassis & Turret (differentiated by tankId)
    ctx.fillStyle = '#020617';
    ctx.fillRect(x - 14, y - 6, 28, 8);
    ctx.fillStyle = bodyCol;
    ctx.fillRect(x - 12, y - 4, 24, 5);

    // Turret dome
    const domeW = t.tankId === 'bigfoot' ? 18 : (t.tankId === 'sniper' ? 12 : 14);
    const domeH = t.tankId === 'missile' ? 10 : 8;
    ctx.fillStyle = '#020617';
    ctx.fillRect(x - domeW / 2 - 2, y - 5 - domeH, domeW + 4, domeH + 2);
    ctx.fillStyle = bodyCol;
    ctx.fillRect(x - domeW / 2, y - 4 - domeH, domeW, domeH);
    // Pixel highlight
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x - domeW / 2 + 2, y - 3 - domeH, 6, 2);

    // Small pixel team flag
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x - 10, y - 20, 2, 10);
    ctx.fillStyle = bodyCol;
    ctx.fillRect(x - 8, y - 20, 7, 5);

    // My tank pixel arrow indicator
    if (isMe) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x - 6, y - 42, 12, 3);
      ctx.fillRect(x - 4, y - 39, 8, 3);
      ctx.fillRect(x - 2, y - 36, 4, 3);
    }

    // Pixel HP bar
    const bw = 34;
    ctx.fillStyle = '#020617';
    ctx.fillRect(x - bw / 2 - 1, y + 12, bw + 2, 7);
    ctx.fillStyle = t.hp > 35 ? '#22c55e' : '#ef4444';
    ctx.fillRect(x - bw / 2, y + 13, Math.round(bw * (t.hp / t.maxHp)), 5);

    // Nameplate
    ctx.font = 'bold 11px Malgun Gothic, sans-serif';
    ctx.textAlign = 'center';
    const label = t.name + (t.locked && state.phase === 'aiming' ? ' ✔' : '');
    ctx.fillStyle = '#020617';
    ctx.fillText(label, x + 1, y - 24);
    ctx.fillStyle = isMe ? '#fde047' : '#ffffff';
    ctx.fillText(label, x, y - 25);
  }

  function draw() {
    const W = canvas.width;
    const H = canvas.height;
    const m = MAPS[state.settings.mapId] || MAPS.meadow;

    // Banded 16-bit Sky
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, m.skyTop);
      grad.addColorStop(1, m.skyBot);
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, W, H);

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
    ctx.translate(-Math.round(state.camX * state.camZoom), Math.round(offsetY));
    ctx.scale(state.camZoom, state.camZoom);

    // Pixel Clouds
    drawPixelCloud(210, 95, 2.2);
    drawPixelCloud(620, 70, 2.6);
    drawPixelCloud(1060, 110, 2.0);
    drawPixelCloud(1420, 82, 2.4);

    // Distant Pixel Mountains (parallax background)
    ctx.fillStyle = m.mtn;
    for (let x = 0; x < WORLD_W; x += 24) {
      const mh = 180 + Math.sin(x * 0.008) * 70 + Math.cos(x * 0.02) * 35;
      ctx.fillRect(x, WORLD_H - mh, 24, mh);
    }

    // Chunky 16-bit Pixel Terrain (stepped columns)
    for (let x = 0; x < WORLD_W; x += PIXEL_STEP) {
      const ty = Math.round(state.terrain[x] / PIXEL_STEP) * PIXEL_STEP;
      if (ty >= WORLD_H) continue;
      // Dirt body
      ctx.fillStyle = m.dirt;
      ctx.fillRect(x, ty + 10, PIXEL_STEP, WORLD_H - ty);
      // Pixel rock speckles
      ctx.fillStyle = m.rock;
      if ((x / PIXEL_STEP) % 2 === 0) {
        ctx.fillRect(x, ty + 24, PIXEL_STEP, 10);
        ctx.fillRect(x, ty + 62, PIXEL_STEP, 14);
      } else {
        ctx.fillRect(x, ty + 42, PIXEL_STEP, 12);
        ctx.fillRect(x, ty + 88, PIXEL_STEP, 10);
      }
      // Top grass/crust
      ctx.fillStyle = m.topCol;
      ctx.fillRect(x, ty, PIXEL_STEP, 10);
      ctx.fillStyle = m.topHi;
      ctx.fillRect(x, ty, PIXEL_STEP, 3);
    }

    // Supply Crates (16-bit wooden pixel box)
    state.crates.forEach(c => {
      const cx = Math.round(c.x);
      const cy = Math.round(c.y);
      ctx.fillStyle = '#020617';
      ctx.fillRect(cx - 13, cy - 13, 26, 26);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx - 11, cy - 11, 22, 22);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx - 9, cy - 9, 18, 18);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ITEMS[c.itemId]?.icon || '?', cx, cy + 4);
    });

    // Tanks
    state.players.forEach(t => {
      if (t.alive) drawPixelTank(t);
    });

    // Team-kill 2x reflection pixel lightning beams
    state.beams.forEach(b => {
      ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, b.life)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo((b.x1 + b.x2) / 2, Math.min(b.y1, b.y2) - 55);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    });

    // Pixel Projectiles
    state.activeProjectiles.forEach(p => {
      p.trail.forEach((pt, idx) => {
        ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.75)' : 'rgba(251,146,60,0.7)';
        const sz = idx > 10 ? 6 : 4;
        ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      });
      ctx.fillStyle = '#020617';
      ctx.fillRect(Math.round(p.x - 6), Math.round(p.y - 6), 12, 12);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - 4), Math.round(p.y - 4), 8, 8);
    });

    // Pixel Explosion Particles (square blocks)
    state.particles.forEach(pt => {
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      const sz = Math.round(pt.r * 2);
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), sz, sz);
    });
    ctx.globalAlpha = 1;

    // Floating Texts
    state.floatTexts.forEach(ft => {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = 'bold 14px Malgun Gothic, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(ft.text, ft.x + 2, ft.y + 2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // ==================== HUD & HELPERS ====================
  function spawnPixelParticles(x, y, color, count) {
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

    $('angleReadout').textContent = `${Math.round(me.angle)}°`;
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
    $('btnMute').textContent = isMuted ? '🔇 8-BIT SFX OFF' : '🔊 8-BIT SFX ON';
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
