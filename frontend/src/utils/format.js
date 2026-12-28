export function formatCurrency(value) {
  const num = Number(value)
  if (Number.isNaN(num)) return '€0'
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2
  }).format(num)
}

const STATUS_LABELS = {
  PENDING: 'Pending approval',
  OPEN: 'Open',
  PENDING_EXTENSION: 'Extension pending',
  REJECT_EXTENSION: 'Extension declined',
  INVOICED: 'Invoiced',
  CLOSED: 'Closed',
  REJECTED: 'Rejected',
  IN_STORE: 'In store',
  DISPATCHED: 'Dispatched',
  RETURNED: 'Returned',
  SERVICEABLE: 'Serviceable',
  NEEDS_INSPECTION: 'Needs inspection',
  IN_MAINTENANCE: 'In maintenance',
  OUT_OF_SERVICE: 'Out of service',
  MAINTENANCE: 'Maintenance',
  INSPECTION: 'Inspection',
  PREVENTIVE_SERVICE: 'Preventive service',
  REPAIR: 'Repair',
  DAMAGE_REPORT: 'Damage report',
  SCHEDULED: 'Scheduled',
  PAID: 'Paid',
  UNPAID: 'Awaiting payment',
  OVERDUE: 'Overdue',
  VOID: 'Void',
  HIRE: 'Equipment hire',
  DELIVERY: 'Delivery & haulage',
  FUEL_CLEANING: 'Fuel & cleaning',
  DAMAGE: 'Damage / repair',
  DISCOUNT: 'Credit / discount',
  OTHER: 'Other charge',
  RESERVED: 'Reserved',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  INACTIVE: 'Inactive',
  PLANNED: 'Planned',
  COMPLETED: 'Completed'
}

export const CUSTOMER_STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ON_HOLD', label: 'On hold' },
  { value: 'INACTIVE', label: 'Inactive' }
]

export const SITE_STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PLANNED', label: 'Planned' },
  { value: 'ON_HOLD', label: 'On hold' },
  { value: 'COMPLETED', label: 'Completed' }
]

export const INVOICE_LINE_CATEGORIES = [
  { value: 'HIRE', label: 'Equipment hire' },
  { value: 'DELIVERY', label: 'Delivery & haulage' },
  { value: 'FUEL_CLEANING', label: 'Fuel & cleaning' },
  { value: 'DAMAGE', label: 'Damage / repair' },
  { value: 'DISCOUNT', label: 'Credit / discount' },
  { value: 'OTHER', label: 'Other charge' }
]

export function statusLabel(code) {
  if (!code) return 'Unknown'
  return STATUS_LABELS[code] || code
}

export function statusClass(code) {
  if (!code) return 'status-text'
  return `status-text status-${String(code).toLowerCase()}`
}

export function computeDays(startDate, endDate) {
  if (!startDate || !endDate) return 0
  const start = new Date(startDate)
  const end = new Date(endDate)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  return diff > 0 ? diff : 1
}

export function todayIsoOffset(days = 0) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
