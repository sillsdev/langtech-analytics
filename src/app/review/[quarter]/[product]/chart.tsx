import { Bars } from "@/app/bars";
import { writeNumber } from "@/app/format";
import { Menu } from "@/app/menu";
import type { Review } from "@/figures/review";
import { quarterName } from "@/periods/period";

interface Props {
  /** The metric to show. */
  chart: Review["charts"][number];
  /** The metrics that have a chart, each with its address. */
  options: { name: string; address: string }[];
}

/** A metric per quarter. The last one is the quarter that is open. */
export function Chart({ chart: { name, quarters }, options }: Props) {
  return (
    <section className="panel">
      <div className="title">
        <h2>{name} per quarter</h2>
        {options.length > 1 && <Menu label="Chart" chosen={name} options={options} />}
      </div>
      <Bars
        label={`${name} per quarter: ${quarters.map(inWords).join(", ")}`}
        bars={quarters.map(({ quarter, value }, index) => ({
          name: quarterName(quarter),
          axis: [quarterName(quarter)],
          value,
          look: index === quarters.length - 1 ? "strong" : undefined,
        }))}
      />
    </section>
  );
}

const inWords = ({ quarter, value }: Props["chart"]["quarters"][number]) =>
  `${quarterName(quarter)} ${value === undefined ? "no figure" : writeNumber(value)}`;
