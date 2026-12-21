<template>
  <div style="display: flex; flex-direction: column; gap: 20px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">{{ isClerk ? 'Purchase orders' : 'My purchase orders' }}</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Review incoming requests, manage extensions, and issue invoices for returned units.' : 'Track order status, request rental extensions, and settle open invoices.' }}
        </p>
      </div>
    </div>

    <section class="surface">
      <div class="toolbar">
        <div class="segmented" role="tablist" aria-label="Filter orders by status">
          <button
            v-for="tab in statusTabs"
            :key="tab.value"
            type="button"
            class="seg-btn"
            :class="{ 'is-active': statusFilter === tab.value }"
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
          placeholder="Search PO, equipment, customer..."
          aria-label="Search orders"
        />
      </div>

      <div v-if="loading" class="surface-body" style="display: flex; flex-direction: column; gap: 12px;">
        <div v-for="n in 4" :key="n" class="skeleton-line" style="height: 20px;"></div>
      </div>

      <div v-else-if="filteredOrders.length === 0" class="empty-state">
        <h3 class="empty-title">No matching orders</h3>
        <p class="empty-text">Try switching the status filter or clearing your search query.</p>
        <button
          v-if="statusFilter !== 'ALL' || searchQuery"
          type="button"
          class="btn btn-sm"
          @click="resetFilters"
        >
          Reset filters
        </button>
        <router-link v-else to="/orders/new" class="btn btn-primary btn-sm">Create order</router-link>
      </div>

      <div v-else class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Equipment</th>
              <th>Customer &amp; Site</th>
              <th>Period</th>
              <th>Status</th>
              <th class="num">Total</th>
              <th class="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="order in filteredOrders" :key="order.id">
              <td class="mono cell-primary nowrap">
                PO-{{ order.id }}
                <div class="cell-secondary nowrap" v-if="order.reservations && order.reservations.length">
                  {{ order.reservations.map(r => r.serialNumber).join(', ') }}
                </div>
              </td>
              <td>
                <div class="cell-primary">{{ order.plant.name }}</div>
                <div class="cell-secondary">{{ order.plant.description }}</div>
              </td>
              <td>
                <div class="cell-primary">{{ order.customerReference || order.createdby }}</div>
                <div class="cell-secondary">{{ order.siteAddress || '—' }}</div>
              </td>
              <td class="mono nowrap">
                {{ order.rentalPeriod.startDate }} / {{ order.rentalPeriod.endDate }}
                <div class="cell-secondary">{{ order.days }} {{ order.days === 1 ? 'day' : 'days' }}</div>
              </td>
              <td>
                <span :class="statusClass(order.status)">{{ statusLabel(order.status) }}</span>
              </td>
              <td class="num cell-primary">{{ formatCurrency(order.total) }}</td>
              <td class="num">
                <div class="row-actions">
                  <!-- Clerk actions -->
                  <template v-if="isClerk && order.status === 'PENDING'">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'accept', 'POST', 'Order accepted and opened.')"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      class="btn btn-danger btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'accept', 'DELETE', 'Order rejected.')"
                    >
                      Reject
                    </button>
                  </template>

                  <template v-else-if="isClerk && order.status === 'PENDING_EXTENSION'">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'extension/accept', 'POST', 'Extension approved.')"
                    >
                      Approve ext.
                    </button>
                    <button
                      type="button"
                      class="btn btn-danger btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'extension/reject', 'DELETE', 'Extension declined.')"
                    >
                      Decline
                    </button>
                  </template>

                  <template v-else-if="isClerk && (order.status === 'OPEN' || order.status === 'REJECT_EXTENSION') && order.isReturned">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'invoice', 'POST', 'Invoice issued.')"
                    >
                      Invoice
                    </button>
                  </template>

                  <!-- Site engineer actions -->
                  <template v-if="!isClerk && order.status === 'PENDING'">
                    <button
                      type="button"
                      class="btn btn-danger btn-sm"
                      :disabled="busyId === order.id"
                      @click="runAction(order.id, 'cancel', 'POST', 'Order cancelled.')"
                    >
                      Cancel
                    </button>
                  </template>

                  <template v-else-if="order.status === 'OPEN' || order.status === 'REJECT_EXTENSION'">
                    <button
                      v-if="!isClerk"
                      type="button"
                      class="btn btn-sm"
                      @click="extensionOrder = order"
                    >
                      Extend
                    </button>
                  </template>

                  <template v-else-if="order.status === 'INVOICED'">
                    <button
                      v-if="!isClerk"
                      type="button"
                      class="btn btn-primary btn-sm"
                      @click="paymentOrder = order"
                    >
                      Pay
                    </button>
                  </template>

                  <button type="button" class="btn btn-sm" @click="viewDetails(order.id)">
                    Details
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <transition name="modal">
      <po-details-modal
        v-if="selectedOrder"
        :po="selectedOrder"
        @close="selectedOrder = null"
        @updated="onModalUpdated"
        @request-extension="switchToExtension"
        @request-payment="switchToPayment"
      />
    </transition>

    <transition name="modal">
      <extension-modal
        v-if="extensionOrder"
        :order="extensionOrder"
        @close="extensionOrder = null"
        @updated="onModalUpdated"
      />
    </transition>

    <transition name="modal">
      <payment-modal
        v-if="paymentOrder"
        :order="paymentOrder"
        @close="paymentOrder = null"
        @updated="onModalUpdated"
      />
    </transition>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import auth from '../auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../../utils/format'
