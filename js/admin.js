/* ==========================================================================
   IChO Trap-First Trainer — Admin Console (Interactions Queue & GitHub Sync)
   Security invariants:
   - Fine-grained PAT lives ONLY in JS memory (never localStorage/sessionStorage).
   - Pushes ONLY data/icho-cards.json (never HTML of a live page).
   - Matches cards by id and adds ONLY the "interaction" key; card text untouched.
   - Only APPROVED interactions reach students.
   ========================================================================== */

import {
  el, clear, icon, showToast, safeJsonParse, downloadFile, readFileAsText,
} from './utils.js';
import {
  initStorage, getAdminInteractions, stageAdminInteractions,
  setInteractionApproval, deleteAdminInteraction,
} from './storage.js';
import {
  validateInteraction, selfCheckInteraction, mountInteraction,
} from './builders/index.js';

// In-memory state only — wiped immediately when tab closes
let memoryToken = '';
let loadedRepo = { owner: '', repo: '', branch: 'main', path: 'data/icho-cards.json' };
let baseCards = [];
let loadedSha = null;
let loadedSource = 'local'; // 'local' | 'github' | 'file'
let activePreviewId = null;
let previewCleanup = null;

const statusEl = () => document.getElementById('admin-status');
const queueHost = () => document.getElementById('admin-queue');
const valHost = () => document.getElementById('admin-validation-output');
const previewHost = () => document.getElementById('admin-preview-stage');
const previewMeta = () => document.getElementById('admin-preview-meta');
const diffHost = () => document.getElementById('admin-diff-summary');

function setStatus(msg, tone = 'info') {
  const s = statusEl();
  if (!s) return;
  s.className = `status-banner is-${tone}`;
  s.textContent = msg;
}

function stripCodeFence(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : s;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function buildMergedCards() {
  const queue = getAdminInteractions();
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  const approvedEntries = Object.entries(queue).filter(([, e]) => e && e.approval === 'approved' && e.interaction);
  const approvedMap = new Map(approvedEntries.map(([id, e]) => [id, e.interaction]));

  const merged = baseCards.map((card) => {
    if (!approvedMap.has(card.id)) {
      unchanged += 1;
      return card;
    }
    const nextInter = approvedMap.get(card.id);
    if (!card.interaction) added += 1;
    else if (JSON.stringify(card.interaction) !== JSON.stringify(nextInter)) updated += 1;
    else unchanged += 1;
    // Strictly preserve every existing field — ONLY write interaction key
    return { ...card, interaction: nextInter };
  });

  const missingIds = [...approvedMap.keys()].filter(id => !baseCards.some(c => c.id === id));
  const pendingCount = Object.values(queue).filter(e => e?.approval === 'pending').length;
  const rejectedCount = Object.values(queue).filter(e => e?.approval === 'rejected').length;

  return { merged, added, updated, unchanged, missingIds, pendingCount, rejectedCount, approvedCount: approvedMap.size };
}

function renderDiffSummary() {
  const host = diffHost();
  if (!host) return;
  clear(host);
  if (!baseCards.length) {
    host.appendChild(el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-sm)' } }, 'Load icho-cards.json first (local or from GitHub).'));
    return;
  }
  const d = buildMergedCards();
  host.appendChild(el('div', { class: 'surface-subtle stack-sm', style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)' } },
    el('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px' } },
      el('span', { class: 'badge badge-code mono' }, `Source: ${loadedSource}`),
      el('span', { class: 'badge badge-info' }, `${baseCards.length} base cards`),
      el('span', { class: 'badge badge-sage' }, `${d.added} added`),
      el('span', { class: 'badge badge-accent' }, `${d.updated} updated`),
      el('span', { class: 'badge badge-warn' }, `${d.pendingCount} pending (excluded)`),
      el('span', { class: 'badge badge-trap' }, `${d.rejectedCount} rejected (excluded)`)
    ),
    d.missingIds.length
      ? el('div', { class: 'callout callout-trap', style: { fontSize: 'var(--fs-xs)' } },
          `Approved id(s) not present in base cards (skipped): ${d.missingIds.join(', ')}`
        )
      : null,
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-xs)' } },
      `Card text fields remain untouched. Only the "interaction" key is updated for the ${d.approvedCount} approved card(s).${loadedSha ? ` GitHub SHA: ${loadedSha.slice(0, 10)}…` : ''}`
    )
  ));
}

