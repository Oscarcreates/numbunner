import { Badge } from "@/components/ui";

const SAMPLE = [
  { app: "WhatsApp", initial: "W", when: "Arrived just now", code: "482 913" },
  { app: "Google", initial: "G", when: "2 minutes ago", code: "771 204" },
  { app: "PayPal", initial: "P", when: "14 minutes ago", code: "650 112" },
];

/** Illustration of a rented number with its latest codes. Sample data, marked as such for screen readers. */
export function NumberPreview({ rows = 3, heading = true }: { rows?: number; heading?: boolean }) {
  return (
    <figure className="card card--panel card--raised stack-4" style={{ margin: 0 }} aria-label="Example of a Numbunner number">
      <div className="row-3" style={{ justifyContent: "space-between" }}>
        <span className="t-small t-semibold c-secondary">Your US number</span>
        <Badge tone="success">Active</Badge>
      </div>
      <p className="t-mono-l">+1 (415) 555-0142</p>
      <p className="t-small c-secondary">Renews on 4 January. Receives SMS and calls.</p>
      <div className="stack-2">
        {heading ? <p className="t-semibold">Latest codes</p> : null}
        {SAMPLE.slice(0, rows).map((s) => (
          <div
            key={s.app}
            className="row-3"
            style={{ background: "var(--canvas)", borderRadius: "var(--r-control)", padding: "var(--s-3)", flexWrap: "nowrap" }}
          >
            <span className="tile tile--white">{s.initial}</span>
            <span className="stack-1" style={{ flex: 1, minWidth: 0, gap: 0 }}>
              <span className="t-semibold">{s.app}</span>
              <span className="t-small c-secondary">{s.when}</span>
            </span>
            <span className="t-mono">{s.code}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
