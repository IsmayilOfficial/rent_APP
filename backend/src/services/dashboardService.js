const { isoOffsetDays, addDaysIso, diffIsoDays, computeDays } = require('../utils/dates');
const {
  isClerk,
  canAccessOrder,
  getMaintenanceLogsForItem,
  toOrderDTO,
} = require('./domainService');
const { buildBillingWorkspace } = require('./billingService');

function buildDashboardPayload(db, user, requestedDays) {
  const clerk = isClerk(user);
  const visibleOrders = db.purchaseOrders.filter((po) => canAccessOrder(user, po));

  const pendingApprovals = visibleOrders.filter((p) => p.status === 'PENDING');
  const pendingExtensions = visibleOrders.filter((p) => p.status === 'PENDING_EXTENSION');
  const activeOrders = visibleOrders.filter((p) => p.status === 'OPEN' || p.status === 'REJECT_EXTENSION');
  const invoicedOrders = visibleOrders.filter((p) => p.status === 'INVOICED');
  const closedOrders = visibleOrders.filter((p) => p.status === 'CLOSED');

  const readyToInvoice = activeOrders.filter((po) => {
    const items = po.reservationIds
      .map((rid) => db.reservations.find((r) => r.id === rid))
      .filter(Boolean)
      .map((r) => db.plantItems.find((i) => i.id === r.plantItemId))
      .filter(Boolean);
    return items.length > 0 && items.every((i) => i.location === 'RETURNED');
  });

  const totalUnits = db.plantItems.length;
  const dispatchedUnits = db.plantItems.filter((i) => i.location === 'DISPATCHED').length;
  const inStoreUnits = db.plantItems.filter((i) => i.location === 'IN_STORE').length;
  const returnedUnits = db.plantItems.filter((i) => i.location === 'RETURNED').length;
  const utilizationRate = totalUnits > 0 ? Math.round((dispatchedUnits / totalUnits) * 100) : 0;
  const availabilityRate = totalUnits > 0 ? Math.round((inStoreUnits / totalUnits) * 100) : 0;

  const activeValue = activeOrders.reduce((sum, po) => sum + po.total, 0);
  const pendingValue = [...pendingApprovals, ...pendingExtensions].reduce((sum, po) => sum + po.total, 0);
  const invoicedValue = invoicedOrders.reduce((sum, po) => sum + po.total, 0);
  const collectedValue = closedOrders.reduce((sum, po) => sum + po.total, 0);
  const totalPipelineValue = activeValue + pendingValue + invoicedValue;
  const activeSitesCount = new Set(activeOrders.map((po) => (po.siteAddress || '').trim()).filter(Boolean)).size;
  const totalSpend = visibleOrders
    .filter((po) => po.status !== 'CLOSED' || po.remittanceId)
    .reduce((sum, po) => sum + po.total, 0);

  const fleetBreakdown = db.plantEntries.map((entry) => {
    const items = db.plantItems.filter((i) => i.plantInfoId === entry.id);
    const total = items.length;
    const dispatched = items.filter((i) => i.location === 'DISPATCHED').length;
    const returned = items.filter((i) => i.location === 'RETURNED').length;
    const inStore = items.filter((i) => i.location === 'IN_STORE').length;
    return {
      id: entry.id,
      name: entry.name,
      category: entry.category || 'Equipment',
      description: entry.description,
      price: entry.price,
      total,
      inStore,
      dispatched,
      returned,
      utilizationPct: total > 0 ? Math.round((dispatched / total) * 100) : 0,
    };
  });

  const categoryMap = new Map();
  fleetBreakdown.forEach((entry) => {
    const cat = entry.category || 'Equipment';
    const current = categoryMap.get(cat) || {
      category: cat,
      total: 0,
      dispatched: 0,
      returned: 0,
      inStore: 0,
    };
    current.total += entry.total;
    current.dispatched += entry.dispatched;
    current.returned += entry.returned;
    current.inStore += entry.inStore;
    categoryMap.set(cat, current);
  });
  const categoryUtilization = Array.from(categoryMap.values()).map((c) => ({
    ...c,
    utilizationPct: c.total > 0 ? Math.round((c.dispatched / c.total) * 100) : 0,
  }));

  const statusOrder = ['PENDING', 'PENDING_EXTENSION', 'OPEN', 'REJECT_EXTENSION', 'INVOICED', 'CLOSED'];
  const totalOrdersCount = visibleOrders.length;
  const statusDistribution = statusOrder
    .map((code) => {
      const count = visibleOrders.filter((po) => po.status === code).length;
      return {
        status: code,
        count,
        pct: totalOrdersCount > 0 ? Math.round((count / totalOrdersCount) * 100) : 0,
      };
    })
    .filter((s) => s.count > 0);

  const todayIso = isoOffsetDays(0);
  const activeSchedule = [...activeOrders, ...pendingExtensions]
    .sort((a, b) => a.rentalPeriod.endDate.localeCompare(b.rentalPeriod.endDate))
    .slice(0, 6)
    .map((po) => {
      const totalDays = computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
      const startMs = new Date(`${po.rentalPeriod.startDate}T00:00:00Z`).getTime();
      const endMs = new Date(`${po.rentalPeriod.endDate}T00:00:00Z`).getTime();
      const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
      let progressPct = 0;
      if (endMs > startMs) {
        progressPct = Math.max(0, Math.min(100, Math.round(((todayMs - startMs) / (endMs - startMs)) * 100)));
      }
      const daysRemaining = Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));
      return {
        ...toOrderDTO(db, po, user, false),
        totalDays,
        progressPct,
        daysRemaining,
      };
    });

  const actionQueue = [];
  if (clerk) {
    pendingApprovals.forEach((po) => {
      actionQueue.push({ kind: 'APPROVAL', priority: 1, order: toOrderDTO(db, po, user, true) });
    });
    pendingExtensions.forEach((po) => {
      actionQueue.push({ kind: 'EXTENSION', priority: 2, order: toOrderDTO(db, po, user, true) });
    });
    readyToInvoice.forEach((po) => {
      actionQueue.push({ kind: 'INVOICE', priority: 3, order: toOrderDTO(db, po, user, true) });
    });
  } else {
    invoicedOrders.forEach((po) => {
      actionQueue.push({ kind: 'PAYMENT', priority: 1, order: toOrderDTO(db, po, user, true) });
    });
    activeOrders.forEach((po) => {
      actionQueue.push({ kind: 'EXTEND', priority: 2, order: toOrderDTO(db, po, user, true) });
    });
  }

  const conditionRank = { OUT_OF_SERVICE: 1, IN_MAINTENANCE: 2, NEEDS_INSPECTION: 3, SERVICEABLE: 4 };
  const openMaintenanceLogs = (db.maintenanceLogs || [])
    .filter((l) => l.status !== 'COMPLETED')
    .map((l) => {
      const unit = db.plantItems.find((i) => i.id === l.plantItemId);
      const entry = unit ? db.plantEntries.find((e) => e.id === unit.plantInfoId) : null;
      return {
        id: l.id,
        unitId: l.plantItemId,
        serialNumber: unit ? unit.serialNumber : 'Unit',
        plantName: entry ? entry.name : 'Equipment',
        location: unit ? unit.location : 'IN_STORE',
        equipmentCondition: unit ? unit.equipmentCondition : l.conditionAfter,
        type: l.type,
        title: l.title,
        status: l.status,
        conditionAfter: l.conditionAfter,
        performedAt: l.performedAt,
        blockStartDate: l.blockStartDate || '',
        blockEndDate: l.blockEndDate || '',
        technician: clerk ? (l.technician || '') : '',
        flaggedCount: Array.isArray(l.checklist) ? l.checklist.filter((c) => c.result === 'FLAG').length : 0,
      };
    })
    .sort((a, b) => (conditionRank[a.equipmentCondition] || 9) - (conditionRank[b.equipmentCondition] || 9));

  const inMaintenanceCount = db.plantItems.filter((i) => i.equipmentCondition === 'IN_MAINTENANCE').length;
  const needsInspectionCount = db.plantItems.filter((i) => i.equipmentCondition === 'NEEDS_INSPECTION').length;
  const outOfServiceCount = db.plantItems.filter((i) => i.equipmentCondition === 'OUT_OF_SERVICE').length;
  const loggedUnitIds = new Set(openMaintenanceLogs.map((l) => l.unitId));
  const unloggedAttentionCount = db.plantItems.filter(
    (i) => i.equipmentCondition !== 'SERVICEABLE' && !loggedUnitIds.has(i.id)
  ).length;
  const criticalAlertsCount = openMaintenanceLogs.length + unloggedAttentionCount;
  const criticalFlaggedChecks = openMaintenanceLogs.reduce((sum, l) => sum + (l.flaggedCount || 0), 0);

  const maintenanceAlerts = {
    openCount: openMaintenanceLogs.length,
    criticalCount: criticalAlertsCount,
    flaggedChecksCount: criticalFlaggedChecks,
    inMaintenanceCount,
    needsInspectionCount,
    outOfServiceCount,
    scheduledBlockoutsCount: openMaintenanceLogs.filter((l) => l.blockStartDate && l.blockEndDate).length,
    items: openMaintenanceLogs,
  };

  const trendDays = [7, 14, 30].includes(requestedDays) ? requestedDays : 14;
  const labelFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const deadlineWindowDays = 7;
  const deadlineCutoffIso = addDaysIso(todayIso, deadlineWindowDays);
  const recentCheckCutoffIso = addDaysIso(todayIso, -7);
  const deadlineMap = new Map();

  const registerDeadline = (unit, dueDate, kind, label) => {
    if (!unit || !dueDate || dueDate > deadlineCutoffIso) return;
    const clampedDue = dueDate < todayIso ? todayIso : dueDate;
    const key = `${unit.id}:${kind}:${clampedDue}`;
    if (deadlineMap.has(key)) return;
    const entry = db.plantEntries.find((e) => e.id === unit.plantInfoId);
    deadlineMap.set(key, {
      unitId: unit.id,
      serialNumber: unit.serialNumber,
      plantName: entry ? entry.name : 'Equipment',
      equipmentCondition: unit.equipmentCondition,
      dueDate: clampedDue,
      daysUntil: Math.max(0, diffIsoDays(todayIso, clampedDue)),
      kind,
      label,
    });
  };

  db.plantItems.forEach((unit) => {
    const logs = getMaintenanceLogsForItem(db, unit.id);
    const hasOpenHold = logs.some(
      (l) => l.status !== 'COMPLETED' && (l.type === 'INSPECTION' || l.type === 'DAMAGE_REPORT' || l.conditionAfter === 'NEEDS_INSPECTION')
    );
    if (unit.equipmentCondition === 'NEEDS_INSPECTION' || unit.equipmentCondition === 'OUT_OF_SERVICE' || hasOpenHold) {
      registerDeadline(
        unit,
        todayIso,
        'HOLD',
        unit.equipmentCondition === 'OUT_OF_SERVICE' ? 'Out-of-service review' : 'Post-hire hold check'
      );
    }
    logs.forEach((l) => {
      if (l.status !== 'COMPLETED' && l.blockEndDate && l.blockEndDate >= todayIso && l.blockEndDate <= deadlineCutoffIso) {
        registerDeadline(unit, l.blockEndDate, 'SERVICE_SIGNOFF', 'Service bay sign-off');
      }
    });
  });

  db.purchaseOrders.forEach((po) => {
    const start = po.rentalPeriod && po.rentalPeriod.startDate;
    const end = po.rentalPeriod && po.rentalPeriod.endDate;
    const unitIds = (po.reservationIds || [])
      .map((rid) => db.reservations.find((r) => r.id === rid))
      .filter(Boolean)
      .map((r) => r.plantItemId);

    if ((po.status === 'PENDING' || po.status === 'OPEN') && start && start > todayIso && start <= deadlineCutoffIso) {
      unitIds.forEach((uid) => {
        const unit = db.plantItems.find((i) => i.id === uid);
        if (!unit) return;
        const recentPass = getMaintenanceLogsForItem(db, uid).some(
          (l) => l.status === 'COMPLETED' && l.conditionAfter === 'SERVICEABLE' && (l.performedAt || '') >= recentCheckCutoffIso
        );
        if (!recentPass) {
          registerDeadline(unit, start, 'PRE_DISPATCH', 'Pre-dispatch safety check');
        }
      });
    }

    if ((po.status === 'OPEN' || po.status === 'PENDING_EXTENSION' || po.status === 'REJECT_EXTENSION') && end && end >= todayIso && end <= deadlineCutoffIso) {
      unitIds.forEach((uid) => {
        const unit = db.plantItems.find((i) => i.id === uid);
        if (unit && unit.location === 'DISPATCHED') {
          registerDeadline(unit, end, 'POST_HIRE', 'Post-hire return inspection');
        }
      });
    }
  });

  const upcomingDeadlineItems = Array.from(deadlineMap.values()).sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return String(a.serialNumber).localeCompare(String(b.serialNumber));
  });

  const deadlineSeries = [];
  for (let d = 0; d <= deadlineWindowDays; d += 1) {
    const dayIso = addDaysIso(todayIso, d);
    const matching = upcomingDeadlineItems.filter((item) => item.dueDate === dayIso);
    deadlineSeries.push({
      date: dayIso,
      label: d === 0 ? 'Today' : labelFormatter.format(new Date(`${dayIso}T00:00:00Z`)),
      count: matching.length,
      detail: matching.map((m) => m.serialNumber).join(', '),
    });
  }

  const inspectionDeadlines = {
    windowDays: deadlineWindowDays,
    totalCount: upcomingDeadlineItems.length,
    dueTodayCount: upcomingDeadlineItems.filter((d) => d.daysUntil === 0).length,
    dueSoonCount: upcomingDeadlineItems.filter((d) => d.daysUntil <= 2).length,
    nextDeadline: upcomingDeadlineItems[0] || null,
    items: upcomingDeadlineItems,
    series: deadlineSeries,
  };

  const trendSeries = [];
  for (let i = trendDays - 1; i >= 0; i -= 1) {
    const dayIso = addDaysIso(todayIso, -i);
    const label = labelFormatter.format(new Date(`${dayIso}T00:00:00Z`));
    const isToday = i === 0;

    const activeFleetOnDay = db.purchaseOrders.filter((po) => {
      if (po.status === 'PENDING') return false;
      const start = po.rentalPeriod && po.rentalPeriod.startDate;
      const end = po.rentalPeriod && po.rentalPeriod.endDate;
      return start && end && start <= dayIso && dayIso <= end;
    });

    const activeUserOnDay = visibleOrders.filter((po) => {
      if (po.status === 'PENDING') return false;
      const start = po.rentalPeriod && po.rentalPeriod.startDate;
      const end = po.rentalPeriod && po.rentalPeriod.endDate;
      return start && end && start <= dayIso && dayIso <= end;
    });

    const fleetUnitsOnDay = activeFleetOnDay.reduce(
      (sum, po) => sum + (po.reservationIds && po.reservationIds.length > 0 ? po.reservationIds.length : 1),
      0
    );

    const utilizationOnDay = isToday
      ? utilizationRate
      : totalUnits > 0
        ? Math.min(100, Math.round((fleetUnitsOnDay / totalUnits) * 100))
        : 0;

    const activeRentalsOnDay = isToday ? activeOrders.length : activeUserOnDay.length;
    const activeValueOnDay = isToday
      ? activeValue
      : activeUserOnDay.reduce((sum, po) => sum + po.total, 0);

    const pendingOnDay = isToday
      ? pendingApprovals.length + pendingExtensions.length
      : visibleOrders.filter((po) => {
          if (po.status === 'PENDING') return (po.createdAt || '') <= dayIso;
          if (po.status === 'PENDING_EXTENSION') {
            const ext = db.extensions.find((e) => e.id === po.extensionId);
            return Boolean(ext && ext.requestedAt && ext.requestedAt <= dayIso);
          }
          const start = po.rentalPeriod && po.rentalPeriod.startDate;
          return po.createdAt && start && po.createdAt <= dayIso && dayIso < start;
        }).length;

    const collectedOnDay = db.remittances
      .filter((rem) => {
        if (!rem.paidAt || rem.paidAt > dayIso) return false;
        if (clerk) return true;
        return visibleOrders.some((po) => po.id === rem.poId);
      })
      .reduce((sum, rem) => sum + (rem.amount || 0), 0);

    const awaitingOnDay = isToday
      ? invoicedValue
      : db.invoices
          .filter((inv) => {
            if (!inv.issuedAt || inv.issuedAt > dayIso) return false;
            const orderMatch = visibleOrders.some((po) => po.id === inv.poId);
            if (!orderMatch) return false;
            const rem = db.remittances.find((r) => r.poId === inv.poId);
            if (rem && rem.paidAt && rem.paidAt <= dayIso) return false;
            return true;
          })
          .reduce((sum, inv) => sum + (inv.total || 0), 0);

    const maintenanceAlertsOnDay = isToday
      ? criticalAlertsCount
      : (db.maintenanceLogs || []).filter((l) => {
          const openedAt = l.createdAt || l.performedAt || '';
          if (!openedAt || openedAt > dayIso) return false;
          if (l.status === 'COMPLETED' && l.resolvedAt && l.resolvedAt <= dayIso) return false;
          if (l.status === 'COMPLETED' && !l.resolvedAt && (l.performedAt || '') <= dayIso) return false;
          return true;
        }).length;

    trendSeries.push({
      date: dayIso,
      label,
      utilizationRate: utilizationOnDay,
      activeRentals: activeRentalsOnDay,
      activeValue: activeValueOnDay,
      pendingApprovals: pendingOnDay,
      collectedRevenue: collectedOnDay,
      awaitingPayment: awaitingOnDay,
      maintenanceAlerts: maintenanceAlertsOnDay,
    });
  }

  const firstPoint = trendSeries[0] || {};
  const lastPoint = trendSeries[trendSeries.length - 1] || {};
  const trendDeltas = {
    utilizationRate: (lastPoint.utilizationRate || 0) - (firstPoint.utilizationRate || 0),
    activeRentals: (lastPoint.activeRentals || 0) - (firstPoint.activeRentals || 0),
    pendingApprovals: (lastPoint.pendingApprovals || 0) - (firstPoint.pendingApprovals || 0),
    collectedRevenue: (lastPoint.collectedRevenue || 0) - (firstPoint.collectedRevenue || 0),
    awaitingPayment: (lastPoint.awaitingPayment || 0) - (firstPoint.awaitingPayment || 0),
    maintenanceAlerts: (lastPoint.maintenanceAlerts || 0) - (firstPoint.maintenanceAlerts || 0),
  };

  const recentOrders = [...visibleOrders]
    .sort((a, b) => b.id - a.id)
    .slice(0, 6)
    .map((po) => toOrderDTO(db, po, user, false));

  const billingWorkspace = buildBillingWorkspace(db, user, {});
  const billingSnapshot = {
    summary: billingWorkspace.summary,
    invoices: billingWorkspace.invoices.slice(0, 4),
    readyOrdersCount: billingWorkspace.readyOrders.length,
  };

  return {
    role: clerk ? 'CLERK' : 'SITE_ENGINEER',
    metrics: clerk
      ? {
          pendingCount: pendingApprovals.length + pendingExtensions.length,
          pendingOrders: pendingApprovals.length,
          pendingExtensions: pendingExtensions.length,
          pendingValue,
          activeRentals: activeOrders.length,
          activeSitesCount,
          readyToInvoice: readyToInvoice.length,
          dispatchedUnits,
          inStoreUnits,
          returnedUnits,
          totalUnits,
          utilizationRate,
          availabilityRate,
          activeValue,
          invoicedValue,
          collectedValue,
          totalPipelineValue,
          totalOrdersCount,
          maintenanceAlertsCount: criticalAlertsCount,
          criticalFlaggedChecks,
          inMaintenanceCount,
          needsInspectionCount,
          outOfServiceCount,
          upcomingInspectionsCount: inspectionDeadlines.totalCount,
          dueTodayInspectionsCount: inspectionDeadlines.dueTodayCount,
        }
      : {
          pendingRequests: pendingApprovals.length,
          pendingCount: pendingApprovals.length + pendingExtensions.length,
          activeRentals: activeOrders.length,
          activeSitesCount,
          openExtensions: pendingExtensions.length,
          awaitingPayment: invoicedOrders.length,
          invoicedValue,
          totalSpend,
          availableEquipment: inStoreUnits,
          dispatchedUnits,
          returnedUnits,
          utilizationRate,
          availabilityRate,
          totalUnits,
          totalOrdersCount,
          maintenanceAlertsCount: criticalAlertsCount,
          criticalFlaggedChecks,
          inMaintenanceCount,
          needsInspectionCount,
          outOfServiceCount,
          upcomingInspectionsCount: inspectionDeadlines.totalCount,
          dueTodayInspectionsCount: inspectionDeadlines.dueTodayCount,
        },
    trends: {
      days: trendDays,
      series: trendSeries,
      deltas: trendDeltas,
    },
    actionQueue,
    maintenanceAlerts,
    inspectionDeadlines,
    billingSnapshot,
    fleetBreakdown,
    categoryUtilization,
    statusDistribution,
    activeSchedule,
    recentOrders,
  };
}

module.exports = { buildDashboardPayload };
