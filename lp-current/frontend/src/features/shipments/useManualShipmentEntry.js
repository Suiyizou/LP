import { computed, onScopeDispose, ref, unref, watch } from "vue";
import { supportsShipmentReference } from "../../services/trackingCarriers.js";
import {
  buildManualShipmentImportResultWorkbook,
  buildManualShipmentImportTemplate,
  parseManualShipmentImportWorkbook
} from "../../services/manualShipmentExcelImport.js";
import {
  buildManualShipmentPayload,
  createManualShipmentEntryModel,
  shipmentImportIdentity
} from "./manualShipmentEntryModel.js";

const clone = (value) => JSON.parse(JSON.stringify(value));
const emptyPreview = (globalErrors = []) => ({
  rows: [],
  items: [],
  globalErrors,
  total: 0,
  valid: 0,
  invalid: 0,
  warningCount: 0
});
const emptyProgress = () => ({ total: 0, done: 0, succeeded: 0, failed: 0, skipped: 0 });

/** Owns manual entry and workbook sessions. Disposal stops queued writes, not submitted writes. */
export function useManualShipmentEntry({
  canManage,
  selectedCustomerId,
  assignableCustomers,
  shipmentPage,
  loadAvailableShipments,
  createBusinessShipment,
  inspectBusinessShipmentImportConflicts,
  fetchCustomerTransferAgents,
  transferBusinessCustomers,
  loadXlsxModule,
  waitForNextPaint = async () => {},
  t,
  showSuccess,
  showError,
  markApiErrorHandled = () => {},
  confirm,
  ownerIdentity = ref(""),
  entryWriteBusy = ref(false)
}) {
  const model = createManualShipmentEntryModel(t);
  watch(() => model.shipmentCreateForm.carrier, (carrier) => {
    if (!supportsShipmentReference(carrier, model.shipmentCreateForm.referenceType))
      model.shipmentCreateForm.referenceType = "BOOKING";
  }, { flush: "sync" });
  const shipmentCreateDialogOpen = ref(false);
  const shipmentCreateCustomerId = ref("");
  const shipmentCreateOverseaAgentId = ref("");
  const shipmentCreatePublishToCustomer = ref(true);
  const creatingShipment = ref(false);
  const shipmentExcelImportDialogOpen = ref(false);
  const shipmentExcelCustomerId = ref("");
  const shipmentExcelDefaultCustomerId = ref("");
  const shipmentExcelAssignAgentId = ref("");
  const shipmentExcelPublishToCustomer = ref(true);
  const transferAgents = ref([]);
  const loadingTransferAgents = ref(false);
  const shipmentExcelImportFileInput = ref(null);
  const shipmentExcelImportFileName = ref("");
  const shipmentExcelImportDropzoneActive = ref(false);
  const shipmentExcelImportParsing = ref(false);
  const shipmentExcelImporting = ref(false);
  const shipmentExcelImportPreview = ref(emptyPreview());
  const shipmentExcelImportResults = ref([]);
  const shipmentExcelImportProgress = ref(emptyProgress());
  const shipmentExcelExporting = ref(false);
  let disposed = false,
    manualSession = 0,
    excelSession = 0,
    parseVersion = 0,
    exportVersion = 0;
  let manualRevision = 0;
  const allowed = () => !disposed && canManage.value;
  const idle = () => allowed() && !entryWriteBusy.value;
  const customerOptions = () => {
    const value = unref(assignableCustomers);
    return Array.isArray(value) ? value : Array.isArray(value?.value) ? value.value : [];
  };
  const customerById = (id) =>
    id == null || id === "" ? null : customerOptions().find((c) => String(c.id) === String(id)) || null;
  const activeTransferAgents = computed(() =>
    (Array.isArray(transferAgents.value) ? transferAgents.value : []).filter(
      (agent) => agent && agent.status === "ACTIVE"
    )
  );
  const normalizeCodeValue = (value) => String(value || "").trim().toLowerCase();
  const roleLabel = (role) => {
    const key = {
      SHIPPER: "customers.roleShipper",
      CONSIGNEE: "customers.roleConsignee",
      AGENT: "customers.roleAgent",
      OVERSEA_AGENT: "customers.roleOverseaAgent"
    }[String(role || "").toUpperCase()];
    return key ? t(key) : role || "";
  };
  const customerAgentDisplay = (customer) =>
    customer?.overseaAgentDisplayName || customer?.overseaAgentUsername || "";
  function matchCustomerByCode(code) {
    const value = normalizeCodeValue(code);
    if (!value) return { status: "empty" };
    let matches = customerOptions().filter(
      (customer) => normalizeCodeValue(customer.clientCode) === value
    );
    if (!matches.length)
      matches = customerOptions().filter(
        (customer) => normalizeCodeValue(customer.username) === value
      );
    if (matches.length === 1) return { status: "matched", customer: matches[0] };
    if (matches.length > 1) return { status: "ambiguous", matches };
    return { status: "unmatched" };
  }
  async function loadTransferAgentsForEntry() {
    if (loadingTransferAgents.value || typeof fetchCustomerTransferAgents !== "function") return;
    loadingTransferAgents.value = true;
    try {
      const response = await fetchCustomerTransferAgents();
      if (!disposed) transferAgents.value = Array.isArray(response?.items) ? response.items : [];
    } catch (error) {
      markApiErrorHandled(error);
    } finally {
      if (!disposed) loadingTransferAgents.value = false;
    }
  }
  function selectCreateCustomer(customerId) {
    const value = customerId == null ? "" : String(customerId);
    shipmentCreateCustomerId.value = value;
    const customer = customerById(value);
    shipmentCreateOverseaAgentId.value =
      customer?.overseaAgentUserId != null ? String(customer.overseaAgentUserId) : "";
    model.shipmentCreateForm.clientNameCode = customer?.clientCode || "";
  }
  function refreshRowCustomerMeta(row) {
    if (!row) return;
    if (!row._baseWarnings) row._baseWarnings = [...(row.warnings || [])];
    const customer = row.customerId ? customerById(row.customerId) : null;
    row.customerDisplayName = customer ? customer.displayName || customer.username || "" : "";
    row.customerClientCode = customer ? customer.clientCode || "" : "";
    row.customerPartyRole = customer ? customer.partyRole || "" : "";
    row.customerPartyRoleLabel = customer ? roleLabel(customer.partyRole) : "";
    row.customerAgentDisplay = customerAgentDisplay(customer);
    const notices = [];
    if (!customer) {
      const status = row.matchStatus || (String(row.clientNameCode || "").trim() ? "unmatched" : "empty");
      if (status === "ambiguous") notices.push(t("customers.customerCodeAmbiguous"));
      else if (status === "unmatched" && String(row.clientNameCode || "").trim())
        notices.push(t("customers.customerCodeUnmatched"));
      else notices.push(t("customers.customerCodeMissing"));
    } else if (!row.customerAgentDisplay) {
      notices.push(t("customers.customerNoAgent"));
    }
    const agentName = String(row.overseaAgentUsername || "").trim();
    row.requestedAgentId = "";
    row.requestedAgentLabel = "";
    if (agentName) {
      const agent = activeTransferAgents.value.find(
        (item) => normalizeCodeValue(item.username) === normalizeCodeValue(agentName)
      );
      if (!agent) {
        notices.push(t("customers.importAgentNotFound", { agent: agentName }));
      } else {
        row.requestedAgentId = String(agent.id);
        row.requestedAgentLabel = agent.displayName || agent.username;
        if (customer) {
          const currentAgentId =
            customer.overseaAgentUserId != null ? String(customer.overseaAgentUserId) : "";
          if (currentAgentId && currentAgentId !== String(agent.id)) {
            notices.push(
              t("customers.importCustomerAlreadyAgent", {
                agent: row.customerAgentDisplay || currentAgentId
              })
            );
          } else if (!currentAgentId) {
            notices.push(t("customers.importCustomerAutoAgent", { agent: row.requestedAgentLabel }));
          }
        }
      }
    } else if (customer && !row.customerAgentDisplay && shipmentExcelAssignAgentId.value) {
      const agent = activeTransferAgents.value.find(
        (item) => String(item.id) === String(shipmentExcelAssignAgentId.value)
      );
      if (agent)
        notices.push(
          t("customers.importCustomerAutoAgent", { agent: agent.displayName || agent.username })
        );
    }
    row.customerNotices = notices;
    row.warnings = [...new Set([...row._baseWarnings, ...notices])];
  }
  function refreshImportPreviewMeta(target = shipmentExcelImportPreview.value) {
    const preview = target;
    if (!preview || !Array.isArray(preview.rows)) return;
    for (const row of preview.rows) refreshRowCustomerMeta(row);
    preview.warningCount = preview.rows.reduce((sum, row) => sum + (row.warnings?.length || 0), 0);
    preview.items = preview.rows.filter((row) => !(row.errors?.length));
    preview.valid = preview.items.length;
    preview.invalid = preview.rows.length - preview.items.length;
    preview.total = preview.rows.length;
  }
  function enrichParsedPreview(preview) {
    if (!preview || !Array.isArray(preview.rows)) return preview;
    for (const row of preview.rows) {
      row.clientNameCode = row.clientNameCode ?? row.payload?.clientNameCode ?? "";
      row.overseaAgentUsername = row.overseaAgentUsername ?? "";
      row._baseWarnings = [...(row.warnings || [])];
      row.customerId = row.customerId == null ? "" : String(row.customerId);
      const match = matchCustomerByCode(row.clientNameCode);
      row.matchStatus = match.status;
      if (!String(row.clientNameCode || "").trim() && shipmentExcelDefaultCustomerId.value) {
        row.customerId = String(shipmentExcelDefaultCustomerId.value);
      } else if (match.status === "matched") {
        row.customerId = String(match.customer.id);
      }
      refreshRowCustomerMeta(row);
    }
    refreshImportPreviewMeta(preview);
    return preview;
  }
  function assignImportRowCustomer(row, customerId) {
    if (!row) return;
    const value = customerId == null ? "" : String(customerId);
    row.customerId = value;
    if (value) row.matchStatus = "manual";
    refreshRowCustomerMeta(row);
    refreshImportPreviewMeta();
  }
  watch(shipmentExcelDefaultCustomerId, () => {
    const preview = shipmentExcelImportPreview.value;
    if (!preview?.rows) return;
    for (const row of preview.rows) {
      if (!String(row.clientNameCode || "").trim()) {
        row.customerId = shipmentExcelDefaultCustomerId.value
          ? String(shipmentExcelDefaultCustomerId.value)
          : "";
        refreshRowCustomerMeta(row);
      }
    }
    refreshImportPreviewMeta();
  });
  watch(shipmentExcelAssignAgentId, () => {
    if (shipmentExcelImportPreview.value?.rows?.length) refreshImportPreviewMeta();
  });
  watch(
    activeTransferAgents,
    () => {
      if (shipmentExcelImportPreview.value?.rows?.length) refreshImportPreviewMeta();
    },
    { deep: true }
  );
  watch(model.shipmentCreateForm, () => manualRevision++, { deep: true, flush: "sync" });
  watch(
    shipmentCreateDialogOpen,
    (open) => {
      manualSession++;
      shipmentCreateCustomerId.value = "";
      shipmentCreateOverseaAgentId.value = "";
      shipmentCreatePublishToCustomer.value = true;
      if (open) void loadTransferAgentsForEntry();
    },
    { flush: "sync" }
  );
  function clearExcelInput() {
    parseVersion++;
    exportVersion++;
    shipmentExcelImportParsing.value = false;
    shipmentExcelExporting.value = false;
    shipmentExcelImportFileName.value = "";
    shipmentExcelImportDropzoneActive.value = false;
    shipmentExcelImportPreview.value = emptyPreview();
    shipmentExcelImportResults.value = [];
    shipmentExcelImportProgress.value = emptyProgress();
    shipmentExcelDefaultCustomerId.value = "";
    shipmentExcelAssignAgentId.value = "";
    if (shipmentExcelImportFileInput.value) shipmentExcelImportFileInput.value.value = "";
  }
  watch(
    shipmentExcelImportDialogOpen,
    (open) => {
      excelSession++;
      shipmentExcelCustomerId.value = "";
      shipmentExcelDefaultCustomerId.value = "";
      shipmentExcelAssignAgentId.value = "";
      shipmentExcelPublishToCustomer.value = true;
      if (open) void loadTransferAgentsForEntry();
      if (!open) clearExcelInput();
    },
    { flush: "sync" }
  );
  watch(
    ownerIdentity,
    () => {
      manualSession++;
      excelSession++;
      shipmentCreateDialogOpen.value = false;
      shipmentExcelImportDialogOpen.value = false;
      shipmentCreateCustomerId.value = "";
      shipmentExcelCustomerId.value = "";
      model.resetShipmentCreateForm();
      clearExcelInput();
    },
    { flush: "sync" }
  );
  watch(
    canManage,
    (permitted) => {
      if (permitted) return;
      manualSession++;
      excelSession++;
      shipmentCreateDialogOpen.value = false;
      shipmentExcelImportDialogOpen.value = false;
      model.resetShipmentCreateForm();
      clearExcelInput();
    },
    { flush: "sync" }
  );
  const canStartShipmentExcelImport = computed(() => {
    const preview = shipmentExcelImportPreview.value;
    return (
      idle() &&
      shipmentExcelImportDialogOpen.value &&
      !shipmentExcelImportParsing.value &&
      !shipmentExcelImporting.value &&
      !shipmentExcelImportResults.value.length &&
      preview.valid > 0 &&
      preview.items.length <= 300 &&
      preview.invalid === 0 &&
      !preview.globalErrors.length
    );
  });
  const entryBusy = computed(() => entryWriteBusy.value);
  function openShipmentCreateDialog() {
    if (idle()) shipmentCreateDialogOpen.value = true;
  }
  function closeShipmentCreateDialog() {
    if (disposed || creatingShipment.value) return;
    shipmentCreateDialogOpen.value = false;
    model.resetShipmentCreateForm();
  }
  function openShipmentExcelImport() {
    if (idle()) shipmentExcelImportDialogOpen.value = true;
  }
  function closeShipmentExcelImport() {
    if (disposed || shipmentExcelImporting.value) return;
    shipmentExcelImportDialogOpen.value = false;
    clearExcelInput();
  }
  function shipmentExcelRowClassName({ row }) {
    return row?.errors?.length ? "is-invalid" : row?.warnings?.length ? "has-warning" : "";
  }
  async function downloadShipmentExcelTemplate() {
    if (!allowed()) return;
    try {
      const XLSX = await loadXlsxModule();
      if (allowed())
        XLSX.writeFile(
          buildManualShipmentImportTemplate(XLSX),
          `shipment-import-template-${new Date().toISOString().slice(0, 10)}.xlsx`
        );
    } catch (error) {
      if (!disposed) showError(error, "customers.shipmentExcelTemplateFailed");
    }
  }
  async function handleShipmentExcelImportWorkbook(event) {
    const file = event?.target?.files?.[0];
    if (event?.target) event.target.value = "";
    await parseShipmentExcelImportFile(file);
  }
  async function handleShipmentExcelImportDrop(event) {
    shipmentExcelImportDropzoneActive.value = false;
    await parseShipmentExcelImportFile(event?.dataTransfer?.files?.[0]);
  }
  async function parseShipmentExcelImportFile(file) {
    if (!idle() || !shipmentExcelImportDialogOpen.value || shipmentExcelImporting.value) return;
    clearExcelInput();
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name || "")) {
      shipmentExcelImportPreview.value = emptyPreview([
        t("customers.shipmentExcelUnsupportedFile")
      ]);
      return;
    }
    if (Number(file.size || 0) > 10 * 1024 * 1024) {
      shipmentExcelImportPreview.value = emptyPreview([t("customers.shipmentExcelFileTooLarge")]);
      return;
    }
    const version = parseVersion,
      session = excelSession;
    const current = () =>
      allowed() &&
      shipmentExcelImportDialogOpen.value &&
      version === parseVersion &&
      session === excelSession;
    shipmentExcelImportParsing.value = true;
    shipmentExcelImportFileName.value = file.name;
    try {
      await waitForNextPaint();
      if (!current()) return;
      const XLSX = await loadXlsxModule();
      if (!current()) return;
      const data = await file.arrayBuffer();
      if (!current()) return;
      const workbook = XLSX.read(data, { type: "array", cellDates: true });
      shipmentExcelImportPreview.value = enrichParsedPreview(
        parseManualShipmentImportWorkbook(workbook, XLSX)
      );
    } catch (error) {
      if (current())
        shipmentExcelImportPreview.value = emptyPreview([
          error?.message || t("customers.excelReadFailed")
        ]);
    } finally {
      if (current()) shipmentExcelImportParsing.value = false;
    }
  }
  async function prepareShipmentOverwriteReview(shipments, options = {}, current = allowed) {
    const response = await inspectBusinessShipmentImportConflicts(clone(shipments));
    const conflicts = Array.isArray(response?.conflicts) ? response.conflicts : [];
    const existingIdentities = new Set(conflicts.map(shipmentImportIdentity));
    const snapshots = conflicts.filter((item) => item?.hasCurrentSnapshot);
    const abort = () => ({ approved: false, action: "ABORT", existingIdentities });
    if (!current()) return abort();
    if (options.allowSkipExisting && conflicts.length) {
      const total = Number(response?.checked) || shipments.length;
      const newCount = Math.max(0, total - conflicts.length);
      try {
        await confirm(
          t("customers.shipmentExcelConflictSummary", {
            total,
            existing: conflicts.length,
            snapshots: snapshots.length,
            newCount
          }),
          t("customers.shipmentExcelConflictTitle"),
          {
            type: "warning",
            distinguishCancelAndClose: true,
            closeOnClickModal: false,
            confirmButtonText: newCount
              ? t("customers.importNewOnly", { count: newCount })
              : t("customers.keepExistingSnapshots"),
            cancelButtonText: t("customers.importAllAndUpdateExisting", {
              count: conflicts.length
            }),
            cancelButtonClass: "shipment-overwrite-danger-button"
          }
        );
        return current()
          ? { approved: newCount > 0, action: "SKIP_EXISTING", existingIdentities }
          : abort();
      } catch (action) {
        return current() && action === "cancel"
          ? { approved: true, action: "OVERWRITE_EXISTING", existingIdentities }
          : abort();
      }
    }
    if (snapshots.length) {
      try {
        await confirm(
          t("customers.confirmOverwriteSnapshots", {
            count: snapshots.length,
            references: snapshots
              .slice(0, 5)
              .map((item) => item.referenceNo)
              .filter(Boolean)
              .join("、"),
            more:
              snapshots.length > 5
                ? t("customers.moreOverwriteSnapshots", { count: snapshots.length - 5 })
                : ""
          }),
          t("customers.shipmentExcelConflictTitle"),
          {
            type: "warning",
            closeOnClickModal: false,
            confirmButtonText: t("customers.confirmOverwrite"),
            cancelButtonText: t("customers.cancel")
          }
        );
      } catch {
        return abort();
      }
    }
    return current()
      ? {
          approved: true,
          action: conflicts.length ? "OVERWRITE_EXISTING" : "CREATE_ONLY",
          existingIdentities
        }
      : abort();
  }
  async function createShipment() {
    if (
      !idle() ||
      !shipmentCreateDialogOpen.value
    )
      return;
    const customer = customerById(shipmentCreateCustomerId.value);
    const customerId = customer ? String(customer.id) : null;
    const publish = Boolean(customerId && shipmentCreatePublishToCustomer.value);
    model.shipmentCreateForm.clientNameCode = customer?.clientCode || "";
    const payload = clone(buildManualShipmentPayload(model.shipmentCreateForm));
    const session = manualSession,
      revision = manualRevision;
    const owner = ownerIdentity.value;
    const current = () => !disposed && session === manualSession && shipmentCreateDialogOpen.value;
    entryWriteBusy.value = true;
    creatingShipment.value = true;
    let saved = false;
    try {
      const review = await prepareShipmentOverwriteReview(
        [payload],
        {},
        () => current() && canManage.value
      );
      if (!review.approved || !current() || !canManage.value)
        return false;
      if (customerId) {
        const currentAgentId =
          customer.overseaAgentUserId != null ? String(customer.overseaAgentUserId) : "";
        const selectedAgentId = shipmentCreateOverseaAgentId.value
          ? String(shipmentCreateOverseaAgentId.value)
          : "";
        if (selectedAgentId && selectedAgentId !== currentAgentId) {
          if (typeof transferBusinessCustomers !== "function") throw new Error("Agent assignment unavailable");
          await transferBusinessCustomers({ customerIds: [customerId], targetAgentId: selectedAgentId });
        }
      }
      await createBusinessShipment(
        payload,
        customerId,
        publish,
        review.existingIdentities.has(shipmentImportIdentity(payload))
      );
      saved = true;
      if (!current()) return true;
      // A submitted write succeeded even if the subsequent list refresh fails.
      if (revision === manualRevision) {
        model.resetShipmentCreateForm();
        shipmentCreateDialogOpen.value = false;
      }
      showSuccess("customers.shipmentCreated");
      shipmentPage.value = 1;
      await loadAvailableShipments();
      return true;
    } catch (error) {
      if (!disposed && owner === ownerIdentity.value && canManage.value && (current() || saved))
        showError(
          error,
          saved ? "customers.loadAvailableShipmentsFailed" : "customers.shipmentCreateFailed"
        );
      return saved;
    } finally {
      creatingShipment.value = false;
      entryWriteBusy.value = false;
    }
  }
  async function startShipmentExcelImport() {
    if (!canStartShipmentExcelImport.value) return;
    const items = clone(shipmentExcelImportPreview.value.items);
    const publish = Boolean(shipmentExcelPublishToCustomer.value);
    const session = excelSession;
    const current = () =>
      !disposed && session === excelSession && shipmentExcelImportDialogOpen.value;
    entryWriteBusy.value = true;
    shipmentExcelImporting.value = true;
    try {
      let review;
      try {
        review = await prepareShipmentOverwriteReview(
          items.map((item) => item.payload),
          { allowSkipExisting: true },
          () => current() && canManage.value
        );
      } catch (error) {
        if (current()) showError(error, "customers.shipmentExcelImportConflictCheckFailed");
        return;
      }
      if (!review.approved || !current() || !canManage.value)
        return;
      const agentAssignments = new Map();
      for (const item of items) {
        const customer = customerById(item.customerId);
        if (!customer) continue;
        const currentAgentId =
          customer.overseaAgentUserId != null ? String(customer.overseaAgentUserId) : "";
        let desiredAgentId = item.requestedAgentId ? String(item.requestedAgentId) : "";
        if (!desiredAgentId && !currentAgentId && shipmentExcelAssignAgentId.value)
          desiredAgentId = String(shipmentExcelAssignAgentId.value);
        if (desiredAgentId && !currentAgentId) agentAssignments.set(String(customer.id), desiredAgentId);
      }
      if (agentAssignments.size && !current()) return;
      if (agentAssignments.size) {
        if (typeof transferBusinessCustomers !== "function") {
          showError(new Error(t("customers.importAgentAssignFailed")), "customers.importAgentAssignFailed");
          return;
        }
        try {
          for (const [customerId, targetAgentId] of agentAssignments) {
            await transferBusinessCustomers({ customerIds: [customerId], targetAgentId });
            if (!current()) return;
          }
        } catch (error) {
          if (current()) showError(error, "customers.importAgentAssignFailed");
          return;
        }
      }
      const work = items
        .map((item, resultIndex) => ({
          item,
          resultIndex,
          existing: review.existingIdentities.has(shipmentImportIdentity(item.payload))
        }))
        .filter(({ existing }) => review.action === "OVERWRITE_EXISTING" || !existing);
      const progress = {
        ...emptyProgress(),
        total: work.length,
        skipped: items.length - work.length
      };
      const results = items.map((item) => {
        const skipped =
          review.action === "SKIP_EXISTING" &&
          review.existingIdentities.has(shipmentImportIdentity(item.payload));
        return {
          importKey: item.importKey,
          carrier: item.carrier,
          referenceType: item.referenceType,
          referenceNo: item.referenceNo,
          status: skipped ? "SKIPPED" : "PENDING",
          message: t(skipped ? "customers.importSkippedExisting" : "customers.importPending")
        };
      });
      shipmentExcelImportResults.value = results;
      shipmentExcelImportProgress.value = progress;
      let cursor = 0;
      const worker = async () => {
        while (
          current() &&
          canManage.value &&
          cursor < work.length
        ) {
          const { item, resultIndex, existing } = work[cursor++];
          try {
            const rowCustomer = customerById(item.customerId);
            const clientCode = String(
              item.clientNameCode || item.payload?.clientNameCode || ""
            ).trim();
            // Rows carrying a client code are matched by the server so role
            // conflicts and unmatched codes go through the same pending queue.
            const serverMatchesCode = Boolean(clientCode) && item.matchStatus !== "manual";
            const rowCustomerId =
              !serverMatchesCode && rowCustomer ? String(rowCustomer.id) : null;
            const rowPublish = Boolean(publish && (serverMatchesCode || rowCustomerId));
            const response = await createBusinessShipment(
              item.payload,
              rowCustomerId,
              rowPublish,
              review.action === "OVERWRITE_EXISTING" && existing
            );
            const customerLabel = rowCustomer
              ? [rowCustomer.displayName || rowCustomer.username, rowCustomer.clientCode]
                  .filter(Boolean)
                  .join(" · ")
              : "";
            results[resultIndex] = {
              ...results[resultIndex],
              status: response?.overwritten === true ? "UPDATED" : "CREATED",
              message:
                response?.overwritten === true
                  ? t("customers.importUpdated")
                  : response?.clientMatchPending
                    ? t("customers.importCreatedPendingMatch", { code: clientCode || "—" })
                    : rowCustomer || response?.customerId
                      ? t("customers.importCreatedWithCustomer", {
                          customer: customerLabel || response?.customerId || ""
                        })
                      : t("customers.importCreated")
            };
            progress.succeeded++;
          } catch (error) {
            markApiErrorHandled(error);
            results[resultIndex] = {
              ...results[resultIndex],
              status: "FAILED",
              message: error?.message || t("customers.shipmentExcelImportItemFailed")
            };
            progress.failed++;
          } finally {
            progress.done++;
            if (current()) {
              shipmentExcelImportResults.value = [...results];
              shipmentExcelImportProgress.value = { ...progress };
            }
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, work.length) }, worker));
      if (!current()) return;
      if (progress.done < progress.total) {
        // Submitted writes have settled; these rows were never sent to the server.
        progress.notSubmitted = results.filter((row) => row.status === "PENDING").length;
        shipmentExcelImportResults.value = results.map((row) =>
          row.status === "PENDING"
            ? { ...row, status: "NOT_SUBMITTED", message: t("customers.manualImportNotSubmitted") }
            : row
        );
        shipmentExcelImportProgress.value = { ...progress };
        showError(
          new Error(t("customers.manualImportStopped", { count: progress.notSubmitted })),
          "customers.manualImportStopped"
        );
        return { ...progress, stopped: true };
      }
      showSuccess(
        !work.length
          ? "customers.shipmentExcelNoNewShipments"
          : progress.skipped
            ? "customers.shipmentExcelImportFinishedWithSkipped"
            : "customers.shipmentExcelImportFinished",
        { count: progress.skipped, ...progress }
      );
      if (work.length) {
        shipmentPage.value = 1;
        try {
          await loadAvailableShipments();
        } catch (error) {
          if (current()) showError(error, "customers.loadAvailableShipmentsFailed");
        }
      }
      return { ...progress };
    } catch (error) {
      if (current()) showError(error, "customers.shipmentExcelImportItemFailed");
    } finally {
      shipmentExcelImporting.value = false;
      entryWriteBusy.value = false;
    }
  }
  async function downloadShipmentExcelImportResults() {
    if (
      !allowed() ||
      shipmentExcelImporting.value ||
      shipmentExcelExporting.value ||
      !shipmentExcelImportResults.value.length
    )
      return;
    const rows = clone(shipmentExcelImportResults.value),
      session = excelSession,
      version = ++exportVersion;
    const current = () => allowed() && session === excelSession && version === exportVersion;
    shipmentExcelExporting.value = true;
    try {
      const XLSX = await loadXlsxModule();
      if (!current()) return;
      XLSX.writeFile(
        buildManualShipmentImportResultWorkbook(rows, XLSX),
        `shipment-import-results-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (error) {
      if (current()) showError(error, "customers.shipmentExcelResultsFailed");
    } finally {
      if (current()) shipmentExcelExporting.value = false;
    }
  }
  onScopeDispose(() => {
    disposed = true;
    manualSession++;
    excelSession++;
    clearExcelInput();
    model.resetShipmentCreateForm();
  });
  return {
    ...model,
    entryBusy,
    shipmentCreateDialogOpen,
    shipmentCreateCustomerId,
    shipmentCreateOverseaAgentId,
    shipmentCreatePublishToCustomer,
    creatingShipment,
    shipmentExcelImportDialogOpen,
    shipmentExcelCustomerId,
    shipmentExcelDefaultCustomerId,
    shipmentExcelAssignAgentId,
    shipmentExcelPublishToCustomer,
    transferAgents,
    activeTransferAgents,
    loadingTransferAgents,
    shipmentExcelImportFileInput,
    shipmentExcelImportFileName,
    shipmentExcelImportDropzoneActive,
    shipmentExcelImportParsing,
    shipmentExcelImporting,
    shipmentExcelImportPreview,
    shipmentExcelImportResults,
    shipmentExcelImportProgress,
    shipmentExcelExporting,
    canStartShipmentExcelImport,
    openShipmentCreateDialog,
    closeShipmentCreateDialog,
    createShipment,
    selectCreateCustomer,
    assignImportRowCustomer,
    loadTransferAgentsForEntry,
    customerById,
    customerAgentDisplay,
    roleLabel,
    openShipmentExcelImport,
    closeShipmentExcelImport,
    shipmentExcelRowClassName,
    downloadShipmentExcelTemplate,
    handleShipmentExcelImportWorkbook,
    onShipmentExcelImportFileChange: handleShipmentExcelImportWorkbook,
    handleShipmentExcelImportDrop,
    parseShipmentExcelImportFile,
    startShipmentExcelImport,
    downloadShipmentExcelImportResults,
    prepareShipmentOverwriteReview
  };
}
