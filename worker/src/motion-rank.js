// Shared by island and managed land movement. A pick is synchronous. One
// scratch space serves all listeners, with no player records retained.
export function motionRank(capacity, front) {
  const order = new Uint16Array(capacity), near = new Uint16Array(front);
  const cost = new Float64Array(capacity), ids = new Float64Array(capacity);
  const compare = (a, b) => cost[a] - cost[b] || ids[a] - ids[b];

  // Rank up to the front limit by cost, then id. Past that limit the
  // rest can follow in any order. Avoid sorting an entire plaza per listener.
  function rank(n) {
    let low = 0, high = n - 1;
    while (n > front && low < high) {
      const pivot = order[low + high >> 1];
      let i = low, j = high;
      while (i <= j) {
        while (compare(order[i], pivot) < 0) i++;
        while (compare(order[j], pivot) > 0) j--;
        if (i > j) break;
        const swap = order[i];
        order[i++] = order[j];
        order[j--] = swap;
      }
      if (front <= j) high = j;
      else if (front >= i) low = i;
      else break;
    }
    const count = Math.min(n, front), first = near.subarray(0, count);
    first.set(order.subarray(0, count));
    order.set(first.sort(compare));
  }
  return { order, cost, ids, rank };
}
