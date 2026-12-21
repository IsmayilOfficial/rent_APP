<template>
  <form @submit.prevent="submit" class="dashboard-split" style="align-items: start;">
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div v-if="validationError" class="alert-error" role="alert">
        {{ validationError }}
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field-label" for="po-customer">Customer reference</label>
          <input
            id="po-customer"
            v-model.trim="customer"
            class="input"
            type="text"
            placeholder="e.g. BLD-SITE-14"
            required
          />
        </div>

        <div class="field">
          <label class="field-label" for="po-address">Site address</label>
          <input
            id="po-address"
            v-model.trim="siteAddress"
            class="input"
            type="text"
            placeholder="Delivery location or gate"
            required
          />
        </div>
      </div>

      <div class="field">
        <label class="field-label" for="po-notes">Delivery notes (optional)</label>
        <textarea
          id="po-notes"
          v-model.trim="notes"
          class="textarea"
          placeholder="Attachments needed, site contact, or gate access instructions"
        ></textarea>
      </div>

      <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
        <button type="submit" class="btn btn-primary" :disabled="submitting || !order.plant.name">
          {{ submitting ? 'Submitting...' : 'Submit purchase order' }}
        </button>
        <button type="button" class="btn" @click="$emit('removePlant')">
          Change equipment
        </button>
      </div>
    </div>

    <aside class="surface" style="background: var(--bg-canvas);">
      <div class="surface-header">
        <h3 class="surface-title">Order summary</h3>
        <button
          type="button"
          class="btn-ghost btn-sm"
          style="border: 0; color: var(--red); cursor: pointer; font-weight: 600;"
          @click="$emit('removePlant')"
        >
          Remove
        </button>
      </div>
      <div class="surface-body" v-if="order.plant && order.plant.name">
        <div class="cell-primary" style="font-size: 15px;">{{ order.plant.name }}</div>
        <div class="cell-secondary" style="margin-bottom: 16px;">{{ order.plant.description }}</div>

        <div class="summary-row">
          <span>Period</span>
          <span class="mono">{{ order.rentalPeriod.startDate }} to {{ order.rentalPeriod.endDate }}</span>
        </div>
        <div class="summary-row">
          <span>Duration</span>
          <span class="mono">{{ days }} {{ days === 1 ? 'day' : 'days' }}</span>
        </div>
        <div class="summary-row">
          <span>Daily rate</span>
          <span class="mono">{{ formatCurrency(order.plant.price) }}</span>
        </div>
        <div class="summary-row is-total">
          <span>Estimated total</span>
          <span class="mono">{{ formatCurrency(order.total) }}</span>
        </div>
      </div>
    </aside>
  </form>
</template>

<script>
import { formatCurrency } from '../../utils/format'

export default {
  name: 'OrderData',
  props: {
    order: { type: Object, required: true },
    days: { type: Number, default: 1 },
    submitting: Boolean
  },
  data() {
    return {
      customer: '',
      siteAddress: '',
      notes: '',
      validationError: ''
    }
  },
  methods: {
    formatCurrency,
    submit() {
      this.validationError = ''
      if (!this.customer || !this.siteAddress) {
        this.validationError = 'Enter both a customer reference and delivery site address.'
        return
      }
      this.$emit('submitPurchaseOrder', {
        customer: this.customer,
        siteAddress: this.siteAddress,
        notes: this.notes
      })
    }
  }
}
</script>