import { notify } from '../../utils/notify'
import PoDetailsModal from './PODetailsModal.vue'
import ExtensionModal from './ExtensionModal.vue'
import PaymentModal from './PaymentModal.vue'

export default {
  name: 'OpenOrders',
  components: {
    PoDetailsModal,
    ExtensionModal,
    PaymentModal
  },
  data() {
    return {
      orders: [],
      loading: true,
      busyId: null,
      statusFilter: (this.$route.query.status || 'ALL').toUpperCase(),
      searchQuery: '',
      selectedOrder: null,
      extensionOrder: null,
      paymentOrder: null,
      statusTabs: [
        { label: 'All', value: 'ALL' },
        { label: 'Pending', value: 'PENDING' },
        { label: 'Extensions', value: 'PENDING_EXTENSION' },
        { label: 'Open', value: 'OPEN' },
        { label: 'Invoiced', value: 'INVOICED' },
        { label: 'Closed', value: 'CLOSED' }
      ]
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    filteredOrders() {
      const q = this.searchQuery.trim().toLowerCase()
      return this.orders.filter((order) => {
        if (this.statusFilter !== 'ALL' && order.status !== this.statusFilter) {
          return false
        }
        if (!q) return true
        const hay = [
          `po-${order.id}`,
          order.plant && order.plant.name,
          order.plant && order.plant.description,
          order.customerReference,
          order.siteAddress,
          order.createdby
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return hay.includes(q)
      })
    }
  },
  watch: {
    '$route.query.status'(val) {
      this.statusFilter = (val || 'ALL').toUpperCase()
    }
  },
  mounted() {
    this.loadOrders()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    loadOrders() {
      this.loading = this.orders.length === 0
      HTTP()
        .get('sales/orders')
        .then((res) => {
          this.orders = res.data
        })
        .catch(() => {
          notify('Failed to load purchase orders.', 'error')
        })
        .finally(() => {
          this.loading = false
        })
    },
    countFor(status) {
      if (status === 'ALL') return this.orders.length
      return this.orders.filter((o) => o.status === status).length
    },
    setFilter(val) {
      this.statusFilter = val
      this.$router.replace({ path: '/plantorder', query: val === 'ALL' ? {} : { status: val } }).catch(() => {})
    },
    resetFilters() {
      this.searchQuery = ''
      this.setFilter('ALL')
    },
    viewDetails(id) {
      HTTP()
        .get(`sales/orders/${id}`)
        .then((res) => {
          this.selectedOrder = res.data
        })
        .catch(() => notify('Could not load order details.', 'error'))
    },
    runAction(id, subpath, method, successMsg) {
      this.busyId = id
      HTTP()({ method, url: `sales/orders/${id}/${subpath}` })
        .then((res) => {
          this.orders = this.orders.map((item) => (item.id === res.data.id ? res.data : item))
          notify(successMsg, 'success')
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Action failed.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.busyId = null
        })
    },
    onModalUpdated(updated) {
      this.selectedOrder = null
      this.extensionOrder = null
      this.paymentOrder = null
      if (updated && updated.id) {
        this.orders = this.orders.map((item) => (item.id === updated.id ? updated : item))
      } else {
        this.loadOrders()
      }
    },
    switchToExtension(po) {
      this.selectedOrder = null
      this.extensionOrder = po
    },
    switchToPayment(po) {
      this.selectedOrder = null
      this.paymentOrder = po
    }
  }
}
</script>