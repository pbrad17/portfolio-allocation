/** The order with `key` moved to where `toKey` is; the ones between shift over. */
export function moveKey(order, key, toKey) {
  const next = order.filter(k => k !== key);
  next.splice(order.indexOf(toKey), 0, key);
  return next;
}
