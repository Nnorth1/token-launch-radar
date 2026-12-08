export interface SnapshotProtocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[];
}

export const MODEL = {
  base_multiple: 0.20, // Conservative fallback, not a market-calibrated valuation.
  category_multiples: {
    Dexs: 0.30, Lending: 0.24, 'Uncollateralized Lending': 0.18,
    Bridge: 0.12, 'Canonical Bridge': 0.10, 'Cross Chain Bridge': 0.12,
    Derivatives: 0.32, Options: 0.28, 'Prediction Market': 0.30,
    'Risk Curators': 0.16, 'Onchain Capital Allocator': 0.16,
    Yield: 0.18, 'Yield Aggregator': 0.18, RWA: 0.12,
    'Liquid Staking': 0.14, 'Liquid Restaking': 0.12,
    'Stablecoin Issuer': 0.10, CDP: 0.18,
  } as Record<string, number>, // Activity businesses get more weight than pass-through custody.
  growth_weight: 0.4, // Attenuate a noisy one-week change.
  growth_floor: -50, growth_cap: 75, // Bound growth contribution to 0.80..1.30x.
  maturity_floor: 0.65, maturity_range: 0.55, // Reward observation history, not launch probability.
  maturity_days: 1095, // Stop the age premium at three years.
  unknown_age_days: 0, // Missing history earns no maturity premium.
  capital_tvl_share: 0.000001, capital_min: 50, capital_max: 500,
  exit_drop_pct: -15, // A planning review trigger, not an automatic trading signal.
};
export const MODEL_VERSION = 'Signal / 2.0';

export function ageDays(asOf: string, listed: string | null): number | null {
  if (!listed) return null;
  const days = (Date.parse(asOf) - Date.parse(listed)) / 86400000;
  return Number.isFinite(days) ? Math.max(0, Math.floor(days)) : null;
}
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}
export function isRankable(p: SnapshotProtocol): boolean {
  const products = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'Staking Pool', 'Stablecoin Wrapper', 'Anchor BTC', 'Decentralized BTC']);
  return isPreToken(p) && !products.has(p.category ?? '') &&
    !/\b(wrapped|staked|staking)\b/i.test(p.name) && !/\s[vV]?\d+(\.\d+)?$/.test(p.name);
}
export function impliedValue(p: SnapshotProtocol, asOf: string, model = MODEL) {
  const age = ageDays(asOf, p.listed_at);
  const multiple = model.category_multiples[p.category ?? ''] ?? model.base_multiple;
  const growthPct = Math.max(model.growth_floor, Math.min(model.growth_cap, p.change_7d ?? 0));
  const growthMult = 1 + growthPct / 100 * model.growth_weight;
  const maturityMult = model.maturity_floor + Math.min(age ?? model.unknown_age_days, model.maturity_days) / model.maturity_days * model.maturity_range;
  return { implied: Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult)),
    multiple, growthPct, growthMult, maturityMult, age };
}

