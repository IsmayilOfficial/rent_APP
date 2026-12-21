<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Billing &amp; invoices</h1>
        <p class="page-subtitle">
          {{
            isClerk
              ? 'Issue itemized invoices, adjust surcharges and tax, filter the financial ledger, and export statements.'
              : 'Review itemized rental invoices, inspect financial statements, export CSV records, and settle balances.'
          }}
        </p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-sm" :disabled="loading || exporting" @click="exportCsv">
          {{ exporting ? 'Exporting...' : 'Export CSV' }}
        </button>
        <button type="button" class="btn btn-sm" :disabled="loading" @click="loadLedger">
          Refresh
        </button>
        <button
          v-if="isClerk && readyOrders.length > 0"
          type="button"
          class="btn btn-primary btn-sm"
          @click="openIssueDrawer(readyOrders[0].id)"
        >
          Issue invoice
        </button>
      </div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- 4-Cell Financial KPI Strip -->
    <section class="kpi-grid" aria-label="Financial ledger summary">
      <button type="button" class="kpi-cell" @click="applyStatus('PAID')">
        <div class="kpi-top">
          <span class="kpi-label">Collected revenue</span>
          <span class="kpi-delta is-up">{{ summary.collectedCount }} settled</span>
        </div>
        <div class="kpi-value">{{ formatCurrency(summary.collectedTotal) }}</div>
        <div class="kpi-sub">
          Net {{ formatCurrency(summary.netSubtotal) }} · Tax {{ formatCurrency(summary.totalTax) }}
        </div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatus('UNPAID')">
        <div class="kpi-top">
          <span class="kpi-label">Outstanding balance</span>
          <span class="kpi-delta" :class="summary.outstandingCount > 0 ? 'is-amber' : 'is-up'">
            {{ summary.outstandingCount }} open
          </span>
        </div>
        <div class="kpi-value" :class="{ 'is-amber': summary.outstandingCount > 0 }">
          {{ formatCurrency(summary.outstandingTotal) }}
        </div>
        <div class="kpi-sub">Awaiting remittance confirmation</div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatus('OVERDUE')">
        <div class="kpi-top">
          <span class="kpi-label">Overdue balance</span>
          <span class="kpi-delta" :class="summary.overdueCount > 0 ? 'is-down' : 'is-up'">
            {{ summary.overdueCount > 0 ? `${summary.overdueCount} past due` : 'On schedule' }}
          </span>
        </div>
        <div class="kpi-value" :class="{ 'is-red': summary.overdueCount > 0 }">
          {{ formatCurrency(summary.overdueTotal) }}
        </div>
        <div class="kpi-sub">Past payment due date</div>
      </button>

      <button
        type="button"
        class="kpi-cell"
        @click="isClerk ? applyStatus('READY') : applyStatus('ALL')"
      >
        <div class="kpi-top">
          <span class="kpi-label">{{ isClerk ? 'Ready to invoice' : 'Total billed' }}</span>
          <span class="kpi-delta is-flat">
            {{ isClerk ? `${summary.readyToInvoiceCount} returned` : `${summary.totalInvoices} invoices` }}
          </span>
        </div>
        <div class="kpi-value">
          {{ isClerk ? formatCurrency(summary.readyToInvoiceTotal) : formatCurrency(summary.totalBilled) }}
        </div>
        <div class="kpi-sub">
          {{
            isClerk
              ? (summary.readyToInvoiceCount > 0 ? 'Returned rentals awaiting billing' : 'All returns invoiced')
              : `${summary.collectedCount} paid · ${summary.outstandingCount} due`
          }}
        </div>
      </button>
    </section>

    <!-- Returned Orders Notice Banner for Clerks -->
    <div
      v-if="isClerk && readyOrders.length > 0 && statusFilter !== 'READY'"
      class="alert-amber billing-ready-banner"
    >
      <span>
        <strong>{{ readyOrders.length }} returned order{{ readyOrders.length === 1 ? '' : 's' }}</strong>
        ready for itemized billing ({{ formatCurrency(summary.readyToInvoiceTotal) }} estimated).
      </span>
      <div style="display: flex; gap: 8px;">
        <button type="button" class="btn btn-sm" @click="applyStatus('READY')">View queue</button>
        <button type="button" class="btn btn-primary btn-sm" @click="openIssueDrawer(readyOrders[0].id)">
          Issue itemized invoice
        </button>
      </div>
    </div>

    <!-- Main Ledger Surface -->
    <section class="surface">
      <div class="toolbar maint-toolbar">
        <div class="maint-toolbar-row">
          <div class="segmented" role="tablist" aria-label="Filter invoices by status">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              type="button"
              class="seg-btn"
              :class="{ 'is-active': statusFilter === tab.value }"
              @click="applyStatus(tab.value)"
            >
              <span>{{ tab.label }}</span>
              <span class="seg-count">{{ countForTab(tab.value) }}</span>
            </button>
          </div>

          <input
            v-model="searchQuery"
            type="search"
            class="input search-input maint-search-input"
            aria-label="Search invoices ledger"
            placeholder="Search INV #, PO, customer, item..."
            @input="onFilterInput"
          />
        </div>

        <div class="maint-toolbar-filters">
          <label class="billing-date-filter">
            <span class="surface-meta">Issued from</span>
            <input
              v-model="fromDate"
              type="date"
              class="input mono billing-date-input"
              aria-label="Issued from date"
              @change="loadLedger"
            />
          </label>
          <label class="billing-date-filter">
            <span class="surface-meta">to</span>
            <input
              v-model="toDate"
              type="date"
              class="input mono billing-date-input"
              aria-label="Issued to date"
              @change="loadLedger"
            />
          </label>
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

      <div v-if="loading && invoices.length === 0" class="surface-body" style="display: flex; flex-direction: column; gap: 12px;">
        <div v-for="n in 4" :key="n" class="skeleton-line" style="height: 22px;"></div>
      </div>

      <!-- Clerk Queue: Ready to Invoice Returned Orders -->
      <template v-else-if="isClerk && statusFilter === 'READY'">
        <div v-if="readyOrders.length === 0" class="empty-state">
          <h3 class="empty-title">No unbilled returns</h3>
          <p class="empty-text">All returned orders have already been invoiced.</p>
          <button type="button" class="btn btn-sm" @click="applyStatus('ALL')">View issued invoices</button>
        </div>

        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Equipment &amp; Serial</th>
                <th>Customer &amp; Site</th>
                <th>Rental period</th>
                <th class="num">Estimated hire</th>
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="ord in readyOrders" :key="'ready-' + ord.id">
                <td class="mono cell-primary nowrap">PO-{{ ord.id }}</td>
                <td>
                  <div class="cell-primary">{{ ord.plantName }}</div>
                  <div class="cell-secondary mono">{{ ord.assignedSerials.join(', ') }}</div>
                </td>
                <td>
                  <div class="cell-primary">{{ ord.customerReference || ord.createdby }}</div>
                  <div class="cell-secondary">{{ ord.siteAddress || '—' }}</div>
                </td>
                <td class="mono nowrap">
                  {{ ord.rentalPeriod.startDate }} / {{ ord.rentalPeriod.endDate }}
                  <div class="cell-secondary">{{ ord.days }} {{ ord.days === 1 ? 'day' : 'days' }}</div>
                </td>
                <td class="num cell-primary">{{ formatCurrency(ord.estimatedTotal) }}</td>
                <td class="num">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    @click="openIssueDrawer(ord.id)"
                  >
                    Create itemized invoice
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- Financial Ledger Table -->
      <template v-else>
        <div v-if="invoices.length === 0" class="empty-state">
          <h3 class="empty-title">No matching invoices</h3>
          <p class="empty-text">Try clearing your status, date range, or search filters.</p>
          <button v-if="hasActiveFilters" type="button" class="btn btn-sm" @click="resetFilters">
            Reset filters
          </button>
        </div>

        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Order &amp; Unit</th>
                <th>Customer &amp; Site</th>
                <th>Issued / Due</th>
                <th>Status</th>
                <th class="num">Subtotal / Tax</th>
                <th class="num">Total</th>
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="inv in invoices" :key="inv.id">
                <td class="mono cell-primary nowrap">
                  <button type="button" class="fleet-serial-link mono" @click="openInvoice(inv.id, 'view')">
                    {{ inv.invoiceNumber }}
                  </button>
                  <div class="cell-secondary">
                    {{ inv.lineItems.length }} line{{ inv.lineItems.length === 1 ? '' : 's' }}
                  </div>
                </td>
                <td>
                  <div class="cell-primary">
                    <span class="mono">PO-{{ inv.poId }}</span> · {{ inv.order ? inv.order.plantName : 'Equipment' }}
                  </div>
                  <div class="cell-secondary mono" v-if="inv.order && inv.order.assignedSerials.length">
                    {{ inv.order.assignedSerials.join(', ') }}
                  </div>
                </td>
                <td>
                  <div class="cell-primary">{{ (inv.order && (inv.order.customerReference || inv.order.createdby)) || '—' }}</div>
                  <div class="cell-secondary">{{ (inv.order && inv.order.siteAddress) || '—' }}</div>
                </td>
                <td class="mono nowrap">
                  <div>{{ inv.issuedAt }}</div>
                  <div class="cell-secondary">
                    Due {{ inv.dueDate }}
                    <span v-if="inv.daysOverdue > 0" style="color: var(--red);">({{ inv.daysOverdue }}d late)</span>
                  </div>
                </td>
                <td>
                  <span :class="statusClass(inv.effectiveStatus)">{{ statusLabel(inv.effectiveStatus) }}</span>
                  <div v-if="inv.remittance" class="cell-secondary mono">{{ inv.remittance.reference }}</div>
                </td>
                <td class="num">
                  <div>{{ formatCurrency(inv.subtotal) }}</div>
                  <div class="cell-secondary">
                    {{ inv.taxRate > 0 ? `${inv.taxRate}% (${formatCurrency(inv.taxAmount)})` : 'No tax' }}
                  </div>
                </td>
                <td class="num cell-primary">{{ formatCurrency(inv.total) }}</td>
                <td class="num">
                  <div class="row-actions">
                    <button
                      v-if="isClerk && inv.effectiveStatus !== 'PAID' && inv.effectiveStatus !== 'VOID'"
                      type="button"
                      class="btn btn-sm"
                      @click="openInvoice(inv.id, 'edit')"
                    >
                      Edit
                    </button>
                    <button
                      v-if="!isClerk && (inv.effectiveStatus === 'UNPAID' || inv.effectiveStatus === 'OVERDUE')"
                      type="button"
                      class="btn btn-primary btn-sm"
                      @click="openInvoice(inv.id, 'view')"
                    >
                      Pay
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      @click="openInvoice(inv.id, 'view')"
                    >
                      Statement
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>

    <!-- Invoice Detail / Composer / Print Statement Drawer -->
    <invoice-drawer-modal
      v-if="drawerOpen"
      :key="drawerKey"
      :invoice-id="drawerInvoiceId"
      :mode="drawerMode"
      :ready-orders="readyOrders"
      :initial-order-id="drawerOrderId"
      @close="closeDrawer"
      @updated="onDrawerUpdated"
    />
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../utils/format'
import { notify } from '../utils/notify'
import InvoiceDrawerModal from '../components/billing/InvoiceDrawerModal.vue'

