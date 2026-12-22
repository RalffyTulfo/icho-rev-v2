/* ==========================================================================
   IChO Trap-First Trainer — Phase 2 Validator, Answer Checker & Self-Test
   Handles ALL 10 builder types with:
     - Equivalent orbital boxes (multiset per energy level) + Pauli/Hund feedback
     - Equivalent bond endpoints (undirected a|b) & alsoAccept resonance forms
     - Isomer relation checks (cis, trans, fac, mer, chiral) from 3D slot vectors
     - Lowest whole-number stoichiometric balance + decoy suppression check
     - Free-order calculation step groups + tolerancePercent + sci-notation
     - Ranking tiers (supports ties)
     - Reason chain alsoAccept arrays
     - Compare table cells (rowId|columnId)
     - Placement slot mapping
     - Process flow directed links & condition sets
     - Declarative traps: [{ when: {...}, say: "..." }]
   ========================================================================== */

import { parseNumberInput } from '../math.js';
import { bondKey, sameMultiset, isPlainObject } from './shared.js';

export const BUILDER_TYPES = [
  'orbital',
  'structure',
  'isomer',
  'balance',
  'calculation',
  'ranking',
  'reason_chain',
  'compare_table',
  'placement',
  'process_flow',
];

const VALID_STATUSES = new Set(['ok', 'unsure', 'card_error']);

/* --- 3D Geometry Slot Templates shared with isomer.js --- */
export const ISOMER_SLOTS = {
  octahedral: [
    { id: 'v0', label: '1 (+z)', pos: [0, 0, 1] },
    { id: 'v1', label: '2 (−z)', pos: [0, 0, -1] },
    { id: 'v2', label: '3 (+x)', pos: [1, 0, 0] },
    { id: 'v3', label: '4 (−x)', pos: [-1, 0, 0] },
    { id: 'v4', label: '5 (+y)', pos: [0, 1, 0] },
    { id: 'v5', label: '6 (−y)', pos: [0, -1, 0] },
  ],
  square_planar: [
    { id: 'v0', label: '1 (+x)', pos: [1, 0, 0] },
    { id: 'v1', label: '2 (+y)', pos: [0, 1, 0] },
    { id: 'v2', label: '3 (−x)', pos: [-1, 0, 0] },
    { id: 'v3', label: '4 (−y)', pos: [0, -1, 0] },
  ],
  tetrahedral: [
    { id: 'v0', label: '1', pos: [1, 1, 1] },
    { id: 'v1', label: '2', pos: [1, -1, -1] },
    { id: 'v2', label: '3', pos: [-1, 1, -1] },
    { id: 'v3', label: '4', pos: [-1, -1, 1] },
  ],
};

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function gcdList(nums) {
  const pos = nums.filter(n => n > 0);
  if (!pos.length) return 1;
  return pos.reduce((acc, n) => gcd(acc, n), pos[0]);
}

function dot(u, v) {
  return u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
}

function norm(u) {
  return Math.sqrt(dot(u, u)) || 1;
}

function angleDeg(u, v) {
  const c = Math.max(-1, Math.min(1, dot(u, v) / (norm(u) * norm(v))));
  return Math.acos(c) * (180 / Math.PI);
}

/** Determine cis/trans between two occupied vertex vectors. */
function pairRelation(u, v, geometry) {
  const ang = angleDeg(u, v);
  if (geometry === 'octahedral' || geometry === 'square_planar') {
    if (ang > 155) return 'trans';
    if (ang > 70 && ang < 110) return 'cis';
  }
  return 'adjacent';
}

/**
 * Determine whether 3 vertices in an octahedral complex are 'fac' (all pairwise ~90°)
 * or 'mer' (one pair ~180°).
 */
function tripleOctahedralRelation(vecs) {
  if (vecs.length !== 3) return null;
  let hasTrans = false;
  for (let i = 0; i < 3; i += 1) {
    for (let j = i + 1; j < 3; j += 1) {
      if (angleDeg(vecs[i], vecs[j]) > 155) hasTrans = true;
    }
  }
  return hasTrans ? 'mer' : 'fac';
}

/** Check chirality for common tetrahedral/octahedral ligand distributions. */
function isChiralPlacement(geometry, placedMap) {
  const slots = ISOMER_SLOTS[geometry] || [];
  if (geometry === 'tetrahedral') {
    const vals = slots.map(s => placedMap[s.id]).filter(Boolean);
    return vals.length === 4 && new Set(vals).size === 4;
  }
  if (geometry === 'square_planar') return false;
  if (geometry === 'octahedral') {
    // Check mirror plane / inversion center across the 6 Cartesian axes
    // A vertex configuration is achiral iff some symmetry operation of Oh reverses orientation
    // For monodentate octahedral ligands, chiral only for e.g. Mabcdef/Ma2b2c2(all-cis);
    // check explicit inversion center or reflection across xy, xz, yz planes.
    const pos = {};
    for (const s of slots) pos[s.id] = placedMap[s.id] || null;
    if (Object.values(pos).some(v => !v)) return false;
    // Mirror xy (z -> -z swaps v0<->v1)
    if (pos.v0 === pos.v1) return false;
    // Mirror yz (x -> -x swaps v2<->v3)
    if (pos.v2 === pos.v3) return false;
    // Mirror xz (y -> -y swaps v4<->v5)
    if (pos.v4 === pos.v5) return false;
    // Diagonal mirror (x <-> y swaps v2<->v4, v3<->v5)
    if (pos.v2 === pos.v4 && pos.v3 === pos.v5) return false;
    if (pos.v2 === pos.v5 && pos.v3 === pos.v4) return false;
    // Diagonal mirror (x <-> z swaps v0<->v2, v1<->v3)
    if (pos.v0 === pos.v2 && pos.v1 === pos.v3) return false;
    if (pos.v0 === pos.v3 && pos.v1 === pos.v2) return false;
    // Diagonal mirror (y <-> z swaps v0<->v4, v1<->v5)
    if (pos.v0 === pos.v4 && pos.v1 === pos.v5) return false;
    if (pos.v0 === pos.v5 && pos.v1 === pos.v4) return false;
    return true;
  }
  return false;
}

