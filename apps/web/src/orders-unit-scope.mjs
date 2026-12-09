export function ordersForUnit(records = [], unitId = '') {
  return records.filter(record => record && (!unitId || record.unidadeId === unitId));
}
