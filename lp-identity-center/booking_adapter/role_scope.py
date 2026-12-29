"""LP-authorized manual inquiries in the existing Booking app. Opt in at configuration time."""
import hashlib
import hmac
import re

from sqlalchemy import event, text
from starlette.requests import Request

from app.db import SessionLocal
from app.models import QuoteTask
from app.security.ownership import current_principal
from . import client
from .client import require, Refused
from .sessions import SID

READ = re.compile(r"/(?:tasks/(?:[0-9]{1,18}|new|carrier-availability|fx-check)|compare/[0-9]{1,18}(?:/poll|/quote/[0-9]{1,18}/(?:sailings|sailing/[0-9]{1,18}/fees))?|help(?:/[\w./-]*)?)")
WRITE = re.compile(r"/(?:tasks/create|tasks/([0-9]{1,18})/quote|compare/([0-9]{1,18})/(?:refresh|refresh-unpriced|refresh/[A-Za-z]+))")
CREATE_FIELDS = frozenset({
    'submission_token', 'name', 'origin_locode', 'dest_locode', 'container_code', 'container_codes',
    'container_qty', 'container_weights_kg', 'etd_from', 'etd_to', 'carriers', 'lp_view_key'
})


@event.listens_for(QuoteTask, 'after_insert')
def mark_origin(mapper, conn, task):
    principal = current_principal()
    if principal is None or principal.lp_quote_owner_ids is None:
        return
    require(principal.id == task.owner_user_id and principal.lp_quote_owner_ids == (principal.id,), 403)
    # Write the attribution in the same transaction as Booking's native form.
    result = conn.execute(text("""
        INSERT INTO lp_booking_task (task_id, native_id, issuer, subject)
        SELECT :task_id, native_id, issuer, subject FROM lp_booking_binding
         WHERE native_id=:uid AND issuer=:issuer AND namespace=:ns AND enabled
           AND subject=:subject AND lp_role=:role AND owner_key IS NOT DISTINCT FROM :owner
    """), dict(task_id=task.id, uid=task.owner_user_id, issuer=client.ISSUER, ns=client.NS,
               subject=principal.lp_subject, role=principal.lp_role, owner=principal.lp_owner_key))
    require(result.rowcount == 1, 403)


def owners(db, profile, uid):
    """Do not widen to other origins, even when a person also owns native tasks."""
    allowed = {uid: profile['displayName']}
    if profile['role'] == 'customer':
        return allowed
    assigned = set(profile.get('assignedCustomerIds', ()))
    if profile['role'] == 'employee' and not assigned:
        return allowed
    for row in db.execute(text("""
        SELECT b.native_id,b.lp_role,b.customer_id,b.owner_key,b.subject,b.display_name
        FROM lp_booking_binding b JOIN app_user u ON u.id=b.native_id
        WHERE b.issuer=:iss AND b.namespace=:ns AND b.enabled AND u.enabled
          AND NOT u.deletion_requested AND u.platform_owner IS NULL AND b.native_id<>:me
          AND ((b.lp_role='customer' AND u.role='quote_only') OR (b.lp_role='employee' AND u.role='user'))
    """),dict(iss=profile['iss'],ns=profile['namespace'],me=uid)):
        if row.lp_role == 'customer':
            if (not row.customer_id or row.customer_id.lower().startswith('staff-')
                    or row.subject != 'customer:'+row.customer_id
                    or row.owner_key != client.NS+'_'+row.customer_id):
                continue
            if profile['role'] != 'admin' and row.customer_id not in assigned:
                continue
        elif (profile['role'] != 'admin' or not re.fullmatch(r'internal:[1-9][0-9]{0,18}',row.subject)
              or row.owner_key != client.NS+'_staff-'+row.subject[9:]):
            continue
        allowed[row.native_id] = row.display_name or ('客户' if row.lp_role=='customer' else '员工')
    return allowed


def view_key(session):
    return hashlib.sha256(('booking-view-v1:'+session).encode('utf-8')).hexdigest()


class QuotePolicy:
    def __init__(self, *, simulation=False):
        self.simulation = simulation

    @staticmethod
    def quote_action(path):
        return WRITE.fullmatch(path)

    @staticmethod
    async def prepare_form(scope, receive, active):
        req = Request(scope, receive)
        media = req.headers.get('content-type','').split(';')[0].strip().lower()
        header = req.headers.get("x-lp-booking-view")
        if not active and header:
            raise Refused(409)
        if not active and media != 'application/x-www-form-urlencoded':
            return req, receive
        require(media in ('', 'application/x-www-form-urlencoded'), 403)
        data = bytearray()
        async for chunk in req.stream():
            data.extend(chunk)
            require(len(data) <= 65536, 413)
        payload = bytes(data)
        def replay():
            delivered = False
            async def read():
                nonlocal delivered
                if delivered:
                    return await receive()
                delivered = True
                return {'type': 'http.request', 'body': payload, 'more_body': False}
            return read
        form = await Request(scope, replay()).form()
        if not active:
            require('lp_view_key' not in form,409)
        else:
            require(req.headers.get('origin') == client.SITE,403)
            if req.query_params:
                require(req.url.path.startswith('/compare/') and len(req.query_params.multi_items()) == 1
                        and re.fullmatch(r'[A-Z0-9]{2,10}',req.query_params.get('sort_box','')),403)
            values = form.getlist('lp_view_key') + req.headers.getlist('x-lp-booking-view')
            require(SID in req.cookies and values and all(
                re.fullmatch(r'[0-9a-f]{64}',v) and hmac.compare_digest(v,view_key(req.cookies[SID]))
                for v in values),409)
            allowed = CREATE_FIELDS if req.url.path == '/tasks/create' else {'lp_view_key'}
            require(set(form).issubset(allowed),403)
            require(all(len(form.getlist(k)) == 1 for k in set(form)-{'container_codes','carriers'}),400)
        return req, replay()

    @staticmethod
    def check_route(req):
        path = req.url.path
        require((req.method=='GET' and (path in ('/','/tasks','/compare') or READ.fullmatch(path)))
                or (req.method=='POST' and WRITE.fullmatch(path)),403)

    def authorize(self, req, binding, profile):
        uid = binding[0]
        key = view_key(req.cookies[SID])
        header = req.headers.get('x-lp-booking-view')
        require(header is None or (re.fullmatch(r'[0-9a-f]{64}',header) and hmac.compare_digest(header,key)),409)
        path = req.url.path
        read = req.method=='GET' and path not in ('/tasks/fx-check','/tasks/new','/tasks/carrier-availability')
        with SessionLocal() as db:
            labels = owners(db,profile,uid) if read else {uid:profile['displayName']}
            match = re.match(r'^/(?:tasks|compare)/([0-9]{1,18})(?:/|$)',path)
            if match:
                actor = db.scalar(text("""
                    SELECT t.owner_user_id FROM quote_task t
                    JOIN lp_booking_task x ON x.task_id=t.id AND x.native_id=t.owner_user_id
                    WHERE t.id=:tid AND x.issuer=:iss
                """),dict(tid=int(match[1]),iss=profile['iss']))
                require(actor in labels,404 if read else 403)
        req.scope['booking.lp_owners'] = tuple(labels)
        req.state.lp_scope_version = hashlib.sha256(
            ','.join(str(n) for n in sorted(labels)).encode('ascii')).hexdigest()
        req.state.lp_owner_labels = labels
        req.state.lp_view_key = key
        req.state.lp_simulation = self.simulation
