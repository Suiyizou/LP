export const MAX_SHIPMENT_ASSIGNMENT = 500;

// A draft request preserves an existing publication. Older APIs omit final counts.
export function shipmentAssignmentNotice(result, requested, publish) {
  const visible = result?.visibleCount;
  const drafts = result?.draftCount;
  if (Number.isInteger(visible) && Number.isInteger(drafts) &&
      visible >= 0 && drafts >= 0 && visible + drafts === requested) {
    if (!drafts) return ["assignedVisible", { count: visible }];
    if (!visible) return ["assignedDraft", { count: drafts }];
    return ["assignedMixed", { visible, drafts }];
  }
  if (publish) return ["assignedVisible", { count: requested }];
  if (result?.alreadyAssigned === 0) return ["assignedDraft", { count: requested }];
  return ["assignedPreserved", { count: requested }];
}

// Collect a concrete, bounded selection for the confirmation dialog. Never assign
// a partially fetched result if a page fails or the scope changes during paging.
export async function collectShipmentAssignment(fetchPage, filters = {}) {
  const shipments = new Map();
  let expectedTotal = null;
  for (let page = 1; page <= Math.ceil(MAX_SHIPMENT_ASSIGNMENT / 100); page += 1) {
    const response = await fetchPage({ ...filters, page, pageSize: 100 });
    const total = Number(response?.total);
    if (!Number.isInteger(total) || total < 0) throw new Error("ASSIGNMENT_SCOPE_CHANGED");
    if (total > MAX_SHIPMENT_ASSIGNMENT) throw new Error("ASSIGNMENT_LIMIT");
    if (expectedTotal !== null && total !== expectedTotal) throw new Error("ASSIGNMENT_SCOPE_CHANGED");
    expectedTotal = total;
    for (const item of response?.items || []) {
      if (item?.shipmentId) shipments.set(item.shipmentId, item);
    }
    if (shipments.size === expectedTotal) return [...shipments.values()];
    if (!response?.items?.length || page * 100 >= total) break;
  }
  throw new Error("ASSIGNMENT_SCOPE_CHANGED");
}
