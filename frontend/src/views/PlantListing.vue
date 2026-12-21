<template>
  <div style="display: flex; flex-direction: column; gap: 20px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">Equipment fleet</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Dispatch units from the yard, log inspections and service blockouts, and inspect active assignments.' : 'Browse all physical units in the RentIt yard, current availability, and inspection status.' }}
        </p>
      </div>
    </div>

    <section class="surface">
      <div class="toolbar">
        <div class="sched-filters">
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

          <div class="segmented" role="tablist" aria-label="Filter fleet by condition">
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': conditionFilter === 'ALL' }"
              @click="setConditionFilter('ALL')"
            >
              <span>All conditions</span>
            </button>
            <button
              type="button"
              class="seg-btn"
              :class="{ 'is-active': conditionFilter === 'ATTENTION' }"
              @click="setConditionFilter('ATTENTION')"
            >
              <span>Attention needed</span>
              <span class="seg-count">{{ attentionCount }}</span>
            </button>
          </div>
        </div>

        <input
          v-model="searchQuery"
          class="input search-input"
          type="search"
          placeholder="Search serial, model, condition..."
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
              <th class="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in filteredPlants" :key="item.id">
              <td class="fleet-nowrap">
                <button
                  type="button"
                  class="fleet-serial-link mono cell-primary"
                  @click="openDrawer(item, false)"
                >
                  {{ item.serialNumber }}
                </button>
                <div class="cell-secondary mono">{{ item.meterHours || 0 }} hrs</div>
              </td>
              <td>
                <div class="cell-primary">{{ item.plantInfo.name }}</div>
                <div class="cell-secondary">{{ item.plantInfo.description }}</div>
              </td>
              <td class="fleet-nowrap">
                <div :class="statusClass(item.equipmentCondition)">
                  {{ statusLabel(item.equipmentCondition) }}
                </div>
                <div v-if="item.nextScheduledBlockout" class="cell-secondary mono">
                  Blocked {{ item.nextScheduledBlockout.blockStartDate }} → {{ item.nextScheduledBlockout.blockEndDate }}
                </div>
                <div v-else-if="item.latestMaintenance" class="cell-secondary mono">
                  Last log {{ item.latestMaintenance.performedAt }}
                </div>
              </td>
              <td class="num fleet-nowrap">{{ formatCurrency(item.plantInfo.price) }}</td>
              <td class="fleet-nowrap">
                <span :class="statusClass(item.location)">{{ statusLabel(item.location) }}</span>
              </td>
              <td class="fleet-nowrap">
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
              <td class="num">
                <div class="row-actions">
                  <button
                    type="button"
                    class="btn btn-sm"
                    @click="openDrawer(item, false)"
                  >
                    {{ isClerk ? (item.openMaintenanceCount > 0 ? `Inspect (${item.openMaintenanceCount})` : 'Service log') : 'Status log' }}
                  </button>
                  <template v-if="isClerk">
                    <button
                      v-if="item.location === 'IN_STORE' || item.location === 'RETURNED'"
                      type="button"
                      class="btn btn-primary btn-sm"
                      :disabled="busyId === item.id || isDispatchBlocked(item)"
                      :title="isDispatchBlocked(item) ? 'Resolve active maintenance or out-of-service hold before dispatching' : ''"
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
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <transition name="modal">
      <unit-maintenance-drawer
        v-if="drawerUnit"
        :unit="drawerUnit"
        :initial-log-form="drawerInitialForm"
        @close="drawerUnit = null"
        @updated="onUnitUpdated"
      />
    </transition>
  </div>
</template>

<script>
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../utils/format'
import { notify } from '../utils/notify'
import UnitMaintenanceDrawer from '../components/fleet/UnitMaintenanceDrawer.vue'

export default {
  name: 'PlantListing',
  components: {
    UnitMaintenanceDrawer
  },
  data() {
    return {
      plants: [],
      loading: true,
      busyId: null,
      locationFilter: (this.$route.query.location || 'ALL').toUpperCase(),
      conditionFilter: (this.$route.query.condition || 'ALL').toUpperCase(),
      searchQuery: '',
      drawerUnit: null,
      drawerInitialForm: false,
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
    attentionCount() {
      return this.plants.filter(
        (i) => i.equipmentCondition !== 'SERVICEABLE' || (i.openMaintenanceCount && i.openMaintenanceCount > 0)
      ).length
    },
    filteredPlants() {
      const q = this.searchQuery.trim().toLowerCase()
      return this.plants.filter((item) => {
        if (this.locationFilter !== 'ALL' && item.location !== this.locationFilter) {
          return false
        }
        if (this.conditionFilter === 'ATTENTION') {
          const flagged = item.equipmentCondition !== 'SERVICEABLE' || (item.openMaintenanceCount && item.openMaintenanceCount > 0)
          if (!flagged) return false
        }
        if (!q) return true
        const hay = [
          item.serialNumber,
          item.equipmentCondition,
          statusLabel(item.equipmentCondition),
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
    },
    '$route.query.condition'(val) {
      this.conditionFilter = (val || 'ALL').toUpperCase()
    }
  },
  mounted() {
    this.loadFleet()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    isDispatchBlocked(item) {
      return item.equipmentCondition === 'IN_MAINTENANCE' || item.equipmentCondition === 'OUT_OF_SERVICE'
    },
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
    syncQuery() {
      const query = {}
      if (this.locationFilter !== 'ALL') query.location = this.locationFilter
      if (this.conditionFilter !== 'ALL') query.condition = this.conditionFilter
      this.$router.replace({ path: '/plantlisting', query }).catch(() => {})
    },
    setFilter(val) {
      this.locationFilter = val
      this.syncQuery()
    },
    setConditionFilter(val) {
      this.conditionFilter = val
      this.syncQuery()
    },
    resetFilters() {
      this.searchQuery = ''
      this.locationFilter = 'ALL'
      this.conditionFilter = 'ALL'
      this.syncQuery()
    },
    openDrawer(item, openForm = false) {
      this.drawerUnit = item
      this.drawerInitialForm = Boolean(openForm)
    },
    onUnitUpdated(updatedUnit) {
      if (updatedUnit && updatedUnit.id) {
        this.plants = this.plants.map((p) => (p.id === updatedUnit.id ? updatedUnit : p))
        if (this.drawerUnit && this.drawerUnit.id === updatedUnit.id) {
          this.drawerUnit = updatedUnit
        }
      } else {
        this.loadFleet()
      }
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
