"""Local OIDC test receiver. No Auto-booking code or database. No non-loopback networking."""
import os
from pathlib import Path
import re
import secrets
import sys

import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from starlette.routing import Route

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root / "examples"), str(root)]
from lp_identity import IdentityReader, Refused, client, require

state = Path.cwd()
assert os.environ["LP_RECEIVER_ONLY"] == "1" and re.fullmatch(r"lp-identity-contract-\w{6}", state.name)
os.environ["SSL_CERT_FILE"] = str(state/"localhost.crt")
client.SITE = "https://127.0.0.1:19444"
client.CALLBACK = client.SITE + "/sso/callback"
client.ISSUER = "https://localhost:19443/identity"
reader = IdentityReader(state/"receiver", (state/"booking.key").read_text(encoding="ascii").strip())
key = "__Host-lp-lab-session"
proofs = {}


def form(request: Request):
    res = HTMLResponse('<meta charset="utf-8"><form action="/lp/read" method="post"><button>读取 LP 身份</button></form>')
    res.set_cookie(key, secrets.token_urlsafe(40), secure=True, httponly=True, samesite="lax")
    return res


def start(request: Request):
    return reader.begin(request, request.cookies.get(key))


def callback(request: Request):
    try:
        session = request.cookies.get(key)
        info = reader.complete(request, session)
        # Replay the same request object, including the original transaction cookie.
        try:
            reader.complete(request, session)
        except Refused as exc:
            require(exc.status in (401, 409), 500)
        else:
            return Response(status_code=500)
        proofs[session] = info
        res = RedirectResponse("/proof", 303)
    except Refused as exc:
        res = HTMLResponse("<p>Identity unavailable</p>", status_code=exc.status)
    return reader.clear_transaction(res)


def proof(request: Request):
    # Only the browser test's synthetic identities are returned here.
    p = proofs.pop(request.cookies.get(key), None)
    if not p or not p["email"].endswith("@example.org"):
        return Response(status_code=401)
    return JSONResponse(p, headers={"Cache-Control": "no-store"})


app = Starlette(routes=[Route("/", form), Route("/lp/read", start, methods=["POST"]),
                        Route("/sso/callback", callback), Route("/proof", proof)])
if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=19444, proxy_headers=False, access_log=False,
                ssl_certfile="localhost.crt", ssl_keyfile="localhost.key", log_level="error")