function renderPreview(cardId) {
  const stage = previewHost();
  const meta = previewMeta();
  if (!stage || !meta) return;
  if (typeof previewCleanup === 'function') {
    try { previewCleanup(); } catch (_) {}
    previewCleanup = null;
  }
  clear(stage);
  clear(meta);
  activePreviewId = cardId;

  const queue = getAdminInteractions();
  const entry = queue[cardId];
  if (!entry || !entry.interaction) {
    meta.appendChild(el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, 'Select any staged card in the queue to preview it exactly as a student plays it.'));
    return;
  }
  const baseCard = baseCards.find(c => c.id === cardId);
  const inter = entry.interaction;
  const selfChk = selfCheckInteraction(inter);

  meta.appendChild(el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
    el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('span', { class: 'badge badge-code mono' }, cardId),
      el('span', { class: entry.approval === 'approved' ? 'badge badge-sage' : (entry.approval === 'rejected' ? 'badge badge-trap' : 'badge badge-warn') },
        `Queue: ${entry.approval}`
      ),
      inter.status !== 'ok' ? el('span', { class: 'badge badge-trap' }, `Author status: ${inter.status}`) : null,
      el('span', { class: selfChk.ok ? 'badge badge-sage' : 'badge badge-trap' },
        selfChk.ok ? 'Answer self-check: PASS' : `Answer self-check: ${selfChk.issues.length} issue(s)`
      )
    )
  ));
  if (inter.note) {
    meta.appendChild(el('div', { class: 'callout callout-warn', style: { marginTop: '8px', fontSize: 'var(--fs-sm)' } },
      el('strong', {}, 'Author note: '), inter.note
    ));
  }
  if (!selfChk.ok) {
    const ul = el('ul', { style: { margin: '6px 0 0', paddingLeft: '18px', fontSize: 'var(--fs-xs)' } });
    for (const iss of selfChk.issues) {
      ul.appendChild(el('li', {}, `${iss.field}: ${iss.reason}`));
    }
    meta.appendChild(el('div', { class: 'callout callout-trap', style: { marginTop: '8px' } },
      el('div', { class: 'callout-title' }, 'Self-check failed'), ul
    ));
  }

  const cardForPlay = baseCard
    ? { ...baseCard, interaction: inter }
    : {
        id: cardId,
        moduleCode: cardId,
        title: `Preview (${cardId})`,
        cleanTitle: `Preview (${cardId})`,
        prompt: '(Base card not loaded yet — playing standalone interaction)',
        workedSolution: '',
        markScheme: [],
        trapWhy: '',
        interaction: inter,
      };

  const ctrl = mountInteraction(stage, cardForPlay, {
    previewMode: true,
    onFallback: (reason) => {
      stage.appendChild(el('div', { class: 'callout callout-trap' }, `Builder could not mount (${reason}).`));
    },
  });
  previewCleanup = ctrl?.destroy || null;
}

