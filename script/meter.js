// Water used on a bill, also when the meter was replaced during the month
(function () {
  const pick = (bill, name) => bill?.[name] ?? bill?.[name[0].toUpperCase() + name.slice(1)];

  function usage(bill) {
    const saved = pick(bill, 'consumption');
    const value = saved ?? Number(pick(bill, 'currentReading') || 0) - Number(pick(bill, 'prevReading') || 0);
    return Math.max(0, Number(value) || 0);
  }

  // Empty text when the meter was not replaced
  function note(bill) {
    const final = pick(bill, 'oldMeterFinal');
    const start = pick(bill, 'newMeterStart');
    if (final === undefined || final === null || start === undefined || start === null) return '';
    return `Meter replaced: old meter ended at ${Number(final)}, new meter started at ${Number(start)}`;
  }

  function noteHtml(bill) {
    const text = note(bill);
    return text ? `<small class="meter-note">${text}</small>` : '';
  }

  window.AquentaMeter = { usage, note, noteHtml };
})();
