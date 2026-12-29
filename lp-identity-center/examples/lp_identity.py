"""Booking developer example: read a verified LP identity. No login, binding or ACL changes."""
import hmac
from pathlib import Path

from starlette.responses import RedirectResponse
from booking_adapter import client
from booking_adapter.client import Refused, require
from booking_adapter.sessions import Store, FLOW

TX = "__Host-lp-info-tx"


class IdentityReader:
    """Use synchronous handlers or a worker thread. Use a separate private directory."""

    def __init__(self, private_directory: Path, client_secret: str):
        require(isinstance(client_secret, str) and len(client_secret) >= 32, 503)
        self.store = Store(private_directory, client_secret)
        self.secret = client_secret

    def _context(self, session_key):
        # Supply an opaque random key from the caller's server-side session, not a user ID.
        # Rotate it whenever that session changes account.
        require(isinstance(session_key, str) and len(session_key) >= 32)
        return hmac.digest(self.store.key, b"lp-info:" + session_key.encode(), "sha256").hex()

    def begin(self, request, session_key):
        require(request.method == "POST" and request.headers.get("origin") == client.SITE, 403)
        tx, url = client.begin()
        tx["context"] = self._context(session_key)
        flow = self.store.reset({FLOW: request.cookies.get(TX, "")}, tx)
        response = RedirectResponse(url, 303, headers={"Cache-Control": "no-store",
                                                        "Referrer-Policy": "no-referrer"})
        response.set_cookie(TX, flow, max_age=300, secure=True, httponly=True, samesite="lax", path="/")
        return response

    def complete(self, request, session_key):
        """Consume a single callback. Return the LP profile only to the server-side caller."""
        args = request.query_params
        require(request.method == "GET" and str(request.url).split("?", 1)[0] == client.CALLBACK, 400)
        require(len(args.getlist("state")) == 1 and args.getlist("iss") in ([], [client.ISSUER]), 400)
        cookies = {FLOW: request.cookies.get(TX, "")}
        tx = self.store.claim(cookies, args["state"])
        require(hmac.compare_digest(tx["context"], self._context(session_key)), 409)
        if "error" in args:
            raise Refused(403)
        require(len(args.getlist("code")) == 1 and 0 < len(args["code"]) <= 2048, 400)
        # exchange verifies ID token + nonce and checks BOTH resources with the same access token.
        _, profile, ttl = client.exchange(args["code"], tx, self.secret)
        with self.store.db() as db:
            db.execute("BEGIN IMMEDIATE")
            require(self.store.read(db, FLOW, cookies[FLOW]).get("claimed") is True, 409)
            self.store.clear(db, cookies)
        return {**profile, "expiresIn": ttl}

    @staticmethod
    def clear_transaction(response):
        response.delete_cookie(TX, secure=True, httponly=True, samesite="lax", path="/")
        response.headers.update({"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
        return response
