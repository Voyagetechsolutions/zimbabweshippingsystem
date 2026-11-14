import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
const money = (v: any, c: string) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: c }).format(
    Number(v) || 0,
  );
export default function FinancialReports() {
  const [report, setReport] = useState<any>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const load = async () => {
    setLoading(true);
    const r = await (supabase as any).rpc("company_financial_report");
    if (r.error) setError(r.error.message);
    else {
      setReport(r.data);
      setError("");
    }
    setLoading(false);
  };
  useEffect(() => {
    void load();
  }, []);
  const exportCsv = () => {
    const rows = [
      ["Period", "Currency", "Invoices", "Invoiced", "Received", "Outstanding"],
      ...report.periods.map((r: any) => [
        r.period,
        r.currency,
        r.invoices,
        r.invoiced,
        r.received,
        r.outstanding,
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (v) =>
              `"${String(v ?? "")
                .replace(/^[=+@-]/, "'$&")
                .replace(/"/g, '""')}"`,
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "collection-period-revenue.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports, KPIs & analytics</h1>
          <a href="/reports" className="text-sm text-primary">
            Open reports page
          </a>
          <p className="text-sm text-muted-foreground">
            Company-wide invoice and receipt figures, grouped by collection
            period and currency.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={loading} onClick={load}>
            Refresh
          </Button>
          <Button disabled={!report || loading} onClick={exportCsv}>
            Export periods CSV
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded bg-red-50 p-4 text-red-800">
          Reports unavailable: {error}
        </p>
      )}
      {loading && !report ? (
        <p>Loading financial reports…</p>
      ) : (
        report && (
          <>
            {report.currencies.map((c: any) => (
              <section className="space-y-3" key={c.currency}>
                <h2 className="font-semibold">{c.currency}</h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    ["Invoices raised", c.invoices],
                    ["Invoiced", money(c.invoiced, c.currency)],
                    ["Money received", money(c.received, c.currency)],
                    ["Outstanding", money(c.outstanding, c.currency)],
                  ].map(([title, value]) => (
                    <Card key={title}>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">{title}</CardTitle>
                      </CardHeader>
                      <CardContent className="text-2xl font-bold">
                        {value}
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <p className="text-sm">
                  {c.owing_customers} unpaid invoices.{" "}
                  {Number(c.legacy_settled) > 0
                    ? `${money(c.legacy_settled, c.currency)} marked paid in older records without itemised receipts; excluded from money received.`
                    : ""}
                </p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.periods.filter(
                        (p: any) => p.currency === c.currency,
                      )}
                    >
                      <XAxis dataKey="period" />
                      <YAxis />
                      <Tooltip
                        formatter={(v: number) => money(v, c.currency)}
                      />
                      <Legend />
                      <Bar dataKey="received" name="Received" fill="#008653" />
                      <Bar
                        dataKey="outstanding"
                        name="Outstanding"
                        fill="#e6a300"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            ))}
            <Card>
              <CardHeader>
                <CardTitle>Collection period revenue</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      {[
                        "Period",
                        "Currency",
                        "Invoices",
                        "Invoiced",
                        "Received",
                        "Outstanding",
                      ].map((t) => (
                        <th className="text-left p-2" key={t}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.periods.map((p: any) => (
                      <tr
                        className="border-t"
                        key={`${p.period_id}-${p.currency}`}
                      >
                        <td className="p-2">{p.period}</td>
                        <td>{p.currency}</td>
                        <td>{p.invoices}</td>
                        <td>{money(p.invoiced, p.currency)}</td>
                        <td>{money(p.received, p.currency)}</td>
                        <td>{money(p.outstanding, p.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-sm text-muted-foreground">
                  Revenue indicates money earned and received. Profit requires
                  costs, which are not recorded here.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Customers owing</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {report.debtors.length ? (
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        {[
                          "Customer",
                          "Invoice",
                          "Collection period",
                          "Due",
                          "Balance",
                        ].map((t) => (
                          <th className="text-left p-2" key={t}>
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.debtors.map((d: any) => (
                        <tr className="border-t" key={d.id}>
                          <td className="p-2">
                            {d.customer ||
                              d.customer_reference ||
                              d.tracking_number}
                          </td>
                          <td>{d.invoice_number}</td>
                          <td>{d.period}</td>
                          <td>{d.due_date || "Not set"}</td>
                          <td className="font-semibold">
                            {money(d.balance, d.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>No outstanding invoices.</p>
                )}
              </CardContent>
            </Card>
            <p className="text-xs text-muted-foreground">
              Updated {new Date(report.generatedAt).toLocaleString()}. Includes
              issued invoices only; deleted invoices and unissued booking
              estimates are excluded.
            </p>
          </>
        )
      )}
    </div>
  );
}
