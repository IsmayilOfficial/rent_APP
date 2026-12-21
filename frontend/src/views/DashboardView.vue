<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">{{ greeting }}</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Approve orders, track extensions, and coordinate yard dispatch.' : 'Monitor your active plant rentals, upcoming payments, and requests.' }}
        </p>
      </div>
      <div class="surface-meta mono">{{ todayLabel }}</div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- Loading skeleton -->
    <template v-if="loading">
      <div class="kpi-grid">
        <div v-for="n in 4" :key="n" class="kpi-cell">
          <div class="skeleton-line" style="width: 55%;"></div>
          <div class="skeleton-line" style="width: 40%; height: 28px; margin-top: 6px;"></div>
          <div class="skeleton-line" style="width: 70%;"></div>
        </div>
      </div>
    </template>

    <template v-else-if="dashboard">
      <!-- Clerk KPI Strip -->
      <section v-if="isClerk" class="kpi-grid" aria-label="Operations metrics">
        <button type="button" class="kpi-cell" @click="goOrders('PENDING')">
          <span class="kpi-label">Pending approvals</span>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.pendingCount > 0 }">
            {{ dashboard.metrics.pendingCount }}
          </span>
          <span class="kpi-sub">
            {{ dashboard.metrics.pendingOrders }} orders · {{ dashboard.metrics.pendingExtensions }} extensions
          </span>
        </button>

        <button type="button" class="kpi-cell" @click="goOrders('OPEN')">
          <span class="kpi-label">Active rentals</span>
          <span class="kpi-value">{{ dashboard.metrics.activeRentals }}</span>
          <span class="kpi-sub">
            {{ formatCurrency(dashboard.metrics.activeValue) }} committed · {{ dashboard.metrics.readyToInvoice }} to invoice
          </span>
        </button>

        <button type="button" class="kpi-cell" @click="goFleet('DISPATCHED')">
          <span class="kpi-label">Dispatched units</span>
          <span class="kpi-value">{{ dashboard.metrics.dispatchedUnits }} / {{ dashboard.metrics.totalUnits }}</span>
          <span class="kpi-sub">
            {{ dashboard.metrics.utilizationRate }}% utilized · {{ dashboard.metrics.inStoreUnits }} in store
          </span>
        </button>

        <button type="button" class="kpi-cell" @click="goOrders('INVOICED')">
          <span class="kpi-label">Collected revenue</span>
          <span class="kpi-value">{{ formatCurrency(dashboard.metrics.collectedValue) }}</span>
          <span class="kpi-sub">
            {{ formatCurrency(dashboard.metrics.invoicedValue) }} awaiting payment
          </span>
        </button>
      </section>

      <!-- Site Engineer KPI Strip -->
      <section v-else class="kpi-grid" aria-label="Rental metrics">
        <button type="button" class="kpi-cell" @click="goOrders('PENDING')">
          <span class="kpi-label">Pending requests</span>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.pendingRequests > 0 }">
            {{ dashboard.metrics.pendingRequests }}
          </span>
          <span class="kpi-sub">{{ dashboard.metrics.openExtensions }} extension requests</span>
        </button>

        <button type="button" class="kpi-cell" @click="goOrders('OPEN')">
          <span class="kpi-label">Active rentals</span>
          <span class="kpi-value">{{ dashboard.metrics.activeRentals }}</span>
          <span class="kpi-sub">Currently booked on site</span>
        </button>

        <button type="button" class="kpi-cell" @click="goOrders('INVOICED')">
          <span class="kpi-label">Awaiting payment</span>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.awaitingPayment > 0 }">
            {{ dashboard.metrics.awaitingPayment }}
          </span>
          <span class="kpi-sub">{{ formatCurrency(dashboard.metrics.invoicedValue) }} balance due</span>
        </button>

        <button type="button" class="kpi-cell" @click="goFleet('IN_STORE')">
          <span class="kpi-label">Units available</span>
          <span class="kpi-value">{{ dashboard.metrics.availableEquipment }}</span>
          <span class="kpi-sub">of {{ dashboard.metrics.totalUnits }} in yard fleet</span>
        </button>
      </section>

      <!-- Main split: Action Queue + Fleet Availability -->
      <div class="dashboard-split">
        <section class="surface">
          <div class="surface-header">
            <div>
              <h2 class="surface-title">Pending actions</h2>
            </div>
            <span class="surface-meta tabular">
              {{ dashboard.actionQueue.length }} {{ dashboard.actionQueue.length === 1 ? 'item' : 'items' }}
            </span>
          </div>

          <div v-if="dashboard.actionQueue.length === 0" class="empty-state">
            <h3 class="empty-title">All caught up</h3>
            <p class="empty-text">
              {{ isClerk ? 'No pending orders, extensions, or uninvoiced returns require your review.' : 'You have no invoices due or active orders needing action.' }}
            </p>
            <router-link to="/orders/new" class="btn btn-primary btn-sm">Create order</router-link>
          </div>

          <div v-else class="action-list">
            <div v-for="entry in dashboard.actionQueue" :key="entry.kind + '-' + entry.order.id" class="action-row">
              <div class="action-info">
                <div class="action-title">
                  PO-{{ entry.order.id }} · {{ entry.order.plant.name }}
                  <span style="font-weight: 400; color: var(--ink-muted);">({{ entry.order.plant.description }})</span>
                </div>
                <div class="action-meta">
                  <span :class="statusClass(entry.order.status)">{{ actionLabel(entry.kind) }}</span>
                  <span aria-hidden="true">·</span>
                  <span class="mono">{{ entry.order.rentalPeriod.startDate }} to {{ entry.order.rentalPeriod.endDate }}</span>
                  <span aria-hidden="true">·</span>
                  <span class="mono">{{ formatCurrency(entry.order.total) }}</span>
                  <template v-if="entry.order.customerReference">
                    <span aria-hidden="true">·</span>
                    <span>{{ entry.order.customerReference }}</span>
                  </template>
                </div>
              </div>

              <div class="action-buttons">
                <template v-if="entry.kind === 'APPROVAL'">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    :disabled="busyId === entry.order.id"
                    @click="runOrderAction(entry.order.id, 'accept', 'POST', 'Order approved and opened.')"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm"
                    :disabled="busyId === entry.order.id"
                    @click="runOrderAction(entry.order.id, 'accept', 'DELETE', 'Order rejected and closed.')"
                  >
                    Reject
                  </button>
                </template>

                <template v-else-if="entry.kind === 'EXTENSION'">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    :disabled="busyId === entry.order.id"
                    @click="runOrderAction(entry.order.id, 'extension/accept', 'POST', 'Extension approved.')"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm"
                    :disabled="busyId === entry.order.id"
                    @click="runOrderAction(entry.order.id, 'extension/reject', 'DELETE', 'Extension declined.')"
                  >
                    Decline
                  </button>
                </template>

                <template v-else-if="entry.kind === 'INVOICE'">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    :disabled="busyId === entry.order.id"
                    @click="runOrderAction(entry.order.id, 'invoice', 'POST', 'Invoice issued for order.')"
                  >
                    Send invoice
                  </button>
                </template>

                <template v-else-if="entry.kind === 'PAYMENT'">
                  <button type="button" class="btn btn-primary btn-sm" @click="paymentOrder = entry.order">
                    Pay invoice
                  </button>
                </template>

                <template v-else-if="entry.kind === 'EXTEND'">
                  <button type="button" class="btn btn-sm" @click="extensionOrder = entry.order">
                    Extend
                  </button>
                </template>

                <button type="button" class="btn btn-sm" @click="openDetails(entry.order.id)">
                  Details
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Fleet Breakdown -->
        <section class="surface">
          <div class="surface-header">
            <h2 class="surface-title">Fleet availability</h2>
            <router-link to="/plantlisting" class="surface-meta" style="color: var(--amber-ink); font-weight: 600;">
              View all
            </router-link>
          </div>
          <div class="surface-body">
            <div class="fleet-list">
              <div v-for="group in dashboard.fleetBreakdown" :key="group.id" class="fleet-item">
                <div class="fleet-item-top">
                  <span class="fleet-item-name">{{ group.name }} — {{ group.description.split(' ').slice(0, 2).join(' ') }}</span>
                  <span class="fleet-item-count">{{ group.inStore }} free / {{ group.total }}</span>
                </div>
                <div class="bar-track" :aria-label="group.name + ' unit distribution'">
                  <div
                    class="bar-seg-dispatched"
                    :style="{ width: pct(group.dispatched, group.total) }"
                    :title="group.dispatched + ' dispatched'"
                  ></div>
                  <div
                    class="bar-seg-returned"
                    :style="{ width: pct(group.returned, group.total) }"
                    :title="group.returned + ' returned'"
                  ></div>
                  <div
                    class="bar-seg-instore"
                    :style="{ width: pct(group.inStore, group.total) }"
                    :title="group.inStore + ' in store'"
                  ></div>
                </div>
              </div>
            </div>

            <div class="fleet-legend">
              <span class="legend-item"><span class="legend-swatch" style="background: var(--amber);"></span> Dispatched</span>
              <span class="legend-item"><span class="legend-swatch" style="background: var(--blue);"></span> Returned</span>
              <span class="legend-item"><span class="legend-swatch" style="background: #cbd5e1;"></span> In store</span>
            </div>
          </div>
        </section>
      </div>

      <!-- Recent Orders Table -->
      <section class="surface">
        <div class="surface-header">
          <h2 class="surface-title">Recent orders</h2>
          <router-link to="/plantorder" class="surface-meta" style="color: var(--amber-ink); font-weight: 600;">
            Manage orders
          </router-link>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Equipment</th>
                <th>Customer &amp; Site</th>
                <th>Rental Period</th>
                <th>Status</th>
                <th class="num">Total</th>
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="order in dashboard.recentOrders" :key="order.id">
                <td class="mono cell-primary">PO-{{ order.id }}</td>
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
                  <button type="button" class="btn btn-sm" @click="openDetails(order.id)">Details</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <!-- Modals -->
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
import { HTTP } from '../http-common'
import auth from '../components/auth/auth'
import { formatCurrency, statusLabel, statusClass } from '../utils/format'
import { notify } from '../utils/notify'
import PoDetailsModal from '../components/allocations/PODetailsModal.vue'
import ExtensionModal from '../components/allocations/ExtensionModal.vue'
import PaymentModal from '../components/allocations/PaymentModal.vue'

