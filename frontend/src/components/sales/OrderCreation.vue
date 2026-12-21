<template>
  <section class="surface">
    <div class="stepper" role="tablist" aria-label="Order steps">
      <button
        type="button"
        class="step-btn"
        :class="{ 'is-active': activeStep === 0, 'is-done': activeStep > 0 }"
        @click="activeStep = 0"
      >
        <span class="step-num">1</span>
        <span>Search equipment</span>
      </button>
      <button
        type="button"
        class="step-btn"
        :class="{ 'is-active': activeStep === 1, 'is-done': activeStep > 1 }"
        :disabled="!hasSearched"
        @click="hasSearched && (activeStep = 1)"
      >
        <span class="step-num">2</span>
        <span>Select model</span>
      </button>
      <button
        type="button"
        class="step-btn"
        :class="{ 'is-active': activeStep === 2 }"
        :disabled="!order.plant.id"
        @click="order.plant.id && (activeStep = 2)"
      >
        <span class="step-num">3</span>
        <span>Review &amp; submit</span>
      </button>
    </div>

    <div class="surface-body">
      <transition name="step" mode="out-in">
        <catalog-query
          v-if="activeStep === 0"
          key="step-0"
          :loading="searching"
          :initial-query="query"
          @submitCatalogQuery="handleCatalogQuery"
        />

        <query-result
          v-else-if="activeStep === 1"
          key="step-1"
          :plants="plants"
          :start-date="order.rentalPeriod.startDate"
          :end-date="order.rentalPeriod.endDate"
          :days="rentalDays"
          @selectPlant="handlePlantSelection"
          @back="activeStep = 0"
        />

        <order-data
          v-else-if="activeStep === 2"
          key="step-2"
          :order="order"
          :days="rentalDays"
          :submitting="submitting"
          @removePlant="handleRemovePlant"
          @submitPurchaseOrder="handlePOCreation"
        />
      </transition>
    </div>
  </section>
</template>

<script>
import CatalogQuery from './CatalogQuery.vue'
import QueryResult from './QueryResult.vue'
import OrderData from './OrderData.vue'
import { HTTP } from '../../http-common'
import { computeDays, todayIsoOffset } from '../../utils/format'
import { notify } from '../../utils/notify'

export default {
  name: 'OrderCreation',
  components: {
    CatalogQuery,
    QueryResult,
    OrderData
  },
  data() {
    return {
      activeStep: 0,
      hasSearched: false,
      searching: false,
      submitting: false,
      query: {
        name: '',
        startDate: todayIsoOffset(1),
        endDate: todayIsoOffset(5)
      },
      plants: [],
      order: {
        plant: {},
        rentalPeriod: {
          startDate: todayIsoOffset(1),
          endDate: todayIsoOffset(5)
        },
        total: 0
      }
    }
  },
  computed: {
    rentalDays() {
      return computeDays(this.order.rentalPeriod.startDate, this.order.rentalPeriod.endDate)
    }
  },
  mounted() {
    const q = this.$route.query || {}
    const isIso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    const hasDates = isIso(q.startDate) && isIso(q.endDate) && q.endDate >= q.startDate
    if (hasDates || q.name) {
      this.query = {
        name: typeof q.name === 'string' ? q.name : '',
        startDate: hasDates ? q.startDate : this.query.startDate,
        endDate: hasDates ? q.endDate : this.query.endDate
      }
      this.order.rentalPeriod.startDate = this.query.startDate
      this.order.rentalPeriod.endDate = this.query.endDate
      this.handleCatalogQuery(this.query, hasDates)
      return
    }
    // Load initial available catalog automatically for immediate exploration
    this.handleCatalogQuery(this.query, false)
  },
  methods: {
    handleCatalogQuery(query, advanceStep = true) {
      this.query = { ...query }
      this.searching = true
      HTTP()
        .get('sales/plants', {
          params: {
            name: query.name || '',
            startDate: query.startDate,
            endDate: query.endDate
          }
        })
        .then((response) => {
          this.plants = response.data
          this.order.rentalPeriod.startDate = query.startDate
          this.order.rentalPeriod.endDate = query.endDate
          this.hasSearched = true
          if (advanceStep) {
            this.activeStep = 1
          }
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not check equipment availability.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.searching = false
        })
    },
    handlePlantSelection(plant) {
      this.order.plant = plant
      this.order.total = Number(plant.price) * this.rentalDays
      this.activeStep = 2
    },
    handleRemovePlant() {
      this.order.plant = {}
      this.order.total = 0
      this.activeStep = 1
    },
    handlePOCreation(details) {
      this.submitting = true
      const body = {
        plant: {
          _id: this.order.plant._id || this.order.plant.id
        },
        rentalPeriod: {
          startDate: this.order.rentalPeriod.startDate,
          endDate: this.order.rentalPeriod.endDate
        },
        customerReference: details.customer,
        siteAddress: details.siteAddress,
        notes: details.notes
      }
      HTTP()
        .post('sales/orders', body)
        .then((res) => {
          notify(`Purchase order PO-${res.data.id} submitted for approval.`, 'success')
          this.$router.push({ path: '/plantorder', query: { status: 'PENDING' } })
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not submit purchase order.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.submitting = false
        })
    }
  }
}
</script>