<template>
  <div
    class="drawer-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="drawerHeading"
    @click.self="$emit('close')"
  >
    <div class="drawer-panel billing-drawer-panel">
      <!-- Header -->
      <div class="drawer-head">
        <div style="min-width: 0;">
          <div class="drawer-kicker">
            <span class="mono">{{ isCreateMode ? 'New account' : (detail ? detail.code : 'Account') }}</span>
            <template v-if="!isCreateMode && detail && detail.taxId">
              <span aria-hidden="true">·</span>
              <span class="mono">{{ detail.taxId }}</span>
            </template>
          </div>
          <h2 class="drawer-title">{{ drawerHeading }}</h2>
          <p class="drawer-sub">
            <template v-if="isCreateMode">
              Register a contractor account, credit limit, and payment terms.
            </template>
            <template v-else-if="detail">
              <span :class="statusClass(detail.status)">{{ statusLabel(detail.status) }}</span>
              <span aria-hidden="true"> · </span>
              <span class="mono">Net {{ detail.paymentTermsDays }}d</span>
              <span aria-hidden="true"> · </span>
              <span>{{ detail.sitesCount }} job site{{ detail.sitesCount === 1 ? '' : 's' }}</span>
            </template>
          </p>
        </div>

        <div class="drawer-head-actions">
          <button
            v-if="!isCreateMode && detail"
            type="button"
            class="btn btn-sm"
            :disabled="loading"
            @click="showPrintSheet = true"
          >
            Print dossier
          </button>
          <button
            v-if="!isCreateMode && isClerk && detail && !editingAccount"
            type="button"
            class="btn btn-primary btn-sm"
            @click="startEditAccount"
          >
            Edit account
          </button>
          <button type="button" class="modal-close" aria-label="Close drawer" @click="$emit('close')">&times;</button>
        </div>
      </div>

      <!-- Summary KPI Strip -->
      <div v-if="!isCreateMode && detail" class="drawer-stats">
        <div class="drawer-stat-cell">
          <span class="detail-label">Credit limit</span>
          <span class="detail-value mono">{{ formatCurrency(detail.creditLimit) }}</span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Credit used</span>
          <span
            class="detail-value mono"
            :style="detail.creditUtilizationPct >= 85 ? 'color: var(--red);' : ''"
          >
            {{ formatCurrency(detail.creditUsed) }} ({{ detail.creditUtilizationPct }}%)
          </span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Outstanding</span>
          <span
            class="detail-value mono"
            :style="detail.outstandingTotal > 0 ? 'color: var(--amber-ink);' : ''"
          >
            {{ formatCurrency(detail.outstandingTotal) }}
          </span>
        </div>
        <div class="drawer-stat-cell">
          <span class="detail-label">Collected revenue</span>
          <span class="detail-value mono">{{ formatCurrency(detail.collectedTotal) }}</span>
        </div>
      </div>

      <!-- Body -->
      <div class="drawer-body">
        <div v-if="error" class="alert-error" role="alert" style="margin-bottom: 16px;">
          {{ error }}
        </div>

        <div v-if="loading && !isCreateMode" style="display: flex; flex-direction: column; gap: 12px;">
          <div v-for="n in 4" :key="n" class="skeleton-line" style="height: 36px;"></div>
        </div>

        <!-- CREATE / EDIT ACCOUNT FORM (Clerk only) -->
        <form
          v-else-if="isClerk && (isCreateMode || editingAccount)"
          class="maint-form"
          @submit.prevent="submitAccount"
        >
          <div class="maint-form-head">
            <h3 class="maint-section-title">
              {{ isCreateMode ? 'New customer account' : 'Edit account profile' }}
            </h3>
            <span class="surface-meta">All fields sync across orders and billing</span>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="cust-name">Company / account name</label>
              <input
                id="cust-name"
                v-model.trim="accountForm.name"
                type="text"
                class="input"
                maxlength="120"
                placeholder="e.g. Harborline Civil Ltd"
                required
              />
            </div>
            <div class="field">
              <label class="field-label" for="cust-status">Account status</label>
              <select id="cust-status" v-model="accountForm.status" class="select">
                <option v-for="s in accountStatuses" :key="s.value" :value="s.value">{{ s.label }}</option>
              </select>
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label class="field-label" for="cust-contact">Primary contact</label>
              <input
                id="cust-contact"
                v-model.trim="accountForm.primaryContact"
                type="text"
                class="input"
                maxlength="100"
                placeholder="Full name"
              />
            </div>
            <div class="field">
              <label class="field-label" for="cust-email">Email</label>
              <input
                id="cust-email"
                v-model.trim="accountForm.email"
                type="email"
                class="input"
                maxlength="120"
                placeholder="billing@company.ee"
              />
            </div>
            <div class="field">
              <label class="field-label" for="cust-phone">Phone</label>
              <input
                id="cust-phone"
                v-model.trim="accountForm.phone"
                type="text"
                class="input mono"
                maxlength="40"
                placeholder="+372 555 0100"
              />
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label class="field-label" for="cust-tax">Tax / VAT ID</label>
              <input
                id="cust-tax"
                v-model.trim="accountForm.taxId"
                type="text"
                class="input mono"
                maxlength="40"
                placeholder="EE101234567"
              />
            </div>
            <div class="field">
              <label class="field-label" for="cust-terms">Payment terms (days)</label>
              <input
                id="cust-terms"
                v-model.number="accountForm.paymentTermsDays"
                type="number"
                class="input mono"
                min="0"
                max="180"
                step="1"
              />
            </div>
            <div class="field">
              <label class="field-label" for="cust-credit">Credit limit (€)</label>
              <input
                id="cust-credit"
                v-model.number="accountForm.creditLimit"
                type="number"
                class="input mono"
                min="0"
                step="500"
              />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="cust-address">Billing address</label>
            <input
              id="cust-address"
              v-model.trim="accountForm.billingAddress"
              type="text"
              class="input"
              maxlength="200"
              placeholder="Street, city, postal code"
            />
          </div>

          <div class="field">
            <label class="field-label" for="cust-notes">Account notes</label>
            <textarea
              id="cust-notes"
              v-model.trim="accountForm.notes"
              class="textarea"
              maxlength="400"
              placeholder="Framework agreements, insurance reminders, or invoicing notes..."
            ></textarea>
          </div>

          <div class="maint-form-actions">
            <button type="button" class="btn" @click="cancelAccountForm">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="savingAccount">
              {{ savingAccount ? 'Saving...' : isCreateMode ? 'Create account' : 'Save changes' }}
            </button>
          </div>
        </form>

        <!-- DETAIL VIEW -->
        <template v-else-if="detail">
          <!-- Credit utilization bar -->
          <div class="cust-credit-panel">
            <div class="cust-credit-head">
              <span class="detail-label">Credit exposure</span>
              <span class="mono" style="font-size: 12px; color: var(--ink-secondary);">
                {{ formatCurrency(detail.creditAvailable) }} available of {{ formatCurrency(detail.creditLimit) }}
              </span>
            </div>
            <div class="cust-credit-track" aria-hidden="true">
              <div
                class="cust-credit-fill"
                :class="{ 'is-high': detail.creditUtilizationPct >= 85, 'is-mid': detail.creditUtilizationPct >= 55 && detail.creditUtilizationPct < 85 }"
                :style="{ width: detail.creditUtilizationPct + '%' }"
              ></div>
            </div>
          </div>

          <!-- Account Contact Grid -->
          <div class="detail-grid" style="margin-bottom: 20px;">
            <div class="detail-item">
              <span class="detail-label">Primary contact</span>
              <span class="detail-value">{{ detail.primaryContact || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Email &amp; phone</span>
              <span class="detail-value">
                {{ detail.email || '—' }}
                <template v-if="detail.phone">
                  <br /><span class="mono" style="font-size: 12px; color: var(--ink-secondary);">{{ detail.phone }}</span>
                </template>
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Billing address</span>
              <span class="detail-value">{{ detail.billingAddress || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Orders summary</span>
              <span class="detail-value mono">
                {{ detail.activeOrdersCount }} active · {{ detail.totalOrdersCount }} total
              </span>
            </div>
          </div>

          <div v-if="detail.notes" class="detail-item" style="margin-bottom: 20px;">
            <span class="detail-label">Account notes</span>
            <span class="detail-value" style="font-weight: 400; color: var(--ink-secondary);">{{ detail.notes }}</span>
          </div>

          <!-- JOB SITES SECTION -->
          <div class="maint-timeline-header" style="margin-top: 8px;">
            <h3 class="maint-section-title">Job sites ({{ detail.sites.length }})</h3>
            <button
              v-if="isClerk && !showSiteForm"
              type="button"
              class="btn btn-sm"
              @click="openNewSiteForm"
            >
              Add job site
            </button>
          </div>

          <!-- Add / Edit Job Site Inline Form (Clerk only) -->
          <form
            v-if="isClerk && showSiteForm"
            class="maint-form"
            style="margin-bottom: 16px;"
            @submit.prevent="submitSite"
          >
            <div class="maint-form-head">
              <h3 class="maint-section-title">
                {{ editingSiteId ? 'Edit job site' : 'New job site' }}
              </h3>
              <span class="surface-meta">Reference code links orders automatically</span>
            </div>

            <div class="form-grid-3">
              <div class="field">
                <label class="field-label" for="site-name">Site name</label>
                <input
                  id="site-name"
                  v-model.trim="siteForm.name"
                  type="text"
                  class="input"
                  maxlength="120"
                  placeholder="e.g. East Wharf Expansion"
                  required
                />
              </div>
              <div class="field">
                <label class="field-label" for="site-code">Reference code</label>
                <input
                  id="site-code"
                  v-model.trim="siteForm.referenceCode"
                  type="text"
                  class="input mono"
                  maxlength="40"
                  placeholder="e.g. BLD-EAST-22"
                  required
                />
              </div>
              <div class="field">
                <label class="field-label" for="site-status">Status</label>
                <select id="site-status" v-model="siteForm.status" class="select">
                  <option v-for="st in siteStatuses" :key="st.value" :value="st.value">{{ st.label }}</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="site-address">Delivery address</label>
              <input
                id="site-address"
                v-model.trim="siteForm.address"
                type="text"
                class="input"
                maxlength="200"
                placeholder="Street, dock, sector, city"
              />
            </div>

            <div class="form-grid-3">
              <div class="field">
                <label class="field-label" for="site-contact">Site contact</label>
                <input
                  id="site-contact"
                  v-model.trim="siteForm.contactName"
                  type="text"
                  class="input"
                  maxlength="100"
                />
              </div>
              <div class="field">
                <label class="field-label" for="site-phone">Site phone</label>
                <input
                  id="site-phone"
                  v-model.trim="siteForm.contactPhone"
                  type="text"
                  class="input mono"
                  maxlength="40"
                />
              </div>
              <div class="field">
                <label class="field-label" for="site-gate">Gate / access code</label>
                <input
                  id="site-gate"
                  v-model.trim="siteForm.gateCode"
                  type="text"
                  class="input mono"
                  maxlength="40"
                  placeholder="e.g. 4821#"
                />
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="site-notes">Delivery instructions</label>
              <input
                id="site-notes"
                v-model.trim="siteForm.notes"
                type="text"
                class="input"
                maxlength="300"
                placeholder="Gate hours, safety rules, or crane access notes"
              />
            </div>

            <div class="maint-form-actions">
              <button type="button" class="btn btn-sm" @click="closeSiteForm">Cancel</button>
              <button type="submit" class="btn btn-primary btn-sm" :disabled="savingSite">
                {{ savingSite ? 'Saving...' : editingSiteId ? 'Save site' : 'Save job site' }}
              </button>
            </div>
          </form>

          <div v-if="detail.sites.length === 0" class="surface" style="padding: 18px; margin-bottom: 18px;">
            <span class="surface-meta">No job sites registered on this account yet.</span>
          </div>

          <div v-else class="surface" style="overflow: hidden; margin-bottom: 20px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Site &amp; Code</th>
                  <th>Address &amp; Gate</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th class="num">Orders</th>
                  <th v-if="isClerk" class="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="site in detail.sites" :key="site.id">
                  <td>
                    <div class="cell-primary">{{ site.name }}</div>
                    <div class="cell-secondary mono">{{ site.referenceCode }}</div>
                  </td>
                  <td>
                    <div>{{ site.address || '—' }}</div>
                    <div v-if="site.gateCode" class="cell-secondary mono">Gate: {{ site.gateCode }}</div>
                  </td>
                  <td>
                    <div>{{ site.contactName || '—' }}</div>
                    <div v-if="site.contactPhone" class="cell-secondary mono">{{ site.contactPhone }}</div>
                  </td>
                  <td>
                    <span :class="statusClass(site.status)">{{ statusLabel(site.status) }}</span>
                  </td>
                  <td class="num mono">{{ site.orderCount }}</td>
                  <td v-if="isClerk" class="num">
                    <div class="row-actions">
                      <template v-if="confirmRemoveSiteId === site.id">
                        <button type="button" class="btn btn-ghost btn-sm" @click="confirmRemoveSiteId = null">Cancel</button>
                        <button type="button" class="btn btn-danger btn-sm" @click="removeSite(site.id)">Confirm</button>
                      </template>
                      <template v-else>
                        <button type="button" class="btn btn-sm" @click="openEditSiteForm(site)">Edit</button>
                        <button type="button" class="btn btn-ghost btn-sm" @click="confirmRemoveSiteId = site.id">Remove</button>
                      </template>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Active Rentals Summary -->
          <div class="maint-timeline-header">
            <h3 class="maint-section-title">
              Active rentals ({{ detail.activeRentals ? detail.activeRentals.length : 0 }})
            </h3>
            <span class="surface-meta mono">
              {{ formatCurrency(detail.activeRentalsTotal || 0) }} on hire
            </span>
          </div>
          <div v-if="!detail.activeRentals || detail.activeRentals.length === 0" class="surface" style="padding: 16px; margin-bottom: 18px;">
            <span class="surface-meta">No active equipment currently out on hire for this account.</span>
          </div>
          <div v-else class="surface" style="overflow: hidden; margin-bottom: 20px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Equipment &amp; Serial</th>
                  <th>Site ref</th>
                  <th>Return due</th>
                  <th>Status</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="ar in detail.activeRentals" :key="'ar-' + ar.id">
                  <td>
                    <div class="cell-primary">
                      <span class="mono">PO-{{ ar.id }}</span> · {{ ar.plantName }}
                    </div>
                    <div class="cell-secondary mono">
                      {{ ar.assignedSerials && ar.assignedSerials.length ? ar.assignedSerials.join(', ') : 'Awaiting assignment' }}
                    </div>
                  </td>
                  <td class="mono">{{ ar.customerReference || '—' }}</td>
                  <td class="mono nowrap">
                    <div>{{ ar.rentalPeriod.endDate }}</div>
                    <div class="cell-secondary" :style="ar.isPastDue ? 'color: var(--red);' : ''">
                      {{
                        ar.isPastDue
                          ? `${Math.abs(ar.daysRemaining)}d overdue`
                          : ar.daysRemaining === 0
                            ? 'Due today'
                            : `${ar.daysRemaining}d remaining`
                      }}
                    </div>
                  </td>
                  <td><span :class="statusClass(ar.status)">{{ statusLabel(ar.status) }}</span></td>
                  <td class="num cell-primary">{{ formatCurrency(ar.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Linked Orders -->
          <div class="maint-timeline-header">
            <h3 class="maint-section-title">Order history ({{ detail.orders.length }})</h3>
            <router-link to="/plantorder" class="surface-meta" @click.native="$emit('close')">View all orders</router-link>
          </div>
          <div v-if="detail.orders.length === 0" class="surface" style="padding: 16px; margin-bottom: 18px;">
            <span class="surface-meta">No purchase orders linked to this account yet.</span>
          </div>
          <div v-else class="surface" style="overflow: hidden; margin-bottom: 20px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Equipment &amp; Site</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="ord in detail.orders" :key="'co-' + ord.id">
                  <td class="mono cell-primary nowrap">PO-{{ ord.id }}</td>
                  <td>
                    <div class="cell-primary">{{ ord.plantName }}</div>
                    <div class="cell-secondary mono">{{ ord.customerReference || ord.siteAddress || '—' }}</div>
                  </td>
                  <td class="mono nowrap">{{ ord.rentalPeriod.startDate }} / {{ ord.rentalPeriod.endDate }}</td>
                  <td><span :class="statusClass(ord.status)">{{ statusLabel(ord.status) }}</span></td>
                  <td class="num cell-primary">{{ formatCurrency(ord.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Linked Invoices -->
          <div class="maint-timeline-header">
            <h3 class="maint-section-title">Linked invoices ({{ detail.invoices.length }})</h3>
            <router-link to="/invoices" class="surface-meta" @click.native="$emit('close')">Open billing</router-link>
          </div>
          <div v-if="detail.invoices.length === 0" class="surface" style="padding: 16px;">
            <span class="surface-meta">No invoices issued for this account yet.</span>
          </div>
          <div v-else class="surface" style="overflow: hidden;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Order &amp; Site</th>
                  <th>Issued / Due</th>
                  <th>Status</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="inv in detail.invoices" :key="'ci-' + inv.id">
                  <td class="mono cell-primary nowrap">
                    <router-link
                      class="fleet-serial-link mono"
                      :to="{ path: '/invoices', query: { invoiceId: inv.id } }"
                      @click.native="$emit('close')"
                    >
                      {{ inv.invoiceNumber }}
                    </router-link>
                  </td>
                  <td class="mono">PO-{{ inv.poId }} <span class="cell-secondary">{{ inv.customerReference || '' }}</span></td>
                  <td class="mono nowrap">{{ inv.issuedAt }} / {{ inv.dueDate }}</td>
                  <td><span :class="statusClass(inv.effectiveStatus)">{{ statusLabel(inv.effectiveStatus) }}</span></td>
                  <td class="num cell-primary">{{ formatCurrency(inv.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </div>

    <!-- Printable Account & Job Sites Dossier -->
    <div
      v-if="showPrintSheet && detail"
      class="print-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Printable customer dossier"
      @click.self="showPrintSheet = false"
    >
      <div class="print-sheet-panel">
        <div class="print-toolbar no-print">
          <div>
            <strong style="font-size: 14px;">Customer account dossier</strong>
            <span class="surface-meta mono" style="margin-left: 8px;">{{ detail.code }} · Ready to print</span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" @click="triggerPrint">Print / Save PDF</button>
            <button type="button" class="btn btn-sm" @click="showPrintSheet = false">Close</button>
          </div>
        </div>

        <div class="print-document">
          <div class="print-doc-header">
            <div>
              <div class="print-brand">RentIt Depot · Customer &amp; Site Dossier</div>
              <h1 class="print-doc-title">{{ detail.name }}</h1>
              <div class="print-doc-sub">
                {{ detail.code }} · {{ detail.billingAddress || 'No billing address recorded' }}
                <span v-if="detail.taxId"> · VAT {{ detail.taxId }}</span>
              </div>
            </div>
            <div class="print-doc-meta mono">
              <div>Status: {{ statusLabel(detail.status) }}</div>
              <div>Terms: Net {{ detail.paymentTermsDays }}d</div>
              <div>Generated: {{ printedDate }}</div>
            </div>
          </div>

          <div class="print-kpi-row">
            <div class="print-kpi">
              <span class="detail-label">Credit limit</span>
              <span class="detail-value mono">{{ formatCurrency(detail.creditLimit) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Credit used</span>
              <span class="detail-value mono">{{ formatCurrency(detail.creditUsed) }} ({{ detail.creditUtilizationPct }}%)</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Outstanding</span>
              <span class="detail-value mono">{{ formatCurrency(detail.outstandingTotal) }}</span>
            </div>
            <div class="print-kpi">
              <span class="detail-label">Collected</span>
              <span class="detail-value mono">{{ formatCurrency(detail.collectedTotal) }}</span>
            </div>
          </div>

          <div class="print-section" style="border-top: 1px solid var(--border); padding-top: 12px;">
            <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; font-size: 12px;">
              <div>
                <div class="detail-label">Primary contact</div>
                <div>{{ detail.primaryContact || '—' }}</div>
              </div>
              <div>
                <div class="detail-label">Email &amp; phone</div>
                <div>{{ detail.email || '—' }}<span v-if="detail.phone"> · {{ detail.phone }}</span></div>
              </div>
              <div>
                <div class="detail-label">Active rentals</div>
                <div class="mono">{{ detail.activeRentalsCount || 0 }} active ({{ formatCurrency(detail.activeRentalsTotal || 0) }})</div>
              </div>
            </div>
            <div v-if="detail.notes" style="font-size: 12px; color: var(--ink-secondary); margin-top: 8px;">
              <strong>Account notes:</strong> {{ detail.notes }}
            </div>
          </div>

          <div v-if="detail.activeRentals && detail.activeRentals.length" class="print-section">
            <h2 class="print-section-title">Active rentals on hire ({{ detail.activeRentals.length }})</h2>
            <table class="print-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Equipment</th>
                  <th>Serial</th>
                  <th>Site Ref</th>
                  <th>Return Due</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="ar in detail.activeRentals" :key="'pr-ar-' + ar.id">
                  <td class="mono nowrap">PO-{{ ar.id }}</td>
                  <td>{{ ar.plantName }}</td>
                  <td class="mono">{{ ar.assignedSerials && ar.assignedSerials.length ? ar.assignedSerials.join(', ') : '—' }}</td>
                  <td class="mono">{{ ar.customerReference || '—' }}</td>
                  <td class="mono nowrap">{{ ar.rentalPeriod.endDate }}</td>
                  <td class="num mono">{{ formatCurrency(ar.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="print-section">
            <h2 class="print-section-title">Registered job sites ({{ detail.sites.length }})</h2>
            <table v-if="detail.sites.length" class="print-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Site Name</th>
                  <th>Address</th>
                  <th>Contact</th>
                  <th>Gate</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in detail.sites" :key="'pr-s-' + s.id">
                  <td class="mono nowrap">{{ s.referenceCode }}</td>
                  <td>{{ s.name }}</td>
                  <td>{{ s.address || '—' }}</td>
                  <td>{{ s.contactName || '—' }} {{ s.contactPhone ? `(${s.contactPhone})` : '' }}</td>
                  <td class="mono">{{ s.gateCode || '—' }}</td>
                  <td class="nowrap">{{ statusLabel(s.status) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else class="surface-meta">No job sites registered.</p>
          </div>

          <div v-if="detail.invoices && detail.invoices.length" class="print-section">
            <h2 class="print-section-title">Invoices &amp; receivables ({{ detail.invoices.length }})</h2>
            <table class="print-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Order</th>
                  <th>Issued / Due</th>
                  <th>Status</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="inv in detail.invoices" :key="'pr-inv-' + inv.id">
                  <td class="mono nowrap">{{ inv.invoiceNumber }}</td>
                  <td class="mono nowrap">PO-{{ inv.poId }}</td>
                  <td class="mono nowrap">{{ inv.issuedAt }} / {{ inv.dueDate }}</td>
                  <td class="nowrap">{{ statusLabel(inv.effectiveStatus) }}</td>
                  <td class="num mono">{{ formatCurrency(inv.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="detail.orders.length" class="print-section">
            <h2 class="print-section-title">Order history ({{ detail.orders.length }})</h2>
            <table class="print-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Equipment</th>
                  <th>Site Ref</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="o in detail.orders" :key="'pr-o-' + o.id">
                  <td class="mono nowrap">PO-{{ o.id }}</td>
                  <td>{{ o.plantName }}</td>
                  <td class="mono">{{ o.customerReference || '—' }}</td>
                  <td class="mono nowrap">{{ o.rentalPeriod.startDate }} / {{ o.rentalPeriod.endDate }}</td>
                  <td class="nowrap">{{ statusLabel(o.status) }}</td>
                  <td class="num mono">{{ formatCurrency(o.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { HTTP } from '../../http-common'
import auth from '../auth/auth'
import {
  formatCurrency,
  statusLabel,
  statusClass,
  todayIsoOffset,
  CUSTOMER_STATUSES,
  SITE_STATUSES
} from '../../utils/format'
import { notify } from '../../utils/notify'

export default {
  name: 'CustomerDrawerModal',
  props: {
    customerId: {
      type: Number,
      default: null
    },
    mode: {
      type: String,
      default: 'view' // 'view' | 'edit' | 'create'
    }
  },
  data() {
    return {
      loading: false,
      savingAccount: false,
      savingSite: false,
      error: '',
      detail: null,
      editingAccount: false,
      showSiteForm: false,
      editingSiteId: null,
      confirmRemoveSiteId: null,
      showPrintSheet: false,
      accountStatuses: CUSTOMER_STATUSES,
      siteStatuses: SITE_STATUSES,
      accountForm: {
        name: '',
        status: 'ACTIVE',
        primaryContact: '',
        email: '',
        phone: '',
        billingAddress: '',
        taxId: '',
        paymentTermsDays: 14,
        creditLimit: 15000,
        notes: ''
      },
      siteForm: {
        name: '',
        referenceCode: '',
        status: 'ACTIVE',
        address: '',
        contactName: '',
        contactPhone: '',
        gateCode: '',
        notes: ''
      }
    }
  },
  computed: {
    isClerk() {
      return auth.isClerk()
    },
    isCreateMode() {
      return this.mode === 'create' && !this.detail
    },
    printedDate() {
      return todayIsoOffset(0)
    },
    drawerHeading() {
      if (this.isCreateMode) return 'New customer account'
      if (this.detail) return this.detail.name
      return 'Customer dossier'
    }
  },
  mounted() {
    if (this.mode === 'create') {
      return
    }
    if (this.customerId) {
      this.loadDetail().then(() => {
        if (this.mode === 'edit' && this.isClerk && this.detail) {
          this.startEditAccount()
        }
      })
    }
  },
  methods: {
    formatCurrency,
    statusLabel,
    statusClass,
    loadDetail() {
      if (!this.customerId) return Promise.resolve()
      this.loading = true
      this.error = ''
      return HTTP()
        .get(`customers/${this.customerId}`)
        .then((res) => {
          this.detail = res.data
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not load customer account.'
        })
        .finally(() => {
          this.loading = false
        })
    },
    startEditAccount() {
      if (!this.detail) return
      this.error = ''
      this.accountForm = {
        name: this.detail.name || '',
        status: this.detail.status || 'ACTIVE',
        primaryContact: this.detail.primaryContact || '',
        email: this.detail.email || '',
        phone: this.detail.phone || '',
        billingAddress: this.detail.billingAddress || '',
        taxId: this.detail.taxId || '',
        paymentTermsDays: Number(this.detail.paymentTermsDays) || 14,
        creditLimit: Number(this.detail.creditLimit) || 0,
        notes: this.detail.notes || ''
      }
      this.editingAccount = true
    },
    cancelAccountForm() {
      this.error = ''
      if (this.isCreateMode) {
        this.$emit('close')
      } else {
        this.editingAccount = false
      }
    },
    submitAccount() {
      this.error = ''
      this.savingAccount = true
      const req = this.isCreateMode
        ? HTTP().post('customers', this.accountForm)
        : HTTP().patch(`customers/${this.detail.id}`, this.accountForm)

      req
        .then((res) => {
          this.detail = res.data
          this.editingAccount = false
          notify(
            this.isCreateMode
              ? `Account ${res.data.name} created.`
              : `Account ${res.data.name} updated.`,
            'success'
          )
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not save customer account.'
        })
        .finally(() => {
          this.savingAccount = false
        })
    },
    openNewSiteForm() {
      this.error = ''
      this.editingSiteId = null
      this.siteForm = {
        name: '',
        referenceCode: '',
        status: 'ACTIVE',
        address: '',
        contactName: this.detail ? this.detail.primaryContact || '' : '',
        contactPhone: this.detail ? this.detail.phone || '' : '',
        gateCode: '',
        notes: ''
      }
      this.showSiteForm = true
    },
    openEditSiteForm(site) {
      this.error = ''
      this.editingSiteId = site.id
      this.siteForm = {
        name: site.name || '',
        referenceCode: site.referenceCode || '',
        status: site.status || 'ACTIVE',
        address: site.address || '',
        contactName: site.contactName || '',
        contactPhone: site.contactPhone || '',
        gateCode: site.gateCode || '',
        notes: site.notes || ''
      }
      this.showSiteForm = true
    },
    closeSiteForm() {
      this.showSiteForm = false
      this.editingSiteId = null
    },
    submitSite() {
      if (!this.detail) return
      this.error = ''
      this.savingSite = true
      const req = this.editingSiteId
        ? HTTP().patch(`customers/${this.detail.id}/sites/${this.editingSiteId}`, this.siteForm)
        : HTTP().post(`customers/${this.detail.id}/sites`, this.siteForm)

      req
        .then((res) => {
          this.detail = res.data
          notify(this.editingSiteId ? 'Job site updated.' : 'Job site added.', 'success')
          this.closeSiteForm()
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not save job site.'
        })
        .finally(() => {
          this.savingSite = false
        })
    },
    removeSite(siteId) {
      if (!this.detail) return
      this.error = ''
      HTTP()
        .delete(`customers/${this.detail.id}/sites/${siteId}`)
        .then((res) => {
          this.detail = res.data
          this.confirmRemoveSiteId = null
          notify('Job site removed.', 'success')
          this.$emit('updated', res.data)
        })
        .catch((err) => {
          this.error =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not remove job site.'
        })
    },
    triggerPrint() {
      if (typeof window !== 'undefined' && window.print) {
        window.print()
      }
    }
  }
}
</script>
