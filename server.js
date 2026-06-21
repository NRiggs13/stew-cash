const express = require('express');
const cors = require('cors');
const path = require('path');
const { getAll, persist } = require('./store');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'NICKR0X';
const VENMO_HANDLE = process.env.VENMO_HANDLE || 'nick-ruegsegger';

// ---------- helpers ----------

function requireAdmin(req, res, next) {
  const pw = req.header('x-admin-password');
  if (pw !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Bad admin password' });
  }
  next();
}

// Convert an implied probability (0-1) into American odds, for display only.
function toAmericanOdds(p) {
  if (p <= 0 || p >= 1) return null;
  if (p === 0.5) return '+100';
  if (p > 0.5) return `${Math.round((-100 * p) / (1 - p))}`;
  return `+${Math.round((100 * (1 - p)) / p)}`;
}

function getPools(lineId) {
  const { bets } = getAll();
  let pool_a = 0;
  let pool_b = 0;
  for (const b of bets) {
    if (b.line_id !== lineId || b.status !== 'approved') continue;
    if (b.side === 'a') pool_a += b.amount;
    else pool_b += b.amount;
  }
  return { pool_a, pool_b };
}

function lineWithOdds(line) {
  const { pool_a, pool_b } = getPools(line.id);
  const total = pool_a + pool_b;
  const pA = total > 0 ? pool_a / total : 0.5;
  const pB = total > 0 ? pool_b / total : 0.5;
  return {
    ...line,
    pool_a,
    pool_b,
    total_pool: total,
    odds_a: toAmericanOdds(pA),
    odds_b: toAmericanOdds(pB),
    implied_pct_a: Math.round(pA * 100),
    implied_pct_b: Math.round(pB * 100),
  };
}

function findLine(id) {
  return getAll().lines.find((l) => l.id === Number(id));
}

function findBet(id) {
  return getAll().bets.find((b) => b.id === Number(id));
}

function normalize(s) {
  return String(s || '').trim().toLowerCase().replace(/^@/, '');
}

// ---------- public endpoints ----------

app.get('/api/lines', (req, res) => {
  const lines = [...getAll().lines].sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(lines.map(lineWithOdds));
});

app.get('/api/lines/:id', (req, res) => {
  const line = findLine(req.params.id);
  if (!line) return res.status(404).json({ error: 'Not found' });
  res.json(lineWithOdds(line));
});

app.post('/api/bets', (req, res) => {
  const { line_id, bettor_name, venmo_handle, side, amount } = req.body;

  if (!line_id || !bettor_name || !venmo_handle || !side || !amount) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  if (side !== 'a' && side !== 'b') {
    return res.status(400).json({ error: 'side must be "a" or "b"' });
  }
  const amt = Number(amount);
  if (!(amt > 0)) {
    return res.status(400).json({ error: 'amount must be a positive number' });
  }

  const line = findLine(line_id);
  if (!line) return res.status(404).json({ error: 'Line not found' });
  if (line.status !== 'open') return res.status(400).json({ error: 'Line is not open' });
  if (line.max_bet && amt > line.max_bet) {
    return res.status(400).json({ error: `Max bet on this line is $${line.max_bet}` });
  }

  const data = getAll();
  const bet = {
    id: data.nextBetId++,
    line_id: line.id,
    bettor_name: bettor_name.trim(),
    venmo_handle: venmo_handle.trim(),
    side,
    amount: amt,
    status: 'pending',
    payout: null,
    created_at: new Date().toISOString(),
  };
  data.bets.push(bet);
  persist();

  res.json({
    id: bet.id,
    message: `Bet submitted. Venmo @${VENMO_HANDLE} $${amt.toFixed(2)} and it'll go live once Nick approves it.`,
    venmo_handle: VENMO_HANDLE,
  });
});

// Bettor self-lookup: find your own bets by name + venmo handle, no password needed.
app.get('/api/my-bets', (req, res) => {
  const name = normalize(req.query.name);
  const venmo = normalize(req.query.venmo);
  if (!name || !venmo) return res.status(400).json({ error: 'name and venmo are required' });

  const { bets, lines } = getAll();
  const mine = bets
    .filter((b) => normalize(b.bettor_name) === name && normalize(b.venmo_handle) === venmo)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((b) => {
      const line = lines.find((l) => l.id === b.line_id);
      return {
        bet_id: b.id,
        line_title: line ? line.title : '(deleted line)',
        side_name: line ? (b.side === 'a' ? line.side_a_name : line.side_b_name) : b.side,
        amount: b.amount,
        status: b.status,
        line_status: line ? line.status : 'unknown',
        push: line ? !!line.push : false,
        payout: b.payout,
      };
    });

  res.json(mine);
});

// ---------- admin endpoints ----------

app.post('/api/admin/login', requireAdmin, (req, res) => {
  res.json({ ok: true });
});

app.post('/api/admin/lines', requireAdmin, (req, res) => {
  const { title, side_a_name, side_b_name, commission_rate, max_bet } = req.body;
  if (!title || !side_a_name || !side_b_name) {
    return res.status(400).json({ error: 'Missing fields' });
  }

  const data = getAll();
  const line = {
    id: data.nextLineId++,
    title: title.trim(),
    side_a_name: side_a_name.trim(),
    side_b_name: side_b_name.trim(),
    status: 'open',
    winning_side: null,
    push: false,
    commission_rate: commission_rate ? Number(commission_rate) : 0.05,
    commission_amount: null,
    max_bet: max_bet ? Number(max_bet) : null,
    created_at: new Date().toISOString(),
    settled_at: null,
  };
  data.lines.push(line);
  persist();

  res.json({ id: line.id });
});

