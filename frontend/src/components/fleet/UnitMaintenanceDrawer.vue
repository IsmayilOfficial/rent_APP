<template>
  <div
    class="drawer-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="'Condition & maintenance log for ' + unitSerial"
    @click.self="$emit('close')"
  >
    <div class="drawer-panel">
      <!-- Drawer Header -->
      <div class="drawer-head">
        <div style="min-width: 0;">
          <div class="drawer-kicker">
            <span class="mono">{{ unitSerial }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ unitModel }}</span>
          </div>
          <h2 class="drawer-title">Condition &amp; maintenance log</h2>
          <p class="drawer-sub">
            <span :class="statusClass(displayUnit.equipmentCondition)">
              {{ statusLabel(displayUnit.equipmentCondition) }}
            </span>
            <span aria-hidden="true"> · </span>
            <span :class="statusClass(displayUnit.location)">{{ statusLabel(displayUnit.location) }}</span>
            <span aria-hidden="true"> · </span>
            <span class="mono">{{ displayUnit.meterHours || 0 }} hrs</span>
          </p>
        </div>
        <div class="drawer-head-actions">
          <button type="button" class="btn btn-sm" :disabled="loading" @click="openPrintSheet">
            Print summary
          </button>
          <button
            v-if="isClerk"
            type="button"
            class="btn btn-primary btn-sm"
            @click="toggleComposer"
          >
            {{ showForm ? 'Cancel entry' : 'Log inspection' }}
          </button>
          <button type="button" class="modal-close" aria-label="Close drawer" @click="$emit('close')">&times;</button>
        </div>
      </div>

      <!-- Summary Strip -->
      <div class="drawer-stats">
        <div class="drawer-stat-cell">
          <span class="detail-label">Last check</span>
          <span class="detail-value mono">{{ summary.lastInspectionDate || 'None logged' }}</span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Open holds</span>
          <span class="detail-value mono" :style="summary.openCount > 0 ? 'color: var(--amber-ink);' : ''">
            {{ summary.openCount }}
          </span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Logged events</span>
          <span class="detail-value mono">{{ summary.totalLogs }}</span>
        </div>
        <div v-if="isClerk" class="drawer-stat-cell">
          <span class="detail-label">Service spend</span>
          <span class="detail-value mono">{{ formatCurrency(summary.totalCost || 0) }}</span>
        </div>
        <div v-else class="drawer-stat-cell">
          <span class="detail-label">Next blockout</span>
          <span class="detail-value mono">
            {{ displayUnit.nextScheduledBlockout ? displayUnit.nextScheduledBlockout.blockStartDate : 'None' }}
          </span>
        </div>
      </div>

      <!-- Drawer Scrollable Body -->
      <div class="drawer-body">
        <div v-if="error" class="alert-error" role="alert" style="margin-bottom: 16px;">
          {{ error }}
        </div>

        <!-- Clerk Log Form -->
        <form v-if="isClerk && showForm" class="maint-form" @submit.prevent="submitLog">
          <div class="maint-form-head">
            <h3 class="maint-section-title">
              {{ editingId ? 'Update maintenance record' : 'New inspection or service record' }}
            </h3>
            <span class="surface-meta">Updates unit condition &amp; schedule availability</span>
          </div>

          <div v-if="units && units.length > 0 && !editingId" class="field">
            <label class="field-label" for="maint-unit-select">Equipment unit</label>
            <select
              id="maint-unit-select"
              v-model.number="targetUnitId"
              class="select"
              @change="handleTargetUnitChange"
            >
              <option v-for="u in units" :key="u.id" :value="u.id">
                {{ u.serialNumber }} — {{ u.plantInfo ? u.plantInfo.name : 'Equipment' }} ({{ statusLabel(u.equipmentCondition) }})
              </option>
            </select>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="maint-type">Record type</label>
              <select id="maint-type" v-model="form.type" class="select">
                <option value="INSPECTION">Inspection</option>
                <option value="PREVENTIVE_SERVICE">Preventive service</option>
                <option value="REPAIR">Repair</option>
                <option value="DAMAGE_REPORT">Damage report</option>
              </select>
            </div>

            <div class="field">
              <label class="field-label" for="maint-status">Workflow status</label>
              <select id="maint-status" v-model="form.status" class="select">
                <option value="OPEN">Open hold</option>
                <option value="SCHEDULED">Scheduled maintenance</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="maint-title">Summary title</label>
            <input
              id="maint-title"
              v-model="form.title"
              class="input"
              type="text"
              maxlength="120"
              placeholder="e.g., Post-hire hydraulic check or 500-hour service"
              required
            />
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label class="field-label" for="maint-condition">Condition outcome</label>
              <select id="maint-condition" v-model="form.conditionAfter" class="select">
                <option value="SERVICEABLE">Serviceable</option>
                <option value="NEEDS_INSPECTION">Needs inspection</option>
                <option value="IN_MAINTENANCE">In maintenance</option>
                <option value="OUT_OF_SERVICE">Out of service</option>
              </select>
            </div>

            <div class="field">
              <label class="field-label" for="maint-date">Date</label>
              <input id="maint-date" v-model="form.performedAt" class="input mono" type="date" required />
            </div>

            <div class="field">
              <label class="field-label" for="maint-hours">Meter hours</label>
              <input
                id="maint-hours"
                v-model.number="form.meterHours"
                class="input mono"
                type="number"
                min="0"
                step="1"
              />
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="maint-tech">Technician / Inspector</label>
              <input
                id="maint-tech"
                v-model="form.technician"
                class="input"
                type="text"
                maxlength="80"
                placeholder="Inspector name"
              />
            </div>

            <div class="field">
              <label class="field-label" for="maint-cost">Service cost (€)</label>
              <input
                id="maint-cost"
                v-model.number="form.cost"
                class="input mono"
                type="number"
                min="0"
                step="0.01"
              />
            </div>
          </div>

          <div class="maint-blockout-box">
            <div class="maint-blockout-head">
              <div>
                <div class="field-label">Schedule calendar blockout (optional)</div>
                <div class="field-hint">Blocks this unit on the fleet schedule timeline and prevents conflicting orders.</div>
              </div>
              <button
                v-if="form.blockStartDate || form.blockEndDate"
                type="button"
                class="btn btn-sm"
                @click="clearBlockoutDates"
              >
                Clear dates
              </button>
            </div>
            <div class="form-grid-2" style="margin-top: 10px;">
              <div class="field">
                <label class="field-label" for="maint-block-start">Blockout start</label>
                <input id="maint-block-start" v-model="form.blockStartDate" class="input mono" type="date" />
              </div>
              <div class="field">
                <label class="field-label" for="maint-block-end">Blockout end</label>
                <input id="maint-block-end" v-model="form.blockEndDate" class="input mono" type="date" />
              </div>
            </div>
          </div>

          <div class="field">
            <span class="field-label">Inspection checklist</span>
            <div class="checklist-grid">
              <div v-for="(chk, idx) in form.checklist" :key="chk.item" class="checklist-row">
                <span class="checklist-item-name">{{ chk.item }}</span>
                <div class="segmented" role="group" :aria-label="chk.item">
                  <button
                    v-for="opt in ['PASS', 'FLAG', 'NA']"
                    :key="opt"
                    type="button"
                    class="seg-btn"
                    :class="{ 'is-active': chk.result === opt, 'is-flag': opt === 'FLAG' && chk.result === 'FLAG' }"
                    @click="setCheckResult(idx, opt)"
                  >
                    {{ opt === 'NA' ? 'N/A' : opt === 'PASS' ? 'Pass' : 'Flag' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="maint-notes">Inspection notes &amp; findings</label>
            <textarea
              id="maint-notes"
              v-model="form.notes"
              class="textarea"
              maxlength="400"
              placeholder="Document seal wear, fluid top-ups, parts replaced, or safety findings..."
            ></textarea>
          </div>

          <div class="maint-form-actions">
            <button type="button" class="btn" @click="cancelForm">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="saving">
              {{ saving ? 'Saving...' : editingId ? 'Save changes' : 'Save record' }}
            </button>
          </div>
        </form>

        <!-- Timeline Header -->
        <div class="maint-timeline-header">
          <h3 class="maint-section-title">Condition &amp; maintenance history</h3>
          <span v-if="!isClerk" class="surface-meta">Read-only status view</span>
        </div>

        <div v-if="loading" style="display: flex; flex-direction: column; gap: 12px;">
          <div v-for="n in 3" :key="n" class="skeleton-line" style="height: 54px;"></div>
        </div>

        <div v-else-if="logs.length === 0" class="empty-state" style="padding: 32px 16px;">
          <h4 class="empty-title">No maintenance logs yet</h4>
          <p class="empty-text">
            {{ isClerk ? 'Log a pre-dispatch check, return inspection, or scheduled service blockout.' : 'No service events have been recorded for this unit yet.' }}
          </p>
          <button v-if="isClerk && !showForm" type="button" class="btn btn-primary btn-sm" @click="openNewForm">
            Log first inspection
          </button>
        </div>

        <!-- Chronological History Timeline -->
        <ol v-else class="timeline-list">
          <li v-for="log in logs" :key="log.id" class="timeline-item">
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

              <div v-if="isClerk" class="timeline-actions">
                <button
                  v-if="log.status !== 'COMPLETED'"
                  type="button"
                  class="btn btn-primary btn-sm"
                  :disabled="busyLogId === log.id"
                  @click="completeLog(log)"
                >
                  Complete &amp; mark serviceable
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  :disabled="busyLogId === log.id"
                  @click="editLog(log)"
                >
                  Edit
                </button>
                <button
                  v-if="confirmDeleteId !== log.id"
                  type="button"
                  class="btn btn-sm"
                  :disabled="busyLogId === log.id"
                  @click="confirmDeleteId = log.id"
                >
                  Delete
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn-danger btn-sm"
                  :disabled="busyLogId === log.id"
                  @click="deleteLog(log)"
                >
                  Confirm delete
                </button>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </div>

    <!-- Printable Summary Sheet Overlay -->
    <div
      v-if="showPrintSheet"
      class="print-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Printable maintenance summary"
      @click.self="showPrintSheet = false"
    >
      <div class="print-sheet-panel">
        <div class="print-toolbar no-print">
          <div>
            <strong style="font-size: 14px;">Maintenance &amp; inspection report</strong>
            <span class="surface-meta" style="margin-left: 8px;">{{ unitSerial }} · Ready to print</span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" @click="triggerPrint">Print / Save PDF</button>
            <button type="button" class="btn btn-sm" @click="showPrintSheet = false">Close</button>
          </div>
        </div>

        <div class="print-document">
          <div class="print-doc-header">
            <div>
              <div class="print-brand">RentIt Depot · Maintenance &amp; Condition Summary</div>
              <h1 class="print-doc-title">{{ unitSerial }} — {{ unitModel }}</h1>
              <div class="print-doc-sub">
                {{ displayUnit.plantInfo ? displayUnit.plantInfo.description : '' }}
              </div>
            </div>
            <div class="print-doc-meta mono">
              <div>Generated: {{ printedDate }}</div>
              <div>Condition: {{ statusLabel(displayUnit.equipmentCondition) }}</div>
              <div>Location: {{ statusLabel(displayUnit.location) }}</div>
              <div>Meter: {{ displayUnit.meterHours || 0 }} hrs</div>
            </div>
          </div>

          <div class="print-kpi-row">
            <div class="print-kpi">
              <span class="detail-label">Current status</span>
              <span class="detail-value">{{ statusLabel(displayUnit.equipmentCondition) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Logged inspections</span>
              <span class="detail-value mono">{{ summary.totalLogs }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Open holds</span>
              <span class="detail-value mono">{{ summary.openCount }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">{{ isClerk ? 'Total service cost' : 'Last inspection' }}</span>
              <span class="detail-value mono">
                {{ isClerk ? formatCurrency(summary.totalCost || 0) : (summary.lastInspectionDate || '—') }}
              </span>
            </div>
          </div>

          <div v-if="latestChecklistLog" class="print-section">
            <h2 class="print-section-title">
              Latest inspection checklist ({{ latestChecklistLog.performedAt }} — {{ latestChecklistLog.title }})
            </h2>
            <table class="print-table">
              <thead>
                <tr>
                  <th>Inspection item</th>
                  <th style="width: 120px; text-align: right;">Result</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in latestChecklistLog.checklist" :key="c.item">
                  <td>{{ c.item }}</td>
                  <td class="mono" style="text-align: right; font-weight: 600;">
                    {{ c.result === 'NA' ? 'N/A' : c.result === 'PASS' ? 'PASS' : 'FLAGGED' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="print-section">
            <h2 class="print-section-title">Service &amp; inspection log</h2>
            <table v-if="logs.length" class="print-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Title &amp; Notes</th>
                  <th>Outcome</th>
                  <th>Status</th>
                  <th class="num">Hours</th>
                  <th v-if="isClerk" class="num">Cost</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="log in logs" :key="'pr-' + log.id">
                  <td class="mono nowrap">{{ log.performedAt }}</td>
                  <td class="nowrap">{{ statusLabel(log.type) }}</td>
                  <td>
                    <div style="font-weight: 600;">{{ log.title }}</div>
                    <div v-if="log.blockStartDate && log.blockEndDate" class="mono" style="font-size: 11px; color: var(--ink-secondary);">
                      Schedule blockout: {{ log.blockStartDate }} to {{ log.blockEndDate }}
                    </div>
                    <div v-if="log.notes" style="font-size: 11px; color: var(--ink-secondary);">{{ log.notes }}</div>
                  </td>
                  <td class="nowrap">{{ statusLabel(log.conditionAfter) }}</td>
                  <td class="nowrap">{{ logStatusLabel(log) }}</td>
                  <td class="num mono">{{ log.meterHours || 0 }}</td>
                  <td v-if="isClerk" class="num mono">{{ log.cost > 0 ? formatCurrency(log.cost) : '—' }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else style="font-size: 12px; color: var(--ink-muted);">No maintenance records logged for this unit.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import auth from '../auth/auth'
import { formatCurrency, statusLabel, statusClass, todayIsoOffset } from '../../utils/format'
import { notify } from '../../utils/notify'

const DEFAULT_CHECKLIST = [
  'Hydraulic hoses & couplings',
  'Tracks / tires & undercarriage',
  'Engine fluids, filters & coolant',
  'Safety interlocks, lights & beacon',
  'Bucket, pins & structural frame'
]

function freshChecklist() {
  return DEFAULT_CHECKLIST.map((item) => ({ item, result: 'PASS' }))
}

export default {
  name: 'UnitMaintenanceDrawer',
  props: {
    unit: {
      type: Object,
      required: true
    },
    units: {
      type: Array,
      default: () => []
    },
    initialLogForm: {
      type: Boolean,
      default: false
    },
    initialEditLogId: {
      type: Number,
      default: null
    }
  },
  data() {
    return {
      loading: true,
      saving: false,
      busyLogId: null,
      confirmDeleteId: null,
      error: '',
      targetUnitId: this.unit ? this.unit.id : null,
      unitDetail: null,
      logs: [],
      summary: {
        totalLogs: 0,
        openCount: 0,
        totalCost: 0,
        lastInspectionDate: null
      },
      showForm: false,
      editingId: null,
      showPrintSheet: false,
      form: {
        type: 'INSPECTION',
        title: '',
        conditionAfter: 'SERVICEABLE',
        status: 'OPEN',
        performedAt: todayIsoOffset(0),
        blockStartDate: '',
        blockEndDate: '',
        meterHours: 0,
        cost: 0,
        technician: '',
        notes: '',
        checklist: freshChecklist()
      }
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    selectedListUnit() {
      if (Array.isArray(this.units) && this.units.length && this.targetUnitId) {
        return this.units.find((u) => u.id === this.targetUnitId) || null
      }
      return null
    },
    displayUnit() {
      return this.unitDetail || this.selectedListUnit || this.unit
    },
    unitSerial() {
      return this.displayUnit.serialNumber || 'Unit'
    },
    unitModel() {
      return this.displayUnit.plantInfo ? this.displayUnit.plantInfo.name : 'Equipment'
    },
    latestChecklistLog() {
      return this.logs.find((l) => Array.isArray(l.checklist) && l.checklist.length > 0) || null
    },
    printedDate() {
      return todayIsoOffset(0)
    }
  },
  mounted() {
    this.loadHistory().then(() => {
      if (this.initialEditLogId && this.isClerk) {
        const match = this.logs.find((l) => l.id === this.initialEditLogId)
        if (match) {
          this.editLog(match)
          return
        }
      }
      if (this.initialLogForm && this.isClerk) {
        this.openNewForm()
      }
    })
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    loadHistory() {
      const id = this.targetUnitId || (this.unit && this.unit.id)
      this.loading = true
      this.error = ''
      return HTTP()
        .get(`fleet/units/${id}/maintenance`)
        .then((res) => {
          this.unitDetail = res.data.unit
          this.logs = res.data.logs || []
          this.summary = res.data.summary || this.summary
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not load maintenance history.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    handleTargetUnitChange() {
      this.loadHistory().then(() => {
        if (this.unitDetail) {
          this.form.meterHours = this.unitDetail.meterHours || 0
        }
      })
    },
    toggleComposer() {
      if (this.showForm) {
        this.cancelForm()
      } else {
        this.openNewForm()
      }
    },
    openNewForm() {
      this.editingId = null
      this.error = ''
      this.form = {
        type: 'INSPECTION',
        title: '',
        conditionAfter: 'SERVICEABLE',
        status: 'COMPLETED',
        performedAt: todayIsoOffset(0),
        blockStartDate: '',
        blockEndDate: '',
        meterHours: this.displayUnit.meterHours || 0,
        cost: 0,
        technician: auth.getUserName(),
        notes: '',
        checklist: freshChecklist()
      }
      this.showForm = true
    },
    editLog(log) {
      this.editingId = log.id
      this.error = ''
      this.form = {
        type: log.type || 'INSPECTION',
        title: log.title || '',
        conditionAfter: log.conditionAfter || 'SERVICEABLE',
        status: log.status || 'OPEN',
        performedAt: log.performedAt || todayIsoOffset(0),
        blockStartDate: log.blockStartDate || '',
        blockEndDate: log.blockEndDate || '',
        meterHours: typeof log.meterHours === 'number' ? log.meterHours : (this.displayUnit.meterHours || 0),
        cost: typeof log.cost === 'number' ? log.cost : 0,
        technician: log.technician || auth.getUserName(),
        notes: log.notes || '',
        checklist:
          Array.isArray(log.checklist) && log.checklist.length
            ? log.checklist.map((c) => ({ item: c.item, result: c.result }))
            : freshChecklist()
      }
      this.showForm = true
    },
    cancelForm() {
      this.showForm = false
      this.editingId = null
      this.error = ''
    },
    clearBlockoutDates() {
      this.form.blockStartDate = ''
      this.form.blockEndDate = ''
    },
    setCheckResult(idx, result) {
      this.$set(this.form.checklist[idx], 'result', result)
    },
    submitLog() {
      this.error = ''
      if (!this.form.title.trim()) {
        this.error = 'Enter a summary title for this inspection or service record.'
        return
      }
      if ((this.form.blockStartDate && !this.form.blockEndDate) || (!this.form.blockStartDate && this.form.blockEndDate)) {
        this.error = 'Provide both blockout start and end dates, or clear both.'
        return
      }
      this.saving = true
      const payload = {
        ...this.form,
        title: this.form.title.trim(),
        notes: this.form.notes.trim(),
        technician: this.form.technician.trim()
      }
      const activeId = this.targetUnitId || this.unit.id
      const req = this.editingId
        ? HTTP().patch(`fleet/maintenance/${this.editingId}`, payload)
        : HTTP().post(`fleet/units/${activeId}/maintenance`, payload)

      req
        .then((res) => {
          notify(this.editingId ? 'Maintenance record updated.' : 'Maintenance record saved.', 'success')
          this.showForm = false
          this.editingId = null
          this.$emit('updated', res.data.unit)
          return this.loadHistory()
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not save maintenance record.'
        })
        .finally(() => {
          this.saving = false
        })
    },
    completeLog(log) {
      this.busyLogId = log.id
      this.error = ''
      HTTP()
        .patch(`fleet/maintenance/${log.id}`, {
          status: 'COMPLETED',
          conditionAfter: 'SERVICEABLE',
          checklist: Array.isArray(log.checklist)
            ? log.checklist.map((c) => ({ item: c.item, result: c.result === 'FLAG' ? 'PASS' : c.result }))
            : []
        })
        .then((res) => {
          notify(`${this.unitSerial} cleared and marked serviceable.`, 'success')
          this.$emit('updated', res.data.unit)
          return this.loadHistory()
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not complete record.'
        })
        .finally(() => {
          this.busyLogId = null
        })
    },
    deleteLog(log) {
      this.busyLogId = log.id
      this.error = ''
      HTTP()
        .delete(`fleet/maintenance/${log.id}`)
        .then((res) => {
          this.confirmDeleteId = null
          notify('Maintenance record removed.', 'success')
          this.$emit('updated', res.data.unit)
          return this.loadHistory()
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not delete record.'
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
    },
    openPrintSheet() {
      this.showPrintSheet = true
    },
    triggerPrint() {
      if (typeof window !== 'undefined' && window.print) {
        window.print()
      }
    }
  }
}
</script>
