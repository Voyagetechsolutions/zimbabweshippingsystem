export const GROUP_STATUSES=['At Warehouse','In Transit','Arrived in Zimbabwe'] as const;
export type GroupStatus=typeof GROUP_STATUSES[number];
export type GroupPreview={route:string;status:GroupStatus;eligible:number;skipped:number;ids:string[];changed:number};
export const groupStatusHelp='At Warehouse updates collected goods only. In Transit updates goods at the warehouse. Arrived in Zimbabwe updates goods in transit. Uncollected, cancelled, delivered and later-stage goods are skipped.';
