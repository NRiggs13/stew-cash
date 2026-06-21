let ADMIN_PW = sessionStorage.getItem('admin_pw') || '';

const loginScreen = document.getElementById('login-screen');
const adminApp = document.getElementById('admin-app');

async function tryLogin(pw) {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-password': pw },
    body: '{}',
  });
  if (res.ok) {
    ADMIN_PW = pw;
    sessionStorage.setItem('admin_pw', pw);
    loginScreen.classList.add('hidden');
    adminApp.classList.remove('hidden');
    loadAll();
    return true;
  }
  return false;
}

document.getElementById('login-btn').addEventListener('click', async () => {
  const pw = document.getElementById('password-input').value;
  const ok = await tryLogin(pw);
  if (!ok) document.getElementById('login-error').classList.remove('hidden');
});

async function adminFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'Content-Type': 'application/json',
      'x-admin-password': ADMIN_PW,
    },
  });
  return res;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function loadAll() {
  loadStats();
  loadPending();
  loadOpenLines();
  loadSettledLines();
}

// ---------- earnings ----------
async function loadStats() {
  const res = await adminFetch('/api/admin/stats');
  const stats = await res.json();
  const c = document.getElementById('stats-container');
  c.innerHTML = `
    <div class="row-card">
      <div class="row-info">
        <b>$${stats.total_commission.toFixed(2)} earned in commission</b>
        ${stats.settled_lines} line${stats.settled_lines === 1 ? '' : 's'} settled${stats.push_lines ? ` · ${stats.push_lines} push${stats.push_lines === 1 ? '' : 'es'} (no commission taken)` : ''}
      </div>
    </div>
  `;
}

// ---------- create line ----------
document.getElementById('create-line-btn').addEventListener('click', async () => {
  const title = document.getElementById('new-title').value.trim();
  const side_a_name = document.getElementById('new-side-a').value.trim();
  const side_b_name = document.getElementById('new-side-b').value.trim();
  const commissionPct = document.getElementById('new-commission').value;
  const maxBet = document.getElementById('new-max-bet').value;
  const errorEl = document.getElementById('create-error');
  errorEl.classList.add('hidden');

  if (!title || !side_a_name || !side_b_name) {
    errorEl.textContent = 'Fill out title and both sides.';
    errorEl.classList.remove('hidden');
    return;
  }

  const res = await adminFetch('/api/admin/lines', {
    method: 'POST',
    body: JSON.stringify({
      title,
      side_a_name,
      side_b_name,
      commission_rate: commissionPct ? Number(commissionPct) / 100 : 0.05,
      max_bet: maxBet ? Number(maxBet) : null,
    }),
  });

  if (!res.ok) {
    const data = await res.json();
    errorEl.textContent = data.error || 'Failed to create line.';
    errorEl.classList.remove('hidden');
    return;
  }

  document.getElementById('new-title').value = '';
  document.getElementById('new-side-a').value = '';
  document.getElementById('new-side-b').value = '';
  document.getElementById('new-commission').value = '';
  document.getElementById('new-max-bet').value = '';
  loadOpenLines();
});

// ---------- pending bets ----------
async function loadPending() {
  const res = await adminFetch('/api/admin/bets/pending');
  const bets = await res.json();
  const c = document.getElementById('pending-container');

  if (!bets.length) {
    c.innerHTML = '<p class="empty">Nothing waiting on you.</p>';
    return;
  }

  c.innerHTML = bets.map((b) => `
    <div class="pending-row" data-id="${b.id}">
      <div class="pending-info">
        <b>${escapeHtml(b.bettor_name)} — $${b.amount.toFixed(2)} on ${escapeHtml(b.side === 'a' ? b.side_a_name : b.side_b_name)}</b>
        ${escapeHtml(b.title)} · Venmo: @${escapeHtml(b.venmo_handle)}
        ${b.line_status !== 'open' ? `<div class="error-text">Line is ${escapeHtml(b.line_status)} — reject this and refund instead.</div>` : ''}
      </div>
      <div class="pending-actions">
        <button class="small-btn btn-approve" data-action="approve" data-id="${b.id}">Approve</button>
        <button class="small-btn btn-reject" data-action="reject" data-id="${b.id}">Reject</button>
      </div>
    </div>
  `).join('');

  c.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const res = await adminFetch(`/api/admin/bets/${id}/${action}`, { method: 'POST' });
      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Action failed.');
      }
      loadPending();
      loadOpenLines();
    });
  });
}

