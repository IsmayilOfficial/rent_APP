const { isoOffsetDays, addDaysIso, computeDays, isValidIsoDate, datesOverlap } = require('../utils/dates');
const { isClerk, canAccessOrder } = require('./domainService');

function buildSchedulePayload(db, user, query = {}) {
  const requestedDays = parseInt(query.days, 10);
  const windowDays = requestedDays === 14 ? 14 : 28;
  const todayIso = isoOffsetDays(0);

  const startIso = isValidIsoDate(query.start) ? query.start : isoOffsetDays(-3);
  const endIso = addDaysIso(startIso, windowDays - 1);

  const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'UTC' });
  const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
  const weekdayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

  const dates = [];
  for (let i = 0; i < windowDays; i += 1) {
    const iso = addDaysIso(startIso, i);
    const dt = new Date(`${iso}T00:00:00Z`);
    const dow = dt.getUTCDay();
    dates.push({
      iso,
      dayNum: dayFmt.format(dt),
      monthShort: monthFmt.format(dt),
      weekday: weekdayFmt.format(dt),
      isWeekend: dow === 0 || dow === 6,
      isToday: iso === todayIso,
      isMonthStart: dt.getUTCDate() === 1 || i === 0,
    });
  }

  const clerk = isClerk(user);

  const units = db.plantItems.map((item) => {
    const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
    const itemResIds = new Set(db.reservations.filter((r) => r.plantItemId === item.id).map((r) => r.id));

    const bookings = db.purchaseOrders
      .filter((po) => po.reservationIds.some((rid) => itemResIds.has(rid)))
      .filter((po) => datesOverlap(po.rentalPeriod.startDate, po.rentalPeriod.endDate, startIso, endIso))
      .map((po) => {
        const canView = canAccessOrder(user, po);
        const days = computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
        if (!canView) {
          return {
            id: po.id,
            restricted: true,
            status: 'RESERVED',
            startDate: po.rentalPeriod.startDate,
            endDate: po.rentalPeriod.endDate,
            days,
            label: 'Reserved',
            customerReference: '',
            siteAddress: '',
            total: null,
          };
        }
        return {
          id: po.id,
          restricted: false,
          status: po.status,
          startDate: po.rentalPeriod.startDate,
          endDate: po.rentalPeriod.endDate,
          days,
          label: `PO-${po.id}`,
          customerReference: po.customerReference || po.createdby,
          siteAddress: po.siteAddress || '',
          total: po.total,
          createdby: po.createdby,
          hasExtension: Boolean(po.extensionId),
        };
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const maintenanceBlocks = (db.maintenanceLogs || [])
      .filter(
        (l) =>
          l.plantItemId === item.id &&
          l.status !== 'COMPLETED' &&
          l.blockStartDate &&
          l.blockEndDate &&
          datesOverlap(l.blockStartDate, l.blockEndDate, startIso, endIso)
      )
      .map((l) => ({
        id: l.id,
        kind: 'MAINTENANCE',
        unitId: item.id,
        restricted: false,
        status: 'MAINTENANCE',
        conditionAfter: l.conditionAfter,
        logStatus: l.status,
        type: l.type,
        title: l.title,
        startDate: l.blockStartDate,
        endDate: l.blockEndDate,
        days: computeDays(l.blockStartDate, l.blockEndDate),
        label: l.type === 'PREVENTIVE_SERVICE' ? 'Service' : l.type === 'REPAIR' ? 'Repair' : 'Maintenance',
        customerReference: l.title,
        siteAddress: clerk && l.technician ? `Tech: ${l.technician}` : '',
        total: clerk && typeof l.cost === 'number' && l.cost > 0 ? l.cost : null,
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    return {
      id: item.id,
      serialNumber: item.serialNumber,
      equipmentCondition: item.equipmentCondition,
      location: item.location,
      meterHours: typeof item.meterHours === 'number' ? item.meterHours : 0,
      plantInfo: entry
        ? {
            id: entry.id,
            name: entry.name,
            category: entry.category || 'Equipment',
            description: entry.description,
            price: entry.price,
          }
        : null,
      bookings,
      maintenanceBlocks,
    };
  });

  units.sort((a, b) => {
    const catA = (a.plantInfo && a.plantInfo.category) || '';
    const catB = (b.plantInfo && b.plantInfo.category) || '';
    if (catA !== catB) return catA.localeCompare(catB);
    const nameA = (a.plantInfo && a.plantInfo.name) || '';
    const nameB = (b.plantInfo && b.plantInfo.name) || '';
    if (nameA !== nameB) return nameA.localeCompare(nameB);
    return a.serialNumber.localeCompare(b.serialNumber);
  });

  const totalUnits = units.length;
  const capacityUnitDays = totalUnits * windowDays;
  let bookedUnitDays = 0;
  let maintenanceUnitDays = 0;
  let peakDailyBooked = 0;
  const dailyUtilization = dates.map((d) => {
    const booked = units.filter((u) =>
      u.bookings.some((b) => b.startDate <= d.iso && d.iso <= b.endDate)
    ).length;
    const maintenance = units.filter((u) =>
      u.maintenanceBlocks.some((m) => m.startDate <= d.iso && d.iso <= m.endDate)
    ).length;
    bookedUnitDays += booked;
    maintenanceUnitDays += maintenance;
    if (booked > peakDailyBooked) peakDailyBooked = booked;
    return {
      date: d.iso,
      booked,
      maintenance,
      total: totalUnits,
      pct: totalUnits > 0 ? Math.round((booked / totalUnits) * 100) : 0,
    };
  });

  const uniqueVisibleBookings = new Map();
  let maintenanceBlockCount = 0;
  units.forEach((u) => {
    u.bookings.forEach((b) => {
      if (clerk || !b.restricted) {
        uniqueVisibleBookings.set(b.id, b);
      }
    });
    maintenanceBlockCount += u.maintenanceBlocks.length;
  });
  const bookingList = Array.from(uniqueVisibleBookings.values());
  const activeBookingsCount = bookingList.filter((b) => b.status === 'OPEN' || b.status === 'PENDING_EXTENSION').length;
  const pendingBookingsCount = bookingList.filter((b) => b.status === 'PENDING' || b.status === 'PENDING_EXTENSION').length;

  return {
    startDate: startIso,
    endDate: endIso,
    today: todayIso,
    days: windowDays,
    dates,
    units,
    dailyUtilization,
    summary: {
      totalUnits,
      bookedUnitDays,
      maintenanceUnitDays,
      maintenanceBlockCount,
      capacityUnitDays,
      windowUtilizationPct: capacityUnitDays > 0 ? Math.round((bookedUnitDays / capacityUnitDays) * 100) : 0,
      peakDailyBooked,
      peakDailyUtilizationPct: totalUnits > 0 ? Math.round((peakDailyBooked / totalUnits) * 100) : 0,
      activeBookingsCount,
      pendingBookingsCount,
      totalBookingsCount: bookingList.length,
    },
  };
}

module.exports = { buildSchedulePayload };
