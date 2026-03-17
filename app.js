const CATEGORIES = ['Food', 'Travel', 'Accommodation', 'Groceries', 'Entertainment', 'Utilities', 'Other'];
const SPLIT_TYPES = ['equal', 'unequal', 'percentage', 'shares'];

const seed = {
  users: [
    { id: 'u1', name: 'Rushi', email: 'rushi@mail.com', avatarColor: '#4F46E5' },
    { id: 'u2', name: 'Amit', email: 'amit@mail.com', avatarColor: '#0EA5E9' },
    { id: 'u3', name: 'Rahul', email: 'rahul@mail.com', avatarColor: '#22C55E' },
    { id: 'u4', name: 'Priya', email: 'priya@mail.com', avatarColor: '#F59E0B' }
  ],
  groups: [
    {
      id: 'g1',
      name: 'Goa Escape',
      description: 'Friends trip: beach, food, and fun',
      destination: 'Goa, India',
      tripStart: '2026-04-10',
      tripEnd: '2026-04-15',
      currency: 'INR',
      budget: 30000,
      themeColor: '#4F46E5',
      memberIds: ['u1', 'u2', 'u3', 'u4'],
      expenses: [],
      settlements: [],
      checklist: [
        { id: 'c1', text: 'Book hotel', done: true },
        { id: 'c2', text: 'Rent bike for local travel', done: false }
      ],
      activities: []
    }
  ]
};

const app = document.getElementById('app');
let state = JSON.parse(localStorage.getItem('groupsplit-state') || 'null') || structuredClone(seed);
let currentUser = state.users[0]?.id || '';
let currentGroup = state.groups[0]?.id || '';
let bannerMessage = '';

const uid = () => crypto.randomUUID();
const money = (n) => `₹${Number(n || 0).toFixed(2)}`;
const byId = (id) => state.users.find((u) => u.id === id);
const nameOf = (id) => byId(id)?.name || 'Unknown';
const avatarOf = (id) => byId(id)?.avatarColor || '#64748B';
const activeGroup = () => state.groups.find((g) => g.id === currentGroup);
const save = () => localStorage.setItem('groupsplit-state', JSON.stringify(state));

function encodeShare(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}

function decodeShare(payload) {
  const binary = atob(payload);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

(function importFromHash() {
  const payload = new URLSearchParams(window.location.hash.slice(1)).get('share');
  if (!payload) return;
  try {
    const parsed = decodeShare(payload);
    if (!parsed?.users || !parsed?.groups) throw new Error('invalid');
    state = parsed;
    currentUser = state.users[0]?.id || '';
    currentGroup = state.groups[0]?.id || '';
    save();
    bannerMessage = 'Imported shared trip data from link.';
    history.replaceState({}, '', window.location.pathname);
  } catch {
    bannerMessage = 'Share link could not be imported.';
  }
})();

function splitMap(amount, type, members, meta) {
  if (!members.length) return {};
  if (type === 'equal') return Object.fromEntries(members.map((m) => [m, amount / members.length]));
  if (type === 'unequal') return Object.fromEntries(members.map((m) => [m, Number(meta[m] || 0)]));
  if (type === 'percentage') return Object.fromEntries(members.map((m) => [m, (amount * Number(meta[m] || 0)) / 100]));
  const totalShares = members.reduce((sum, m) => sum + Number(meta[m] || 0), 0);
  return Object.fromEntries(members.map((m) => [m, totalShares ? (amount * Number(meta[m] || 0)) / totalShares : 0]));
}

function balances(group) {
  const raw = [];
  group.expenses.forEach((exp) => {
    Object.entries(exp.splits).forEach(([memberId, share]) => {
      if (memberId !== exp.paidBy && share > 0.001) raw.push({ from: memberId, to: exp.paidBy, amount: share });
    });
  });
  group.settlements.forEach((settle) => raw.push({ from: settle.toUser, to: settle.fromUser, amount: settle.amount }));

  const map = new Map();
  raw.forEach(({ from, to, amount }) => {
    const key = `${from}->${to}`;
    const reverse = `${to}->${from}`;
    if (map.has(reverse)) {
      const net = map.get(reverse) - amount;
      map.delete(reverse);
      if (net > 0.001) map.set(reverse, net);
      if (net < -0.001) map.set(key, -net);
    } else {
      map.set(key, (map.get(key) || 0) + amount);
    }
  });

  return [...map.entries()].map(([key, amount]) => {
    const [from, to] = key.split('->');
    return { from, to, amount };
  });
}

function simplify(items) {
  const net = {};
  items.forEach(({ from, to, amount }) => {
    net[from] = (net[from] || 0) - amount;
    net[to] = (net[to] || 0) + amount;
  });
  const debtors = Object.entries(net).filter(([, n]) => n < -0.001).map(([u, n]) => ({ u, n: -n }));
  const creditors = Object.entries(net).filter(([, n]) => n > 0.001).map(([u, n]) => ({ u, n }));
  const tx = [];

  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.n - a.n);
    creditors.sort((a, b) => b.n - a.n);
    const d = debtors[0];
    const c = creditors[0];
    const amount = Math.min(d.n, c.n);
    tx.push({ from: d.u, to: c.u, amount });
    d.n -= amount;
    c.n -= amount;
    if (d.n < 0.001) debtors.shift();
    if (c.n < 0.001) creditors.shift();
  }

  return tx;
}

