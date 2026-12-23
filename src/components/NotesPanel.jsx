import { useAppContext } from '../AppContext';
import { getPostValue } from '../utils/calculations';
import { formatCurrency } from '../utils/formatting';
import NoteField from './NoteField';

const TH = 'px-3 py-1.5 font-medium text-text-primary/90 text-left';

/** Every note in the session, wherever it was typed. */
export default function NotesPanel() {
  const { accounts } = useAppContext();
  const rows = accounts.flatMap(a => a.holdings.filter(h => h.note).map(h => ({ account: a, h })));

  return (
    <div className="space-y-4 max-w-6xl">
      <div>
        <h2 className="text-xl font-bold text-accent">Notes</h2>
        <p className="text-xs text-text-primary/50 mt-1">
          Only notes marked Show in PDF reach the client's report. All of them are saved in the session file, so anyone you send that file to can read them.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-text-primary/60">
          No notes yet. Use the note button beside any holding on the Accounts tab, or the Set Aside table on the Summary.
        </p>
      ) : (
        <div className="bg-dark-bg rounded-lg border border-border shadow-[var(--panel-shadow)] overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-header-bg text-xs">
                <th className={TH}>Ticker</th>
                <th className={TH}>Security</th>
                <th className={TH}>Account</th>
                <th className={`${TH} text-right`}>Post Value</th>
                <th className={TH}>Status</th>
                <th className={`${TH} w-[40%]`}>Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ account, h }) => (
                <tr key={h.id} className="border-b border-border-light last:border-0 align-top">
                  <td className="px-3 py-1.5 font-medium">{h.ticker}</td>
                  <td className="px-3 py-1.5">{h.securityName}</td>
                  <td className="px-3 py-1.5 text-text-primary/70">{account.name}</td>
                  <td className="px-3 py-1.5 text-right">{formatCurrency(getPostValue(h))}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {h.proposedChange !== 0 && (
                      <div className={h.proposedChange > 0 ? 'text-positive' : 'text-negative'}>
                        {h.proposedChange > 0 ? 'Buy' : 'Sell'} {formatCurrency(Math.abs(h.proposedChange))}
                      </div>
                    )}
                    {h.excluded && <div className="text-steel-blue">Set Aside</div>}
                  </td>
                  <td className="px-3 py-1.5">
                    <NoteField accountId={account.id} holdingId={h.id} label={h.ticker || h.securityName} note={h.note} inPdf={h.noteInPdf} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
