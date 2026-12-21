<template>
  <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Request rental extension" @click.self="$emit('close')">
    <form class="modal-panel" @submit.prevent="submit">
      <div class="modal-head">
        <div>
          <h2 class="modal-title">Request extension</h2>
          <p class="modal-sub">
            <span class="mono">PO-{{ order.id }}</span> · {{ order.plant.name }} · Current end date:
            <span class="mono">{{ order.rentalPeriod.endDate }}</span>
          </p>
        </div>
        <button type="button" class="modal-close" aria-label="Close modal" @click="$emit('close')">&times;</button>
      </div>

      <div class="modal-body" style="display: flex; flex-direction: column; gap: 16px;">
        <div v-if="error" class="alert-error" role="alert">{{ error }}</div>

        <div class="field">
          <label class="field-label" for="ext-end">New end date</label>
          <input
            id="ext-end"
            v-model="endDate"
            class="input mono"
            type="date"
            :min="minEndDate"
            required
          />
        </div>

        <div class="field">
          <label class="field-label" for="ext-reason">Reason for extension</label>
          <textarea
            id="ext-reason"
            v-model.trim="reason"
            class="textarea"
            placeholder="Describe schedule change or weather delay"
          ></textarea>
        </div>

        <div class="surface" style="background: var(--bg-canvas); padding: 14px 16px;">
          <div class="summary-row">
            <span>Extra days</span>
            <span class="mono">+{{ extraDays }}</span>
          </div>
          <div class="summary-row is-total">
            <span>Updated order total</span>
            <span class="mono">{{ formatCurrency(projectedTotal) }}</span>
          </div>
        </div>
      </div>

      <div class="modal-foot">
        <button type="button" class="btn" @click="$emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Sending...' : 'Submit request' }}
        </button>
      </div>
    </form>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import { computeDays, formatCurrency } from '../../utils/format'
import { notify } from '../../utils/notify'

export default {
  name: 'ExtensionModal',
  props: {
    order: { type: Object, required: true }
  },
  data() {
    const next = new Date(this.order.rentalPeriod.endDate)
    next.setUTCDate(next.getUTCDate() + 2)
    const minDate = new Date(this.order.rentalPeriod.endDate)
    minDate.setUTCDate(minDate.getUTCDate() + 1)
    return {
      minEndDate: minDate.toISOString().slice(0, 10),
      endDate: next.toISOString().slice(0, 10),
      reason: '',
      error: '',
      submitting: false
    }
  },
  computed: {
    extraDays() {
      if (!this.endDate || this.endDate <= this.order.rentalPeriod.endDate) return 0
      return computeDays(this.order.rentalPeriod.endDate, this.endDate)
    },
    projectedTotal() {
      const rate = Number(this.order.plant && this.order.plant.price) || 0
      const totalDays = computeDays(this.order.rentalPeriod.startDate, this.endDate)
      return rate * totalDays
    }
  },
  methods: {
    formatCurrency,
    submit() {
      this.error = ''
      if (!this.endDate || this.endDate <= this.order.rentalPeriod.endDate) {
        this.error = 'Choose an end date after the current rental end date.'
        return
      }
      this.submitting = true
      HTTP()
        .post(`sales/orders/${this.order.id}/extension`, {
          endDate: this.endDate,
          reason: this.reason
        })
        .then((res) => {
          notify(`Extension requested for PO-${this.order.id}.`, 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not request extension.'
        })
        .finally(() => {
          this.submitting = false
        })
    }
  }
}
</script>