function groupSummary(group) {
  const spent = group.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const daily = group.tripStart && group.tripEnd
    ? spent / Math.max(1, Math.ceil((new Date(group.tripEnd) - new Date(group.tripStart)) / 86400000) + 1)
    : spent;
  return { spent, daily, remaining: Number(group.budget || 0) - spent };
}

function render() {
  const group = activeGroup();
  const groupBalances = group ? balances(group) : [];
  const simplified = simplify(groupBalances);
  const summary = group ? groupSummary(group) : { spent: 0, daily: 0, remaining: 0 };

  app.innerHTML = `
  <div class="page">
    <header class="topbar">
      <div>
        <h1>GroupSplit Trips</h1>
        <p>Elegant travel expense sharing for friends</p>
      </div>
      <select id="userSelect">${state.users.map((u) => `<option value="${u.id}" ${u.id === currentUser ? 'selected' : ''}>${u.name}</option>`).join('')}</select>
    </header>

    ${bannerMessage ? `<div class="banner">${bannerMessage}</div>` : ''}

    <main class="layout">
      <section class="card glass">
        <h2>👥 Manage Users</h2>
        <form id="userForm" class="form-grid compact">
          <input name="name" placeholder="Friend name" required />
          <input name="email" placeholder="Email" />
          <input name="avatarColor" type="color" value="#4F46E5" />
          <button>Add User</button>
        </form>
        <div class="user-grid">
          ${state.users.map((u) => `
            <div class="user-pill">
              <span class="avatar" style="background:${u.avatarColor}">${u.name[0]}</span>
              <div><strong>${u.name}</strong><small>${u.email || 'No email'}</small></div>
              <button data-edit-user="${u.id}" class="ghost">Edit</button>
              <button data-del-user="${u.id}" class="danger ghost">Delete</button>
            </div>`).join('')}
        </div>
      </section>

      <section class="card">
        <h2>🌍 Trip Groups</h2>
        <div class="group-list">${state.groups.map((g) => `<button class="group-chip ${g.id === currentGroup ? 'active' : ''}" data-group="${g.id}" style="border-color:${g.themeColor}">${g.name}</button>`).join('')}</div>

        <form id="groupForm" class="form-grid compact">
          <input name="name" placeholder="Trip name" required />
          <input name="description" placeholder="Description" />
          <input name="destination" placeholder="Destination" />
          <div class="row-2">
            <input name="tripStart" type="date" />
            <input name="tripEnd" type="date" />
          </div>
          <div class="row-2">
            <input name="budget" type="number" min="0" placeholder="Trip budget" />
            <input name="themeColor" type="color" value="#4F46E5" />
          </div>
          <label>Select members</label>
          <div class="inline-options">${state.users.map((u) => `<label><input type="checkbox" name="members" value="${u.id}" ${u.id === currentUser ? 'checked' : ''}/> ${u.name}</label>`).join('')}</div>
          <button>Create Trip Group</button>
        </form>
      </section>

      <section class="card">
        <h3>🔗 Share Data With Friends</h3>
        <p>Copy a full snapshot link, send it to friends, and they can import the same trip records.</p>
        <div class="share-actions">
          <button id="copyShareLink" type="button">Copy Share Link</button>
          <button id="copyJson" type="button">Copy JSON</button>
          <button id="resetData" type="button" class="danger">Reset Demo</button>
        </div>
        <form id="importForm" class="form-grid compact">
          <textarea name="payload" rows="3" placeholder="Paste share-link or JSON"></textarea>
          <button type="submit">Import Data</button>
        </form>
      </section>

      ${group ? groupView(group, groupBalances, simplified, summary) : '<section class="card"><p>Create a trip group to begin.</p></section>'}
    </main>
  </div>`;

  bindHandlers();
  bannerMessage = '';
}

