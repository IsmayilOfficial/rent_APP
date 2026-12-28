<template>
  <div>
    <!-- Toast notifications -->
    <transition-group name="toast" tag="div" class="toast-stack" role="status" aria-live="polite">
      <div
        v-for="item in notifications"
        :key="item.id"
        class="toast"
        :class="{ 'is-error': item.type === 'error', 'is-success': item.type === 'success' }"
      >
        <span>{{ item.message }}</span>
        <button class="toast-close" type="button" aria-label="Dismiss" @click="dismiss(item.id)">&times;</button>
      </div>
    </transition-group>

    <!-- Full-screen public route (Login) -->
    <transition name="page" mode="out-in">
      <router-view v-if="isPublicRoute" key="public-view" />

      <!-- Authenticated Workspace Shell -->
      <div v-else key="workspace-shell" class="app-shell">
      <div
        class="mobile-overlay"
        :class="{ 'is-open': sidebarOpen }"
        @click="sidebarOpen = false"
      ></div>

      <aside class="sidebar" :class="{ 'is-open': sidebarOpen }" aria-label="Primary navigation">
        <div class="sidebar-brand">
          <router-link to="/" class="brand-mark" @click.native="sidebarOpen = false">
            <span class="brand-accent-square" aria-hidden="true"></span>
            <span>RentIt</span>
          </router-link>
        </div>

        <nav class="sidebar-nav">
          <router-link
            to="/"
            exact
            class="nav-link"
            :class="{ 'is-active': $route.path === '/' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1"></rect>
                <rect x="14" y="3" width="7" height="7" rx="1"></rect>
                <rect x="14" y="14" width="7" height="7" rx="1"></rect>
                <rect x="3" y="14" width="7" height="7" rx="1"></rect>
              </svg>
              <span>Overview</span>
            </span>
          </router-link>

          <router-link
            to="/orders/new"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/orders/new' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9"></circle>
                <line x1="12" y1="8" x2="12" y2="16"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
              </svg>
              <span>New Order</span>
            </span>
          </router-link>

          <router-link
            to="/plantorder"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/plantorder' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path>
                <rect x="9" y="3" width="6" height="4" rx="1"></rect>
                <line x1="9" y1="12" x2="15" y2="12"></line>
                <line x1="9" y1="16" x2="13" y2="16"></line>
              </svg>
              <span>{{ isClerk ? 'Orders' : 'My Orders' }}</span>
            </span>
          </router-link>

          <router-link
            to="/invoices"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/invoices' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"></path>
                <line x1="8" y1="8" x2="16" y2="8"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
                <line x1="8" y1="16" x2="12" y2="16"></line>
              </svg>
              <span>Billing</span>
            </span>
          </router-link>

          <router-link
            to="/customers"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/customers' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span>Customers</span>
            </span>
          </router-link>

          <router-link
            to="/schedule"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/schedule' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              <span>Schedule</span>
            </span>
          </router-link>

          <router-link
            to="/plantlisting"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/plantlisting' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"></path>
                <path d="M15 18H9"></path>
                <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"></path>
                <circle cx="17" cy="18" r="2"></circle>
                <circle cx="7" cy="18" r="2"></circle>
              </svg>
              <span>Fleet</span>
            </span>
          </router-link>

          <router-link
            to="/maintenance"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/maintenance' }"
            @click.native="sidebarOpen = false"
          >
            <span class="nav-link-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>
              </svg>
              <span>Maintenance</span>
            </span>
          </router-link>
        </nav>

        <div class="sidebar-footer">
          <div class="account-summary">
            <span class="account-name">{{ userName }}</span>
            <span class="account-meta">{{ roleLabel }}</span>
          </div>
          <button type="button" class="btn btn-sm btn-full" @click="handleLogout">
            Sign out
          </button>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button
              type="button"
              class="menu-btn"
              aria-label="Open menu"
              @click="sidebarOpen = !sidebarOpen"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
            <div class="breadcrumb">
              <span class="breadcrumb-current">{{ pageTitle }}</span>
            </div>
          </div>

          <div class="topbar-right">
            <div v-if="canSwitchRole" class="role-switcher">
              <span class="role-switcher-label">View as</span>
              <div class="role-switch-group" role="group" aria-label="Quick-switch role preview">
                <button
                  type="button"
                  class="role-switch-btn"
                  :class="{ 'is-active': isClerk }"
                  :aria-pressed="isClerk ? 'true' : 'false'"
                  :disabled="switchingRole"
                  title="Switch to Rental Clerk (Hannah Lind)"
                  @click="switchToRole('ROLE_CLERK')"
                >
                  <span class="role-label-full">Rental Clerk</span>
                  <span class="role-label-short">Clerk</span>
                </button>
                <button
                  type="button"
                  class="role-switch-btn"
                  :class="{ 'is-active': !isClerk }"
                  :aria-pressed="!isClerk ? 'true' : 'false'"
                  :disabled="switchingRole"
                  title="Switch to Site Engineer (Marcus Berg)"
                  @click="switchToRole('ROLE_SITE_ENGINEER')"
                >
                  <span class="role-label-full">Site Engineer</span>
                  <span class="role-label-short">Engineer</span>
                </button>
              </div>
            </div>

            <router-link
              v-if="$route.path !== '/orders/new'"
              to="/orders/new"
              class="btn btn-primary"
            >
              New order
            </router-link>
          </div>
        </header>

        <main class="page-content">
          <transition name="page" mode="out-in">
            <router-view :key="`${$route.path}:${currentRoleKey}`" />
          </transition>
        </main>
      </div>
    </div>
    </transition>
  </div>
</template>

<script>
import auth from './components/auth/auth.js'
import { notify, notifyState, dismissNotification } from './utils/notify.js'

export default {
  name: 'App',
  data() {
    return {
      sidebarOpen: false,
      switchingRole: false
    }
  },
  computed: {
    isPublicRoute() {
      return Boolean(this.$route.meta && this.$route.meta.public)
    },
    pageTitle() {
      return (this.$route.meta && this.$route.meta.title) || 'RentIt'
    },
    userName() {
      return auth.getUserName()
    },
    roleLabel() {
      return auth.getRoleLabel()
    },
    isClerk() {
      return auth.isClerk()
    },
    canSwitchRole() {
      return auth.canSwitchRole()
    },
    currentRoleKey() {
      return this.isClerk ? 'clerk' : 'engineer'
    },
    notifications() {
      return notifyState.items
    }
  },
  watch: {
    $route() {
      this.sidebarOpen = false
    }
  },
  methods: {
    switchToRole(targetRole) {
      if (this.switchingRole) return
      if (targetRole === 'ROLE_CLERK' && this.isClerk) return
      if (targetRole === 'ROLE_SITE_ENGINEER' && !this.isClerk) return
      this.switchingRole = true
      auth
        .switchRole(targetRole)
        .then((data) => {
          const nextRole = targetRole === 'ROLE_CLERK' ? 'Rental Clerk' : 'Site Engineer'
          notify(`Switched to ${nextRole} (${data.displayName || data.username}).`, 'success')
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Could not switch role preview.'
          notify(msg, 'error')
        })
        .finally(() => {
          this.switchingRole = false
        })
    },
    handleLogout() {
      auth.logout()
      this.$router.push('/login')
    },
    dismiss(id) {
      dismissNotification(id)
    }
  }
}
</script>