export default {
  name: 'InvoicesView',
  components: { InvoiceDrawerModal },
  data() {
    return {
      loading: true,
      exporting: false,
      error: '',
      invoices: [],
      readyOrders: [],
      summary: {
        totalInvoices: 0,
        totalBilled: 0,
        collectedTotal: 0,
        collectedCount: 0,
        outstandingTotal: 0,
        outstandingCount: 0,
        overdueTotal: 0,
        overdueCount: 0,
        netSubtotal: 0,
        totalTax: 0,
        readyToInvoiceCount: 0,
        readyToInvoiceTotal: 0
      },
      statusFilter: (this.$route.query.status || 'ALL').toUpperCase(),
      searchQuery: '',
      fromDate: '',
      toDate: '',
      searchTimer: null,
      drawerOpen: false,
      drawerInvoiceId: null,
      drawerMode: 'view',
      drawerOrderId: null,
      drawerSeq: 0
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    drawerKey() {
      return `inv-drawer-${this.drawerMode}-${this.drawerInvoiceId || this.drawerOrderId || 'new'}-${this.drawerSeq}`
    },
    statusTabs() {
      const base = [
        { label: 'All', value: 'ALL' },
        { label: 'Unpaid', value: 'UNPAID' },
        { label: 'Overdue', value: 'OVERDUE' },
        { label: 'Paid', value: 'PAID' }
      ]
      if (this.isClerk) {
        base.push({ label: 'Ready to invoice', value: 'READY' })
      }
      return base
    },
    hasActiveFilters() {
      return (
        this.statusFilter !== 'ALL' ||
        Boolean(this.searchQuery.trim()) ||
        Boolean(this.fromDate) ||
        Boolean(this.toDate)
      )
    }
  },
  watch: {
    '$route.query.status'(val) {
      this.statusFilter = (val || 'ALL').toUpperCase()
      this.loadLedger()
    },
    '$route.query.invoiceId'(val) {
      if (val) {
        const id = Number(val)
        if (Number.isInteger(id) && id > 0) {
          this.openInvoice(id, 'view')
        }
      }
    }
  },
  mounted() {
    this.loadLedger().then(() => {
      const qInvId = Number(this.$route.query.invoiceId)
      if (Number.isInteger(qInvId) && qInvId > 0) {
        this.openInvoice(qInvId, 'view')
      }
    })
  },
  beforeDestroy() {
    if (this.searchTimer) clearTimeout(this.searchTimer)
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    buildQueryParams() {
      const params = {}
      if (this.statusFilter && this.statusFilter !== 'ALL' && this.statusFilter !== 'READY') {
        params.status = this.statusFilter
      }
      if (this.searchQuery.trim()) params.q = this.searchQuery.trim()
      if (this.fromDate) params.from = this.fromDate
      if (this.toDate) params.to = this.toDate
      return params
    },
    loadLedger() {
      this.loading = true
      this.error = ''
      return HTTP()
        .get('billing/invoices', { params: this.buildQueryParams() })
        .then((res) => {
          const data = res.data || {}
          this.invoices = Array.isArray(data.invoices) ? data.invoices : []
          this.readyOrders = Array.isArray(data.readyOrders) ? data.readyOrders : []
          if (data.summary) this.summary = data.summary
        })
        .catch(() => {
          this.error = 'Could not load invoices & financial ledger.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    countForTab(tab) {
      if (tab === 'ALL') return this.summary.totalInvoices
      if (tab === 'UNPAID') return Math.max(0, this.summary.outstandingCount - this.summary.overdueCount)
      if (tab === 'OVERDUE') return this.summary.overdueCount
      if (tab === 'PAID') return this.summary.collectedCount
      if (tab === 'READY') return this.summary.readyToInvoiceCount
      return 0
    },
    applyStatus(status) {
      this.statusFilter = status
      this.$router
        .replace({ path: '/invoices', query: status === 'ALL' ? {} : { status } })
        .catch(() => {})
      this.loadLedger()
    },
    onFilterInput() {
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = setTimeout(() => {
        this.loadLedger()
      }, 180)
    },
    resetFilters() {
      this.searchQuery = ''
      this.fromDate = ''
      this.toDate = ''
      this.applyStatus('ALL')
    },
    openInvoice(id, mode = 'view') {
      this.drawerSeq += 1
      this.drawerInvoiceId = id
      this.drawerOrderId = null
      this.drawerMode = mode
      this.drawerOpen = true
    },
    openIssueDrawer(orderId) {
      this.drawerSeq += 1
      this.drawerInvoiceId = null
      this.drawerOrderId = orderId
      this.drawerMode = 'issue'
      this.drawerOpen = true
    },
    closeDrawer() {
      this.drawerOpen = false
      this.drawerInvoiceId = null
      this.drawerOrderId = null
    },
    onDrawerUpdated(savedInvoice) {
      this.loadLedger()
      if (this.drawerMode === 'issue' && savedInvoice && savedInvoice.id) {
        this.drawerMode = 'view'
        this.drawerInvoiceId = savedInvoice.id
        if (this.statusFilter === 'READY') {
          this.statusFilter = 'ALL'
        }
      }
    },
    exportCsv() {
      this.exporting = true
      HTTP()
        .get('billing/invoices/export', {
          params: this.buildQueryParams(),
          responseType: 'blob'
        })
        .then((res) => {
          const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' })
          const url = window.URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.setAttribute('download', 'rentit-financial-ledger.csv')
          document.body.appendChild(link)
          link.click()
          document.body.removeChild(link)
          window.URL.revokeObjectURL(url)
          notify('Financial ledger CSV exported.', 'success')
        })
        .catch(() => {
          notify('Could not export CSV ledger.', 'error')
        })
        .finally(() => {
          this.exporting = false
        })
    }
  }
}
</script>
