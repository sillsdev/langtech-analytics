import type { Status as Name } from "@/figures/approval";

const words: Record<Name, string> = {
  draft: "Draft",
  corrected: "Corrected",
  "owner approved": "Owner approved",
  "department approved": "Department approved",
  "nothing received": "Nothing received",
};

export function Status({ status, isLate }: { status: Name; isLate: boolean }) {
  return (
    <span className="badges">
      <span className={`badge ${status}`}>{words[status]}</span>
      {isLate && <span className="badge late">Late</span>}
    </span>
  );
}