function renderQueue() {
  const host = queueHost();
  if (!host) return;
  clear(host);
  const queue = getAdminInteractions();
  const entries = Object.entries(queue);

  if (!entries.length) {
    host.appendChild(el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-sm)' } }, 'No staged interactions yet. Paste a JSON batch above and validate it.'));
    renderDiffSummary();
    return;
  }

  // Sort: "unsure" and "card_error" FIRST, then pending, then approved, then rejected
  const rankStatus = (s) => (s === 'card_error' ? 0 : s === 'unsure' ? 1 : 2);
  const rankApproval = (a) => (a === 'pending' ? 0 : a === 'approved' ? 1 : 2);
  entries.sort(([idA, a], [idB, b]) => {
    const rs = rankStatus(a.interaction?.status) - rankStatus(b.interaction?.status);
    if (rs !== 0) return rs;
    const ra = rankApproval(a.approval) - rankApproval(b.approval);
    if (ra !== 0) return ra;
    return idA.localeCompare(idB);
  });

  for (const [cardId, entry] of entries) {
    const inter = entry.interaction || {};
    const statusFlag = inter.status || 'ok';
    const noteInput = el('input', {
      type: 'text',
      class: 'input',
      value: entry.reviewNote || '',
      placeholder: 'Optional review note…',
      'aria-label': `Review note for ${cardId}`,
      style: { fontSize: 'var(--fs-xs)', minHeight: '36px' },
    });

    const playBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Play preview');
    playBtn.addEventListener('click', () => {
      renderPreview(cardId);
      previewHost()?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    const approveBtn = el('button', { type: 'button', class: 'btn btn-sage btn-sm' }, icon('check', 14), 'Approve');
    approveBtn.addEventListener('click', () => {
      const sc = selfCheckInteraction(inter);
      if (!sc.ok) {
        showToast('Fix self-check failures before approving this card.', 'trap', 4500);
        renderPreview(cardId);
        return;
      }
      setInteractionApproval(cardId, 'approved', noteInput.value.trim());
      showToast(`Approved ${cardId}.`, 'sage');
      renderQueue();
      if (activePreviewId === cardId) renderPreview(cardId);
    });

    const rejectBtn = el('button', { type: 'button', class: 'btn btn-trap btn-sm' }, icon('x', 14), 'Reject');
    rejectBtn.addEventListener('click', () => {
      setInteractionApproval(cardId, 'rejected', noteInput.value.trim());
      showToast(`Rejected ${cardId}.`, 'warn');
      renderQueue();
      if (activePreviewId === cardId) renderPreview(cardId);
    });

    const delBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Remove ${cardId} from queue` }, icon('trash', 14));
    delBtn.addEventListener('click', () => {
      deleteAdminInteraction(cardId);
      renderQueue();
      if (activePreviewId === cardId) renderPreview(null);
    });

    const matched = baseCards.some(c => c.id === cardId);
    const partsLabel = Array.isArray(inter.parts) ? inter.parts.map(p => p.type).join(', ') : '?';

    host.appendChild(el('div', {
      class: 'card stack-sm',
      style: { padding: 'var(--sp-3)', borderColor: statusFlag !== 'ok' ? 'var(--trap)' : undefined },
    },
      el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
          el('span', { class: 'badge badge-code mono' }, cardId),
          el('span', { class: 'badge badge-info' }, `${partsLabel}`),
          statusFlag !== 'ok' ? el('span', { class: 'badge badge-trap' }, `STATUS: ${statusFlag}`) : null,
          !matched && baseCards.length ? el('span', { class: 'badge badge-warn' }, 'ID not in base cards') : null,
          el('span', { class: entry.approval === 'approved' ? 'badge badge-sage' : (entry.approval === 'rejected' ? 'badge badge-trap' : 'badge badge-warn') },
            entry.approval
          )
        ),
        el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, playBtn, approveBtn, rejectBtn, delBtn)
      ),
      inter.note ? el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)' } }, el('strong', {}, 'Author note: '), inter.note) : null,
      noteInput
    ));
  }

  renderDiffSummary();
}

function handleValidateAndStage() {
  const input = document.getElementById('admin-json-input');
  const out = valHost();
  if (!input || !out) return;
  clear(out);

  const cleaned = stripCodeFence(input.value);
  if (!cleaned) {
    out.appendChild(el('div', { class: 'callout callout-warn' }, 'Paste a JSON object or array of interactions first.'));
    return;
  }
  const parsed = safeJsonParse(cleaned, '__PARSE_ERR__');
  if (parsed === '__PARSE_ERR__') {
    out.appendChild(el('div', { class: 'callout callout-trap' }, 'Invalid JSON syntax. Check brackets, quotes, commas, and doubled backslashes in LaTeX (e.g. \\\\text{H}_2\\\\text{O}).'));
    return;
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : (Array.isArray(parsed?.interactions) ? parsed.interactions : [parsed]);
  const list = rawList.map(x => (x && typeof x === 'object' && x.interaction && !x.parts ? x.interaction : x));
  const validIds = baseCards.length ? new Set(baseCards.map(c => c.id)) : null;

  const validItems = [];
  const allErrors = [];
  for (const item of list) {
    const v = validateInteraction(item, validIds);
    if (!v.ok) {
      allErrors.push(...v.errors);
      continue;
    }
    const sc = selfCheckInteraction(item);
    if (!sc.ok) {
      for (const iss of sc.issues) {
        allErrors.push({ cardId: item.id, field: `selfCheck.${iss.field}`, reason: iss.reason });
      }
      continue;
    }
    validItems.push(item);
  }

  if (allErrors.length) {
    const tbl = el('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-xs)' } },
      el('thead', {},
        el('tr', {},
          el('th', { style: { textAlign: 'left', padding: '6px', borderBottom: '1px solid var(--border)' } }, 'Card ID'),
          el('th', { style: { textAlign: 'left', padding: '6px', borderBottom: '1px solid var(--border)' } }, 'Field'),
          el('th', { style: { textAlign: 'left', padding: '6px', borderBottom: '1px solid var(--border)' } }, 'Reason')
        )
      ),
      el('tbody', {},
        ...allErrors.map(e => el('tr', {},
          el('td', { class: 'mono', style: { padding: '6px', borderBottom: '1px solid var(--border)' } }, e.cardId || '?'),
          el('td', { class: 'mono', style: { padding: '6px', borderBottom: '1px solid var(--border)' } }, e.field || '?'),
          el('td', { style: { padding: '6px', borderBottom: '1px solid var(--border)' } }, e.reason || '')
        ))
      )
    );
    out.appendChild(el('div', { class: 'callout callout-trap stack-sm' },
      el('div', { class: 'callout-title' }, `${allErrors.length} validation / self-check problem(s) found`),
      tbl
    ));
  }

  if (validItems.length) {
    const stagedCount = stageAdminInteractions(validItems);
    out.appendChild(el('div', { class: 'callout callout-sage' },
      `Validated & passed self-check for ${stagedCount} interaction(s). Staged in the review queue below (nothing reaches students until Approved).`
    ));
    renderQueue();
    if (validItems[0]?.id) renderPreview(validItems[0].id);
  }
}

async function loadLocalBaseCards() {
  try {
    setStatus('Loading local ./data/icho-cards.json…', 'info');
    const res = await fetch('./data/icho-cards.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected JSON array.');
    baseCards = data;
    loadedSha = null;
    loadedSource = 'local';
    setStatus(`Loaded ${baseCards.length} local base cards. Ready to validate or pull from GitHub.`, 'sage');
    renderQueue();
  } catch (err) {
    setStatus(`Could not load local cards: ${err.message}`, 'trap');
  }
}

function readRepoForm() {
  const owner = (document.getElementById('gh-owner')?.value || '').trim();
  const repo = (document.getElementById('gh-repo')?.value || '').trim();
  const branch = (document.getElementById('gh-branch')?.value || 'main').trim() || 'main';
  const path = (document.getElementById('gh-path')?.value || 'data/icho-cards.json').trim() || 'data/icho-cards.json';
  const tokInput = document.getElementById('gh-token');
  if (tokInput && tokInput.value.trim()) memoryToken = tokInput.value.trim();
  loadedRepo = { owner, repo, branch, path };
  return loadedRepo;
}

async function pullFromGitHub() {
  const { owner, repo, branch, path } = readRepoForm();
  if (!owner || !repo) { setStatus('Enter GitHub owner and repository name.', 'warn'); return; }
  if (!memoryToken) { setStatus('Enter a fine-grained GitHub token (kept in memory only).', 'warn'); return; }
  try {
    setStatus(`Pulling ${owner}/${repo}/${path} (${branch})…`, 'info');
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${memoryToken}`,
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`GitHub pull failed (HTTP ${res.status}). Check repo/branch/path/token.`);
    const meta = await res.json();
    const decoded = base64ToUtf8(meta.content || '');
    const parsed = safeJsonParse(decoded, null);
    if (!Array.isArray(parsed)) throw new Error('Remote file is not a JSON array of cards.');
    baseCards = parsed;
    loadedSha = meta.sha || null;
    loadedSource = 'github';
    setStatus(`Pulled ${baseCards.length} cards from GitHub (SHA ${String(loadedSha).slice(0, 10)}…).`, 'sage');
    renderQueue();
  } catch (err) {
    setStatus(err.message || 'Pull failed.', 'trap');
  }
}

async function pushToGitHub() {
  const { owner, repo, branch, path } = readRepoForm();
  if (!owner || !repo) { setStatus('Enter GitHub owner and repository name.', 'warn'); return; }
  if (!memoryToken) { setStatus('Enter a fine-grained GitHub token (kept in memory only).', 'warn'); return; }
  if (!path.toLowerCase().endsWith('.json')) {
    setStatus('Security rule: Admin may push ONLY a .json cards file, never HTML.', 'trap');
    return;
  }
  if (!loadedSha) {
    setStatus('Pull from GitHub first so the remote SHA can be verified before pushing.', 'warn');
    return;
  }
  const confirmCb = document.getElementById('admin-confirm-push');
  if (!confirmCb?.checked) {
    setStatus('Check the confirmation box after reviewing the diff summary before pushing.', 'warn');
    return;
  }
  const diff = buildMergedCards();
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;

  try {
    // Check remote SHA hasn't changed since pull
    const checkRes = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, {
      headers: { Authorization: `Bearer ${memoryToken}`, Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!checkRes.ok) throw new Error(`Pre-flight check failed (HTTP ${checkRes.status}).`);
    const remoteMeta = await checkRes.json();
    if (remoteMeta.sha && remoteMeta.sha !== loadedSha) {
      setStatus(`CONFLICT: ${path} changed on GitHub since you loaded it (local SHA ${loadedSha.slice(0, 8)} vs remote ${remoteMeta.sha.slice(0, 8)}). Click "Pull from GitHub" to reload and re-merge safely.`, 'trap');
      return;
    }

    const msgInput = document.getElementById('gh-commit-msg');
    const message = (msgInput?.value || '').trim()
      || `Update approved interactions (+${diff.added} added, ${diff.updated} updated)`;
    const contentB64 = utf8ToBase64(JSON.stringify(diff.merged, null, 2));

    setStatus('Pushing data JSON to GitHub…', 'info');
    const putRes = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${memoryToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, content: contentB64, sha: loadedSha, branch }),
    });
    if (putRes.status === 409) {
      setStatus('CONFLICT (HTTP 409): File changed on GitHub mid-push. Pull again before retrying.', 'trap');
      return;
    }
    if (!putRes.ok) throw new Error(`GitHub push failed (HTTP ${putRes.status}).`);
    const putJson = await putRes.json();
    loadedSha = putJson.content?.sha || loadedSha;
    baseCards = diff.merged;
    confirmCb.checked = false;
    setStatus(`Pushed ${path} (${diff.added} added, ${diff.updated} updated). New SHA: ${String(loadedSha).slice(0, 10)}…`, 'sage');
    renderQueue();
  } catch (err) {
    setStatus(err.message || 'Push failed.', 'trap');
  }
}