/**
 * Evaluate declarative trap conditions `{ when: {...}, say: "..." }`.
 * Returns the first matching trap's `say` string or null.
 */
export function matchTraps(part, studentState) {
  const traps = Array.isArray(part?.traps) ? part.traps : [];
  if (!traps.length) return null;

  for (const trap of traps) {
    if (!isPlainObject(trap) || !isPlainObject(trap.when) || !trap.say) continue;
    if (doesTrapMatch(part, trap.when, studentState)) {
      return String(trap.say);
    }
  }
  return null;
}

function doesTrapMatch(part, when, st) {
  const type = part.type;
  for (const [key, expected] of Object.entries(when)) {
    if (type === 'orbital') {
      if (key === 'occupancy' && isPlainObject(expected)) {
        for (const [lvlId, expArr] of Object.entries(expected)) {
          if (!sameMultiset(st.occupancy?.[lvlId], expArr)) return false;
        }
      } else if (key === 'mixed' && isPlainObject(expected)) {
        for (const [k, v] of Object.entries(expected)) {
          if (Number(st.mixed?.[k] || 0) !== Number(v)) return false;
        }
      } else if (key === 'bondOrder') {
        const a = parseNumberInput(st.bondOrder);
        if (!Number.isFinite(a) || Math.abs(a - Number(expected)) > 0.01) return false;
      } else if (key === 'unpaired') {
        if (st.unpaired === '' || st.unpaired === null || st.unpaired === undefined) return false;
        if (Number(st.unpaired) !== Number(expected)) return false;
      } else if (key === 'hybrid' || key === 'geometry') {
        if (String(st[key] || '').toLowerCase() !== String(expected).toLowerCase()) return false;
      } else {
        return false;
      }
    } else if (type === 'structure') {
      if (key === 'bonds' && Array.isArray(expected)) {
        const cur = normalizeBondMap(st.bonds);
        for (const b of expected) {
          const bk = bondKey(b.a, b.b);
          if ((cur[bk] || 0) !== Number(b.order)) return false;
        }
      } else if (key === 'lonePairs' && isPlainObject(expected)) {
        for (const [aid, val] of Object.entries(expected)) {
          if (Number(st.lonePairs?.[aid] || 0) !== Number(val)) return false;
        }
      } else if (key === 'charges' && isPlainObject(expected)) {
        for (const [aid, val] of Object.entries(expected)) {
          if (Number(st.charges?.[aid] || 0) !== Number(val)) return false;
        }
      } else if (key === 'shape') {
        if (String(st.shape || '').toLowerCase() !== String(expected).toLowerCase()) return false;
      }
    } else if (type === 'isomer') {
      if (key === 'relations' && Array.isArray(expected)) {
        if (!checkIsomerRelations(part.geometry, st.placed || {}, expected).allOk) return false;
      } else if (key === 'chiral') {
        const chosen = st.chiral;
        if (typeof chosen === 'boolean' && chosen !== Boolean(expected)) return false;
        if (chosen === null || chosen === undefined) {
          if (isChiralPlacement(part.geometry, st.placed || {}) !== Boolean(expected)) return false;
        }
      }
    } else if (type === 'balance') {
      if ((key === 'left' || key === 'right') && isPlainObject(expected)) {
        for (const [sp, val] of Object.entries(expected)) {
          if (Number(st[key]?.[sp] || 0) !== Number(val)) return false;
        }
      }
    } else if (type === 'calculation') {
      if (key === 'steps' && Array.isArray(expected)) {
        if (!sameStepSequence(st.steps || [], expected, part.freeOrder)) return false;
      } else if (key === 'values' && isPlainObject(expected)) {
        const tolPct = Number(part.tolerancePercent ?? 1);
        for (const [rid, val] of Object.entries(expected)) {
          const num = parseNumberInput(st.values?.[rid]);
          const expNum = Number(val);
          if (!Number.isFinite(num)) return false;
          const lim = expNum === 0 ? 1e-9 : Math.abs(expNum) * (Math.max(tolPct, 0.5) / 100);
          if (Math.abs(num - expNum) > lim) return false;
        }
      } else if (key === 'units' && isPlainObject(expected)) {
        for (const [rid, u] of Object.entries(expected)) {
          if (String(st.units?.[rid] || '') !== String(u)) return false;
        }
      }
    } else if (type === 'ranking') {
      if (key === 'tiers' && Array.isArray(expected)) {
        if (!sameTiers(st.tiers || [], expected)) return false;
      }
    } else if (type === 'reason_chain') {
      if (key === 'chain' && Array.isArray(expected)) {
        const cur = st.chain || [];
        if (cur.length !== expected.length || !expected.every((id, i) => cur[i] === id)) return false;
      }
    } else if (type === 'compare_table') {
      if (key === 'cells' && isPlainObject(expected)) {
        for (const [ck, cid] of Object.entries(expected)) {
          if (String(st.cells?.[ck] || '') !== String(cid)) return false;
        }
      }
    } else if (type === 'placement') {
      if (key === 'placed' && isPlainObject(expected)) {
        for (const [itemId, slotId] of Object.entries(expected)) {
          if (String(st.placed?.[itemId] || '') !== String(slotId)) return false;
        }
      }
    } else if (type === 'process_flow') {
      if (key === 'links' && Array.isArray(expected)) {
        const have = new Set((st.links || []).map(([a, b]) => `${a}>${b}`));
        for (const [a, b] of expected) {
          if (!have.has(`${a}>${b}`)) return false;
        }
      } else if (key === 'on' && isPlainObject(expected)) {
        for (const [lk, expConds] of Object.entries(expected)) {
          const cur = new Set(st.on?.[lk] || []);
          for (const c of expConds) if (!cur.has(c)) return false;
        }
      }
    }
  }
  return true;
}

