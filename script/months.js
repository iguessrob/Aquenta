// Pages open on the latest month that has bills, so a newly added month stays empty until staff choose it
(function () {
  const pick = (item, keys) => keys.map((key) => item?.[key]).find((value) => value !== undefined && value !== null);
  const PERIOD_ID = ['periodId', 'PeriodId', 'periodID', 'PeriodID'];

  function latestWithBills(periods, billings) {
    const billed = new Set((billings || []).map((bill) => Number(pick(bill, PERIOD_ID))));
    const newestFirst = [...(periods || [])].sort((a, b) =>
      new Date(pick(b, ['periodStart', 'PeriodStart'])) - new Date(pick(a, ['periodStart', 'PeriodStart'])));
    const period = newestFirst.find((item) => billed.has(Number(pick(item, PERIOD_ID)))) || newestFirst[0];
    return period ? Number(pick(period, PERIOD_ID)) || 0 : 0;
  }

  window.AquentaMonths = { latestWithBills };
})();
