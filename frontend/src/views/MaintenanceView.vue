<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Maintenance &amp; inspections</h1>
        <p class="page-subtitle">
          {{
            isClerk
              ? 'Log pre-dispatch inspections, resolve workshop holds, and review condition history across every machine.'
              : 'Track active workshop holds, scheduled service windows, and chronological inspection records across the fleet.'
          }}
        </p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-sm" :disabled="loading" @click="fetchMaintenance">
          Refresh
        </button>
        <button
          v-if="isClerk"
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="loading || units.length === 0"
          @click="openComposerDrawer"
        >
          Log inspection
        </button>
      </div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- 4-Cell Summary Strip -->
    <section class="kpi-grid" aria-label="Fleet maintenance key metrics">
      <button type="button" class="kpi-cell" @click="applyStatusFilter('ALL')">
        <div class="kpi-top">
          <span class="kpi-label">Fleet serviceable</span>
          <span class="kpi-delta" :class="summary.attentionUnits > 0 ? 'is-amber' : 'is-up'">
            {{ summary.attentionUnits > 0 ? `${summary.attentionUnits} attention` : 'All ready' }}
          </span>
        </div>
        <div class="kpi-value">{{ summary.serviceableUnits }} / {{ summary.totalUnits }}</div>
        <div class="kpi-sub">
          {{
            summary.inMaintenanceUnits + summary.outOfServiceUnits > 0
              ? `${summary.inMaintenanceUnits + summary.outOfServiceUnits} blocked from dispatch`
              : 'All store units dispatchable'
          }}
        </div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatusFilter('ACTIVE')">
        <div class="kpi-top">
          <span class="kpi-label">Active holds &amp; service</span>
          <span class="kpi-delta" :class="summary.activeHoldsCount > 0 ? 'is-amber' : 'is-flat'">
            {{ summary.scheduledCount }} scheduled
          </span>
        </div>
        <div class="kpi-value" :class="{ 'is-amber': summary.activeHoldsCount > 0 }">
          {{ summary.activeHoldsCount }}
        </div>
        <div class="kpi-sub">
          {{ summary.openCount }} open hold{{ summary.openCount === 1 ? '' : 's' }} ·
          {{ summary.needsInspectionUnits }} awaiting check
        </div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatusFilter('FLAGGED')">
        <div class="kpi-top">
          <span class="kpi-label">Flagged check items</span>
          <span class="kpi-delta" :class="summary.flaggedChecksCount > 0 ? 'is-down' : 'is-up'">
            {{ summary.flaggedChecksCount > 0 ? 'Needs resolution' : 'Nominal' }}
          </span>
        </div>
        <div class="kpi-value">{{ summary.flaggedChecksCount }}</div>
        <div class="kpi-sub">
          Across {{ flaggedLogsCount }} record{{ flaggedLogsCount === 1 ? '' : 's' }} in ledger
        </div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatusFilter('COMPLETED')">
        <div class="kpi-top">
          <span class="kpi-label">{{ isClerk ? 'Total service spend' : 'Logged records' }}</span>
          <span class="kpi-delta is-flat">{{ summary.completedCount }} completed</span>
        </div>
        <div class="kpi-value">
          {{ isClerk ? formatCurrency(summary.totalCost || 0) : summary.totalLogs }}
        </div>
        <div class="kpi-sub">
          {{ summary.totalLogs }} total history event{{ summary.totalLogs === 1 ? '' : 's' }}
        </div>
      </button>
    </section>

    <!-- Main Split: Fleet Inspection History Timeline + Unit Readiness Panel -->
    <div class="maint-workspace-split">
      <!-- Left: Chronological History Timeline -->
      <section class="surface">
        <div class="surface-header">
          <h2 class="surface-title">Condition &amp; inspection history</h2>
          <span class="surface-meta mono">
            {{ filteredLogs.length }} of {{ logs.length }} record{{ logs.length === 1 ? '' : 's' }}
          </span>
        </div>

        <div class="toolbar maint-toolbar">
          <div class="maint-toolbar-row">
            <div class="segmented" role="tablist" aria-label="Filter logs by status">
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-active': statusFilter === 'ALL' }"
                @click="statusFilter = 'ALL'"
              >
                All <span class="seg-count">{{ logs.length }}</span>
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-active': statusFilter === 'ACTIVE' }"
                @click="statusFilter = 'ACTIVE'"
              >
                Active <span class="seg-count">{{ summary.activeHoldsCount }}</span>
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-active': statusFilter === 'FLAGGED' }"
                @click="statusFilter = 'FLAGGED'"
              >
                Flagged <span class="seg-count">{{ flaggedLogsCount }}</span>
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-active': statusFilter === 'COMPLETED' }"
                @click="statusFilter = 'COMPLETED'"
              >
                Completed <span class="seg-count">{{ summary.completedCount }}</span>
              </button>
            </div>

            <input
              v-model="search"
              type="search"
              class="input search-input maint-search-input"
              aria-label="Search maintenance logs"
              placeholder="Search serial, title, findings..."
            />
          </div>

          <div class="maint-toolbar-filters">
            <select
              v-model="typeFilter"
              class="select maint-filter-select"
              aria-label="Filter by record type"
            >
              <option value="ALL">All types</option>
              <option value="INSPECTION">Inspection</option>
              <option value="PREVENTIVE_SERVICE">Preventive service</option>
              <option value="REPAIR">Repair</option>
              <option value="DAMAGE_REPORT">Damage report</option>
            </select>

            <select
              v-model="unitFilter"
              class="select maint-filter-select"
              aria-label="Filter by equipment unit"
            >
              <option value="ALL">All units</option>
              <option v-for="u in units" :key="u.id" :value="String(u.id)">
                {{ u.serialNumber }} · {{ u.plantInfo ? u.plantInfo.name : 'Unit' }}
              </option>
            </select>

            <button
              v-if="hasActiveFilters"
              type="button"
              class="btn btn-ghost btn-sm"
              @click="resetFilters"
            >
              Clear
            </button>
          </div>
        </div>

        <div class="surface-body">
          <div v-if="loading && logs.length === 0" style="display: flex; flex-direction: column; gap: 14px;">
            <div v-for="n in 4" :key="n" class="skeleton-line" style="height: 68px;"></div>
          </div>

          <div v-else-if="filteredLogs.length === 0" class="empty-state" style="padding: 40px 16px;">
            <h3 class="empty-title">No matching maintenance records</h3>
            <p class="empty-text">
              Adjust your status, record type, or unit filters to review other condition logs.
            </p>
            <div style="display: flex; justify-content: center; gap: 8px;">
              <button
                v-if="hasActiveFilters"
                type="button"
                class="btn btn-sm"
                @click="resetFilters"
              >
                Reset filters
              </button>
              <button
                v-if="isClerk && units.length > 0"
                type="button"
                class="btn btn-primary btn-sm"
                @click="openComposerDrawer"
              >
                Log inspection
              </button>
            </div>
          </div>

          <ol v-else class="timeline-list">
            <li v-for="log in filteredLogs" :key="log.id" class="timeline-item">
              <div class="timeline-rail" aria-hidden="true">
                <span
                  class="timeline-node"
                  :class="'is-' + String(log.status === 'COMPLETED' ? log.conditionAfter : log.status).toLowerCase()"
                ></span>
              </div>

              <div class="timeline-content">
                <div class="timeline-top">
                  <div class="timeline-meta-line">
                    <span class="mono timeline-date">{{ log.performedAt }}</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      class="fleet-serial-link mono"
                      style="font-weight: 600;"
                      @click="openUnitById(log.plantItemId)"
                    >
                      {{ log.unitSerial }}
                    </button>
                    <span>{{ log.unitModel }}</span>
                    <span aria-hidden="true">·</span>
                    <span class="timeline-type">{{ statusLabel(log.type) }}</span>
                    <span aria-hidden="true">·</span>
                    <span :class="logStatusClass(log)">{{ logStatusLabel(log) }}</span>
                  </div>
                  <span class="mono timeline-outcome" :class="statusClass(log.conditionAfter)">
                    {{ statusLabel(log.conditionAfter) }}
                  </span>
                </div>

                <div class="timeline-title">{{ log.title }}</div>

                <div class="timeline-subline">
                  <span class="mono">{{ log.meterHours || 0 }} hrs</span>
                  <template v-if="isClerk && log.technician">
                    <span aria-hidden="true">·</span>
                    <span>Tech: {{ log.technician }}</span>
                  </template>
                  <template v-if="isClerk && log.cost > 0">
                    <span aria-hidden="true">·</span>
                    <span class="mono">{{ formatCurrency(log.cost) }}</span>
                  </template>
                  <template v-if="log.blockStartDate && log.blockEndDate">
                    <span aria-hidden="true">·</span>
                    <span class="mono" style="color: var(--amber-ink);">
                      Blocked {{ log.blockStartDate }} → {{ log.blockEndDate }}
                    </span>
                  </template>
                </div>

                <div v-if="log.checklist && log.checklist.length" class="timeline-checklist">
                  <div
                    v-for="c in log.checklist"
                    :key="c.item"
                    class="timeline-check-row"
                  >
                    <span class="timeline-check-label">{{ c.item }}</span>
                    <span
                      class="mono timeline-check-val"
                      :class="'is-' + String(c.result).toLowerCase()"
                    >
                      {{ c.result === 'NA' ? 'N/A' : c.result === 'PASS' ? 'Pass' : 'Flagged' }}
                    </span>
                  </div>
                </div>

                <p v-if="log.notes" class="timeline-notes">{{ log.notes }}</p>

                <div class="timeline-actions">
                  <button
                    type="button"
                    class="btn btn-sm"
                    @click="openUnitById(log.plantItemId)"
                  >
                    Unit drawer
                  </button>
                  <template v-if="isClerk">
                    <button
                      v-if="log.status !== 'COMPLETED'"
                      type="button"
                      class="btn btn-primary btn-sm"
                      :disabled="busyLogId === log.id"
                      @click="quickResolveLog(log)"
                    >
                      {{ busyLogId === log.id ? 'Updating...' : 'Complete & mark serviceable' }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      :disabled="busyLogId === log.id"
                      @click="openUnitForEdit(log)"
                    >
                      Edit
                    </button>
                  </template>
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- Right: Fleet Readiness by Machine -->
      <aside class="surface" aria-label="Fleet unit readiness">
        <div class="surface-header">
          <h2 class="surface-title">Unit readiness</h2>
          <span class="surface-meta">{{ units.length }} machines</span>
        </div>

        <div v-if="loading && units.length === 0" class="surface-body" style="display: flex; flex-direction: column; gap: 10px;">
          <div v-for="n in 5" :key="n" class="skeleton-line" style="height: 44px;"></div>
        </div>

        <div v-else class="action-list">
          <div
            v-for="u in sortedUnits"
            :key="u.id"
            class="action-row"
          >
            <div class="action-info">
              <div class="action-title" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <button
                  type="button"
                  class="fleet-serial-link mono"
                  @click="openUnitDrawer(u, false)"
                >
                  {{ u.serialNumber }}
                </button>
                <span aria-hidden="true">·</span>
                <span>{{ u.plantInfo ? u.plantInfo.name : 'Equipment' }}</span>
              </div>
              <div class="action-meta">
                <span :class="statusClass(u.equipmentCondition)">
                  {{ statusLabel(u.equipmentCondition) }}
                </span>
                <span aria-hidden="true">·</span>
                <span class="mono">{{ u.meterHours || 0 }} hrs</span>
                <span aria-hidden="true">·</span>
                <span :class="statusClass(u.location)">{{ statusLabel(u.location) }}</span>
                <template v-if="u.nextScheduledBlockout">
                  <span aria-hidden="true">·</span>
                  <span class="mono" style="color: var(--amber-ink);">
                    Blocked {{ u.nextScheduledBlockout.blockStartDate }}
                  </span>
                </template>
                <template v-else-if="u.latestMaintenance">
                  <span aria-hidden="true">·</span>
                  <span class="mono">Last {{ u.latestMaintenance.performedAt }}</span>
                </template>
              </div>
            </div>

            <div class="row-actions">
              <button
                type="button"
                class="btn btn-sm"
                :class="u.openMaintenanceCount > 0 && isClerk ? 'btn-primary' : ''"
                @click="openUnitDrawer(u, false)"
              >
                {{ isClerk ? (u.openMaintenanceCount > 0 ? `Inspect (${u.openMaintenanceCount})` : 'Log') : 'Status' }}
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- Unit Maintenance Detail Drawer & Printable Summary -->
    <UnitMaintenanceDrawer
      v-if="drawerUnit"
      :key="drawerKey"
      :unit="drawerUnit"
      :units="drawerAllowUnitSelect ? units : []"
      :initial-log-form="drawerInitialForm"
      :initial-edit-log-id="drawerEditLogId"
      @close="closeDrawer"
      @updated="handleDrawerUpdated"
    />
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../utils/format'
import { notify } from '../utils/notify'
import UnitMaintenanceDrawer from '../components/fleet/UnitMaintenanceDrawer.vue'

const CONDITION_PRIORITY = {
  OUT_OF_SERVICE: 0,
  IN_MAINTENANCE: 1,
  NEEDS_INSPECTION: 2,
  SERVICEABLE: 3
}

export default {
  name: 'MaintenanceView',
  components: { UnitMaintenanceDrawer },
  data() {
    return {
      loading: true,
      error: '',
      busyLogId: null,
      units: [],
      logs: [],
      summary: {
        totalUnits: 0,
        serviceableUnits: 0,
        attentionUnits: 0,
        inMaintenanceUnits: 0,
        needsInspectionUnits: 0,
        outOfServiceUnits: 0,
        totalLogs: 0,
        openCount: 0,
        scheduledCount: 0,
        activeHoldsCount: 0,
        completedCount: 0,
        flaggedChecksCount: 0,
        totalCost: null
      },
      statusFilter: 'ALL',
      typeFilter: 'ALL',
      unitFilter: 'ALL',
      search: '',
      drawerUnit: null,
      drawerInitialForm: false,
      drawerAllowUnitSelect: false,
      drawerEditLogId: null,
      drawerSeq: 0
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    drawerKey() {
      return `maint-drawer-${this.drawerUnit ? this.drawerUnit.id : 'none'}-${this.drawerSeq}`
    },
    flaggedLogsCount() {
      return this.logs.filter((l) => l.flaggedCount > 0).length
    },
    hasActiveFilters() {
      return (
        this.statusFilter !== 'ALL' ||
        this.typeFilter !== 'ALL' ||
        this.unitFilter !== 'ALL' ||
        Boolean(this.search.trim())
      )
    },
    sortedUnits() {
      return [...this.units].sort((a, b) => {
        const pa = CONDITION_PRIORITY[a.equipmentCondition] ?? 9
        const pb = CONDITION_PRIORITY[b.equipmentCondition] ?? 9
        if (pa !== pb) return pa - pb
        return String(a.serialNumber || '').localeCompare(String(b.serialNumber || ''))
      })
    },
    filteredLogs() {
      const q = this.search.trim().toLowerCase()
      return this.logs.filter((log) => {
        if (this.statusFilter === 'ACTIVE' && log.status === 'COMPLETED') return false
        if (this.statusFilter === 'COMPLETED' && log.status !== 'COMPLETED') return false
        if (this.statusFilter === 'FLAGGED' && !(log.flaggedCount > 0)) return false
        if (this.typeFilter !== 'ALL' && log.type !== this.typeFilter) return false
        if (this.unitFilter !== 'ALL' && String(log.plantItemId) !== this.unitFilter) return false
        if (q) {
          const checklistText = Array.isArray(log.checklist)
            ? log.checklist.map((c) => `${c.item} ${c.result}`).join(' ')
            : ''
          const hay = [
            log.unitSerial,
            log.unitModel,
            log.title,
            log.notes,
            log.technician,
            log.performedAt,
            statusLabel(log.type),
            statusLabel(log.conditionAfter),
            checklistText
          ]
            .join(' ')
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
    }
  },
  mounted() {
    if (this.$route.query.unitId) {
      this.unitFilter = String(this.$route.query.unitId)
    }
    if (this.$route.query.status) {
      this.statusFilter = String(this.$route.query.status).toUpperCase()
    }
    this.fetchMaintenance()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    fetchMaintenance() {
      this.loading = true
      this.error = ''
      return HTTP()
        .get('fleet/maintenance')
        .then((res) => {
          const data = res.data || {}
          this.units = Array.isArray(data.units) ? data.units : []
          this.logs = Array.isArray(data.logs) ? data.logs : []
          if (data.summary) {
            this.summary = data.summary
          }
          if (this.drawerUnit) {
            const refreshed = this.units.find((u) => u.id === this.drawerUnit.id)
            if (refreshed) this.drawerUnit = refreshed
          }
        })
        .catch(() => {
          this.error = 'Could not load maintenance & inspection logs.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    applyStatusFilter(status) {
      this.statusFilter = status
    },
    resetFilters() {
      this.statusFilter = 'ALL'
      this.typeFilter = 'ALL'
      this.unitFilter = 'ALL'
      this.search = ''
    },
    openComposerDrawer() {
      const target =
        this.sortedUnits.find((u) => String(u.id) === this.unitFilter) ||
        this.sortedUnits[0] ||
        null
      if (!target) return
      this.drawerSeq += 1
      this.drawerUnit = target
      this.drawerInitialForm = true
      this.drawerAllowUnitSelect = true
      this.drawerEditLogId = null
    },
    openUnitDrawer(unit, openForm = false) {
      this.drawerSeq += 1
      this.drawerUnit = unit
      this.drawerInitialForm = openForm
      this.drawerAllowUnitSelect = false
      this.drawerEditLogId = null
    },
    openUnitById(unitId) {
      const unit = this.units.find((u) => u.id === unitId)
      if (unit) {
        this.openUnitDrawer(unit, false)
      }
    },
    openUnitForEdit(log) {
      const unit = this.units.find((u) => u.id === log.plantItemId)
      if (!unit) return
      this.drawerSeq += 1
      this.drawerUnit = unit
      this.drawerInitialForm = false
      this.drawerAllowUnitSelect = false
      this.drawerEditLogId = log.id
    },
    closeDrawer() {
      this.drawerUnit = null
      this.drawerInitialForm = false
      this.drawerAllowUnitSelect = false
      this.drawerEditLogId = null
    },
    handleDrawerUpdated() {
      this.fetchMaintenance()
    },
    quickResolveLog(log) {
      this.busyLogId = log.id
      HTTP()
        .patch(`fleet/maintenance/${log.id}`, {
          status: 'COMPLETED',
          conditionAfter: 'SERVICEABLE',
          checklist: Array.isArray(log.checklist)
            ? log.checklist.map((c) => ({ item: c.item, result: c.result === 'FLAG' ? 'PASS' : c.result }))
            : []
        })
        .then(() => {
          notify(`${log.unitSerial} cleared and marked serviceable.`, 'success')
          return this.fetchMaintenance()
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not complete record.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.busyLogId = null
        })
    },
    logStatusLabel(log) {
      if (log.status === 'COMPLETED') return 'Completed'
      if (log.status === 'SCHEDULED') return 'Scheduled'
      return 'Open hold'
    },
    logStatusClass(log) {
      if (log.status === 'COMPLETED') return 'status-text status-open'
      if (log.status === 'SCHEDULED') return 'status-text status-in_maintenance'
      return 'status-text status-needs_inspection'
    }
  }
}
</script>
