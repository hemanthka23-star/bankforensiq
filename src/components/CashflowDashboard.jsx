// CashflowDashboard.jsx
// Drop this file into your React project and import it anywhere.
//
// Dependencies (add to your project if not already present):
//   npm install recharts papaparse
//
// Usage:
//   import CashflowDashboard from './CashflowDashboard';
//   <CashflowDashboard />

import { useState, useCallback } from "react";
import Papa from "papaparse";
import {
  LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine,
} from "recharts";

// ─── Cashflow predictor logic (mirrors cashflow_predictor.py) ────────────────

function predictCashflow(rows) {
  // Normalise rows
  const df = rows
    .map((r) => ({
      date: new Date(r.date),
      debit_credit: (r.debit_credit || "").toUpperCase().trim(),
      amount: Math.abs(parseFloat(r.amount) || 0),
      balance: parseFloat(r.balance) || 0,
      merchant: r.merchant || "",
      transaction_type: r.transaction_type || "",
    }))
    .filter((r) => !isNaN(r.date.getTime()));

  if (df.length === 0) throw new Error("No valid rows found after parsing.");
  df.sort((a, b) => a.date - b.date);

  // 1. Current balance
  const currentBalance = df[df.length - 1].balance;

  // 2. Average daily spending (active debit days only)
  const DEBIT_FLAGS = new Set(["DR", "DEBIT", "D"]);
  const debits = df.filter((r) => DEBIT_FLAGS.has(r.debit_credit));
  let avgDailySpending = 0;
  if (debits.length > 0) {
    const totalDebits = debits.reduce((s, r) => s + r.amount, 0);
    const uniqueDays = new Set(debits.map((r) => r.date.toDateString())).size;
    avgDailySpending = uniqueDays > 0 ? totalDebits / uniqueDays : 0;
  }

  // 3. Days remaining
  const daysRemaining =
    currentBalance <= 0
      ? 0
      : avgDailySpending === 0
      ? Infinity
      : currentBalance / avgDailySpending;

  // 4. Risk level
  const riskLevel =
    !isFinite(daysRemaining) ? "Low"
    : daysRemaining <= 10    ? "Critical"
    : daysRemaining <= 30    ? "High"
    : daysRemaining <= 60    ? "Medium"
    :                          "Low";

  // 5. Projected balances
  const projDays = isFinite(daysRemaining)
    ? Math.min(Math.ceil(daysRemaining), 365)
    : 30;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const projected = [];
  let bal = currentBalance;
  for (let d = 1; d <= projDays; d++) {
    bal = Math.max(bal - avgDailySpending, 0);
    const dt = new Date(today);
    dt.setDate(dt.getDate() + d);
    projected.push({
      day: d,
      date: dt.toISOString().slice(0, 10),
      projected_balance: Math.round(bal * 100) / 100,
    });
    if (bal === 0) break;
  }

  // 6. Warnings
  const warnings = [];
  if (currentBalance <= 0)
    warnings.push("Account balance is at or below zero. Immediate action required.");

  const lowIdx = projected.findIndex((p) => p.projected_balance < 10000);
  if (lowIdx >= 0 && currentBalance > 10000)
    warnings.push(
      `Balance may fall below ₹10,000 within ${lowIdx + 1} day(s). Consider topping up.`
    );

  if (isFinite(daysRemaining) && daysRemaining <= 10)
    warnings.push(
      `Funds projected to be exhausted in ~${daysRemaining.toFixed(1)} day(s). Critical position.`
    );
  else if (isFinite(daysRemaining) && daysRemaining <= 30)
    warnings.push(
      `Funds projected to last only ${daysRemaining.toFixed(1)} more day(s). Review spending immediately.`
    );

  if (debits.length > 0) {
    const lastDebitDate = debits[debits.length - 1].date;
    const cutoff7 = new Date(lastDebitDate);
    cutoff7.setDate(cutoff7.getDate() - 6);
    const recent7 = debits.filter((r) => r.date >= cutoff7);
    if (recent7.length > 0) {
      const r7days = new Set(recent7.map((r) => r.date.toDateString())).size;
      const r7avg = r7days > 0 ? recent7.reduce((s, r) => s + r.amount, 0) / r7days : 0;
      if (r7avg > avgDailySpending * 1.5)
        warnings.push(
          `Recent 7-day avg spend (₹${Math.round(r7avg).toLocaleString("en-IN")}/day) is ${(
            r7avg / avgDailySpending
          ).toFixed(1)}× your historical average. High burn rate detected.`
        );
    }
    if (debits.some((r) => r.amount > avgDailySpending * 3))
      warnings.push(
        "One or more unusually large transactions detected — may be inflating the daily average."
      );
  }

  // Daily spend for chart (last 30 days)
  const cutoff30 = new Date(debits[debits.length - 1]?.date || new Date());
  cutoff30.setDate(cutoff30.getDate() - 29);
  const dayMap = {};
  debits
    .filter((d) => d.date >= cutoff30)
    .forEach((d) => {
      const k = d.date.toISOString().slice(0, 10);
      dayMap[k] = (dayMap[k] || 0) + d.amount;
    });
  const dailySpend = Object.entries(dayMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amount]) => ({ date, amount: Math.round(amount) }));

  return {
    currentBalance,
    avgDailySpending,
    daysRemaining,
    riskLevel,
    projected,
    warnings,
    dailySpend,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const INR = (n) =>
  isFinite(n)
    ? "₹" + Math.round(n).toLocaleString("en-IN")
    : "₹∞";

const RISK_STYLES = {
  Low:      { bg: "#EAF3DE", color: "#3B6D11" },
  Medium:   { bg: "#FAEEDA", color: "#854F0B" },
  High:     { bg: "#FAECE7", color: "#993C1D" },
  Critical: { bg: "#FCEBEB", color: "#A32D2D" },
};

const shortDate = (iso) => {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
};

// ─── Sub-components ──────────────────────────────────────────────────────────

function MetricCard({ label, value, sub }) {
  return (
    <div style={{
      background: "#f8f8f6",
      borderRadius: 8,
      padding: "14px 16px",
      minWidth: 0,
    }}>
      <p style={{ margin: "0 0 4px", fontSize: 12, color: "#888", fontWeight: 400 }}>{label}</p>
      <p style={{ margin: 0, fontSize: 22, fontWeight: 500, color: "#111" }}>{value}</p>
      {sub && <p style={{ margin: "4px 0 0", fontSize: 12, color: "#888" }}>{sub}</p>}
    </div>
  );
}

function RiskBadge({ level }) {
  const s = RISK_STYLES[level] || RISK_STYLES.Low;
  return (
    <span style={{
      display: "inline-block",
      background: s.bg,
      color: s.color,
      fontSize: 13,
      fontWeight: 500,
      padding: "3px 12px",
      borderRadius: 6,
    }}>
      {level}
    </span>
  );
}

function SectionLabel({ children }) {
  return (
    <p style={{
      margin: "1.5rem 0 0.75rem",
      fontSize: 11,
      fontWeight: 500,
      color: "#999",
      textTransform: "uppercase",
      letterSpacing: "0.07em",
    }}>
      {children}
    </p>
  );
}

function Divider() {
  return <hr style={{ border: "none", borderTop: "0.5px solid #e5e5e5", margin: "1.5rem 0" }} />;
}

function WarningItem({ text }) {
  return (
    <div style={{
      background: "#FAEEDA",
      borderLeft: "3px solid #EF9F27",
      borderRadius: "0 6px 6px 0",
      padding: "10px 14px",
      fontSize: 13,
      color: "#854F0B",
    }}>
      ⚠ {text}
    </div>
  );
}

function UploadZone({ onFile, error }) {
  const [dragging, setDragging] = useState(false);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  }, [onFile]);

  const handleChange = (e) => {
    if (e.target.files[0]) onFile(e.target.files[0]);
  };

  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          border: `1.5px dashed ${dragging ? "#378ADD" : "#ccc"}`,
          borderRadius: 10,
          padding: "2.5rem 1.5rem",
          cursor: "pointer",
          background: dragging ? "#E6F1FB" : "transparent",
          transition: "background 0.15s, border-color 0.15s",
        }}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none"
          stroke="#999" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
        <p style={{ margin: 0, fontWeight: 500, color: "#222", fontSize: 15 }}>
          Drop your bank statement CSV here
        </p>
        <p style={{ margin: 0, fontSize: 13, color: "#999" }}>or click to browse</p>
        <input type="file" accept=".csv" onChange={handleChange} style={{ display: "none" }} />
      </label>

      <p style={{ marginTop: 12, fontSize: 12, color: "#aaa", lineHeight: 1.7 }}>
        Required columns:{" "}
        {["date", "debit_credit", "amount", "balance"].map((c) => (
          <code key={c} style={{
            background: "#f3f3f3", padding: "1px 5px",
            borderRadius: 4, fontFamily: "monospace", marginRight: 4,
          }}>{c}</code>
        ))}
        <br />
        <code style={{ background: "#f3f3f3", padding: "1px 5px", borderRadius: 4, fontFamily: "monospace" }}>
          debit_credit
        </code>{" "}
        values: <code style={{ background: "#f3f3f3", padding: "1px 5px", borderRadius: 4, fontFamily: "monospace" }}>DR</code> /{" "}
        <code style={{ background: "#f3f3f3", padding: "1px 5px", borderRadius: 4, fontFamily: "monospace" }}>CR</code>
      </p>

      {error && (
        <div style={{
          marginTop: 12,
          background: "#FCEBEB",
          borderLeft: "3px solid #E24B4A",
          borderRadius: "0 6px 6px 0",
          padding: "10px 14px",
          fontSize: 13,
          color: "#A32D2D",
        }}>
          {error}
        </div>
      )}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

