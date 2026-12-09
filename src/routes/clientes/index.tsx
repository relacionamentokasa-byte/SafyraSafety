import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  Plus,
  Search,
  Filter,
  Users,
  UserCheck,
  Calendar,
  MoreVertical,
  Eye,
  Edit,
  History,
  FileText,
  ShoppingBag,
  Navigation,
  Loader2,
  ChevronLeft,
  ChevronRight,
  List,
  Map as MapIcon,
  X,
  Trash2,
  RotateCcw,
  AlertTriangle
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useState, useDeferredValue, useMemo } from 'react';
import {
  calculateClientsStats,
  filterClients,
  getClients,
  getMapClients,
} from '@/lib/clients.services';
import { PREDEFINED_REGIONS, UF_NAMES } from '@/lib/regions.services';
import { formatClientDisplayName, formatDisplayName } from '@/lib/format-name';
import { RepresentativeBadge } from '@/components/representantes/RepresentativeBadge';
import { ClientForm } from '@/components/clientes/ClientForm';
import { FieldQuickActions } from '@/components/common/FieldQuickActions';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { format, differenceInDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { GoogleMap } from '@/components/campo/GoogleMap';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  enrichAllClientsGeocoding,
  moveToTrashClient,
  restoreFromTrashClient,
  deleteClientPermanently,
  emptyClientTrash
} from '@/lib/clients.functions';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute('/clientes/')({
  validateSearch: (search: Record<string, unknown>): { view?: string } => {
    return {
      view: search.view as string | undefined,
    }
  },
  head: () => ({
    meta: [
      { title: "Safyra Safety | Clientes" },
      { name: "description", content: "Gestão da carteira de clientes, filtros avançados e busca rápida." },
    ],
  }),
  component: ClientsPage,
});

