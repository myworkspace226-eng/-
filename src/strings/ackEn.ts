export interface AckEnTemplateValues {
  fullNameEn: string;
  employeeCode: string | number;
  idNumber: string;
  companyNameEn: string;
  exitDate: string;
  delegateName?: string;
  delegateId?: string;
  today: string;
}

export const ACK_EN = {
  title: 'Acknowledgment of Receipt of Original Documents',
  buildIntro: (v: AckEnTemplateValues): string =>
    `I, the undersigned: Name: ${v.fullNameEn} — Employee Code: ${v.employeeCode} — National ID / Passport No.: ${v.idNumber}`,
  buildBody1: (v: AckEnTemplateValues): string =>
    `hereby acknowledge that I have received today from ${v.companyNameEn} all original documents and papers that I deposited with the Company upon my engagement, complete and in the same good condition as delivered, upon the termination of my service on ${v.exitDate}.`,
  body2:
    'I further acknowledge that the Company is fully released from any liability regarding my documents, and that I shall have no further claim against the Company in respect thereof.',
  buildDelegateLine: (delegateName: string, delegateId: string): string =>
    `Receipt was made by the delegate: Name ${delegateName} — ID / Passport No.: ${delegateId} duly authorized by me, and such receipt shall be deemed my personal receipt.`,
  buildFooterLine: (today: string): string =>
    `Signature of Employee / Delegate: .................... — Signature of HR Officer: .................... — Date: ${today}`,
} as const;
