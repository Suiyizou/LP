"""Booking-side OIDC entry. Wrap the original ASGI app *instead of* the old SSO workspace."""
import re
from html import escape
from urllib.parse import urlsplit

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import HTMLResponse, RedirectResponse, Response

from app.db import SessionLocal
from app.models import AppUser
from app.security.auth import COOKIE_NAME
from . import client
from .bindings import lookup as lookup_binding
from .client import Refused, require
from .sessions import FLOW, SID, Store


def sign_in_error(request, status, message):
    # The callback query may contain a code. Never echo it or send a referrer.
    if "text/html" not in request.headers.get("accept", ""):
        return Response(message, status, media_type="text/plain")
    back = escape(client.ISSUER.rsplit("/", 1)[0] + "/workbenches", quote=True)
    return HTMLResponse(f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>订舱登录提示</title><link href="/static/css/app.css" rel="stylesheet">
      <main style="width:min(90%,480px);margin:16vh auto"><section class="panel">
      <h2>未进入订舱平台</h2><p>{escape(message)}</p>
      <a class="btn btn-primary" href="{back}">返回 LP 工作台</a>
      <a class="btn" href="/login">使用订舱账号登录</a>
      </section></main></html>""", status_code=status, headers={
        "Content-Security-Policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    })


class BookingEntry:
    # Read-only acceptance until Booking supplies its own action and tenancy policy.
    READ_PATHS = frozenset({"/", "/tasks", "/tasks/new", "/compare", "/help"})

    def __init__(self, app, directory, secret, lookup=lookup_binding, *, policy=None):
        self.policy = policy
        self.app, self.lookup, self.secret = app, lookup, secret
        require(isinstance(secret, str) and len(secret) >= 32 and callable(lookup), 503)
        self.sessions = Store(directory, secret)
        self.host = urlsplit(client.SITE).netloc

    def binding(self, profile):
        # Booking owns this lookup. Never create a user or search by email on login.
        with SessionLocal() as db:
            user_id = self.lookup(db, profile["iss"], profile["sub"], profile["role"],
                                  profile["namespace"], profile["ownerKey"], profile["customerId"])
            require(type(user_id) is int and user_id > 0, 403)
            user = db.get(AppUser, user_id)
            # LP administrators have no implicit global Booking privileges.
            allowed_role = {"customer": "quote_only", "employee": "user", "admin": "user"}.get(profile["role"])
            require(user and user.enabled and not user.deletion_requested
                    and not user.platform_owner and allowed_role and user.role == allowed_role, 403)
            return [user.id, user.username, user.session_version, user.role]

    def current(self, cookies):
        require(COOKIE_NAME not in cookies and FLOW not in cookies, 409)
        record = self.sessions.session(cookies)
        require(record.get("issuer") == client.ISSUER and "binding" in record)
        auth, profile, _ = client.authority(record["token"], record["auth"][0])
        require(auth == record["auth"] and self.binding(profile) == record["binding"], 403)
        return profile, record["binding"]

    def protocol(self, request):
        path, args, cookies = request.url.path, request.query_params, request.cookies
        require(request.method == "GET", 405)
        if path == "/sso/start":
            require(not args, 400)
            tx, location = client.begin()
            flow = self.sessions.reset(cookies, tx)
            response = RedirectResponse(location, 303)
            response.set_cookie(FLOW, flow, max_age=300, secure=True, httponly=True, samesite="lax")
            response.delete_cookie(SID, secure=True)
            response.delete_cookie(COOKIE_NAME, secure=True)
            return response
        require(path == "/sso/callback", 404)
        require(COOKIE_NAME not in cookies and SID not in cookies, 409)
        require(len(args.getlist("state")) == 1 and args.getlist("iss") in ([], [client.ISSUER]), 400)
        tx = self.sessions.claim(cookies, args["state"])
        request.state.lp_claimed = True
        if "error" in args:
            self.sessions.reset(cookies)
            response = sign_in_error(request, 403, "已取消订舱登录。")
            response.delete_cookie(FLOW, secure=True)
            return response
        require(len(args.getlist("code")) == 1 and 0 < len(args["code"]) <= 2048, 400)
        record, profile, ttl = client.exchange(args["code"], tx, self.secret)
        record["binding"] = self.binding(profile)
        sid = self.sessions.finish(cookies, record, ttl)
        response = RedirectResponse("/", 303)
        response.set_cookie(SID, sid, max_age=ttl, secure=True, httponly=True, samesite="lax")
        response.delete_cookie(FLOW, secure=True)
        return response

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        req = Request(scope)
        path, cookies = scope["path"], req.cookies
        sso = path == "/sso" or path.startswith("/sso/")
        if req.headers.get("host", "").lower() != self.host:
            if sso:
                return await Response(status_code=404)(scope, receive, send)
            return await self.app(scope, receive, send)
        active = SID in cookies or FLOW in cookies
        if self.policy and (not active or FLOW in cookies) and "x-lp-booking-view" in req.headers:
            return await Response(status_code=409, headers={"Cache-Control":"no-store"})(scope, receive, send)
        if self.policy and not sso and req.method == "POST" and self.policy.quote_action(path):
            try:
                req, receive = await self.policy.prepare_form(scope, receive, active)
            except Refused as exc:
                return await sign_in_error(req, exc.status, "操作已失效，请从当前账号重新打开询价页面。")(scope, receive, send)
        if not sso and not active:
            return await self.app(scope, receive, send)
        if req.method == "GET" and (path.startswith("/static/") or path in ("/login", "/healthz")):
            return await self.app(scope, receive, send)

        async def uncached(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                # Preserve Origin on native same-origin form POSTs. Never refer a callback URL.
                policy = "same-origin" if self.policy and not sso else "no-referrer"
                headers.update({"Cache-Control": "private, no-store", "Referrer-Policy": policy})
                if clear_lp:
                    for name in (SID, FLOW):
                        headers.append("set-cookie", f"{name}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax")
            await send(message)

        response = None
        clear_lp = False
        try:
            require(scope["scheme"] == "https", 403)
            if sso:
                response = await run_in_threadpool(self.protocol, req)
            elif path in ("/logout", "/login") and req.method == "POST":
                require(req.headers.get("origin") == client.SITE, 403)
                await run_in_threadpool(self.sessions.reset, cookies)
                clear_lp = True
                if path == "/logout":
                    response = RedirectResponse("/login", 303)
                    response.delete_cookie(COOKIE_NAME, secure=True)
                # POST /login goes to Booking's own password handler.
            else:
                if self.policy:
                    self.policy.check_route(req)
                else:
                    require(req.method == "GET" and (path in self.READ_PATHS or path.startswith("/help/")
                            or re.fullmatch(r"/(?:tasks|compare)/[0-9]{1,18}", path)), 403)
                try:
                    profile, binding = await run_in_threadpool(self.current, cookies)
                except Refused as exc:
                    if exc.status in (401, 403):
                        await run_in_threadpool(self.sessions.reset, cookies)
                        clear_lp = True
                    raise
                scope["booking.lp_binding"] = binding
                req.state.lp_identity = profile
                if self.policy:
                    await run_in_threadpool(self.policy.authorize, req, binding, profile)
                    if req.method == "GET" and req.headers.get("x-lp-restore") == "1":
                        require("x-lp-booking-view" in req.headers, 409)
                        response = Response(status_code=204, headers={
                            "X-LP-Scope": req.state.lp_scope_version,
                        })
        except Exception as exc:
            if getattr(req.state, "lp_claimed", False):
                # Only consume a validated transaction. An unrelated stale callback
                # must never clear a working session or another login in progress.
                clear_lp = True
                try:
                    await run_in_threadpool(self.sessions.reset, cookies)
                except Exception:
                    # A claimed transaction cannot be reused and expires within 60s.
                    return await sign_in_error(req, 503, "登录服务暂时不可用，请稍后再试。")(scope, receive, uncached)
            status = exc.status if isinstance(exc, Refused) else 503
            message = {
                401: "登录已失效，请从 LP 工作台重新进入订舱。",
                403: "当前账号未获此项授权。请联系订舱管理员核对账号关联和访问范围。",
                409: "登录账号已切换，请从 LP 工作台重新进入订舱。",
                503: "登录服务暂时不可用，请稍后再试。",
            }.get(status, "请求无效。")
            response = sign_in_error(req, status, message)
        if response is not None:
            return await response(scope, receive, uncached)
        return await self.app(scope, receive, uncached)
