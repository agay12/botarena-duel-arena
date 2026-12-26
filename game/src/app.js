// app.js — BotArena UI: Arena (live duel), Replay, Leaderboard, Version comparison,
// Developer page. Everything renders from the real engine; ?shot=<tab>&seed=<n> pre-loads
// a state so the same code path drives the screenshots.

import { playDuel, generateOrders, ORDER_COUNT, START_CAPACITY, COST_PER_UNIT, hashLog } from './engine.js';
import { BOTS, TaktikV2, COMPARE_BOTS } from './bots.js';

const ALL_BOTS = [...BOTS, TaktikV2];
const $ = (id) => document.getElementById(id);

let currentLog = null;   // the duel the Arena tab is stepping through
let cursor = -1;         // index into currentLog.legs[0].steps (order cursor)
let playing = false;
let timer = null;

function botByName(name) { return ALL_BOTS.find((b) => b.name === name) || BOTS[0]; }

function fmt(n) { return String(n); }

// ---------- tab plumbing ----------
const TABS = ['arena', 'replay', 'board', 'compare', 'dev'];
function show(tab) {
  for (const t of TABS) $(`view-${t}`).style.display = t === tab ? 'block' : 'none';
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === tab);
  if (tab === 'board') renderBoard();
  if (tab === 'compare') renderCompare();
  if (tab === 'dev') renderDev();
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));

// ---------- seed + hash banner (readable at screenshot size) ----------
function bannerText(log) { return `seed ${log.seed}  ·  duel-log hash ${log.hash}`; }

// ---------- Arena tab: the live duel ----------
function startDuel() {
  const a = $('selA').value, b = $('selB').value, seed = Number($('seedInput').value) || 1;
  currentLog = playDuel(botByName(a), botByName(b), seed);
  cursor = -1;
  renderArena();
}
function step(n) {
  if (!currentLog) startDuel();
  cursor = Math.max(-1, Math.min(currentLog.legs[0].steps.length * 2 - 1, cursor + n));
  renderArena();
}
function playPause() {
  playing = !playing;
  $('btnPlay').textContent = playing ? 'Pause' : 'Play';
  clearInterval(timer);
  if (playing) timer = setInterval(() => {
    if (cursor >= currentLog.legs[0].steps.length * 2 - 1) { playPause(); return; }
    step(1);
  }, 450);
}

function legOf(globalIdx) { return globalIdx < ORDER_COUNT ? 0 : 1; }

function renderArena() {
  if (!currentLog) startDuel();
  const log = currentLog;
  $('arenaBanner').textContent = bannerText(log);
  $('arenaMatch').textContent = `${log.botA}  (seat A)  vs  ${log.botB}  (seat B)`;
  const stepsEl = $('arenaSteps');
  stepsEl.innerHTML = '';
  const last = Math.min(cursor, ORDER_COUNT * 2 - 1);
  for (let i = 0; i <= last; i++) {
    const leg = legOf(i);
    const s = log.legs[leg].steps[leg === 0 ? i : i - ORDER_COUNT];
    const row = document.createElement('tr');
    if (i === last) row.className = 'now';
    const winner = s.winner ? (s.winner === 'A' ? log.botA : log.botB) : '— nobody —';
    const why = s.winner
      ? `bid ${s.winningBid} · profit ${s.profit}`
      : `A ${s.bidA === null ? 'passed/invalid' : 'bid ' + s.bidA} · B ${s.bidB === null ? 'passed/invalid' : 'bid ' + s.bidB}`;
    row.innerHTML = `<td>${leg + 1}–${s.order.index + 1}</td><td>${s.order.size}u</td><td>≤${s.order.ceiling}</td>` +
      `<td>${s.bidA ?? 'pass'}</td><td>${s.bidB ?? 'pass'}</td><td>${winner}</td><td>${why}</td>` +
      `<td>${s.scoreA} / ${s.scoreB}</td><td>${s.capA} / ${s.capB}</td>`;
    stepsEl.appendChild(row);
  }
  const l0 = log.legs[0], l1 = log.legs[1];
  const shown = Math.min(Math.max(cursor, 0), ORDER_COUNT * 2 - 1);
  const leg = legOf(shown);
  const live = leg === 0 ? l0 : l1;
  const idx = leg === 0 ? Math.max(shown, 0) : shown - ORDER_COUNT;
  const s = live.steps[idx] || { scoreA: 0, scoreB: 0, capA: START_CAPACITY, capB: START_CAPACITY };
  $('scoreA').textContent = fmt(s.scoreA); $('scoreB').textContent = fmt(s.scoreB);
  $('capA').textContent = `${s.capA}/${START_CAPACITY} units left`; $('capB').textContent = `${s.capB}/${START_CAPACITY} units left`;
  const final = shown >= ORDER_COUNT * 2 - 1 && cursor >= ORDER_COUNT * 2 - 1;
  $('arenaResult').textContent = cursor >= ORDER_COUNT * 2 - 1
    ? `Duel finished — leg totals ${l0.totalA}/${l0.totalB} then ${l1.totalA}/${l1.totalB}: ${log.result} (${log.totalA} vs ${log.totalB})`
    : `Playing… leg ${leg + 1} (seats ${leg === 0 ? 'A first' : 'B first'}), order ${idx + 1}/${ORDER_COUNT}`;
  $('btnExport').disabled = cursor < ORDER_COUNT * 2 - 1;
}

