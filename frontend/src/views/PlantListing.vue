<template>
  <div style="display: flex; flex-direction: column; gap: 20px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Equipment fleet</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Dispatch units from the yard, mark returns, and inspect active assignments.' : 'Browse all physical units in the RentIt yard and current availability.' }}
        </p>
      </div>
    </div>

    <section class="surface">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="Filter fleet by location">
          <button
            v-for="tab in tabs"
            :key="tab.value"
            type="button"
            class="seg-btn"
            :class="{ 'is-active': locationFilter === tab.value }"
            @click="setFilter(tab.value)"
          >
            <span>{{ tab.label }}</span>
            <span class="seg-count">{{ countFor(tab.value) }}</span>
          </button>
        </div>

        <input
          v-model="searchQuery"
          class="input search-input"
          type="search"
          placeholder="Search serial or model..."
          aria-label="Search fleet"
        />
      </div>

      <div v-if="loading" class="surface-body" style="display: flex; flex-direction: column; gap: 12px;">
        <div v-for="n in 5" :key="n" class="skeleton-line" style="height: 18px;"></div>
      </div>

      <div v-else-if="filteredPlants.length === 0" class="empty-state">
        <h3 class="empty-title">No units match</h3>
        <p class="empty-text">Clear your filter or search term to see all fleet equipment.</p>
        <button type="button" class="btn btn-sm" @click="resetFilters">Reset filters</button>
      </div>

      <div v-else class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Serial</th>
              <th>Equipment</th>
              <th>Condition</th>
              <th class="num">Daily rate</th>
              <th>Location</th>
              <th>Current order</th>
              <th v-if="isClerk" class="num">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in filteredPlants" :key="item.id">
              <td class="mono cell-primary">{{ item.serialNumber }}</td>
              <td>
                <div class="cell-primary">{{ item.plantInfo.name }}</div>
                <div class="cell-secondary">{{ item.plantInfo.description }}</div>
              </td>
              <td style="color: var(--ink-secondary);">{{ statusLabel(item.equipmentCondition) }}</td>
              <td class="num">{{ formatCurrency(item.plantInfo.price) }}</td>
              <td>
                <span :class="statusClass(item.location)">{{ statusLabel(item.location) }}</span>
              </td>
              <td>
                <template v-if="item.currentOrder">
                  <router-link
                    :to="{ path: '/plantorder', query: { status: item.currentOrder.status } }"
                    class="mono"
                    style="color: var(--amber-ink); font-weight: 600;"
                  >
                    PO-{{ item.currentOrder.id }}
                  </router-link>
                  <div class="cell-secondary mono">
                    {{ item.currentOrder.startDate }} / {{ item.currentOrder.endDate }}
                  </div>
                </template>
                <span v-else class="surface-meta">Unassigned</span>
              </td>
              <td v-if="isClerk" class="num">
                <button
                  v-if="item.location === 'IN_STORE' || item.location === 'RETURNED'"
                  type="button"
                  class="btn btn-primary btn-sm"
                  :disabled="busyId === item.id"
                  @click="updateUnit(item.id, 'dispatch', 'Unit dispatched from yard.')"
                >
                  Dispatch
                </button>
                <button
                  v-else-if="item.location === 'DISPATCHED'"
                  type="button"
                  class="btn btn-sm"
                  :disabled="busyId === item.id"
                  @click="updateUnit(item.id, 'return', 'Unit marked as returned.')"
                >
                  Mark returned
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../utils/format'
import { notify } from '../utils/notify'

export default {
  name: 'PlantListing',
  data() {
    return {
      plants: [],
      loading: true,
      busyId: null,
      locationFilter: (this.$route.query.location || 'ALL').toUpperCase(),
      searchQuery: '',
      tabs: [
        { label: 'All units', value: 'ALL' },
        { label: 'In store', value: 'IN_STORE' },
        { label: 'Dispatched', value: 'DISPATCHED' },
        { label: 'Returned', value: 'RETURNED' }
      ]
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    filteredPlants() {
      const q = this.searchQuery.trim().toLowerCase()
      return this.plants.filter((item) => {
        if (this.locationFilter !== 'ALL' && item.location !== this.locationFilter) {
          return false
        }
        if (!q) return true
        const hay = [
          item.serialNumber,
          item.plantInfo && item.plantInfo.name,
          item.plantInfo && item.plantInfo.description,
          item.currentOrder && `po-${item.currentOrder.id}`
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return hay.includes(q)
      })
    }
  },
  watch: {
    '$route.query.location'(val) {
      this.locationFilter = (val || 'ALL').toUpperCase()
    }
  },
  mounted() {
    this.loadFleet()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    loadFleet() {
      this.loading = this.plants.length === 0
      HTTP()
        .get('sales/plants/listing')
        .then((res) => {
          this.plants = res.data
        })
        .catch(() => {
          notify('Failed to load equipment fleet.', 'error')
        })
        .finally(() => {
          this.loading = false
        })
    },
    countFor(loc) {
      if (loc === 'ALL') return this.plants.length
      return this.plants.filter((i) => i.location === loc).length
    },
    setFilter(val) {
      this.locationFilter = val
      this.$router.replace({ path: '/plantlisting', query: val === 'ALL' ? {} : { location: val } }).catch(() => {})
    },
    resetFilters() {
      this.searchQuery = ''
      this.setFilter('ALL')
    },
    updateUnit(id, action, successMsg) {
      this.busyId = id
      HTTP()
        .post(`sales/plants/${action}/${id}`)
        .then((res) => {
          this.plants = this.plants.map((item) => (item.id === res.data.id ? res.data : item))
          notify(successMsg, 'success')
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not update unit location.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.busyId = null
        })
    }
  }
}
</script>
