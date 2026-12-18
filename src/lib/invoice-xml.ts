export type ParsedInvoiceXml = {
  invoiceNumber: string;
  series: string;
  accessKey: string;
  issuerName: string;
  issuerCnpj: string;
  recipientName: string;
  recipientCnpj: string;
  issueDate: string;
  totalAmount: number | null;
  orderNumber: string;
};

function text(root: Document, tag: string): string {
  return root.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() || '';
}

function money(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseInvoiceXml(xml: string): ParsedInvoiceXml {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('O XML da NF não pôde ser lido.');

  const infNFe = doc.getElementsByTagNameNS('*', 'infNFe')[0];
  const accessKey = (infNFe?.getAttribute('Id') || '').replace(/^NFe/, '');
  const issueDate = text(doc, 'dhEmi') || text(doc, 'dEmi');
  const normalizedDate = issueDate ? issueDate.slice(0, 10) : '';
  const orderNumber = text(doc, 'xPed') || text(doc, 'nPedido') || text(doc, 'pedido');
  const emit = doc.getElementsByTagNameNS('*', 'emit')[0];
  const dest = doc.getElementsByTagNameNS('*', 'dest')[0];
  const scopedText = (node: Element | undefined, tag: string) =>
    node?.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() || '';

  return {
    invoiceNumber: text(doc, 'nNF'),
    series: text(doc, 'serie'),
    accessKey,
    issuerName: scopedText(emit, 'xNome'),
    issuerCnpj: scopedText(emit, 'CNPJ'),
    recipientName: scopedText(dest, 'xNome'),
    recipientCnpj: scopedText(dest, 'CNPJ'),
    issueDate: normalizedDate,
    totalAmount: money(text(doc, 'vNF')),
    orderNumber,
  };
}

export function getInvoiceRecipient(xml: string): Pick<ParsedInvoiceXml, 'recipientName' | 'recipientCnpj'> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const dest = doc.getElementsByTagNameNS('*', 'dest')[0];
  return {
    recipientName: dest?.getElementsByTagNameNS('*', 'xNome')[0]?.textContent?.trim() || '',
    recipientCnpj: dest?.getElementsByTagNameNS('*', 'CNPJ')[0]?.textContent?.trim() || '',
  };
}
