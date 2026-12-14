/** Fixed-size placeholders so streaming content doesn't shift the layout. */
export function PageSkeleton({ side = true }: { side?: boolean }) {
  return (
    <div className={side ? "split" : "stack-5"} aria-busy="true" aria-label="Loading">
      <div className="stack-5">
        <div className="skeleton" style={{ height: "10rem" }} />
        <div className="skeleton" style={{ height: "24rem" }} />
      </div>
      {side ? <div className="skeleton" style={{ height: "28rem" }} /> : null}
    </div>
  );
}

export function HeadSkeleton() {
  return (
    <div className="page-head" aria-hidden="true">
      <div className="page-head__text">
        <div className="skeleton" style={{ height: "2.625rem", width: "22rem", maxWidth: "100%" }} />
        <div className="skeleton" style={{ height: "1.5rem", width: "28rem", maxWidth: "100%" }} />
      </div>
    </div>
  );
}