function wireEvents() {
  document.getElementById('btn-load-local')?.addEventListener('click', loadLocalBaseCards);
  document.getElementById('btn-gh-pull')?.addEventListener('click', pullFromGitHub);
  document.getElementById('btn-gh-push')?.addEventListener('click', pushToGitHub);
  document.getElementById('btn-clear-token')?.addEventListener('click', () => {
    memoryToken = '';
    const tok = document.getElementById('gh-token');
    if (tok) tok.value = '';
    showToast('Token wiped from memory.', 'info');
  });
  document.getElementById('btn-validate')?.addEventListener('click', handleValidateAndStage);
  document.getElementById('btn-load-samples')?.addEventListener('click', async () => {
    try {
      const res = await fetch('./data/sample-interactions.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const input = document.getElementById('admin-json-input');
      const raw = Array.isArray(json.interactions) ? json.interactions : (Array.isArray(json) ? json : [json]);
      const unwrapped = raw.map(x => (x && typeof x === 'object' && x.interaction && !x.parts ? x.interaction : x));
      if (input) input.value = JSON.stringify(unwrapped, null, 2);
      showToast('Loaded sample interactions into box — click Validate & Stage.', 'info');
    } catch (err) {
      showToast(`Could not load samples: ${err.message}`, 'trap');
    }
  });
  document.getElementById('btn-download-merged')?.addEventListener('click', () => {
    if (!baseCards.length) { showToast('Load base cards first.', 'warn'); return; }
    const d = buildMergedCards();
    downloadFile('icho-cards.json', JSON.stringify(d.merged, null, 2));
    showToast(`Downloaded icho-cards.json (${d.approvedCount} approved interactions merged).`, 'sage');
  });
  document.getElementById('btn-import-base')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const txt = await readFileAsText(file);
      const parsed = safeJsonParse(txt, null);
      if (!Array.isArray(parsed)) throw new Error('File must contain a JSON array of cards.');
      baseCards = parsed;
      loadedSha = null;
      loadedSource = 'file';
      setStatus(`Loaded ${baseCards.length} base cards from ${file.name}.`, 'sage');
      renderQueue();
    } catch (err) {
      setStatus(err.message || 'Could not import cards file.', 'trap');
    }
  });
  document.getElementById('gh-token')?.addEventListener('input', (e) => {
    memoryToken = e.target.value.trim();
  });

  // Never keep token on unload
  window.addEventListener('beforeunload', () => { memoryToken = ''; });
}

function bootAdmin() {
  initStorage();
  wireEvents();
  loadLocalBaseCards();
}

bootAdmin();
