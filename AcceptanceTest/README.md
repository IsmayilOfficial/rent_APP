# RentIt Acceptance Test Suite

End-to-end acceptance tests powered by **CucumberJS** and **Playwright**.

## Running the Suite

From `/AcceptanceTest`:

```bash
npm test
```

From the repository root:

```bash
npm run test:acceptance
```

Run a single feature file:

```bash
./node_modules/.bin/cucumber-js features/06_maintenance_inspections.feature
```

By default, each scenario boots an isolated RentIt server instance against a fresh temporary JSON database so tests are deterministic and never mutate development data. Set `RENTIT_URL=http://127.0.0.1:3000` to target an external running instance instead.

## Coverage

- **01_auth_and_session.feature**: Sign in (`clerk1` / `site-engineer`), invalid credential handling, role-scoped sidebar links, session persistence across page refresh, and sign out.
- **02_overview_dashboard.feature**: 6 KPI cards with Recharts trend/forecast charts, `7D`/`14D`/`30D` range selector, KPI drill-downs (`Critical maintenance alerts`, `Inspection deadlines`), pending action queue, and engineer data masking.
- **03_order_lifecycle.feature**: Equipment availability search, PO creation wizard, clerk approval/rejection, extension request/approval/rejection, invoicing, and payment remittance.
- **04_fleet_dispatch_return.feature**: Fleet location & condition filters, dispatching and returning serviceable units, and blocking dispatch for `In maintenance` units.
- **05_fleet_schedule.feature**: Interactive fleet booking calendar (`14D`/`28D`), rental bars, maintenance blockouts, daily utilization load, category/status filters, bar detail modals, and click-to-book prefill.
- **06_maintenance_inspections.feature**: Maintenance timeline filtering, logging inspection records with flagged checks and schedule blockouts, resolving holds back to serviceable, printable summary sheet, and read-only enforcement for Site Engineers.
