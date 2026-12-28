<template>
  <div
    class="drawer-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="drawerHeading"
    @click.self="$emit('close')"
  >
    <div class="drawer-panel billing-drawer-panel">
      <!-- Drawer Header -->
      <div class="drawer-head">
        <div style="min-width: 0;">
          <div class="drawer-kicker">
            <span class="mono">{{ headerReference }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ orderModel }}</span>
            <template v-if="orderSerials">
              <span aria-hidden="true">·</span>
              <span class="mono">{{ orderSerials }}</span>
            </template>
          </div>
          <h2 class="drawer-title">{{ drawerHeading }}</h2>
          <p class="drawer-sub">
            <template v-if="isIssueMode">
              <span class="status-text status-returned">Returned — ready to bill</span>
              <span aria-hidden="true"> · </span>
              <span>{{ activeOrderCustomer }}</span>
            </template>
            <template v-else-if="detail">
              <span :class="statusClass(detail.effectiveStatus)">{{ statusLabel(detail.effectiveStatus) }}</span>
              <span aria-hidden="true"> · </span>
              <span class="mono">Issued {{ detail.issuedAt }}</span>
              <span aria-hidden="true"> · </span>
              <span class="mono">Due {{ detail.dueDate }}</span>
            </template>
          </p>
        </div>

        <div class="drawer-head-actions">
          <button
            v-if="!isIssueMode && detail"
            type="button"
            class="btn btn-sm"
            :disabled="loading"
            @click="showPrintSheet = true"
          >
            Print statement
          </button>
          <button
            v-if="!isIssueMode && isClerk && canEdit && !editing"
            type="button"
            class="btn btn-primary btn-sm"
            @click="startEdit"
          >
            Edit line items
          </button>
          <button type="button" class="modal-close" aria-label="Close drawer" @click="$emit('close')">&times;</button>
        </div>
      </div>

      <!-- Summary Strip -->
      <div class="drawer-stats">
        <div class="drawer-stat-cell">
          <span class="detail-label">Subtotal</span>
          <span class="detail-value mono">{{ formatCurrency(displaySubtotal) }}</span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Tax ({{ displayTaxRate }}%)</span>
          <span class="detail-value mono">{{ formatCurrency(displayTaxAmount) }}</span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Invoice total</span>
          <span class="detail-value mono" style="font-weight: 700;">{{ formatCurrency(displayTotal) }}</span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">{{ isIssueMode ? 'Rental days' : (detail && detail.remittance ? 'Paid date' : 'Payment due') }}</span>
          <span
            class="detail-value mono"
            :style="detail && detail.effectiveStatus === 'OVERDUE' ? 'color: var(--red);' : ''"
          >
            <template v-if="isIssueMode">{{ selectedReadyOrder ? selectedReadyOrder.days + 'd' : '—' }}</template>
            <template v-else-if="detail && detail.remittance">{{ detail.remittance.paidAt }}</template>
            <template v-else-if="detail">{{ detail.dueDate }}</template>
            <template v-else>—</template>
          </span>
        </div>
      </div>

      <!-- Drawer Body -->
      <div class="drawer-body">
        <div v-if="error" class="alert-error" role="alert" style="margin-bottom: 16px;">
          {{ error }}
        </div>

        <div v-if="loading && !isIssueMode" style="display: flex; flex-direction: column; gap: 12px;">
          <div v-for="n in 4" :key="n" class="skeleton-line" style="height: 36px;"></div>
        </div>

        <!-- ISSUE OR EDIT MODE (Clerk Only) -->
        <form v-else-if="isClerk && (isIssueMode || editing)" class="maint-form" @submit.prevent="submitInvoice">
          <div class="maint-form-head">
            <h3 class="maint-section-title">
              {{ isIssueMode ? 'Issue itemized invoice' : 'Adjust itemized invoice' }}
            </h3>
            <span class="surface-meta">Line items recalculate order &amp; ledger totals</span>
          </div>

          <div v-if="isIssueMode" class="field">
            <label class="field-label" for="billing-order-select">Returned purchase order</label>
            <select
              id="billing-order-select"
              v-model.number="selectedOrderId"
              class="select"
              @change="onSelectReadyOrder"
            >
              <option v-for="ord in readyOrders" :key="ord.id" :value="ord.id">
                PO-{{ ord.id }} · {{ ord.plantName }} ({{ ord.customerReference || ord.createdby }}) · {{ formatCurrency(ord.estimatedTotal) }}
              </option>
            </select>
          </div>

          <div class="field">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
              <span class="field-label">Itemized charges &amp; credits</span>
              <button type="button" class="btn btn-sm" @click="addLineItem">Add line item</button>
            </div>

            <div class="billing-lines-editor">
              <div v-for="(li, idx) in form.lineItems" :key="idx" class="billing-editor-row">
                <select
                  v-model="li.category"
                  class="select billing-cat-select"
                  :aria-label="'Line ' + (idx + 1) + ' category'"
                >
                  <option v-for="cat in categories" :key="cat.value" :value="cat.value">
                    {{ cat.label }}
                  </option>
                </select>
                <input
                  v-model="li.description"
                  type="text"
                  class="input billing-desc-input"
                  maxlength="160"
                  placeholder="Charge or credit description"
                  :aria-label="'Line ' + (idx + 1) + ' description'"
                  required
                />
                <input
                  v-model.number="li.quantity"
                  type="number"
                  class="input mono billing-num-input"
                  min="0.25"
                  step="0.25"
                  :aria-label="'Line ' + (idx + 1) + ' quantity'"
                  required
                />
                <input
                  v-model.number="li.unitPrice"
                  type="number"
                  class="input mono billing-num-input"
                  step="0.01"
                  :aria-label="'Line ' + (idx + 1) + ' unit price'"
                  required
                />
                <div class="mono billing-line-amount">
                  {{ formatCurrency(lineItemAmount(li)) }}
                </div>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  :disabled="form.lineItems.length <= 1"
                  aria-label="Remove line item"
                  @click="removeLineItem(idx)"
                >
                  &times;
                </button>
              </div>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="billing-tax-rate">Tax / VAT rate (%)</label>
              <input
                id="billing-tax-rate"
                v-model.number="form.taxRate"
                type="number"
                class="input mono"
                min="0"
                max="100"
                step="0.5"
              />
            </div>

            <div class="field">
              <label class="field-label" for="billing-due-date">Payment due date</label>
              <input
                id="billing-due-date"
                v-model="form.dueDate"
                type="date"
                class="input mono"
                required
              />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="billing-notes">Billing notes &amp; payment instructions</label>
            <textarea
              id="billing-notes"
              v-model="form.notes"
              class="textarea"
              maxlength="320"
              placeholder="Include wire instructions, fuel surcharge notes, or credit justification..."
            ></textarea>
          </div>

          <div class="billing-totals-box">
            <div class="summary-row">
              <span>Subtotal</span>
              <span class="mono">{{ formatCurrency(draftTotals.subtotal) }}</span>
            </div>
            <div class="summary-row">
              <span>VAT / Tax ({{ Number(form.taxRate || 0) }}%)</span>
              <span class="mono">{{ formatCurrency(draftTotals.taxAmount) }}</span>
            </div>
            <div class="summary-row is-total">
              <span>Invoice total</span>
              <span class="mono">{{ formatCurrency(draftTotals.total) }}</span>
            </div>
          </div>

          <div class="maint-form-actions">
            <button type="button" class="btn" @click="cancelEditOrIssue">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="saving">
              {{ saving ? 'Saving...' : isIssueMode ? 'Issue invoice' : 'Save invoice changes' }}
            </button>
          </div>
        </form>

        <!-- READ-ONLY / STATEMENT VIEW -->
        <template v-else-if="detail">
          <div class="detail-grid" style="margin-bottom: 18px;">
            <div class="detail-item">
              <span class="detail-label">Customer reference</span>
              <span class="detail-value">{{ (detail.order && detail.order.customerReference) || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Site delivery address</span>
              <span class="detail-value">{{ (detail.order && detail.order.siteAddress) || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Rental period</span>
              <span class="detail-value mono" v-if="detail.order">
                {{ detail.order.rentalPeriod.startDate }} to {{ detail.order.rentalPeriod.endDate }} ({{ detail.order.days }}d)
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Assigned unit(s)</span>
              <span class="detail-value mono">
                {{ orderSerials || 'Unassigned' }}
              </span>
            </div>
          </div>

          <div class="maint-timeline-header" style="margin-top: 8px;">
            <h3 class="maint-section-title">Itemized breakdown</h3>
            <span class="surface-meta mono">{{ detail.lineItems.length }} line{{ detail.lineItems.length === 1 ? '' : 's' }}</span>
          </div>

          <div class="surface" style="overflow: hidden;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                  <th class="num">Qty</th>
                  <th class="num">Unit rate</th>
                  <th class="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="li in detail.lineItems" :key="li.id">
                  <td class="nowrap" style="font-size: 12px; color: var(--ink-secondary);">
                    {{ statusLabel(li.category) }}
                  </td>
                  <td>{{ li.description }}</td>
                  <td class="num">{{ li.quantity }}</td>
                  <td class="num">{{ formatCurrency(li.unitPrice) }}</td>
                  <td class="num cell-primary">{{ formatCurrency(li.amount) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="billing-totals-box" style="margin-top: 14px;">
            <div class="summary-row">
              <span>Net subtotal</span>
              <span class="mono">{{ formatCurrency(detail.subtotal) }}</span>
            </div>
            <div class="summary-row">
              <span>VAT / Tax ({{ detail.taxRate }}%)</span>
              <span class="mono">{{ formatCurrency(detail.taxAmount) }}</span>
            </div>
            <div class="summary-row is-total">
              <span>Total due</span>
              <span class="mono">{{ formatCurrency(detail.total) }}</span>
            </div>
          </div>

          <div v-if="detail.notes" class="detail-item" style="margin-top: 16px;">
            <span class="detail-label">Billing notes</span>
            <span class="detail-value" style="font-weight: 400; color: var(--ink-secondary);">{{ detail.notes }}</span>
          </div>

          <!-- Void notice -->
          <div v-if="detail.effectiveStatus === 'VOID'" class="alert-error" style="margin-top: 16px;">
            <strong>Invoice voided</strong>
            <span v-if="detail.voidedAt" class="mono"> ({{ detail.voidedAt }})</span>
            <span v-if="detail.voidReason"> — {{ detail.voidReason }}</span>
            <div style="font-size: 12px; margin-top: 4px; opacity: 0.9;">
              Linked order PO-{{ detail.poId }} has been returned to the open queue for re-billing if required.
            </div>
          </div>

          <!-- Remittance receipt -->
          <div v-else-if="detail.remittance" class="billing-receipt-box">
            <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap;">
              <strong style="color: var(--green); font-size: 13px;">Paid in full</strong>
              <span class="mono" style="font-size: 12px; color: var(--ink-secondary);">
                {{ detail.remittance.paidAt }} · {{ detail.remittance.reference }}
              </span>
            </div>
            <div v-if="detail.remittance.description" class="cell-secondary" style="margin-top: 4px;">
              {{ detail.remittance.description }}
            </div>
          </div>

          <!-- Site Engineer Payment Form -->
          <form
            v-else-if="!isClerk && (detail.effectiveStatus === 'UNPAID' || detail.effectiveStatus === 'OVERDUE')"
            class="maint-form"
            style="margin-top: 18px; margin-bottom: 0;"
            @submit.prevent="submitPayment"
          >
            <div class="maint-form-head">
              <h3 class="maint-section-title">Submit invoice payment</h3>
              <span class="surface-meta mono">{{ formatCurrency(detail.total) }}</span>
            </div>

            <div class="form-grid-2">
              <div class="field">
                <label class="field-label" for="drawer-pay-ref">Transfer reference</label>
                <input
                  id="drawer-pay-ref"
                  v-model.trim="payForm.reference"
                  type="text"
                  class="input mono"
                  maxlength="80"
                  placeholder="e.g. TRF-2026-0942"
                  required
                />
              </div>
              <div class="field">
                <label class="field-label" for="drawer-pay-desc">Remittance note (optional)</label>
                <input
                  id="drawer-pay-desc"
                  v-model.trim="payForm.description"
                  type="text"
                  class="input"
                  maxlength="200"
                  placeholder="Cost center or approval ref"
                />
              </div>
            </div>

            <div class="maint-form-actions">
              <button type="submit" class="btn btn-primary" :disabled="paying">
                {{ paying ? 'Recording...' : 'Record payment' }}
              </button>
            </div>
          </form>

          <!-- Linked Unit Maintenance Context -->
          <div
            v-if="detail.maintenanceEvents && detail.maintenanceEvents.length"
            class="billing-context-box"
          >
            <div class="maint-timeline-header" style="margin-bottom: 8px;">
              <h3 class="maint-section-title">Unit service &amp; inspection context</h3>
              <span class="surface-meta mono">{{ detail.maintenanceEvents.length }} recent</span>
            </div>
            <div class="billing-context-list">
              <div
                v-for="ev in detail.maintenanceEvents"
                :key="ev.id"
                class="billing-context-row"
              >
                <div>
                  <div style="font-size: 13px; font-weight: 500;">
                    <span class="mono">{{ ev.serialNumber }}</span> · {{ ev.title }}
                  </div>
                  <div class="cell-secondary mono">
                    {{ ev.performedAt }} · {{ statusLabel(ev.type) }} · {{ statusLabel(ev.conditionAfter) }}
                  </div>
                </div>
                <div v-if="isClerk && ev.cost > 0" class="mono" style="font-size: 12px; font-weight: 600;">
                  {{ formatCurrency(ev.cost) }}
                </div>
              </div>
            </div>
          </div>

          <!-- Clerk Void Invoice Control -->
          <div v-if="isClerk && canEdit" class="billing-void-box">
            <template v-if="!confirmVoid">
              <div class="billing-void-bar">
                <span class="surface-meta">Need to cancel this invoice and re-bill PO-{{ detail.poId }}?</span>
                <button type="button" class="btn btn-danger btn-sm" @click="confirmVoid = true">
                  Void invoice
                </button>
              </div>
            </template>
            <form v-else class="billing-void-form" @submit.prevent="submitVoid">
              <div class="field">
                <label class="field-label" for="billing-void-reason">Reason for voiding (optional)</label>
                <input
                  id="billing-void-reason"
                  v-model.trim="voidReason"
                  type="text"
                  class="input"
                  maxlength="200"
                  placeholder="e.g., Duplicate billing or revised damage charge"
                />
              </div>
              <div class="maint-form-actions">
                <button type="button" class="btn btn-sm" @click="confirmVoid = false">Cancel</button>
                <button type="submit" class="btn btn-danger btn-sm" :disabled="voiding">
                  {{ voiding ? 'Voiding...' : 'Confirm void' }}
                </button>
              </div>
            </form>
          </div>
        </template>
      </div>
    </div>

    <!-- Printable Invoice Statement Overlay -->
    <div
      v-if="showPrintSheet && detail"
      class="print-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Printable invoice statement"
      @click.self="showPrintSheet = false"
    >
      <div class="print-sheet-panel">
        <div class="print-toolbar no-print">
          <div>
            <strong style="font-size: 14px;">Invoice statement</strong>
            <span class="surface-meta mono" style="margin-left: 8px;">{{ detail.invoiceNumber }} · Ready to print</span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" @click="triggerPrint">Print / Save PDF</button>
            <button type="button" class="btn btn-sm" @click="showPrintSheet = false">Close</button>
          </div>
        </div>

        <div class="print-document">
          <div class="print-doc-header">
            <div>
              <div class="print-brand">RentIt Depot · Tax Invoice &amp; Financial Statement</div>
              <h1 class="print-doc-title">{{ detail.invoiceNumber }}</h1>
              <div class="print-doc-sub">
                Order PO-{{ detail.poId }} · {{ orderModel }}
                <span v-if="orderSerials"> ({{ orderSerials }})</span>
              </div>
            </div>
            <div class="print-doc-meta mono">
              <div>Status: {{ statusLabel(detail.effectiveStatus) }}</div>
              <div>Issued: {{ detail.issuedAt }}</div>
              <div>Due: {{ detail.dueDate }}</div>
              <div>Terms: Net {{ detail.termsDays }} days</div>
            </div>
          </div>

          <div class="print-kpi-row">
            <div class="print-kpi">
              <span class="detail-label">Customer reference</span>
              <span class="detail-value">{{ (detail.order && detail.order.customerReference) || '—' }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Site address</span>
              <span class="detail-value">{{ (detail.order && detail.order.siteAddress) || '—' }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Rental period</span>
              <span class="detail-value mono">
                {{ detail.order ? `${detail.order.rentalPeriod.startDate} to ${detail.order.rentalPeriod.endDate}` : '—' }}
              </span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Statement total</span>
              <span class="detail-value mono">{{ formatCurrency(detail.total) }}</span>
            </div>
          </div>

          <div class="print-section">
            <h2 class="print-section-title">Itemized charges</h2>
            <table class="print-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                  <th class="num">Qty</th>
                  <th class="num">Rate</th>
                  <th class="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="li in detail.lineItems" :key="'pr-li-' + li.id">
                  <td class="nowrap">{{ statusLabel(li.category) }}</td>
                  <td>{{ li.description }}</td>
                  <td class="num mono">{{ li.quantity }}</td>
                  <td class="num mono">{{ formatCurrency(li.unitPrice) }}</td>
                  <td class="num mono" style="font-weight: 600;">{{ formatCurrency(li.amount) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style="display: flex; justify-content: flex-end;">
            <div style="min-width: 260px;">
              <div class="summary-row">
                <span>Subtotal</span>
                <span class="mono">{{ formatCurrency(detail.subtotal) }}</span>
              </div>
              <div class="summary-row">
                <span>Tax ({{ detail.taxRate }}%)</span>
                <span class="mono">{{ formatCurrency(detail.taxAmount) }}</span>
              </div>
              <div class="summary-row is-total">
                <span>Total {{ detail.effectiveStatus === 'PAID' ? 'paid' : 'due' }}</span>
                <span class="mono">{{ formatCurrency(detail.total) }}</span>
              </div>
            </div>
          </div>

          <div v-if="detail.remittance" class="print-section" style="border-top: 1px solid var(--border); padding-top: 12px;">
            <div style="font-size: 12px;">
              <strong>Remittance confirmation:</strong> Paid on <span class="mono">{{ detail.remittance.paidAt }}</span> ·
              Reference <span class="mono">{{ detail.remittance.reference }}</span>
              <span v-if="detail.remittance.description"> · {{ detail.remittance.description }}</span>
            </div>
          </div>

          <div v-if="detail.notes" style="font-size: 12px; color: var(--ink-secondary);">
            <strong>Notes:</strong> {{ detail.notes }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import auth from '../auth/auth'
import {
  formatCurrency,
  statusLabel,
  statusClass,
  todayIsoOffset,
  INVOICE_LINE_CATEGORIES
} from '../../utils/format'
import { notify } from '../../utils/notify'

function roundMoney(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export default {
  name: 'InvoiceDrawerModal',
  props: {
    invoiceId: {
      type: Number,
      default: null
    },
    mode: {
      type: String,
      default: 'view' // 'view' | 'edit' | 'issue'
    },
    readyOrders: {
      type: Array,
      default: () => []
    },
    initialOrderId: {
      type: Number,
      default: null
    }
  },
  data() {
    return {
      loading: false,
      saving: false,
      paying: false,
      voiding: false,
      confirmVoid: false,
      voidReason: '',
      error: '',
      detail: null,
      editing: false,
      showPrintSheet: false,
      selectedOrderId: this.initialOrderId || (this.readyOrders[0] ? this.readyOrders[0].id : null),
      categories: INVOICE_LINE_CATEGORIES,
      form: {
        lineItems: [],
        taxRate: 0,
        dueDate: todayIsoOffset(14),
        notes: ''
      },
      payForm: {
        reference: '',
        description: ''
      }
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    isIssueMode() {
      return this.mode === 'issue' && !this.detail
    },
    selectedReadyOrder() {
      if (!this.selectedOrderId) return this.readyOrders[0] || null
      return this.readyOrders.find((o) => o.id === this.selectedOrderId) || this.readyOrders[0] || null
    },
    canEdit() {
      return Boolean(
        this.detail &&
          this.detail.effectiveStatus !== 'PAID' &&
          this.detail.effectiveStatus !== 'VOID'
      )
    },
    drawerHeading() {
      if (this.isIssueMode) return 'Issue itemized invoice'
      if (this.detail) return `Invoice ${this.detail.invoiceNumber}`
      return 'Invoice statement'
    },
    headerReference() {
      if (this.isIssueMode && this.selectedReadyOrder) return `PO-${this.selectedReadyOrder.id}`
      if (this.detail) return `PO-${this.detail.poId}`
      return 'Invoice'
    },
    orderModel() {
      if (this.isIssueMode && this.selectedReadyOrder) return this.selectedReadyOrder.plantName
      if (this.detail && this.detail.order) return this.detail.order.plantName
      return 'Equipment rental'
    },
    orderSerials() {
      const list = this.isIssueMode
        ? this.selectedReadyOrder && this.selectedReadyOrder.assignedSerials
        : this.detail && this.detail.order && this.detail.order.assignedSerials
      return Array.isArray(list) && list.length ? list.join(', ') : ''
    },
    activeOrderCustomer() {
      if (!this.selectedReadyOrder) return ''
      return this.selectedReadyOrder.customerReference || this.selectedReadyOrder.createdby
    },
    draftTotals() {
      const subtotal = roundMoney(
        this.form.lineItems.reduce((sum, li) => sum + this.lineItemAmount(li), 0)
      )
      const rate = Math.max(0, Math.min(100, roundMoney(this.form.taxRate || 0)))
      const taxAmount = roundMoney(Math.max(0, subtotal) * (rate / 100))
      const total = roundMoney(subtotal + taxAmount)
      return { subtotal, taxRate: rate, taxAmount, total }
    },
    displaySubtotal() {
      if (this.isIssueMode || this.editing) return this.draftTotals.subtotal
      return this.detail ? this.detail.subtotal : 0
    },
    displayTaxRate() {
      if (this.isIssueMode || this.editing) return this.draftTotals.taxRate
      return this.detail ? this.detail.taxRate : 0
    },
    displayTaxAmount() {
      if (this.isIssueMode || this.editing) return this.draftTotals.taxAmount
      return this.detail ? this.detail.taxAmount : 0
    },
    displayTotal() {
      if (this.isIssueMode || this.editing) return this.draftTotals.total
      return this.detail ? this.detail.total : 0
    }
  },
  mounted() {
    if (this.mode === 'issue') {
      this.initIssueForm()
    } else if (this.invoiceId) {
      this.loadDetail().then(() => {
        if (this.mode === 'edit' && this.isClerk && this.canEdit) {
          this.startEdit()
        }
      })
    }
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    lineItemAmount(li) {
      const qty = Number(li.quantity || 0)
      let price = Number(li.unitPrice || 0)
      if (li.category === 'DISCOUNT' && price > 0) price = -price
      return roundMoney(qty * price)
    },
    initIssueForm() {
      const ord = this.selectedReadyOrder
      if (!ord) return
      const lines =
        Array.isArray(ord.suggestedLineItems) && ord.suggestedLineItems.length
          ? ord.suggestedLineItems.map((l) => ({
              category: l.category || 'HIRE',
              description: l.description,
              quantity: l.quantity,
              unitPrice: l.unitPrice
            }))
          : [
              {
                category: 'HIRE',
                description: `${ord.plantName} hire (${ord.days}d)`,
                quantity: ord.days || 1,
                unitPrice: ord.dailyRate || ord.estimatedTotal
              }
            ]
      this.form = {
        lineItems: lines,
        taxRate: 0,
        dueDate: todayIsoOffset(14),
        notes: ''
      }
    },
    onSelectReadyOrder() {
      this.initIssueForm()
    },
    loadDetail() {
      if (!this.invoiceId) return Promise.resolve()
      this.loading = true
      this.error = ''
      return HTTP()
        .get(`billing/invoices/${this.invoiceId}`)
        .then((res) => {
          this.detail = res.data
          this.payForm.reference = `TRF-${new Date().getFullYear()}-${String(this.detail.poId).padStart(4, '0')}`
          this.payForm.description = ''
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not load invoice statement.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    startEdit() {
      if (!this.detail) return
      this.error = ''
      this.form = {
        lineItems: (this.detail.lineItems || []).map((li) => ({
          category: li.category || 'HIRE',
          description: li.description,
          quantity: li.quantity,
          unitPrice: li.category === 'DISCOUNT' ? Math.abs(li.unitPrice) : li.unitPrice
        })),
        taxRate: this.detail.taxRate || 0,
        dueDate: this.detail.dueDate || todayIsoOffset(14),
        notes: this.detail.notes || ''
      }
      this.editing = true
    },
    cancelEditOrIssue() {
      this.error = ''
      if (this.isIssueMode) {
        this.$emit('close')
      } else {
        this.editing = false
      }
    },
    addLineItem() {
      this.form.lineItems.push({
        category: 'DELIVERY',
        description: '',
        quantity: 1,
        unitPrice: 0
      })
    },
    removeLineItem(idx) {
      if (this.form.lineItems.length <= 1) return
      this.form.lineItems.splice(idx, 1)
    },
    submitInvoice() {
      this.error = ''
      if (this.draftTotals.subtotal <= 0) {
        this.error = 'Invoice subtotal must be greater than €0.'
        return
      }
      const payload = {
        lineItems: this.form.lineItems.map((li) => ({
          category: li.category,
          description: String(li.description || '').trim(),
          quantity: Number(li.quantity),
          unitPrice:
            li.category === 'DISCOUNT'
              ? -Math.abs(Number(li.unitPrice))
              : Number(li.unitPrice)
        })),
        taxRate: Number(this.form.taxRate || 0),
        dueDate: this.form.dueDate,
        notes: String(this.form.notes || '').trim()
      }

      this.saving = true
      const req = this.isIssueMode
        ? HTTP().post('billing/invoices', {
            poId: this.selectedReadyOrder.id,
            ...payload
          })
        : HTTP().patch(`billing/invoices/${this.detail.id}`, payload)

      req
        .then((res) => {
          this.detail = res.data
          this.editing = false
          notify(
            this.isIssueMode
              ? `Invoice ${res.data.invoiceNumber} issued for PO-${res.data.poId}.`
              : `Invoice ${res.data.invoiceNumber} updated.`,
            'success'
          )
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not save invoice.'
        })
        .finally(() => {
          this.saving = false
        })
    },
    submitPayment() {
      if (!this.detail) return
      this.error = ''
      if (!this.payForm.reference) {
        this.error = 'Enter a transfer reference.'
        return
      }
      this.paying = true
      HTTP()
        .post(`billing/invoices/${this.detail.id}/pay`, {
          reference: this.payForm.reference,
          description: this.payForm.description
        })
        .then((res) => {
          this.detail = res.data
          notify(`Payment recorded for ${res.data.invoiceNumber}.`, 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not record payment.'
        })
        .finally(() => {
          this.paying = false
        })
    },
    submitVoid() {
      if (!this.detail) return
      this.error = ''
      this.voiding = true
      HTTP()
        .post(`billing/invoices/${this.detail.id}/void`, {
          reason: this.voidReason
        })
        .then((res) => {
          this.detail = res.data
          this.confirmVoid = false
          this.voidReason = ''
          notify(`Invoice ${res.data.invoiceNumber} voided. PO-${res.data.poId} reopened for billing.`, 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not void invoice.'
        })
        .finally(() => {
          this.voiding = false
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
