# GroupSplit – Splitwise-like Trip Expense Sharing App

A colorful, mobile-first, travel-focused expense sharing app for friends and groups.

## What is implemented now

### 1) Advanced user management
- Add users with name, email, avatar color
- Edit users
- Safe delete users (blocked if still linked to a trip group)

### 2) Trip-centric group management
- Create trip groups with:
  - destination
  - start/end dates
  - budget
  - theme color
  - member selection
- Switch between multiple trip groups
- Update trip settings and member list later

### 3) Expense management (with edit/delete)
- Add expenses with title, amount, date, payer, category, notes
- Split types:
  - equal
  - unequal
  - percentage
  - shares
- Edit expense title/amount
- Delete expenses

### 4) Balances + debt simplification
- Auto-calculates who owes whom
- Simplifies debt to minimum transfers using netting logic

### 5) Settlement tracking
- Record settlements between members
- Rebalances outstanding dues automatically

### 6) Travel utility features
- Trip KPI cards:
  - total spent
  - average daily spend
  - remaining budget
- Trip checklist:
  - add items
  - mark done
  - delete items
- Activity feed for major actions

### 7) Cross-user data sharing
- Copy full share link (`#share=...`) and send to friends
- Import from shared link or JSON snapshot
- Works for browser-to-browser sharing without backend

### 8) Elegant responsive UI
- Mobile-first layout
- Colorful gradient hero header
- Card-based elegant sections
- Soft shadows, accent colors, cleaner controls

## Run

```bash
python -m http.server 4173
```

Open:

```text
http://localhost:4173
```

## Notes

This is currently frontend-only (localStorage + shared snapshot import/export).
For real-time multi-user sync, next step is backend APIs + DB.