export default function CashflowDashboard() {
  const [result, setResult]   = useState(null);
  const [error, setError]     = useState(null);

  const handleFile = useCallback((file) => {
    if (!file.name.endsWith(".csv")) {
      setError("Please upload a .csv file."); return;
    }
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: ({ data }) => {
        try {
          const required = ["date", "debit_credit", "amount", "balance"];
          const cols = Object.keys(data[0] || {});
          const missing = required.filter((r) => !cols.includes(r));
          if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}`);
          setError(null);
          setResult(predictCashflow(data));
        } catch (e) {
          setError(e.message);
          setResult(null);
        }
      },
      error: (e) => setError(e.message),
    });
  }, []);

  const reset = () => { setResult(null); setError(null); };

  const daysStr = result
    ? isFinite(result.daysRemaining)
      ? `${Math.round(result.daysRemaining)} days`
      : "∞"
    : null;

  return (
    <div style={{ fontFamily: "Inter, system-ui, sans-serif", maxWidth: 720, margin: "0 auto", padding: "1.5rem 1rem" }}>

      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <p style={{ margin: "0 0 2px", fontSize: 11, fontWeight: 500, color: "#999", textTransform: "uppercase", letterSpacing: "0.07em" }}>
          Cashflow predictor
        </p>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, color: "#111" }}>
          Balance forecast
        </h1>
      </div>

      {!result ? (
        <UploadZone onFile={handleFile} error={error} />
      ) : (
        <>
          {/* Metric cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
            <MetricCard label="Current balance"  value={INR(result.currentBalance)} />
            <MetricCard label="Avg daily spend"  value={INR(result.avgDailySpending)} sub="per active day" />
            <MetricCard label="Days remaining"   value={daysStr} />
            <div style={{ background: "#f8f8f6", borderRadius: 8, padding: "14px 16px", minWidth: 0 }}>
              <p style={{ margin: "0 0 8px", fontSize: 12, color: "#888" }}>Risk level</p>
              <RiskBadge level={result.riskLevel} />
            </div>
          </div>

          <Divider />

          {/* Balance projection chart */}
          <SectionLabel>Balance projection</SectionLabel>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={result.projected} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#f0f0f0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={shortDate}
                tick={{ fontSize: 11, fill: "#999" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v) => "₹" + Math.round(v / 1000) + "k"}
                tick={{ fontSize: 11, fill: "#999" }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                formatter={(v) => [INR(v), "Balance"]}
                labelFormatter={(l) => `Date: ${l}`}
                contentStyle={{ fontSize: 12, borderRadius: 6, border: "0.5px solid #e5e5e5" }}
              />
              <ReferenceLine y={10000} stroke="#EF9F27" strokeDasharray="4 3"
                label={{ value: "₹10k", position: "insideTopRight", fontSize: 11, fill: "#EF9F27" }} />
              <Line
                type="monotone"
                dataKey="projected_balance"
                stroke="#185FA5"
                strokeWidth={2}
                dot={result.projected.length <= 20}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>

          <Divider />

          {/* Daily spend chart */}
          <SectionLabel>Daily spending — last 30 days</SectionLabel>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={result.dailySpend} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#f0f0f0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={shortDate}
                tick={{ fontSize: 11, fill: "#999" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v) => "₹" + Math.round(v / 1000) + "k"}
                tick={{ fontSize: 11, fill: "#999" }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                formatter={(v) => [INR(v), "Spent"]}
                labelFormatter={(l) => `Date: ${l}`}
                contentStyle={{ fontSize: 12, borderRadius: 6, border: "0.5px solid #e5e5e5" }}
              />
              <Bar dataKey="amount" fill="rgba(55,138,221,0.55)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>

          {/* Warnings */}
          {result.warnings.length > 0 && (
            <>
              <Divider />
              <SectionLabel>Alerts</SectionLabel>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {result.warnings.map((w, i) => <WarningItem key={i} text={w} />)}
              </div>
            </>
          )}

          <Divider />

          <button
            onClick={reset}
            style={{
              background: "none",
              border: "0.5px solid #ddd",
              borderRadius: 6,
              padding: "7px 16px",
              fontSize: 13,
              color: "#666",
              cursor: "pointer",
            }}
          >
            ↩ Analyse another file
          </button>
        </>
      )}
    </div>
  );
}
