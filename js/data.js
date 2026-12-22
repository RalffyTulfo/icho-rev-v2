/* ==========================================================================
   IChO Trap-First Trainer — Data Layer, Subunit Indexing & Search Engine
   - Loads ./data/icho-cards.json (290 cards across Units 01-05)
   - Optionally merges ./data/sample-interactions.json (Phase 2 interactive items)
   - Applies local Admin custom card overrides from storage.js
   - Includes compact Periodic Table (118 elements) & IChO Physical Constants
   ========================================================================== */

import { stripQTag, subunitPrefix, questionIndex, unitNumber, compareCode, unique } from './utils.js';
import { getCustomCards, getApprovedInteractions } from './storage.js';

/** Exact 17 subunit -> labType mappings extracted from the legacy trainer. */
export const LAB_SUBUNITS = [
  { code: '1.1.1', labType: 'nodes', label: 'Orbital Nodes & Radial Density' },
  { code: '1.2.4', labType: 'cft', label: 'Crystal Field Splitting (Octahedral/Tetrahedral)' },
  { code: '2.1.2', labType: 'vsepr', label: 'VSEPR 3D Molecular Geometry' },
  { code: '2.4.2', labType: 'mot', label: 'MO Theory Energy Diagram (s-p mixing)' },
  { code: '2.4.4', labType: 'mot', label: 'MO Theory: Heteronuclear & Ion Orders' },
  { code: '3.1.2', labType: 'thermo', label: 'Thermodynamics & State-Function Lab' },
  { code: '4.1.2', labType: 'aufbau', label: 'Aufbau, Hund & Chromium/Copper Exceptions' },
  { code: '5.1.2', labType: 'u5_1', label: 'Unit 5.1 · s-Block & Main-Group Trends' },
  { code: '5.2.2', labType: 'u5_2', label: 'Unit 5.2 · Group 13–14 Chemistry' },
  { code: '5.3.2', labType: 'u5_3a', label: 'Unit 5.3a · Nitrogen & Phosphorus Oxides' },
  { code: '5.3.4', labType: 'u5_3b', label: 'Unit 5.3b · Oxygen & Sulfur Chemistry' },
  { code: '5.3.6', labType: 'u5_3c', label: 'Unit 5.3c · Halogens & Interhalogens' },
  { code: '5.4.7', labType: 'u5_4', label: 'Unit 5.4 · Qualitative Analysis & Precipitates' },
  { code: '5.6.2', labType: 'u5_6_complex', label: 'Unit 5.6 · Coordination Complexes & Isomers' },
  { code: '5.6.4', labType: 'cft', label: 'Unit 5.6 · Crystal Field Theory & Spin States' },
  { code: '5.6.5', labType: 'u5_6_3d', label: 'Unit 5.6 · 3d Transition Metal Redox & Color' },
  { code: '5.7.1', labType: 'u5_7', label: 'Unit 5.7 · Industrial Processes (Haber, Contact, Solvay)' },
];

const EXACT_LAB_MAP = new Map(LAB_SUBUNITS.map(l => [l.code, l.labType]));

/** Map any of the 58 card subunit codes to its closest relevant labType (or null). */
export function getLabTypeForSubunit(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  if (EXACT_LAB_MAP.has(c)) return EXACT_LAB_MAP.get(c);
  if (c === '5.1') return 'u5_1';
  if (c === '5.2') return 'u5_2';
  if (c === '5.3.1' || c === '5.3.2') return 'u5_3a';
  if (c === '5.3.3' || c === '5.3.4' || c === '5.3.5') return 'u5_3b';
  if (c === '5.3.6' || c === '5.3.7') return 'u5_3c';
  if (c === '5.4') return 'u5_4';
  if (c === '5.6.1' || c === '5.6.2') return 'u5_6_complex';
  if (c === '5.6.4') return 'cft';
  if (c === '5.6.5') return 'u5_6_3d';
  if (c === '5.7') return 'u5_7';
  if (c.startsWith('1.1')) return 'nodes';
  if (c.startsWith('1.2')) return 'aufbau';
  if (c.startsWith('2.1')) return 'vsepr';
  if (c.startsWith('2.4')) return 'mot';
  if (c.startsWith('3.1')) return 'thermo';
  if (c.startsWith('4.1')) return 'aufbau';
  return null;
}

