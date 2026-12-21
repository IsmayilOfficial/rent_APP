<template>
  <div class="schedule-page">
    <div class="page-header">
      <div>
        <h1 class="page-title">Fleet schedule</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Inspect unit bookings across the yard, resolve pending holds, and spot open rental gaps.' : 'Check machine availability across upcoming weeks and click any open day to start a booking.' }}
        </p>
      </div>
      <div class="header-actions">
        <div class="trend-range-group" role="group" aria-label="Calendar window length">
          <button
            v-for="opt in [14, 28]"
            :key="opt"
            type="button"
            class="trend-range-btn"
            :class="{ 'is-active': windowDays === opt }"
            :aria-pressed="windowDays === opt"
            @click="setWindowDays(opt)"
          >
            {{ opt }}D
          </button>
        </div>

        <div class="sched-nav-group" role="group" aria-label="Navigate schedule dates">
          <button type="button" class="btn btn-sm" @click="shiftWindow(-shiftStep)" aria-label="Previous period">&lsaquo;</button>
          <button type="button" class="btn btn-sm" @click="jumpToday">Today</button>
          <button type="button" class="btn btn-sm" @click="shiftWindow(shiftStep)" aria-label="Next period">&rsaquo;</button>
        </div>

        <button type="button" class="btn btn-sm" :disabled="loading" @click="loadSchedule">
          {{ loading ? 'Loading...' : 'Refresh' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- Window summary KPI strip -->
    <section v-if="schedule" class="kpi-grid" aria-label="Schedule window metrics">
      <div class="kpi-cell is-static">
        <span class="kpi-label">Window utilization</span>
        <span class="kpi-value">{{ schedule.summary.windowUtilizationPct }}%</span>
        <div class="kpi-meter" aria-hidden="true">
          <div class="kpi-meter-amber" :style="{ width: schedule.summary.windowUtilizationPct + '%' }"></div>
        </div>
        <span class="kpi-sub">
          {{ schedule.summary.bookedUnitDays }} of {{ schedule.summary.capacityUnitDays }} unit-days booked
          <template v-if="schedule.summary.maintenanceUnitDays > 0">
            · {{ schedule.summary.maintenanceUnitDays }}d maintenance
          </template>
        </span>
      </div>

      <div class="kpi-cell is-static">
        <span class="kpi-label">Peak daily load</span>
        <span class="kpi-value">{{ schedule.summary.peakDailyBooked }} / {{ schedule.summary.totalUnits }}</span>
        <span class="kpi-sub">
          {{ schedule.summary.peakDailyUtilizationPct }}% peak fleet commitment
        </span>
      </div>

      <div class="kpi-cell is-static">
        <span class="kpi-label">Active bookings</span>
        <span class="kpi-value">{{ schedule.summary.activeBookingsCount }}</span>
        <span class="kpi-sub">
          {{ rangeLabel }}
        </span>
      </div>

      <div class="kpi-cell is-static">
        <span class="kpi-label">Pending holds</span>
        <span class="kpi-value" :class="{ 'is-amber': schedule.summary.pendingBookingsCount > 0 }">
          {{ schedule.summary.pendingBookingsCount }}
        </span>
        <span class="kpi-sub">
          {{ schedule.summary.totalBookingsCount }} visible {{ plural(schedule.summary.totalBookingsCount, 'order') }} in window
        </span>
      </div>
    </section>

    <!-- Main Calendar Surface -->
    <section class="surface">
      <div class="toolbar">
        <div class="sched-filters">
          <div class="segmented" role="tablist" aria-label="Filter by equipment category">
            <button
              v-for="cat in categories"
              :key="cat"
              type="button"
              class="seg-btn"
              :class="{ 'is-active': categoryFilter === cat }"
              @click="categoryFilter = cat"
            >
              <span>{{ cat === 'ALL' ? 'All units' : cat }}</span>
            </button>
          </div>

          <div class="segmented" role="tablist" aria-label="Filter by booking status">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              type="button"
              class="seg-btn"
              :class="{ 'is-active': statusFilter === tab.value }"
              @click="statusFilter = tab.value"
            >
              <span>{{ tab.label }}</span>
            </button>
          </div>
        </div>

        <input
          v-model="searchQuery"
          class="input search-input"
          type="search"
          placeholder="Search serial, model, PO, site..."
          aria-label="Search schedule"
        />
      </div>

      <div class="sched-legend-bar">
        <span class="sched-range-label mono">{{ rangeLabel }}</span>
        <div class="sched-legend">
          <span class="legend-item"><span class="legend-swatch sched-sw-open"></span> Open</span>
          <span class="legend-item"><span class="legend-swatch sched-sw-pending"></span> Pending</span>
          <span class="legend-item"><span class="legend-swatch sched-sw-ext"></span> Extension pending</span>
          <span class="legend-item"><span class="legend-swatch sched-sw-invoiced"></span> Invoiced</span>
          <span class="legend-item"><span class="legend-swatch sched-sw-closed"></span> Closed</span>
          <span class="legend-item"><span class="legend-swatch sched-sw-maint"></span> Maintenance</span>
          <span v-if="!isClerk" class="legend-item"><span class="legend-swatch sched-sw-reserved"></span> Reserved</span>
        </div>
      </div>

      <div v-if="loading && !schedule" class="surface-body" style="display: flex; flex-direction: column; gap: 12px;">
        <div v-for="n in 7" :key="n" class="skeleton-line" style="height: 28px;"></div>
      </div>

      <div v-else-if="schedule && filteredUnits.length === 0" class="empty-state">
        <h3 class="empty-title">No units match</h3>
        <p class="empty-text">Clear your category, status, or search filter to view the full fleet timeline.</p>
        <button type="button" class="btn btn-sm" @click="resetFilters">Reset filters</button>
      </div>

      <div v-else-if="schedule" class="sched-scroll">
        <div class="sched-grid" :style="gridVars">
          <!-- Header row -->
          <div class="sched-row sched-header-row">
            <div class="sched-unit-cell sched-header-unit">
              <span>Unit &amp; model</span>
              <span class="mono" style="color: var(--ink-muted); font-weight: 500;">{{ filteredUnits.length }}</span>
            </div>
            <div class="sched-days-track">
              <div
                v-for="d in schedule.dates"
                :key="d.iso"
                class="sched-day-head"
                :class="{ 'is-weekend': d.isWeekend, 'is-today': d.isToday }"
              >
                <span class="sched-day-month">{{ d.isMonthStart ? d.monthShort : '' }}</span>
                <span class="sched-day-num mono">{{ d.dayNum }}</span>
                <span class="sched-day-wd">{{ d.weekday.slice(0, 2) }}</span>
              </div>
            </div>
          </div>

          <!-- Daily utilization micro-bar row -->
          <div class="sched-row sched-load-row">
            <div class="sched-unit-cell sched-load-label">
              <span>Daily load</span>
              <span class="mono" style="color: var(--ink-muted);">% booked</span>
            </div>
            <div class="sched-days-track">
              <div
                v-for="(load, idx) in schedule.dailyUtilization"
                :key="'load-' + load.date"
                class="sched-load-cell"
                :class="{
                  'is-weekend': schedule.dates[idx].isWeekend,
                  'is-today': schedule.dates[idx].isToday
                }"
                :title="`${load.date}: ${load.booked}/${load.total} rented${load.maintenance ? ` · ${load.maintenance} in maintenance` : ''} (${load.pct}%)`"
              >
                <div class="sched-load-track">
                  <div
                    class="sched-load-fill"
                    :class="{ 'is-high': load.pct >= 50 }"
                    :style="{ height: load.pct + '%' }"
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Unit rows -->
          <div
            v-for="unit in filteredUnits"
            :key="unit.id"
            class="sched-row sched-unit-row"
          >
            <div class="sched-unit-cell">
              <div class="sched-unit-top">
                <button
                  type="button"
                  class="fleet-serial-link mono sched-serial"
                  @click="openUnitDrawer(unit)"
                >
                  {{ unit.serialNumber }}
                </button>
                <span :class="statusClass(unit.location)" class="sched-loc">{{ shortLocation(unit.location) }}</span>
              </div>
              <div class="sched-unit-name">
                {{ unit.plantInfo ? unit.plantInfo.name : 'Unit' }}
                <span v-if="unit.plantInfo" class="sched-unit-cap">· {{ unit.plantInfo.description.split(' ').slice(0, 2).join(' ') }}</span>
              </div>
              <div
                v-if="unit.equipmentCondition && unit.equipmentCondition !== 'SERVICEABLE'"
                class="sched-unit-cond"
                :class="statusClass(unit.equipmentCondition)"
              >
                {{ statusLabel(unit.equipmentCondition) }}
              </div>
            </div>

            <div class="sched-days-track sched-row-track">
              <!-- Empty clickable day cells -->
              <button
                v-for="d in schedule.dates"
                :key="unit.id + '-' + d.iso"
                type="button"
                class="sched-day-cell"
                :class="{ 'is-weekend': d.isWeekend, 'is-today': d.isToday }"
                :aria-label="`Start new order for ${unit.serialNumber} on ${d.iso}`"
                @click="startBooking(unit, d.iso)"
              >
                <span class="sched-cell-plus" aria-hidden="true">+</span>
              </button>

              <!-- Vertical today guideline -->
              <div
                v-if="todayIndex >= 0"
                class="sched-today-line"
                :style="{ left: todayLineLeft }"
                aria-hidden="true"
              ></div>

              <!-- Positioned maintenance blockout bars -->
              <button
                v-for="block in unit.visibleMaintenance"
                :key="unit.id + '-maint-' + block.id"
                type="button"
                class="sched-bar is-maintenance"
                :class="barClipClasses(block)"
                :style="barStyle(block)"
                @mouseenter="showTooltip($event, block, unit)"
                @mousemove="moveTooltip($event)"
                @mouseleave="hideTooltip"
                @focus="showTooltip($event, block, unit)"
                @blur="hideTooltip"
                @click="openUnitDrawer(unit)"
              >
                <span class="sched-bar-label">
                  <span class="mono">{{ block.label }}</span>
                  <span v-if="barSpanDays(block) >= 2 && block.title" class="sched-bar-ref">
                    · {{ block.title }}
                  </span>
                </span>
              </button>

              <!-- Positioned booking bars -->
              <button
                v-for="booking in unit.visibleBookings"
                :key="unit.id + '-po-' + booking.id"
                type="button"
                class="sched-bar"
                :class="[barClass(booking.status), barClipClasses(booking)]"
                :style="barStyle(booking)"
                :disabled="booking.restricted"
                @mouseenter="showTooltip($event, booking, unit)"
                @mousemove="moveTooltip($event)"
                @mouseleave="hideTooltip"
                @focus="showTooltip($event, booking, unit)"
                @blur="hideTooltip"
                @click="handleBookingClick(booking)"
              >
                <span class="sched-bar-label">
                  <span class="mono">{{ booking.label }}</span>
                  <span v-if="!booking.restricted && barSpanDays(booking) >= 3 && booking.customerReference" class="sched-bar-ref">
                    · {{ booking.customerReference }}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Floating hover tooltip -->
    <div
      v-if="tooltip"
      class="sched-tooltip recharts-kpi-tooltip"
      :style="tooltipStyle"
      role="tooltip"
    >
      <div class="recharts-kpi-tooltip-date">
        <span class="mono">{{ tooltip.booking.label }}</span> · {{ tooltip.unit.serialNumber }}
      </div>
      <div class="sched-tt-status" :class="statusClass(tooltip.booking.status)">
        {{ statusLabel(tooltip.booking.status) }}
      </div>
      <template v-if="!tooltip.booking.restricted">
        <div class="sched-tt-line">{{ tooltip.booking.customerReference }}</div>
        <div v-if="tooltip.booking.siteAddress" class="sched-tt-muted">{{ tooltip.booking.siteAddress }}</div>
      </template>
      <div class="sched-tt-meta mono">
        {{ tooltip.booking.startDate }} → {{ tooltip.booking.endDate }} ({{ tooltip.booking.days }}d)
      </div>
      <div v-if="!tooltip.booking.restricted && tooltip.booking.total != null" class="sched-tt-total mono">
        {{ formatCurrency(tooltip.booking.total) }}
      </div>
    </div>

    <!-- Order Details Modal -->
    <transition name="modal">
      <po-details-modal
        v-if="selectedOrder"
        :po="selectedOrder"
        @close="selectedOrder = null"
        @updated="onModalUpdated"
        @request-extension="switchToExtension"
        @request-payment="switchToPayment"
      />
    </transition>

    <transition name="modal">
      <extension-modal
        v-if="extensionOrder"
        :order="extensionOrder"
        @close="extensionOrder = null"
        @updated="onModalUpdated"
      />
    </transition>

    <transition name="modal">
      <payment-modal
        v-if="paymentOrder"
        :order="paymentOrder"
        @close="paymentOrder = null"
        @updated="onModalUpdated"
      />
    </transition>

    <transition name="modal">
      <unit-maintenance-drawer
        v-if="drawerUnit"
        :unit="drawerUnit"
        @close="drawerUnit = null"
        @updated="onDrawerUpdated"
      />
    </transition>
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass, todayIsoOffset } from '../utils/format'
import { notify } from '../utils/notify'
import PoDetailsModal from '../components/allocations/PODetailsModal.vue'
import ExtensionModal from '../components/allocations/ExtensionModal.vue'
import PaymentModal from '../components/allocations/PaymentModal.vue'
import UnitMaintenanceDrawer from '../components/fleet/UnitMaintenanceDrawer.vue'

