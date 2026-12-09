// Client side of the report list: icon + the component of every report (one folder per report).
// A report component is the content of its pop-up: the filters + the download button. It gets onClose.

import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Building, Building2, Store, Tags, Truck, Users } from 'lucide-react';
import { REPORT_META, type ReportMeta } from './ReportsList';
import ProductsCostReport from '../ProductsCost/ProductsCostReport';
import SalespersonsDebitReport from '../SalespersonsDebit/SalespersonsDebitReport';
import SuppliersPayablesReport from '../SuppliersPayables/SuppliersPayablesReport';
import { MairAlAinDebitReport, MairDxbDebitReport } from '../MairDebit/MairDebitReport';
import AdcoopDebitReport from '../AdcoopDebit/AdcoopDebitReport';

export interface ReportComponentProps {
  onClose: () => void;
}

export interface ReportDefinition extends ReportMeta {
  icon: LucideIcon;
  Component: ComponentType<ReportComponentProps>;
}

const PARTS: Record<string, { icon: LucideIcon; Component: ComponentType<ReportComponentProps> }> = {
  'products-cost': { icon: Tags, Component: ProductsCostReport },
  'salespersons-debit': { icon: Users, Component: SalespersonsDebitReport },
  'suppliers-payables': { icon: Truck, Component: SuppliersPayablesReport },
  'mair-al-ain-debit': { icon: Store, Component: MairAlAinDebitReport },
  'mair-dxb-debit': { icon: Building2, Component: MairDxbDebitReport },
  'adcoop-debit': { icon: Building, Component: AdcoopDebitReport },
};

export const REPORTS: ReportDefinition[] = REPORT_META.filter((m) => PARTS[m.id]).map((m) => ({ ...m, ...PARTS[m.id] }));