export function getLabMeta(labType) {
  return LAB_SUBUNITS.find(l => l.labType === labType) || null;
}

let rawBaseCards = [];
let sampleInteractions = {};
let sampleLoaded = false;
let cache = null;
let loadPromise = null;

function normalizeCard(raw) {
  const moduleCode = String(raw.moduleCode || '').trim();
  const subCode = subunitPrefix(moduleCode);
  const title = String(raw.title || raw.id || 'Untitled Card').trim();
  const approvedMap = getApprovedInteractions();
  const approvedInter = approvedMap[raw.id] || null;
  const sampleInter = sampleInteractions[raw.id] || null;
  const interaction = approvedInter || raw.interaction || sampleInter || null;
  const interactionSource = approvedInter ? 'approved' : (raw.interaction ? 'bundled' : (sampleInter ? 'sample' : null));

  return {
    id: String(raw.id),
    unit: String(raw.unit || 'Unit 01').trim(),
    unitNum: unitNumber(raw.unit),
    moduleCode,
    subunitCode: subCode,
    qNum: questionIndex(moduleCode),
    title,
    cleanTitle: stripQTag(title),
    isBeyondSyllabus: Boolean(raw.isBeyondSyllabus),
    prompt: String(raw.prompt || raw.question || '').trim(),
    question: String(raw.question || raw.prompt || '').trim(),
    prerequisitesHint: String(raw.prerequisitesHint || '').trim(),
    markScheme: Array.isArray(raw.markScheme) ? raw.markScheme.map(x => String(x)) : [],
    workedSolution: String(raw.workedSolution || '').trim(),
    trapMisconception: String(raw.trapMisconception || '').trim(),
    trapWhy: String(raw.trapWhy || '').trim(),
    tldr: String(raw.tldr || '').trim(),
    lessonCore: String(raw.lessonCore || '').trim(),
    keyEquations: Array.isArray(raw.keyEquations) ? raw.keyEquations.map(x => String(x)) : [],
    connections: Array.isArray(raw.connections)
      ? raw.connections.filter(c => c && c.targetId).map(c => ({ label: String(c.label || c.targetId), targetId: String(c.targetId) }))
      : [],
    labType: getLabTypeForSubunit(subCode),
    interaction,
    interactionSource,
    _isSampleInteraction: Boolean(!raw.interaction && sampleInter),
    _isCustom: Boolean(raw._isCustom),
  };
}