function addDaysIso(iso, delta) {
  const dt = new Date(`${iso}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

function diffDaysIso(fromIso, toIso) {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime()
  const b = new Date(`${toIso}T00:00:00Z`).getTime()
  return Math.round((b - a) / (1000 * 60 * 60 * 24))
}

export default {
  name: 'ScheduleView',
  components: {
    PoDetailsModal,
    ExtensionModal,
    PaymentModal,
    UnitMaintenanceDrawer
  },
  data() {
    return {
      loading: true,
      error: '',
      schedule: null,
      windowDays: 28,
      startDate: todayIsoOffset(-3),
      categoryFilter: 'ALL',
      statusFilter: 'ALL',
      searchQuery: '',
      statusTabs: [
        { label: 'All', value: 'ALL' },
        { label: 'Active', value: 'ACTIVE' },
        { label: 'Pending', value: 'PENDING' },
        { label: 'Maintenance', value: 'MAINTENANCE' },
        { label: 'Completed', value: 'COMPLETED' }
      ],
      tooltip: null,
      tooltipPos: { x: 0, y: 0 },
      selectedOrder: null,
      extensionOrder: null,
      paymentOrder: null,
      drawerUnit: null
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    shiftStep() {
      return this.windowDays === 14 ? 7 : 14
    },
    gridVars() {
      const colMin = this.windowDays === 14 ? '54px' : '36px'
      return {
        '--sched-days': this.windowDays,
        '--sched-col-min': colMin
      }
    },
    categories() {
      if (!this.schedule) return ['ALL']
      const set = new Set()
      this.schedule.units.forEach((u) => {
        if (u.plantInfo && u.plantInfo.category) {
          set.add(u.plantInfo.category)
        }
      })
      return ['ALL', ...Array.from(set).sort()]
    },
    filteredUnits() {
      if (!this.schedule) return []
      const q = this.searchQuery.trim().toLowerCase()
      return this.schedule.units
        .filter((u) => {
          if (this.categoryFilter !== 'ALL') {
            if (!u.plantInfo || u.plantInfo.category !== this.categoryFilter) return false
          }
          if (this.statusFilter === 'MAINTENANCE') {
            const hasMaint = (u.maintenanceBlocks && u.maintenanceBlocks.length > 0) || u.equipmentCondition !== 'SERVICEABLE'
            if (!hasMaint) return false
          }
          if (!q) return true
          const hay = [
            u.serialNumber,
            u.equipmentCondition,
            statusLabel(u.equipmentCondition),
            u.plantInfo && u.plantInfo.name,
            u.plantInfo && u.plantInfo.description,
            ...u.bookings.map((b) => `${b.label} ${b.customerReference} ${b.siteAddress}`),
            ...(u.maintenanceBlocks || []).map((m) => `${m.label} ${m.title}`)
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return hay.includes(q)
        })
        .map((u) => ({
          ...u,
          visibleBookings: this.statusFilter === 'MAINTENANCE' ? [] : u.bookings.filter((b) => this.matchesStatus(b)),
          visibleMaintenance:
            this.statusFilter === 'ALL' || this.statusFilter === 'MAINTENANCE'
              ? (u.maintenanceBlocks || [])
              : []
        }))
    },
    todayIndex() {
      if (!this.schedule) return -1
      return this.schedule.dates.findIndex((d) => d.isToday)
    },
    todayLineLeft() {
      if (this.todayIndex < 0 || !this.schedule) return '0%'
      return `${((this.todayIndex + 0.5) / this.schedule.days) * 100}%`
    },
    rangeLabel() {
      if (!this.schedule) return ''
      const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      const start = fmt.format(new Date(`${this.schedule.startDate}T00:00:00Z`))
      const end = fmt.format(new Date(`${this.schedule.endDate}T00:00:00Z`))
      return `${start} – ${end}`
    },
    tooltipStyle() {
      const x = Math.min(this.tooltipPos.x + 14, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 240)
      const y = Math.max(12, this.tooltipPos.y + 16)
      return {
        left: `${x}px`,
        top: `${y}px`
      }
    }
  },
  mounted() {
    this.loadSchedule()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    plural(n, word) {
      return n === 1 ? word : word + 's'
    },
    shortLocation(loc) {
      const map = { IN_STORE: 'In store', DISPATCHED: 'Out', RETURNED: 'Returned' }
      return map[loc] || loc
    },
    matchesStatus(b) {
      if (this.statusFilter === 'ALL') return true
      if (this.statusFilter === 'ACTIVE') return b.status === 'OPEN' || b.status === 'PENDING_EXTENSION' || b.status === 'RESERVED'
      if (this.statusFilter === 'PENDING') return b.status === 'PENDING' || b.status === 'PENDING_EXTENSION'
      if (this.statusFilter === 'COMPLETED') return b.status === 'CLOSED' || b.status === 'INVOICED'
      return true
    },
    setWindowDays(days) {
      if (this.windowDays === days) return
      this.windowDays = days
      this.loadSchedule()
    },
    shiftWindow(deltaDays) {
      this.startDate = addDaysIso(this.startDate, deltaDays)
      this.loadSchedule()
    },
    jumpToday() {
      this.startDate = todayIsoOffset(-3)
      this.loadSchedule()
    },
    resetFilters() {
      this.categoryFilter = 'ALL'
      this.statusFilter = 'ALL'
      this.searchQuery = ''
    },
    loadSchedule() {
      this.loading = true
      this.error = ''
      HTTP()
        .get('schedule', {
          params: {
            start: this.startDate,
            days: this.windowDays
          }
        })
        .then((res) => {
          this.schedule = res.data
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not load fleet schedule.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    barSpanDays(b) {
      if (!this.schedule) return 1
      const clampedStart = b.startDate < this.schedule.startDate ? this.schedule.startDate : b.startDate
      const clampedEnd = b.endDate > this.schedule.endDate ? this.schedule.endDate : b.endDate
      return Math.max(1, diffDaysIso(clampedStart, clampedEnd) + 1)
    },
    barStyle(b) {
      if (!this.schedule) return {}
      const total = this.schedule.days
      const rawStart = diffDaysIso(this.schedule.startDate, b.startDate)
      const rawEnd = diffDaysIso(this.schedule.startDate, b.endDate)
      const startIdx = Math.max(0, rawStart)
      const endIdx = Math.min(total - 1, rawEnd)
      const span = Math.max(1, endIdx - startIdx + 1)
      return {
        left: `calc(${(startIdx / total) * 100}% + 2px)`,
        width: `calc(${(span / total) * 100}% - 4px)`
      }
    },
    barClass(status) {
      return `is-${String(status || '').toLowerCase()}`
    },
    barClipClasses(b) {
      if (!this.schedule) return {}
      return {
        'clip-left': b.startDate < this.schedule.startDate,
        'clip-right': b.endDate > this.schedule.endDate
      }
    },
    showTooltip(evt, booking, unit) {
      const rect = evt.currentTarget.getBoundingClientRect()
      this.tooltip = { booking, unit }
      this.tooltipPos = {
        x: evt.clientX || rect.left + rect.width / 2,
        y: evt.clientY || rect.bottom
      }
    },
    moveTooltip(evt) {
      if (!this.tooltip) return
      this.tooltipPos = { x: evt.clientX, y: evt.clientY }
    },
    hideTooltip() {
      this.tooltip = null
    },
    handleBookingClick(booking) {
      if (booking.restricted) return
      this.hideTooltip()
      HTTP()
        .get(`sales/orders/${booking.id}`)
        .then((res) => {
          this.selectedOrder = res.data
        })
        .catch(() => notify('Failed to load order details.', 'error'))
    },
    startBooking(unit, dateIso) {
      const endIso = addDaysIso(dateIso, 3)
      const modelName = unit.plantInfo ? unit.plantInfo.name : ''
      this.$router.push({
        path: '/orders/new',
        query: {
          name: modelName,
          startDate: dateIso,
          endDate: endIso
        }
      })
    },
    openUnitDrawer(unit) {
      this.hideTooltip()
      this.drawerUnit = unit
    },
    onDrawerUpdated() {
      this.loadSchedule()
    },
    onModalUpdated() {
      this.selectedOrder = null
      this.extensionOrder = null
      this.paymentOrder = null
      this.loadSchedule()
    },
    switchToExtension(po) {
      this.selectedOrder = null
      this.extensionOrder = po
    },
    switchToPayment(po) {
      this.selectedOrder = null
      this.paymentOrder = po
    }
  }
}
</script>