function normalizeBondMap(bonds) {
  const map = {};
  if (Array.isArray(bonds)) {
    for (const b of bonds) {
      if (!b || !b.a || !b.b || !Number(b.order)) continue;
      map[bondKey(b.a, b.b)] = Number(b.order);
    }
  } else if (isPlainObject(bonds)) {
    for (const [k, ord] of Object.entries(bonds)) {
      if (!Number(ord)) continue;
      const [a, b] = k.split('|');
      map[bondKey(a, b)] = Number(ord);
    }
  }
  return map;
}

function sameStepSequence(studentSteps, targetSteps, freeOrder = []) {
  if (!Array.isArray(studentSteps) || !Array.isArray(targetSteps)) return false;
  if (studentSteps.length !== targetSteps.length) return false;
  const groups = Array.isArray(freeOrder) ? freeOrder : [];
  const groupOf = new Map();
  groups.forEach((grp, idx) => {
    if (Array.isArray(grp)) grp.forEach(id => groupOf.set(id, idx));
  });

  // Group contiguous positions sharing a freeOrder group id
  let i = 0;
  while (i < targetSteps.length) {
    const tid = targetSteps[i];
    if (!groupOf.has(tid)) {
      if (studentSteps[i] !== tid) return false;
      i += 1;
      continue;
    }
    const gid = groupOf.get(tid);
    let j = i;
    while (j < targetSteps.length && groupOf.get(targetSteps[j]) === gid) j += 1;
    const expectedSet = targetSteps.slice(i, j).slice().sort();
    const gotSet = studentSteps.slice(i, j).slice().sort();
    if (expectedSet.length !== gotSet.length || !expectedSet.every((x, k) => x === gotSet[k])) {
      return false;
    }
    i = j;
  }
  return true;
}

function sameTiers(aTiers, bTiers) {
  if (!Array.isArray(aTiers) || !Array.isArray(bTiers)) return false;
  const normA = aTiers.filter(t => Array.isArray(t) && t.length > 0).map(t => t.slice().sort());
  const normB = bTiers.filter(t => Array.isArray(t) && t.length > 0).map(t => t.slice().sort());
  if (normA.length !== normB.length) return false;
  for (let i = 0; i < normA.length; i += 1) {
    if (normA[i].length !== normB[i].length) return false;
    for (let j = 0; j < normA[i].length; j += 1) {
      if (normA[i][j] !== normB[i][j]) return false;
    }
  }
  return true;
}

function checkIsomerRelations(geometry, placedMap, relations) {
  const slots = ISOMER_SLOTS[geometry] || ISOMER_SLOTS.octahedral;
  const byLabel = new Map();
  for (const s of slots) {
    const lbl = placedMap[s.id];
    if (!lbl) continue;
    if (!byLabel.has(lbl)) byLabel.set(lbl, []);
    byLabel.get(lbl).push(s);
  }

  let allOk = true;
  const results = [];
  for (const rel of relations || []) {
    const { a, b, relation } = rel;
    if (relation === 'fac' || relation === 'mer') {
      const targetLabel = a;
      const list = byLabel.get(targetLabel) || [];
      if (list.length !== 3) {
        allOk = false;
        results.push({ ok: false, rel, msg: `Place all 3 ${targetLabel} ligands first.` });
      } else {
        const got = tripleOctahedralRelation(list.map(s => s.pos));
        const ok = got === relation;
        if (!ok) allOk = false;
        results.push({ ok, rel, got });
      }
      continue;
    }
    // Pair relation: cis or trans
    const listA = byLabel.get(a) || [];
    const listB = byLabel.get(b) || [];
    let matched = false;
    if (a === b) {
      for (let i = 0; i < listA.length; i += 1) {
        for (let j = i + 1; j < listA.length; j += 1) {
          if (pairRelation(listA[i].pos, listA[j].pos, geometry) === relation) {
            matched = true;
          }
        }
      }
    } else {
      for (const sa of listA) {
        for (const sb of listB) {
          if (pairRelation(sa.pos, sb.pos, geometry) === relation) {
            matched = true;
          }
        }
      }
    }
    if (!matched) allOk = false;
    results.push({ ok: matched, rel });
  }
  return { allOk, results };
}

