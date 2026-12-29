"""Encrypted short-lived server-side transactions and sessions shared by API workers."""
from contextlib import contextmanager
from hashlib import sha256
import hmac
import json
import os
import re
import secrets
import sqlite3
import time

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .client import require

FLOW = "__Host-lp-ab-flow"
SID = "__Host-lp-ab"
OPAQUE = re.compile(r"[A-Za-z0-9_-]{43}")


class Store:
    def __init__(self, directory, secret):
        directory.mkdir(mode=0o700, exist_ok=True)
        require(directory.is_dir() and not directory.is_symlink()
                and (os.name != "posix" or directory.stat().st_mode & 0o077 == 0), 503)
        self.file = directory / "oidc.sqlite3"
        require(not self.file.is_symlink(), 503)
        root = secret.encode("utf-8")
        self.key = hmac.digest(root, b"lp-ab:v1:index", sha256)
        self.aes = AESGCM(hmac.digest(root, b"lp-ab:v1:payload", sha256))
        with self.db() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS sessions (
                    id BLOB PRIMARY KEY, expires INTEGER NOT NULL, value BLOB NOT NULL
                );
                CREATE INDEX IF NOT EXISTS expires_at ON sessions(expires);
            """)

    @contextmanager
    def db(self):
        conn = sqlite3.connect(self.file, timeout=3)
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def index(self, kind, raw):
        require(isinstance(raw, str) and OPAQUE.fullmatch(raw))
        return hmac.digest(self.key, (kind + raw).encode("ascii"), sha256)

    def read(self, conn, kind, raw):
        idx = self.index(kind, raw)
        row = conn.execute("SELECT expires,value FROM sessions WHERE id=? AND expires>?",
                           (idx, int(time.time()))).fetchone()
        require(row)
        expiry, payload = row
        return json.loads(self.aes.decrypt(payload[:12], payload[12:], idx + str(expiry).encode()))

    def put(self, conn, kind, value, ttl, raw=None):
        raw = raw or secrets.token_urlsafe(32)
        idx = self.index(kind, raw)
        expiry = int(time.time()) + ttl
        iv = secrets.token_bytes(12)
        payload = iv + self.aes.encrypt(iv, json.dumps(value).encode(), idx + str(expiry).encode())
        conn.execute("INSERT INTO sessions VALUES (?,?,?)", (idx, expiry, payload))
        return raw

    def clear(self, conn, cookies):
        for kind in (FLOW, SID):
            raw = cookies.get(kind, "")
            if OPAQUE.fullmatch(raw):
                conn.execute("DELETE FROM sessions WHERE id=?", (self.index(kind, raw),))
        conn.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))

    def reset(self, cookies, tx=None):
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            self.clear(db, cookies)
            if tx:
                return self.put(db, FLOW, tx, 300)

    def claim(self, cookies, state):
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            flow = cookies.get(FLOW)
            tx = self.read(db, FLOW, flow)
            require(isinstance(state, str) and OPAQUE.fullmatch(state) and "state" in tx
                    and hmac.compare_digest(tx["state"], state))
            # Keep a single-use fence until the remote exchange completes. A concurrent
            # native login or new /sso/start can invalidate it without holding a lock.
            self.clear(db, cookies)
            self.put(db, FLOW, {"claimed": True}, 60, flow)
            return tx

    def finish(self, cookies, record, ttl):
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            require(self.read(db, FLOW, cookies.get(FLOW)).get("claimed") is True, 409)
            result = db.execute("DELETE FROM sessions WHERE id=? AND expires>?",
                                (self.index(FLOW, cookies.get(FLOW)), int(time.time())))
            require(result.rowcount == 1, 409)
            return self.put(db, SID, record, ttl)

    def session(self, cookies):
        with self.db() as db:
            return self.read(db, SID, cookies.get(SID))
