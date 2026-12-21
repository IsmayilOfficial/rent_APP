<template>
  <div class="modal-backdrop" role="dialog" aria-modal="true" :aria-label="'Order PO-' + po.id + ' details'" @click.self="$emit('close')">
    <div class="modal-panel">
      <div class="modal-head">
        <div>
          <h2 class="modal-title">Purchase order <span class="mono">PO-{{ po.id }}</span></h2>
          <p class="modal-sub">
            <span :class="statusClass(po.status)">{{ statusLabel(po.status) }}</span>
            <span aria-hidden="true"> · </span>
            <span>Created by {{ po.createdby }}</span>
          </p>
        </div>
        <button type="button" class="modal-close" aria-label="Close modal" @click="$emit('close')">&times;</button>
      </div>

      <div class="modal-body">
        <div class="detail-grid">
          <div class="detail-item">
            <span class="detail-label">Equipment</span>
            <span class="detail-value">{{ po.plant ? po.plant.name : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Specification</span>
            <span class="detail-value">{{ po.plant ? po.plant.description : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Rental period</span>
            <span class="detail-value mono">{{ po.rentalPeriod.startDate }} to {{ po.rentalPeriod.endDate }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Duration &amp; rate</span>
            <span class="detail-value mono">
              {{ po.days }} {{ po.days === 1 ? 'day' : 'days' }} · {{ formatCurrency(po.plant ? po.plant.price : 0) }}/day
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Customer reference</span>
            <span class="detail-value">{{ po.customerReference || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Site address</span>
            <span class="detail-value">{{ po.siteAddress || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Assigned unit(s)</span>
            <span class="detail-value mono" v-if="po.reservations && po.reservations.length">
              <span v-for="(u, i) in po.reservations" :key="u.id">
                {{ u.serialNumber }} ({{ statusLabel(u.location) }})<span v-if="i < po.reservations.length - 1">, </span>
              </span>
            </span>
            <span class="detail-value surface-meta" v-else>No unit currently reserved</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Order total</span>
            <span class="detail-value mono" style="font-size: 16px; font-weight: 700;">{{ formatCurrency(po.total) }}</span>
          </div>
        </div>

        <template v-if="po.notes">
          <hr class="divider" />
          <div class="detail-item">
            <span class="detail-label">Delivery notes</span>
            <span class="detail-value" style="font-weight: 400; color: var(--ink-secondary);">{{ po.notes }}</span>
          </div>
        </template>

        <template v-if="po.extension">
          <hr class="divider" />
          <div class="alert-amber">
            <strong>Extension request:</strong>
            End date moved from <span class="mono">{{ po.extension.oldEndDate }}</span>
            to <span class="mono">{{ po.extension.endDate }}</span>.
            <span v-if="po.extension.reason"> Reason: {{ po.extension.reason }}</span>
          </div>
        </template>

        <template v-if="po.invoice">
          <hr class="divider" />
          <div class="detail-grid">
            <div class="detail-item">
              <span class="detail-label">Invoice</span>
              <span class="detail-value mono">
                {{ po.invoice.invoiceNumber || ('INV-' + po.invoice.id) }} · {{ formatCurrency(po.invoice.total) }}
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Invoice status</span>
              <span class="detail-value" :class="statusClass(po.invoice.status)">{{ statusLabel(po.invoice.status) }}</span>
            </div>
          </div>
        </template>

        <template v-if="po.remittance">
          <hr class="divider" />
          <div class="detail-grid">
            <div class="detail-item">
              <span class="detail-label">Payment reference</span>
              <span class="detail-value mono">{{ po.remittance.reference }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Paid on</span>
              <span class="detail-value mono">{{ po.remittance.paidAt }}</span>
            </div>
          </div>
        </template>
      </div>

      <div class="modal-foot">
        <template v-if="isClerk && po.status === 'PENDING'">
          <button type="button" class="btn btn-danger" :disabled="busy" @click="act('accept', 'DELETE', 'Order rejected.')">
            Reject
          </button>
          <button type="button" class="btn btn-primary" :disabled="busy" @click="act('accept', 'POST', 'Order accepted.')">
            Accept order
          </button>
        </template>

        <template v-else-if="isClerk && po.status === 'PENDING_EXTENSION'">
          <button type="button" class="btn btn-danger" :disabled="busy" @click="act('extension/reject', 'DELETE', 'Extension declined.')">
            Decline extension
          </button>
          <button type="button" class="btn btn-primary" :disabled="busy" @click="act('extension/accept', 'POST', 'Extension approved.')">
            Approve extension
          </button>
        </template>

        <template v-else-if="isClerk && (po.status === 'OPEN' || po.status === 'REJECT_EXTENSION') && po.isReturned">
          <button type="button" class="btn btn-primary" :disabled="busy" @click="act('invoice', 'POST', 'Invoice issued.')">
            Send invoice
          </button>
        </template>

        <template v-else-if="!isClerk && (po.status === 'OPEN' || po.status === 'REJECT_EXTENSION')">
          <button type="button" class="btn btn-primary" @click="$emit('request-extension', po)">
            Request extension
          </button>
        </template>

        <template v-else-if="!isClerk && po.status === 'INVOICED'">
          <button type="button" class="btn btn-primary" @click="$emit('request-payment', po)">
            Submit payment
          </button>
        </template>

        <router-link
          v-if="po.invoice"
          :to="'/invoices?invoiceId=' + po.invoice.id"
          class="btn"
          @click.native="$emit('close')"
        >
          View statement
        </router-link>

        <button type="button" class="btn" @click="$emit('close')">Close</button>
      </div>
    </div>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import auth from '../auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../../utils/format'
import { notify } from '../../utils/notify'

export default {
  name: 'PODetailsModal',
  props: {
    po: { type: Object, required: true }
  },
  data() {
    return { busy: false }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    }
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    act(subpath, method, successMsg) {
      this.busy = true
      HTTP()({ method, url: `sales/orders/${this.po.id}/${subpath}` })
        .then((res) => {
          notify(successMsg, 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Action failed.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.busy = false
        })
    }
  }
}
</script>