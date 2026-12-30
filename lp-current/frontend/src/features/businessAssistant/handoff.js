import { draftKey } from "../../services/identityCenter";
// Only copy the rows used by the UI. Never put references or customer identities in the URL.
let batch;
export function stageTickets(selected) {
  batch={ key:draftKey("chat"), time:Date.now(), rows:selected.map(({shipmentId,referenceNo,carrier,forwarderJobNumber,trackingStatus,portOfLoading,portOfDischarge})=>({shipmentId,referenceNo,carrier,forwarderJobNumber,trackingStatus,portOfLoading,portOfDischarge})) };
}
export function takeTickets(){
  const saved=batch;
  batch=null;
  return saved && Date.now()-saved.time<60000 && saved.key===draftKey("chat") ? saved.rows : [];
}