function planAction(p: SnapshotProtocol, chain: string, capital: number): string {
  const category = (p.category ?? '').toLowerCase();
  const target = `${p.name} on ${chain}`;
  if (/lend|cdp|collateral/.test(category)) return `Supply up to $${capital} of a supported asset to ${target}; inspect collateral rules first, disable borrowing, and record the receipt balance`;
  if (/dex|liquidity|farm|yield/.test(category)) return `Inspect a liquid pool or vault on ${target}; preview a $${capital} deposit, check withdrawal terms and price exposure, then use only a supported pair`;
  if (/bridge/.test(category)) return `Preview a $${capital} transfer through ${target}; verify destination support, compare the final amount, and test a small transfer before the balance`;
  if (/staking|restak|btc/.test(category)) return `Review the supported staking asset and unbonding queue at ${target}; preview up to $${capital}, keep the receipt, and record the withdrawal delay`;
  if (/derivative|option|prediction/.test(category)) return `Inspect settlement and margin rules at ${target}; cap the funded balance at $${capital}, use no leverage, and preview a minimal position before confirming`;
  if (/rwa|stable|allocator|curator/.test(category)) return `Check access eligibility and redemption rules at ${target}; preview a supported $${capital} deposit and record the vault or asset identifier before funding`;
  return `Inspect the documented ${p.category ?? 'protocol'} workflow at ${target}; preview a supported $${capital} transaction, verify the asset and exit route, and proceed only if both are clear`;
}
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = p.chains[0] ?? 'the documented chain';
  const capital = Math.round(Math.max(MODEL.capital_min, Math.min(MODEL.capital_max, p.tvl_usd * MODEL.capital_tvl_share)) / 10) * 10;
  const ethereum = chain === 'Ethereum';
  const gas = ethereum ? '$3-15' : '$0.10-3';
  const hold = age === null || age < 180 ? 14 : 30;
  const shortName = p.name.slice(0, 90);
  return [
    `Verify ${shortName}'s own documentation, supported assets and ${chain} deployment; check whether rewards actually exist. Snapshot category: ${p.category ?? 'unreported'}. Budget: $0. Duration: 15-25 minutes. No reward eligibility is assumed.`,
    `Fund a separate ${chain} wallet with a test amount before allocating up to $${capital}; if bridging is necessary, inspect destination and received amount. Estimated budget: ${gas} gas plus $1-5 bridge fee if used, not a live quote. Duration: 10-30 minutes.`,
    `${planAction(p, chain, capital)}. Estimated cost: ${gas} gas, plus quoted protocol fees; $${capital} is capital at risk, not a fee. Duration: 15-30 minutes.`,
    `Track ${shortName} for ${hold} days with weekly checks; log transaction hashes, balances and any published reward terms. Avoid repeated trades just to create volume. Cost: $0 to monitor; up to $${capital} remains exposed. Duration: 10 minutes every 7 days.`,
    `Compare ${shortName}'s current TVL against the snapshot's $${p.tvl_usd.toLocaleString('en-US')}; a drop beyond 15% triggers a manual review of liquidity and withdrawals. Cost: $0 to inspect. Duration: 10 minutes every 7 days; the snapshot itself does not update.`,
    `Preview withdrawal from ${shortName} on ${chain}, including lockups and redemption terms; reduce exposure if the exit cannot be verified. Estimated cost: ${gas} gas plus disclosed exit fees. Duration: 10-30 minutes hands-on; settlement may take days per the protocol's rules.`,
  ];
}
export function buildBoard(snapshot: Snapshot, model = MODEL) {
  const watch = new Set(snapshot.watchlist);
  return snapshot.protocols.filter(p => watch.has(p.slug) || isRankable(p)).map(p => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { ...p, rank: 0, token_status: 'pre-token', watchlist: watch.has(p.slug),
      age_days: v.age, implied_value_usd: v.implied,
      model: { base_multiple: v.multiple, growth_pct: v.growthPct, growth_multiplier: v.growthMult,
        maturity_multiplier: v.maturityMult, age_days: v.age }, farm_steps: farmSteps(p, v.age) };
  }).sort((a,b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug, 'en'))
    .map((row,i) => ({ ...row, rank: i + 1 }));
}
export function buildRadar(snapshot: Snapshot) {
  const board = buildBoard(snapshot);
  const live = snapshot.protocols.filter(p => !isPreToken(p)).sort((a,b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .map(p => ({ ...p, token_status: 'recorded', age_days: ageDays(snapshot.as_of,p.listed_at), farm_steps: farmSteps(p,ageDays(snapshot.as_of,p.listed_at)) }));
  return { board, radar: { as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    model: MODEL, model_version: MODEL_VERSION, watchlist: snapshot.watchlist, watchlist_size: snapshot.watchlist.length,
    universe_size: snapshot.protocols.length, excluded_size: snapshot.protocols.length - board.length - live.length,
    board_size: board.length, early_size: board.filter(p=>!p.watchlist).length,
    live_size: live.length, rows: board, live } };
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function parseSnapshot(text: string): Snapshot {
  const raw: unknown = JSON.parse(text);
  if (!record(raw) || typeof raw.as_of !== 'string' || !Number.isFinite(Date.parse(raw.as_of)) || typeof raw.source !== 'string' ||
      typeof raw.floor_usd !== 'number' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('Invalid snapshot metadata');
  const protocols: SnapshotProtocol[] = raw.protocols.map((p: unknown) => {
    if (!record(p) || typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' ||
        !Number.isFinite(p.tvl_usd) || p.tvl_usd < 0 || !Array.isArray(p.chains) || !p.chains.every(c=>typeof c === 'string')) throw new Error('Invalid protocol record');
    return { slug:p.slug, name:p.name, tvl_usd:p.tvl_usd, chains:p.chains,
      category:typeof p.category==='string'?p.category:null, listed_at:typeof p.listed_at==='string'?p.listed_at:null,
      change_7d:typeof p.change_7d==='number'&&Number.isFinite(p.change_7d)?p.change_7d:null,
      mcap_usd:typeof p.mcap_usd==='number'&&Number.isFinite(p.mcap_usd)?p.mcap_usd:null,
      gecko_id:typeof p.gecko_id==='string'?p.gecko_id:null, symbol:typeof p.symbol==='string'?p.symbol:null };
  });
  const watchlist = raw.watchlist.filter((s): s is string => typeof s === 'string');
  if (watchlist.length !== raw.watchlist.length || new Set(protocols.map(p=>p.slug)).size !== protocols.length) throw new Error('Invalid or duplicate slugs');
  for (const slug of watchlist) if (!protocols.some(p=>p.slug===slug && isPreToken(p))) throw new Error(`Watchlist entry is missing or records a token: ${slug}`);
  return { as_of:raw.as_of, source:raw.source, floor_usd:raw.floor_usd, protocols, watchlist };
}
export function boardIssue(board: ReturnType<typeof buildBoard>, snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return 'Row count outside 100..4000';
  const slugs = new Set(board.map(r=>r.slug));
  if (slugs.size !== board.length || snapshot.watchlist.some(s=>!slugs.has(s))) return 'Duplicate slugs or missing watchlist coverage';
  for (const [i,r] of board.entries()) {
    if (r.rank !== i+1 || i>0 && r.implied_value_usd>board[i-1].implied_value_usd) return 'Incorrect ranking';
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd<1 || r.implied_value_usd>1e14) return 'Invalid implied value';
    if (r.farm_steps.length<3 || r.farm_steps.length>12 || r.farm_steps.some(s=>s.trim().length<20 || s.trim().length>600)) return `Invalid farm steps: ${r.slug}`;
  }
  if (new Set(board.map(r=>r.implied_value_usd)).size<2) return 'Constant valuation';
  return null;
}
export function dataScript(radar: ReturnType<typeof buildRadar>['radar']): string {
  return `window.RADAR=${JSON.stringify(radar).replace(/</g,'\\u003c')};\n`;
}
