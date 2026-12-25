// Ways a car drives on. Everything else in the path list is for people.
const streetKinds = new Set([
  'residential', 'service', 'tertiary', 'secondary', 'primary', 'trunk', 'unclassified',
  'secondary_link', 'tertiary_link', 'primary_link', 'trunk_link', 'living_street', 'road',
])
export const isStreet = (kind) => streetKinds.has(kind)
