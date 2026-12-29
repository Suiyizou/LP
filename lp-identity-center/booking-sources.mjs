// A single OIDC issuer for two distinct, trusted directories. The source is
// selected by the registered portal client, never by a username or form field.
import {createHash} from 'node:crypto';

const roles = new Map([['admin','管理员'],['employee','员工'],['customer','客户']]);
function requireValid(ok) {
  if (!ok) throw Object.assign(new Error('Incompatible booking identity'), {status:403});
}

// LP's existing issuer, subject and Booking owner keys must not change.
// Reserve a numeric range above Number.MAX_SAFE_INTEGER for Drewes internal
// accounts. Work in BigInt, never send these IDs through a JSON number.
export function federate(user, source) {
  requireValid(source === 'lp' || source === 'drewes');
  const external = source === 'drewes';
  const isCustomer = user.kind === 'customer';
  const raw = isCustomer ? user.session.customer.id : user.session.user.id;
  requireValid(user.subject === user.kind + ':' + raw);
  let id;
  if (isCustomer) {
    requireValid(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(raw));
    // Never let an LP customer alias a reserved subject, even on case-insensitive stores.
    requireValid(external || !/^(?:dws-[0-9a-f]{64}|staff-[0-9]+)$/i.test(raw));
    id = external ? 'dws-' + createHash('sha256').update(raw).digest('hex') : raw;
  } else {
    requireValid(user.kind === 'internal' && Number.isSafeInteger(raw) && raw > 0);
    id = external ? String(8000000000000000000n + BigInt(raw)) : String(raw);
  }
  return {...user, source, directorySubject:user.subject, subject:user.kind + ':' + id,
    customerId:isCustomer ? id : null};
}

export function ownerFor(user) {
  if (user.role === 'customer') return user.namespace + '_' + user.customerId;
  if (user.role === 'employee') return user.namespace + '_staff-' + user.subject.slice('internal:'.length);
  return null;
}

export function bookingName(user) {
  requireValid(roles.has(user.role) && ['lp','drewes'].includes(user.source));
  const prefix = user.source === 'lp' ? 'LP' : 'Drewes';
  const name = prefix + ' · ' + user.displayName + '（' + roles.get(user.role) + '）';
  requireValid([...name].length <= 200 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(name));
  return name;
}