function groupView(group, groupBalances, simplified, summary) {
  const myOwe = groupBalances.filter((b) => b.from === currentUser);
  const owedToMe = groupBalances.filter((b) => b.to === currentUser);

  return `
    <section class="card accent" style="--accent:${group.themeColor}">
      <h2>${group.name}</h2>
      <p>${group.description || 'No description'} • ${group.destination || 'Destination TBD'}</p>
      <p>${group.tripStart || '-'} to ${group.tripEnd || '-'}</p>
      <div class="kpi-row">
        <div><small>Total Spent</small><strong>${money(summary.spent)}</strong></div>
        <div><small>Daily Avg</small><strong>${money(summary.daily)}</strong></div>
        <div><small>Budget Left</small><strong>${money(summary.remaining)}</strong></div>
      </div>
      <form id="groupSettingsForm" class="form-grid compact">
        <input name="destination" value="${group.destination || ''}" placeholder="Destination" />
        <div class="row-2">
          <input name="tripStart" type="date" value="${group.tripStart || ''}" />
          <input name="tripEnd" type="date" value="${group.tripEnd || ''}" />
        </div>
        <div class="row-2">
          <input name="budget" type="number" value="${group.budget || 0}" min="0" />
          <input name="currency" value="${group.currency || 'INR'}" />
        </div>
        <label>Group members</label>
        <div class="inline-options">${state.users.map((u) => `<label><input type="checkbox" name="members" value="${u.id}" ${group.memberIds.includes(u.id) ? 'checked' : ''}/> ${u.name}</label>`).join('')}</div>
        <button>Update Trip Settings</button>
      </form>
    </section>

    <section class="card">
      <h3>💸 Add Expense</h3>
      <form id="expenseForm" class="form-grid compact">
        <input name="title" placeholder="Taxi, Dinner, Hotel" required />
        <div class="row-2">
          <input name="amount" type="number" step="0.01" min="0" placeholder="Amount" required />
          <input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" />
        </div>
        <div class="row-2">
          <select name="paidBy">${group.memberIds.map((m) => `<option value="${m}">${nameOf(m)}</option>`).join('')}</select>
          <select name="category">${CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}</select>
        </div>
        <select name="splitType" id="splitType">${SPLIT_TYPES.map((s) => `<option value="${s}">${s}</option>`).join('')}</select>
        <div class="inline-options">${group.memberIds.map((m) => `<label><input type="checkbox" name="members" value="${m}" checked/> ${nameOf(m)}</label>`).join('')}</div>
        <div id="splitMeta"></div>
        <input name="notes" placeholder="Notes (cab no., restaurant, etc.)" />
        <button>Add Expense</button>
      </form>
    </section>

    <section class="card">
      <h3>📒 Expenses</h3>
      ${group.expenses.map((e) => `
        <article class="expense-item">
          <div>
            <strong>${e.title}</strong>
            <small>${e.date || ''} • ${e.category} • paid by ${nameOf(e.paidBy)}</small>
            <p>${money(e.amount)} ${e.notes ? `• ${e.notes}` : ''}</p>
          </div>
          <div class="row-btns">
            <button class="ghost" data-edit-expense="${e.id}">Edit</button>
            <button class="danger ghost" data-del-expense="${e.id}">Delete</button>
          </div>
        </article>
      `).join('') || '<p>No expenses yet.</p>'}
    </section>

    <section class="card">
      <h3>⚖️ Balances</h3>
      <p><b>You owe:</b> ${myOwe.map((b) => `${nameOf(b.to)} ${money(b.amount)}`).join(', ') || 'All clear 🎉'}</p>
      <p><b>You are owed:</b> ${owedToMe.map((b) => `${nameOf(b.from)} ${money(b.amount)}`).join(', ') || 'Nothing pending'}</p>
      <h4>Simplified payments</h4>
      ${simplified.map((t) => `<p>${nameOf(t.from)} → ${nameOf(t.to)} ${money(t.amount)}</p>`).join('') || '<p>No pending transfers.</p>'}
    </section>

    <section class="card">
      <h3>🤝 Settle Up</h3>
      <form id="settlementForm" class="form-grid compact">
        <div class="row-2">
          <select name="fromUser">${group.memberIds.map((m) => `<option value="${m}">${nameOf(m)}</option>`).join('')}</select>
          <select name="toUser">${group.memberIds.map((m) => `<option value="${m}">${nameOf(m)}</option>`).join('')}</select>
        </div>
        <div class="row-2">
          <input name="amount" type="number" step="0.01" min="0" placeholder="Amount" required />
          <input name="note" placeholder="UPI / Cash / Card" />
        </div>
        <button>Record Settlement</button>
      </form>
      <div class="feed">${group.settlements.map((s) => `<p>• ${nameOf(s.fromUser)} paid ${nameOf(s.toUser)} ${money(s.amount)} (${s.note || 'no note'})</p>`).join('') || '<p>No settlements yet.</p>'}</div>
    </section>

    <section class="card">
      <h3>🧳 Trip Checklist</h3>
      <form id="checklistForm" class="form-grid compact">
        <input name="text" placeholder="Add checklist item (book train, pack meds, etc.)" required />
        <button>Add Item</button>
      </form>
      <div class="feed">
        ${group.checklist.map((c) => `<p><label><input type="checkbox" data-toggle-check="${c.id}" ${c.done ? 'checked' : ''}/> ${c.done ? '<s>' + c.text + '</s>' : c.text}</label> <button class="ghost danger" data-del-check="${c.id}">x</button></p>`).join('') || '<p>No checklist items.</p>'}
      </div>
    </section>

    <section class="card">
      <h3>🕒 Activity Feed</h3>
      <div class="feed">${group.activities.map((a) => `<p>• ${a.text}</p>`).join('') || '<p>No activity yet.</p>'}</div>
    </section>`;
}

