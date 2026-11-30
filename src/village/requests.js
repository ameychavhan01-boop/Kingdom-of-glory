// Named villagers come to the King with requests; the King chooses how to answer.
import { G, canAfford, pay, gain, log, toast } from '../core/state.js';
import { pick, rand, chance } from '../core/util.js';
import { stageOf, fullName, familyMembers } from './life.js';

const T = [
  { id: 'iron', job: 'blacksmith', text: (p) => `${p.first} the Blacksmith needs <b>20 iron</b> to forge new ploughs for our farmers.`,
    opts: [{ label: 'Give 20 ⚙️ iron', cost: { iron: 20 }, fx: (p) => { p.mood += 15; moodJob('farmer', 6); gain({ food: 160 }); return `${p.first} hammers away happily. The farmers' new ploughs bring in 160 extra food!`; } },
      { label: 'Not now', fx: (p) => { p.mood -= 8; return `${p.first} bows and returns to the forge, a little disappointed.`; } }] },
  { id: 'barn', job: 'farmer', text: (p) => `The harvest is ready, but ${p.first}'s barn roof is leaking! ${p.g === 'm' ? 'He' : 'She'} asks for <b>30 wood</b>.`,
    opts: [{ label: 'Give 30 🪵 wood', cost: { wood: 30 }, fx: (p) => { p.mood += 12; gain({ food: 220 }); return `The roof is mended and 220 food is saved from the rain!`; } },
      { label: 'Refuse', fx: (p) => { p.mood -= 10; G.s.res.food = Math.max(0, G.s.res.food - 60); return `Rain spoils some grain. We lose 60 food and ${p.first} is upset.`; } }] },
  { id: 'boat', job: 'fisherman', text: (p) => `${p.first} the Fisherman dreams of a bigger fishing boat. ${p.g === 'm' ? 'He' : 'She'} asks for <b>40 wood</b>.`,
    opts: [{ label: 'Give 40 🪵 wood', cost: { wood: 40 }, fx: (p) => { p.mood += 15; gain({ food: 180 }); return `A fine new boat! The first catch brings 180 food.`; } },
      { label: 'Maybe next year', fx: (p) => { p.mood -= 5; return `${p.first} keeps mending the old boat.`; } }] },
  { id: 'roof', job: null, text: (p) => `A storm blew the thatch off the ${p.sur} family cottage! ${p.first} asks for <b>25 wood and 10 stone</b>.`,
    opts: [{ label: 'Help them', cost: { wood: 25, stone: 10 }, fx: (p) => { moodFam(p, 12); return `The ${p.sur} family sleeps warm and dry tonight, blessing your name.`; } },
      { label: 'They must fix it themselves', fx: (p) => { moodFam(p, -10); return `The ${p.sur} family grumbles as they patch the roof.`; } }] },
  { id: 'trade', job: 'merchant', text: (p) => `${p.first} the Merchant met a spice trader from the East. Invest <b>150 gold</b> in the deal?`,
    opts: [{ label: 'Invest 150 🪙', cost: { gold: 150 }, fx: (p) => { if (chance(0.7)) { gain({ gold: 400 }); p.mood += 10; return `The spices sold well! You earn 400 gold.`; } p.mood -= 2; return `The trader's ship was lost at sea... the gold is gone.`; } },
      { label: 'Too risky', fx: (p) => `${p.first} nods. "Wise and careful, my King."` }] },
  { id: 'feast', elder: true, text: (p) => `Old ${p.first} asks for a harvest feast to honour the ancestors — <b>100 food</b>.`,
    opts: [{ label: 'Hold the feast (100 🍞)', cost: { food: 100 }, fx: () => { for (const x of G.s.people) x.mood += 6; return 'Songs and dancing fill the village. Everyone is happier!'; } },
      { label: 'We must save food', fx: (p) => { p.mood -= 6; return `${p.first} sighs. "In my day, we had feasts..."`; } }] },
  { id: 'cow', pair: true, text: (p, q) => `${p.first} and ${q.first} are quarrelling over a lost cow! Each says it is theirs. Who is right?`,
    opts: [{ label: (p) => `${p.first} is right`, fx: (p, q) => { p.mood += 10; q.mood -= 6; return `${p.first} leads the cow home. ${q.first} sulks.`; } },
      { label: (p, q) => `${q.first} is right`, fx: (p, q) => { q.mood += 10; p.mood -= 6; return `${q.first} leads the cow home. ${p.first} sulks.`; } },
      { label: 'Share the milk!', fx: (p, q) => { p.mood += 4; q.mood += 4; return 'A wise judgement! They share the milk and become friends.'; } }] },
  { id: 'chapel', job: 'priest', text: (p) => `Father ${p.first} asks for <b>120 stone</b> to mend the chapel's old bell tower.`,
    opts: [{ label: 'Give 120 🪨 stone', cost: { stone: 120 }, fx: () => { for (const x of G.s.people) x.mood += 4; return 'The bell rings clear across the valley. The village feels blessed.'; } },
      { label: 'Not this time', fx: (p) => { p.mood -= 6; return `Father ${p.first} prays for patience.`; } }] },
  { id: 'sick', parent: true, text: (p, q) => `${p.first}'s little ${q.first} has a fever. ${p.g === 'm' ? 'He' : 'She'} begs <b>60 gold</b> for the healer.`,
    opts: [{ label: 'Pay the healer (60 🪙)', cost: { gold: 60 }, fx: (p, q) => { moodFam(p, 15); return `The healer's herbs work. Little ${q.first} is running and laughing again!`; } },
      { label: 'Refuse', fx: (p, q) => { moodFam(p, -15); return `${q.first} slowly gets better, but the family will not forget.`; } }] },
  { id: 'bandits', job: null, text: (p) => `${p.first} saw masked men lurking in the woods. "Bandits, my King! Shall we post extra guards?" (<b>80 gold</b>)`,
    opts: [{ label: 'Post guards (80 🪙)', cost: { gold: 80 }, fx: () => { G.s.world.nextBandit = G.s.world.gameTime + 600; for (const x of G.s.people) x.mood += 3; return 'Guards patrol the forest paths. The bandits stay away for now.'; } },
      { label: 'Ignore it', fx: () => { G.s.world.nextBandit = Math.min(G.s.world.nextBandit, G.s.world.gameTime + 30); return 'Hmm... the bandits grow bolder. Watch the world map!'; } }] },
  { id: 'music', job: 'innkeeper', text: (p) => `${p.first} the Innkeeper wants to hire travelling minstrels for a music night — <b>80 gold</b>.`,
    opts: [{ label: 'Hire minstrels (80 🪙)', cost: { gold: 80 }, fx: () => { for (const x of G.s.people) x.mood += 6; return 'Lutes and pipes play late into the evening. What a night!'; } },
      { label: 'No music', fx: (p) => { p.mood -= 4; return 'The tavern is quiet tonight.'; } }] },
  { id: 'wedding', single: true, text: (p) => `${fullName(p)} is in love and hopes to marry soon! A royal wedding gift of <b>100 gold</b>?`,
    opts: [{ label: 'Give a gift (100 🪙)', cost: { gold: 100 }, fx: (p) => { p.mood += 20; moodFam(p, 6); return `${p.first} weeps with joy. "Long live the King!"`; } },
      { label: 'Send my best wishes', fx: (p) => { p.mood += 3; return `${p.first} smiles politely.`; } }] },
  { id: 'trees', job: 'woodcutter', text: (p) => `${p.first} the Woodcutter wants to plant young trees so the forest never runs out (<b>20 gold</b>).`,
    opts: [{ label: 'Plant trees (20 🪙)', cost: { gold: 20 }, fx: (p) => { p.mood += 8; G.hooks.plantTrees && G.hooks.plantTrees(4); gain({ wood: 60 }); return 'Four saplings are planted, and the old deadwood gives 60 wood.'; } },
      { label: 'No need', fx: (p) => `${p.first} shrugs and goes back to chopping.` }] },
  { id: 'well', job: null, text: (p) => `${p.first} says the walk to the well is long for the old folk. Build a new well? (<b>40 stone</b>, placed for you)`,
    opts: [{ label: 'Yes (40 🪨)', cost: { stone: 40 }, fx: (p) => { const ok = G.hooks.autoBuild && G.hooks.autoBuild('well'); p.mood += 8; return ok ? 'A new well is dug near the cottages!' : 'There was no room for a well, so the stone was used to pave the market. Everyone is pleased.'; } },
      { label: 'Not now', fx: (p) => { p.mood -= 4; return 'The old folk keep walking.'; } }] },
];

