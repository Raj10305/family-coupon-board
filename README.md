# Family Coupon Board

A warm, handmade paper-style coupon board for sharing spare promo codes, GPay/SMS scratch cards, and family credit/debit card discounts.

## Features

- **Shared Family Board Codes**: Open or generate a board code (e.g. `TULSI-509` or `HOME-482`) and share the code or `?board=...` link so everyone in the family sees the same board.
- **Promo Codes & Card Discounts**: Promo codes are optional—leave the code blank for card/account offers (like *"10% off on Dad's HDFC card"*).
- **Quick Inline Adding**: Always-open index card at the top with one-tap store shortcuts and remembered family member names.
- **Worked & Mark Used**: Confirm multi-use codes still work, or mark single-use codes as redeemed so they move to the folded drawer below.

## Run Locally (Python + SQLite)

```powershell
cd c:\Users\Raj\.gemini\antigravity\scratch\coupon-hub
python app.py
```

Open **http://127.0.0.1:8000**.

## Deploy Free to Cloudflare (Workers + D1 Cloud SQLite)

```powershell
cd c:\Users\Raj\.gemini\antigravity\scratch\coupon-hub
npx wrangler login
npx wrangler d1 create family-coupons-db
# Paste the returned [[d1_databases]] block into wrangler.toml, then:
npx wrangler d1 execute family-coupons-db --remote --file=schema.sql
npx wrangler deploy
```
