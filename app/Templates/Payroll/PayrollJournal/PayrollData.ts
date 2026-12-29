// The employees already known to the payroll tool: Odoo partner name and group per employee code.
// New employees of a payroll file are added from the tool itself (kept in the browser, and can be exported / imported).

export type EmpGroup = 'OPS' | 'GA' | '';

export interface EmployeeSetting {
  name: string;
  group: EmpGroup;
  othersAdvance: boolean;
  confirmed: boolean;
}

export const DEFAULT_EMPLOYEES: Record<string, EmployeeSetting> = {
  "BH0001": { name: "ABDALLA KHALED MOHAMED", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0008": { name: "AHMED MOHAMED FOUAD ABDELAZIZ-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0022": { name: "Abdelgalil Abdelbadie Dawoud", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0036": { name: "Ahmed Gamal Soliman Mahmoud", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0040": { name: "Ahmed Khaled Elhusseini Mohamed Badawi", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0042": { name: "Ahmed Magdi Mahmoud Sabee Moharram", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0044": { name: "Ahmed Orabi Goumaa Ahmed Kandil", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0059": { name: "Anwar Mohsen Anwar Elmekkawi", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0065": { name: "Asma Muhammad Ishaq (Salary)", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0087": { name: "Ebrahim Aboelmaaty Abdelsalam", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0097": { name: "Farman Ullah Hamid Ullah-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0102": { name: "Gafar Ahmed Younis Adam", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0104": { name: "Gerald Obania Gallarde", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0106": { name: "Hamada Ali Elsayed-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0109": { name: "Hossam Abdelfadeil Ali-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0118": { name: "Hassan Mohamed Hamid Aly", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0125": { name: "Israel Araples Alimagno", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0126": { name: "John Robertt Ante Gantes-2-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0160": { name: "Manoj Sunar-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0172": { name: "Mohamed Salah Mahmoud Elmorsi Elhalawani-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0178": { name: "Monai Kalloozhathil Cherian", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0179": { name: "Mostafa Mahmoud Gomaa Ahmed", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0186": { name: "Muhammad Basheer Kelipatt Mohamedkutty Kelipatt", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0192": { name: "Muhammed Saeed Muhammad Iqbal", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0207": { name: "Omar EL Sharif Mosad Elshenawy", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0212": { name: "Rabeea Ali Al-Hassanin Abdel-Ati", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0216": { name: "Ramadan Mahmoud Gomaa Ahmed", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0223": { name: "Sabir Ahmed Ahmed", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0232": { name: "Salah Gamal Salah Mohamed Koura", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0235": { name: "Sallam Omar Ahmed Gomaa", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0247": { name: "Shinto Thomas Thekkumkattil Thimas Thekkumkattil Mathew", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0257": { name: "WADAH ELSHAIKH ALI HASSAN-", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0194": { name: "Mujib Ullah Bakht Nabi", group: "OPS", othersAdvance: true, confirmed: true },
  "SFT003": { name: "Tarek Hassan (Salary)", group: "OPS", othersAdvance: true, confirmed: true },
  "SFT005": { name: "Wael Saleh", group: "OPS", othersAdvance: true, confirmed: true },
  "SFT006": { name: "Ahmed Medhat", group: "OPS", othersAdvance: true, confirmed: true },
  "BH0017": { name: "ARYAM RASHED HUMAID AL DEREI", group: "GA", othersAdvance: false, confirmed: true },
  "BH0055": { name: "Amany Mohammed Nasereldeen Mohammed", group: "GA", othersAdvance: true, confirmed: true },
  "BH0067": { name: "Aya Abdelmonem Abdelmonem Nour", group: "GA", othersAdvance: true, confirmed: true },
  "BH0146": { name: "Mohamed Ahmed Atta Mohamed", group: "GA", othersAdvance: true, confirmed: true },
  "BH0169": { name: "Mohamed Malik Omer Ahmed", group: "GA", othersAdvance: true, confirmed: true },
  "BH0171": { name: "Mohamed Sabri Abdelhamid Mohamed Abdelmoneim", group: "GA", othersAdvance: true, confirmed: true },
  "BH0281": { name: "Abdalla Abdelraouf Mohamed Elsaadany", group: "GA", othersAdvance: true, confirmed: true },
  "BH0284": { name: "Ali Eljibawi", group: "GA", othersAdvance: true, confirmed: true },
  "BH0154": { name: "MAE CRISTALINE SAGUIPED DUMO", group: "GA", othersAdvance: true, confirmed: true },
  "SFT002": { name: "Mahmoud Sultan", group: "GA", othersAdvance: true, confirmed: true },
  "SFT004": { name: "Galal Kamel", group: "GA", othersAdvance: true, confirmed: true },
  "SFT007": { name: "Ronald Sanchez", group: "GA", othersAdvance: true, confirmed: true },
};

/** the accounts and the journal name of the Odoo entries: [label, default] */
export const ACCOUNT_FIELDS = {
  journal: ['Journal', 'Salaries'],
  accrued: ['Accrued salaries', '2104001 Accrued Salaries & Wages'],
  inter: ['Payment (credit) account', '1114002 Al Marai Al Arabia Fmcg - Alain'],
  expOps: ['Operations salary expense', '3101001 Direct Salaries And Wages'],
  expGA: ['G&A salary expense', '3201001 Salaries And Wages G&A'],
  ot: ['Overtime expense', '3101045 Overtime'],
  meal: ['Meal expense', '3101097 Direct Allowance Food'],
  adv: ['Staff advances', '1112001 Staff Advances'],
} as const;

export type AccountKey = keyof typeof ACCOUNT_FIELDS;
export type Accounts = Record<AccountKey, string>;

/** [analytic account, second analytic account, %] for the Operations accrual */
export const ANALYTIC: [string, string, number][] = [
  ['AD B-CLASS', '', 8.14],
  ['MAIR GROUP AD', '', 8.14],
  ['Alain B-CLASS', '', 11.75],
  ['MAIR GROUP Alain', '', 13.93],
  ['AJMAN B-CLASS', '', 3.11],
  ['AJMAN COOP', '', 3.11],
  ['DXB B-CLASS', '', 3.11],
  ['MAIR GROUP DXB', '', 3.1],
  ['Fujairah B-CLASS', '', 3.11],
  ['RAK B-CLASS', '', 3.1],
  ['SHJ B-CLASS', '', 3.1],
  ['SHJ COOP', '', 10.23],
  ['MAIR GROUP SHJ', '', 3.1],
  ['U.A.Q B-CLASS', '', 2.44],
  ['BANI YAS COOP', '', 8.14],
  ['MAIR GROUP RAK', '', 3.1],
  ['AD B-CLASS', 'Water Distribution DXB', 1.57],
  ['MAIR GROUP AD', 'Water Distribution DXB', 1.57],
  ['Alain B-CLASS', 'Water Distribution DXB', 1.57],
  ['MAIR GROUP Alain', 'Water Distribution DXB', 1.57],
  ['AJMAN COOP', 'Water Distribution DXB', 1.57],
  ['SHJ COOP', 'Water Distribution DXB', 0.72],
  ['BANI YAS COOP', 'Water Distribution DXB', 0.72],
];
