const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function loadOverview() {
  try {
    const data = await api('/api/v1/admin/overview');
    renderDashboard(data);
  } catch (err) {
    $('#adminView').innerHTML = `<div class="card"><b class="down">Error:</b> ${esc(err.message)}</div>`;
  }
}

function renderDashboard({ kpis, clients, trades, transactions, settings, auditLogs }) {
  const netLiquidity = Number(kpis.total_confirmed_deposits) - Number(kpis.total_released_withdrawals);

  $('#adminView').innerHTML = `
  <div class="g4">
    <div class="card kpi">
      <small>Total Registered Clients</small>
      <span class="big">${kpis.total_consumers}</span>
      <small>Verified consumer accounts</small>
    </div>
    <div class="card kpi">
      <small>Total Client Wallet AUM</small>
      <span class="big up">${usd(kpis.total_client_balances)}</span>
      <small>Net Deposits: ${usd(netLiquidity)}</small>
    </div>
    <div class="card kpi">
      <small>Active Trade Exposure</small>
      <span class="big">${usd(kpis.active_trade_exposure)}</span>
      <small class="warn">${kpis.pending_trades_count} trade(s) awaiting auth</small>
    </div>
    <div class="card kpi">
      <small>30-Day Bot/Harvester Liability</small>
      <span class="big warn">${usd(kpis.active_yield_liabilities)}</span>
      <small>${kpis.pending_ledger_count} pending deposit/withdraw</small>
    </div>
  </div>

  <div class="card">
    <div class="row" style="margin-bottom:10px">
      <div>
        <b>Consumer Portfolio &amp; Activity Analysis</b>
        <div class="mut" style="font-size:12.5px">Live breakdown of every client's deposits, withdrawals, wallet balance, realized PnL, and active 30-day positions</div>
      </div>
      <input id="clientFilter" type="search" placeholder="Filter clients by username or email…" style="width:280px">
    </div>
    <div class="scroll">
      <table id="clientTable">
        <thead>
          <tr>
            <th>Client</th>
            <th>Email</th>
            <th>Available Balance</th>
            <th>Confirmed Deposits</th>
            <th>Released Withdrawals</th>
            <th>Trades</th>
            <th>Realized Client PnL</th>
            <th>Active Bots/Harv</th>
            <th>Joined</th>
          </tr>
        </thead>
        <tbody>
          ${clients.map(c => {
            const pnl = Number(c.realized_pnl);
            return `<tr data-search="${esc((c.username + ' ' + c.full_name + ' ' + c.email).toLowerCase())}">
              <td><b>${esc(c.full_name)}</b> <span class="mut">@${esc(c.username)}</span></td>
              <td class="mut">${esc(c.email)}</td>
              <td><b>${usd(c.wallet_balance_usd)}</b></td>
              <td class="up">${usd(c.total_deposited)}</td>
              <td>${usd(c.total_withdrawn)}</td>
              <td>${c.total_trades}</td>
              <td class="${pnl >= 0 ? 'up' : 'down'}"><b>${pnl >= 0 ? '+' : ''}${usd(pnl)}</b></td>
              <td>${c.active_yield_count}</td>
              <td class="mut">${new Date(c.created_at).toLocaleDateString()}</td>
            </tr>`;
          }).join('') || '<tr><td colspan="9" class="mut">No consumers registered yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <div class="row" style="margin-bottom:10px">
      <b>Trade Authorization Queue</b>
      <button type="button" class="primary" id="btnAuthAll" ${kpis.pending_trades_count === 0 ? 'disabled' : ''}>
        Authorize All Pending (${kpis.pending_trades_count})
      </button>
    </div>
    <div class="scroll">
      <table>
        <thead><tr><th>Client</th><th>Symbol</th><th>Side</th><th>Stake</th><th>Entry</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${trades.map(t => `<tr>
            <td><b>@${esc(t.owner)}</b></td>
            <td><b>${esc(t.symbol)}</b></td>
            <td><span class="badge ${t.side === 'SELL' ? 'down' : ''}">${esc(t.side)}</span></td>
            <td>${usd(t.stake_usd)}</td>
            <td>$${Number(t.entry_price).toFixed(4)}</td>
            <td><span class="st ${t.status === 'Open' || t.status === 'Closed' ? 'c' : t.status === 'Rejected' ? 'r' : ''}">${esc(t.status)}</span></td>
            <td>${t.status === 'Pending Authorization' ? `
              <div class="chips">
                <button type="button" class="btn-buy" data-trade="${t.id}" data-dec="authorize">Authorize</button>
                <button type="button" class="btn-sell" data-trade="${t.id}" data-dec="reject">Reject &amp; Refund</button>
              </div>` : '<span class="mut">Processed</span>'}</td>
          </tr>`).join('') || '<tr><td colspan="7" class="mut">No trades recorded.</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <b style="display:block;margin-bottom:10px">Deposit &amp; Withdrawal Reconciliation</b>
    <div class="scroll">
      <table>
        <thead><tr><th>Client</th><th>Type</th><th>Amount</th><th>Note</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${transactions.map(tx => `<tr>
            <td><b>@${esc(tx.owner)}</b></td>
            <td><b>${esc(tx.tx_type.toUpperCase())}</b></td>
            <td class="${tx.tx_type === 'deposit' ? 'up' : 'warn'}"><b>${usd(tx.amount_usd)}</b></td>
            <td class="mut">${esc(tx.note)}</td>
            <td><span class="st ${tx.status.includes('Confirmed') || tx.status.includes('Released') ? 'c' : tx.status === 'Rejected' ? 'r' : ''}">${esc(tx.status)}</span></td>
            <td>${tx.status.startsWith('Pending') ? `
              <div class="chips">
                <button type="button" class="btn-buy" data-tx="${tx.id}" data-act="${tx.tx_type === 'deposit' ? 'confirm_deposit' : 'release_withdrawal'}">
                  ${tx.tx_type === 'deposit' ? 'Credit Deposit' : 'Release Payout'}
                </button>
                <button type="button" class="btn-sell" data-tx="${tx.id}" data-act="reject">Reject</button>
              </div>` : '<span class="mut">Settled</span>'}</td>
          </tr>`).join('') || '<tr><td colspan="6" class="mut">No transactions recorded.</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>

  <div class="g2">
    <form class="card steps" id="settingsForm">
      <b>Platform Controls</b>
      <div class="setrow">
        <div><b>Auto-Confirm Trades</b><div class="mut" style="font-size:12px">Bypass manual admin trade approval</div></div>
        <input type="checkbox" class="switch" id="sAuto" ${settings.auto_confirm_trades ? 'checked' : ''}>
      </div>
      <div class="setrow">
        <div><b>Maintenance Mode</b><div class="mut" style="font-size:12px">Pause new consumer orders</div></div>
        <input type="checkbox" class="switch" id="sMaint" ${settings.maintenance_mode ? 'checked' : ''}>
      </div>
      <div class="g2">
        <div class="fld"><label>Min Deposit ($)</label><input id="sMinDep" type="number" step="any" value="${settings.min_deposit_usd}"></div>
        <div class="fld"><label>Max Deposit ($)</label><input id="sMaxDep" type="number" step="any" value="${settings.max_deposit_usd}"></div>
      </div>
      <div class="g2">
        <div class="fld"><label>Min Withdraw ($)</label><input id="sMinWd" type="number" step="any" value="${settings.min_withdraw_usd}"></div>
        <div class="fld"><label>Hold Hours</label><input id="sHold" type="number" value="${settings.withdraw_hold_hours}"></div>
      </div>
      <button type="submit" class="primary">Save Settings</button>
      <p class="ok" id="setOk"></p>
    </form>

    <div class="card steps">
      <b>Immutable Security Audit Trail</b>
      <div class="note" style="max-height:280px;overflow:auto;display:grid;gap:6px">
        ${auditLogs.map(l => `<div>[${new Date(l.created_at).toLocaleString()}] <b>@${esc(l.actor || 'system')}</b> — ${esc(l.action)} (${esc(l.target_id)})</div>`).join('') || 'No logs yet.'}
      </div>
    </div>
  </div>`;

  $('#clientFilter').oninput = e => {
    const q = e.target.value.toLowerCase().trim();
    document.querySelectorAll('#clientTable tbody tr').forEach(tr => {
      tr.hidden = q && !tr.dataset.search.includes(q);
    });
  };

  if ($('#btnAuthAll')) {
    $('#btnAuthAll').onclick = async () => {
      await api('/api/v1/admin/trades/authorize-all', { method: 'POST' });
      loadOverview();
    };
  }

  document.querySelectorAll('[data-trade]').forEach(btn => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/trades/${btn.dataset.trade}/authorize`, {
        method: 'PATCH',
        body: JSON.stringify({ decision: btn.dataset.dec })
      });
      loadOverview();
    };
  });

  document.querySelectorAll('[data-tx]').forEach(btn => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/ledger/${btn.dataset.tx}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: btn.dataset.act })
      });
      loadOverview();
    };
  });

  $('#settingsForm').onsubmit = async e => {
    e.preventDefault();
    await api('/api/v1/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        auto_confirm_trades: $('#sAuto').checked,
        maintenance_mode: $('#sMaint').checked,
        min_deposit_usd: Number($('#sMinDep').value),
        max_deposit_usd: Number($('#sMaxDep').value),
        min_withdraw_usd: Number($('#sMinWd').value),
        withdraw_hold_hours: Number($('#sHold').value)
      })
    });
    await loadOverview();
    $('#setOk').textContent = 'Platform settings saved.';
  };
}

$('#btnRefresh').onclick = loadOverview;
$('#btnLogout').onclick = async () => {
  await api('/api/v1/auth/logout', { method: 'POST' });
  location.href = '/';
};

loadOverview();
