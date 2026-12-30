<template>
  <section class="departure-calendar" :aria-label="copy.views[2]">
    <header class="calendar-top">
      <div>
        <h3>{{ monthLabel }}</h3>
        <p>{{ copy.calendarRange(departureDate, dateTo) }}</p>
      </div>
      <div class="calendar-navigation">
        <el-button :icon="ArrowLeft" :aria-label="copy.previousMonth" :disabled="!hasEarlierMonth" @click="move(-1)" />
        <el-button :disabled="!hasEarlierMonth && day === departureDate" @click="day = departureDate">{{ copy.returnMonth }}</el-button>
        <el-button :icon="ArrowRight" :aria-label="copy.nextMonth" :disabled="!hasLaterMonth" @click="move(1)" />
      </div>
    </header>
    <div class="calendar-grid">
      <span v-for="weekday in copy.weekdays" :key="weekday" class="calendar-weekday">{{ weekday }}</span>
      <button
        v-for="item in days"
        :key="item.date"
        type="button"
        :disabled="!item.enabled"
        :aria-label="copy.daySailings(item.date, item.count)"
        :aria-pressed="day === item.date"
        :class="{ 'has-sailings': item.count, 'outside-month': !item.date.startsWith(month) }"
        @click="day = item.date"
      >
        <span>{{ item.number }}</span>
        <strong v-if="item.count" class="day-count">{{ item.count }}</strong>
      </button>
    </div>
  </section>
</template>

<script setup>
import { ArrowLeft, ArrowRight } from "@element-plus/icons-vue";
import { computed } from "vue";
import { currentLocale } from "../i18n";
import { sailingScheduleResultMessages } from "../i18n/sailingScheduleResultMessages.js";
import { scheduleDate } from "../utils/sailingScheduleResults.js";

const props = defineProps({
  rows: { type: Array, required: true },
  departureDate: { type: String, required: true },
  dateTo: { type: String, required: true }
});
const day = defineModel({ type: String, required: true });
const copy = computed(() => sailingScheduleResultMessages[currentLocale.value]);
const month = computed(() => (day.value || props.departureDate).slice(0, 7));
const firstOfMonth = computed(() => new Date(`${month.value}-01T00:00:00Z`));
const monthLabel = computed(() => new Intl.DateTimeFormat(currentLocale.value, {
  month: "long", year: "numeric", timeZone: "UTC"
}).format(firstOfMonth.value));
const hasEarlierMonth = computed(() => month.value > props.departureDate.slice(0, 7));
const hasLaterMonth = computed(() => month.value < props.dateTo.slice(0, 7));

const sailingsByDate = computed(() => {
  const counts = new Map();
  for (const row of props.rows) {
    const date = scheduleDate(row.etd);
    if (date) counts.set(date, (counts.get(date) || 0) + 1);
  }
  return counts;
});

const days = computed(() => {
  const first = firstOfMonth.value;
  const weekday = (first.getUTCDay() + 6) % 7;
  const lastOfMonth = new Date(first);
  lastOfMonth.setUTCMonth(first.getUTCMonth() + 1, 0);
  const length = lastOfMonth.getUTCDate();
  const start = Date.parse(props.departureDate);
  const end = Date.parse(props.dateTo);
  return Array.from({ length: Math.ceil((weekday + length) / 7) * 7 }, (_, index) => {
    const dayOfMonth = new Date(first);
    const time = dayOfMonth.setUTCDate(1 - weekday + index);
    const date = dayOfMonth.toISOString().split("T")[0];
    return {
      date,
      number: dayOfMonth.getUTCDate(),
      count: sailingsByDate.value.get(date) || 0,
      enabled: time >= start && time <= end
    };
  });
});

function move(offset) {
  const nextMonth = new Date(firstOfMonth.value);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + offset);
  const next = nextMonth.toISOString().slice(0, 10);
  day.value = next < props.departureDate ? props.departureDate : next;
}
</script>

<style scoped>
.departure-calendar {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: clamp(12px, 2vw, 20px);
}

.calendar-top,
.calendar-navigation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.calendar-top {
  justify-content: space-between;
  margin-bottom: 10px;
}

.calendar-navigation :deep(.el-button) {
  margin-left: 0;
}

.calendar-top h3 {
  margin: 0;
  font-size: 16px;
}

.calendar-top p {
  margin: 2px 0 0;
  color: var(--color-muted);
  font: 12px var(--font-data);
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: clamp(3px, 0.75vw, 8px);
}

.calendar-weekday {
  padding: 5px 0;
  text-align: center;
  color: var(--color-muted);
  font-size: 12px;
}

.calendar-grid button {
  display: flex;
  flex-wrap: wrap;
  align-content: start;
  align-items: center;
  justify-content: space-between;
  column-gap: 4px;
  min-width: 0;
  min-height: clamp(44px, 8vw, 66px);
  padding: clamp(4px, 0.55vw, 8px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  color: var(--color-foreground);
  background: var(--color-surface);
  font: 600 13px var(--font-data);
}

.calendar-grid button.outside-month,
.calendar-grid button:disabled {
  color: var(--color-muted);
  background: var(--color-surface-subtle);
}

.calendar-grid button:disabled {
  cursor: default;
}

.calendar-grid button:not(:disabled):hover,
.calendar-grid button.has-sailings {
  border-color: var(--el-color-primary-light-5);
  background: var(--color-accent-soft);
}

.calendar-grid button[aria-pressed="true"] {
  border-color: var(--color-accent);
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.day-count {
  color: var(--color-accent-hover);
  font-size: 11px;
}
</style>
