<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Billing &amp; invoices</h1>
        <p class="page-subtitle">
          {{
            isClerk
              ? 'Issue itemized invoices, review line-by-line financial ledgers, filter statuses, and export reports.'
              : 'Review itemized rental invoices, browse financial ledger entries, export statements, and settle balances.'
          }}
        </p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-sm" :disabled="loading" @click="showLedgerPrint = true">
          Print ledger
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :disabled="loading || exportingFormat !== ''"
          @click="exportFile('csv')"
        >
          {{ exportingFormat === 'csv' ? 'Exporting...' : 'Export CSV' }}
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

      <button type="button" class="kpi-cell" @click="applyStatus('OPEN')">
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
            {{ isClerk ? `${summary.readyToInvoiceCount} returned` : `${summary.activeInvoices || summary.totalInvoices} invoices` }}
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
          <div class="segmented" role="tablist" aria-label="Billing view mode">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': viewMode === 'invoices' }"
              @click="setViewMode('invoices')"
            >
              <span>Invoices</span>
              <span class="seg-count">{{ invoices.length }}</span>
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': viewMode === 'ledger' }"
              @click="setViewMode('ledger')"
            >
              <span>Itemized ledger</span>
              <span class="seg-count">{{ ledgerEntries.length }}</span>
            </button>
          </div>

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
        </div>

        <div class="maint-toolbar-row">
          <div class="maint-toolbar-filters">
            <input
              v-model="searchQuery"
              type="search"
              class="input search-input maint-search-input"
              aria-label="Search invoices ledger"
              placeholder="Search INV #, PO, customer, item..."
              @input="onFilterInput"
            />

            <select
              v-model="categoryFilter"
              class="select maint-filter-select"
              aria-label="Filter by line item category"
              @change="loadLedger"
            >
              <option value="ALL">All categories</option>
              <option v-for="cat in categories" :key="cat.value" :value="cat.value">
                {{ cat.label }}
              </option>
            </select>

            <label class="billing-date-filter">
              <span class="surface-meta">Issued from</span>
              <input
                v-model="fromDate"
                type="date"
                class="input mono billing-date-input"
                aria-label="Issued from date"
                @change="onDateChange"
              />
            </label>
            <label class="billing-date-filter">
              <span class="surface-meta">to</span>
              <input
                v-model="toDate"
                type="date"
                class="input mono billing-date-input"
                aria-label="Issued to date"
                @change="onDateChange"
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

          <div class="billing-export-group">
            <button
              type="button"
              class="btn btn-sm"
              :disabled="loading || exportingFormat !== ''"
              @click="exportFile('ledger-csv')"
            >
              {{ exportingFormat === 'ledger-csv' ? 'Exporting...' : 'Itemized CSV' }}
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

      <div v-if="dateError" class="alert-amber" style="margin: 12px 20px 0;">
        {{ dateError }}
      </div>

      <div v-if="statusFilter === 'OPEN'" class="billing-filter-note">
        <span>Showing all open invoices (awaiting payment and overdue).</span>
        <button type="button" class="btn btn-ghost btn-sm" @click="applyStatus('ALL')">Show all statuses</button>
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

      <!-- Itemized Line-by-Line Financial Ledger Table -->
      <template v-else-if="viewMode === 'ledger'">
        <div v-if="ledgerEntries.length === 0" class="empty-state">
          <h3 class="empty-title">No matching ledger entries</h3>
          <p class="empty-text">Try adjusting the status, category, date range, or search filters.</p>
          <button v-if="hasActiveFilters" type="button" class="btn btn-sm" @click="resetFilters">
            Reset filters
          </button>
        </div>

        <template v-else>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Invoice &amp; Order</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th class="num">Qty</th>
                  <th class="num">Rate</th>
                  <th class="num">Amount</th>
                  <th class="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in ledgerEntries" :key="entry.entryKey">
                  <td class="mono nowrap">
                    <div>{{ entry.issuedAt }}</div>
                    <div class="cell-secondary">Due {{ entry.dueDate }}</div>
                  </td>
                  <td class="mono nowrap">
                    <button type="button" class="fleet-serial-link mono" @click="openInvoice(entry.invoiceId, 'view')">
                      {{ entry.invoiceNumber }}
                    </button>
                    <div class="cell-secondary">PO-{{ entry.poId }} · {{ entry.plantName }}</div>
                  </td>
                  <td class="nowrap" style="font-size: 12px; color: var(--ink-secondary);">
                    {{ statusLabel(entry.category) }}
                  </td>
                  <td>
                    <div class="cell-primary" style="font-weight: 500;">{{ entry.description }}</div>
                    <div class="cell-secondary">
                      {{ entry.customerReference }}
                      <template v-if="entry.assignedSerials && entry.assignedSerials.length">
                        · <span class="mono">{{ entry.assignedSerials.join(', ') }}</span>
                      </template>
                    </div>
                  </td>
                  <td>
                    <span :class="statusClass(entry.effectiveStatus)">{{ statusLabel(entry.effectiveStatus) }}</span>
                    <div v-if="entry.paymentReference" class="cell-secondary mono">{{ entry.paymentReference }}</div>
                  </td>
                  <td class="num">{{ entry.quantity }}</td>
                  <td class="num">{{ formatCurrency(entry.unitPrice) }}</td>
                  <td class="num cell-primary" :style="entry.amount < 0 ? 'color: var(--green);' : ''">
                    {{ formatCurrency(entry.amount) }}
                  </td>
                  <td class="num">
                    <button type="button" class="btn btn-sm" @click="openInvoice(entry.invoiceId, 'view')">
                      Statement
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="billing-ledger-footer mono">
            <span>{{ ledgerTotals.count }} line {{ ledgerTotals.count === 1 ? 'entry' : 'entries' }}</span>
            <span>
              Net total: <strong>{{ formatCurrency(ledgerTotals.netAmount) }}</strong>
              <span aria-hidden="true"> · </span>
              Est. tax: <strong>{{ formatCurrency(ledgerTotals.estimatedTax) }}</strong>
              <span aria-hidden="true"> · </span>
              Gross est.: <strong>{{ formatCurrency(ledgerTotals.netAmount + ledgerTotals.estimatedTax) }}</strong>
            </span>
          </div>
        </template>
      </template>

      <!-- Invoice Summary Table -->
      <template v-else>
        <div v-if="invoices.length === 0" class="empty-state">
          <h3 class="empty-title">No matching invoices</h3>
          <p class="empty-text">Try clearing your status, category, date range, or search filters.</p>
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
                  <div v-else-if="inv.effectiveStatus === 'VOID' && inv.voidedAt" class="cell-secondary mono">
                    Voided {{ inv.voidedAt }}
                  </div>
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

    <!-- Printable Financial Ledger Summary Overlay -->
    <div
      v-if="showLedgerPrint"
      class="print-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Printable financial ledger report"
      @click.self="showLedgerPrint = false"
    >
      <div class="print-sheet-panel">
        <div class="print-toolbar no-print">
          <div>
            <strong style="font-size: 14px;">Financial ledger report</strong>
            <span class="surface-meta mono" style="margin-left: 8px;">
              {{ viewMode === 'ledger' ? 'Itemized entries' : 'Invoice summary' }} · Ready to print
            </span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" @click="triggerPrint">Print / Save PDF</button>
            <button type="button" class="btn btn-sm" @click="showLedgerPrint = false">Close</button>
          </div>
        </div>

        <div class="print-document">
          <div class="print-doc-header">
            <div>
              <div class="print-brand">RentIt Depot · Financial Ledger Report</div>
              <h1 class="print-doc-title">
                {{ viewMode === 'ledger' ? 'Itemized billing ledger' : 'Invoices & receivables summary' }}
              </h1>
              <div class="print-doc-sub">
                Status: {{ statusFilter === 'ALL' ? 'All statuses' : statusLabel(statusFilter) }}
                · Category: {{ categoryFilter === 'ALL' ? 'All categories' : statusLabel(categoryFilter) }}
                <template v-if="fromDate || toDate"> · Range: {{ fromDate || 'Start' }} to {{ toDate || 'Today' }}</template>
              </div>
            </div>
            <div class="print-doc-meta mono">
              <div>Generated: {{ printedDate }}</div>
              <div>Invoices: {{ invoices.length }}</div>
              <div>Line items: {{ ledgerEntries.length }}</div>
            </div>
          </div>

          <div class="print-kpi-row">
            <div class="print-kpi">
              <span class="detail-label">Collected revenue</span>
              <span class="detail-value mono">{{ formatCurrency(summary.collectedTotal) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Outstanding balance</span>
              <span class="detail-value mono">{{ formatCurrency(summary.outstandingTotal) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Overdue balance</span>
              <span class="detail-value mono">{{ formatCurrency(summary.overdueTotal) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Total billed (active)</span>
              <span class="detail-value mono">{{ formatCurrency(summary.totalBilled) }}</span>
            </div>
          </div>

          <div v-if="viewMode === 'ledger'" class="print-section">
            <h2 class="print-section-title">Itemized ledger entries ({{ ledgerEntries.length }})</h2>
            <table v-if="ledgerEntries.length" class="print-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Invoice</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th class="num">Qty</th>
                  <th class="num">Rate</th>
                  <th class="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in ledgerEntries" :key="'pr-le-' + entry.entryKey">
                  <td class="mono nowrap">{{ entry.issuedAt }}</td>
                  <td class="mono nowrap">{{ entry.invoiceNumber }}</td>
                  <td class="nowrap">{{ statusLabel(entry.category) }}</td>
                  <td>{{ entry.description }}</td>
                  <td class="nowrap">{{ statusLabel(entry.effectiveStatus) }}</td>
                  <td class="num mono">{{ entry.quantity }}</td>
                  <td class="num mono">{{ formatCurrency(entry.unitPrice) }}</td>
                  <td class="num mono" style="font-weight: 600;">{{ formatCurrency(entry.amount) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else class="surface-meta">No itemized entries match the active filters.</p>
          </div>

          <div v-else class="print-section">
            <h2 class="print-section-title">Invoices ({{ invoices.length }})</h2>
            <table v-if="invoices.length" class="print-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Issued / Due</th>
                  <th>Status</th>
                  <th class="num">Subtotal</th>
                  <th class="num">Tax</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="inv in invoices" :key="'pr-inv-' + inv.id">
                  <td class="mono nowrap">{{ inv.invoiceNumber }}</td>
                  <td class="mono nowrap">PO-{{ inv.poId }}</td>
                  <td>{{ (inv.order && (inv.order.customerReference || inv.order.createdby)) || '—' }}</td>
                  <td class="mono nowrap">{{ inv.issuedAt }} / {{ inv.dueDate }}</td>
                  <td class="nowrap">{{ statusLabel(inv.effectiveStatus) }}</td>
                  <td class="num mono">{{ formatCurrency(inv.subtotal) }}</td>
                  <td class="num mono">{{ formatCurrency(inv.taxAmount) }}</td>
                  <td class="num mono" style="font-weight: 600;">{{ formatCurrency(inv.total) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else class="surface-meta">No invoices match the active filters.</p>
          </div>
        </div>
      </div>
    </div>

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
import {
  formatCurrency,
  statusLabel,
  statusClass,
  todayIsoOffset,
  INVOICE_LINE_CATEGORIES
} from '../utils/format'
import { notify } from '../utils/notify'
import InvoiceDrawerModal from '../components/billing/InvoiceDrawerModal.vue'

export default {
  name: 'InvoicesView',
  components: { InvoiceDrawerModal },
  data() {
    return {
      loading: true,
      exportingFormat: '',
      error: '',
      dateError: '',
      requestSeq: 0,
      viewMode: 'invoices', // 'invoices' | 'ledger'
      invoices: [],
      ledgerEntries: [],
      ledgerTotals: {
        count: 0,
        netAmount: 0,
        estimatedTax: 0
      },
      readyOrders: [],
      summary: {
        totalInvoices: 0,
        activeInvoices: 0,
        totalBilled: 0,
        collectedTotal: 0,
        collectedCount: 0,
        unpaidCount: 0,
        outstandingTotal: 0,
        outstandingCount: 0,
        overdueTotal: 0,
        overdueCount: 0,
        voidCount: 0,
        voidTotal: 0,
        netSubtotal: 0,
        totalTax: 0,
        readyToInvoiceCount: 0,
        readyToInvoiceTotal: 0
      },
      categories: INVOICE_LINE_CATEGORIES,
      statusFilter: (this.$route.query.status || 'ALL').toUpperCase(),
      categoryFilter: 'ALL',
      searchQuery: '',
      fromDate: '',
      toDate: '',
      searchTimer: null,
      showLedgerPrint: false,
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
    printedDate() {
      return todayIsoOffset(0)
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
      if (this.summary.voidCount > 0 || this.statusFilter === 'VOID') {
        base.push({ label: 'Void', value: 'VOID' })
      }
      if (this.isClerk) {
        base.push({ label: 'Ready to invoice', value: 'READY' })
      }
      return base
    },
    hasActiveFilters() {
      return (
        this.statusFilter !== 'ALL' ||
        this.categoryFilter !== 'ALL' ||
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
      if (this.categoryFilter && this.categoryFilter !== 'ALL') {
        params.category = this.categoryFilter
      }
      if (this.searchQuery.trim()) params.q = this.searchQuery.trim()
      if (this.fromDate) params.from = this.fromDate
      if (this.toDate) params.to = this.toDate
      return params
    },
    onDateChange() {
      if (this.fromDate && this.toDate && this.fromDate > this.toDate) {
        this.dateError = 'Start date must be on or before end date.'
        return
      }
      this.dateError = ''
      this.loadLedger()
    },
    loadLedger() {
      if (this.fromDate && this.toDate && this.fromDate > this.toDate) {
        this.dateError = 'Start date must be on or before end date.'
        return Promise.resolve()
      }
      this.dateError = ''
      const seq = ++this.requestSeq
      this.loading = true
      this.error = ''
      return HTTP()
        .get('billing/invoices', { params: this.buildQueryParams() })
        .then((res) => {
          if (seq !== this.requestSeq) return
          const data = res.data || {}
          this.invoices = Array.isArray(data.invoices) ? data.invoices : []
          this.ledgerEntries = Array.isArray(data.ledgerEntries) ? data.ledgerEntries : []
          if (data.ledgerTotals) this.ledgerTotals = data.ledgerTotals
          this.readyOrders = Array.isArray(data.readyOrders) ? data.readyOrders : []
          if (data.summary) this.summary = data.summary
        })
        .catch(() => {
          if (seq !== this.requestSeq) return
          this.error = 'Could not load invoices & financial ledger.'
        })
        .finally(() => {
          if (seq === this.requestSeq) {
            this.loading = false
          }
        })
    },
    setViewMode(mode) {
      this.viewMode = mode
      if (mode === 'ledger' && this.statusFilter === 'READY') {
        this.applyStatus('ALL')
      }
    },
    countForTab(tab) {
      if (tab === 'ALL') return this.summary.totalInvoices
      if (tab === 'UNPAID') {
        return typeof this.summary.unpaidCount === 'number'
          ? this.summary.unpaidCount
          : Math.max(0, this.summary.outstandingCount - this.summary.overdueCount)
      }
      if (tab === 'OVERDUE') return this.summary.overdueCount
      if (tab === 'PAID') return this.summary.collectedCount
      if (tab === 'VOID') return this.summary.voidCount || 0
      if (tab === 'READY') return this.summary.readyToInvoiceCount
      return 0
    },
    applyStatus(status) {
      this.statusFilter = status
      if (status === 'READY') {
        this.viewMode = 'invoices'
      }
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
      this.categoryFilter = 'ALL'
      this.fromDate = ''
      this.toDate = ''
      this.dateError = ''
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
    exportFile(format = 'csv') {
      this.exportingFormat = format
      const fileMap = {
        csv: { name: 'rentit-financial-ledger.csv', mime: 'text/csv;charset=utf-8;', label: 'Invoices CSV exported.' },
        'ledger-csv': { name: 'rentit-itemized-ledger.csv', mime: 'text/csv;charset=utf-8;', label: 'Itemized ledger CSV exported.' },
        json: { name: 'rentit-financial-ledger.json', mime: 'application/json;charset=utf-8;', label: 'Financial ledger JSON exported.' }
      }
      const meta = fileMap[format] || fileMap.csv
      HTTP()
        .get('billing/invoices/export', {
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
          notify('Could not export financial ledger.', 'error')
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