function moodJob(job, v) { for (const x of G.s.people) if (x.job === job) x.mood += v; }
function moodFam(p, v) { for (const x of familyMembers(p.fam)) x.mood += v; }
const adults = () => G.s.people.filter((p) => stageOf(p) >= 2);

export function maybeNewRequest() {
  const s = G.s;
  const now = Date.now();
  if (!s.requestNext) s.requestNext = now + 90 * 1000;
  if (s.request || now < s.requestNext) return;
  s.requestNext = now + rand(240, 420) * 1000;
  const opts = [];
  for (const t of T) {
    let p = null, q = null;
    if (t.job) p = pick(adults().filter((x) => x.job === t.job) || []);
    else if (t.elder) p = pick(G.s.people.filter((x) => stageOf(x) === 3));
    else if (t.pair) { const a = adults(); p = pick(a); q = pick(a.filter((x) => x.fam !== (p && p.fam))); }
    else if (t.parent) {
      const kids = G.s.people.filter((x) => stageOf(x) <= 1);
      q = pick(kids);
      if (q) p = pick(adults().filter((x) => x.fam === q.fam));
    } else if (t.single) p = pick(adults().filter((x) => !x.spouse));
    else p = pick(adults());
    if (!p || ((t.pair || t.parent) && !q)) continue;
    if (s.lastRequest === t.id) continue;
    opts.push({ t, p, q });
  }
  if (!opts.length) return;
  const { t, p, q } = pick(opts);
  s.request = { tid: t.id, pid: p.id, qid: q ? q.id : 0, at: now };
  s.lastRequest = t.id;
  G.hooks.requestArrived && G.hooks.requestArrived();
}

export function requestView() {
  const r = G.s.request;
  if (!r) return null;
  const t = T.find((x) => x.id === r.tid);
  const p = G.s.people.find((x) => x.id === r.pid);
  const q = r.qid ? G.s.people.find((x) => x.id === r.qid) : null;
  if (!t || !p || (r.qid && !q)) { G.s.request = null; return null; }
  return {
    person: p,
    text: t.text(p, q),
    options: t.opts.map((o) => ({ label: typeof o.label === 'function' ? o.label(p, q) : o.label, cost: o.cost, afford: !o.cost || canAfford(o.cost) })),
  };
}

export function answerRequest(i) {
  const r = G.s.request;
  if (!r) return '';
  const t = T.find((x) => x.id === r.tid);
  const p = G.s.people.find((x) => x.id === r.pid);
  const q = r.qid ? G.s.people.find((x) => x.id === r.qid) : null;
  const o = t.opts[i];
  if (o.cost && !pay(o.cost)) { toast('We cannot afford that, my King.', '💰'); return null; }
  const msg = o.fx(p, q);
  G.s.request = null;
  log(msg, '📜');
  return msg;
}
