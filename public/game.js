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
    driller: { id: 'driller', name: '드릴',     desc: '땅 깊게 파기', hp: 105, fuel: 100, windMul: 0.9, color: '#eab308' },
    homing:  { id: 'homing',  name: '유도',     desc: '자동 유도·약한 피해', hp: 90, fuel: 110, windMul: 0.8, color: '#22d3ee' },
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
    document.body.classList.toggle('in-game', name === 'game');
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
    $('botBox').classList.toggle('hidden', !isHost);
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
        <img src="/img/tank_${t.id}.png" alt="" class="w-full h-auto" style="height:70px;object-fit:contain;filter:drop-shadow(0 3px 0 rgba(42,29,69,.5))" />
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
        <div class="w-full border-2 rounded-xl" style="height:56px;border-color:#2a1d45;background:url('/img/bg_${m.id}.jpg') center 70% / cover, linear-gradient(180deg, ${m.skyTop}, ${m.skyBot})"></div>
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
          ${(isHost && !pIsHost && p.connected && !p.isBot) ? `<button data-give-host="${p.token}" class="px-1.5 py-0.5 bg-slate-800 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-[10px] font-bold">방장 넘기기</button>` : ''}
          ${(isHost && !pIsMe && p.token !== lb.creatorToken) ? `<button data-kick="${p.token}" data-kick-name="${p.name}" style="background:#ff6b6b;color:#2a1d45;border:2px solid #2a1d45;border-radius:8px" class="px-1.5 py-0.5 text-[10px] font-bold">강퇴</button>` : ''}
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
    list.querySelectorAll('[data-kick]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm(`${btn.dataset.kickName} 님을 대기실에서 내보낼까요?`)) return;
        playSfx('click');
        socket.emit('room:kick', { targetToken: btn.dataset.kick }, (res) => {
          if (res && !res.ok) showToast(res.error);
          else if (res && res.ok) showToast(`${res.name} 님을 내보냈습니다.`);
        });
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

  function deformTerrainClient(cx, cy, radius, digMul = 1) {
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(WORLD_W - 1, Math.ceil(cx + radius));
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = Math.sqrt(Math.max(0, radius * radius - dx * dx)) * digMul;
      const bot = Math.round(cy + dy);
      if (bot > state.terrain[x]) state.terrain[x] = Math.min(WORLD_H + 30, bot);
    }
  }

  function launchReplayShot(shot) {
    const shooter = state.players.find(p => p.token === shot.shooterToken);
    if (shooter) {
      shooter.angle = shot.angle;
      shooter.fireT = performance.now();
      centerCameraOn(shooter.x, 0.45);
      // 포구 불꽃
      const rad = (shot.angle * Math.PI) / 180;
      const tipX = shooter.x + Math.cos(rad) * 46, tipY = shooter.y - 18 - Math.sin(rad) * 46;
      state.particles.push({ kind: 'muzzle', x: tipX, y: tipY, vx: 0, vy: 0, r: 46, life: 1, rot: -rad });
      state.particles.push({ kind: 'fx', id: 'smoke', x: tipX, y: tipY, vx: Math.cos(rad) * 30, vy: -20, r: 34, life: 1, rot: 0, grow: 30 });
      addShake(3);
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
        tankId: shot.tankId,
        pathIdx: 0,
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
    deformTerrainClient(p.impactX, p.impactY, p.blast, p.dig || 1);
    spawnPixelParticles(p.impactX, p.impactY, p.color, 26);
    spawnExplosionFx(p.impactX, p.impactY, p.blast, (p.hits || []).length > 0);

    (p.hits || []).forEach(h => {
      const target = state.players.find(t => t.token === h.targetToken);
      if (target) {
        target.hp = h.hpAfter;
        if (h.died) target.alive = false;
        target.hitT = performance.now();
        const crit = h.dmg >= 35;
        addFloatText(target.x, target.y - 30, crit ? `치명타! -${h.dmg}` : `-${h.dmg}`, crit ? '#ffd166' : '#ff7b7b', { big: true });
        state.particles.push({ kind: 'fx', id: 'sparkle', x: target.x, y: target.y - 10, vx: 0, vy: 0, r: 70, life: 1, rot: Math.random() * 6 });
        addShake(crit ? 14 : 9);
        if (h.died) {
          spawnPixelParticles(target.x, target.y, '#ef4444', 32);
          state.particles.push({ kind: 'ko', x: target.x, y: target.y - 30, vx: 0, vy: 0, r: 80, life: 1 });
          addShake(18);
        }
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
      if (pt.kind === 'flash') { pt.life -= dt * 6; } else if (pt.kind === 'fx' || pt.kind === 'muzzle' || pt.kind === 'boom' || pt.kind === 'ring' || pt.kind === 'ko') {
        pt.x += (pt.vx || 0) * dt;
        pt.y += (pt.vy || 0) * dt;
        if (pt.grow) pt.r += pt.grow * dt;
        pt.life -= dt * (pt.kind === 'muzzle' ? 7 : pt.kind === 'boom' ? 1.6 : pt.kind === 'ring' ? 2.6 : pt.kind === 'ko' ? 0.6 : 1.4);
      } else if (pt.kind === 'chunk') {
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 520 * dt; pt.rot += pt.vr * dt;
        pt.life -= dt * 1.1;
      } else if (pt.kind === 'burst') {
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
    if (state.shake) { state.shake *= Math.exp(-dt * 9); if (state.shake < 0.3) state.shake = 0; }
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
      $('timerText').textContent = rem.toFixed(1);
      const tt = (state.settings && state.settings.turnTime) || 20;
      $('timerRing').style.strokeDashoffset = String(100.5 * (1 - Math.min(1, rem / tt)));
      $('timerChip').classList.toggle('urgent', rem <= 5);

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

          let pathDone = false;
          if (p.path && p.path.length) {
            // 유도 미사일: 서버가 계산한 궤적을 그대로 따라감
            p.pathIdx += sdt / 0.05;
            const i0 = Math.min(p.path.length - 1, Math.floor(p.pathIdx));
            const i1 = Math.min(p.path.length - 1, i0 + 1);
            const f = Math.min(1, p.pathIdx - i0);
            const nx = p.path[i0][0] + (p.path[i1][0] - p.path[i0][0]) * f;
            const ny = p.path[i0][1] + (p.path[i1][1] - p.path[i0][1]) * f;
            p.curVx = (nx - p.x) / Math.max(1e-4, sdt);
            p.curVy = (ny - p.y) / Math.max(1e-4, sdt);
            p.x = nx; p.y = ny;
            pathDone = p.pathIdx >= p.path.length - 1;
          } else {
            p.curVx += state.wind * p.windMul * sdt;
            p.curVy += GRAVITY * sdt;
            p.x += p.curVx * sdt;
            p.y += p.curVy * sdt;
          }

          const reachedImpact = pathDone || (p.hit && Math.hypot(p.x - p.impactX, p.y - p.impactY) < 18);
          const pastGround = !p.path && p.y >= getTerrainY(p.x);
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

  // ===== 제미나이로 만든 흙 질감 =====
  const TEX_IMG = {};
  ['meadow', 'cliffs', 'islands', 'volcano'].forEach(id => {
    const im = new Image();
    im.onerror = () => { TEX_IMG[id] = null; };
    im.src = `/img/tex_${id}.jpg`;
    TEX_IMG[id] = im;
  });

  // ===== 제미나이로 만든 맵 배경 그림 =====
  const BG_IMG = {};
  ['meadow', 'cliffs', 'islands', 'volcano'].forEach(id => {
    const im = new Image();
    im.src = `/img/bg_${id}.jpg`;
    BG_IMG[id] = im;
  });
  function bgReady(id) {
    const im = BG_IMG[id];
    return im && im.complete && im.naturalWidth > 0;
  }

  function drawBackground(W, H, m, sc, now) {
    const mapId = state.settings.mapId;
    if (bgReady(mapId)) {
      const im = BG_IMG[mapId];
      const s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * 1.08;
      const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
      const maxCam = Math.max(1, WORLD_W - W / (state.camZoom || 1));
      const t = Math.max(0, Math.min(1, state.camX / maxCam));
      ctx.drawImage(im, -(dw - W) * t, H - dh, dw, dh);
      return;
    }
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, sc.sky[0]);
    sky.addColorStop(0.6, sc.sky[1]);
    sky.addColorStop(1, sc.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
  }

  function drawWorldBackdrop(sc, now, parallaxCam) {
    if (bgReady(state.settings.mapId)) {
      // 배경 그림이 있으면 화산 연기만 그리고 나머지(해·구름·먼 산)는 그림으로 대신함
      if (sc.smoke) {
        for (let i = 0; i < 7; i++) {
          const t = ((now * 0.00004 + i / 7) % 1);
          const x = WORLD_W * 0.33 + i * 90 * WSCALE + Math.sin(now * 0.0004 + i) * 30;
          const y = 260 - t * 240;
          ctx.fillStyle = `rgba(40,20,20,${0.3 * (1 - t)})`;
          ctx.beginPath(); ctx.arc(x, y, 40 + t * 90, 0, Math.PI * 2); ctx.fill();
        }
      }
      return;
    }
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
    const mapIdT = state.settings.mapId;
    const texIm = TEX_IMG[mapIdT];
    const useTex = texIm && texIm.complete && texIm.naturalWidth > 0;
    if (useTex) {
      // 제미나이로 만든 흙 질감을 타일처럼 반복해서 채움
      const pat = ctx.createPattern(texIm, 'repeat');
      const k = 300 / texIm.naturalWidth;
      if (pat.setTransform) pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      ctx.fillStyle = pat;
      ctx.fill();
    } else {
      const sg = ctx.createLinearGradient(0, 220, 0, WORLD_H);
      sg.addColorStop(0, sc.soil[0]);
      sg.addColorStop(0.45, sc.soil[1]);
      sg.addColorStop(1, sc.soil[2]);
      ctx.fillStyle = sg;
      ctx.fill();
    }
    ctx.save();
    ctx.clip();
    if (useTex) {
      // 깊을수록 살짝 어둡게
      const dg = ctx.createLinearGradient(0, 300, 0, WORLD_H + 40);
      dg.addColorStop(0, 'rgba(20,10,30,0)');
      dg.addColorStop(1, 'rgba(20,10,30,0.45)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H + 80);
      ctx.restore();
    } else {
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
    }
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

  // ===== 탱크 5종: 실루엣·표정이 모두 다른 카툰 디자인 =====
  const TANK_PIVOT = {
    cannon: [0, -10],
    missile: [-8, -8],
    multi: [0, -15],
    bigfoot: [-5, -19],
    sniper: [-3, -6],
    driller: [-6, -10],
    homing: [-2, -9]
  };

  function tankEyes(ex, ey, style, look, size) {
    const k = size || 1;
    const lx = look[0], ly = look[1];
    const eye = (dx, closed) => {
      const cx = ex + dx * k;
      if (closed) {
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(cx, ey + 0.5 * k, 2.6 * k, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        ctx.lineCap = 'butt';
        return;
      }
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.ellipse(cx, ey, 3.3 * k, 3.9 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const px = cx + lx * 1.2 * k, py = ey + 0.4 * k + ly * 1.3 * k;
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(px, py, (style === 'sparkle' ? 2.5 : 2.0) * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(px - 0.8 * k, py - 0.9 * k, 0.8 * k, 0, Math.PI * 2); ctx.fill();
      if (style === 'sparkle') { ctx.beginPath(); ctx.arc(px + 0.9 * k, py + 0.8 * k, 0.45 * k, 0, Math.PI * 2); ctx.fill(); }
    };
    eye(-4.1, false);
    eye(4.1, style === 'wink');
    // 눈썹
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    if (style === 'angry') {
      ctx.beginPath(); ctx.moveTo(ex - 7 * k, ey - 5.5 * k); ctx.lineTo(ex - 1.5 * k, ey - 3.8 * k); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex + 7 * k, ey - 5.5 * k); ctx.lineTo(ex + 1.5 * k, ey - 3.8 * k); ctx.stroke();
    } else if (style === 'determined') {
      ctx.beginPath(); ctx.moveTo(ex - 7 * k, ey - 4.6 * k); ctx.lineTo(ex - 1.5 * k, ey - 5.4 * k); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex + 7 * k, ey - 4.6 * k); ctx.lineTo(ex + 1.5 * k, ey - 5.4 * k); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // 볼터치 + 입
    ctx.fillStyle = 'rgba(255,120,150,0.55)';
    ctx.beginPath(); ctx.ellipse(ex - 8 * k, ey + 3.6 * k, 2.3 * k, 1.3 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(ex + 8 * k, ey + 3.6 * k, 2.3 * k, 1.3 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath();
    if (style === 'angry') { ctx.moveTo(ex - 1.8 * k, ey + 4.6 * k); ctx.lineTo(ex + 1.8 * k, ey + 4.2 * k); }
    else if (style === 'sparkle') { ctx.arc(ex, ey + 3.2 * k, 2.4 * k, 0.1 * Math.PI, 0.9 * Math.PI); }
    else if (style === 'determined') { ctx.arc(ex + 0.5 * k, ey + 5.6 * k, 1.8 * k, 1.2 * Math.PI, 1.8 * Math.PI); }
    else { ctx.arc(ex, ey + 3.4 * k, 2 * k, 0.15 * Math.PI, 0.85 * Math.PI); }
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function treads(x0, x1, y, h, wheels) {
    ctx.fillStyle = '#5b5476'; ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
    rrect(x0, y, x1 - x0, h, h / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    const step = (x1 - x0 - h) / (wheels - 1);
    for (let i = 0; i < wheels; i++) {
      ctx.beginPath(); ctx.arc(x0 + h / 2 + i * step, y + h / 2, h * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  function wheel(cx, cy, r, hub) {
    ctx.fillStyle = '#4b4560'; ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6b6485';
    const n = Math.max(6, Math.round(r));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (r - 1.6), cy + Math.sin(a) * (r - 1.6), 1.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = hub || '#fef3c7';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
  }

  function star5(cx, cy, r, col) {
    ctx.fillStyle = col; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const a = -Math.PI / 2 + j * Math.PI / 5;
      const rr = j % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // 몸체(바라보는 방향 = 오른쪽 기준으로 그림, 왼쪽을 보면 좌우 반전)
  function drawTankBody(type, col) {
    const hi = shade(col, 0.5);
    const lo = shade(col, -0.25);
    const look = drawTankBody.look || [1, 0];
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT;
    if (type === 'cannon') {
      // 기본형 탱크: 넓은 무한궤도 + 둥근 돔 + 별 마크
      treads(-19, 19, 3, 11, 4);
      ctx.fillStyle = col; ctx.lineWidth = 2.2;
      rrect(-17, -5, 34, 10, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; rrect(-13, -3.5, 20, 2.4, 1.2); ctx.fill();
      ctx.fillStyle = lo; [-12, -6, 6, 12].forEach(x => { ctx.beginPath(); ctx.arc(x, 2, 1.1, 0, Math.PI * 2); ctx.fill(); });
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, -5, 12, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(-5.5, -12.5, 3.4, 1.9, -0.5, 0, Math.PI * 2); ctx.fill();
      star5(0, 0.5, 3.4, '#fde047');
      tankEyes(1, -9.5, 'normal', look, 0.95);
    } else if (type === 'missile') {
      // 미사일 트럭: 바퀴 3개 + 앞쪽 운전석 창문(화난 눈) + 뒤쪽 발사대
      ctx.fillStyle = '#4b4560'; ctx.lineWidth = 2;
      rrect(-20, 2, 40, 5, 2.5); ctx.fill(); ctx.stroke();
      wheel(-13, 9.5, 4.5); wheel(-2, 9.5, 4.5); wheel(13, 9.5, 4.5);
      ctx.fillStyle = lo; ctx.lineWidth = 2.2;
      rrect(-20, -6, 24, 9, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fde047';
      for (let x = -17; x < 2; x += 6) { ctx.beginPath(); ctx.moveTo(x, 3); ctx.lineTo(x + 3, -6); ctx.lineTo(x + 5, -6); ctx.lineTo(x + 2, 3); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2; rrect(-20, -6, 24, 9, 3); ctx.stroke();
      ctx.fillStyle = col;
      rrect(2, -17, 18, 20, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#bfe9ff';
      rrect(5, -14, 12, 9, 3.5); ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(6.5, -13, 2, 6);
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(19, -2, 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      tankEyes(11, -9.8, 'angry', look, 0.62);
    } else if (type === 'multi') {
      // 멀티: 무당벌레 등껍질 + 더듬이 2개 + 땡땡이 무늬
      treads(-15, 15, 5, 9, 3);
      ctx.fillStyle = col; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(0, 1, 19, 15, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = lo; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 1); ctx.stroke();
      ctx.fillStyle = hi;
      [[-10, -5, 3], [-6, -10, 2.2], [9, -6, 2.8], [5, -11, 2], [-13, -1, 1.8], [13, -1, 2]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      [[-5, -22], [5, -22]].forEach(([ax, ay], i) => {
        ctx.beginPath(); ctx.moveTo(i ? 3 : -3, -13); ctx.quadraticCurveTo(ax * 1.4, -18, ax, ay); ctx.stroke();
        ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(ax, ay, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      tankEyes(6, -3.5, 'sparkle', look, 1.0);
    } else if (type === 'bigfoot') {
      // 빅풋: 몬스터 트럭 (큰 바퀴 + 스프링 + 들린 차체 + 롤바)
      ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1.6;
      [-12, 12].forEach(wx => {
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) ctx.lineTo(wx + (k % 2 ? 2.5 : -2.5), 1 - k * 1.6);
        ctx.stroke();
      });
      wheel(-12, 3, 11, '#fde047'); wheel(12, 3, 11, '#fde047');
      ctx.fillStyle = col; ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
      rrect(-19, -17, 38, 11, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; rrect(-15, -15.5, 16, 2.2, 1.1); ctx.fill();
      ctx.fillStyle = OUT; rrect(-19, -9, 38, 2, 1); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-14, -17); ctx.lineTo(-11, -24); ctx.lineTo(3, -24); ctx.lineTo(6, -17); ctx.stroke();
      ctx.fillStyle = '#fef9c3'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(18, -13, 2.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      tankEyes(9, -12.5, 'determined', look, 0.62);
    } else if (type === 'driller') {
      // 드릴: 앞쪽에 큰 드릴 + 헬멧 램프
      treads(-18, 14, 3, 11, 4);
      ctx.fillStyle = col; ctx.lineWidth = 2.2;
      rrect(-17, -12, 28, 16, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a1d45';
      for (let x = -14; x < 9; x += 6) { ctx.beginPath(); ctx.moveTo(x, 3); ctx.lineTo(x + 3, -4); ctx.lineTo(x + 5, -4); ctx.lineTo(x + 2, 3); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2; rrect(-17, -12, 28, 16, 6); ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.moveTo(11, -8); ctx.lineTo(27, -2); ctx.lineTo(11, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.4;
      [14, 18, 22].forEach(x => { ctx.beginPath(); ctx.moveTo(x, -7 + (x - 11) * 0.37); ctx.lineTo(x + 2, 3 - (x - 9) * 0.37); ctx.stroke(); });
      ctx.fillStyle = '#fef08a'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(-6, -15, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      tankEyes(-1, -6.5, 'determined', look, 0.7);
    } else if (type === 'homing') {
      // 유도: 레이더 접시 + 안테나 불빛
      treads(-18, 18, 3, 11, 4);
      ctx.fillStyle = col; ctx.lineWidth = 2.2;
      rrect(-16, -6, 32, 11, 5.5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-1, -6, 11, 9, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e0fbff';
      ctx.beginPath(); ctx.ellipse(-9, -19, 6, 3.5, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(-9, -19); ctx.stroke();
      ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(-9, -19, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5eead4'; ctx.fillRect(-12, 0, 22, 2);
      tankEyes(1, -9, 'normal', look, 0.85);
    } else {
      // 스나이퍼: 낮고 긴 차체 + 위장 무늬 + 풀잎 위장망 + 윙크
      treads(-22, 22, 4, 10, 5);
      ctx.fillStyle = col; ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
      rrect(-22, -3, 44, 9, 4.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = lo;
      [[-15, 1, 4, 2.2], [-3, 2, 3.4, 1.8], [12, 0.5, 4.5, 2], [17, 3, 2.5, 1.4]].forEach(([x, y, rx, ry]) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2); ctx.fill(); });
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(-3, -3, 11, 8, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4ade80'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
      [[-11, -9, -0.6], [-6, -12, -0.2], [0, -12.5, 0.3], [5, -9, 0.7]].forEach(([x, y, a]) => { ctx.beginPath(); ctx.ellipse(x, y, 3.4, 1.6, a, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
      tankEyes(-2, -5.8, 'wink', look, 0.78);
    }
    return 0;
  }

  // 포신(실제 조준 각도 그대로 그림)
  function drawTankBarrel(type, rad, pivotX, pivotY, col) {
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(-rad);
    ctx.lineWidth = 2;
    ctx.strokeStyle = OUT;
    ctx.lineJoin = 'round';
    const light = shade(col, 0.55);
    if (type === 'missile') {
      ctx.fillStyle = '#6b6485';
      rrect(-3, -6.5, 20, 13, 3.5); ctx.fill(); ctx.stroke();
      [-3.6, 0, 3.6].forEach(dy => {
        ctx.fillStyle = '#ffffff'; rrect(14, dy - 1.5, 6, 3, 1.4); ctx.fill(); ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath(); ctx.moveTo(20, dy - 1.5); ctx.quadraticCurveTo(24, dy, 20, dy + 1.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      });
    } else if (type === 'multi') {
      [-0.22, 0, 0.22].forEach(a => {
        ctx.save(); ctx.rotate(a);
        ctx.fillStyle = light; rrect(2, -1.9, 17, 3.8, 1.9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(19, 0, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      });
      ctx.fillStyle = shade(col, -0.2);
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (type === 'bigfoot') {
      ctx.fillStyle = light; rrect(0, -4.5, 13, 9, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; rrect(11, -6.5, 7, 13, 3.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(18, 0, 1.4, 4, 0, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'sniper') {
      ctx.fillStyle = light; rrect(2, -1.6, 34, 3.2, 1.6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = OUT; rrect(8, -6, 11, 3.6, 1.6); ctx.fill();
      ctx.fillStyle = '#a5f3fc'; ctx.beginPath(); ctx.arc(19, -4.2, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; rrect(33, -2.6, 5, 5.2, 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = light; rrect(2, -3.2, 19, 6.4, 3.2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; rrect(18, -4.5, 5.5, 9, 2.6); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // ===== 제미나이로 만든 탱크 이미지 =====
  const TANK_IMG = {};
  // 포신이 붙는 위치 (이미지 안에서의 비율, 오른쪽을 볼 때 기준)
  const SPRITE_PIVOT = {
    cannon: [0.60, 0.26], missile: [0.30, 0.22], multi: [0.42, 0.22], bigfoot: [0.42, 0.22],
    sniper: [0.52, 0.24], driller: [0.38, 0.20], homing: [0.55, 0.32]
  };
  const SPRITE_H = 36;
  ['cannon', 'missile', 'multi', 'bigfoot', 'sniper', 'driller', 'homing'].forEach(id => {
    const im = new Image();
    im.src = `/img/tank_${id}.png`;
    TANK_IMG[id] = im;
  });
  function spriteReady(type) {
    const im = TANK_IMG[type];
    return im && im.complete && im.naturalWidth > 0;
  }

  function drawSpriteBarrel(type, rad, px, py, col) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-rad);
    ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.lineJoin = 'round';
    const len = type === 'sniper' ? 30 : (type === 'bigfoot' ? 18 : 22);
    const th = type === 'sniper' ? 3.4 : (type === 'bigfoot' ? 8 : 6);
    const grad = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
    grad.addColorStop(0, shade(col, 0.55)); grad.addColorStop(1, shade(col, -0.25));
    ctx.fillStyle = grad;
    if (type === 'multi') {
      [-0.2, 0, 0.2].forEach(a => { ctx.save(); ctx.rotate(a); rrect(0, -2, len - 3, 4, 2); ctx.fill(); ctx.stroke(); ctx.restore(); });
    } else {
      rrect(0, -th / 2, len, th, th / 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      rrect(len - 4, -th / 2 - 1.2, 5, th + 2.4, 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // 탱크 한 대 그리기 (몸체는 바라보는 방향으로 반전, 포신은 실제 각도)
  function drawTankAt(type, col, angleDeg, tilt) {
    const rad = (angleDeg * Math.PI) / 180;
    const face = angleDeg > 90 ? -1 : 1;
    if (spriteReady(type)) {
      const im = TANK_IMG[type];
      const h = SPRITE_H, w = h * im.naturalWidth / im.naturalHeight;
      const [fx, fy] = SPRITE_PIVOT[type] || [0.5, 0.25];
      const px = (fx - 0.5) * w * face, py = 14 - h + fy * h;
      drawSpriteBarrel(type, rad + (tilt || 0), px, py, TANKS[type] ? TANKS[type].color : col);
      ctx.save();
      ctx.scale(face, 1);
      ctx.drawImage(im, -w / 2, 14 - h, w, h);
      ctx.restore();
      return;
    }
    const [pxr, py] = TANK_PIVOT[type] || [0, -9];
    const look = [Math.abs(Math.cos(rad)), -Math.sin(rad)];
    drawTankBarrel(type, rad + (tilt || 0), pxr * face, py, col);
    ctx.save();
    ctx.scale(face, 1);
    drawTankBody.look = look;
    drawTankBody(type, col);
    ctx.restore();
  }

  function tankPortraitLarge(type, col) {
    const pc = document.createElement('canvas');
    pc.width = 360; pc.height = 252;
    const saved = ctx;
    ctx = pc.getContext('2d');
    ctx.translate(180, 165);
    ctx.scale(5.6, 5.6);
    drawTankAt(type, col, 40);
    ctx = saved;
    return pc.toDataURL();
  }

  const portraitCache = {};
  function tankPortrait(type, col) {
    const key = type + col;
    if (portraitCache[key]) return portraitCache[key];
    const pc = document.createElement('canvas');
    pc.width = 120; pc.height = 84;
    const saved = ctx;
    ctx = pc.getContext('2d');
    ctx.translate(60, 54);
    ctx.scale(2.0, 2.0);
    drawTankAt(type, col, 35);
    ctx = saved;
    portraitCache[key] = pc.toDataURL();
    return portraitCache[key];
  }

  // ===== 내 탱크 옆 파워 게이지 (조준 중에만) =====
  function drawPowerGauge(t, now) {
    const face = t.angle > 90 ? -1 : 1;
    let gx = t.x - face * 50 - 9;
    if (gx < 6 || gx + 18 > WORLD_W - 6) gx = t.x + face * 50 - 9; // 맵 끝이면 반대쪽에 표시
    const gh = 86, gw = 18;
    const gy = t.y - 78;
    const p = Math.max(0, Math.min(100, t.power)) / 100;
    const charging = state.spaceCharging;
    ctx.save();
    if (charging) {
      ctx.shadowColor = 'rgba(255,209,102,0.9)';
      ctx.shadowBlur = 14 + Math.sin(now * 0.02) * 4;
    }
    ctx.fillStyle = 'rgba(42,29,69,0.85)';
    rrect(gx - 3, gy - 3, gw + 6, gh + 6, 11); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    rrect(gx, gy, gw, gh, 8); ctx.clip();
    ctx.fillStyle = '#1b1430'; ctx.fillRect(gx, gy, gw, gh);
    const g = ctx.createLinearGradient(0, gy + gh, 0, gy);
    g.addColorStop(0, '#5ee0a0'); g.addColorStop(0.55, '#ffd166'); g.addColorStop(1, '#ff6b6b');
    ctx.fillStyle = g;
    ctx.fillRect(gx, gy + gh * (1 - p), gw, gh * p);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(gx + 3, gy + gh * (1 - p) + 2, 3, Math.max(0, gh * p - 4));
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    [0.25, 0.5, 0.75].forEach(f => ctx.fillRect(gx, gy + gh * (1 - f), gw * 0.45, 1.5));
    ctx.restore();
    ctx.strokeStyle = OUT; ctx.lineWidth = 3;
    rrect(gx, gy, gw, gh, 8); ctx.stroke();
    // 지난번 파워 표시
    if (typeof state.lastPower === 'number') {
      const ly = gy + gh * (1 - state.lastPower / 100);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(gx - 7, ly - 4); ctx.lineTo(gx - 1, ly); ctx.lineTo(gx - 7, ly + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = '10px ' + CFONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeText('지난번', gx - 9, ly); ctx.fillText('지난번', gx - 9, ly);
    }
    // 숫자
    const big = charging ? 22 + Math.sin(now * 0.03) * 1.5 : 18;
    ctx.font = Math.round(big) + 'px ' + CFONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.fillStyle = p > 0.8 ? '#ff8f8f' : (p > 0.45 ? '#ffd166' : '#8ff0c0');
    const label = String(Math.round(t.power));
    ctx.strokeText(label, gx + gw / 2, gy - 8); ctx.fillText(label, gx + gw / 2, gy - 8);
    if (charging) {
      ctx.font = '11px ' + CFONT; ctx.fillStyle = '#ffffff'; ctx.lineWidth = 3;
      ctx.strokeText('파워!', gx + gw / 2, gy + gh + 16); ctx.fillText('파워!', gx + gw / 2, gy + gh + 16);
    }
    ctx.restore();
  }

  // ===== 제미나이로 만든 전투 효과 그림 =====
  const FX_IMG = {};
  ['explosion', 'shockwave', 'smoke', 'muzzle', 'dirt', 'sparkle', 'shield', 'dizzy'].forEach(id => {
    const im = new Image();
    im.src = `/img/fx_${id}.png`;
    FX_IMG[id] = im;
  });
  function fxReady(id) { const im = FX_IMG[id]; return im && im.complete && im.naturalWidth > 0; }
  function drawFx(id, x, y, size, rot, alpha) {
    if (!fxReady(id)) return false;
    const im = FX_IMG[id];
    const w = size, h = size * im.naturalHeight / im.naturalWidth;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }
  function addShake(mag) { state.shake = Math.max(state.shake || 0, mag); }

  // ===== 탱크별 포탄 디자인 =====
  const TRAIL_COL = {
    cannon: [255, 220, 140], missile: [255, 140, 60], multi: [216, 150, 255], bigfoot: [255, 190, 90],
    sniper: [220, 255, 240], driller: [170, 120, 70], homing: [90, 230, 255]
  };
  function drawProjectile(p, now) {
    const type = p.tankId || 'cannon';
    const ang = Math.atan2(p.curVy || 0, p.curVx || 1);
    const tc = TRAIL_COL[type] || TRAIL_COL.cannon;
    const n = p.trail.length;
    p.trail.forEach((pt, idx) => {
      const a = (idx + 1) / Math.max(1, n);
      if (type === 'missile') {
        ctx.fillStyle = `rgba(${idx % 2 ? '255,90,40' : '255,200,80'},${0.75 * a})`;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 2 + 5 * a, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(200,200,210,${0.25 * (1 - a)})`;
        ctx.beginPath(); ctx.arc(pt.x, pt.y - 2, 4 + 6 * (1 - a), 0, Math.PI * 2); ctx.fill();
      } else if (type === 'sniper') {
        if (idx > 0) {
          ctx.strokeStyle = `rgba(${tc},${0.7 * a})`; ctx.lineWidth = 2.5 * a;
          ctx.beginPath(); ctx.moveTo(p.trail[idx - 1].x, p.trail[idx - 1].y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
        }
      } else if (type === 'homing') {
        if (idx % 2 === 0) { ctx.fillStyle = `rgba(${tc},${0.8 * a})`; ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.5 + 2.5 * a, 0, Math.PI * 2); ctx.fill(); }
      } else if (type === 'multi') {
        ctx.fillStyle = `rgba(${idx % 3 === 0 ? '255,230,120' : tc},${0.6 * a})`;
        ctx.beginPath(); ctx.arc(pt.x + Math.sin(idx) * 2, pt.y, 1 + 2.5 * a, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = `rgba(${tc},${0.5 * a})`;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.5 + (type === 'bigfoot' ? 6 : 3.5) * a, 0, Math.PI * 2); ctx.fill();
      }
    });
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.lineWidth = 2.2; ctx.strokeStyle = OUT; ctx.lineJoin = 'round';
    if (type === 'missile') {
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff'; rrect(-10, -3.5, 15, 7, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(5, -3.5); ctx.quadraticCurveTo(12, 0, 5, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, -3.5); ctx.lineTo(-14, -7); ctx.lineTo(-6, -3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, 3.5); ctx.lineTo(-14, 7); ctx.lineTo(-6, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.moveTo(-10, -2.5); ctx.lineTo(-17 - Math.random() * 5, 0); ctx.lineTo(-10, 2.5); ctx.closePath(); ctx.fill();
    } else if (type === 'sniper') {
      ctx.rotate(ang);
      ctx.fillStyle = '#e5e7eb'; rrect(-8, -2.4, 13, 4.8, 2.4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(5, -2.4); ctx.quadraticCurveTo(10, 0, 5, 2.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (type === 'driller') {
      ctx.rotate(ang);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(10, 0); ctx.lineTo(-7, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
      const spin = (now * 0.03) % 4;
      for (let k = -1; k < 3; k++) { const xx = -5 + k * 4 + spin; ctx.beginPath(); ctx.moveTo(xx, -5 + (xx + 7) * 0.33); ctx.lineTo(xx + 2, 5 - (xx + 9) * 0.33); ctx.stroke(); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
      ctx.fillStyle = '#eab308'; rrect(-11, -5, 5, 10, 2); ctx.fill(); ctx.stroke();
    } else if (type === 'homing') {
      const pulse = 1 + Math.sin(now * 0.02) * 0.15;
      ctx.strokeStyle = 'rgba(90,230,255,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 11 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
      ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'multi') {
      ctx.rotate(now * 0.01);
      ctx.fillStyle = '#c084fc'; ctx.beginPath();
      for (let j = 0; j < 10; j++) { const a = j * Math.PI / 5; const r = j % 2 ? 3 : 7; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'bigfoot') {
      ctx.rotate(now * 0.008);
      ctx.fillStyle = '#4b4560'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(-10, -2.5, 20, 5);
      ctx.strokeStyle = OUT; ctx.strokeRect(-10, -2.5, 20, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(-3.5, -4.5, 2.6, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#2b2240'; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-2.5, -2.5, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0.2, 1.2); ctx.lineTo(0, 0); ctx.fill();
    }
    ctx.restore();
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
    const tnow = performance.now();
    const hitK = t.hitT ? Math.max(0, 1 - (tnow - t.hitT) / 260) : 0;
    const fireK = t.fireT ? Math.max(0, 1 - (tnow - t.fireT) / 220) : 0;
    if (fireK) ctx.translate((t.angle > 90 ? 1 : -1) * 4 * fireK, 0);           // 반동
    if (hitK) { ctx.translate(0, 14); ctx.scale(1 + 0.16 * hitK, 1 - 0.16 * hitK); ctx.translate(0, -14); ctx.translate(Math.sin(tnow * 0.08) * 2.5 * hitK, 0); }
    if (hitK > 0.4) ctx.filter = 'brightness(2.4) saturate(0.4)';               // 맞으면 하얗게 번쩍
    drawTankAt(t.tankId, bodyCol, t.angle, tilt);
    ctx.filter = 'none';
    ctx.restore();
    if (isMe && state.phase === 'aiming' && t.alive && !t.locked) drawPowerGauge(t, now);

    if (t.shieldActive && drawFx('shield', x, y - 6, 92 + Math.sin(now * 0.006) * 4, 0, 0.75)) {
      // 방어막 그림
    } else if (t.shieldActive) {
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
    // 팀전이면 이름표 색으로 팀 표시
    const teamCol = state.settings.mode === 'team' && TEAM_META[t.team] ? TEAM_META[t.team].color : null;
    ctx.fillStyle = isMe ? 'rgba(250,204,21,0.95)' : (teamCol || 'rgba(15,23,42,0.78)');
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
    const sh = state.shake || 0;
    const shx = sh ? (Math.random() - 0.5) * sh * 2 : 0, shy = sh ? (Math.random() - 0.5) * sh * 2 : 0;
    ctx.translate(-state.camX * state.camZoom + shx, offsetY + shy);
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

    // Projectiles: 탱크 종류마다 다른 포탄 모양
    state.activeProjectiles.forEach(p => drawProjectile(p, now));

    // Explosion particles
    state.particles.forEach(pt => {
      const lf = Math.max(0, pt.life);
      if (pt.kind === 'flash') {
        // 터지는 순간 번쩍이는 빛
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r);
        g.addColorStop(0, `rgba(255,250,220,${0.9 * lf})`);
        g.addColorStop(0.4, `rgba(255,200,90,${0.5 * lf})`);
        g.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
        return;
      }
      if (pt.kind === 'boom') {
        const k = 1 - lf;
        if (!drawFx('explosion', pt.x, pt.y, pt.r * (0.55 + k * 0.75), pt.rot * 0.2, Math.min(1, lf * 1.8))) {
          ctx.globalAlpha = lf; ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * 0.4 * (0.6 + k), 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (pt.kind === 'ring') {
        const k = 1 - lf;
        if (!drawFx('shockwave', pt.x, pt.y - 6, pt.r * (0.5 + k * 1.2), 0, lf * 0.9)) {
          ctx.globalAlpha = lf * 0.7; ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 6 * lf;
          ctx.beginPath(); ctx.ellipse(pt.x, pt.y, pt.r * (0.3 + k), pt.r * (0.12 + k * 0.3), 0, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (pt.kind === 'muzzle') {
        if (!drawFx('muzzle', pt.x, pt.y, pt.r * (0.8 + (1 - lf) * 0.5), pt.rot, lf)) {
          ctx.globalAlpha = lf; ctx.fillStyle = '#fff1a8'; ctx.beginPath(); ctx.arc(pt.x, pt.y, 10 * lf + 4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (pt.kind === 'fx') {
        if (!drawFx(pt.id, pt.x, pt.y, pt.r, pt.rot, lf * (pt.id === 'smoke' ? 0.85 : 1))) {
          ctx.globalAlpha = lf * 0.6; ctx.fillStyle = pt.id === 'smoke' ? '#cbd5e1' : '#fde047';
          ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * 0.3, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (pt.kind === 'chunk') {
        ctx.save(); ctx.globalAlpha = Math.min(1, lf * 2);
        ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-pt.r, -pt.r * 0.6); ctx.lineTo(pt.r * 0.8, -pt.r); ctx.lineTo(pt.r, pt.r * 0.7); ctx.lineTo(-pt.r * 0.6, pt.r); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        return;
      }
      if (pt.kind === 'ko') {
        const k = 1 - lf;
        const y = pt.y - k * 30;
        drawFx('dizzy', pt.x, y, pt.r, k * 8, Math.min(1, lf * 2));
        ctx.globalAlpha = Math.min(1, lf * 2);
        ctx.font = Math.round(30 + Math.max(0, 1 - k * 5) * 20) + 'px ' + CFONT;
        ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = OUT;
        ctx.strokeText('K.O.!', pt.x, y - 30); ctx.fillStyle = '#ff6b6b'; ctx.fillText('K.O.!', pt.x, y - 30);
        ctx.globalAlpha = 1;
        return;
      }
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
      const age = (now - (ft.t0 || now)) / 1000;
      const pop = 1 + Math.max(0, 1 - age * 5) * 0.9;   // 처음에 크게 튀어나왔다가 줄어듦
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.5));
      ctx.font = Math.round((ft.big ? 30 : 20) * pop) + 'px ' + CFONT;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = ft.big ? 7 : 4;
      ctx.strokeStyle = OUT;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      if (ft.big) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillText(ft.text, ft.x, ft.y - 2); }
    });
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // ==================== HUD & HELPERS ====================
  function spawnExplosionFx(x, y, blast, hitTank) {
    const size = 110 + blast * 3.4;
    state.particles.push({ kind: 'flash', x, y, vx: 0, vy: 0, r: size * 0.9, life: 1 });
    state.particles.push({ kind: 'boom', x, y: y - blast * 0.25, vx: 0, vy: 0, r: size, life: 1, rot: Math.random() * 6 });
    state.particles.push({ kind: 'ring', x, y, vx: 0, vy: 0, r: size * 0.9, life: 1 });
    state.particles.push({ kind: 'fx', id: 'dirt', x, y: y - 14, vx: 0, vy: -20, r: size * 0.8, life: 1, rot: 0, grow: 60 });
    for (let i = 0; i < 3; i++) {
      state.particles.push({ kind: 'fx', id: 'smoke', x: x + (Math.random() - 0.5) * blast, y: y - 10 - Math.random() * blast * 0.5, vx: (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 30, r: 40 + blast, life: 1, rot: Math.random() * 6, grow: 40 });
    }
    // 흙덩이: 맵 흙 색깔로 튀김
    const sc = SCENES[state.settings.mapId] || SCENES.meadow;
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 180 + Math.random() * 260;
      state.particles.push({ kind: 'chunk', x, y: y - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, color: sc.soil[i % 3], life: 1 });
    }
    addShake(Math.min(16, 4 + blast * 0.18) + (hitTank ? 3 : 0));
  }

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

  function addFloatText(x, y, text, color, opts = {}) {
    state.floatTexts.push({ x, y, text, color, life: 1.5, big: !!opts.big, t0: performance.now() });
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
      ? `${state.round}라운드 · 동시 조준`
      : `${state.round}라운드 · 발사 관람`;
    $('phaseBadge').classList.toggle('firing', state.phase !== 'aiming');
    const wDir = state.wind > 3 ? '→' : (state.wind < -3 ? '←' : '•');
    $('windText').textContent = `${wDir} ${Math.abs(state.wind)}`;
    const wPct = Math.min(50, Math.abs(state.wind) / 35 * 50);
    $('windBarL').style.width = state.wind < 0 ? `${wPct}%` : '0';
    $('windBarR').style.width = state.wind > 0 ? `${wPct}%` : '0';
    const alive = state.players.filter(p => p.alive).length;
    $('aliveText').textContent = `생존 ${alive} / ${state.players.length}명`;

    const me = getMyTank();
    if (!me) return;

    const tmStr = state.settings.mode === 'team' ? ` [${TEAM_META[me.team].name}]` : '';
    $('myTankTitle').textContent = `${me.name}${tmStr} · ${TANKS[me.tankId].name}`;
    if (!$('myTankFace').src.endsWith(`tank_${me.tankId}.png`)) $('myTankFace').src = `/img/tank_${me.tankId}.png`;
    $('myHpText').textContent = `체력 ${me.hp}/${me.maxHp}`;
    const hpFrac = Math.max(0, me.hp / me.maxHp);
    $('myHpBar').style.width = `${hpFrac * 100}%`;
    $('myHpBar').className = `stat-fill hp ${hpFrac <= 0.25 ? 'low' : (hpFrac <= 0.5 ? 'mid' : '')}`;

    const maxFuel = TANKS[me.tankId].fuel;
    const fuelPct = Math.round((me.fuel / maxFuel) * 100);
    $('myFuelText').textContent = `${fuelPct}%`;
    $('myFuelBar').style.width = `${fuelPct}%`;

    $('angleReadout').textContent = `${me.angle > 90 ? '◀ ' : '▶ '}${Math.round(me.angle > 90 ? 180 - me.angle : me.angle)}°`;
    $('powerReadout').textContent = `${Math.round(me.power)}`;
    $('powerSlider').value = Math.round(me.power);
    $('powerCover').style.left = `${Math.round(me.power)}%`;
    $('powerBig').textContent = Math.round(me.power);
    if (typeof state.lastPower === 'number') { $('powerLastMark').classList.remove('hidden'); $('powerLastMark').style.left = `calc(${Math.round(state.lastPower)}% - 2px)`; }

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
        btn.className = 'item-tile';
        btn.innerHTML = `<span class="key">${i + 1}</span><img src="/img/ic_${itemId}.png" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${it.icon}',className:'text-amber-300'}))" /><span class="nm">${it.name}</span>`;
        btn.title = it.desc;
        btn.addEventListener('click', () => {
          if (state.phase === 'aiming' && me.alive && !me.locked) {
            playSfx('click');
            socket.emit('player:useItem', { slotIdx: i });
          }
        });
      } else {
        btn.className = 'item-empty';
        btn.innerHTML = `${i + 1}`;
        btn.disabled = true;
      }
      slots.appendChild(btn);
    }
  }

  // ==================== SOCKET EVENTS ====================
  socket.on('room:kicked', () => {
    // 방장에게 강퇴당하면 첫 화면으로
    clearSession();
    state.roomCode = null;
    state.myToken = null;
    state.lobby = null;
    state.inGame = false;
    showView('entry');
    checkSavedSessionBanner();
    showToast('방장이 대기실에서 내보냈어요. 다시 들어가려면 방 코드를 입력하세요.');
  });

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
    // 1등 탱크 크게 보여주기
    const champ = sorted[0];
    if (champ) {
      $('winnerImg').src = `/img/tank_${champ.tankId}.png`;
      $('winnerName').textContent = champ.name;
      $('winnerTank').textContent = `${TANKS[champ.tankId].name} 탱크 · 처치 ${champ.kills}`;
      $('winnerShowcase').style.display = 'flex';
    } else {
      $('winnerShowcase').style.display = 'none';
    }
    const layer = $('confettiLayer');
    layer.innerHTML = '';
    const cols = ['#ffd166', '#ff8fc7', '#5ee0a0', '#7fd8ff', '#c084fc', '#ff6b6b'];
    for (let i = 0; i < 70; i++) {
      const d = document.createElement('div');
      const w = 6 + Math.random() * 8;
      d.style.cssText = `position:absolute;top:-20px;left:${Math.random() * 100}%;width:${w}px;height:${w * 0.6}px;background:${cols[i % cols.length]};border-radius:2px;animation:confettiFall ${2.5 + Math.random() * 2.5}s linear ${Math.random() * 2}s infinite`;
      layer.appendChild(d);
    }
    if (typeof playSfx === 'function') playSfx('pickup');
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

  // 컴퓨터와 연습하기: 방을 만들고 컴퓨터 3명을 넣은 뒤 개인전으로 설정
  $('btnPracticeBots').addEventListener('click', () => {
    ensureAudio(); playSfx('click');
    const name = $('inputNickname').value.trim() || '선생님';
    socket.emit('room:create', { name, tankId: 'cannon' }, (res) => {
      if (!res || !res.ok) return showEntryError(res?.error || '방 생성 실패');
      state.roomCode = res.roomCode;
      state.myToken = res.token;
      state.lobby = res.lobby;
      saveSession(res.roomCode, res.token, name);
      showView('lobby');
      renderLobby();
      socket.emit('room:updateSettings', { mode: 'ffa' });
      socket.emit('room:addBot', { level: state.botLevel || 'normal', count: 3 }, () => showToast('🤖 컴퓨터 3명이 들어왔어요. 게임 시작을 누르세요!'));
    });
  });

  document.querySelectorAll('.botLevelBtn').forEach(b => {
    b.addEventListener('click', () => {
      playSfx('click');
      state.botLevel = b.dataset.level;
      document.querySelectorAll('.botLevelBtn').forEach(x => {
        x.className = `botLevelBtn pixel-btn px-2 py-1 text-xs ${x.dataset.level === state.botLevel ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`;
      });
    });
  });
  document.querySelectorAll('.botAddBtn').forEach(b => {
    b.addEventListener('click', () => {
      playSfx('click');
      socket.emit('room:addBot', { level: state.botLevel || 'normal', count: Number(b.dataset.bots) }, (res) => {
        if (res && !res.ok) showToast(res.error);
      });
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
    state.lastPower = me.power;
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
