"""Confidential OIDC client, deliberately limited to the registered HTTPS endpoints."""
import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, quote_plus
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives.hashes import SHA256

SITE = "https://booking.logisticspluscn.com"
CALLBACK = SITE + "/sso/callback"
ISSUER = "https://www.logisticspluscn.com/identity"
CLIENT = "auto-booking"
NS = "logisticspluscn"


class Refused(Exception):
    def __init__(self, status):
        self.status = status


def require(condition, status=401):
    if not condition:
        raise Refused(status)


def encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def decode(value):
    require(isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9_-]+", value))
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def digest(value):
    return hashlib.sha256(value.encode("ascii")).digest()


def begin():
    tx = {k: secrets.token_urlsafe(32) for k in ("state", "nonce", "verifier")}
    return tx, ISSUER + "/auth?" + urlencode(dict(
        client_id=CLIENT, response_type="code", redirect_uri=CALLBACK,
        scope="openid email", state=tx["state"], nonce=tx["nonce"],
        code_challenge=encode(digest(tx["verifier"])), code_challenge_method="S256",
    ))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def remote(endpoint, *, bearer=None, form=None, secret=None):
    headers = {"Accept": "application/json"}
    if bearer:
        headers["Authorization"] = "Bearer " + bearer
    if secret:
        encoded = (CLIENT + ":" + quote_plus(secret)).encode("ascii")
        headers["Authorization"] = "Basic " + base64.b64encode(encoded).decode("ascii")
    data = urlencode(form).encode("ascii") if form else None
    request = Request(ISSUER + endpoint, data=data, headers=headers)
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=6) as response:
            require(response.status == 200, 503)
            body = json.loads(response.read(131073))
            require(isinstance(body, dict), 503)
            return body
    except HTTPError as e:
        e.close()
        raise Refused(e.code if e.code in (401, 403) else 401 if e.code == 400 else 503) from None
    except (OSError, ValueError):
        raise Refused(503) from None


def verify_id_token(raw, jwks, nonce, access, code):
    try:
        head, data, signature = raw.split(".")
        header = json.loads(decode(head))
        require(header["alg"] == "RS256" and not header.get("crit")
                and isinstance(header["kid"], str) and header["kid"])
        keys = [j for j in jwks["keys"] if j.get("kid") == header["kid"] and j["kty"] == "RSA"
                and j.get("use", "sig") == "sig" and j.get("alg", "RS256") == "RS256"]
        require(len(keys) == 1)
        exponent, modulus = (int.from_bytes(decode(keys[0][k]), "big") for k in ("e", "n"))
        require(2048 <= modulus.bit_length() <= 8192)
        key = rsa.RSAPublicNumbers(exponent, modulus).public_key()
        key.verify(decode(signature), (head + "." + data).encode("ascii"), padding.PKCS1v15(), SHA256())
        claims = json.loads(decode(data))
        now = int(time.time())
        require(claims["iss"] == ISSUER and claims["aud"] in (CLIENT, [CLIENT])
                and claims.get("azp", CLIENT) == CLIENT and claims["nonce"] == nonce)
        require(all(type(claims[k]) is int for k in ("iat", "exp"))
                and now - 600 <= claims["iat"] <= now + 30 and claims["exp"] > now
                and claims["iat"] < claims["exp"] and claims.get("nbf", 0) <= now + 30)
        for name, value in (("at_hash", access), ("c_hash", code)):
            if name in claims:
                require(hmac.compare_digest(claims[name], encode(digest(value)[:16])))
        require(isinstance(claims["sub"], str) and 0 < len(claims["sub"]) <= 255)
        return claims["sub"]
    except (KeyError, InvalidSignature, ValueError, TypeError, AttributeError, OverflowError):
        raise Refused(401) from None


def authority(token, subject):
    data = remote("/access/booking", bearer=token)
    role, owner, customer = (data.get(k) for k in ("role", "ownerKey", "customerId"))
    require(data.get("sub") == subject and data.get("namespace") == NS, 403)
    if role == "customer":
        require(isinstance(customer, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}", customer)
                and not customer.lower().startswith("staff-") and subject == "customer:" + customer
                and owner == NS + "_" + customer, 403)
    else:
        require(role in ("admin", "employee") and customer is None
                and re.fullmatch(r"internal:[1-9]\d{0,18}", subject, re.ASCII)
                and int(subject[9:]) < 2 ** 63, 403)
        require(owner == (NS + "_staff-" + subject[9:] if role == "employee" else None), 403)
    ttl = data.get("expiresIn")
    require(type(ttl) is int and ttl > 0)
    name = data.get("displayName")
    require(isinstance(name, str) and name.isprintable() and 0 < len(name) <= 200)
    username = data.get("username")
    require(isinstance(username, str) and username.isprintable() and 0 < len(username.strip()) <= 254, 403)
    # A grant allows entry. Booking separately resolves a native account.
    user = remote("/me", bearer=token)
    require(user.get("sub") == subject)
    require(user.get("role") == role, 403)
    email = user.get("email")
    require(isinstance(email, str) and 3 <= len(email) <= 254 and email.isprintable()
            and re.fullmatch(r"[^@\s<>]+@[^@\s<>]+", email), 403)
    profile = {"iss": ISSUER, "sub": subject, "username": username, "displayName": name,
               "role": role, "ownerKey": owner, "customerId": customer, "namespace": NS,
               "email": email, "email_verified": user.get("email_verified") is True}
    if "assignedCustomerIds" in data:
        ids = data["assignedCustomerIds"]
        require(isinstance(ids, list) and len(ids) <= 10000 and (not ids or role == "employee")
                and all(isinstance(x, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}", x)
                        and not x.lower().startswith("staff-") for x in ids), 403)
        profile["assignedCustomerIds"] = ids
    return [subject, role, owner, customer], profile, min(ttl, 21600)


def exchange(code, tx, secret):
    response = remote("/token", secret=secret, form=dict(
        grant_type="authorization_code", redirect_uri=CALLBACK,
        code_verifier=tx["verifier"], code=code,
    ))
    token = response.get("access_token")
    require(isinstance(token, str) and re.fullmatch(r"[a-zA-Z0-9._~+/=-]{1,4096}", token)
            and str(response.get("token_type")).lower() == "bearer"
            and type(response.get("expires_in")) is int and response["expires_in"] > 0)
    sub = verify_id_token(response.get("id_token"), remote("/jwks"), tx["nonce"], token, code)
    auth, profile, ttl = authority(token, sub)
    return {"token": token, "auth": auth, "issuer": ISSUER}, profile, min(response["expires_in"], ttl)

