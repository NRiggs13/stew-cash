const container = document.getElementById('lines-container');
const modal = document.getElementById('bet-modal');
const modalTitle = document.getElementById('modal-title');
const modalSideLabel = document.getElementById('modal-side-label');
const modalError = document.getElementById('modal-error');
const modalSuccess = document.getElementById('modal-success');

let currentLine = null;
let currentSide = null;

async function loadLines() {
  const res = await fetch('/api/lines');
  const lines = await res.json();
  renderLines(lines);
}

function renderLines(lines) {
  if (!lines.length) {
    container.innerHTML = '<p class="empty">No lines posted yet. Check back soon.</p>';
    return;
  }

  container.innerHTML = '';
  lines.forEach((line) => {
    const card = document.createElement('div');
    card.className = 'line-card';

    const isOpen = line.status === 'open';
    const maxBetTag = line.max_bet ? `<span class="max-bet-tag">max $${line.max_bet}</span>` : '';

    let banner = '';
    if (line.status === 'settled') {
      banner = line.push
        ? `<div class="settled-banner push">Push — nobody bet correctly, full refunds issued</div>`
        : `<div class="settled-banner">Settled: ${escapeHtml(line.winning_side === 'a' ? line.side_a_name : line.side_b_name)} won</div>`;
    } else if (line.status === 'cancelled') {
      banner = `<div class="settled-banner push">Cancelled</div>`;
    }

    card.innerHTML = `
      <p class="line-title">${escapeHtml(line.title)}${maxBetTag}</p>
      <p class="line-meta">$${line.total_pool.toFixed(0)} in the pool${line.total_pool > 0 ? ` · ${line.implied_pct_a}% / ${line.implied_pct_b}%` : ''}</p>
      <div class="sides">
        <button class="side-btn a" data-side="a" ${isOpen ? '' : 'disabled'}>
          ${escapeHtml(line.side_a_name)}
          <span class="odds">${line.odds_a || '—'}</span>
        </button>
        <button class="side-btn b" data-side="b" ${isOpen ? '' : 'disabled'}>
          ${escapeHtml(line.side_b_name)}
          <span class="odds">${line.odds_b || '—'}</span>
        </button>
      </div>
      ${banner}
    `;

    if (isOpen) {
      card.querySelectorAll('.side-btn').forEach((btn) => {
        btn.addEventListener('click', () => openModal(line, btn.dataset.side));
      });
    }

    container.appendChild(card);
  });
}

function openModal(line, side) {
  currentLine = line;
  currentSide = side;
  modalTitle.textContent = line.title;
  const sideName = side === 'a' ? line.side_a_name : line.side_b_name;
  modalSideLabel.textContent = line.max_bet
    ? `Betting on: ${sideName} (max $${line.max_bet})`
    : `Betting on: ${sideName}`;
  document.getElementById('bettor-name').value = '';
  document.getElementById('venmo-handle').value = '';
  document.getElementById('bet-amount').value = '';
  modalError.classList.add('hidden');
  modalSuccess.classList.add('hidden');
  const submitBtn = document.getElementById('submit-bet');
  submitBtn.classList.remove('hidden');
  submitBtn.disabled = false;
  submitBtn.textContent = 'Submit Bet';
  modal.classList.remove('hidden');
}

document.getElementById('modal-close').addEventListener('click', () => {
  modal.classList.add('hidden');
});

document.getElementById('submit-bet').addEventListener('click', async () => {
  const submitBtn = document.getElementById('submit-bet');
  const bettor_name = document.getElementById('bettor-name').value.trim();
  const venmo_handle = document.getElementById('venmo-handle').value.trim();
  const amount = document.getElementById('bet-amount').value;

  modalError.classList.add('hidden');

  if (!bettor_name || !venmo_handle || !amount) {
    modalError.textContent = 'Fill out every field.';
    modalError.classList.remove('hidden');
    return;
  }

  // Disable immediately so a double-tap on mobile can't fire two bets.
  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting…';

  const res = await fetch('/api/bets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      line_id: currentLine.id,
      bettor_name,
      venmo_handle,
      side: currentSide,
      amount,
    }),
  });
  const data = await res.json();

  if (!res.ok) {
    modalError.textContent = data.error || 'Something went wrong.';
    modalError.classList.remove('hidden');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit Bet';
    return;
  }

  modalSuccess.textContent = data.message;
  modalSuccess.classList.remove('hidden');
  submitBtn.classList.add('hidden');
  loadLines();
});

// ---------- my bets lookup ----------
const myBetsModal = document.getElementById('my-bets-modal');
document.getElementById('my-bets-btn').addEventListener('click', () => {
  document.getElementById('lookup-name').value = '';
  document.getElementById('lookup-venmo').value = '';
  document.getElementById('lookup-results').innerHTML = '';
  myBetsModal.classList.remove('hidden');
});
document.getElementById('my-bets-close').addEventListener('click', () => myBetsModal.classList.add('hidden'));

document.getElementById('lookup-btn').addEventListener('click', async () => {
  const name = document.getElementById('lookup-name').value.trim();
  const venmo = document.getElementById('lookup-venmo').value.trim();
  const resultsEl = document.getElementById('lookup-results');
  if (!name || !venmo) {
    resultsEl.innerHTML = '<p class="error-text">Enter both your name and Venmo handle.</p>';
    return;
  }

  const res = await fetch(`/api/my-bets?name=${encodeURIComponent(name)}&venmo=${encodeURIComponent(venmo)}`);
  const bets = await res.json();

  if (!bets.length) {
    resultsEl.innerHTML = '<p class="empty">No bets found under that name + Venmo.</p>';
    return;
  }

  resultsEl.innerHTML = bets.map((b) => {
    let statusLabel = b.status;
    let statusClass = `status-${b.status}`;
    let extra = '';
    if (b.status === 'approved' && b.line_status === 'settled') {
      statusLabel = b.push ? 'push — refunded' : (b.payout > 0 ? 'won' : 'lost');
      statusClass = 'status-settled';
      if (b.payout != null) extra = ` · payout $${b.payout.toFixed(2)}`;
    }
    return `
      <div class="lookup-row">
        <b>${escapeHtml(b.line_title)} — ${escapeHtml(b.side_name)}</b>
        $${b.amount.toFixed(2)}${extra}
        <div><span class="lookup-status ${statusClass}">${escapeHtml(statusLabel)}</span></div>
      </div>
    `;
  }).join('');
});

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

loadLines();
setInterval(loadLines, 8000);