$('btnPlay').addEventListener('click', playPause);
$('btnBack').addEventListener('click', () => step(-1));
$('btnFwd').addEventListener('click', () => step(1));
$('btnStart').addEventListener('click', startDuel);
$('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(currentLog, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `botarena-duel-${currentLog.seed}-${currentLog.hash}.json`; a.click();
});
$('fileImport').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const log = JSON.parse(r.result); if (!log.orders || !log.legs) throw new Error('not a botarena-duel-log'); show('replay'); openReplayLog(log); } catch (err) { alert('Import refused: ' + err.message); } };
  r.readAsText(f);
});

// ---------- Replay tab: reopen any finished duel from its seed ----------
function replayFromSeed() {
  const a = $('selRA').value, b = $('selRB').value, seed = Number($('seedReplay').value) || 1;
  openReplayLog(playDuel(botByName(a), botByName(b), seed));
}
let replayLog = null, replayCursor = 0;
function openReplayLog(log) {
  replayLog = log; replayCursor = 0;
  renderReplay();
}
function renderReplay() {
  const log = replayLog;
  $('replayBanner').textContent = bannerText(log);
  $('replayMatch').textContent = `${log.botA} (A) vs ${log.botB} (B) — result ${log.result} (${log.totalA} vs ${log.totalB})`;
  const leg = replayCursor < ORDER_COUNT ? 0 : 1;
  const i = leg === 0 ? replayCursor : replayCursor - ORDER_COUNT;
  const s = log.legs[leg].steps[Math.min(i, ORDER_COUNT - 1)];
  const cost = s.order.size * COST_PER_UNIT;
  $('replayDetail').innerHTML =
    `<div>Leg ${leg + 1} (seats ${leg === 0 ? 'A first' : 'B first'}) · order ${s.order.index + 1} of ${ORDER_COUNT}</div>` +
    `<div>Order: <b>${s.order.size} capacity units</b>, price ceiling <b>${s.order.ceiling}</b>, cost <b>${cost}</b> (${COST_PER_UNIT}/unit × ${s.order.size})</div>` +
    `<div>${log.botA}: bid ${s.bidA ?? 'pass'}${s.bidA !== null && s.bidA <= cost ? ' (invalid: at or below cost)' : ''}${s.bidA !== null && s.bidA > s.order.ceiling ? ' (invalid: above ceiling)' : ''}</div>` +
    `<div>${log.botB}: bid ${s.bidB ?? 'pass'}</div>` +
    `<div>Outcome: ${s.winner ? `${s.winner === 'A' ? log.botA : log.botB} wins at ${s.winningBid}, profit ${s.profit}` : 'nobody: no valid bid (both passed or bid out of range)'}</div>` +
    `<div>Score after: ${s.scoreA} vs ${s.scoreB} · capacity ${s.capA}/${s.capB} of ${START_CAPACITY}</div>`;
  $('replayStrip').innerHTML = log.legs.map((l, li) =>
    `<div class="strip-leg"><b>leg ${li + 1}</b> ` + l.steps.map((st, si) => {
      const g = li * ORDER_COUNT + si;
      return `<span class="chip ${g === replayCursor ? 'cur' : st.winner || 'none'}" data-g="${g}">${st.winner ? (st.winner === 'A' ? 'A' : 'B') : '·'}</span>`;
    }).join('') + `</div>`).join('');
  document.querySelectorAll('#replayStrip .chip').forEach((c) => c.addEventListener('click', () => { replayCursor = Number(c.dataset.g); renderReplay(); }));
}
$('btnReplayOpen').addEventListener('click', replayFromSeed);
$('btnReplayPrev').addEventListener('click', () => { replayCursor = Math.max(0, replayCursor - 1); renderReplay(); });
$('btnReplayNext').addEventListener('click', () => { replayCursor = Math.min(ORDER_COUNT * 2 - 1, replayCursor + 1); renderReplay(); });