/** Check Hund's rule & total electron placement for an orbital build. */
function diagnoseOrbital(part, st) {
  const notes = [];
  let totalPlaced = 0;
  for (const lvl of part.levels || []) {
    const boxes = Array.isArray(st.occupancy?.[lvl.id]) ? st.occupancy[lvl.id] : [];
    const sum = boxes.reduce((a, b) => a + (Number(b) || 0), 0);
    totalPlaced += sum;
    if (sum > 0 && sum < boxes.length * 2) {
      const hasDouble = boxes.some(x => Number(x) === 2);
      const hasEmpty = boxes.some(x => (Number(x) || 0) === 0);
      if (hasDouble && hasEmpty && part.mode !== 'crystal_field') {
        notes.push(`Hund's rule violation in ${lvl.id}: spread electrons singly before pairing.`);
      }
    }
  }
  if (typeof part.electrons === 'number' && totalPlaced !== part.electrons) {
    notes.push(`Placed ${totalPlaced} e⁻ instead of ${part.electrons} e⁻.`);
  }
  return { totalPlaced, notes };
}

/* ==========================================================================
   Main Checker Entry Point
   Returns: { ok, rightKeys, wrongKeys, feedback, trapMessage, details }
   ========================================================================== */
export function checkPart(part, studentState) {
  const ans = part?.answer || {};
  const st = studentState || {};
  const rightKeys = [];
  const wrongKeys = [];
  const details = [];
  let ok = true;

  if (!part || !BUILDER_TYPES.includes(part.type)) {
    return { ok: false, rightKeys, wrongKeys, feedback: 'Unsupported interaction type.', trapMessage: null, details };
  }

  switch (part.type) {
    case 'orbital': {
      const diag = diagnoseOrbital(part, st);
      const occAns = ans.occupancy || {};
      for (const lvl of part.levels || []) {
        const exp = occAns[lvl.id] || Array(lvl.boxes || 1).fill(0);
        const got = st.occupancy?.[lvl.id] || Array(lvl.boxes || 1).fill(0);
        if (sameMultiset(got, exp)) rightKeys.push(`level:${lvl.id}`);
        else { wrongKeys.push(`level:${lvl.id}`); ok = false; }
      }
      if (part.mode === 'hybrid') {
        const expMix = ans.mixed || {};
        const gotMix = st.mixed || {};
        const mixOk = ['s', 'p', 'd'].every(k => Number(gotMix[k] || 0) === Number(expMix[k] || 0));
        if (mixOk) rightKeys.push('mixed');
        else { wrongKeys.push('mixed'); ok = false; }

        if (ans.geometry) {
          if (String(st.geometry || '').toLowerCase() === String(ans.geometry).toLowerCase()) rightKeys.push('geometry');
          else { wrongKeys.push('geometry'); ok = false; details.push('Check the molecular geometry for that hybrid set.'); }
        }
      }
      if (part.mode === 'mo') {
        if (ans.bondOrder !== undefined) {
          const bo = parseNumberInput(st.bondOrder);
          if (Number.isFinite(bo) && Math.abs(bo - Number(ans.bondOrder)) <= 0.01) rightKeys.push('bondOrder');
          else { wrongKeys.push('bondOrder'); ok = false; details.push('Recheck bond order: (bonding − antibonding) / 2.'); }
        }
        if (ans.unpaired !== undefined) {
          const u = Number(st.unpaired);
          if (st.unpaired !== '' && st.unpaired !== null && Number.isFinite(u) && u === Number(ans.unpaired)) rightKeys.push('unpaired');
          else { wrongKeys.push('unpaired'); ok = false; details.push('Count the singly occupied orbitals for unpaired electrons.'); }
        }
      }
      if (!ok && diag.notes.length) details.push(...diag.notes);
      break;
    }

    case 'structure': {
      const candidates = [ans, ...(Array.isArray(part.alsoAccept) ? part.alsoAccept : [])];
      const studentBonds = normalizeBondMap(st.bonds);
      const studentLP = st.lonePairs || {};
      const studentChg = st.charges || {};
      const atomIds = (part.atoms || []).map(a => a.id);

      let bestMatch = null;
      for (const cand of candidates) {
        const candBonds = normalizeBondMap(cand.bonds);
        const rKeys = [];
        const wKeys = [];
        const allBondKeys = new Set([...Object.keys(candBonds), ...Object.keys(studentBonds)]);
        for (const bk of allBondKeys) {
          const g = studentBonds[bk] || 0;
          const e = candBonds[bk] || 0;
          if (g === e) rKeys.push(`bond:${bk}`);
          else wKeys.push(`bond:${bk}`);
        }
        for (const aid of atomIds) {
          const lpOk = Number(studentLP[aid] || 0) === Number(cand.lonePairs?.[aid] || 0);
          const chOk = Number(studentChg[aid] || 0) === Number(cand.charges?.[aid] || 0);
          if (lpOk && chOk) rKeys.push(`atom:${aid}`);
          else wKeys.push(`atom:${aid}`);
        }
        if (cand.shape) {
          if (String(st.shape || '').toLowerCase() === String(cand.shape).toLowerCase()) rKeys.push('shape');
          else wKeys.push('shape');
        }
        if (!bestMatch || wKeys.length < bestMatch.wKeys.length) {
          bestMatch = { rKeys, wKeys };
        }
        if (wKeys.length === 0) break;
      }
      rightKeys.push(...(bestMatch?.rKeys || []));
      wrongKeys.push(...(bestMatch?.wKeys || []));
      ok = wrongKeys.length === 0;
      if (!ok && wrongKeys.includes('shape')) details.push('Re-evaluate electron domains and molecular shape.');
      break;
    }

    case 'isomer': {
      const slots = ISOMER_SLOTS[part.geometry] || ISOMER_SLOTS.octahedral;
      const placed = st.placed || {};
      // Check ligand counts match required inventory
      const expectedCounts = {};
      for (const lig of part.ligands || []) expectedCounts[lig.label] = Number(lig.count || 0);
      const gotCounts = {};
      for (const s of slots) {
        const lbl = placed[s.id];
        if (lbl) gotCounts[lbl] = (gotCounts[lbl] || 0) + 1;
      }
      const countsOk = Object.keys(expectedCounts).every(lbl => (gotCounts[lbl] || 0) === expectedCounts[lbl])
        && Object.keys(gotCounts).every(lbl => (expectedCounts[lbl] || 0) === gotCounts[lbl]);
      if (countsOk) rightKeys.push('inventory');
      else {
        wrongKeys.push('inventory');
        ok = false;
        details.push('Place the exact required count of each ligand onto the geometry.');
      }

      const relCheck = checkIsomerRelations(part.geometry, placed, ans.relations || []);
      relCheck.results.forEach((r, idx) => {
        if (r.ok) rightKeys.push(`rel:${idx}`);
        else { wrongKeys.push(`rel:${idx}`); ok = false; }
      });

      if (ans.chiral !== undefined) {
        const userChoice = typeof st.chiral === 'boolean' ? st.chiral : isChiralPlacement(part.geometry, placed);
        if (userChoice === Boolean(ans.chiral)) rightKeys.push('chiral');
        else { wrongKeys.push('chiral'); ok = false; details.push('Check whether the complex has a mirror plane or inversion center.'); }
      }
      break;
    }

    case 'balance': {
      const expL = ans.left || {};
      const expR = ans.right || {};
      const extras = Array.isArray(part.extra) ? part.extra : [];
      let allMatch = true;
      const nonZero = [];

      for (const sp of part.left || []) {
        const got = Math.max(0, Math.round(Number(st.left?.[sp] || 0)));
        const exp = Number(expL[sp] || 0);
        if (got > 0) nonZero.push(got);
        if (got === exp) rightKeys.push(`left:${sp}`);
        else { wrongKeys.push(`left:${sp}`); allMatch = false; }
      }
      for (const sp of part.right || []) {
        const got = Math.max(0, Math.round(Number(st.right?.[sp] || 0)));
        const exp = Number(expR[sp] || 0);
        if (got > 0) nonZero.push(got);
        if (got === exp) rightKeys.push(`right:${sp}`);
        else { wrongKeys.push(`right:${sp}`); allMatch = false; }
      }
      for (const sp of extras) {
        const got = Math.max(0, Math.round(Number(st.left?.[sp] || st.right?.[sp] || 0)));
        if (got === 0) rightKeys.push(`extra:${sp}`);
        else { wrongKeys.push(`extra:${sp}`); allMatch = false; details.push(`${sp} does not belong in this balanced equation.`); }
      }
      if (!allMatch && nonZero.length > 0 && gcdList(nonZero) > 1) {
        // Check if proportional multiple of answer
        const g = gcdList(nonZero);
        const scaledOk = Object.entries(expL).every(([k, v]) => Math.round(Number(st.left?.[k] || 0) / g) === Number(v))
          && Object.entries(expR).every(([k, v]) => Math.round(Number(st.right?.[k] || 0) / g) === Number(v));
        if (scaledOk) details.push('Correct ratio! Divide all coefficients by ' + g + ' for lowest whole numbers.');
      }
      ok = allMatch;
      break;
    }

    case 'calculation': {
      const expSteps = Array.isArray(ans.steps) ? ans.steps : [];
      const gotSteps = Array.isArray(st.steps) ? st.steps : [];
      if (expSteps.length > 0) {
        if (sameStepSequence(gotSteps, expSteps, part.freeOrder)) {
          expSteps.forEach((_, idx) => rightKeys.push(`step:${idx}`));
        } else {
          // Mark individual steps right if they match exact slot or valid freeOrder group
          const maxLen = Math.max(gotSteps.length, expSteps.length);
          const groupMap = new Map();
          (part.freeOrder || []).forEach((grp, gi) => grp.forEach(id => groupMap.set(id, gi)));
          for (let i = 0; i < maxLen; i += 1) {
            const gId = gotSteps[i];
            const eId = expSteps[i];
            const sameSlot = gId && gId === eId;
            const sameFree = gId && eId && groupMap.has(gId) && groupMap.get(gId) === groupMap.get(eId);
            if (sameSlot || sameFree) rightKeys.push(`step:${i}`);
            else wrongKeys.push(`step:${i}`);
          }
          ok = false;
          details.push('Review the derivation steps and their logical order.');
        }
      }

      const tolPct = Number(part.tolerancePercent ?? 1);
      for (const res of part.results || []) {
        const expVal = ans.values?.[res.id];
        const raw = st.values?.[res.id];
        const gotNum = parseNumberInput(raw);
        if (!Number.isFinite(gotNum)) {
          wrongKeys.push(`val:${res.id}`);
          ok = false;
          details.push(`Enter a valid number for ${res.label}.`);
        } else {
          const eNum = Number(expVal);
          const limit = eNum === 0 ? 1e-12 : Math.abs(eNum) * (tolPct / 100);
          if (Math.abs(gotNum - eNum) <= Math.max(limit, tolPct === 0 ? 1e-9 : 0)) {
            rightKeys.push(`val:${res.id}`);
          } else {
            wrongKeys.push(`val:${res.id}`);
            ok = false;
          }
        }
        const expUnit = ans.units?.[res.id];
        if (expUnit) {
          if (String(st.units?.[res.id] || '') === String(expUnit)) rightKeys.push(`unit:${res.id}`);
          else { wrongKeys.push(`unit:${res.id}`); ok = false; details.push(`Check the unit for ${res.label}.`); }
        }
      }
      break;
    }

    case 'ranking': {
      const expTiers = ans.tiers || [];
      const gotTiers = st.tiers || [];
      if (sameTiers(gotTiers, expTiers)) {
        for (const item of part.items || []) rightKeys.push(`item:${item.id}`);
      } else {
        ok = false;
        // Mark items whose tier index matches expected tier index
        const expPos = new Map();
        expTiers.forEach((tier, ti) => tier.forEach(id => expPos.set(id, ti)));
        const gotPos = new Map();
        gotTiers.forEach((tier, ti) => tier.forEach(id => gotPos.set(id, ti)));
        for (const item of part.items || []) {
          if (expPos.get(item.id) === gotPos.get(item.id)) rightKeys.push(`item:${item.id}`);
          else wrongKeys.push(`item:${item.id}`);
        }
        details.push(`Check the ordering from ${part.from || 'lowest'} to ${part.to || 'highest'}.`);
      }
      break;
    }

    case 'reason_chain': {
      const candidates = [ans.chain || [], ...(Array.isArray(part.alsoAccept) ? part.alsoAccept.map(a => a.chain || []) : [])];
      const got = Array.isArray(st.chain) ? st.chain : [];
      let best = null;
      for (const cand of candidates) {
        const rK = [];
        const wK = [];
        const len = Math.max(got.length, cand.length);
        for (let i = 0; i < len; i += 1) {
          if (got[i] && got[i] === cand[i]) rK.push(`slot:${i}`);
          else wK.push(`slot:${i}`);
        }
        if (!best || wK.length < best.wK.length) best = { rK, wK };
        if (wK.length === 0) break;
      }
      rightKeys.push(...(best?.rK || []));
      wrongKeys.push(...(best?.wK || []));
      ok = wrongKeys.length === 0;
      if (!ok) details.push('Trace cause → mechanism → effect; leave decoy statements out.');
      break;
    }

    case 'compare_table': {
      const expCells = ans.cells || {};
      const gotCells = st.cells || {};
      for (const [ck, expChip] of Object.entries(expCells)) {
        if (String(gotCells[ck] || '') === String(expChip)) rightKeys.push(`cell:${ck}`);
        else { wrongKeys.push(`cell:${ck}`); ok = false; }
      }
      if (!ok) details.push('Highlighted cells need a different chip.');
      break;
    }

    case 'placement': {
      const expPlaced = ans.placed || {};
      const gotPlaced = st.placed || {};
      for (const [itemId, expSlot] of Object.entries(expPlaced)) {
        if (String(gotPlaced[itemId] || '') === String(expSlot)) rightKeys.push(`item:${itemId}`);
        else { wrongKeys.push(`item:${itemId}`); ok = false; }
      }
      if (!ok) details.push('Recheck the highlighted placed items.');
      break;
    }

    case 'process_flow': {
      const expLinks = (ans.links || []).map(([a, b]) => `${a}>${b}`);
      const expLinkSet = new Set(expLinks);
      const gotLinks = (st.links || []).map(([a, b]) => `${a}>${b}`);
      const gotLinkSet = new Set(gotLinks);

      for (const lk of expLinks) {
        if (gotLinkSet.has(lk)) rightKeys.push(`link:${lk}`);
        else { wrongKeys.push(`link:${lk}`); ok = false; }
      }
      for (const lk of gotLinks) {
        if (!expLinkSet.has(lk)) { wrongKeys.push(`extraLink:${lk}`); ok = false; }
      }

      const expOn = ans.on || {};
      for (const [lk, expConds] of Object.entries(expOn)) {
        const expSet = new Set(expConds);
        const gotSet = new Set(st.on?.[lk] || []);
        const same = expSet.size === gotSet.size && [...expSet].every(c => gotSet.has(c));
        if (same) rightKeys.push(`on:${lk}`);
        else { wrongKeys.push(`on:${lk}`); ok = false; }
      }
      if (!ok) details.push('Verify every arrow direction and the condition chips attached to it.');
      break;
    }

    default:
      ok = false;
  }

  const trapMessage = ok ? null : matchTraps(part, st);
  const feedback = ok
    ? 'Correct — every part matches!'
    : (trapMessage || details[0] || 'Some pieces need another look.');

  return { ok, rightKeys, wrongKeys, feedback, trapMessage, details };
}

