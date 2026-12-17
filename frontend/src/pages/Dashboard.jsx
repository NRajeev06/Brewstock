import useCafeQuery from "../useCafeQuery";
import { Download } from "lucide-react";
import { getDashboard, exportCSV } from "../api";
import { Badge, Button, EmptyState, Panel, Skeleton, Table } from "../components/UI";

export default function Dashboard({ settings }) {
  const { data: stats, error, stale, refresh } = useCafeQuery("/reports/dashboard", getDashboard);

  if (error) return <EmptyState title="Could not load the dashboard" error />;
  if (!stats) return <Skeleton label="Loading dashboard" />;

  const currency = settings?.currency_symbol || "₹";
  const metrics = [
    ["Total items", stats.total_items],
    ["Low-stock items", stats.low_stock_count],
    ["Inventory value", `${currency}${stats.total_inventory_value.toFixed(0)}`],
    ["Categories", stats.total_categories],
  ];

  return (
    <div className="page-pad page-scroll">
      {stale && <p role="status">Showing the last dashboard update. <Button onClick={refresh}>Retry</Button></p>}
      <dl className="grid-4 metric-strip">
        {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <Panel>
        <header className="section-heading">
          <h2>Low stock</h2>
          <Button onClick={exportCSV}><Download aria-hidden="true" /> Export CSV</Button>
        </header>
        {stats.low_stock_items.length === 0 ? <EmptyState title="All items are stocked" /> : (
          <Table className="stock-summary">
            <thead><tr><th scope="col">Item</th><th scope="col">Category</th><th scope="col" data-numeric="">Stock</th><th scope="col" data-numeric="">Minimum</th><th scope="col" data-numeric="">Level</th></tr></thead>
            <tbody>
              {stats.low_stock_items.map(item => (
                <tr key={item.id}>
                  <th scope="row">{item.name}</th>
                  <td>{item.category?.name || "—"}</td>
                  <td data-numeric=""><Badge tone="negative">{item.stock} {item.unit}</Badge></td>
                  <td data-numeric="">{item.min_stock}</td>
                  <td data-numeric="">{Math.min(Math.round((item.stock / (item.min_stock || 1)) * 100), 100)}%</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