// ---------- Leaderboard: full round-robin, both seat orders ----------
function roundRobin(bots, seeds) {
  const table = {};
  bots.forEach((b) => { table[b.name] = { name: b.name, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 }; });
  for (let i = 0; i < bots.length; i++) for (let j = 0; j < bots.length; j++) {
    if (i === j) continue;
    for (const seed of seeds) {
      const log = playDuel(bots[i], bots[j], seed);
      const a = table[bots[i].name], b = table[bots[j].name];
      a.games++; b.games++;
      a.score += log.totalA; b.score += log.totalB;
      if (log.totalA > log.totalB) { a.w++; a.pts += 3; b.l++; }
      else if (log.totalB > log.totalA) { b.w++; b.pts += 3; a.l++; }
      else { a.d++; b.d++; a.pts++; b.pts++; }
    }
  }
  return Object.values(table).sort((x, y) => y.pts - x.pts || y.score / y.games - x.score / x.games);
}
function renderBoard() {
  const seeds = [1, 7, 42];
  const rows = roundRobin(BOTS, seeds);
  $('boardSeeds').textContent = `round-robin of the ${BOTS.length} built-in bots, every pair in both seat orders, seeds ${seeds.join(', ')}`;
  $('boardBody').innerHTML = rows.map((r, i) =>
    `<tr><td>${i + 1}</td><td>${r.name}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.pts}</td><td>${(r.score / r.games).toFixed(1)}</td></tr>`).join('');
}

