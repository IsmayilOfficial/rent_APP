import Vue from 'vue'
import Router from 'vue-router'
import DashboardView from './views/DashboardView.vue'
import NewOrderView from './views/NewOrderView.vue'
import About from './views/About.vue'
import InvoicesView from './views/InvoicesView.vue'
import CustomersView from './views/CustomersView.vue'
import ScheduleView from './views/ScheduleView.vue'
import PlantListing from './views/PlantListing.vue'
import MaintenanceView from './views/MaintenanceView.vue'
import Login from './components/auth/Login.vue'
import auth from './components/auth/auth.js'

Vue.use(Router)

function requireAuth(_to, _from, next) {
  if (!auth.authenticated()) {
    next({ path: '/login' })
  } else {
    next()
  }
}

export default new Router({
  routes: [
    {
      path: '/',
      name: 'overview',
      component: DashboardView,
      meta: { title: 'Overview' },
      beforeEnter: requireAuth
    },
    {
      path: '/orders/new',
      name: 'new-order',
      component: NewOrderView,
      meta: { title: 'New Order' },
      beforeEnter: requireAuth
    },
    {
      path: '/plantorder',
      name: 'orders',
      component: About,
      meta: { title: 'Orders' },
      beforeEnter: requireAuth
    },
    {
      path: '/invoices',
      name: 'invoices',
      component: InvoicesView,
      meta: { title: 'Billing & Invoices' },
      beforeEnter: requireAuth
    },
    {
      path: '/customers',
      name: 'customers',
      component: CustomersView,
      meta: { title: 'Customers & Job Sites' },
      beforeEnter: requireAuth
    },
    {
      path: '/schedule',
      name: 'schedule',
      component: ScheduleView,
      meta: { title: 'Schedule' },
      beforeEnter: requireAuth
    },
    {
      path: '/plantlisting',
      name: 'fleet',
      component: PlantListing,
      meta: { title: 'Equipment Fleet' },
      beforeEnter: requireAuth
    },
    {
      path: '/maintenance',
      name: 'maintenance',
      component: MaintenanceView,
      meta: { title: 'Maintenance & Inspections' },
      beforeEnter: requireAuth
    },
    {
      path: '/login',
      name: 'login',
      component: Login,
      meta: { title: 'Sign In', public: true },
      beforeEnter: (_to, _from, next) => {
        if (auth.authenticated()) {
          next({ path: '/' })
        } else {
          next()
        }
      }
    },
    {
      path: '/logout',
      name: 'logout',
      beforeEnter: (_to, _from, next) => {
        auth.logout()
        next({ path: '/login' })
      }
    },
    {
      path: '*',
      redirect: '/'
    }
  ]
})