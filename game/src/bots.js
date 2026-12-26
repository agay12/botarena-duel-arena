// bots.js — the built-in deterministic bots. A bot is a small module object:
//   { name, bid(visible) -> integer bid or null to pass }
// The visible state it receives: { order:{index,size,ceiling}, myCapacity, myScore,
//   oppCapacity, ordersLeft, rng }. Add your own to BOTS (see the Developer page).

export const Sprint = {
  name: 'Sprint',
  blurb: 'Bids just above cost to win volume; hoards nothing.',
  bid(v) {
    const cost = v.order.size * 3;
    const bid = cost + 1;
    return bid <= v.order.ceiling && v.myCapacity >= v.order.size ? bid : null;
  },
};

export const Marge = {
  name: 'Marge',
  blurb: 'Bids for margin: takes the fattest profit per order and passes thin ones.',
  bid(v) {
    const cost = v.order.size * 3;
    const target = Math.round(cost + (v.order.ceiling - cost) * 0.75);
    const bid = Math.min(v.order.ceiling, Math.max(target, cost + 1));
    return v.myCapacity >= v.order.size ? bid : null;
  },
};

export const Taktik = {
  name: 'Taktik',
  blurb: 'Adapts to capacity left and orders remaining: spends early, protects late.',
  bid(v) {
    const cost = v.order.size * 3;
    const urgency = v.ordersLeft / 30;
    const room = v.myCapacity / 24;
    const frac = 0.35 + 0.45 * (1 - urgency) * room; // more competition early, thrift late
    const target = Math.round(cost + (v.order.ceiling - cost) * frac);
    const bid = Math.min(v.order.ceiling, Math.max(target, cost + 1));
    return v.myCapacity >= v.order.size ? bid : null;
  },
};

export const ZufallFix = {
  name: 'Zufall-fix',
  blurb: 'Fixed-seed randomness: an integer inside (cost, ceiling] from its own PRNG.',
  bid(v) {
    const cost = v.order.size * 3;
    const r = v.rng(); // the engine hands every bot the same seeded stream, so it replays exactly
    const bid = cost + 1 + Math.floor(r * (v.order.ceiling - cost));
    return bid <= v.order.ceiling && v.myCapacity >= v.order.size ? bid : null;
  },
};

// Taktik v2: the version-comparison demo bot — steals Sprint's volume play on small
// orders while keeping the adaptive margin play on big ones. Compare it with Taktik.
export const TaktikV2 = {
  name: 'Taktik v2',
  blurb: 'Taktik tuned: undercut-prone on small orders, adaptive margin on large.',
  bid(v) {
    const cost = v.order.size * 3;
    if (v.order.size <= 2) return Math.min(v.order.ceiling, cost + 2);
    return Taktik.bid(v);
  },
};

export const BOTS = [Sprint, Marge, Taktik, ZufallFix];
export const COMPARE_BOTS = [Taktik, TaktikV2]; // the two versions the Compare tab pits