function rebuildIndexes() {
  const byId = new Map();
  for (const raw of rawBaseCards) {
    byId.set(raw.id, normalizeCard(raw));
  }
  // Overlay any user/admin custom edits or new cards
  for (const custom of getCustomCards()) {
    const existing = byId.get(custom.id);
    const merged = existing ? { ...existing, ...custom, _isCustom: true } : { ...custom, _isCustom: true };
    byId.set(custom.id, normalizeCard(merged));
  }

  const cards = Array.from(byId.values()).sort((a, b) => {
    if (a.unitNum !== b.unitNum) return a.unitNum - b.unitNum;
    const sc = compareCode(a.subunitCode, b.subunitCode);
    if (sc !== 0) return sc;
    return a.qNum - b.qNum;
  });

  const subunitMap = new Map();
  for (const card of cards) {
    const key = card.subunitCode;
    if (!subunitMap.has(key)) {
      subunitMap.set(key, {
        code: key,
        unit: card.unit,
        unitNum: card.unitNum,
        title: card.cleanTitle,
        lessonCore: card.lessonCore,
        tldr: card.tldr,
        prerequisitesHint: card.prerequisitesHint,
        keyEquations: [],
        cards: [],
        isBeyondSyllabus: false,
        labType: card.labType,
        connections: [],
      });
    }
    const sub = subunitMap.get(key);
    sub.cards.push(card);
    if (card.lessonCore && card.lessonCore.length > sub.lessonCore.length) {
      sub.lessonCore = card.lessonCore;
    }
    if (!sub.tldr && card.tldr) sub.tldr = card.tldr;
    if (!sub.prerequisitesHint && card.prerequisitesHint) sub.prerequisitesHint = card.prerequisitesHint;
    if (card.isBeyondSyllabus) sub.isBeyondSyllabus = true;
    for (const eq of card.keyEquations) {
      if (eq && !sub.keyEquations.includes(eq)) sub.keyEquations.push(eq);
    }
    for (const conn of card.connections) {
      if (!sub.connections.some(x => x.targetId === conn.targetId)) sub.connections.push(conn);
    }
  }

  const subunits = Array.from(subunitMap.values()).sort((a, b) => {
    if (a.unitNum !== b.unitNum) return a.unitNum - b.unitNum;
    return compareCode(a.code, b.code);
  });

  const unitMap = new Map();
  for (const sub of subunits) {
    if (!unitMap.has(sub.unit)) {
      unitMap.set(sub.unit, {
        id: sub.unit,
        unitNum: sub.unitNum,
        label: sub.unit,
        subunits: [],
        cardCount: 0,
        sampleTopics: [],
      });
    }
    const u = unitMap.get(sub.unit);
    u.subunits.push(sub);
    u.cardCount += sub.cards.length;
    if (u.sampleTopics.length < 3) {
      const short = sub.title.split(':')[0].split('—')[0].trim();
      if (short && !u.sampleTopics.includes(short)) u.sampleTopics.push(short);
    }
  }

  const units = Array.from(unitMap.values()).sort((a, b) => a.unitNum - b.unitNum);
  for (const u of units) {
    u.summary = u.sampleTopics.join(' · ');
  }

  // Deduplicated labs catalog
  const seenLabs = new Set();
  const labs = [];
  for (const item of LAB_SUBUNITS) {
    if (seenLabs.has(item.labType)) continue;
    seenLabs.add(item.labType);
    labs.push({
      ...item,
      subunitCodes: LAB_SUBUNITS.filter(x => x.labType === item.labType).map(x => x.code),
    });
  }

  cache = { cards, byId, subunits, subunitMap, units, unitMap, labs, sampleLoaded };
  return cache;
}