/** Build a synthetic studentState directly from `part.answer` for automated self-check. */
export function answerToStudentState(part) {
  const ans = part?.answer || {};
  switch (part?.type) {
    case 'orbital':
      return {
        occupancy: JSON.parse(JSON.stringify(ans.occupancy || {})),
        mixed: JSON.parse(JSON.stringify(ans.mixed || { s: 0, p: 0, d: 0 })),
        hybrid: ans.hybrid || '',
        geometry: ans.geometry || '',
        bondOrder: ans.bondOrder ?? '',
        unpaired: ans.unpaired ?? '',
      };
    case 'structure':
      return {
        bonds: normalizeBondMap(ans.bonds),
        lonePairs: JSON.parse(JSON.stringify(ans.lonePairs || {})),
        charges: JSON.parse(JSON.stringify(ans.charges || {})),
        shape: ans.shape || '',
      };
    case 'isomer': {
      // Construct a concrete placement satisfying ans.relations & ligand counts
      const slots = ISOMER_SLOTS[part.geometry] || ISOMER_SLOTS.octahedral;
      const pool = [];
      for (const lig of part.ligands || []) {
        for (let i = 0; i < (lig.count || 0); i += 1) pool.push(lig.label);
      }
      // Simple deterministic search for valid arrangement (max 6 slots = tiny)
      const placed = findValidIsomerPlacement(part, slots, pool);
      return { placed, chiral: ans.chiral };
    }
    case 'balance':
      return {
        left: JSON.parse(JSON.stringify(ans.left || {})),
        right: JSON.parse(JSON.stringify(ans.right || {})),
      };
    case 'calculation':
      return {
        steps: [...(ans.steps || [])],
        values: Object.fromEntries(Object.entries(ans.values || {}).map(([k, v]) => [k, String(v)])),
        units: JSON.parse(JSON.stringify(ans.units || {})),
      };
    case 'ranking':
      return { tiers: JSON.parse(JSON.stringify(ans.tiers || [])) };
    case 'reason_chain':
      return { chain: [...(ans.chain || [])] };
    case 'compare_table':
      return { cells: JSON.parse(JSON.stringify(ans.cells || {})) };
    case 'placement':
      return { placed: JSON.parse(JSON.stringify(ans.placed || {})) };
    case 'process_flow':
      return {
        links: (ans.links || []).map(([a, b]) => [a, b]),
        on: JSON.parse(JSON.stringify(ans.on || {})),
      };
    default:
      return {};
  }
}

