<template>
  <div style="display: flex; flex-direction: column; gap: 16px;">
    <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
      <div class="surface-meta">
        Showing available models for
        <span class="mono" style="color: var(--ink-primary); font-weight: 500;">{{ startDate }} to {{ endDate }}</span>
        · {{ days }} {{ days === 1 ? 'day' : 'days' }}
      </div>
      <button type="button" class="btn btn-sm" @click="$emit('back')">Change dates</button>
    </div>

    <div v-if="plants.length === 0" class="empty-state">
      <h3 class="empty-title">No equipment available</h3>
      <p class="empty-text">No models matched your search for those dates. Try broadening the search or shifting the rental period.</p>
      <button type="button" class="btn btn-sm" @click="$emit('back')">Adjust search</button>
    </div>

    <div v-else class="table-wrap" style="border: 1px solid var(--border); border-radius: var(--radius-sm);">
      <table class="data-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Category</th>
            <th>Available</th>
            <th class="num">Daily rate</th>
            <th class="num">Est. total</th>
            <th class="num">Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="plant in plants" :key="plant.id || plant._id">
            <td>
              <div class="cell-primary">{{ plant.name }}</div>
              <div class="cell-secondary">{{ plant.description }}</div>
            </td>
            <td style="color: var(--ink-secondary);">{{ plant.category || 'Equipment' }}</td>
            <td class="mono">{{ plant.availableUnits }} / {{ plant.totalUnits }}</td>
            <td class="num">{{ formatCurrency(plant.price) }}</td>
            <td class="num cell-primary">{{ formatCurrency(Number(plant.price) * days) }}</td>
            <td class="num">
              <button type="button" class="btn btn-primary btn-sm" @click="$emit('selectPlant', plant)">
                Select
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script>
import { formatCurrency } from '../../utils/format'

export default {
  name: 'QueryResult',
  props: {
    plants: { type: Array, default: () => [] },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    days: { type: Number, default: 1 }
  },
  methods: {
    formatCurrency
  }
}
</script>