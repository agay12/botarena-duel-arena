// engine.js — the deterministic BotArena duel engine.
// Seeded RNG (mulberry32), 30 delivery orders per duel, each played twice with seats swapped.
// A duel log is plain JSON so the replay, leaderboard and version comparison all share it.

export const ORDER_COUNT = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

/** mulberry32: tiny deterministic PRNG; returns a float in [0,1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders a seed produces: size 1..5 units, price ceiling 8..28. */
export function generateOrders(seed) {
  const rng = mulberry32(seed >>> 0);
  const orders = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),      // 1..5 capacity units
      ceiling: 8 + Math.floor(rng() * 21),  // 8..28 points
    });
  }
  return orders;
}

/** FNV-1a over the log's canonical JSON, hex — the short hash shown on every screen. */
export function hashLog(log) {
  const s = JSON.stringify(log);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * One bot's visible state: what a bid function receives.
 * visible = { order: {index,size,ceiling}, myCapacity: left, myScore, oppCapacityLeft, ordersLeft }
 * A bid function returns an integer bid or null to pass.
 */
export function isValidBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return false; // a pass is never a valid bid
  if (!Number.isInteger(bid)) return false;
  if (bid <= order.size * COST_PER_UNIT) return false; // must be above cost
  if (bid > order.ceiling) return false;               // not above the ceiling
  if (capacityLeft < order.size) return false;         // needs the capacity to serve the order
  return true;
}

/**
 * Play one leg (30 orders) of the duel. Seat A bids first on ties (fixed seat priority).
 * Returns the leg log: per order both bids, validity, winner and running scores.
 */
export function playLeg(orders, botA, botB, seed, legIndex) {
  const rng = mulberry32((seed ^ (legIndex * 0x9E3779B9)) >>> 0);
  const stateA = { capacity: START_CAPACITY, score: 0 };
  const stateB = { capacity: START_CAPACITY, score: 0 };
  const steps = [];
  for (const order of orders) {
    const visA = { order, myCapacity: stateA.capacity, myScore: stateA.score, oppCapacity: stateB.capacity, ordersLeft: ORDER_COUNT - order.index, rng };
    const visB = { order, myCapacity: stateB.capacity, myScore: stateB.score, oppCapacity: stateA.capacity, ordersLeft: ORDER_COUNT - order.index, rng };
    const rawA = botA.bid(visA);
    const rawB = botB.bid(visB);
    const bidA = isValidBid(rawA, order, stateA.capacity) ? rawA : null;
    const bidB = isValidBid(rawB, order, stateB.capacity) ? rawB : null;
    let winner = null, winningBid = null, profit = 0;
    if (bidA !== null && bidB === null) { winner = 'A'; winningBid = bidA; }
    else if (bidB !== null && bidA === null) { winner = 'B'; winningBid = bidB; }
    else if (bidA !== null && bidB !== null) {
      if (bidA < bidB) { winner = 'A'; winningBid = bidA; }
      else if (bidB < bidA) { winner = 'B'; winningBid = bidB; }
      else { winner = 'A'; winningBid = bidA; } // equal bids: seat A has fixed priority
    }
    if (winner === 'A') { stateA.capacity -= order.size; profit = winningBid - order.size * COST_PER_UNIT; stateA.score += profit; }
    if (winner === 'B') { stateB.capacity -= order.size; profit = winningBid - order.size * COST_PER_UNIT; stateB.score += profit; }
    steps.push({ order: { index: order.index, size: order.size, ceiling: order.ceiling }, bidA, bidB, winner, winningBid, profit, scoreA: stateA.score, scoreB: stateB.score, capA: stateA.capacity, capB: stateB.capacity });
  }
  return { steps, totalA: stateA.score, totalB: stateB.score, capLeftA: stateA.capacity, capLeftB: stateB.capacity };
}

/**
 * Full duel: the same order sequence played twice, seats swapped, each bot starting
 * again with 24 units. Returns the whole log object (deterministic for a seed pair).
 */
export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1); // seats: A first
  const leg2 = playLeg(orders, botB, botA, seed, 2); // seats swapped
  // leg2 was computed with roles swapped internally; re-map so scoreA always means botA.
  const leg2remapped = leg2.steps.map((s) => ({
    ...s, bidA: s.bidB, bidB: s.bidA, winner: s.winner === 'A' ? 'B' : s.winner === 'B' ? 'A' : null,
    scoreA: s.scoreB, scoreB: s.scoreA, capA: s.capB, capB: s.capA,
  }));
  const totalA = leg1.totalA + leg2.totalB;
  const totalB = leg1.totalB + leg2.totalA;
  const log = {
    format: 'botarena-duel-log/1', seed, botA: botA.name, botB: botB.name,
    orders, legs: [
      { seatSwap: 'A-first', steps: leg1.steps, totalA: leg1.totalA, totalB: leg1.totalB },
      { seatSwap: 'B-first', steps: leg2remapped, totalA: leg2.totalB, totalB: leg2.totalA },
    ],
    totalA, totalB,
    result: totalA > totalB ? 'A wins' : totalB > totalA ? 'B wins' : 'draw',
  };
  log.hash = hashLog(log);
  return log;
}