function ClientsPage() {
  const searchParams = Route.useSearch();
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<'list' | 'map'>(searchParams.view === 'map' ? 'map' : 'list');

  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearch = useDeferredValue(searchTerm);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);

  const [editingClient, setEditingClient] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [isEnrichingCoords, setIsEnrichingCoords] = useState(false);

  const [isTrashView, setIsTrashView] = useState(false);
  const [clientToTrash, setClientToTrash] = useState<any | null>(null);
  const [clientToRestore, setClientToRestore] = useState<any | null>(null);
  const [clientToDeletePermanent, setClientToDeletePermanent] = useState<any | null>(null);
  const [isEmptyingTrash, setIsEmptyingTrash] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const handleEnrichCoordinates = async () => {
    try {
      setIsEnrichingCoords(true);
      toast.info("Buscando CNPJs, endereços e coordenadas GPS dos clientes...");

      const res = await enrichAllClientsGeocoding();
      if (res.success) {
        toast.success(`Geolocalização concluída! ${res.updated} clientes atualizados com Latitude e Longitude.`);
        refetch();
      }
    } catch (err: any) {
      toast.error(err.message || "Não foi possível atualizar as coordenadas de todos os clientes.");
    } finally {
      setIsEnrichingCoords(false);
    }
  };

  const {
    data: allClientsRaw = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['clients-list', 'base'],
    queryFn: async () => {
      const result = await getClients({ pageSize: 1500, includeTrash: true });
      return result.data;
    },
    staleTime: 1000 * 60 * 5,
  });

  const availableStates = useMemo(() => {
    const states = new Set<string>();
    allClientsRaw.forEach((c: any) => {
      if (c.state) states.add(c.state.toUpperCase().trim());
    });
    return Array.from(states).sort();
  }, [allClientsRaw]);

  const availableCities = useMemo(() => {
    let list = allClientsRaw;
    if (stateFilter !== 'all') {
      list = list.filter((c: any) => String(c.state || '').toUpperCase().trim() === stateFilter.toUpperCase().trim());
    } else if (regionFilter !== 'all') {
      const reg = PREDEFINED_REGIONS.find((r) => r.id === regionFilter);
      if (reg) {
        const regStates = reg.statesCovered.map((s) => s.toUpperCase().trim());
        list = list.filter((c: any) => regStates.includes(String(c.state || '').toUpperCase().trim()));
      }
    }
    const cities = new Set<string>();
    list.forEach((c: any) => {
      if (c.city) cities.add(c.city.trim());
    });
    return Array.from(cities).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [allClientsRaw, stateFilter, regionFilter]);

  const activeFiltersCount = (statusFilter !== 'all' ? 1 : 0) +
    (regionFilter !== 'all' ? 1 : 0) +
    (stateFilter !== 'all' ? 1 : 0) +
    (cityFilter !== 'all' ? 1 : 0);

  const clientsData = useMemo(
    () => filterClients(allClientsRaw, {
      search: deferredSearch,
      status: statusFilter,
      region: regionFilter,
      state: stateFilter,
      city: cityFilter,
      isTrash: isTrashView,
      page,
      pageSize,
    }),
    [allClientsRaw, deferredSearch, statusFilter, regionFilter, stateFilter, cityFilter, isTrashView, page, pageSize],
  );

  const clientsAll = useMemo(() => calculateClientsStats(allClientsRaw), [allClientsRaw]);
  const refetchStats = refetch;
  const clients = clientsData.data;
  const totalCount = clientsData.count;
  const totalPages = Math.ceil(totalCount / pageSize);

  const clientsForMap = useQuery({
    queryKey: ['clients-map-all', deferredSearch, statusFilter, regionFilter, stateFilter, cityFilter],
    queryFn: async () => getMapClients({
      search: deferredSearch,
      status: statusFilter,
      region: regionFilter,
      state: stateFilter,
      city: cityFilter,
    }),
    enabled: viewMode === 'map',
    staleTime: 1000 * 60 * 5,
  });

  const mapClientsData = clientsForMap.data || [];
  const isLoadingMap = clientsForMap.isLoading;

  const settingsQuery = useQuery({
    queryKey: ['company-settings'],
    queryFn: async () => {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/company_settings?select=google_maps_api_key&order=updated_at.desc&limit=1`, {
        headers: {
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`
        }
      });
      if (!response.ok) throw new Error('Failed to fetch settings');
      const data = await response.json();
      return data?.[0] || null;
    }
  });

  const settings = settingsQuery.data;

  const GOOGLE_MAPS_API_KEY = (settings as any)?.google_maps_api_key || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";

  // Agrupar clientes por cidade para o mapa de densidade
  const cityClusters = useMemo(() => {
    if (!mapClientsData.length) return [];

    const clusters = new Map<string, { lat: number, lng: number, count: number, city: string, state: string }>();

    mapClientsData.forEach(client => {
      if (!client.latitude || !client.longitude || !client.city) return;

      const cityKey = `${client.city.toLowerCase()}-${client.state?.toLowerCase()}`;

      if (clusters.has(cityKey)) {
        const existing = clusters.get(cityKey)!;
        existing.count += 1;
      } else {
        clusters.set(cityKey, {
          lat: Number(client.latitude),
          lng: Number(client.longitude),
          count: 1,
          city: client.city,
          state: client.state || ''
        });
      }
    });

    return Array.from(clusters.values()).map(c => ({
      id: `cluster-${c.city}`,
      position: { lat: c.lat, lng: c.lng },
      title: `${c.city}, ${c.state}`,
      label: {
        text: c.count.toString(),
        color: 'white',
        fontWeight: 'bold',
        fontSize: '14px'
      }
    }));
  }, [mapClientsData]);

  const { data: statsData } = useQuery({
    queryKey: ['clients-stats'],
    queryFn: async () => {
      try {
        const { data, error } = await supabase.rpc('get_dashboard_stats');
        if (!error && data) return data as any;
      } catch (e) {}
      return {};
    }
  });

  const handleMoveToTrash = async () => {
    if (!clientToTrash) return;
    try {
      setIsActionLoading(true);
      await moveToTrashClient({ data: { id: clientToTrash.id } });
      toast.success(`"${clientToTrash.name || clientToTrash.trade_name}" movido para a lixeira.`);
      setClientToTrash(null);
      refetch();
      refetchStats();
    } catch (err: any) {
      toast.error(err.message || "Erro ao mover para a lixeira.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRestore = async () => {
    if (!clientToRestore) return;
    try {
      setIsActionLoading(true);
      await restoreFromTrashClient({ data: { id: clientToRestore.id } });
      toast.success(`"${clientToRestore.name || clientToRestore.trade_name}" restaurado com sucesso!`);
      setClientToRestore(null);
      refetch();
      refetchStats();
    } catch (err: any) {
      toast.error(err.message || "Erro ao restaurar cliente.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDeletePermanently = async () => {
    if (!clientToDeletePermanent) return;
    try {
      setIsActionLoading(true);
      await deleteClientPermanently({ data: { id: clientToDeletePermanent.id } });
      toast.success("Cliente e histórico excluídos permanentemente.");
      setClientToDeletePermanent(null);
      refetch();
      refetchStats();
    } catch (err: any) {
      toast.error(err.message || "Erro ao excluir cliente.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleEmptyTrash = async () => {
    try {
      setIsActionLoading(true);
      const res = await emptyClientTrash();
      toast.success(res.message || "Lixeira esvaziada com sucesso.");
      setIsEmptyingTrash(false);
      refetch();
      refetchStats();
    } catch (err: any) {
      toast.error(err.message || "Erro ao esvaziar lixeira.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const stats = [
    { label: 'Total de Clientes', value: (clientsAll?.total || 0).toString(), icon: Users, color: 'text-blue-500' },
    { label: 'Clientes Ativos', value: (clientsAll?.active || 0).toString(), icon: UserCheck, color: 'text-green-500' },
    { label: 'Novos (Mês)', value: (clientsAll?.newThisMonth || 0).toString(), icon: Plus, color: 'text-purple-500' },
    { label: 'Pendentes', value: (clientsAll?.prospect || 0).toString(), icon: ShoppingBag, color: 'text-orange-500' },
    { label: 'Sem Visita', value: '0', icon: Calendar, color: 'text-red-500' },
  ];

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 h-full flex flex-col">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b pb-5 shrink-0">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground">Clientes</h1>
            <p className="text-sm text-muted-foreground mt-1">Gerencie contas ativas, prospects e inteligência geográfica de atendimento.</p>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            <div className="flex bg-muted p-1 rounded-lg border gap-1 mr-2">
              <Button
                variant={!isTrashView && viewMode === 'list' ? 'default' : 'ghost'}
                size="sm"
                className="gap-2 h-8 text-xs font-semibold"
                onClick={() => {
                  setIsTrashView(false);
                  setViewMode('list');
                  navigate({ to: '/clientes', search: {} as any, replace: true });
                }}
              >
                <List size={14}/> Lista
              </Button>
              <Button
                variant={!isTrashView && viewMode === 'map' ? 'default' : 'ghost'}
                size="sm"
                className="gap-2 h-8 text-xs font-semibold"
                onClick={() => {
                  setIsTrashView(false);
                  setViewMode('map');
                  navigate({ to: '/clientes', search: { view: 'map' } as any, replace: true });
                }}
              >
                <MapIcon size={14}/> Mapa
              </Button>
              <Button
                variant={isTrashView ? 'destructive' : 'ghost'}
                size="sm"
                className={cn(
                  "gap-2 h-8 text-xs font-semibold transition-colors",
                  isTrashView ? "bg-red-600 text-white" : "text-muted-foreground hover:text-red-600"
                )}
                onClick={() => {
                  setIsTrashView(true);
                  setViewMode('list');
                }}
              >
                <Trash2 size={14} />
                Lixeira
                {(clientsAll?.trashed || 0) > 0 && (
                  <Badge variant="secondary" className="px-1.5 py-0 h-4 text-[10px] rounded-full bg-red-100 text-red-700 font-bold ml-0.5">
                    {clientsAll?.trashed}
                  </Badge>
                )}
              </Button>
            </div>

            {isTrashView ? (
              <Button
                variant="destructive"
                size="sm"
                disabled={(clientsAll?.trashed || 0) === 0 || isActionLoading}
                onClick={() => setIsEmptyingTrash(true)}
                className="gap-1.5 text-xs font-semibold"
              >
                <Trash2 className="h-3.5 w-3.5" /> Esvaziar Lixeira
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={handleEnrichCoordinates}
                  disabled={isEnrichingCoords}
                  className="gap-2 text-xs"
                  title="Atualizar Latitude e Longitude de todos os clientes via CNPJ/CEP"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", isEnrichingCoords && "animate-spin")} />
                  {isEnrichingCoords ? "Geocodificando..." : "Atualizar GPS (CNPJs)"}
                </Button>

                <Button variant="outline" className="hidden lg:flex" asChild>
                  <Link to="/campo/roteirizacao">
                    <Navigation className="mr-2 h-4 w-4" />
                    Planejar Rota
                  </Link>
                </Button>
                <Button className="flex-1 md:flex-none bg-primary text-primary-foreground font-semibold shadow-xs" asChild>
                  <Link to="/clientes/novo">
                    <Plus className="mr-2 h-4 w-4" />
                    Novo Cliente
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Indicadores Integrados (Bento Grid) */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden shrink-0">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Saúde da Carteira de Clientes
            </span>
            <span className="text-[11px] font-mono font-medium text-slate-400">
              {clientsAll?.total || 0} contas mapeadas
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            {/* Total Clientes */}
            <div className="p-4.5 flex flex-col justify-between hover:bg-slate-50/40 transition-colors">
              <div className="mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Total Clientes
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold font-mono text-slate-900 tracking-tight">
                  {clientsAll?.total || 0}
                </div>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Base cadastrada</span>
              </div>
            </div>

            {/* Ativos */}
            <div className="p-4.5 flex flex-col justify-between hover:bg-slate-50/40 transition-colors">
              <div className="mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Ativos
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold font-mono text-slate-900 tracking-tight">
                  {clientsAll?.active || 0}
                </div>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Comprando regularmente</span>
              </div>
            </div>

            {/* Novos (Mês) */}
            <div className="p-4.5 flex flex-col justify-between hover:bg-slate-50/40 transition-colors">
              <div className="mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Novos (Mês)
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold font-mono text-slate-900 tracking-tight">
                  {statsData?.new_clients_month || 0}
                </div>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Prospecções recentes</span>
              </div>
            </div>

            {/* Prospects */}
            <div className="p-4.5 flex flex-col justify-between hover:bg-slate-50/40 transition-colors">
              <div className="mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Prospects
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold font-mono text-slate-900 tracking-tight">
                  {clientsAll?.prospect || 0}
                </div>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Em qualificação</span>
              </div>
            </div>

            {/* Sem Visita */}
            <div className="p-4.5 flex flex-col justify-between hover:bg-slate-50/40 transition-colors col-span-2 md:col-span-1">
              <div className="mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Sem Visita
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold font-mono text-slate-900 tracking-tight">
                  0
                </div>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Nenhum cliente esquecido</span>
              </div>
            </div>
          </div>
        </div>

        {/* Filtros e Busca */}
        <div className="flex flex-col md:flex-row gap-4 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome, CNPJ, cidade ou contato..."
              className="pl-10 bg-card"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <div className="flex gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <Filter className="h-4 w-4" />
                  Filtros
                  {activeFiltersCount > 0 && (
                    <Badge variant="secondary" className="px-1.5 py-0 h-5 text-[11px] rounded-full bg-primary text-primary-foreground font-semibold">
                      {activeFiltersCount}
                    </Badge>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-88 space-y-4 p-5" align="end">
                <div className="space-y-1">
                  <h4 className="font-semibold text-sm leading-none">Filtros de Clientes</h4>
                  <p className="text-xs text-muted-foreground">Refine por região geográfica, UF, cidade ou status da conta.</p>
                </div>
                <div className="grid gap-3.5">
                  {/* Região Comercial */}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Região / Território</Label>
                    <Select value={regionFilter} onValueChange={(val) => { setRegionFilter(val); setCityFilter('all'); setPage(0); }}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Todas as regiões" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas as regiões</SelectItem>
                        {PREDEFINED_REGIONS.map((reg) => (
                          <SelectItem key={reg.id} value={reg.id} className="text-xs">
                            {reg.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Estado (UF) */}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Estado (UF)</Label>
                    <Select value={stateFilter} onValueChange={(val) => { setStateFilter(val); setCityFilter('all'); setPage(0); }}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Todos os estados" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos os estados</SelectItem>
                        {availableStates.map((uf) => (
                          <SelectItem key={uf} value={uf} className="text-xs">
                            {uf} - {UF_NAMES[uf] || uf}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Cidade */}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Cidade</Label>
                    <Select value={cityFilter} onValueChange={(val) => { setCityFilter(val); setPage(0); }}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Todas as cidades" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas as cidades ({availableCities.length})</SelectItem>
                        {availableCities.map((cityName) => (
                          <SelectItem key={cityName} value={cityName} className="text-xs">
                            {cityName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Status da Conta */}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Status da Conta</Label>
                    <Select value={statusFilter} onValueChange={(val) => { setStatusFilter(val); setPage(0); }}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Todos os status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos os status</SelectItem>
                        <SelectItem value="active">Ativo</SelectItem>
                        <SelectItem value="inactive">Inativo</SelectItem>
                        <SelectItem value="prospect">Prospect</SelectItem>
                        <SelectItem value="blocked">Bloqueado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex gap-2 pt-2 border-t">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex-1 text-xs"
                      onClick={() => {
                        setStatusFilter('all');
                        setRegionFilter('all');
                        setStateFilter('all');
                        setCityFilter('all');
                        setPage(0);
                      }}
                    >
                      Limpar Filtros
                    </Button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
            <Button variant="outline" className="hidden md:flex">Exportar</Button>
          </div>
        </div>

        {/* Chips de Filtros Ativos */}
        {activeFiltersCount > 0 && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <span className="text-xs text-muted-foreground font-medium">Filtros ativos:</span>
            {regionFilter !== 'all' && (
              <Badge variant="outline" className="gap-1 text-xs bg-muted/40 font-normal pl-2 pr-1 py-1">
                Região: {PREDEFINED_REGIONS.find((r) => r.id === regionFilter)?.name || regionFilter}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 p-0 ml-1 hover:bg-transparent"
                  onClick={() => { setRegionFilter('all'); setPage(0); }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            )}
            {stateFilter !== 'all' && (
              <Badge variant="outline" className="gap-1 text-xs bg-muted/40 font-normal pl-2 pr-1 py-1">
                UF: {stateFilter} ({UF_NAMES[stateFilter] || stateFilter})
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 p-0 ml-1 hover:bg-transparent"
                  onClick={() => { setStateFilter('all'); setPage(0); }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            )}
            {cityFilter !== 'all' && (
              <Badge variant="outline" className="gap-1 text-xs bg-muted/40 font-normal pl-2 pr-1 py-1">
                Cidade: {cityFilter}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 p-0 ml-1 hover:bg-transparent"
                  onClick={() => { setCityFilter('all'); setPage(0); }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            )}
            {statusFilter !== 'all' && (
              <Badge variant="outline" className="gap-1 text-xs bg-muted/40 font-normal pl-2 pr-1 py-1">
                Status: {statusFilter === 'active' ? 'Ativo' : statusFilter === 'inactive' ? 'Inativo' : statusFilter === 'prospect' ? 'Prospect' : 'Bloqueado'}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 p-0 ml-1 hover:bg-transparent"
                  onClick={() => { setStatusFilter('all'); setPage(0); }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-6 px-2 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setStatusFilter('all');
                setRegionFilter('all');
                setStateFilter('all');
                setCityFilter('all');
                setPage(0);
              }}
            >
              Limpar todos
            </Button>
          </div>
        )}

        {viewMode === 'map' ? (
          <div className="flex-1 min-h-[500px] border rounded-lg bg-card overflow-hidden relative">
            {isLoadingMap ? (
               <div className="w-full h-full flex flex-col items-center justify-center space-y-4">
                 <Loader2 className="h-8 w-8 animate-spin text-primary" />
                 <p className="text-sm text-muted-foreground">Carregando mapa de densidade...</p>
               </div>
            ) : (
              <GoogleMap
                apiKey={GOOGLE_MAPS_API_KEY}
                markers={cityClusters}
              />
            )}

            <div className="absolute bottom-6 right-6 z-10 bg-background/90 backdrop-blur p-4 rounded-lg shadow-lg border max-w-sm hidden md:block">
              <h3 className="text-sm font-bold mb-2 flex items-center gap-2"><MapIcon size={16}/> Distribuição Geográfica</h3>
              <p className="text-xs text-muted-foreground mb-3">
                Os círculos no mapa representam a quantidade de clientes concentrados em cada município.
              </p>
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Total mapeado:</span>
                <Badge variant="secondary">{mapClientsData.length} clientes</Badge>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border bg-card shadow-xs flex flex-col flex-1 overflow-hidden">
            {/* Tabela Desktop */}
            <div className="hidden md:block overflow-x-auto flex-1">
              <Table>
                <TableHeader className="sticky top-0 bg-muted/40 z-10">
                  <TableRow className="hover:bg-muted/40 border-b">
                    <TableHead className="min-w-[220px] text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Cliente / Razão Social</TableHead>
                    <TableHead className="hidden md:table-cell text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Cidade/UF</TableHead>
                    <TableHead className="hidden lg:table-cell text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Segmento</TableHead>
                    <TableHead className="hidden md:table-cell text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Representante</TableHead>
                    <TableHead className="hidden lg:table-cell text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Última Compra</TableHead>
                    <TableHead className="hidden lg:table-cell text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Última Visita</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                    <TableHead className="text-right text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y">
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-24 text-center">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
                      </TableCell>
                    </TableRow>
                  ) : isError ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-32 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <p className="text-sm text-destructive">
                            {error instanceof Error ? error.message : "Não foi possível carregar os clientes."}
                          </p>
                          <Button variant="outline" size="sm" onClick={() => refetch()}>
                            Tentar novamente
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : clients.length > 0 ? (
                    clients.map((client) => (
                      <TableRow key={client.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell>
                          <Link to="/clientes/$id" params={{ id: client.id }}>
                            <div className="flex flex-col cursor-pointer">
                              <span className="font-semibold text-sm text-foreground hover:text-primary transition-colors">
                                {formatClientDisplayName(client)}
                              </span>
                              <span className="font-mono text-xs text-muted-foreground">{client.cnpj}</span>
                            </div>
                          </Link>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm font-medium text-foreground">
                          {client.city}/{client.state}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-sm text-slate-600">
                          {client.segment || '-'}
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-slate-700 font-medium">
                          {client.representatives?.name ? (
                            <RepresentativeBadge
                              name={client.representatives.name}
                              photoUrl={client.representatives.photo_url}
                              size="xs"
                            />
                          ) : client.representative_id ? (
                            <span className="text-slate-700">Representante Vinculado</span>
                          ) : (
                            <span className="text-slate-400 font-normal">Direto</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-center text-sm font-mono">
                          {client.last_order_at ? (
                            <div className="flex flex-col items-center">
                              <span className="font-semibold text-slate-800">
                                {format(new Date(client.last_order_at), "dd/MM/yyyy", { locale: ptBR })}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {differenceInDays(new Date(), new Date(client.last_order_at))} dias atrás
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-center text-sm text-slate-400 font-mono">
                          -
                        </TableCell>
                        <TableCell>
                          {isTrashView ? (
                            <Badge variant="destructive" className="text-[10px] bg-red-100 text-red-700 font-bold border-red-200">
                              Na Lixeira
                            </Badge>
                          ) : (
                            <span className="text-xs font-semibold text-slate-700">
                              {client.status === 'active' ? 'Ativo' : client.status === 'prospect' ? 'Prospect' : 'Inativo'}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {isTrashView ? (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs gap-1 border-green-200 text-green-700 hover:bg-green-50"
                                onClick={() => setClientToRestore(client)}
                                title="Restaurar Cliente"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs gap-1 text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={() => setClientToDeletePermanent(client)}
                                title="Excluir Definitivamente"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Excluir
                              </Button>
                            </div>
                          ) : (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuLabel>Ações</DropdownMenuLabel>
                                <DropdownMenuItem asChild>
                                  <Link to="/clientes/$id" params={{ id: client.id }}>
                                    <Eye className="mr-2 h-4 w-4 text-primary" /> Visualizar
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setEditingClient(client)}>
                                  <Edit className="mr-2 h-4 w-4 text-primary" /> Editar
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link to="/clientes/$id" params={{ id: client.id }}>
                                    <History className="mr-2 h-4 w-4 text-primary" /> Histórico
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem asChild>
                                  <Link to="/campo/visitas/novo" search={{ clientId: client.id }}>
                                    <Calendar className="mr-2 h-4 w-4 text-primary" /> Agendar Visita
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link to="/clientes/$id" params={{ id: client.id }}>
                                    <FileText className="mr-2 h-4 w-4 text-primary" /> Follow-up
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link to="/comercial/pedidos/novo" search={{ client_id: client.id, opportunity_id: "" }}>
                                    <ShoppingBag className="mr-2 h-4 w-4 text-primary" /> Novo Pedido
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-red-600 focus:text-red-700 focus:bg-red-50 cursor-pointer"
                                  onClick={() => setClientToTrash(client)}
                                >
                                  <Trash2 className="mr-2 h-4 w-4" /> Mover para Lixeira
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                        Nenhum cliente encontrado.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Cards Verticais Mobile */}
            <div className="md:hidden divide-y divide-slate-100">
              {isLoading ? (
                <div className="p-8 text-center">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
              ) : isError ? (
                <div className="p-8 text-center">
                  <p className="text-sm text-destructive mb-3">
                    {error instanceof Error ? error.message : "Não foi possível carregar os clientes."}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => refetch()}>
                    Tentar novamente
                  </Button>
                </div>
              ) : clients.length > 0 ? (
                clients.map((client) => {
                  return (
                    <div key={client.id} className="p-3.5 bg-white hover:bg-slate-50/50 transition-colors flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                              {client.status === 'active' ? 'Ativo' : client.status === 'prospect' ? 'Prospect' : 'Inativo'}
                            </span>
                            {client.city && (
                              <span className="text-xs font-medium text-slate-500 truncate">
                                {client.city}/{client.state}
                              </span>
                            )}
                          </div>
                          <Link to="/clientes/$id" params={{ id: client.id }}>
                            <h4 className="font-bold text-sm text-slate-900 leading-snug hover:text-primary transition-colors line-clamp-1">
                              {formatClientDisplayName(client)}
                            </h4>
                          </Link>
                          <span className="font-mono text-[11px] text-slate-400 block mt-0.5">
                            {client.cnpj}
                          </span>
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 shrink-0 -mr-1">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            {isTrashView ? (
                              <>
                                <DropdownMenuItem onClick={() => setClientToRestore(client)} className="text-green-700">
                                  <RotateCcw className="mr-2 h-4 w-4" /> Restaurar Cliente
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setClientToDeletePermanent(client)} className="text-red-600">
                                  <Trash2 className="mr-2 h-4 w-4" /> Excluir Definitivo
                                </DropdownMenuItem>
                              </>
                            ) : (
                              <>
                                <DropdownMenuItem asChild>
                                  <Link to="/clientes/$id" params={{ id: client.id }}>
                                    <Eye className="mr-2 h-4 w-4 text-primary" /> Visualizar Perfil
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setEditingClient(client)}>
                                  <Edit className="mr-2 h-4 w-4 text-primary" /> Editar
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link to="/campo/visitas/novo" search={{ clientId: client.id }}>
                                    <Calendar className="mr-2 h-4 w-4 text-primary" /> Agendar Visita
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link to="/comercial/pedidos/novo" search={{ client_id: client.id, opportunity_id: "" }}>
                                    <ShoppingBag className="mr-2 h-4 w-4 text-primary" /> Novo Pedido
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-red-600 focus:text-red-700 focus:bg-red-50"
                                  onClick={() => setClientToTrash(client)}
                                >
                                  <Trash2 className="mr-2 h-4 w-4" /> Mover para Lixeira
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
                        <FieldQuickActions
                          phone={client.phone}
                          whatsapp={client.whatsapp}
                          location={{
                            address: client.address,
                            address_number: client.address_number,
                            neighborhood: client.neighborhood,
                            city: client.city,
                            state: client.state,
                            latitude: client.latitude,
                            longitude: client.longitude,
                          }}
                          clientName={formatClientDisplayName(client)}
                          variant="buttons"
                        />

                        <Button variant="outline" size="sm" className="h-7.5 px-2.5 text-xs font-semibold shrink-0 ml-auto" asChild>
                          <Link to="/clientes/$id" params={{ id: client.id }}>
                            Ver Perfil
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Nenhum cliente encontrado.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-4 border-t bg-muted/20 shrink-0">
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span>Mostrando <strong>{clients.length}</strong> de <strong>{totalCount}</strong> clientes cadastrados</span>
                <div className="flex items-center gap-1.5 hidden sm:flex">
                  <span>Exibir:</span>
                  <select
                    className="bg-background border rounded px-1.5 py-0.5 text-xs text-foreground cursor-pointer"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(0);
                    }}
                  >
                    <option value={10}>10 por página</option>
                    <option value={25}>25 por página</option>
                    <option value={50}>50 por página</option>
                    <option value={100}>Ver todos (77)</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <div className="text-xs font-medium">
                  Página {page + 1} de {totalPages || 1}
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Modal / Bottom Sheet Responsivo de Edição de Cliente */}
        <ResponsiveModal
          open={!!editingClient}
          onOpenChange={(open) => !open && setEditingClient(null)}
          title="Editar Cliente"
          description="Atualize os dados cadastrais e de contato do cliente."
          maxContentClass="max-w-3xl"
        >
          {editingClient && (
            <ClientForm
              clientId={editingClient.id}
              initialData={editingClient}
              onSuccess={() => {
                setEditingClient(null);
                refetch();
              }}
            />
          )}
        </ResponsiveModal>

        {/* Confirmação de Enviar para Lixeira */}
        <AlertDialog open={!!clientToTrash} onOpenChange={(open) => !open && setClientToTrash(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-amber-600">
                <Trash2 className="h-5 w-5" />
                Mover cliente para a Lixeira?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Você está prestes a mover <strong>"{clientToTrash?.name || clientToTrash?.legal_name || clientToTrash?.trade_name}"</strong> para a lixeira.
                O cliente deixará de aparecer na listagem principal e nas rotas, mas todo o histórico de compras permanecerá seguro e poderá ser restaurado a qualquer momento.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isActionLoading}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleMoveToTrash}
                disabled={isActionLoading}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {isActionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Mover para Lixeira
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Confirmação de Restaurar da Lixeira */}
        <AlertDialog open={!!clientToRestore} onOpenChange={(open) => !open && setClientToRestore(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-green-600">
                <RotateCcw className="h-5 w-5" />
                Restaurar cliente da Lixeira?
              </AlertDialogTitle>
              <AlertDialogDescription>
                O cliente <strong>"{clientToRestore?.name || clientToRestore?.legal_name || clientToRestore?.trade_name}"</strong> será restaurado com status <strong>Ativo</strong> e voltará para a lista principal e mapas.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isActionLoading}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleRestore}
                disabled={isActionLoading}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {isActionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Restaurar Cliente
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Confirmação de Exclusão Definitiva Individual */}
        <AlertDialog open={!!clientToDeletePermanent} onOpenChange={(open) => !open && setClientToDeletePermanent(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="h-5 w-5" />
                Excluir permanentemente?
              </AlertDialogTitle>
              <AlertDialogDescription className="space-y-2">
                <p>
                  Esta ação é <strong>irreversível</strong>. Todos os pedidos, itens, parcelas e histórico vinculados a <strong>"{clientToDeletePermanent?.name || clientToDeletePermanent?.legal_name}"</strong> serão apagados do banco de dados para sempre.
                </p>
                <p className="text-xs text-red-600 font-semibold">
                  Tem certeza absoluta que deseja prosseguir?
                </p>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isActionLoading}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeletePermanently}
                disabled={isActionLoading}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {isActionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Excluir Definitivamente
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Confirmação de Esvaziar Lixeira Inteira */}
        <AlertDialog open={isEmptyingTrash} onOpenChange={(open) => !open && setIsEmptyingTrash(false)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="h-5 w-5" />
                Esvaziar toda a Lixeira?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Todos os <strong>{clientsAll?.trashed || 0} clientes</strong> atualmente na lixeira e seus dados associados serão permanentemente excluídos. Esta ação não poderá ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isActionLoading}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleEmptyTrash}
                disabled={isActionLoading}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {isActionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Esvaziar Agora
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
}

