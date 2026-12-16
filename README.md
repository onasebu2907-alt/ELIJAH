# Victory Pages

A responsive e-book storefront built with HTML, CSS, vanilla JavaScript, Python, Flask, and SQLite.

## Run locally

1. Install Python 3.10 or later.
2. (Recommended) Create a virtual environment: `python -m venv .venv`
3. Activate it in PowerShell: `.\.venv\Scripts\Activate.ps1`
4. Install Flask: `python -m pip install -r requirements.txt`
5. Start the website: `python app.py`
6. Open [http://127.0.0.1:5000](http://127.0.0.1:5000).

The database is created and seeded automatically at `instance\victory_pages.sqlite3`.

## What works

- Responsive book hub, about, store, membership, and contact pages.
- E-book catalog with search, topic filters, details, and reading previews.
- Unified homepage with the full catalog, category shortcuts, and a saved personal shelf (stored in this browser; no account required).
- Basket stored in the browser, with quantities and server-calculated totals.
- Membership registration and contact form submissions saved to SQLite.
- Order requests saved to SQLite. This demo does **not** process payments or deliver e-book downloads.

## API

- `GET /api/books` — list e-books; optional `q` and `category` query parameters.
- `GET /api/books/<id>` — e-book details and sample.
- `GET /api/categories` — available store categories.
- `POST /api/membership` — join with JSON: `{"name":"Reader","email":"reader@example.com","consent":true}`.
- `POST /api/contact` — submit `name`, `email`, `subject`, and `message`.
- `POST /api/orders` — save an order request with `email` and `items`, e.g. `{"email":"reader@example.com","items":[{"book_id":1,"quantity":1}]}`.