export default {
  name: 'DashboardView',
  components: {
    PoDetailsModal,
    ExtensionModal,
    PaymentModal
  },
  data() {
    return {
      loading: true,
      error: '',
      dashboard: null,
      busyId: null,
      selectedOrder: null,
      extensionOrder: null,
      paymentOrder: null
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    greeting() {
      const name = auth.getUserName().split(' ')[0]
      return `Welcome back, ${name}`
    },
    todayLabel() {
      return new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }).format(new Date())
    }
  },
  mounted() {
    this.loadDashboard()
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    loadDashboard() {
      this.loading = !this.dashboard
      this.error = ''
      HTTP()
        .get('dashboard')
        .then((res) => {
          this.dashboard = res.data
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not load dashboard metrics.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    pct(part, total) {
      if (!total) return '0%'
      return `${Math.round((part / total) * 100)}%`
    },
    actionLabel(kind) {
      const map = {
        APPROVAL: 'Needs approval',
        EXTENSION: 'Extension request',
        INVOICE: 'Returned — ready to invoice',
        PAYMENT: 'Invoice due',
        EXTEND: 'Active rental'
      }
      return map[kind] || kind
    },
    goOrders(status) {
      this.$router.push({ path: '/plantorder', query: { status } })
    },
    goFleet(location) {
      this.$router.push({ path: '/plantlisting', query: { location } })
    },
    runOrderAction(id, subpath, method, successMsg) {
      this.busyId = id
      HTTP()({ method, url: `sales/orders/${id}/${subpath}` })
        .then(() => {
          notify(successMsg, 'success')
          this.loadDashboard()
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
    openDetails(id) {
      HTTP()
        .get(`sales/orders/${id}`)
        .then((res) => {
          this.selectedOrder = res.data
        })
        .catch(() => notify('Failed to load order details.', 'error'))
    },
    onModalUpdated() {
      this.selectedOrder = null
      this.extensionOrder = null
      this.paymentOrder = null
      this.loadDashboard()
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
