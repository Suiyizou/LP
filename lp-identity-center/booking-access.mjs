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

// Native administrators can read other owners' orders and shared settings.
// Until the RP supports per-source administration, allow only personal pages
// for federated admins. A blocked navigation must not destroy a valid session.
export function sharedAdminAccess(path) {
 if(path==='/'||path==='/logout')return true;
 if(!/^\/(?:help|tasks|compare|api\/quotes)(?:\/|$)/.test(path))return false;
 return /^\/[a-zA-Z0-9._/-]+$/.test(path)&&!path.includes('//')&&!/(?:^|\/)\.{1,2}(?:\/|$)/.test(path);
}
