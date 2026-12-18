import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { FileText, Link2, Loader2, Search, Upload } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { getInvoiceRecipient, parseInvoiceXml, type ParsedInvoiceXml } from '@/lib/invoice-xml';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export const Route = createFileRoute('/notas-fiscais')({
  head: () => ({ meta: [{ title: 'Safyra Safety | Notas Fiscais' }] }),
  component: InvoicesPage,
});

type Client = { id: string; name: string; trade_name: string | null; legal_name: string | null; cnpj: string | null };
type Order = { id: string; order_number: string; client_id: string; created_at: string };
type Invoice = { id: string; invoice_number: string; series: string | null; access_key: string | null; issue_date: string | null; total_amount: number | null; status: string; client: { name: string } | null; order: { order_number: string } | null; created_at: string };

const cleanDigits = (value: string | null | undefined) => (value || '').replace(/\D/g, '');
const clientLabel = (client: Client) => client.trade_name || client.legal_name || client.name;

function InvoicesPage() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedInvoiceXml | null>(null);
  const [xml, setXml] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [search, setSearch] = useState('');

  const clientsQuery = useQuery({
    queryKey: ['invoice-clients'],
    queryFn: async (): Promise<Client[]> => {
      const { data, error } = await supabase.from('clients').select('id, name, trade_name, legal_name, cnpj').order('name').limit(5000);
      if (error) throw error;
      return (data || []) as Client[];
    },
  });

  const ordersQuery = useQuery({
    queryKey: ['invoice-orders', selectedClientId],
    enabled: Boolean(selectedClientId),
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await supabase.from('orders').select('id, order_number, client_id, created_at').eq('client_id', selectedClientId).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data || []) as Order[];
    },
  });

  const invoicesQuery = useQuery({
    queryKey: ['invoices', search],
    queryFn: async (): Promise<Invoice[]> => {
      let query = supabase.from('invoices').select('id, invoice_number, series, access_key, issue_date, total_amount, status, created_at, client:clients(name), order:orders(order_number)').order('created_at', { ascending: false }).limit(100);
      if (search.trim()) query = query.or(`invoice_number.ilike.%${search.trim()}%,access_key.ilike.%${search.trim()}%`);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as Invoice[];
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file || !parsed || !selectedClientId) throw new Error('Selecione o XML e o cliente.');
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sua sessão expirou. Entre novamente.');
      const path = `${auth.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error: uploadError } = await supabase.storage.from('invoice-xmls').upload(path, file, { contentType: 'application/xml', upsert: false });
      if (uploadError) throw uploadError;
      const { error } = await supabase.from('invoices').insert({
        client_id: selectedClientId,
        order_id: selectedOrderId || null,
        invoice_number: parsed.invoiceNumber,
        series: parsed.series || null,
        access_key: parsed.accessKey || null,
        issuer_name: parsed.issuerName || null,
        issuer_cnpj: parsed.issuerCnpj || null,
        issue_date: parsed.issueDate || null,
        total_amount: parsed.totalAmount,
        xml_path: path,
        xml_file_name: file.name,
        xml_content: xml,
        status: selectedOrderId ? 'linked' : 'pending_review',
        imported_by: auth.user.id,
      } as any);
      if (error) {
        await supabase.storage.from('invoice-xmls').remove([path]);
        throw error;
      }
    },
    onSuccess: () => {
      toast.success('Nota fiscal importada com sucesso.');
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setFile(null); setParsed(null); setXml(''); setSelectedClientId(''); setSelectedOrderId('');
    },
    onError: (error: Error) => toast.error(error.message || 'Não foi possível importar a nota fiscal.'),
  });

  const matchingClientId = useMemo(() => {
    if (!parsed) return '';
    const cnpj = cleanDigits(parsed.recipientCnpj);
    return clientsQuery.data?.find(client => cnpj && cleanDigits(client.cnpj) === cnpj)?.id || '';
  }, [parsed, clientsQuery.data]);

  const handleFile = async (nextFile: File | undefined) => {
    if (!nextFile) return;
    try {
      const nextXml = await nextFile.text();
      const parsedXml = parseInvoiceXml(nextXml);
      const recipient = getInvoiceRecipient(nextXml);
      const fullParsed = { ...parsedXml, ...recipient };
      setFile(nextFile); setXml(nextXml); setParsed(fullParsed);
      const matched = clientsQuery.data?.find(client => cleanDigits(client.cnpj) === cleanDigits(fullParsed.recipientCnpj));
      setSelectedClientId(matched?.id || '');
      setSelectedOrderId('');
      if (!fullParsed.invoiceNumber) toast.warning('O XML não informou o número da NF. Confira antes de salvar.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'XML inválido.');
    }
  };

  return (
    <AppLayout>
      <div className="min-h-full bg-muted/10 p-4 md:p-8 space-y-6">
        <div>
          <p className="text-sm font-medium text-primary">Documentos fiscais</p>
          <h1 className="text-2xl font-bold tracking-tight">Notas fiscais</h1>
          <p className="text-sm text-muted-foreground">Importe o XML recebido e deixe a NF vinculada ao cliente e ao pedido.</p>
        </div>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5 text-primary" />Importar XML</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-lg border-2 border-dashed p-6 text-center">
              <Input id="invoice-xml" type="file" accept=".xml,text/xml,application/xml" className="mx-auto max-w-md" onChange={event => handleFile(event.target.files?.[0])} />
              <p className="mt-2 text-xs text-muted-foreground">O sistema lê o XML no navegador e salva o arquivo para consulta posterior.</p>
            </div>
            {parsed && (
              <div className="grid gap-4 rounded-lg bg-muted/40 p-4 md:grid-cols-4">
                <Info label="Número da NF" value={parsed.invoiceNumber || 'Não informado'} />
                <Info label="Cliente no XML" value={`${parsed.recipientName || 'Não informado'}${parsed.recipientCnpj ? ` — ${parsed.recipientCnpj}` : ''}`} />
                <Info label="Emitente" value={parsed.issuerName || 'Não informado'} />
                <Info label="Pedido no XML" value={parsed.orderNumber || 'Não informado'} />
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2"><Label>Cliente cadastrado</Label><Select value={selectedClientId} onValueChange={value => { setSelectedClientId(value); setSelectedOrderId(''); }}><SelectTrigger><SelectValue placeholder="Selecione o cliente" /></SelectTrigger><SelectContent>{(clientsQuery.data || []).map(client => <SelectItem key={client.id} value={client.id}>{clientLabel(client)}{client.cnpj ? ` — ${client.cnpj}` : ''}</SelectItem>)}</SelectContent></Select>{parsed && matchingClientId === selectedClientId && <p className="text-xs text-emerald-600">Cliente identificado automaticamente pelo CNPJ.</p>}</div>
              <div className="space-y-2"><Label>Pedido relacionado <span className="text-muted-foreground">(opcional)</span></Label><Select value={selectedOrderId} onValueChange={setSelectedOrderId} disabled={!selectedClientId}><SelectTrigger><SelectValue placeholder="Selecione o pedido" /></SelectTrigger><SelectContent>{(ordersQuery.data || []).map(order => <SelectItem key={order.id} value={order.id}>{order.order_number} — {format(new Date(order.created_at), 'dd/MM/yyyy', { locale: ptBR })}</SelectItem>)}</SelectContent></Select>{parsed?.orderNumber && <p className="text-xs text-muted-foreground">O XML informa: {parsed.orderNumber}. Confirme o pedido correto na lista.</p>}</div>
            </div>
            <div className="flex justify-end"><Button onClick={() => uploadMutation.mutate()} disabled={!file || !parsed || !selectedClientId || uploadMutation.isPending}>{uploadMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}Importar e vincular NF</Button></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />Notas importadas</CardTitle><div className="relative w-full md:w-72"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar NF ou chave" value={search} onChange={event => setSearch(event.target.value)} /></div></div></CardHeader>
          <CardContent><div className="divide-y">{invoicesQuery.isLoading ? <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin" /></div> : (invoicesQuery.data || []).length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma nota fiscal importada.</p> : (invoicesQuery.data || []).map(invoice => <div key={invoice.id} className="flex flex-col gap-2 py-4 md:flex-row md:items-center md:justify-between"><div><p className="font-medium">NF {invoice.invoice_number}{invoice.series ? ` · Série ${invoice.series}` : ''}</p><p className="text-sm text-muted-foreground">{invoice.client?.name || 'Cliente'}{invoice.order?.order_number ? ` · Pedido ${invoice.order.order_number}` : ''}</p></div><div className="flex items-center gap-3"><Badge variant={invoice.status === 'linked' ? 'default' : 'secondary'}>{invoice.status === 'linked' ? 'Vinculada' : 'Revisar vínculo'}</Badge><span className="text-xs text-muted-foreground">{invoice.issue_date ? format(new Date(invoice.issue_date), 'dd/MM/yyyy') : 'Sem data'}</span></div></div>)}</div></CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

function Info({ label, value }: { label: string; value: string }) { return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-sm font-medium break-words">{value}</p></div>; }
