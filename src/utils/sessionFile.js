// Is this parsed JSON a complete session? Returns what is wrong, or null.
// Checked before anything loads: a file that fails halfway through would put
// one client's name over another client's holdings.

const NUMERIC_FIELDS = ['quantity', 'price', 'costBasis', 'proposedChange'];

export function sessionProblem(data) {
  if (!data?.assumptions || !Array.isArray(data.accounts) || data.accounts.length === 0) {
    return 'it is not a session exported from this tool';
  }
  for (const account of data.accounts) {
    const name = account?.name || 'an unnamed account';
    if (!Array.isArray(account?.holdings)) return `${name} has no list of holdings`;
    for (const h of account.holdings) {
      if (!h || typeof h !== 'object') return `${name} has a damaged holding`;
      const bad = NUMERIC_FIELDS.find(field => h[field] != null && typeof h[field] !== 'number');
      if (bad) return `${h.ticker || 'a holding'} in ${name} has a ${bad} that is not a number`;
    }
  }
  return null;
}
