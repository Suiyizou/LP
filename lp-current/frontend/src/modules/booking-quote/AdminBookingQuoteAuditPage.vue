<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { Refresh } from "@element-plus/icons-vue";
import WorkspaceEmptyState from "../../components/workspace/WorkspaceEmptyState.vue";
import WorkspaceStatus from "../../components/workspace/WorkspaceStatus.vue";
import { markApiErrorHandled } from "../../services/apiClient.js";
import { fetchBookingQuoteAudit } from "../../services/adminApi.js";
import { bookingDate, bookingStatus } from "./bookingQuotePresentation";
import type { BookingAuditEntry } from "./bookingQuoteTypes";
import { useBookingList } from "./useBookingList";

const { t, locale } = useI18n();
function invalidResponse() {
  return t("customerSurface.invalidResponse");
}
const audit = useBookingList<BookingAuditEntry>(
  fetchBookingQuoteAudit,
  (failure) => {
    markApiErrorHandled(failure);
    return failure instanceof Error ? failure.message : invalidResponse();
  },
  invalidResponse
);
const { rows, reading, error, hasPrevious, hasNext, read, previous, next } = audit;
onMounted(() => void read());
</script>

<template>
  <section class="booking-quotes booking-audit" :aria-busy="reading">
    <article class="booking-panel">
      <div class="booking-audit-actions">
        <el-button :icon="Refresh" :loading="reading" @click="read()">
          {{ t("bookingQuote.refresh") }}
        </el-button>
      </div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <p v-if="reading && !rows.length" role="status">{{ t("bookingQuote.auditLoading") }}</p>
      <WorkspaceEmptyState
        v-else-if="!rows.length && !error"
        :title="t('bookingQuote.auditEmpty')"
      />
      <div v-if="rows.length" class="booking-table-wrap">
        <table :aria-label="t('bookingQuote.auditTitle')">
          <thead>
            <tr>
              <th scope="col">{{ t("bookingQuote.customer") }}</th>
              <th scope="col">{{ t("bookingQuote.queryId") }}</th>
              <th scope="col">{{ t("bookingQuote.runId") }}</th>
              <th scope="col">{{ t("bookingQuote.status") }}</th>
              <th scope="col">{{ t("bookingQuote.recordedAt") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="`${row.runId}:${row.recordedAt}:${row.status}`">
              <th scope="row">
                {{ row.customerDisplayName || row.customerUsername || row.customerId || "—" }}
                <small
                  v-if="row.customerDisplayName && row.customerUsername"
                  class="booking-customer-account"
                >
                  {{ row.customerUsername }}
                </small>
              </th>
              <td>{{ row.taskId }}</td>
              <td>{{ row.runId }}</td>
              <td>
                <WorkspaceStatus
                  :tone="bookingStatus(row.status).tone"
                  :label="t('bookingQuote.statuses.' + bookingStatus(row.status).key)"
                />
              </td>
              <td>{{ bookingDate(row.recordedAt, locale) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="hasPrevious || hasNext" class="booking-actions booking-pagination">
        <el-button :disabled="reading || !hasPrevious" @click="previous">
          {{ t("bookingQuote.previous") }}
        </el-button>
        <el-button :disabled="reading || !hasNext" @click="next">
          {{ t("bookingQuote.next") }}
        </el-button>
      </div>
    </article>
  </section>
</template>

<style scoped src="./bookingQuote.css"></style>
