<template>
  <div style="display: flex; flex-direction: column; gap: 24px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">{{ greeting }}</h1>
        <p class="page-subtitle">
          {{ isClerk ? 'Track active rentals, clear pending approvals, and monitor fleet utilization.' : 'Monitor your active site rentals, pending requests, and fleet availability.' }}
        </p>
      </div>
      <div class="header-actions">
        <div class="trend-range-group" role="group" aria-label="Trend time range">
          <button
            v-for="opt in [7, 14, 30]"
            :key="opt"
            type="button"
            class="trend-range-btn"
            :class="{ 'is-active': trendDays === opt }"
            :aria-pressed="trendDays === opt"
            @click="setTrendDays(opt)"
          >
            {{ opt }}D
          </button>
        </div>
        <span class="surface-meta mono">{{ todayLabel }}</span>
        <button type="button" class="btn btn-sm" :disabled="loading" @click="loadDashboard">
          {{ loading ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert-error" role="alert">
      {{ error }}
    </div>

    <!-- Loading skeleton -->
    <template v-if="loading && !dashboard">
      <div class="kpi-grid is-six">
        <div v-for="n in 6" :key="n" class="kpi-cell">
          <div class="skeleton-line" style="width: 55%;"></div>
          <div class="skeleton-line" style="width: 40%; height: 28px; margin-top: 6px;"></div>
          <div class="skeleton-line" style="width: 100%; height: 56px; margin-top: 8px;"></div>
          <div class="skeleton-line" style="width: 75%; margin-top: 6px;"></div>
        </div>
      </div>
    </template>

    <template v-else-if="dashboard">
      <!-- Clerk KPI Strip with Interactive Recharts Trends -->
      <section v-if="isClerk" class="kpi-grid is-six" aria-label="Operations key metrics">
        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goOrders('OPEN')"
          @keydown.enter="goOrders('OPEN')"
          @keydown.space.prevent="goOrders('OPEN')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Active rentals</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.activeRentals)">
              {{ formatDelta(trendDeltas.activeRentals, '') }}
            </span>
          </div>
          <span class="kpi-value">{{ dashboard.metrics.activeRentals }}</span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="activeRentals"
            variant="bar"
            color="#15803d"
            value-label="Active"
            unit="rental"
          />
          <span class="kpi-sub">
            {{ formatCurrency(dashboard.metrics.activeValue) }} committed · {{ dashboard.metrics.activeSitesCount }} {{ plural(dashboard.metrics.activeSitesCount, 'site') }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goOrders('PENDING')"
          @keydown.enter="goOrders('PENDING')"
          @keydown.space.prevent="goOrders('PENDING')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Pending approvals</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.pendingApprovals, true)">
              {{ formatDelta(trendDeltas.pendingApprovals, '') }}
            </span>
          </div>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.pendingCount > 0 }">
            {{ dashboard.metrics.pendingCount }}
          </span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="pendingApprovals"
            variant="bar"
            color="#d97706"
            value-label="Pending"
            unit="item"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.pendingOrders }} {{ plural(dashboard.metrics.pendingOrders, 'order') }} · {{ dashboard.metrics.pendingExtensions }} {{ plural(dashboard.metrics.pendingExtensions, 'extension') }} · {{ formatCurrency(dashboard.metrics.pendingValue) }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goFleet('DISPATCHED')"
          @keydown.enter="goFleet('DISPATCHED')"
          @keydown.space.prevent="goFleet('DISPATCHED')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Equipment utilization</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.utilizationRate)">
              {{ formatDelta(trendDeltas.utilizationRate, ' pts') }}
            </span>
          </div>
          <span class="kpi-value">{{ dashboard.metrics.utilizationRate }}%</span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="utilizationRate"
            variant="area"
            color="#d97706"
            value-label="Utilization"
            format="percent"
            :domain="utilizationDomain"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.dispatchedUnits }} dispatched · {{ dashboard.metrics.inStoreUnits }} free of {{ dashboard.metrics.totalUnits }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goBilling('PAID')"
          @keydown.enter="goBilling('PAID')"
          @keydown.space.prevent="goBilling('PAID')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Collected revenue</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.collectedRevenue)">
              {{ formatCurrencyDelta(trendDeltas.collectedRevenue) }}
            </span>
          </div>
          <span class="kpi-value">{{ formatCurrency(dashboard.metrics.collectedValue) }}</span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="collectedRevenue"
            variant="area"
            curve-type="stepAfter"
            color="#1d4ed8"
            value-label="Collected"
            format="currency"
          />
          <span class="kpi-sub">
            {{ formatCurrency(dashboard.metrics.invoicedValue) }} invoiced · {{ dashboard.metrics.readyToInvoice }} to invoice
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goMaintenance('ACTIVE')"
          @keydown.enter="goMaintenance('ACTIVE')"
          @keydown.space.prevent="goMaintenance('ACTIVE')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Critical maintenance alerts</span>
            <span class="kpi-delta" :class="maintenanceDeltaClass">
              {{ maintenanceDeltaText }}
            </span>
          </div>
          <span
            class="kpi-value"
            :class="{
              'is-red': dashboard.metrics.outOfServiceCount > 0 || dashboard.metrics.criticalFlaggedChecks > 0,
              'is-amber': !(dashboard.metrics.outOfServiceCount > 0 || dashboard.metrics.criticalFlaggedChecks > 0) && dashboard.metrics.maintenanceAlertsCount > 0
            }"
          >
            {{ dashboard.metrics.maintenanceAlertsCount }}
          </span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="maintenanceAlerts"
            variant="bar"
            :color="maintenanceChartColor"
            value-label="Open alerts"
            unit="alert"
          />
          <span class="kpi-sub">{{ maintenanceSummaryText }}</span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
          @keydown.enter="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
          @keydown.space.prevent="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Inspection deadlines</span>
            <span class="kpi-delta" :class="deadlineStatusClass">
              {{ deadlineStatusText }}
            </span>
          </div>
          <span
            class="kpi-value"
            :class="{
              'is-red': dashboard.metrics.dueTodayInspectionsCount > 0,
              'is-amber': dashboard.metrics.dueTodayInspectionsCount === 0 && dashboard.metrics.upcomingInspectionsCount > 0
            }"
          >
            {{ dashboard.metrics.upcomingInspectionsCount }}
          </span>
          <kpi-trend-chart
            :data="deadlineSeries"
            data-key="count"
            variant="bar"
            :color="deadlineChartColor"
            value-label="Due checks"
            unit="unit"
          />
          <span class="kpi-sub">{{ deadlineSummaryText }}</span>
        </div>
      </section>

      <!-- Site Engineer KPI Strip with Interactive Recharts Trends -->
      <section v-else class="kpi-grid is-six" aria-label="Site engineer key metrics">
        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goOrders('OPEN')"
          @keydown.enter="goOrders('OPEN')"
          @keydown.space.prevent="goOrders('OPEN')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Active rentals</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.activeRentals)">
              {{ formatDelta(trendDeltas.activeRentals, '') }}
            </span>
          </div>
          <span class="kpi-value">{{ dashboard.metrics.activeRentals }}</span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="activeRentals"
            variant="bar"
            color="#15803d"
            value-label="Active"
            unit="rental"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.activeSitesCount }} active {{ plural(dashboard.metrics.activeSitesCount, 'site') }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goOrders('PENDING')"
          @keydown.enter="goOrders('PENDING')"
          @keydown.space.prevent="goOrders('PENDING')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Pending approvals</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.pendingApprovals, true)">
              {{ formatDelta(trendDeltas.pendingApprovals, '') }}
            </span>
          </div>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.pendingCount > 0 }">
            {{ dashboard.metrics.pendingCount }}
          </span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="pendingApprovals"
            variant="bar"
            color="#d97706"
            value-label="Pending"
            unit="item"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.pendingRequests }} {{ plural(dashboard.metrics.pendingRequests, 'order') }} · {{ dashboard.metrics.openExtensions }} {{ plural(dashboard.metrics.openExtensions, 'extension') }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goFleet('IN_STORE')"
          @keydown.enter="goFleet('IN_STORE')"
          @keydown.space.prevent="goFleet('IN_STORE')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Fleet utilization</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.utilizationRate)">
              {{ formatDelta(trendDeltas.utilizationRate, ' pts') }}
            </span>
          </div>
          <span class="kpi-value">{{ dashboard.metrics.utilizationRate }}%</span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="utilizationRate"
            variant="area"
            color="#d97706"
            value-label="Utilization"
            format="percent"
            :domain="utilizationDomain"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.availableEquipment }} of {{ dashboard.metrics.totalUnits }} units available now
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goBilling('UNPAID')"
          @keydown.enter="goBilling('UNPAID')"
          @keydown.space.prevent="goBilling('UNPAID')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Awaiting payment</span>
            <span class="kpi-delta" :class="deltaClass(trendDeltas.awaitingPayment, true)">
              {{ formatCurrencyDelta(trendDeltas.awaitingPayment) }}
            </span>
          </div>
          <span class="kpi-value" :class="{ 'is-amber': dashboard.metrics.awaitingPayment > 0 }">
            {{ formatCurrency(dashboard.metrics.invoicedValue) }}
          </span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="awaitingPayment"
            variant="area"
            curve-type="stepAfter"
            color="#1d4ed8"
            value-label="Balance due"
            format="currency"
          />
          <span class="kpi-sub">
            {{ dashboard.metrics.awaitingPayment }} open {{ plural(dashboard.metrics.awaitingPayment, 'invoice') }}
          </span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goMaintenance('ACTIVE')"
          @keydown.enter="goMaintenance('ACTIVE')"
          @keydown.space.prevent="goMaintenance('ACTIVE')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Critical maintenance alerts</span>
            <span class="kpi-delta" :class="maintenanceDeltaClass">
              {{ maintenanceDeltaText }}
            </span>
          </div>
          <span
            class="kpi-value"
            :class="{
              'is-red': dashboard.metrics.outOfServiceCount > 0 || dashboard.metrics.criticalFlaggedChecks > 0,
              'is-amber': !(dashboard.metrics.outOfServiceCount > 0 || dashboard.metrics.criticalFlaggedChecks > 0) && dashboard.metrics.maintenanceAlertsCount > 0
            }"
          >
            {{ dashboard.metrics.maintenanceAlertsCount }}
          </span>
          <kpi-trend-chart
            :data="trendSeries"
            data-key="maintenanceAlerts"
            variant="bar"
            :color="maintenanceChartColor"
            value-label="Open alerts"
            unit="alert"
          />
          <span class="kpi-sub">{{ maintenanceSummaryText }}</span>
        </div>

        <div
          role="button"
          tabindex="0"
          class="kpi-cell"
          @click="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
          @keydown.enter="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
          @keydown.space.prevent="goMaintenance(dashboard.metrics.dueTodayInspectionsCount > 0 ? 'ACTIVE' : '')"
        >
          <div class="kpi-top">
            <span class="kpi-label">Inspection deadlines</span>
            <span class="kpi-delta" :class="deadlineStatusClass">
              {{ deadlineStatusText }}
            </span>
          </div>
          <span
            class="kpi-value"
            :class="{
              'is-red': dashboard.metrics.dueTodayInspectionsCount > 0,
              'is-amber': dashboard.metrics.dueTodayInspectionsCount === 0 && dashboard.metrics.upcomingInspectionsCount > 0
            }"
          >
            {{ dashboard.metrics.upcomingInspectionsCount }}
          </span>
          <kpi-trend-chart
            :data="deadlineSeries"
            data-key="count"
            variant="bar"
            :color="deadlineChartColor"
            value-label="Due checks"
            unit="unit"
          />
          <span class="kpi-sub">{{ deadlineSummaryText }}</span>
        </div>
      </section>

      <!-- Main split: Pending Actions + Active Rental Schedule -->
      <div class="dashboard-split">
        <section class="surface">
          <div class="surface-header">
            <h2 class="surface-title">Pending actions</h2>
            <span class="surface-meta mono">
              {{ dashboard.actionQueue.length }} {{ plural(dashboard.actionQueue.length, 'item') }}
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
                  <span class="mono">PO-{{ entry.order.id }}</span> · {{ entry.order.plant.name }}
                  <span v-if="entry.order.customerReference" style="font-weight: 400; color: var(--ink-muted);">· {{ entry.order.customerReference }}</span>
                </div>
                <div class="action-meta">
                  <span :class="statusClass(entry.order.status)">{{ actionLabel(entry.kind) }}</span>
                  <span class="mono nowrap">{{ entry.order.rentalPeriod.startDate }} to {{ entry.order.rentalPeriod.endDate }}</span>
                  <span class="mono nowrap">{{ formatCurrency(entry.order.total) }}</span>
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

        <section class="surface">
          <div class="surface-header">
            <h2 class="surface-title">Active rental schedule</h2>
            <router-link to="/plantorder?status=OPEN" class="surface-meta" style="color: var(--amber-ink); font-weight: 600;">
              Open orders
            </router-link>
          </div>
          <div v-if="!dashboard.activeSchedule || dashboard.activeSchedule.length === 0" class="empty-state" style="padding: 28px 20px;">
            <p class="empty-text" style="margin: 0;">No active rentals currently scheduled.</p>
          </div>
          <div v-else class="schedule-list">
            <button
              v-for="item in dashboard.activeSchedule"
              :key="item.id"
              type="button"
              class="schedule-row"
              @click="openDetails(item.id)"
            >
              <div class="schedule-top">
                <span class="schedule-title">
                  <span class="mono">PO-{{ item.id }}</span> · {{ item.plant.name }}
                </span>
                <span class="schedule-due" :class="dueClass(item)">
                  {{ dueLabel(item) }}
                </span>
              </div>
              <div class="kpi-meter" style="margin-top: 0;" aria-hidden="true">
                <div
                  :class="item.isReturned ? 'kpi-meter-blue' : 'kpi-meter-amber'"
                  :style="{ width: item.progressPct + '%' }"
                ></div>
              </div>
              <div class="schedule-meta">
                <span>{{ item.customerReference || item.createdby }} · {{ item.siteAddress }}</span>
                <span class="mono nowrap">{{ item.rentalPeriod.startDate }} / {{ item.rentalPeriod.endDate }}</span>
              </div>
            </button>
          </div>
        </section>
      </div>

      <!-- Mid Analytics Row: Equipment Utilization + Order Pipeline -->
      <div class="dashboard-split">
        <section class="surface">
          <div class="surface-header">
            <h2 class="surface-title">Equipment utilization</h2>
            <router-link to="/plantlisting" class="surface-meta" style="color: var(--amber-ink); font-weight: 600;">
              View fleet
            </router-link>
          </div>
          <div class="surface-body">
            <div class="cat-summary" v-if="dashboard.categoryUtilization && dashboard.categoryUtilization.length">
              <div v-for="cat in dashboard.categoryUtilization" :key="cat.category" class="cat-box">
                <span class="cat-label">{{ cat.category }}</span>
                <span class="cat-value">{{ cat.utilizationPct }}%</span>
                <span class="cat-meta">{{ cat.dispatched }}/{{ cat.total }} dispatched · {{ cat.inStore }} free</span>
              </div>
            </div>

            <div class="fleet-list">
              <div v-for="group in dashboard.fleetBreakdown" :key="group.id" class="fleet-item">
                <div class="fleet-item-top">
                  <span class="fleet-item-name">{{ group.name }} — {{ group.description.split(' ').slice(0, 2).join(' ') }}</span>
                  <span class="fleet-item-count">{{ group.utilizationPct }}% · {{ group.inStore }} free / {{ group.total }}</span>
                </div>
                <div class="bar-track" :aria-label="group.name + ' utilization distribution'">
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

        <section class="surface">
          <div class="surface-header">
            <h2 class="surface-title">Order pipeline</h2>
            <span class="surface-meta mono">{{ dashboard.metrics.totalOrdersCount }} total {{ plural(dashboard.metrics.totalOrdersCount, 'order') }}</span>
          </div>
          <div class="surface-body">
            <div class="pipeline-bar" v-if="dashboard.statusDistribution && dashboard.statusDistribution.length">
              <div
                v-for="seg in dashboard.statusDistribution"
                :key="'seg-' + seg.status"
                :class="'pipeline-seg-' + seg.status.toLowerCase()"
                :style="{ width: pct(seg.count, dashboard.metrics.totalOrdersCount) }"
                :title="statusLabel(seg.status) + ': ' + seg.count"
              ></div>
            </div>

            <div class="pipeline-list" v-if="dashboard.statusDistribution && dashboard.statusDistribution.length">
              <button
                v-for="seg in dashboard.statusDistribution"
                :key="seg.status"
                type="button"
                class="pipeline-row"
                @click="goOrders(seg.status)"
              >
                <span class="pipeline-row-left">
                  <span class="legend-swatch" :style="{ background: statusColor(seg.status) }"></span>
                  <span>{{ statusLabel(seg.status) }}</span>
                </span>
                <span class="pipeline-row-right">{{ seg.count }} ({{ seg.pct }}%)</span>
              </button>
            </div>
            <div v-else class="surface-meta">No orders recorded yet.</div>
          </div>
        </section>
      </div>

      <!-- Maintenance & Inspection Alerts -->
      <section v-if="dashboard.maintenanceAlerts" class="surface">
        <div class="surface-header">
          <div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;">
            <h2 class="surface-title">
              {{ isClerk ? 'Maintenance & inspection alerts' : 'Fleet condition & service notices' }}
            </h2>
            <span class="surface-meta mono">
              <template v-if="dashboard.maintenanceAlerts.openCount > 0">
                {{ dashboard.maintenanceAlerts.openCount }} open
                <template v-if="dashboard.maintenanceAlerts.inMaintenanceCount"> · {{ dashboard.maintenanceAlerts.inMaintenanceCount }} in maintenance</template>
                <template v-if="dashboard.maintenanceAlerts.needsInspectionCount"> · {{ dashboard.maintenanceAlerts.needsInspectionCount }} awaiting inspection</template>
                <template v-if="dashboard.maintenanceAlerts.outOfServiceCount"> · {{ dashboard.maintenanceAlerts.outOfServiceCount }} out of service</template>
              </template>
              <template v-else>All {{ dashboard.metrics.totalUnits }} units serviceable</template>
            </span>
          </div>
          <div style="display: flex; align-items: center; gap: 16px;">
            <router-link to="/maintenance" class="surface-meta" style="color: var(--ink-secondary); font-weight: 600;">
              Maintenance log
            </router-link>
            <router-link to="/schedule" class="surface-meta" style="color: var(--ink-secondary); font-weight: 600;">
              Schedule blockouts
            </router-link>
            <router-link
              :to="dashboard.maintenanceAlerts.openCount > 0 ? '/plantlisting?condition=ATTENTION' : '/plantlisting'"
              class="surface-meta"
              style="color: var(--amber-ink); font-weight: 600;"
            >
              View fleet
            </router-link>
          </div>
        </div>

        <div v-if="!dashboard.maintenanceAlerts.items || dashboard.maintenanceAlerts.items.length === 0" class="empty-state" style="padding: 24px 20px;">
          <p class="empty-text" style="margin: 0;">All fleet units are marked serviceable with no open maintenance or inspection holds.</p>
        </div>

        <div v-else class="action-list">
          <div v-for="alert in dashboard.maintenanceAlerts.items" :key="'maint-' + alert.id" class="action-row">
            <div class="action-info">
              <div class="action-title">
                <span class="mono">{{ alert.serialNumber }}</span> · {{ alert.plantName }}
                <span style="font-weight: 400; color: var(--ink-muted);">· {{ alert.title }}</span>
              </div>
              <div class="action-meta">
                <span :class="statusClass(alert.equipmentCondition)">
                  {{ statusLabel(alert.equipmentCondition) }}
                </span>
                <span>{{ statusLabel(alert.type) }}</span>
                <span v-if="alert.blockStartDate && alert.blockEndDate" class="mono nowrap" style="color: var(--amber-ink);">
                  Blocked {{ alert.blockStartDate }} → {{ alert.blockEndDate }}
                </span>
                <span v-if="alert.flaggedCount > 0" class="mono nowrap" style="color: var(--red);">
                  {{ alert.flaggedCount }} flagged {{ plural(alert.flaggedCount, 'check') }}
                </span>
                <span v-if="isClerk && alert.technician" class="nowrap">Tech: {{ alert.technician }}</span>
              </div>
            </div>

            <div class="action-buttons">
              <button type="button" class="btn btn-sm" @click="goSchedule">
                Schedule
              </button>
              <button
                type="button"
                class="btn btn-sm"
                :class="isClerk ? 'btn-primary' : ''"
                @click="openMaintenanceUnit(alert)"
              >
                {{ isClerk ? 'Inspect / resolve' : 'Status log' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Billing & Financial Ledger Snapshot -->
      <section v-if="dashboard.billingSnapshot" class="surface">
        <div class="surface-header">
          <div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;">
            <h2 class="surface-title">Billing &amp; financial ledger</h2>
            <span class="surface-meta mono">
              {{ formatCurrency(dashboard.billingSnapshot.summary.collectedTotal) }} collected ·
              {{ formatCurrency(dashboard.billingSnapshot.summary.outstandingTotal) }} open
              <template v-if="isClerk && dashboard.billingSnapshot.readyOrdersCount > 0">
                · {{ dashboard.billingSnapshot.readyOrdersCount }} returned ready to bill
              </template>
            </span>
          </div>
          <div style="display: flex; align-items: center; gap: 16px;">
            <router-link
              v-if="isClerk && dashboard.billingSnapshot.readyOrdersCount > 0"
              to="/invoices?status=READY"
              class="surface-meta"
              style="color: var(--ink-secondary); font-weight: 600;"
            >
              Ready to invoice ({{ dashboard.billingSnapshot.readyOrdersCount }})
            </router-link>
            <router-link to="/invoices" class="surface-meta" style="color: var(--amber-ink); font-weight: 600;">
              Open billing
            </router-link>
          </div>
        </div>

        <div v-if="!dashboard.billingSnapshot.invoices || dashboard.billingSnapshot.invoices.length === 0" class="empty-state" style="padding: 24px 20px;">
          <p class="empty-text" style="margin: 0;">No invoices issued yet.</p>
        </div>

        <div v-else class="action-list">
          <div v-for="inv in dashboard.billingSnapshot.invoices" :key="'ov-inv-' + inv.id" class="action-row">
            <div class="action-info">
              <div class="action-title">
                <span class="mono">{{ inv.invoiceNumber }}</span> · <span class="mono">PO-{{ inv.poId }}</span> · {{ inv.order ? inv.order.plantName : 'Equipment' }}
              </div>
              <div class="action-meta">
                <span :class="statusClass(inv.effectiveStatus)">{{ statusLabel(inv.effectiveStatus) }}</span>
                <span class="mono nowrap">Issued {{ inv.issuedAt }} · Due {{ inv.dueDate }}</span>
                <span class="mono nowrap">{{ formatCurrency(inv.total) }}</span>
                <span v-if="inv.remittance" class="mono nowrap">{{ inv.remittance.reference }}</span>
              </div>
            </div>

            <div class="action-buttons">
              <router-link
                :to="'/invoices?invoiceId=' + inv.id"
                class="btn btn-sm"
              >
                Statement
              </router-link>
            </div>
          </div>
        </div>
      </section>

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
                <td class="mono cell-primary nowrap">PO-{{ order.id }}</td>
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

    <transition name="modal">
      <unit-maintenance-drawer
        v-if="maintenanceUnit"
        :unit="maintenanceUnit"
        @close="maintenanceUnit = null"
        @updated="loadDashboard"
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
import KpiTrendChart from '../components/dashboard/KpiTrendChart.vue'
import UnitMaintenanceDrawer from '../components/fleet/UnitMaintenanceDrawer.vue'

export default {
  name: 'DashboardView',
  components: {
    PoDetailsModal,
    ExtensionModal,
    PaymentModal,
    KpiTrendChart,
    UnitMaintenanceDrawer
  },
  data() {
    return {
      loading: true,
      error: '',
      dashboard: null,
      trendDays: 14,
      busyId: null,
      selectedOrder: null,
      extensionOrder: null,
      paymentOrder: null,
      maintenanceUnit: null
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    trendSeries() {
      return (this.dashboard && this.dashboard.trends && this.dashboard.trends.series) || []
    },
    trendDeltas() {
      return (this.dashboard && this.dashboard.trends && this.dashboard.trends.deltas) || {}
    },
    deadlineSeries() {
      return (this.dashboard && this.dashboard.inspectionDeadlines && this.dashboard.inspectionDeadlines.series) || []
    },
    maintenanceDeltaText() {
      const m = (this.dashboard && this.dashboard.metrics) || {}
      if ((m.criticalFlaggedChecks || 0) > 0) {
        return `${m.criticalFlaggedChecks} flagged`
      }
      return this.formatDelta(this.trendDeltas.maintenanceAlerts, '')
    },
    maintenanceDeltaClass() {
      const m = (this.dashboard && this.dashboard.metrics) || {}
      if ((m.outOfServiceCount || 0) > 0 || (m.criticalFlaggedChecks || 0) > 0) return 'is-down'
      if ((m.maintenanceAlertsCount || 0) > 0) return 'is-amber'
      return 'is-up'
    },
    maintenanceChartColor() {
      const m = (this.dashboard && this.dashboard.metrics) || {}
      if ((m.outOfServiceCount || 0) > 0 || (m.criticalFlaggedChecks || 0) > 0) return '#b91c1c'
      if ((m.maintenanceAlertsCount || 0) > 0) return '#d97706'
      return '#15803d'
    },
    maintenanceSummaryText() {
      const m = (this.dashboard && this.dashboard.metrics) || {}
      if (!m.maintenanceAlertsCount) {
        return `All ${m.totalUnits || 0} units serviceable`
      }
      const parts = []
      if (m.outOfServiceCount) parts.push(`${m.outOfServiceCount} out of service`)
      if (m.inMaintenanceCount) parts.push(`${m.inMaintenanceCount} in maintenance`)
      if (m.needsInspectionCount) parts.push(`${m.needsInspectionCount} needs check`)
      if (parts.length === 0) {
        parts.push(`${m.maintenanceAlertsCount} open ${this.plural(m.maintenanceAlertsCount, 'hold')}`)
      }
      return parts.join(' · ')
    },
    deadlineStatusText() {
      const d = (this.dashboard && this.dashboard.inspectionDeadlines) || {}
      if ((d.dueTodayCount || 0) > 0) return `${d.dueTodayCount} due today`
      if (d.nextDeadline) return `next in ${d.nextDeadline.daysUntil}d`
      return 'next 7d clear'
    },
    deadlineStatusClass() {
      const d = (this.dashboard && this.dashboard.inspectionDeadlines) || {}
      if ((d.dueTodayCount || 0) > 0) return 'is-down'
      if (d.nextDeadline && d.nextDeadline.daysUntil <= 2) return 'is-amber'
      if ((d.totalCount || 0) > 0) return 'is-flat'
      return 'is-up'
    },
    deadlineChartColor() {
      const d = (this.dashboard && this.dashboard.inspectionDeadlines) || {}
      if ((d.dueTodayCount || 0) > 0) return '#b91c1c'
      if ((d.totalCount || 0) > 0) return '#d97706'
      return '#15803d'
    },
    deadlineSummaryText() {
      const d = (this.dashboard && this.dashboard.inspectionDeadlines) || {}
      const next = d.nextDeadline
      if (!next) return 'No checks due in next 7 days'
      const when = next.daysUntil === 0 ? 'today' : `in ${next.daysUntil}d`
      const extra = d.totalCount > 1 ? ` · +${d.totalCount - 1} in 7d` : ' · 7d window'
      return `Next: ${next.serialNumber} ${when} (${next.label})${extra}`
    },
    utilizationDomain() {
      const peak = this.trendSeries.reduce((max, p) => Math.max(max, p.utilizationRate || 0), 0)
      return [0, Math.min(100, Math.max(40, peak + 10))]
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
    setTrendDays(days) {
      if (this.trendDays === days) return
      this.trendDays = days
      this.loadDashboard()
    },
    loadDashboard() {
      this.loading = true
      this.error = ''
      HTTP()
        .get(`dashboard?days=${this.trendDays}`)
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
    formatDelta(value, suffix) {
      const n = Number(value || 0)
      const label = `${this.trendDays}d`
      if (n === 0) return `flat (${label})`
      const sign = n > 0 ? '+' : ''
      return `${sign}${n}${suffix} (${label})`
    },
    formatCurrencyDelta(value) {
      const n = Number(value || 0)
      const label = `${this.trendDays}d`
      if (n === 0) return `flat (${label})`
      const absFormatted = formatCurrency(Math.abs(n))
      return `${n > 0 ? '+' : '-'}${absFormatted} (${label})`
    },
    deltaClass(value, invertColor = false) {
      const n = Number(value || 0)
      if (n === 0) return 'is-flat'
      if (invertColor) return n > 0 ? 'is-amber' : 'is-up'
      return n > 0 ? 'is-up' : 'is-down'
    },
    plural(count, singular) {
      return count === 1 ? singular : singular + 's'
    },
    pct(part, total) {
      if (!total) return '0%'
      return `${Math.round((part / total) * 100)}%`
    },
    statusColor(code) {
      const map = {
        PENDING: '#d97706',
        PENDING_EXTENSION: '#f59e0b',
        OPEN: '#15803d',
        REJECT_EXTENSION: '#b91c1c',
        INVOICED: '#1d4ed8',
        CLOSED: '#94a3b8'
      }
      return map[code] || '#cbd5e1'
    },
    dueLabel(item) {
      if (item.isReturned) return 'Returned'
      if (item.daysRemaining < 0) return `${Math.abs(item.daysRemaining)}d past end`
      if (item.daysRemaining === 0) return 'Ends today'
      if (item.daysRemaining === 1) return 'Ends tomorrow'
      return `${item.daysRemaining}d left`
    },
    dueClass(item) {
      if (item.isReturned) return 'is-normal'
      if (item.daysRemaining < 0) return 'is-overdue'
      if (item.daysRemaining <= 2) return 'is-soon'
      return 'is-normal'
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
    goSchedule() {
      this.$router.push({ path: '/schedule' })
    },
    goBilling(status) {
      const query = status ? { status } : undefined
      this.$router.push({ path: '/invoices', query })
    },
    goMaintenance(status) {
      const query = status ? { status } : undefined
      this.$router.push({ path: '/maintenance', query })
    },
    openMaintenanceUnit(alert) {
      this.maintenanceUnit = {
        id: alert.unitId,
        serialNumber: alert.serialNumber,
        equipmentCondition: alert.equipmentCondition,
        location: alert.location,
        plantInfo: { name: alert.plantName, description: '' }
      }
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
