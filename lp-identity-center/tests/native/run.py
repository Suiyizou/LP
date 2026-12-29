"""Loopback-only integration test. Original Auto-booking renders every business page."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tarfile
import threading
import traceback

STATE = Path.cwd()
TRIAL = (STATE / "trial-mode").is_file()
PREVIEW = TRIAL and (STATE / "preview-nav").is_file()
DIRECT = TRIAL and (STATE / "direct-entry").is_file()
BUSINESS = DIRECT and (STATE / "role-mode").is_file()
PASSWORD_ONLY = (STATE / "password-only").is_file()
HERE = Path(__file__).resolve().parent
SITE = "https://127.0.0.1:19444"
ISSUER = "https://localhost:19443/identity"
REV = "775913079b6ae42033236e6dd923b3dada6c2b3d"
ARCHIVE = "e4b3ceccb2a10bc36dc429230a9b9783990f6d42c06402e0b2fb7a579d2d786a"
assert re.fullmatch(r"lp-identity-contract-[a-zA-Z0-9]{6}", STATE.name)
assert os.environ.get("LP_NATIVE_LAB") == "1" and not (STATE / ".env").exists()
assert re.fullmatch(r"postgresql\+psycopg://lp_native:[a-f0-9]{60}@127\.0\.0\.1:19483/lp_native", os.environ["DATABASE_URL"])
os.environ.update(BOOKING_ENABLED="false", PAYMENT_ENABLED="false", SECRET_KEY=secrets.token_hex(32),
                  BOOTSTRAP_PASSWORD=secrets.token_urlsafe(40), REDIS_URL="redis://127.0.0.1:1/0",
                  SSL_CERT_FILE=str(STATE / "localhost.crt"))


def original():
    evidence = Path("D:/AI/auto-booking-lp-sso-local-20261214/source-provenance")
    archive = evidence / "full-7759130.tar.gz"
    info = json.loads((evidence / "full-pull.json").read_text(encoding="utf-8"))
    assert info["head"] == info["headAfter"] == REV
    assert hashlib.sha256(archive.read_bytes()).hexdigest() == info["sha256"] == ARCHIVE
    source = STATE / "upstream"
    source.mkdir()
    hashes = {}
    with tarfile.open(archive) as tar:
        for member in tar:
            if member.isdir():
                continue
            target = (source / member.name).resolve()
            assert member.isfile() and target.is_relative_to(source)
            assert member.name not in hashes
            blob = tar.extractfile(member).read()
            hashes[member.name] = hashlib.sha256(blob).hexdigest()
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(blob)
    assert hashes == info["files"] and len(hashes) == 726
    if PASSWORD_ONLY:
        assert not DIRECT and not PREVIEW
        sys.path[:0] = [str(source), str(HERE)]
        return source, hashes
    if DIRECT:
        # The separate inquiry trial applies narrowly scoped overlays to a disposable extraction.
        package = HERE.parents[1] / "booking_adapter"
        subprocess.run(["git", "apply", "--whitespace=error", str(package / "auth.patch")],
                       cwd=source, check=True)
        changed = {name for name, digest in hashes.items()
                   if hashlib.sha256((source / name).read_bytes()).hexdigest() != digest}
        assert changed == {"app/security/auth.py"}
        if BUSINESS:
            for name in ("ownership.patch", "principal.patch", "ui.patch"):
                subprocess.run(["git", "apply", "--whitespace=error", str(package / name)], cwd=source, check=True)
            assert all(hashlib.sha256((source / n).read_bytes()).hexdigest() == digest for n,digest in hashes.items()
                       if "login" in n or n.startswith("app/booking/") or n.startswith("app/carriers/"))
        sys.path[:0] = [str(source), str(HERE.parents[1]), str(HERE)]
        return source, hashes
    # Only bring in the existing OIDC protocol client and its encrypted store.
    # No LP workspace templates or business routes are loaded.
    adapter = STATE / "adapter"
    adapter.mkdir()
    (adapter / "__init__.py").touch()
    bundle = HERE.parents[2] / "tmp/lp-roles-142-20261216/booking-v2"
    manifest = json.loads((bundle / "release.json").read_text(encoding="utf-8"))
    for name in ("client.py", "sessions.py"):
        src = bundle / "lp_booking_oidc" / name
        assert hashlib.sha256(src.read_bytes()).hexdigest() == manifest["contents"]["lp_booking_oidc/" + name]
        shutil.copyfile(src, adapter / name)
    sys.path[:0] = [str(source), str(STATE), str(HERE)]
    return source, hashes


SOURCE, HASHES = original()
import uvicorn
from sqlalchemy import inspect, text
from alembic import command
from alembic.config import Config
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, RedirectResponse, Response
from app.main import app as native
from app.db import engine, SessionLocal
from app.models import AppUser
from app.security.auth import COOKIE_NAME, issue_cookie, parse_cookie
from app.services.users import create_user
if PASSWORD_ONLY:
    pass  # The native login test does not import any LP adapter.
elif DIRECT:
    from booking_adapter import client
    from booking_adapter.client import require, Refused
else:
    from adapter import client
    from adapter.client import require, Refused
    from adapter.sessions import FLOW, SID, Store
from sample import seed_task

assert native.title == "Auto-booking" and Path(sys.modules["app.main"].__file__).resolve() == SOURCE/"app/main.py"
assert not inspect(engine).get_table_names()
cfg = Config()
cfg.set_main_option("script_location", str(SOURCE / "alembic"))
try:
    # Revision 035 needs carrier reference rows that a working installation
    # already has. Use only the upstream master list; never seed credentials.
    command.upgrade(cfg, "034")
    from app.models import Carrier
    from scripts.seed import CARRIERS
    with SessionLocal.begin() as db:
        for code, name, kind, enabled in CARRIERS:
            if db.get(Carrier, code) is None:
                db.add(Carrier(code=code, name_cn=name, auth_kind=kind, enabled=enabled))
    command.upgrade(cfg, "head")
except Exception as exc:
    original_error = getattr(exc, "orig", exc)
    print("MigrationError", type(original_error).__name__, str(original_error).splitlines()[0][:130], flush=True)
    raise
with engine.connect() as conn:
    revision = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
if not PASSWORD_ONLY:
    client.SITE, client.CALLBACK, client.ISSUER = SITE, SITE + "/sso/callback", ISSUER
    secret = (STATE / "booking.key").read_text(encoding="ascii").strip()
    if not DIRECT:
        sessions = Store(STATE / "client", secret)
# Fixed synthetic subjects in this fresh single-use database only. No fallback
# to an existing user, admin@local.com or a lookup by unverified email.
subjects = {"internal:101":"admin", "internal:102":"employee", "customer:firm-1":"customer"}
roles = {"admin":"admin", "employee":"user", "customer":"quote_only"}
if PREVIEW:
    from preview import install_identity_header, can_view, seed_preview
    install_identity_header()
bindings = {}
lock = threading.Lock()


def identity(record, cookies=None):
    sub, role, *_ = record["auth"]
    require(subjects.get(sub) == role and role in roles, 403)
    authority, info, _ = client.authority(record["token"], sub)
    require(authority == record["auth"] and info["role"] == role, 403)
    # The archived OIDC client predates the opt-in username field. Read it
    # from the issuer, never from a URL, display name, form or email address.
    grant = client.remote("/access/booking", bearer=record["token"])
    username = grant.get("username")
    require([grant.get(k) for k in ("sub","role","ownerKey","customerId")] == authority
            and grant.get("displayName") == info["name"] and isinstance(username, str)
            and username.isprintable() and 0 < len(username) <= 254, 403)
    email = info["email"]
    require(email and re.fullmatch(r"[a-zA-Z0-9_.+-]+@example\.org", email), 403)
    key = (ISSUER, sub)
    # Disposable read-only UI fixtures only. No real LP or booking account
    # is linked. The original role-mapping suite runs without PREVIEW.
    fixture_role = "user" if PREVIEW else roles[role]
    with lock, SessionLocal() as db:
        if key not in bindings:
            require(cookies is None, 403)
            require(db.scalar(select_user_id(email)) is None, 409)
            user = create_user(db, email=email, role=fixture_role, password=secrets.token_urlsafe(36),
                               user_id="LP local SSO")
            task_name = seed_task(db, user, roles[role])
            if PREVIEW:
                seed_preview(db, user, task_name)
            db.commit()
            bindings[key] = (user.id, task_name)
        user_id, task_name = bindings[key]
        user = db.get(AppUser, user_id)
        require(user and user.enabled and not user.deletion_requested and not user.platform_owner, 403)
        # Only the temporary account bound to this verified subject may change.
        # Never match, merge or take over another account by a supplied email.
        if TRIAL and cookies is None and user.role == fixture_role and user.email != email.lower():
            require(db.scalar(select_user_id(email)) is None, 409)
            user.username = user.email = email.lower()
            user.session_version += 1
            db.commit()
        require(user.username == user.email == email.lower() and user.role == fixture_role, 403)
        if cookies is None:
            return issue_cookie(user)
        require(parse_cookie(cookies.get(COOKIE_NAME)) == (user.id, user.username), 401)
        return {"sub":sub, "lpRole":role, "role":role, "username":username, "displayName":info["name"],
                "ownerKey":authority[2], "customerId":authority[3], "preview":PREVIEW,
                "email":email, "email_verified":info["email_verified"],
                "nativeId":user.id, "nativeUsername":user.username, "nativeEmail":user.email,
                "nativeRole":user.role, "sampleTask":task_name}


def select_user_id(email):
    from sqlalchemy import select
    return select(AppUser.id).where((AppUser.email == email.lower()) | (AppUser.username == email.lower()))


def sso(request):
    path, args, cookies = request.url.path, request.query_params, request.cookies
    require(request.method == "GET", 405)
    if path == "/sso/start":
        require(not args, 400)
        tx, url = client.begin()
        flow = sessions.reset(cookies, tx)
        res = RedirectResponse(url, 303)
        res.set_cookie(FLOW, flow, secure=True, httponly=True, samesite="lax", max_age=300)
        res.delete_cookie(SID, secure=True)
        res.delete_cookie(COOKIE_NAME, secure=True)
        return res
    if path == "/sso/callback":
        require(len(args.getlist("state")) == 1 and args.getlist("iss") in ([], [ISSUER]), 400)
        tx = sessions.claim(cookies, args["state"])
        if args.get("error") == "access_denied":
            sessions.reset(cookies)
            if TRIAL:
                return RedirectResponse(ISSUER + "/profile", 303)
            return Response("已取消授权", 403, media_type="text/plain")
        require(len(args.getlist("code")) == 1 and "error" not in args and 0 < len(args["code"]) <= 2048, 400)
        record, ttl = client.exchange(args["code"], tx, secret)
        native_cookie = identity(record)
        sid = sessions.finish(cookies, record, ttl)
        res = RedirectResponse("/", 303)
        for name, value in [(SID, sid), (COOKIE_NAME, native_cookie)]:
            res.set_cookie(name, value, max_age=ttl, secure=True, httponly=True, samesite="lax")
        res.delete_cookie(FLOW, secure=True)
        return res
    require(path == "/sso/session" and not args, 404)
    return JSONResponse(identity(sessions.session(cookies), cookies))


async def gateway(scope, receive, send):
    if scope["type"] != "http":
        return await native(scope, receive, send)
    req = Request(scope)
    path = req.url.path
    try:
        require(req.headers["host"] == "127.0.0.1:19444" and req.client.host == "127.0.0.1", 403)
        if path.startswith("/sso/"):
            response = await run_in_threadpool(sso, req)
        elif req.method == "GET" and (path.startswith("/static/") or path in {"/login", "/healthz"}):
            return await native(scope, receive, send)
        elif path == "/logout" and req.method == "POST":
            require(req.headers.get("origin") == SITE, 403)
            sessions.reset(req.cookies)
            response = RedirectResponse(ISSUER + "/switch" if TRIAL else "/login", 303)
            for name in (COOKIE_NAME, SID, FLOW):
                response.delete_cookie(name, secure=True)
        else:
            # Read-only local acceptance. The original LoginRequiredMiddleware
            # still verifies its own signed cookie, account version and role.
            require(req.method == "GET" and (can_view(path) if PREVIEW else
                    path in {"/", "/tasks", "/tasks/new", "/compare"}), 403)
            profile = await run_in_threadpool(identity, sessions.session(req.cookies), req.cookies)
            if PREVIEW:
                req.state.lp_profile = profile
            return await native(scope, receive, send)
    except Refused as exc:
        response = Response(status_code=exc.status)
        if TRIAL and "text/html" in req.headers.get("accept", ""):
            from starlette.responses import HTMLResponse
            title = {401:"登录已失效，请重新登录。", 409:"邮箱已被其他试用账号使用，请返回修改。"}.get(
                exc.status, "此操作未在本机试用中开放。")
            response = HTMLResponse('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
                '<title>本机试用</title><main style="font:16px/2 sans-serif;margin:10vh auto;max-width:34em">'
                '<h2>'+title+'</h2><a href="'+ISSUER+'/profile">返回个人信息</a></main></html>',exc.status)
    except Exception as exc:
        # Keep authorization codes, credentials and SQL parameters out of logs.
        frame = traceback.extract_tb(exc.__traceback__)[-1]
        print(type(exc).__name__, Path(frame.filename).name, frame.lineno, flush=True)
        response = Response(status_code=500)
    response.headers.update({"Cache-Control":"no-store","Referrer-Policy":"no-referrer"})
    await response(scope, receive, send)


if __name__ == "__main__":
    if PASSWORD_ONLY:
        assert not any(name in sys.modules for name in ("adapter","booking_adapter","lp_booking_oidc"))
        assert all(hashlib.sha256((SOURCE / name).read_bytes()).hexdigest() == value
                   for name, value in HASHES.items())
        gateway = native
    elif DIRECT:
        from direct import make_app
        gateway = make_app(native, STATE, secret)
    (STATE/"verified.json").write_text(json.dumps({"commit":REV,"archiveSha256":ARCHIVE,
        "verifiedFiles":len(HASHES), "version":native.version, "app":native.title,"schema":revision,
        "directAdapter":DIRECT, "nativeUiUnchanged":(DIRECT and not BUSINESS) or PASSWORD_ONLY,
        "business":BUSINESS,
        "unmodifiedNative":PASSWORD_ONLY,
        "dashboardSha256":HASHES["app/templates/dashboard.html"],"baseSha256":HASHES["app/templates/base.html"]}))
    uvicorn.run(gateway, host="127.0.0.1", port=19444, proxy_headers=False,
                ssl_certfile="localhost.crt", ssl_keyfile="localhost.key", access_log=False, log_level="error")
