<template>
  <form @submit.prevent="submit" style="display: flex; flex-direction: column; gap: 20px;">
    <div v-if="validationError" class="alert-error" role="alert">
      {{ validationError }}
    </div>

    <div class="form-grid-3">
      <div class="field">
        <label class="field-label" for="catalog-name">Equipment name or type</label>
        <input
          id="catalog-name"
          v-model="query.name"
          class="input"
          type="text"
          placeholder="e.g. mini, excavator, truck (leave blank for all)"
        />
      </div>

      <div class="field">
        <label class="field-label" for="catalog-start">Start date</label>
        <input
          id="catalog-start"
          v-model="query.startDate"
          class="input mono"
          type="date"
          required
        />
      </div>

      <div class="field">
        <label class="field-label" for="catalog-end">End date</label>
        <input
          id="catalog-end"
          v-model="query.endDate"
          class="input mono"
          type="date"
          required
        />
      </div>
    </div>

    <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
      <div class="segmented" aria-label="Quick category filter">
        <button
          v-for="preset in presets"
          :key="preset.label"
          type="button"
          class="seg-btn"
          :class="{ 'is-active': query.name.toLowerCase() === preset.value }"
          @click="query.name = preset.value"
        >
          {{ preset.label }}
        </button>
      </div>

      <button type="submit" class="btn btn-primary" :disabled="loading">
        {{ loading ? 'Checking...' : 'Check availability' }}
      </button>
    </div>
  </form>
</template>

<script>
export default {
  name: 'CatalogQuery',
  props: {
    loading: Boolean,
    initialQuery: {
      type: Object,
      default: () => ({ name: '', startDate: '', endDate: '' })
    }
  },
  data() {
    return {
      query: {
        name: this.initialQuery.name || '',
        startDate: this.initialQuery.startDate || '',
        endDate: this.initialQuery.endDate || ''
      },
      validationError: '',
      presets: [
        { label: 'All equipment', value: '' },
        { label: 'Mini excavator', value: 'mini' },
        { label: 'Midi excavator', value: 'midi' },
        { label: 'Maxi excavator', value: 'maxi' },
        { label: 'Dump truck', value: 'd-truck' }
      ]
    }
  },
  methods: {
    submit() {
      this.validationError = ''
      if (!this.query.startDate || !this.query.endDate) {
        this.validationError = 'Select both a start date and an end date.'
        return
      }
      if (this.query.endDate < this.query.startDate) {
        this.validationError = 'End date must be on or after the start date.'
        return
      }
      this.$emit('submitCatalogQuery', { ...this.query })
    }
  }
}
</script>