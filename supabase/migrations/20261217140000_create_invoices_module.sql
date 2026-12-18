CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  series TEXT,
  access_key TEXT,
  issuer_name TEXT,
  issuer_cnpj TEXT,
  issue_date DATE,
  total_amount NUMERIC(15,2),
  xml_path TEXT NOT NULL,
  xml_file_name TEXT NOT NULL,
  xml_content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'linked' CHECK (status IN ('linked', 'pending_review')),
  imported_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (issuer_cnpj, invoice_number, series)
);

CREATE INDEX IF NOT EXISTS invoices_client_id_idx ON public.invoices(client_id);
CREATE INDEX IF NOT EXISTS invoices_order_id_idx ON public.invoices(order_id);
CREATE INDEX IF NOT EXISTS invoices_invoice_number_idx ON public.invoices(invoice_number);
CREATE INDEX IF NOT EXISTS invoices_access_key_idx ON public.invoices(access_key);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view invoices"
  ON public.invoices FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert invoices"
  ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (imported_by = auth.uid());

CREATE POLICY "Authenticated users can update invoices"
  ON public.invoices FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;

INSERT INTO storage.buckets (id, name, public)
VALUES ('invoice-xmls', 'invoice-xmls', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can upload invoice XMLs"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'invoice-xmls');

CREATE POLICY "Authenticated users can read invoice XMLs"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'invoice-xmls');
