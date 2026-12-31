interface Metric {
  metric: string;
  name: string;
  isOwn: boolean;
}

/** What stands above the metrics that only this product has. */
export const headingOf = (product: string) => `Only for ${product}`;

/** The metrics to choose from in a menu, with those of the product itself last. */
export function metricOptions(
  product: string,
  metrics: Metric[],
  addressOf: (metric: string) => string,
) {
  const optionsOf = (own: boolean) =>
    metrics
      .filter(({ isOwn }) => isOwn === own)
      .map(({ metric, name }) => ({ name, address: addressOf(metric) }));
  return {
    options: optionsOf(false),
    more: { heading: headingOf(product), options: optionsOf(true) },
  };
}

/**
 * The dashboard of another product, with the same metric. A metric that only this product has would not
 * be found there, or mean something else, so that opens with the first metric of the other one.
 */
export const dashboardOfOther = (
  product: string,
  { metric, isOwn, per }: { metric: string; isOwn: boolean; per: string },
) => `/dashboard/${product}?${isOwn ? "" : `metric=${metric}&`}per=${per}`;
