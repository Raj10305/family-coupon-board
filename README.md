# Family Coupon Board

**Live Website:** [https://family-coupon-board.raj10305.workers.dev](https://family-coupon-board.raj10305.workers.dev)

A simple, handmade paper-style web app built for families to share spare promo codes (Domino's, Swiggy, Amazon, Blinkit, etc.), GPay/SMS scratch cards, and family credit/debit card discounts in one place.

Instead of user accounts and passwords, each family shares a short **Board Code** (or a `?board=CODE` link) so everyone at home sees and updates the same board from their phone or laptop.

---

## Features

- **Shared Family Board Code**: Enter a custom code (e.g. `HOME-482`) or generate a random one, then share the code or direct link with family members.
- **Promo Codes & Card Offers**: Promo codes are optional—leave the code blank when sharing a card or account discount (e.g. *"10% off on Flipkart with Dad's HDFC card"*).
- **Quick Inline Pinning**: Always-open index card at the top with one-tap store shortcuts, automatic category tagging, and remembered family member names.
- **One-Tap Copy, Worked & Mark Used**: Click any dashed code strip to copy, mark multi-use codes as **Worked**, or **Mark used** on single-use codes to tuck them into the folded drawer below.

## Tech Stack

- **Frontend**: Vanilla HTML5, CSS3, and JavaScript (`Newsreader`, `DM Sans`, and `IBM Plex Mono` typography, zero UI framework dependencies)
- **Cloud Hosting & Backend**: Cloudflare Workers (ES Modules) + Cloudflare D1 (serverless SQLite)
- **Local Offline Mode**: Python 3 + FastAPI + Uvicorn + SQLite (`app.py`)

## Run Locally

```bash
git clone https://github.com/Raj10305/family-coupon-board.git
cd family-coupon-board
pip install -r requirements.txt
python app.py
```

Then open `http://127.0.0.1:8000`.

## Deploy to Cloudflare Workers + D1

```bash
npm install
npx wrangler login
npx wrangler d1 execute family-coupons-db --remote --file=schema.sql
npx wrangler deploy
```