function findValidIsomerPlacement(part, slots, pool) {
  const ans = part.answer || {};
  function search(requireChiralMatch) {
    const placed = {};
    let tries = 0;
    function backtrack(idx, rem) {
      if (tries > 2000) return false;
      if (idx === slots.length) {
        tries += 1;
        const relOk = checkIsomerRelations(part.geometry, placed, ans.relations || []).allOk;
        if (!relOk) return false;
        if (ans.chiral === undefined || !requireChiralMatch) return true;
        return isChiralPlacement(part.geometry, placed) === Boolean(ans.chiral);
      }
      const seen = new Set();
      for (let i = 0; i < rem.length; i += 1) {
        const lbl = rem[i];
        if (seen.has(lbl)) continue;
        seen.add(lbl);
        placed[slots[idx].id] = lbl;
        const next = rem.slice(0, i).concat(rem.slice(i + 1));
        if (backtrack(idx + 1, next)) return true;
        delete placed[slots[idx].id];
      }
      return false;
    }
    return backtrack(0, pool) ? { ...placed } : null;
  }
  // Prefer strict point-group chirality match; fall back to geometric relations alone
  // for chelated complexes (e.g. cis-[Co(en)2Cl2]+) represented via monodentate donor labels.
  return search(true) || search(false) || {};
}

