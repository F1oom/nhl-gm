/** The two flags, drawn: for the anthems. */
import type { Nation } from "./anthems.ts";

const STAR = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.382 : 1, a = (i * Math.PI) / 5; return `${(r * Math.sin(a)).toFixed(3)},${(-r * Math.cos(a)).toFixed(3)}`; }).join(" ");
const LEAF = "M4890 4430l-45-863a95 95 0 0 1 111-98l859 151-116-320a65 65 0 0 1 20-73l941-762-212-99a65 65 0 0 1-34-79l186-572-542 115a65 65 0 0 1-73-38l-105-247-423 454a65 65 0 0 1-111-57l204-1052-327 189a65 65 0 0 1-91-27l-332-652-332 652a65 65 0 0 1-91 27l-327-189 204 1052a65 65 0 0 1-111 57l-423-454-105 247a65 65 0 0 1-73 38l-542-115 186 572a65 65 0 0 1-34 79l-212 99 941 762a65 65 0 0 1 20 73l-116 320 859-151a95 95 0 0 1 111 98l-45 863z";

export default function Flag({ nation }: { nation: Nation }) {
  if (nation === "CAN") return (
    <svg className="tv-flag" viewBox="0 0 9600 4800" role="img" aria-label="Flag of Canada"><path fill="#d80621" d="M0 0h9600v4800H0z" /><path fill="#fff" d="M2400 0h4800v4800H2400z" /><path fill="#d80621" d={LEAF} /></svg>
  );
  return (
    <svg className="tv-flag" viewBox="0 0 247 130" role="img" aria-label="Flag of the United States">
      <path fill="#fff" d="M0 0h247v130H0z" />
      {Array.from({ length: 7 }, (_, i) => <path key={i} fill="#b31942" d={`M0 ${i * 20}h247v10H0z`} />)}
      <path fill="#0a3161" d="M0 0h98.8v70H0z" />
      {Array.from({ length: 9 }, (_, row) => Array.from({ length: row % 2 ? 5 : 6 }, (_, k) => <polygon key={`${row}-${k}`} fill="#fff" points={STAR} transform={`translate(${(row % 2 ? 16.47 : 8.23) + k * 16.47} ${7 + row * 7}) scale(4)`} />))}
    </svg>
  );
}
