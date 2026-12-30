import { canManageCustomers, ChangeError } from "./copilotChange.js";

// Same fields as useCustomerForms / CustomerFormDialog. Keep the secret out of the review.
export function reviewClient(fields, secret) {
  const profile = {
    displayName: fields.displayName.trim(),
    username: fields.username.trim(),
    clientCode: fields.userCode.trim().toUpperCase(),
    partyRole: fields.partyRole,
    contactEmail: fields.contactEmail.trim(),
    remark: fields.remark.trim()
  };
  if (profile.displayName.length < 1 || profile.displayName.length > 80) throw new ChangeError("badName");
  if (profile.username.length < 1 || profile.username.length > 64 || /[\u0000-\u001f\u007f\u2028\u2029]/.test(profile.username)) throw new ChangeError("badUsername");
  if (!/^[A-Za-z0-9._-]{6,10}$/.test(fields.userCode.trim())) throw new ChangeError("badCode");
  if (!["SHIPPER","CONSIGNEE"].includes(profile.partyRole)) throw new ChangeError("badRole");
  if (profile.contactEmail && (profile.contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail)))
    throw new ChangeError("badEmail");
  if (fields.remark.length > 500) throw new ChangeError("badRemark");
  if (typeof secret !== "string" || secret.length < 6 || secret.length > 128 || !/\S/.test(secret)) throw new ChangeError("badPassword");
  if (Object.values(profile).some(v=>v.includes(secret))) throw new ChangeError("exposed");
  return profile;
}

const inFlight = new Set();
export async function createOneClient({ current, checked, fields, secret, preview, job, send, read }) {
  const owner=current();
  if (!checked || job.cancelled || !canManageCustomers(owner)) throw new ChangeError("denied");
  const profile = reviewClient(fields, secret);
  if (JSON.stringify(profile) !== JSON.stringify(preview)) throw new ChangeError("changed");
  const keys = ["login:"+profile.username.toLowerCase(), "code:"+profile.clientCode];
  if (job.creatingClient || job.newClientReceipt || job.creationUnknown || keys.some(k=>inFlight.has(k)))
    throw new ChangeError("busy");
  job.creatingClient = true;
  keys.forEach(k=>inFlight.add(k));
  const body = { ...profile, password:secret };
  let acknowledged=false;
  try {
    const result = await send(body);
    acknowledged=true;
    body.password="";
    const client = result?.customer || result;
    if (!client?.id || client.status !== "ACTIVE" || client.partyRole !== profile.partyRole ||
      client.username !== profile.username || client.displayName !== profile.displayName ||
      client.clientCode !== profile.clientCode) throw new ChangeError("unknown");
    const active=()=>current()?.version===owner.version && current()?.subject===owner.subject && !job.cancelled;
    if (!active()) throw new ChangeError("unknown");
    const saved=await read(client.id);
    if (!active() || saved?.id!==client.id || saved.status!=="ACTIVE" ||
        (owner.role!=="ADMIN" && Number(saved.responsibleAgentId)!==Number(owner.session.user.id)) ||
        Object.keys(profile).some(field=>(saved[field]??"")!==profile[field]))
      throw new ChangeError("unknown");
    job.newClientReceipt = { displayName:saved.displayName, username:saved.username };
  } catch (e) {
    // No automatic retry after a network error or ambiguous acknowledgement.
    if (acknowledged || ![400,401,403,409,422].includes(e?.status)) job.creationUnknown = true;
    throw e;
  } finally {
    body.password = "";
    delete job.creatingClient;
    keys.forEach(k=>inFlight.delete(k));
  }
}