/** Verify that every part's stored answer passes our own checker! */
export function selfCheckInteraction(interaction) {
  const issues = [];
  if (!interaction || !Array.isArray(interaction.parts)) {
    return { ok: false, issues: [{ field: 'parts', reason: 'Missing parts array.' }] };
  }
  interaction.parts.forEach((part, idx) => {
    const sampleState = answerToStudentState(part);
    const res = checkPart(part, sampleState);
    if (!res.ok) {
      issues.push({
        field: `parts[${idx}].answer`,
        reason: `Stored answer failed self-check (${res.feedback}; wrong: ${res.wrongKeys.join(', ')}).`,
      });
    }
  });
  return { ok: issues.length === 0, issues };
}

/** Strict schema validator for Admin Tools paste-batch workflow. */
export function validateInteraction(obj, validCardIds = null) {
  const errors = [];
  const push = (field, reason) => errors.push({ cardId: obj?.id || '(unknown)', field, reason });

  if (!isPlainObject(obj)) {
    return { ok: false, errors: [{ cardId: '(unknown)', field: 'root', reason: 'Interaction must be a JSON object.' }] };
  }
  if (!obj.id || typeof obj.id !== 'string') push('id', 'Must be a non-empty string matching a card id.');
  else if (validCardIds && !validCardIds.has(obj.id)) push('id', `Card id "${obj.id}" was not found in icho-cards.json.`);

  if (!VALID_STATUSES.has(obj.status)) push('status', 'Must be "ok", "unsure", or "card_error".');
  if (obj.status && obj.status !== 'ok' && (!obj.note || !String(obj.note).trim())) {
    push('note', `Note is required when status is "${obj.status}".`);
  }
  if (!Array.isArray(obj.parts) || obj.parts.length === 0) {
    push('parts', 'Must be a non-empty array of part objects.');
    return { ok: false, errors };
  }

  obj.parts.forEach((part, idx) => {
    const p = `parts[${idx}]`;
    if (!isPlainObject(part)) { push(p, 'Part must be an object.'); return; }
    if (!BUILDER_TYPES.includes(part.type)) { push(`${p}.type`, `Invalid type "${part.type}".`); return; }
    if (!part.ask || typeof part.ask !== 'string') push(`${p}.ask`, 'Required non-empty instruction string.');
    if (!Array.isArray(part.hints) || part.hints.length < 2) push(`${p}.hints`, 'Provide 2 hint strings (small nudge, then bigger nudge).');
    if (part.traps !== undefined) {
      if (!Array.isArray(part.traps) || part.traps.length > 4) push(`${p}.traps`, 'Must be an array of 0 to 4 trap objects.');
      else part.traps.forEach((t, ti) => {
        if (!isPlainObject(t) || !isPlainObject(t.when) || !t.say) push(`${p}.traps[${ti}]`, 'Each trap requires { when: {...}, say: "..." }.');
      });
    }
    if (!isPlainObject(part.answer)) { push(`${p}.answer`, 'Required answer object.'); return; }

    // Type-specific schema checks
    if (part.type === 'orbital') {
      if (!['aufbau', 'hybrid', 'crystal_field', 'mo'].includes(part.mode)) push(`${p}.mode`, 'Must be aufbau, hybrid, crystal_field, or mo.');
      if (!Array.isArray(part.levels) || !part.levels.length) push(`${p}.levels`, 'Required non-empty levels array.');
      if (typeof part.electrons !== 'number' || part.electrons < 0) push(`${p}.electrons`, 'Required non-negative integer.');
      if (!isPlainObject(part.answer.occupancy)) push(`${p}.answer.occupancy`, 'Required occupancy object.');
      if (part.mode === 'hybrid' && (!Array.isArray(part.geometryOptions) || !part.geometryOptions.length)) {
        push(`${p}.geometryOptions`, 'Hybrid mode requires geometryOptions array.');
      }
    } else if (part.type === 'structure') {
      if (!Array.isArray(part.atoms) || !part.atoms.length) push(`${p}.atoms`, 'Required atoms array.');
      if (!Array.isArray(part.shapeOptions) || !part.shapeOptions.length) push(`${p}.shapeOptions`, 'Required shapeOptions array.');
      if (!Array.isArray(part.answer.bonds)) push(`${p}.answer.bonds`, 'Required bonds array.');
    } else if (part.type === 'isomer') {
      if (!['octahedral', 'square_planar', 'tetrahedral'].includes(part.geometry)) push(`${p}.geometry`, 'Invalid geometry.');
      if (!Array.isArray(part.ligands) || !part.ligands.length) push(`${p}.ligands`, 'Required ligands array.');
      if (!Array.isArray(part.answer.relations)) push(`${p}.answer.relations`, 'Required relations array.');
    } else if (part.type === 'balance') {
      if (!Array.isArray(part.left) || !Array.isArray(part.right)) push(`${p}.left/right`, 'Required left and right arrays.');
      if (!isPlainObject(part.answer.left) || !isPlainObject(part.answer.right)) push(`${p}.answer`, 'Required answer.left and answer.right objects.');
    } else if (part.type === 'calculation') {
      if (!Array.isArray(part.tiles) || !Array.isArray(part.results)) push(`${p}`, 'Required tiles and results arrays.');
      if (!isPlainObject(part.answer.values)) push(`${p}.answer.values`, 'Required answer.values object.');
    } else if (part.type === 'ranking') {
      if (!Array.isArray(part.items) || part.items.length < 2) push(`${p}.items`, 'Require at least 2 items.');
      if (!Array.isArray(part.answer.tiers) || !part.answer.tiers.length) push(`${p}.answer.tiers`, 'Required tiers array.');
    } else if (part.type === 'reason_chain') {
      if (!Array.isArray(part.tiles) || part.tiles.length < 2) push(`${p}.tiles`, 'Required tiles array.');
      if (!Array.isArray(part.answer.chain) || !part.answer.chain.length) push(`${p}.answer.chain`, 'Required chain array.');
    } else if (part.type === 'compare_table') {
      if (!Array.isArray(part.rows) || !Array.isArray(part.columns) || !Array.isArray(part.chips)) push(`${p}`, 'Required rows, columns, and chips arrays.');
      if (!isPlainObject(part.answer.cells)) push(`${p}.answer.cells`, 'Required answer.cells object.');
    } else if (part.type === 'placement') {
      if (!Array.isArray(part.slots) || !Array.isArray(part.items)) push(`${p}`, 'Required slots and items arrays.');
      if (!isPlainObject(part.answer.placed)) push(`${p}.answer.placed`, 'Required answer.placed object.');
    } else if (part.type === 'process_flow') {
      if (!Array.isArray(part.nodes) || !Array.isArray(part.conditions)) push(`${p}`, 'Required nodes and conditions arrays.');
      if (!Array.isArray(part.answer.links)) push(`${p}.answer.links`, 'Required answer.links array.');
    }
  });

  if (errors.length === 0) {
    const sc = selfCheckInteraction(obj);
    for (const iss of sc.issues) push(iss.field, iss.reason);
  }
  return { ok: errors.length === 0, errors };
}
