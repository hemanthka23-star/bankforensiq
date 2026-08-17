import { useState } from 'react'

/**
 * RiskCard
 * Props:
 *   riskScore          number   0-100
 *   riskLevel          string   'Low' | 'Medium' | 'High' | 'Critical'
 *   flaggedCount       number
 *   totalCount         number
 *   flaggedTransactions array  — each tx has the fields below:
 *     tx.date, tx.time, tx.merchant, tx.mode, tx.debit_credit, tx.amount,
 *     tx.final_risk_score, tx.risk_category,
 *     tx.combined_reason, tx.reasons[], tx.flags[], tx.fraud_type_predicted, tx.dominant_signal
 */
export default function RiskCard({ riskScore, riskLevel, flaggedCount, totalCount, flaggedTransactions = [] }) {
  const [expandedRow, setExpandedRow] = useState(null)

  const levelColor = {
    Low: 'var(--teal)',
    Medium: 'var(--amber)',
    High: '#ef4444',
    Critical: '#ef4444',
  }[riskLevel] ?? 'var(--muted)'

  const levelBg = {
    Low: 'rgba(0,212,170,0.12)',
    Medium: 'rgba(245,158,11,0.12)',
    High: 'rgba(239,68,68,0.12)',
    Critical: 'rgba(239,68,68,0.12)',
  }[riskLevel] ?? 'rgba(107,130,168,0.1)'

  const levelBorder = {
    Low: 'rgba(0,212,170,0.25)',
    Medium: 'rgba(245,158,11,0.3)',
    High: 'rgba(239,68,68,0.25)',
    Critical: 'rgba(239,68,68,0.25)',
  }[riskLevel] ?? 'var(--border)'

  const fillPct = Math.min(100, Math.max(0, riskScore))

  // Gradient colour for bar
  const barColor =
    riskScore < 33 ? 'var(--teal)' :
      riskScore < 66 ? 'var(--amber)' :
        '#ef4444'

  // Score badge color — rule-point scale: CRITICAL >=60, HIGH 40-59
  function scoreBadgeColor(score) {
    if (score >= 60) return { color: '#ef4444', bg: 'rgba(239,68,68,0.15)', border: 'rgba(239,68,68,0.35)' }
    if (score >= 40) return { color: '#f97316', bg: 'rgba(249,115,22,0.15)', border: 'rgba(249,115,22,0.35)' }
    return { color: '#eab308', bg: 'rgba(234,179,8,0.15)', border: 'rgba(234,179,8,0.35)' }
  }

  // Category badge colors
  function categoryColor(cat) {
    if (!cat) return '#6b82a8'
    const c = cat.toLowerCase()
    if (c === 'critical') return '#ef4444'
    if (c === 'very high') return '#f97316'
    if (c === 'high') return '#eab308'
    return '#6b82a8'
  }

  // Only show severe rows — Display Rule 5
  const severe = flaggedTransactions.filter(tx => {
    const cat = (tx.risk_category ?? '').toLowerCase()
    return cat === 'high' || cat === 'very high' || cat === 'critical'
  })

  return (
    <div className="flex flex-col gap-5">
      {/* ── Score Header ── */}
      <div className="card p-6 flex flex-col gap-4">
        <p className="section-label" style={{ marginBottom: 0 }}>Risk Analysis</p>

        <div className="flex items-end gap-4">
          <p
            style={{
              fontFamily: 'Syne, sans-serif',
              fontSize: '4rem',
              fontWeight: 800,
              lineHeight: 1,
              color: levelColor,
              letterSpacing: '-0.03em',
            }}
          >
            {riskScore.toFixed(1)}
          </p>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.2rem', color: 'var(--muted)', marginBottom: 6 }}>
            / 100
          </span>
        </div>

        {/* Risk level badge */}
        <span
          className="inline-flex items-center gap-1.5 w-fit rounded px-3 py-1 text-xs font-semibold uppercase tracking-wider"
          style={{ fontFamily: 'JetBrains Mono, monospace', background: levelBg, border: `1px solid ${levelBorder}`, color: levelColor }}
        >
          ⚠ {riskLevel} Risk
        </span>

        {/* Score bar */}
        <div className="rounded-full overflow-hidden" style={{ height: 6, background: 'rgba(255,255,255,0.08)' }}>
          <div
            className="h-full rounded-full transition-all duration-1000"
            style={{ width: `${fillPct}%`, background: `linear-gradient(to right, var(--teal), ${barColor})` }}
          />
        </div>

        {/* Flagged count */}
        <div
          className="flex justify-between items-center rounded-lg px-4 py-3 text-sm"
          style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)' }}
        >
          <span style={{ color: 'var(--muted)' }}>Flagged Transactions</span>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#ef4444', fontWeight: 600 }}>
            {flaggedCount} / {totalCount}
          </span>
        </div>
      </div>

      {/* ── Flagged Transactions Table ── */}
      {severe.length > 0 && (
        <div className="card overflow-hidden">
          <div
            className="px-5 py-3.5 flex items-center justify-between"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <p style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.74rem', color: 'var(--teal)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Flagged Transactions
            </p>
            <span className="chip chip-red">{severe.length} flagged</span>
          </div>

          <div style={{ overflowX: 'auto', maxHeight: 520, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Merchant / Narration</th>
                  <th>Amount</th>
                  <th>Score</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                {severe.map((tx, i) => {
                  const score = tx.final_risk_score ?? tx.riskPoints ?? 0
                  const sc = scoreBadgeColor(score)
                  const catCol = categoryColor(tx.risk_category)
                  const isOpen = expandedRow === i
                  const hasDetail = tx.combined_reason || (tx.reasons && tx.reasons.length > 0)

                  return (
                    <>
                      {/* ── Main data row ── */}
                      <tr
                        key={`row-${i}`}
                        onClick={() => hasDetail && setExpandedRow(isOpen ? null : i)}
                        style={{ cursor: hasDetail ? 'pointer' : 'default', transition: 'background 0.15s' }}
                      >
                        {/* Date + time */}
                        <td style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                          <span>{tx.date ?? '—'}</span>
                          {tx.time && (
                            <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--muted)', opacity: 0.7 }}>
                              {tx.time}
                            </span>
                          )}
                        </td>

                        {/* Merchant / narration */}
                        <td style={{ maxWidth: 180 }}>
                          <span style={{ fontWeight: 500 }}>{tx.merchant || '—'}</span>
                          {tx.fraud_type_predicted && (
                            <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--muted)', opacity: 0.75 }}>
                              {tx.fraud_type_predicted}
                            </span>
                          )}
                        </td>
                        {/* Amount */}
                        <td style={{ color: (tx.debit_credit ?? '').toUpperCase() === 'DEBIT' ? '#ef4444' : 'var(--teal)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {(tx.debit_credit ?? '').toUpperCase() === 'DEBIT' ? '−' : '+'}
                          ₹{Number(tx.amount ?? 0).toLocaleString('en-IN')}
                        </td>

                        {/* Score badge — Display Rule 4: color by threshold */}
                        <td>
                          <span
                            style={{
                              fontFamily: 'JetBrains Mono, monospace',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 4,
                              background: sc.bg,
                              color: sc.color,
                              border: `1px solid ${sc.border}`,
                            }}
                          >
                            {score}
                          </span>
                        </td>

                        {/* Risk category — Display Rule 1 */}
                        <td>
                          <span
                            style={{
                              fontFamily: 'JetBrains Mono, monospace',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 4,
                              background: `${catCol}1a`,
                              color: catCol,
                              border: `1px solid ${catCol}44`,
                            }}
                          >
                            {tx.risk_category ?? '—'}
                          </span>
                          {hasDetail && (
                            <span style={{ marginLeft: 6, fontSize: '0.65rem', color: 'var(--muted)', opacity: 0.6 }}>
                              {isOpen ? '▲' : '▼'}
                            </span>
                          )}
                        </td>
                      </tr>

                      {/* ── Expandable detail row — Display Rules 2 & 3 ── */}
                      {isOpen && hasDetail && (
                        <tr key={`detail-${i}`} style={{ background: 'rgba(255,255,255,0.02)' }}>
                          <td
                            colSpan={6}
                            style={{ padding: '10px 18px 14px', borderTop: '1px solid var(--border)' }}
                          >
                            {/* flags chips */}
                            {tx.flags && tx.flags.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                                {tx.flags.map((f, fi) => (
                                  <span
                                    key={fi}
                                    style={{
                                      fontFamily: 'JetBrains Mono, monospace',
                                      fontSize: '0.64rem',
                                      padding: '1px 7px',
                                      borderRadius: 3,
                                      background: 'rgba(239,68,68,0.1)',
                                      color: '#ef4444',
                                      border: '1px solid rgba(239,68,68,0.25)',
                                    }}
                                  >
                                    {f}
                                  </span>
                                ))}
                                {tx.dominant_signal && (
                                  <span
                                    style={{
                                      fontFamily: 'JetBrains Mono, monospace',
                                      fontSize: '0.64rem',
                                      padding: '1px 7px',
                                      borderRadius: 3,
                                      background: 'rgba(0,212,170,0.1)',
                                      color: 'var(--teal)',
                                      border: '1px solid rgba(0,212,170,0.25)',
                                    }}
                                  >
                                    {tx.dominant_signal}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* combined_reason — Display Rule 2 */}
                            {tx.combined_reason && (
                              <p style={{ fontSize: '0.8rem', color: 'var(--text)', marginBottom: 6, lineHeight: 1.5 }}>
                                {tx.combined_reason}
                              </p>
                            )}

                            {/* reasons sub-bullets — Display Rule 3 */}
                            {tx.reasons && tx.reasons.length > 0 && (
                              <ul style={{ margin: 0, paddingLeft: 18, listStyle: 'disc' }}>
                                {tx.reasons.map((r, ri) => (
                                  <li
                                    key={ri}
                                    style={{ fontSize: '0.75rem', color: 'var(--muted)', lineHeight: 1.6 }}
                                  >
                                    {r}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