// Cancelling a line surfaces any already-approved bets so the admin knows who to refund
// (that money already came in via Venmo, it just won't ride on a result anymore).
app.post('/api/admin/lines/:id/cancel', requireAdmin, (req, res) => {
  const line = findLine(req.params.id);
  if (!line) return res.status(404).json({ error: 'Not found' });
  if (line.status !== 'open') return res.status(400).json({ error: 'Line is not open' });

  const toRefund = getAll()
    .bets.filter((b) => b.line_id === line.id && b.status === 'approved')
    .map((b) => ({ bettor_name: b.bettor_name, venmo_handle: b.venmo_handle, amount: b.amount }));

  line.status = 'cancelled';
  persist();
  res.json({ ok: true, refunds_needed: toRefund });
});

app.get('/api/admin/bets/pending', requireAdmin, (req, res) => {
  const { bets, lines } = getAll();
  const rows = bets
    .filter((b) => b.status === 'pending')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((b) => {
      const line = lines.find((l) => l.id === b.line_id);
      return {
        ...b,
        title: line ? line.title : '(deleted line)',
        side_a_name: line ? line.side_a_name : '',
        side_b_name: line ? line.side_b_name : '',
        line_status: line ? line.status : 'unknown',
      };
    });
  res.json(rows);
});

app.post('/api/admin/bets/:id/approve', requireAdmin, (req, res) => {
  const bet = findBet(req.params.id);
  if (!bet) return res.status(404).json({ error: 'Not found' });

  const line = findLine(bet.line_id);
  if (!line || line.status !== 'open') {
    return res.status(400).json({ error: 'That line is no longer open — this bet can\'t be approved. Refund it instead.' });
  }

  bet.status = 'approved';
  persist();
  res.json({ ok: true });
});

app.post('/api/admin/bets/:id/reject', requireAdmin, (req, res) => {
  const bet = findBet(req.params.id);
  if (!bet) return res.status(404).json({ error: 'Not found' });
  bet.status = 'rejected';
  persist();
  res.json({ ok: true });
});

// Settle a line: pick winning side, compute payouts, lock everything in.
// If nobody actually bet on the winning side, this is a push: full refunds, no commission.
app.post('/api/admin/lines/:id/settle', requireAdmin, (req, res) => {
  const { winning_side } = req.body;
  if (winning_side !== 'a' && winning_side !== 'b') {
    return res.status(400).json({ error: 'winning_side must be "a" or "b"' });
  }

  const line = findLine(req.params.id);
  if (!line) return res.status(404).json({ error: 'Line not found' });
  if (line.status !== 'open') return res.status(400).json({ error: 'Line is not open' });

  const { bets } = getAll();
  const approvedBets = bets.filter((b) => b.line_id === line.id && b.status === 'approved');

  const totalPool = approvedBets.reduce((sum, b) => sum + b.amount, 0);
  const winningBets = approvedBets.filter((b) => b.side === winning_side);
  const winningPool = winningBets.reduce((sum, b) => sum + b.amount, 0);

  const isPush = winningPool === 0;
  let commission = 0;
  let payoutPool = 0;

  if (isPush) {
    // Nobody bet correctly. No house cut on a push — everyone just gets their stake back.
    for (const bet of approvedBets) {
      bet.payout = bet.amount;
    }
    payoutPool = totalPool;
  } else {
    commission = totalPool * line.commission_rate;
    payoutPool = totalPool - commission;
    for (const bet of approvedBets) {
      if (bet.side === winning_side) {
        const share = bet.amount / winningPool;
        bet.payout = Math.round(share * payoutPool * 100) / 100;
      } else {
        bet.payout = 0;
      }
    }
  }

  line.status = 'settled';
  line.winning_side = winning_side;
  line.push = isPush;
  line.commission_amount = Math.round(commission * 100) / 100;
  line.settled_at = new Date().toISOString();
  persist();

  const payouts = approvedBets
    .slice()
    .sort((a, b) => (b.payout || 0) - (a.payout || 0))
    .map((p) => ({
      bettor_name: p.bettor_name,
      venmo_handle: p.venmo_handle,
      side: p.side,
      amount: p.amount,
      payout: p.payout,
      profit: isPush ? 0 : (p.side === winning_side ? Math.round((p.payout - p.amount) * 100) / 100 : -p.amount),
    }));

  res.json({
    line_id: line.id,
    winning_side,
    push: isPush,
    total_pool: totalPool,
    commission: line.commission_amount,
    payout_pool: Math.round(payoutPool * 100) / 100,
    payouts,
  });
});

app.get('/api/admin/lines/:id/payouts', requireAdmin, (req, res) => {
  const line = findLine(req.params.id);
  if (!line) return res.status(404).json({ error: 'Not found' });

  const bets = getAll()
    .bets.filter((b) => b.line_id === line.id && b.status === 'approved')
    .sort((a, b) => (b.payout || 0) - (a.payout || 0))
    .map((b) => ({
      bettor_name: b.bettor_name,
      venmo_handle: b.venmo_handle,
      side: b.side,
      amount: b.amount,
      status: b.status,
      payout: b.payout,
    }));

  res.json({ line: lineWithOdds(line), bets });
});

app.get('/api/admin/lines', requireAdmin, (req, res) => {
  const lines = [...getAll().lines].sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(lines.map(lineWithOdds));
});

// Running total of commission actually earned across all settled (non-push) lines.
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const { lines } = getAll();
  const settled = lines.filter((l) => l.status === 'settled');
  const total_commission = settled.reduce((sum, l) => sum + (l.commission_amount || 0), 0);
  res.json({
    total_commission: Math.round(total_commission * 100) / 100,
    settled_lines: settled.length,
    push_lines: settled.filter((l) => l.push).length,
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Stew Cash running on port ${PORT}`);
});
