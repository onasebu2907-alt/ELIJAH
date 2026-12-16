import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DATABASE = ROOT / "shop.db"
SESSION_SECONDS = 60 * 60 * 24 * 14
PASSWORD_ITERATIONS = 310_000
MAX_REQUEST_BYTES = 64 * 1024

DEFAULT_PRODUCTS = [
    {"id": 1, "name": "Everyday Tote", "category": "Accessories", "price": 28.00, "emoji": "👜", "color": "sand", "image": "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=800&q=80", "description": "Room for all the little things."},
    {"id": 2, "name": "Stoneware Mug", "category": "Home", "price": 18.00, "emoji": "☕", "color": "clay", "image": "https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=800&q=80", "description": "Your slow-morning favorite."},
    {"id": 3, "name": "Soft Knit Throw", "category": "Home", "price": 64.00, "emoji": "🧶", "color": "sage", "image": "https://images.unsplash.com/photo-1674475760738-8c7af859f821?auto=format&fit=crop&w=800&q=80", "description": "A softer place to land."},
    {"id": 4, "name": "Daily Journal", "category": "Stationery", "price": 22.00, "emoji": "📓", "color": "lilac", "image": "https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=800&q=80", "description": "A little space for big ideas."},
    {"id": 5, "name": "Everyday Bottle", "category": "Accessories", "price": 32.00, "emoji": "🧴", "color": "blue", "image": "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80", "description": "Good hydration, wherever you go."},
    {"id": 6, "name": "Scented Candle", "category": "Home", "price": 26.00, "emoji": "🕯️", "color": "peach", "image": "https://images.unsplash.com/photo-1603006905003-be475563bc59?auto=format&fit=crop&w=800&q=80", "description": "Warm light, notes of cedar."},
    {"id": 7, "name": "Pocket Notebook Set", "category": "Stationery", "price": 16.00, "emoji": "✏️", "color": "yellow", "image": "https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=800&q=80", "description": "Three notebooks, endless starts."},
    {"id": 8, "name": "Weekend Cap", "category": "Accessories", "price": 30.00, "emoji": "🧢", "color": "mint", "image": "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=800&q=80", "description": "Made for days with no plans."},
]


@contextmanager
def connect_db():
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize_db():
    with connect_db() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                password_salt TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                total_cents INTEGER NOT NULL,
                payment_method TEXT NOT NULL,
                payment_status TEXT NOT NULL DEFAULT 'awaiting_payment',
                delivery_address TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY,
                order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                product_id INTEGER NOT NULL,
                product_name TEXT NOT NULL,
                unit_price_cents INTEGER NOT NULL,
                quantity INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
                emoji TEXT NOT NULL,
                color TEXT NOT NULL,
                image TEXT NOT NULL,
                description TEXT NOT NULL
            );
            """
        )
        db.executemany(
            """INSERT OR IGNORE INTO products
               (id, name, category, price_cents, emoji, color, image, description)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                (
                    product["id"],
                    product["name"],
                    product["category"],
                    cents(product["price"]),
                    product["emoji"],
                    product["color"],
                    product["image"],
                    product["description"],
                )
                for product in DEFAULT_PRODUCTS
            ],
        )
        db.execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))


def password_digest(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), PASSWORD_ITERATIONS
    ).hex()


def cents(amount):
    return int(round(amount * 100))


