# Elite Market

A responsive marketplace-style storefront for browsing everyday products.
Search and category filters, a persistent shopping cart, account registration
and sign-in, demo checkout, and SQLite-backed product, account, and order data
are included.
Product photos are served from Unsplash. Cart quantities and contents persist
in the browser, and the checkout summary is calculated from the cart. An
internet connection is required to load the Unsplash photos.

## Run locally

1. Install Python 3.8 or newer if it is not already installed.
2. From this folder, run `python server.py`.
3. Open `http://127.0.0.1:8000` in your browser.

The server creates `shop.db` in this folder on first run. Stop the local server
with Ctrl+C.

## Checkout and payments

Checkout is in demo mode: orders are saved with an `awaiting_payment` status.
The demo payment option does not process a charge, and the app never asks for or
stores card details. Cash on delivery is recorded as a preference only. To take
real payments, connect a payment provider such as Stripe or PayPal using its
hosted checkout or tokenized payment flow; do not collect raw card numbers in
this app.

This local development server uses HTTP and is not production-ready. A public
deployment needs HTTPS, production-grade hosting and monitoring, and a payment
provider integration.