<template>
  <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Submit invoice payment" @click.self="$emit('close')">
    <form class="modal-panel" @submit.prevent="submit">
      <div class="modal-head">
        <div>
          <h2 class="modal-title">Submit invoice payment</h2>
          <p class="modal-sub">
            <span class="mono">PO-{{ order.id }}</span>
            <span v-if="order.invoice"> · <span class="mono">INV-{{ order.invoice.id }}</span></span>
            · {{ order.plant.name }}
          </p>
        </div>
        <button type="button" class="modal-close" aria-label="Close modal" @click="$emit('close')">&times;</button>
      </div>

      <div class="modal-body" style="display: flex; flex-direction: column; gap: 16px;">
        <div v-if="error" class="alert-error" role="alert">{{ error }}</div>

        <div class="surface" style="background: var(--bg-canvas); padding: 14px 16px;">
          <div class="summary-row">
            <span>Rental period</span>
            <span class="mono">{{ order.rentalPeriod.startDate }} to {{ order.rentalPeriod.endDate }}</span>
          </div>
          <div class="summary-row is-total">
            <span>Amount due</span>
            <span class="mono">{{ formatCurrency(order.total) }}</span>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="pay-ref">Transfer / remittance reference</label>
          <input
            id="pay-ref"
            v-model.trim="reference"
            class="input mono"
            type="text"
            placeholder="e.g. TRF-2026-0942"
            required
          />
        </div>

        <div class="field">
          <label class="field-label" for="pay-desc">Notes (optional)</label>
          <input
            id="pay-desc"
            v-model.trim="description"
            class="input"
            type="text"
            placeholder="Cost center or billing note"
          />
        </div>
      </div>

      <div class="modal-foot">
        <button type="button" class="btn" @click="$emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Recording...' : 'Record payment' }}
        </button>
      </div>
    </form>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import { formatCurrency } from '../../utils/format'
import { notify } from '../../utils/notify'

export default {
  name: 'PaymentModal',
  props: {
    order: { type: Object, required: true }
  },
  data() {
    return {
      reference: `TRF-${new Date().getFullYear()}-${String(this.order.id).padStart(4, '0')}`,
      description: '',
      error: '',
      submitting: false
    }
  },
  methods: {
    formatCurrency,
    submit() {
      this.error = ''
      if (!this.reference) {
        this.error = 'Enter a payment reference.'
        return
      }
      this.submitting = true
      HTTP()
        .post(`sales/orders/${this.order.id}/remittance`, {
          reference: this.reference,
          description: this.description
        })
        .then((res) => {
          notify(`Payment recorded for PO-${this.order.id}.`, 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not record payment.'
        })
        .finally(() => {
          this.submitting = false
        })
    }
  }
}
</script>
