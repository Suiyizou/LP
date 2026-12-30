// The pilot uses an operator-owned allowlist, read on every authorized request.
// Both the source-local subject and the current directory record must match.
export function drewesAccess(user,grant) {
 const allow=grant?.enabled===true && user?.source==='drewes' &&
  user.kind==='internal' && user.role==='admin' && user.session?.user?.status==='ACTIVE' &&
  user.session.user.role==='ADMIN' && user.session.user.username===grant.username &&
  Number.isSafeInteger(user.session.user.id) && user.session.user.id>0 &&
  user.directorySubject==='internal:'+user.session.user.id && grant.subject===user.directorySubject &&
  Number.isSafeInteger(grant.revision) && grant.revision>0;
 if(!allow)throw Object.assign(new Error('Drewes access not granted'),{status:403});
 return {permissions:['schedules','forecast','tracking','packing','rail','business','booking'],revision:grant.revision};
}

// Administrators of both LP and Drewes are trusted to use the Booking
// administrator permissions, including orders and shared management pages.
// The route-level restriction introduced for the initial Drewes pilot is
// intentionally disabled; invalid paths are still rejected by the gateway.
export function sharedAdminAccess(path) {
 return typeof path==='string' && path.startsWith('/') && !path.startsWith('//') &&
  !/[\\\r\n]/.test(path) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(path);
}
