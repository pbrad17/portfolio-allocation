// Has the advisor changed anything between two snapshots of the session?
//
// Live quotes rewrite prices on their own, and a refresh is not work anyone
// can lose, so a price is only a change when it is not the last live quote
// (which stays on record even if a later refresh fails).

const withoutPrices = work => JSON.stringify(
  [work.assumptions, work.customSecurities, work.accounts],
  (key, value) => (key === 'price' ? undefined : value)
);

export function hasUserChanges(before, after, quoteStatus) {
  if (withoutPrices(before) !== withoutPrices(after)) return true;
  return after.accounts.some((account, i) => account.holdings.some((h, j) => {
    const quote = quoteStatus[h.ticker?.toUpperCase().trim()];
    return h.price !== before.accounts[i].holdings[j].price
      && quote?.price !== h.price;
  }));
}
