import { computed, onScopeDispose, ref, shallowRef } from "vue";
import type { BookingList } from "./bookingQuoteTypes";

export function useBookingList<Row>(
  load: (params: URLSearchParams, signal: AbortSignal) => Promise<BookingList<Row>>,
  errorText: (failure: unknown) => string,
  invalidResponse: () => string
) {
  const rows = shallowRef<Row[]>([]);
  const cursors = ref<(number | null)[]>([null]);
  const nextCursor = ref<number | null>(null);
  const reading = ref(false);
  const error = ref("");
  const hasPrevious = computed(() => cursors.value.length > 1);
  const hasNext = computed(() => nextCursor.value != null);
  let currentRead: AbortController | undefined;

  async function read(target = cursors.value) {
    currentRead?.abort();
    const request = new AbortController();
    currentRead = request;
    const params = new URLSearchParams({ limit: "20" });
    const cursor = target.at(-1);
    if (cursor != null) params.set("beforeId", String(cursor));
    reading.value = true;
    error.value = "";
    try {
      const result = await load(params, request.signal);
      if (request.signal.aborted) return;
      if (!Array.isArray(result?.items)) throw Error(invalidResponse());
      rows.value = result.items;
      nextCursor.value = result.nextBeforeId ?? null;
      cursors.value = target;
    } catch (failure) {
      if (!request.signal.aborted) error.value = errorText(failure);
    } finally {
      if (!request.signal.aborted) reading.value = false;
    }
  }

  function previous() {
    if (hasPrevious.value && !reading.value) void read(cursors.value.slice(0, -1));
  }

  function next() {
    if (nextCursor.value != null && !reading.value) void read([...cursors.value, nextCursor.value]);
  }

  onScopeDispose(() => currentRead?.abort());
  return { rows, reading, error, hasPrevious, hasNext, read, previous, next };
}
