export function RouteLine({ from, to }) {
  return <span className="routeline">{from}<span className="sr-only"> ke </span><i aria-hidden="true" />{to}</span>;
}