// ---------- open lines / settle / cancel ----------
async function loadOpenLines() {
  const res = await adminFetch('/api/admin/lines');
  const lines = await res.json();
  const open = lines.filter((l) => l.status === 'open');
  const c = document.getElementById('open-lines-container');

  if (!open.length) {
    c.innerHTML = '<p class="empty">No open lines.</p>';
    return;
  }

  c.innerHTML = open.map((l) => `
    <div class="pending-row" data-id="${l.id}">
      <div class="pending-info">
        <b>${escapeHtml(l.title)}${l.max_bet ? ` <span style="color:var(--muted);font-weight:400;">(max $${l.max_bet})</span>` : ''}</b>
        Pool: $${l.total_pool.toFixed(2)} (${escapeHtml(l.side_a_name)}: $${l.pool_a.toFixed(2)} / ${escapeHtml(l.side_b_name)}: $${l.pool_b.toFixed(2)}) · commission ${(l.commission_rate * 100).toFixed(0)}%
      </div>
      <div class="pending-actions">
        <button class="small-btn btn-settle" data-side="a" data-id="${l.id}">${escapeHtml(l.side_a_name)} won</button>
        <button class="small-btn btn-settle" data-side="b" data-id="${l.id}">${escapeHtml(l.side_b_name)} won</button>
        <button class="small-btn btn-reject" data-cancel="${l.id}">Cancel</button>
      </div>
    </div>
  `).join('');

  c.querySelectorAll('[data-side]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Settle this line? This locks in payouts and cannot be undone.')) return;
      const id = btn.dataset.id;
      const side = btn.dataset.side;
      const res = await adminFetch(`/api/admin/lines/${id}/settle`, {
        method: 'POST',
        body: JSON.stringify({ winning_side: side }),
      });
      const data = await res.json();
      if (res.ok) {
        showPayoutAlert(data);
        loadAll();
      } else {
        alert(data.error || 'Failed to settle.');
      }
    });
  });

  c.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Cancel this line?')) return;
      const res = await adminFetch(`/api/admin/lines/${btn.dataset.cancel}/cancel`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.refunds_needed && data.refunds_needed.length) {
        const lines = data.refunds_needed.map((r) => `${r.bettor_name} (@${r.venmo_handle}): refund $${r.amount.toFixed(2)}`);
        alert('Line cancelled. These people already paid in and need a refund:\n\n' + lines.join('\n'));
      } else if (res.ok) {
        alert('Line cancelled. No approved bets were on it, nothing to refund.');
      }
      loadAll();
    });
  });
}

function showPayoutAlert(data) {
  if (data.push) {
    const lines = data.payouts.map((p) => `${p.bettor_name} (@${p.venmo_handle}): refund $${p.payout.toFixed(2)}`);
    alert(`Push — nobody bet on the winning side. No commission taken, full refunds:\n\n` + lines.join('\n'));
    return;
  }
  const lines = data.payouts.map(
    (p) => `${p.bettor_name} (@${p.venmo_handle}): ${p.payout > 0 ? `pay $${p.payout.toFixed(2)}` : 'no payout'}`
  );
  alert(`Settled. Commission collected: $${data.commission.toFixed(2)}\n\n` + lines.join('\n'));
}

// ---------- settled lines ----------
async function loadSettledLines() {
  const res = await adminFetch('/api/admin/lines');
  const lines = await res.json();
  const settled = lines.filter((l) => l.status === 'settled');
  const c = document.getElementById('settled-lines-container');

  if (!settled.length) {
    c.innerHTML = '<p class="empty">Nothing settled yet.</p>';
    return;
  }

  let html = '';
  for (const line of settled) {
    const r = await adminFetch(`/api/admin/lines/${line.id}/payouts`);
    const { bets } = await r.json();
    const headline = line.push
      ? `${escapeHtml(line.title)} — push, full refunds`
      : `${escapeHtml(line.title)} — ${escapeHtml(line.winning_side === 'a' ? line.side_a_name : line.side_b_name)} won`;

    html += `<h3 style="margin-top:18px;">${headline}</h3>`;
    html += bets.map((b) => `
      <div class="payout-row">
        <div class="payout-info">
          <b>${escapeHtml(b.bettor_name)} (@${escapeHtml(b.venmo_handle)})</b>
          Bet $${b.amount.toFixed(2)} on ${escapeHtml(b.side === 'a' ? line.side_a_name : line.side_b_name)}
        </div>
        <div class="${line.push ? '' : (b.payout > b.amount ? 'profit-pos' : b.payout > 0 ? '' : 'profit-neg')}">
          ${b.payout > 0 ? `Pay $${b.payout.toFixed(2)}` : 'No payout'}
        </div>
      </div>
    `).join('');
  }
  c.innerHTML = html;
}

// Auto-login if password already stored this session
if (ADMIN_PW) {
  tryLogin(ADMIN_PW);
}