export async function loadData({ force = false } = {}) {
  if (cache && !force) return cache;
  if (loadPromise && !force) return loadPromise;

  loadPromise = (async () => {
    const res = await fetch('./data/icho-cards.json', { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Could not load card bank (HTTP ${res.status}).`);
    }
    const json = await res.json();
    if (!Array.isArray(json)) {
      throw new Error('Card bank JSON is not an array.');
    }
    rawBaseCards = json;

    // Optional Phase 2 sample interactions (non-fatal if absent)
    sampleInteractions = {};
    sampleLoaded = false;
    try {
      const sRes = await fetch('./data/sample-interactions.json', { cache: 'no-cache' });
      if (sRes.ok) {
        const sJson = await sRes.json();
        const items = Array.isArray(sJson?.interactions) ? sJson.interactions
          : (sJson && typeof sJson === 'object' ? Object.entries(sJson).filter(([k]) => !k.startsWith('_')).map(([cardId, interaction]) => ({ cardId, interaction })) : []);
        for (const entry of items) {
          if (entry && entry.cardId && entry.interaction) {
            sampleInteractions[entry.cardId] = entry.interaction;
          }
        }
        sampleLoaded = true;
      }
    } catch (_) { /* optional file */ }

    const built = rebuildIndexes();
    loadPromise = null;
    return built;
  })().catch(err => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export function refreshFromStorage() {
  return rebuildIndexes();
}

export function isDataLoaded() {
  return Boolean(cache);
}

export function getCards() { return cache ? cache.cards : []; }
export function getCardById(id) { return cache ? (cache.byId.get(id) || null) : null; }
export function getUnits() { return cache ? cache.units : []; }
export function getSubunits(unitFilter = null) {
  if (!cache) return [];
  if (!unitFilter || unitFilter === 'all') return cache.subunits;
  return cache.subunits.filter(s => s.unit === unitFilter);
}
export function getSubunitByCode(code) { return cache ? (cache.subunitMap.get(String(code)) || null) : null; }
export function getCardsBySubunit(code) { return getSubunitByCode(code)?.cards || []; }
export function getCardsByUnit(unit) {
  if (!cache) return [];
  return cache.cards.filter(c => c.unit === unit);
}
export function getLabs() { return cache ? cache.labs : []; }
export function getSampleInteractionCount() {
  return Object.keys(sampleInteractions).length;
}
export function getConnections(cardId) {
  const card = getCardById(cardId);
  if (!card) return [];
  return card.connections
    .map(c => ({ ...c, card: getCardById(c.targetId) }))
    .filter(c => Boolean(c.card));
}

export function filterCards(opts = {}, progressMap = {}, bookmarkSet = new Set(), dueSet = new Set()) {
  const {
    unit = 'all',
    subunit = 'all',
    status = 'all',
    showBeyondSyllabus = true,
    onlyBookmarked = false,
    onlyDue = false,
    onlyInteractive = false,
    query = '',
  } = opts;
  const q = String(query || '').trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  return getCards().filter(card => {
    if (unit !== 'all' && card.unit !== unit) return false;
    if (subunit !== 'all' && card.subunitCode !== subunit) return false;
    if (!showBeyondSyllabus && card.isBeyondSyllabus) return false;
    if (onlyBookmarked && !bookmarkSet.has(card.id)) return false;
    if (onlyDue && !dueSet.has(card.id)) return false;
    if (onlyInteractive && !card.interaction) return false;

    const st = progressMap[card.id]?.status || 'new';
    if (status !== 'all' && st !== status) return false;

    if (tokens.length > 0) {
      const hay = `${card.moduleCode} ${card.title} ${card.prompt} ${card.trapMisconception} ${card.tldr} ${card.keyEquations.join(' ')}`.toLowerCase();
      for (const tok of tokens) {
        if (!hay.includes(tok)) return false;
      }
    }
    return true;
  });
}

/** Grouped scored search for the Command Palette (Ctrl/Cmd+K). */
export function searchAll(query, { limit = 18 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || !cache) return { lessons: [], cards: [], labs: [], total: 0 };
  const tokens = unique(q.split(/\s+/).filter(Boolean));

  const scoreText = (fields) => {
    let score = 0;
    for (const [txt, weight] of fields) {
      const low = String(txt || '').toLowerCase();
      if (!low) continue;
      if (low === q) score += weight * 5;
      else if (low.startsWith(q)) score += weight * 3;
      else if (low.includes(q)) score += weight * 2;
      for (const tok of tokens) {
        if (low.includes(tok)) score += weight;
      }
    }
    return score;
  };


function editDist1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    diff += 1;
    if (diff > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}

function tokenMatch(hay, words, tok) {
  if (hay.includes(tok)) return true;
  if (tok.length < 4) return false;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (w.length >= 3 && Math.abs(w.length - tok.length) <= 1 && editDist1(w, tok)) return true;
  }
  return false;
}

  const matchAll = (hay) => { const words = hay.split(/[^a-z0-9]+/).filter(Boolean); return tokens.every(t => tokenMatch(hay, words, t)); };

  const lessons = [];
  for (const s of cache.subunits) {
    const hay = `${s.code} ${s.unit} ${s.title} ${s.tldr} ${s.lessonCore}`.toLowerCase();
    if (!matchAll(hay)) continue;
    lessons.push({
      item: s,
      score: scoreText([[s.code, 10], [s.title, 6], [s.tldr, 3], [s.lessonCore, 1]]),
    });
  }
  lessons.sort((a, b) => b.score - a.score);

  const cards = [];
  for (const c of cache.cards) {
    const hay = `${c.moduleCode} ${c.id} ${c.title} ${c.prompt} ${c.trapMisconception} ${c.tldr} ${c.keyEquations.join(' ')}`.toLowerCase();
    if (!matchAll(hay)) continue;
    cards.push({
      item: c,
      score: scoreText([[c.moduleCode, 9], [c.cleanTitle, 5], [c.prompt, 3], [c.trapMisconception, 3], [c.tldr, 2]]),
    });
  }
  cards.sort((a, b) => b.score - a.score);

  const labs = [];
  for (const l of cache.labs) {
    const hay = `${l.labType} ${l.code} ${l.label} ${l.subunitCodes.join(' ')}`.toLowerCase();
    if (!matchAll(hay)) continue;
    labs.push({ item: l, score: scoreText([[l.labType, 8], [l.label, 6], [l.code, 4]]) });
  }
  labs.sort((a, b) => b.score - a.score);

  const outLessons = lessons.slice(0, Math.min(6, limit)).map(x => x.item);
  const outCards = cards.slice(0, Math.min(10, limit)).map(x => x.item);
  const outLabs = labs.slice(0, 5).map(x => x.item);
  return {
    lessons: outLessons,
    cards: outCards,
    labs: outLabs,
    total: outLessons.length + outCards.length + outLabs.length,
  };
}

export function getStats(progressMap = {}, bookmarkSet = new Set(), dueSet = new Set()) {
  const cards = getCards();
  const overall = {
    total: cards.length,
    mastered: 0,
    review: 0,
    trapped: 0,
    newCount: 0,
    bookmarked: bookmarkSet.size,
    due: dueSet.size,
    interactive: 0,
    totalAttempts: 0,
    totalTrapHits: 0,
  };
  const perUnit = new Map();

  for (const u of getUnits()) {
    perUnit.set(u.id, {
      unit: u.id,
      unitNum: u.unitNum,
      summary: u.summary,
      total: 0,
      mastered: 0,
      review: 0,
      trapped: 0,
      newCount: 0,
    });
  }

  for (const c of cards) {
    const rec = progressMap[c.id];
    const st = rec?.status || 'new';
    if (c.interaction) overall.interactive += 1;
    if (rec) {
      overall.totalAttempts += rec.attempts || 0;
      overall.totalTrapHits += rec.trapHits || 0;
    }
    if (st === 'mastered') overall.mastered += 1;
    else if (st === 'review') overall.review += 1;
    else if (st === 'trapped') overall.trapped += 1;
    else overall.newCount += 1;

    const ub = perUnit.get(c.unit);
    if (ub) {
      ub.total += 1;
      if (st === 'mastered') ub.mastered += 1;
      else if (st === 'review') ub.review += 1;
      else if (st === 'trapped') ub.trapped += 1;
      else ub.newCount += 1;
    }
  }

  overall.pctMastered = overall.total > 0 ? Math.round((overall.mastered / overall.total) * 100) : 0;
  overall.trapRate = overall.totalAttempts > 0 ? Math.round((overall.totalTrapHits / overall.totalAttempts) * 100) : 0;
  return { overall, perUnit: Array.from(perUnit.values()) };
}

export function getNextRecommendedCard(progressMap = {}, dueSet = new Set()) {
  const cards = getCards();
  if (!cards.length) return null;
  const due = cards.find(c => dueSet.has(c.id));
  if (due) return due;
  const trapped = cards.find(c => progressMap[c.id]?.status === 'trapped');
  if (trapped) return trapped;
  const review = cards.find(c => progressMap[c.id]?.status === 'review');
  if (review) return review;
  const fresh = cards.find(c => !progressMap[c.id] || progressMap[c.id].status === 'new');
  return fresh || cards[0];
}

/* --- Compact Reference Constants for Tools Drawer --- */
export const ICHO_CONSTANTS = [
  { sym: 'R', name: 'Ideal gas constant', val: '8.31446 J mol⁻¹ K⁻¹ (0.082057 L atm mol⁻¹ K⁻¹)' },
  { sym: 'F', name: 'Faraday constant', val: '96 485.3 C mol⁻¹' },
  { sym: 'N_A', name: 'Avogadro constant', val: '6.02214 × 10²³ mol⁻¹' },
  { sym: 'h', name: 'Planck constant', val: '6.62607 × 10⁻³⁴ J s' },
  { sym: 'c', name: 'Speed of light', val: '2.99792 × 10⁸ m s⁻¹' },
  { sym: 'k_B', name: 'Boltzmann constant', val: '1.38065 × 10⁻²³ J K⁻¹' },
  { sym: 'e', name: 'Elementary charge', val: '1.60218 × 10⁻¹⁹ C' },
  { sym: 'm_e', name: 'Electron mass', val: '9.10938 × 10⁻³¹ kg' },
  { sym: 'a_0', name: 'Bohr radius', val: '52.9177 pm' },
  { sym: 'R_H', name: 'Rydberg constant', val: '1.09737 × 10⁷ m⁻¹ (13.598 eV)' },
  { sym: 'V_m', name: 'Molar gas volume', val: '22.71 L/mol (STP 0°C, 1 bar) · 22.41 L/mol (1 atm)' },
  { sym: 'K_w', name: 'Water autoionization (25 °C)', val: '1.00 × 10⁻¹⁴' },
];

/* Compact IUPAC Periodic Table [Z, sym, name, mass, group, period, block] */
export const ELEMENTS = [
  [1,'H','Hydrogen',1.008,1,1,'s'],[2,'He','Helium',4.003,18,1,'s'],
  [3,'Li','Lithium',6.94,1,2,'s'],[4,'Be','Beryllium',9.012,2,2,'s'],
  [5,'B','Boron',10.81,13,2,'p'],[6,'C','Carbon',12.01,14,2,'p'],
  [7,'N','Nitrogen',14.01,15,2,'p'],[8,'O','Oxygen',16.00,16,2,'p'],
  [9,'F','Fluorine',19.00,17,2,'p'],[10,'Ne','Neon',20.18,18,2,'p'],
  [11,'Na','Sodium',22.99,1,3,'s'],[12,'Mg','Magnesium',24.31,2,3,'s'],
  [13,'Al','Aluminium',26.98,13,3,'p'],[14,'Si','Silicon',28.09,14,3,'p'],
  [15,'P','Phosphorus',30.97,15,3,'p'],[16,'S','Sulfur',32.06,16,3,'p'],
  [17,'Cl','Chlorine',35.45,17,3,'p'],[18,'Ar','Argon',39.95,18,3,'p'],
  [19,'K','Potassium',39.10,1,4,'s'],[20,'Ca','Calcium',40.08,2,4,'s'],
  [21,'Sc','Scandium',44.96,3,4,'d'],[22,'Ti','Titanium',47.87,4,4,'d'],
  [23,'V','Vanadium',50.94,5,4,'d'],[24,'Cr','Chromium',52.00,6,4,'d'],
  [25,'Mn','Manganese',54.94,7,4,'d'],[26,'Fe','Iron',55.85,8,4,'d'],
  [27,'Co','Cobalt',58.93,9,4,'d'],[28,'Ni','Nickel',58.69,10,4,'d'],
  [29,'Cu','Copper',63.55,11,4,'d'],[30,'Zn','Zinc',65.38,12,4,'d'],
  [31,'Ga','Gallium',69.72,13,4,'p'],[32,'Ge','Germanium',72.63,14,4,'p'],
  [33,'As','Arsenic',74.92,15,4,'p'],[34,'Se','Selenium',78.97,16,4,'p'],
  [35,'Br','Bromine',79.90,17,4,'p'],[36,'Kr','Krypton',83.80,18,4,'p'],
  [37,'Rb','Rubidium',85.47,1,5,'s'],[38,'Sr','Strontium',87.62,2,5,'s'],
  [39,'Y','Yttrium',88.91,3,5,'d'],[40,'Zr','Zirconium',91.22,4,5,'d'],
  [41,'Nb','Niobium',92.91,5,5,'d'],[42,'Mo','Molybdenum',95.95,6,5,'d'],
  [43,'Tc','Technetium',98,7,5,'d'],[44,'Ru','Ruthenium',101.07,8,5,'d'],
  [45,'Rh','Rhodium',102.91,9,5,'d'],[46,'Pd','Palladium',106.42,10,5,'d'],
  [47,'Ag','Silver',107.87,11,5,'d'],[48,'Cd','Cadmium',112.41,12,5,'d'],
  [49,'In','Indium',114.82,13,5,'p'],[50,'Sn','Tin',118.71,14,5,'p'],
  [51,'Sb','Antimony',121.76,15,5,'p'],[52,'Te','Tellurium',127.60,16,5,'p'],
  [53,'I','Iodine',126.90,17,5,'p'],[54,'Xe','Xenon',131.29,18,5,'p'],
  [55,'Cs','Caesium',132.91,1,6,'s'],[56,'Ba','Barium',137.33,2,6,'s'],
  [57,'La','Lanthanum',138.91,3,6,'f'],[72,'Hf','Hafnium',178.49,4,6,'d'],
  [73,'Ta','Tantalum',180.95,5,6,'d'],[74,'W','Tungsten',183.84,6,6,'d'],
  [75,'Re','Rhenium',186.21,7,6,'d'],[76,'Os','Osmium',190.23,8,6,'d'],
  [77,'Ir','Iridium',192.22,9,6,'d'],[78,'Pt','Platinum',195.08,10,6,'d'],
  [79,'Au','Gold',196.97,11,6,'d'],[80,'Hg','Mercury',200.59,12,6,'d'],
  [81,'Tl','Thallium',204.38,13,6,'p'],[82,'Pb','Lead',207.2,14,6,'p'],
  [83,'Bi','Bismuth',208.98,15,6,'p'],[84,'Po','Polonium',209,16,6,'p'],
  [85,'At','Astatine',210,17,6,'p'],[86,'Rn','Radon',222,18,6,'p'],
  [87,'Fr','Francium',223,1,7,'s'],[88,'Ra','Radium',226,2,7,'s'],
  [89,'Ac','Actinium',227,3,7,'f'],[104,'Rf','Rutherfordium',267,4,7,'d'],
  [105,'Db','Dubnium',268,5,7,'d'],[106,'Sg','Seaborgium',269,6,7,'d'],
  [107,'Bh','Bohrium',270,7,7,'d'],[108,'Hs','Hassium',277,8,7,'d'],
  [109,'Mt','Meitnerium',278,9,7,'d'],[110,'Ds','Darmstadtium',281,10,7,'d'],
  [111,'Rg','Roentgenium',282,11,7,'d'],[112,'Cn','Copernicium',285,12,7,'d'],
  [113,'Nh','Nihonium',286,13,7,'p'],[114,'Fl','Flerovium',289,14,7,'p'],
  [115,'Mc','Moscovium',290,15,7,'p'],[116,'Lv','Livermorium',293,16,7,'p'],
  [117,'Ts','Tennessine',294,17,7,'p'],[118,'Og','Oganesson',294,18,7,'p'],
  // Lanthanides (period row 8 for compact display)
  [58,'Ce','Cerium',140.12,4,8,'f'],[59,'Pr','Praseodymium',140.91,5,8,'f'],
  [60,'Nd','Neodymium',144.24,6,8,'f'],[61,'Pm','Promethium',145,7,8,'f'],
  [62,'Sm','Samarium',150.36,8,8,'f'],[63,'Eu','Europium',151.96,9,8,'f'],
  [64,'Gd','Gadolinium',157.25,10,8,'f'],[65,'Tb','Terbium',158.93,11,8,'f'],
  [66,'Dy','Dysprosium',162.50,12,8,'f'],[67,'Ho','Holmium',164.93,13,8,'f'],
  [68,'Er','Erbium',167.26,14,8,'f'],[69,'Tm','Thulium',168.93,15,8,'f'],
  [70,'Yb','Ytterbium',173.05,16,8,'f'],[71,'Lu','Lutetium',174.97,17,8,'f'],
  // Actinides (period row 9)
  [90,'Th','Thorium',232.04,4,9,'f'],[91,'Pa','Protactinium',231.04,5,9,'f'],
  [92,'U','Uranium',238.03,6,9,'f'],[93,'Np','Neptunium',237,7,9,'f'],
  [94,'Pu','Plutonium',244,8,9,'f'],[95,'Am','Americium',243,9,9,'f'],
  [96,'Cm','Curium',247,10,9,'f'],[97,'Bk','Berkelium',247,11,9,'f'],
  [98,'Cf','Californium',251,12,9,'f'],[99,'Es','Einsteinium',252,13,9,'f'],
  [100,'Fm','Fermium',257,14,9,'f'],[101,'Md','Mendelevium',258,15,9,'f'],
  [102,'No','Nobelium',259,16,9,'f'],[103,'Lr','Lawrencium',266,17,9,'f'],
].map(([z, sym, name, mass, group, period, block]) => ({ z, sym, name, mass, group, period, block }));
