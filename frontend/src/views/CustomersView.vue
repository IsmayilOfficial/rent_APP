<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Customers &amp; job sites</h1>
        <p class="page-subtitle">
          {{
            isClerk
              ? 'Manage contractor accounts, registered job sites, credit limits, and exportable directory reports.'
              : 'View your assigned company account, active job site details, credit exposure, and linked rental history.'
          }}
        </p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-sm" :disabled="loading" @click="showDirectoryPrint = true">
          Print directory
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :disabled="loading || exportingFormat !== ''"
          @click="exportFile('csv')"
        >
          {{ exportingFormat === 'csv' ? 'Exporting...' : 'Export CSV' }}
        </button>
        <button type="button" class="btn btn-sm" :disabled="loading" @click="loadDirectory">
          Refresh
        </button>
        <button
          v-if="isClerk"
          type="button"
          class="btn btn-primary btn-sm"
          @click="openCreateDrawer"
        >
          New customer
        </button>
      </div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- 4-Cell Directory KPI Strip -->
    <section class="kpi-grid" aria-label="Customer directory summary">
      <button type="button" class="kpi-cell" @click="applyStatus('ACTIVE')">
        <div class="kpi-top">
          <span class="kpi-label">Active accounts</span>
          <span class="kpi-delta is-up">{{ summary.totalCustomers }} total</span>
        </div>
        <div class="kpi-value">{{ summary.activeCustomers }}</div>
        <div class="kpi-sub">
          {{ summary.onHoldCustomers > 0 ? `${summary.onHoldCustomers} on hold` : 'All accounts clear' }}
        </div>
      </button>

      <button type="button" class="kpi-cell" @click="setViewMode('sites')">
        <div class="kpi-top">
          <span class="kpi-label">Active job sites</span>
          <span class="kpi-delta is-flat">{{ summary.totalSites }} registered</span>
        </div>
        <div class="kpi-value">{{ summary.activeSites }}</div>
        <div class="kpi-sub">Linked to purchase orders via site code</div>
      </button>

      <button type="button" class="kpi-cell" @click="applyStatus('ALL')">
        <div class="kpi-top">
          <span class="kpi-label">Total credit limit</span>
          <span class="kpi-delta is-flat">Portfolio</span>
        </div>
        <div class="kpi-value">{{ formatCurrency(summary.totalCreditLimit) }}</div>
        <div class="kpi-sub">Combined approved facility</div>
      </button>

      <router-link to="/invoices" class="kpi-cell">
        <div class="kpi-top">
          <span class="kpi-label">Outstanding balance</span>
          <span class="kpi-delta" :class="summary.totalOutstanding > 0 ? 'is-amber' : 'is-up'">
            {{ summary.totalOutstanding > 0 ? 'Receivable' : 'Settled' }}
          </span>
        </div>
        <div class="kpi-value" :class="{ 'is-amber': summary.totalOutstanding > 0 }">
          {{ formatCurrency(summary.totalOutstanding) }}
        </div>
        <div class="kpi-sub">Collected {{ formatCurrency(summary.totalCollected) }}</div>
      </router-link>
    </section>

    <!-- Main Directory Surface -->
    <section class="surface">
      <div class="toolbar maint-toolbar">
        <div class="maint-toolbar-row">
          <div class="segmented" role="tablist" aria-label="Customers view mode">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': viewMode === 'accounts' }"
              @click="setViewMode('accounts')"
            >
              <span>Accounts</span>
              <span class="seg-count">{{ customers.length }}</span>
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': viewMode === 'sites' }"
              @click="setViewMode('sites')"
            >
              <span>Job sites</span>
              <span class="seg-count">{{ sites.length }}</span>
            </button>
          </div>

          <div class="segmented" role="tablist" aria-label="Filter accounts by status">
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
        </div>

        <div class="maint-toolbar-row">
          <div class="maint-toolbar-filters">
            <input
              v-model="searchQuery"
              type="search"
              class="input search-input maint-search-input"
              aria-label="Search customers and job sites"
              placeholder="Search company, code, site, contact..."
              @input="onFilterInput"
            />
            <button
              v-if="hasActiveFilters"
              type="button"
              class="btn btn-ghost btn-sm"
              @click="resetFilters"
            >
              Clear
            </button>
          </div>

          <div class="billing-export-group">
            <button
              type="button"
              class="btn btn-sm"
              :disabled="loading || exportingFormat !== ''"
              @click="exportFile('sites-csv')"
            >
              {{ exportingFormat === 'sites-csv' ? 'Exporting...' : 'Sites CSV' }}
            </button>
            <button
              type="button"
              class="btn btn-sm"
              :disabled="loading || exportingFormat !== ''"
              @click="exportFile('json')"
            >
              {{ exportingFormat === 'json' ? 'Exporting...' : 'Export JSON' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="loading && customers.length === 0" class="surface-body" style="display: flex; flex-direction: column; gap: 12px;">
        <div v-for="n in 3" :key="n" class="skeleton-line" style="height: 22px;"></div>
      </div>

      <!-- Job Sites Directory Table -->
      <template v-else-if="viewMode === 'sites'">
        <div v-if="sites.length === 0" class="empty-state">
          <h3 class="empty-title">No matching job sites</h3>
          <p class="empty-text">Try adjusting your status filter or search query.</p>
          <button v-if="hasActiveFilters" type="button" class="btn btn-sm" @click="resetFilters">Reset filters</button>
        </div>

        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Site &amp; Code</th>
                <th>Customer account</th>
                <th>Address &amp; Gate</th>
                <th>Site contact</th>
                <th>Status</th>
                <th class="num">Orders</th>
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="site in sites" :key="'dir-site-' + site.id">
                <td>
                  <div class="cell-primary">{{ site.name }}</div>
                  <div class="cell-secondary mono">{{ site.referenceCode }}</div>
                </td>
                <td>
                  <button type="button" class="fleet-serial-link" @click="openCustomer(site.customerId, 'view')">
                    {{ site.customerName }}
                  </button>
                  <div class="cell-secondary mono">{{ site.customerCode }}</div>
                </td>
                <td>
                  <div>{{ site.address || '—' }}</div>
                  <div v-if="site.gateCode" class="cell-secondary mono">Gate: {{ site.gateCode }}</div>
                </td>
                <td>
                  <div>{{ site.contactName || '—' }}</div>
                  <div v-if="site.contactPhone" class="cell-secondary mono">{{ site.contactPhone }}</div>
                </td>
                <td>
                  <span :class="statusClass(site.status)">{{ statusLabel(site.status) }}</span>
                </td>
                <td class="num mono">
                  <div>{{ site.orderCount }}</div>
                  <div v-if="site.activeOrderCount > 0" class="cell-secondary" style="color: var(--green);">
                    {{ site.activeOrderCount }} active
                  </div>
                </td>
                <td class="num">
                  <button type="button" class="btn btn-sm" @click="openCustomer(site.customerId, 'view')">
                    Dossier
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- Accounts Directory Table -->
      <template v-else>
        <div v-if="customers.length === 0" class="empty-state">
          <h3 class="empty-title">No matching accounts</h3>
          <p class="empty-text">Try clearing your status filter or search query.</p>
          <button v-if="hasActiveFilters" type="button" class="btn btn-sm" @click="resetFilters">Reset filters</button>
        </div>

        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Account &amp; Code</th>
                <th>Primary contact</th>
                <th>Status &amp; Terms</th>
                <th class="num">Sites</th>
                <th>Credit exposure</th>
                <th class="num">Open balance</th>
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="cust in customers" :key="cust.id">
                <td>
                  <button type="button" class="fleet-serial-link" style="font-weight: 600;" @click="openCustomer(cust.id, 'view')">
                    {{ cust.name }}
                  </button>
                  <div class="cell-secondary mono">
                    {{ cust.code }}
                    <template v-if="cust.taxId"> · {{ cust.taxId }}</template>
                  </div>
                </td>
                <td>
                  <div class="cell-primary">{{ cust.primaryContact || '—' }}</div>
                  <div class="cell-secondary">{{ cust.email || cust.phone || '—' }}</div>
                </td>
                <td>
                  <div><span :class="statusClass(cust.status)">{{ statusLabel(cust.status) }}</span></div>
                  <div class="cell-secondary mono">Net {{ cust.paymentTermsDays }}d</div>
                </td>
                <td class="num mono">
                  <div>{{ cust.activeSitesCount }} / {{ cust.sitesCount }}</div>
                  <div class="cell-secondary">{{ cust.activeRentalsCount || 0 }} active hire</div>
                </td>
                <td style="min-width: 150px;">
                  <div class="mono" style="font-size: 12px;">
                    {{ formatCurrency(cust.creditUsed) }} / {{ formatCurrency(cust.creditLimit) }}
                  </div>
                  <div class="cust-credit-track" style="margin-top: 5px;" aria-hidden="true">
                    <div
                      class="cust-credit-fill"
                      :class="{ 'is-high': cust.creditUtilizationPct >= 85, 'is-mid': cust.creditUtilizationPct >= 55 && cust.creditUtilizationPct < 85 }"
                      :style="{ width: cust.creditUtilizationPct + '%' }"
                    ></div>
                  </div>
                </td>
                <td class="num">
                  <div class="cell-primary" :style="cust.outstandingTotal > 0 ? 'color: var(--amber-ink);' : ''">
                    {{ formatCurrency(cust.outstandingTotal) }}
                  </div>
                  <div class="cell-secondary">Paid {{ formatCurrency(cust.collectedTotal) }}</div>
                </td>
                <td class="num">
                  <div class="row-actions">
                    <button
                      v-if="isClerk"
                      type="button"
                      class="btn btn-sm"
                      @click="openCustomer(cust.id, 'edit')"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      @click="openCustomer(cust.id, 'view')"
                    >
                      Dossier
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>

    <!-- Printable Directory Report Overlay -->
    <div
      v-if="showDirectoryPrint"
      class="print-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Printable customers directory"
      @click.self="showDirectoryPrint = false"
    >
      <div class="print-sheet-panel">
        <div class="print-toolbar no-print">
          <div>
            <strong style="font-size: 14px;">Directory report</strong>
            <span class="surface-meta mono" style="margin-left: 8px;">
              {{ viewMode === 'sites' ? 'Job sites' : 'Customer accounts' }} · Ready to print
            </span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" @click="triggerPrint">Print / Save PDF</button>
            <button type="button" class="btn btn-sm" @click="showDirectoryPrint = false">Close</button>
          </div>
        </div>

        <div class="print-document">
          <div class="print-doc-header">
            <div>
              <div class="print-brand">RentIt Depot · Account &amp; Site Directory</div>
              <h1 class="print-doc-title">
                {{ viewMode === 'sites' ? 'Registered job sites directory' : 'Customer accounts summary' }}
              </h1>
              <div class="print-doc-sub">
                Status filter: {{ statusFilter === 'ALL' ? 'All statuses' : statusLabel(statusFilter) }}
              </div>
            </div>
            <div class="print-doc-meta mono">
              <div>Generated: {{ printedDate }}</div>
              <div>Accounts: {{ customers.length }}</div>
              <div>Sites: {{ sites.length }}</div>
            </div>
          </div>

          <div class="print-kpi-row">
            <div class="print-kpi">
              <span class="detail-label">Active accounts</span>
              <span class="detail-value mono">{{ summary.activeCustomers }} / {{ summary.totalCustomers }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Active job sites</span>
              <span class="detail-value mono">{{ summary.activeSites }} / {{ summary.totalSites }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Credit limit</span>
              <span class="detail-value mono">{{ formatCurrency(summary.totalCreditLimit) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Outstanding</span>
              <span class="detail-value mono">{{ formatCurrency(summary.totalOutstanding) }}</span>
            </div>
          </div>

          <div v-if="viewMode === 'sites'" class="print-section">
            <h2 class="print-section-title">Job sites ({{ sites.length }})</h2>
            <table v-if="sites.length" class="print-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Site</th>
                  <th>Customer</th>
                  <th>Address</th>
                  <th>Contact</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in sites" :key="'prd-s-' + s.id">
                  <td class="mono nowrap">{{ s.referenceCode }}</td>
                  <td>{{ s.name }}</td>
                  <td>{{ s.customerName }}</td>
                  <td>{{ s.address || '—' }}</td>
                  <td>{{ s.contactName || '—' }}</td>
                  <td class="nowrap">{{ statusLabel(s.status) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="print-section">
            <h2 class="print-section-title">Accounts ({{ customers.length }})</h2>
            <table v-if="customers.length" class="print-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Terms</th>
                  <th>Status</th>
                  <th class="num">Active hire</th>
                  <th class="num">Credit limit</th>
                  <th class="num">Collected</th>
                  <th class="num">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in customers" :key="'prd-c-' + c.id">
                  <td class="mono nowrap">{{ c.code }}</td>
                  <td>{{ c.name }}</td>
                  <td>{{ c.primaryContact || '—' }}</td>
                  <td class="mono nowrap">Net {{ c.paymentTermsDays }}d</td>
                  <td class="nowrap">{{ statusLabel(c.status) }}</td>
                  <td class="num mono">{{ c.activeRentalsCount || 0 }}</td>
                  <td class="num mono">{{ formatCurrency(c.creditLimit) }}</td>
                  <td class="num mono">{{ formatCurrency(c.collectedTotal) }}</td>
                  <td class="num mono">{{ formatCurrency(c.outstandingTotal) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Account Detail / Editor Drawer -->
    <customer-drawer-modal
      v-if="drawerOpen"
      :key="drawerKey"
      :customer-id="drawerCustomerId"
      :mode="drawerMode"
      @close="closeDrawer"
      @updated="onDrawerUpdated"
    />
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass, todayIsoOffset } from '../utils/format'
import { notify } from '../utils/notify'
import CustomerDrawerModal from '../components/customers/CustomerDrawerModal.vue'

export default {
  name: 'CustomersView',
  components: { CustomerDrawerModal },
  data() {
    return {
      loading: true,
      exportingFormat: '',
      error: '',
      requestSeq: 0,
      viewMode: 'accounts', // 'accounts' | 'sites'
      customers: [],
      sites: [],
      summary: {
        totalCustomers: 0,
        activeCustomers: 0,
        onHoldCustomers: 0,
        inactiveCustomers: 0,
        totalSites: 0,
        activeSites: 0,
        totalCreditLimit: 0,
        totalOutstanding: 0,
        totalCollected: 0
      },
      statusFilter: 'ALL',
      searchQuery: '',
      searchTimer: null,
      showDirectoryPrint: false,
      drawerOpen: false,
      drawerCustomerId: null,
      drawerMode: 'view',
      drawerSeq: 0
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    printedDate() {
      return todayIsoOffset(0)
    },
    drawerKey() {
      return `cust-drawer-${this.drawerMode}-${this.drawerCustomerId || 'new'}-${this.drawerSeq}`
    },
    statusTabs() {
      return [
        { label: 'All', value: 'ALL' },
        { label: 'Active', value: 'ACTIVE' },
        { label: 'On hold', value: 'ON_HOLD' },
        { label: 'Inactive', value: 'INACTIVE' }
      ]
    },
    hasActiveFilters() {
      return this.statusFilter !== 'ALL' || Boolean(this.searchQuery.trim())
    }
  },
  mounted() {
    this.loadDirectory()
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
      if (this.statusFilter && this.statusFilter !== 'ALL') params.status = this.statusFilter
      if (this.searchQuery.trim()) params.q = this.searchQuery.trim()
      return params
    },
    loadDirectory() {
      const seq = ++this.requestSeq
      this.loading = true
      this.error = ''
      return HTTP()
        .get('customers', { params: this.buildQueryParams() })
        .then((res) => {
          if (seq !== this.requestSeq) return
          const data = res.data || {}
          this.customers = Array.isArray(data.customers) ? data.customers : []
          this.sites = Array.isArray(data.sites) ? data.sites : []
          if (data.summary) this.summary = data.summary
        })
        .catch(() => {
          if (seq !== this.requestSeq) return
          this.error = 'Could not load customers & job sites.'
        })
        .finally(() => {
          if (seq === this.requestSeq) this.loading = false
        })
    },
    setViewMode(mode) {
      this.viewMode = mode
    },
    countForTab(tab) {
      if (tab === 'ALL') return this.summary.totalCustomers
      if (tab === 'ACTIVE') return this.summary.activeCustomers
      if (tab === 'ON_HOLD') return this.summary.onHoldCustomers
      if (tab === 'INACTIVE') return this.summary.inactiveCustomers
      return 0
    },
    applyStatus(status) {
      this.statusFilter = status
      this.loadDirectory()
    },
    onFilterInput() {
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = setTimeout(() => {
        this.loadDirectory()
      }, 180)
    },
    resetFilters() {
      this.searchQuery = ''
      this.applyStatus('ALL')
    },
    openCustomer(id, mode = 'view') {
      this.drawerSeq += 1
      this.drawerCustomerId = id
      this.drawerMode = mode
      this.drawerOpen = true
    },
    openCreateDrawer() {
      this.drawerSeq += 1
      this.drawerCustomerId = null
      this.drawerMode = 'create'
      this.drawerOpen = true
    },
    closeDrawer() {
      this.drawerOpen = false
      this.drawerCustomerId = null
    },
    onDrawerUpdated(saved) {
      this.loadDirectory()
      if (this.drawerMode === 'create' && saved && saved.id) {
        this.drawerMode = 'view'
        this.drawerCustomerId = saved.id
      }
    },
    exportFile(format = 'csv') {
      this.exportingFormat = format
      const fileMap = {
        csv: { name: 'rentit-customers.csv', mime: 'text/csv;charset=utf-8;', label: 'Customers CSV exported.' },
        'sites-csv': { name: 'rentit-job-sites.csv', mime: 'text/csv;charset=utf-8;', label: 'Job sites CSV exported.' },
        json: { name: 'rentit-customers-directory.json', mime: 'application/json;charset=utf-8;', label: 'Directory JSON exported.' }
      }
      const meta = fileMap[format] || fileMap.csv
      HTTP()
        .get('customers/export', {
          params: { ...this.buildQueryParams(), format },
          responseType: 'blob'
        })
        .then((res) => {
          const blob = new Blob([res.data], { type: meta.mime })
          const url = window.URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.setAttribute('download', meta.name)
          document.body.appendChild(link)
          link.click()
          document.body.removeChild(link)
          window.URL.revokeObjectURL(url)
          notify(meta.label, 'success')
        })
        .catch(() => {
          notify('Could not export directory.', 'error')
        })
        .finally(() => {
          this.exportingFormat = ''
        })
    },
    triggerPrint() {
      if (typeof window !== 'undefined' && window.print) {
        window.print()
      }
    }
  }
}
</script>