// ---------- Version comparison: v1 vs v2 against the same three opponents and seeds ----------
function compareVersions(v1, v2, opponents, seeds) {
  const rows = [];
  const changed = [];
  for (const opp of opponents) for (const seed of seeds) {
    const log1 = playDuel(v1, opp, seed);
    const log2 = playDuel(v2, opp, seed);
    const outcome1 = log1.totalA > log1.totalB ? 'win' : log1.totalA < log1.totalB ? 'loss' : 'draw';
    const outcome2 = log2.totalA > log2.totalB ? 'win' : log2.totalA < log2.totalB ? 'loss' : 'draw';
    for (let leg = 0; leg < 2; leg++) for (let si = 0; si < ORDER_COUNT; si++) {
      const s1 = log1.legs[leg].steps[si], s2 = log2.legs[leg].steps[si];
      if (s1.winner !== s2.winner || s1.winningBid !== s2.winningBid) {
        changed.push({ opp, seed, leg: leg + 1, order: si + 1, v1: s1.winner === 'A' ? `won @${s1.winningBid}` : s1.winner === 'B' ? `lost @${s2.bidA ?? 'pass'}` : 'uncontested', v2: s2.winner === 'A' ? `won @${s2.winningBid}` : s2.winner === 'B' ? `lost @${s1.bidA ?? 'pass'}` : 'uncontested' });
      }
    }
    rows.push({ opp, seed, s1: log1.totalA, o1: outcome1, s2: log2.totalA, o2: outcome2, diff: log2.totalA - log1.totalA });
  }
  return { rows, changed };
}
function renderCompare() {
  const [v1, v2] = COMPARE_BOTS;
  const opponents = BOTS.filter((b) => b.name !== v1.name).slice(0, 3);
  const seeds = [3, 11, 27];
  $('compareWho').textContent = `${v1.name} (v1) vs ${v2.name} (v2) — same ${opponents.length} opponents (${opponents.map((o) => o.name).join(', ')}), same seeds ${seeds.join(', ')}`;
  const { rows, changed } = compareVersions(v1, v2, opponents, seeds);
  $('compareBody').innerHTML = rows.map((r) =>
    `<tr><td>${r.opp.name}</td><td>${r.seed}</td><td>${r.s1} (${r.o1})</td><td>${r.s2} (${r.o2})</td><td>${r.diff >= 0 ? '+' : ''}${r.diff}</td></tr>`).join('');
  $('compareNet').textContent = `net difference ${rows.reduce((a, r) => a + r.diff, 0)} points to v2`;
  $('compareChanged').innerHTML = changed.length
    ? changed.map((c) => `<li>vs ${c.opp.name} seed ${c.seed}, leg ${c.leg} order ${c.order}: v1 ${c.v1} → v2 ${c.v2}</li>`).join('')
    : '<li>no order changed — the two versions played identically here</li>';
}

// ---------- Developer page: the bot interface + log JSON ----------
function renderDev() {
  $('devText').innerHTML =
    `<p>A bot is a plain object: <code>{ name, bid(visible) }</code>. <code>bid</code> receives the visible state and returns one integer bid, or <code>null</code> to pass. The engine validates every bid: above cost (3 points × order size), at most the order's price ceiling, and only with enough capacity left. A bid below cost or above the ceiling is treated as a pass; the lowest valid bid wins the order, and on equal bids seat A has fixed priority.</p>` +
    `<p>The visible state: <code>order</code> ({index, size, ceiling}), <code>myCapacity</code>, <code>myScore</code>, <code>oppCapacity</code>, <code>ordersLeft</code>, and <code>rng</code> — the engine's seeded stream, so a bot that draws from it replays exactly (see Zufall-fix).</p>` +
    `<p>To add a bot: append an object with a unique <code>name</code> to <code>BOTS</code> in <code>src/bots.js</code>; it appears in every dropdown, the round-robin and the comparison automatically. For a version comparison, add both versions to <code>COMPARE_BOTS</code>.</p>` +
    `<p>Duel log JSON: the Arena tab's Export button (or the import picker) writes/reads the full log — seed, orders, both legs with every bid, winner and running score, totals and the hash the replay shows. The hash is FNV-1a over the log JSON, so the same seed and bots always produce the same bytes.</p>`;
}

// ---------- boot: pre-load from ?shot= so screenshots use the real engine ----------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed')) || 1;
for (const sel of [ $('selA'), $('selB'), $('selRA'), $('selRB') ]) {
  for (const b of ALL_BOTS) {
    const o = document.createElement('option'); o.value = b.name; o.textContent = b.name; sel.appendChild(o);
  }
}
$('selA').value = 'Sprint'; $('selB').value = 'Taktik'; $('seedInput').value = seed;
$('selRA').value = 'Sprint'; $('selRB').value = 'Marge'; $('seedReplay').value = seed;
if (shot === 'arena') { startDuel(); while (cursor < 17) step(1); show('arena'); }
else if (shot === 'replay') { show('replay'); replayFromSeed(); replayCursor = 13; renderReplay(); }
else if (shot === 'board') { show('board'); }
else if (shot === 'compare') { show('compare'); }
else { startDuel(); show('arena'); }