class ShopHandler(BaseHTTPRequestHandler):
    server_version = "GoodThingsShop/1.0"

    def log_message(self, format_string, *args):
        print("%s - %s" % (self.address_string(), format_string % args))

    def send_json(self, status, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' https://images.unsplash.com data:; base-uri 'none'; frame-ancestors 'none'")
        if headers:
            for name, value in headers.items():
                self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid request length.")
        if length < 1 or length > MAX_REQUEST_BYTES:
            raise ValueError("Request body is missing or too large.")
        if "application/json" not in self.headers.get("Content-Type", "").lower():
            raise ValueError("Expected a JSON request.")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ValueError("Invalid JSON request.")
        if not isinstance(data, dict):
            raise ValueError("Invalid request.")
        return data

    def require_same_origin_request(self):
        if self.headers.get("X-Requested-With") != "XMLHttpRequest":
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Request could not be verified."})
            return False
        return True

    def session_token(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
            return cookie["session"].value if "session" in cookie else None
        except (KeyError, ValueError):
            return None

    def current_user(self):
        token = self.session_token()
        if not token:
            return None
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        with connect_db() as db:
            row = db.execute(
                """SELECT users.id, users.name, users.email
                   FROM sessions JOIN users ON users.id = sessions.user_id
                   WHERE sessions.token_hash = ? AND sessions.expires_at > ?""",
                (token_hash, int(time.time())),
            ).fetchone()
        return dict(row) if row else None

    def require_user(self):
        user = self.current_user()
        if not user:
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Please sign in to continue."})
            return None
        return user

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/products":
            with connect_db() as db:
                rows = db.execute(
                    """SELECT id, name, category, price_cents, emoji, color, image, description
                       FROM products ORDER BY id"""
                ).fetchall()
            products = [
                {
                    "id": row["id"],
                    "name": row["name"],
                    "category": row["category"],
                    "price": row["price_cents"] / 100,
                    "emoji": row["emoji"],
                    "color": row["color"],
                    "image": row["image"],
                    "description": row["description"],
                }
                for row in rows
            ]
            self.send_json(HTTPStatus.OK, {"products": products})
        elif path == "/api/me":
            user = self.current_user()
            self.send_json(HTTPStatus.OK, {"user": user})
        elif path == "/api/orders":
            user = self.require_user()
            if user:
                self.get_orders(user)
        elif path == "/":
            self.send_static("INDEX.HTML", "text/html; charset=utf-8")
        elif path == "/store.css":
            self.send_static("store.css", "text/css; charset=utf-8")
        elif path == "/shop.js":
            self.send_static("shop.js", "text/javascript; charset=utf-8")
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found."})

    def send_static(self, filename, content_type):
        try:
            body = (ROOT / filename).read_bytes()
        except OSError:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Store page could not be loaded."})
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' https://images.unsplash.com data:; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/register", "/api/login", "/api/logout", "/api/orders"):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found."})
            return
        if not self.require_same_origin_request():
            return
        if path == "/api/logout":
            self.logout()
            return
        try:
            data = self.read_json()
            if path == "/api/register":
                self.register(data)
            elif path == "/api/login":
                self.login(data)
            else:
                user = self.require_user()
                if user:
                    self.create_order(user, data)
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
        except sqlite3.IntegrityError:
            self.send_json(HTTPStatus.CONFLICT, {"error": "An account with that email already exists."})
        except sqlite3.Error:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "The request could not be saved. Please try again."})

    def register(self, data):
        raw_name = data.get("name", "")
        raw_email = data.get("email", "")
        password = data.get("password", "")
        if not isinstance(raw_name, str) or not 1 <= len(raw_name.strip()) <= 80:
            raise ValueError("Enter your name (up to 80 characters).")
        if not isinstance(raw_email, str) or len(raw_email.strip()) > 254 or "@" not in raw_email:
            raise ValueError("Enter a valid email address.")
        if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
            raise ValueError("Password must be between 8 and 128 characters.")
        name = raw_name.strip()
        email = raw_email.strip().lower()
        salt = secrets.token_hex(16)
        with connect_db() as db:
            cursor = db.execute(
                "INSERT INTO users (name, email, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)",
                (name, email, password_digest(password, salt), salt, int(time.time())),
            )
            user = {"id": cursor.lastrowid, "name": name, "email": email}
            token = self.create_session(db, user["id"])
        self.send_json(HTTPStatus.CREATED, {"user": user}, self.session_cookie(token))

    def login(self, data):
        email = data.get("email", "")
        password = data.get("password", "")
        if not isinstance(email, str) or not isinstance(password, str):
            raise ValueError("Enter your email and password.")
        with connect_db() as db:
            row = db.execute(
                "SELECT id, name, email, password_hash, password_salt FROM users WHERE email = ?",
                (email.strip().lower(),),
            ).fetchone()
            if not row or not secrets.compare_digest(
                password_digest(password, row["password_salt"]), row["password_hash"]
            ):
                self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "Email or password is incorrect."})
                return
            user = {"id": row["id"], "name": row["name"], "email": row["email"]}
            token = self.create_session(db, user["id"])
        self.send_json(HTTPStatus.OK, {"user": user}, self.session_cookie(token))

    def create_session(self, db, user_id):
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        db.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (token_hash, user_id, int(time.time()) + SESSION_SECONDS),
        )
        return token

    def session_cookie(self, token):
        return {
            "Set-Cookie": "session=%s; HttpOnly; SameSite=Lax; Path=/; Max-Age=%d"
            % (token, SESSION_SECONDS)
        }

    def logout(self):
        token = self.session_token()
        if token:
            token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
            with connect_db() as db:
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        self.send_json(
            HTTPStatus.OK,
            {"ok": True},
            {"Set-Cookie": "session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"},
        )

    def create_order(self, user, data):
        items = data.get("items")
        raw_address = data.get("address", "")
        payment_method = data.get("payment_method")
        if not isinstance(items, list) or not 1 <= len(items) <= 20:
            raise ValueError("Your basket is empty or contains too many items.")
        if not isinstance(raw_address, str) or not 5 <= len(raw_address.strip()) <= 500:
            raise ValueError("Enter a delivery address (up to 500 characters).")
        address = raw_address.strip()
        if payment_method not in ("demo", "cod"):
            raise ValueError("Choose an available payment option.")

        quantities = {}
        for item in items:
            if not isinstance(item, dict):
                raise ValueError("Invalid basket item.")
            product_id = item.get("product_id")
            quantity = item.get("quantity")
            if (not isinstance(product_id, int) or isinstance(product_id, bool)
                    or not isinstance(quantity, int) or isinstance(quantity, bool)
                    or quantity < 1 or quantity > 10):
                raise ValueError("Basket quantities must be between 1 and 10.")
            quantities[product_id] = quantities.get(product_id, 0) + quantity
        if any(quantity > 10 for quantity in quantities.values()):
            raise ValueError("Basket quantities must be between 1 and 10.")

        with connect_db() as db:
            placeholders = ",".join("?" for _ in quantities)
            rows = db.execute(
                f"""SELECT id, name, price_cents FROM products
                    WHERE id IN ({placeholders})""",
                tuple(quantities),
            ).fetchall()
            product_map = {row["id"]: row for row in rows}
            if any(product_id not in product_map for product_id in quantities):
                raise ValueError("A product in your basket is no longer available.")
            total_cents = sum(
                product_map[product_id]["price_cents"] * quantity
                for product_id, quantity in quantities.items()
            )
            cursor = db.execute(
                """INSERT INTO orders
                   (user_id, total_cents, payment_method, payment_status, delivery_address, created_at)
                   VALUES (?, ?, ?, 'awaiting_payment', ?, ?)""",
                (user["id"], total_cents, payment_method, address, int(time.time())),
            )
            order_id = cursor.lastrowid
            for product_id, quantity in quantities.items():
                product = product_map[product_id]
                db.execute(
                    """INSERT INTO order_items
                       (order_id, product_id, product_name, unit_price_cents, quantity)
                       VALUES (?, ?, ?, ?, ?)""",
                    (order_id, product_id, product["name"], product["price_cents"], quantity),
                )
        self.send_json(
            HTTPStatus.CREATED,
            {"order": {"id": order_id, "total_cents": total_cents, "payment_status": "awaiting_payment"}},
        )

    def get_orders(self, user):
        with connect_db() as db:
            orders = db.execute(
                """SELECT id, total_cents, payment_method, payment_status, delivery_address, created_at
                   FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC""",
                (user["id"],),
            ).fetchall()
            result = []
            for order in orders:
                items = db.execute(
                    """SELECT product_name, unit_price_cents, quantity
                       FROM order_items WHERE order_id = ? ORDER BY id""",
                    (order["id"],),
                ).fetchall()
                result.append({"id": order["id"], "total_cents": order["total_cents"],
                               "payment_method": order["payment_method"],
                               "payment_status": order["payment_status"],
                               "delivery_address": order["delivery_address"],
                               "created_at": order["created_at"], "items": [dict(item) for item in items]})
        self.send_json(HTTPStatus.OK, {"orders": result})


def main():
    initialize_db()
    host = os.environ.get("SHOP_HOST", "127.0.0.1")
    port = int(os.environ.get("SHOP_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), ShopHandler)
    print("Good Things shop running at http://%s:%d" % (host, port))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping shop server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