function bindHandlers() {
  const group = activeGroup();

  document.getElementById('userSelect').onchange = (e) => {
    currentUser = e.target.value;
    render();
  };

  document.querySelectorAll('[data-group]').forEach((btn) => {
    btn.onclick = () => {
      currentGroup = btn.dataset.group;
      render();
    };
  });

  document.getElementById('copyShareLink').onclick = async () => {
    const link = `${window.location.origin}${window.location.pathname}#share=${encodeShare(state)}`;
    await navigator.clipboard.writeText(link);
    bannerMessage = 'Share link copied. Send it to your trip friends.';
    render();
  };

  document.getElementById('copyJson').onclick = async () => {
    await navigator.clipboard.writeText(JSON.stringify(state));
    bannerMessage = 'JSON snapshot copied.';
    render();
  };

  document.getElementById('resetData').onclick = () => {
    state = structuredClone(seed);
    currentUser = state.users[0]?.id || '';
    currentGroup = state.groups[0]?.id || '';
    save();
    bannerMessage = 'Reset to demo trip data.';
    render();
  };

  document.getElementById('importForm').onsubmit = (e) => {
    e.preventDefault();
    const payload = new FormData(e.target).get('payload')?.toString().trim();
    if (!payload) return;
    try {
      const encoded = payload.includes('#share=') ? payload.split('#share=')[1] : '';
      const parsed = encoded ? decodeShare(encoded) : JSON.parse(payload);
      if (!parsed?.users || !parsed?.groups) throw new Error('invalid');
      state = parsed;
      currentUser = state.users[0]?.id || '';
      currentGroup = state.groups[0]?.id || '';
      save();
      bannerMessage = 'Imported shared data successfully.';
      render();
    } catch {
      bannerMessage = 'Import failed. Paste valid share-link or JSON.';
      render();
    }
  };

  document.getElementById('userForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.users.push({
      id: uid(),
      name: fd.get('name').toString().trim(),
      email: fd.get('email').toString().trim(),
      avatarColor: fd.get('avatarColor').toString()
    });
    save();
    bannerMessage = 'New user added.';
    render();
  };

  document.querySelectorAll('[data-edit-user]').forEach((btn) => {
    btn.onclick = () => {
      const user = byId(btn.dataset.editUser);
      const name = prompt('Edit name', user.name);
      if (!name) return;
      const email = prompt('Edit email', user.email || '') || '';
      user.name = name.trim();
      user.email = email.trim();
      save();
      bannerMessage = 'User updated.';
      render();
    };
  });

  document.querySelectorAll('[data-del-user]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.delUser;
      const linked = state.groups.some((g) => g.memberIds.includes(id));
      if (linked) {
        bannerMessage = 'Cannot delete user: remove from all groups first.';
        return render();
      }
      state.users = state.users.filter((u) => u.id !== id);
      if (currentUser === id) currentUser = state.users[0]?.id || '';
      save();
      bannerMessage = 'User deleted.';
      render();
    };
  });

  document.getElementById('groupForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const memberIds = fd.getAll('members').map(String);
    if (memberIds.length < 2) return alert('Pick at least 2 members');

    const groupObj = {
      id: uid(),
      name: fd.get('name').toString().trim(),
      description: fd.get('description').toString().trim(),
      destination: fd.get('destination').toString().trim(),
      tripStart: fd.get('tripStart').toString(),
      tripEnd: fd.get('tripEnd').toString(),
      currency: 'INR',
      budget: Number(fd.get('budget') || 0),
      themeColor: fd.get('themeColor').toString(),
      memberIds,
      expenses: [],
      settlements: [],
      checklist: [],
      activities: [{ id: uid(), text: `Trip group ${fd.get('name')} created` }]
    };

    state.groups.unshift(groupObj);
    currentGroup = groupObj.id;
    save();
    bannerMessage = 'Trip group created.';
    render();
  };

  if (!group) return;

  document.getElementById('groupSettingsForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const members = fd.getAll('members').map(String);
    if (members.length < 2) return alert('Need minimum two members for sharing.');

    group.destination = fd.get('destination').toString().trim();
    group.tripStart = fd.get('tripStart').toString();
    group.tripEnd = fd.get('tripEnd').toString();
    group.budget = Number(fd.get('budget') || 0);
    group.currency = fd.get('currency').toString().trim() || 'INR';
    group.memberIds = members;
    group.activities.unshift({ id: uid(), text: 'Trip settings updated' });
    save();
    bannerMessage = 'Trip settings updated.';
    render();
  };

  const splitType = document.getElementById('splitType');
  const splitMeta = document.getElementById('splitMeta');
  const renderMeta = () => {
    if (splitType.value === 'equal') return (splitMeta.innerHTML = '');
    const suffix = splitType.value === 'percentage' ? '%' : splitType.value === 'shares' ? 'shares' : 'amount';
    splitMeta.innerHTML = group.memberIds.map((m) => `<input name="meta-${m}" type="number" min="0" step="0.01" placeholder="${nameOf(m)} ${suffix}"/>`).join('');
  };
  splitType.onchange = renderMeta;
  renderMeta();

  document.getElementById('expenseForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const amount = Number(fd.get('amount') || 0);
    const members = fd.getAll('members').map(String);
    const splitTypeValue = fd.get('splitType').toString();
    const meta = {};
    members.forEach((m) => (meta[m] = Number(fd.get(`meta-${m}`) || 0)));

    const splits = splitMap(amount, splitTypeValue, members, meta);
    const total = Object.values(splits).reduce((a, b) => a + b, 0);
    if (!members.length || amount <= 0) return alert('Enter valid amount and members.');
    if (Math.abs(total - amount) > 0.01) return alert('Split values must match total amount.');

    group.expenses.unshift({
      id: uid(),
      title: fd.get('title').toString().trim(),
      amount,
      date: fd.get('date').toString(),
      paidBy: fd.get('paidBy').toString(),
      category: fd.get('category').toString(),
      notes: fd.get('notes').toString().trim(),
      splitType: splitTypeValue,
      splits
    });
    group.activities.unshift({ id: uid(), text: `${nameOf(fd.get('paidBy'))} added expense ${fd.get('title')} (${money(amount)})` });
    save();
    bannerMessage = 'Expense added.';
    render();
  };

  document.querySelectorAll('[data-edit-expense]').forEach((btn) => {
    btn.onclick = () => {
      const exp = group.expenses.find((e) => e.id === btn.dataset.editExpense);
      const title = prompt('Expense title', exp.title);
      if (!title) return;
      const amount = Number(prompt('Expense amount', exp.amount) || exp.amount);
      exp.title = title.trim();
      exp.amount = amount;
      group.activities.unshift({ id: uid(), text: `Expense ${exp.title} edited` });
      save();
      bannerMessage = 'Expense edited.';
      render();
    };
  });

  document.querySelectorAll('[data-del-expense]').forEach((btn) => {
    btn.onclick = () => {
      group.expenses = group.expenses.filter((e) => e.id !== btn.dataset.delExpense);
      group.activities.unshift({ id: uid(), text: 'Expense deleted' });
      save();
      bannerMessage = 'Expense deleted.';
      render();
    };
  });

  document.getElementById('settlementForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const fromUser = fd.get('fromUser').toString();
    const toUser = fd.get('toUser').toString();
    const amount = Number(fd.get('amount') || 0);
    if (fromUser === toUser || amount <= 0) return alert('Select valid users and amount.');

    group.settlements.unshift({ id: uid(), fromUser, toUser, amount, note: fd.get('note').toString().trim() });
    group.activities.unshift({ id: uid(), text: `${nameOf(fromUser)} settled ${money(amount)} with ${nameOf(toUser)}` });
    save();
    bannerMessage = 'Settlement recorded.';
    render();
  };

  document.getElementById('checklistForm').onsubmit = (e) => {
    e.preventDefault();
    const text = new FormData(e.target).get('text').toString().trim();
    if (!text) return;
    group.checklist.unshift({ id: uid(), text, done: false });
    group.activities.unshift({ id: uid(), text: `Checklist item added: ${text}` });
    save();
    render();
  };

  document.querySelectorAll('[data-toggle-check]').forEach((item) => {
    item.onchange = () => {
      const check = group.checklist.find((c) => c.id === item.dataset.toggleCheck);
      check.done = item.checked;
      save();
      render();
    };
  });

  document.querySelectorAll('[data-del-check]').forEach((item) => {
    item.onclick = () => {
      group.checklist = group.checklist.filter((c) => c.id !== item.dataset.delCheck);
      save();
      render();
    };
  });
}

render();
