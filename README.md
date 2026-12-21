# RentIt — Equipment Rental Operations

A modern web application for managing heavy equipment rentals, purchase orders, extensions, yard dispatch, and invoicing — built with separate workflows for **Rental Clerks** and **Site Engineers**.

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=14181F)
![Vue.js](https://img.shields.io/badge/Vue.js-4FC08D?style=for-the-badge&logo=vuedotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-14181F?style=for-the-badge&logo=express&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JSON](https://img.shields.io/badge/JSON%20Store-D97706?style=for-the-badge&logo=json&logoColor=white)

> **Languages & Stack Icons:**  
> <a href="https://skillicons.dev"><img src="https://skillicons.dev/icons?i=js,vue,nodejs,express,vite,html,css" alt="JavaScript, Vue, Node.js, Express, Vite, HTML5, CSS3" /></a>  
> *(Original repository also contains legacy Java / Spring Boot backend files under `backend/` and Cucumber acceptance tests under `AcceptanceTest/`.)*

---

## Screenshots

### Sign In
Split-screen login with real error feedback, password visibility toggle, and one-click demo access for both roles.

![RentIt Sign In](docs/screenshots/login.png)

### Rental Clerk Overview
Live operational KPIs, prioritized pending action queue (order approvals, extensions, and uninvoiced returns), fleet availability breakdown, and recent purchase orders.

![RentIt Rental Clerk Dashboard](docs/screenshots/dashboard-clerk.png)

### Site Engineer Overview
Role-scoped dashboard tracking pending requests, active site rentals, invoices awaiting payment, and quick actions to extend or pay orders.

![RentIt Site Engineer Dashboard](docs/screenshots/dashboard-engineer.png)

### Purchase Orders
Segmented status filters with live counts, instant search, single-line unit serial numbers, and inline workflow actions (`Accept`, `Reject`, `Approve ext.`, `Decline`, `Invoice`, `Details`).

![RentIt Purchase Orders](docs/screenshots/orders.png)

### Equipment Fleet
Physical unit inventory showing condition, daily rate, current yard location (`In store`, `Dispatched`, `Returned`), assigned PO link, and one-click dispatch/return actions for clerks.

![RentIt Equipment Fleet](docs/screenshots/fleet.png)

### New Purchase Order Wizard
Three-step booking flow: check real-time availability by date range and category, select a model with calculated rental totals, and submit delivery details.

![RentIt New Purchase Order](docs/screenshots/new-order.png)

---

## Features

- **Role-Based Workspaces**: Dedicated **Rental Clerk** (approvals, extensions, invoicing, dispatch/return) and **Site Engineer** (equipment booking, order tracking, extension requests, invoice payments) views.
- **Overview Dashboard**: Real-time KPI strip, pending action queue, proportional fleet availability bars, and recent orders table.
- **Full Order Lifecycle**: `PENDING` → `OPEN` → `PENDING_EXTENSION` / `REJECT_EXTENSION` → `INVOICED` → `CLOSED` with inline modals for order details, extensions, and payment remittances.
- **Local JSON Persistence**: Data persists automatically to `data/rentit-db.json` with atomic writes and realistic seeded inventory and orders.
- **Security Safeguards**: Passwords stored as salted `scrypt` hashes, server-issued Bearer session tokens kept strictly in browser memory, strict role/ownership checks on every API route, and validated inputs/dates.
- **Crisp Industrial Light UI**: Cool neutral surfaces, hairline borders, amber primary accents, `Public Sans` / `IBM Plex Mono` typography, tabular numerals, smooth view/modal/step transitions, and responsive mobile drawer navigation.

---

## Demo Accounts

| Role | Username | Password | Access |
| :--- | :--- | :--- | :--- |
| **Rental Clerk** | `clerk1` | `clerk1` | View all orders, accept/reject requests, approve/decline extensions, issue invoices, dispatch/return fleet units |
| **Site Engineer** | `site-engineer` | `password` | Create orders, view own orders, cancel pending requests, request extensions, record invoice payments |
| **Client Account** | `buildit` | `buildit` | Scoped site-engineer portal for BuildIt Procurement orders |

---

## Getting Started

```bash
# Install dependencies
npm install

# Build frontend and start Express server on http://0.0.0.0:3000
npm run dev

# Build production bundle only
npm run build

# Start server (requires built dist/)
npm start
```

The app runs on **`http://localhost:3000`**.

---

## Project Structure

```text
.
├── server.js                  # Express API server, auth, RBAC & JSON persistence
├── package.json               # Root scripts and dependencies
├── vite.config.mjs            # Vite configuration targeting frontend/
├── data/
│   └── rentit-db.json         # Auto-generated local JSON database (seeded on boot)
├── docs/
│   └── screenshots/           # App screenshots used in this README
└── frontend/
    ├── index.html             # HTML entry point & Google Fonts
    ├── public/images/         # Static image assets
    └── src/
        ├── App.vue            # Workspace shell, sidebar nav, top bar & toasts
        ├── router.js          # Vue Router routes and auth guards
        ├── http-common.js     # Axios client with Bearer token header
        ├── styles/theme.css   # Crisp industrial light design system
        ├── utils/             # Currency/status formatting & toast store
        ├── views/             # DashboardView, NewOrderView, About, PlantListing
        └── components/
            ├── auth/          # Login view & reactive auth store
            ├── sales/         # OrderCreation wizard, CatalogQuery, QueryResult, OrderData
            └── allocations/   # OpenOrders, PODetailsModal, ExtensionModal, PaymentModal
```

---

## API Overview

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public | Authenticate and receive a Bearer session token |
| `POST` | `/api/auth/logout` | Auth | Revoke current session token |
| `GET` | `/api/dashboard` | Auth | Role-tailored KPIs, pending actions, fleet breakdown |
| `GET` | `/api/sales/plants` | Auth | Query available models by name and date range |
| `GET` | `/api/sales/plants/listing` | Auth | List all physical fleet units and current assignments |
| `POST` | `/api/sales/plants/dispatch/:id` | Clerk | Mark a fleet unit as `DISPATCHED` |
| `POST` | `/api/sales/plants/return/:id` | Clerk | Mark a fleet unit as `RETURNED` |
| `GET` | `/api/sales/orders` | Auth | List all orders (clerk) or own orders (site engineer) |
| `GET` | `/api/sales/orders/:id` | Owner / Clerk | Fetch full order details with reservation, extension, and invoice info |
| `POST` | `/api/sales/orders` | Auth | Create a new purchase order |
| `POST` / `DELETE` | `/api/sales/orders/:id/accept` | Clerk | Accept (`POST`) or reject (`DELETE`) a pending order |
| `POST` | `/api/sales/orders/:id/cancel` | Owner / Clerk | Cancel a pending order |
| `POST` | `/api/sales/orders/:id/extension` | Owner / Clerk | Request a rental end-date extension |
| `POST` / `DELETE` | `/api/sales/orders/:id/extension/accept\|reject` | Clerk | Approve or decline an extension request |
| `POST` | `/api/sales/orders/:id/invoice` | Clerk | Issue an invoice for a returned order |
| `POST` | `/api/sales/orders/:id/remittance` | Owner / Clerk | Record payment remittance and close an invoiced order |
