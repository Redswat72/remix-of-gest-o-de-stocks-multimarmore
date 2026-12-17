import { isBlocoDisponivel } from '@/lib/blocoDisponivel';
import { useState, useEffect } from 'react';
import { formatTons, kgToTons, tonsToKg } from '@/lib/blocoPeso';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { verificarPermissaoProducao, temGrantMM001Chapas, normalizarParque, type MotivoBloqueio } from '@/lib/permissoesProducao';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search, MapPin, Scissors, Camera, Upload, Plus, Trash2, Boxes, Layers } from 'lucide-react';
import { useSupabaseEmpresa } from '@/hooks/useSupabaseEmpresa';
import { useEmpresa } from '@/context/EmpresaContext';
import { useImageUpload } from '@/hooks/useImageUpload';
import { useAuth } from '@/hooks/useAuth';
import { useAppT } from '@/hooks/useAppT';
import { toast } from 'sonner';
import type { Bloco } from '@/types/inventario';
import { procurarIdMm, type IdMmExistente } from '@/lib/idMmExistente';

const LINHAS_OPTIONS = Array.from({ length: 20 }, (_, i) => `L${i + 1}`);

interface PargaData {
  quantidade: number | null;
  comprimento: number | null;
  altura: number | null;
  espessura: number | null;
  foto_primeira: string | null;
  foto_ultima: string | null;
}

const emptyParga = (): PargaData => ({
  quantidade: null,
  comprimento: null,
  altura: null,
  espessura: null,
  foto_primeira: null,
  foto_ultima: null,
});

export default function Producao() {
  const [searchParams] = useSearchParams();
  const supabase = useSupabaseEmpresa();
  const { empresa, empresaConfig } = useEmpresa();
  const queryClient = useQueryClient();
  const { uploadImage, isUploading } = useImageUpload();
  const { user, isAdmin, isSuperadmin, isOperador, userLocal, profile } = useAuth();
  const PARQUE_PRODUCAO = 'MM002';
  const t = useAppT();

  const [idMm, setIdMm] = useState(searchParams.get('id_mm') || searchParams.get('bloco') || '');
  const [bloco, setBloco] = useState<Bloco | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const [data, setData] = useState(new Date().toISOString().split('T')[0]);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [linha, setLinha] = useState(searchParams.get('linha') || '');
  const [tipoResultado, setTipoResultado] = useState<'chapas' | 'blocos' | ''>('');
  const [tipoCorte, setTipoCorte] = useState<'total' | 'parcial' | ''>('');
  const [pargas, setPargas] = useState<PargaData[]>([emptyParga(), emptyParga(), emptyParga(), emptyParga()]);

  // ---- Fluxo "Blocos" (divisão em blocos menores) ----
  interface BlocoResultante {
    suffix: string;
    comprimento: number | null;
    largura: number | null;
    altura: number | null;
    peso_kg: number | null;
    variedade: string;
    preco_unitario: number | null;
    parque: string;
    pesoManual: boolean;
  }
  const suffixFor = (i: number) => {
    // A..Z, depois AA, AB...
    let n = i;
    let s = '';
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  };
  const makeBlocoResultante = (i: number, base?: Bloco | null): BlocoResultante => ({
    suffix: suffixFor(i),
    comprimento: null,
    largura: null,
    altura: null,
    peso_kg: null,
    variedade: base?.variedade ?? '',
    preco_unitario: base?.preco_unitario ?? null,
    parque: base?.parque ?? '',
    pesoManual: false,
  });
  const [blocosResultantes, setBlocosResultantes] = useState<BlocoResultante[]>([]);

  // Números já ocupados (blocos, chapas, ladrilho; todos os parques; inclusive inativos)
  const [idsOcupados, setIdsOcupados] = useState<IdMmExistente[]>([]);
  const idsOcupadosSet = new Set(idsOcupados.map(e => e.id_mm.toUpperCase()));
  const proximoSufixoLivre = (excluirIdx: number) => {
    const usados = new Set(blocosResultantes.filter((_, i) => i !== excluirIdx).map(b => b.suffix));
    for (let i = 0; i < 26 * 27; i++) {
      const suf = suffixFor(i);
      if (usados.has(suf)) continue;
      if (idsOcupadosSet.has(`${(bloco?.id_mm ?? '').toUpperCase()}${suf}`)) continue;
      return suf;
    }
    return null;
  };

  useEffect(() => {
    if (!bloco?.id_mm || tipoResultado !== 'blocos') { setIdsOcupados([]); return; }
    const candidatos = Array.from({ length: 52 }, (_, i) => `${bloco.id_mm}${suffixFor(i)}`);
    let ativo = true;
    procurarIdMm(supabase as any, candidatos).then(r => { if (ativo) setIdsOcupados(r); });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bloco?.id_mm, tipoResultado]);

  const DENSIDADE_KG_M3 = 2750;
  const calcPesoAuto = (c: number | null, l: number | null, a: number | null) => {
    if (!c || !l || !a) return null;
    // dimensões em cm → volume m³ = c*l*a / 1_000_000
    const vol = (c * l * a) / 1_000_000;
    return Math.round(vol * DENSIDADE_KG_M3);
  };

  const setNumBlocos = (n: number) => {
    if (!Number.isFinite(n) || n < 2) return;
    setBlocosResultantes(prev => {
      const next = [...prev];
      while (next.length < n) next.push(makeBlocoResultante(next.length, bloco));
      while (next.length > n) next.pop();
      return next;
    });
  };

  const updateBlocoResultante = (idx: number, patch: Partial<BlocoResultante>) => {
    setBlocosResultantes(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      // Recalcular peso automático se não foi editado manualmente
      const b = next[idx];
      if (!b.pesoManual) {
        b.peso_kg = calcPesoAuto(b.comprimento, b.largura, b.altura);
      }
      return next;
    });
  };

  const searchBloco = async () => {
    if (!idMm.trim()) return;
    setIsSearching(true);
    setNotFound(false);
    setBloco(null);

    try {
      const { data: result, error } = await supabase
        .from('blocos')
        .select('*')
        .eq('id_mm', idMm.trim().toUpperCase())
        .maybeSingle();

      if (error) throw error;
      if (!result || !isBlocoDisponivel(result as any)) {
        setNotFound(true);
        return;
      }
      setBloco(result as Bloco);
    } catch (err) {
      toast.error(t('production.erroPesquisar'));
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('bloco') || searchParams.get('id_mm')) {
      searchBloco();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const getLocation = () => {
    if (!navigator.geolocation) {
      toast.error(t('production.gpsNaoSuportado'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        toast.success(t('production.gpsObtido'));
      },
      () => toast.error(t('production.gpsErro'))
    );
  };

  const updateParga = (index: number, field: keyof PargaData, value: unknown) => {
    setPargas(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handlePhotoUpload = async (pargaIndex: number, slot: 'foto_primeira' | 'foto_ultima', file: File) => {
    const result = await uploadImage(file, {
      bucket: 'produtos',
      naming: { type: 'produto', idmm: `prod_${idMm}_p${pargaIndex + 1}`, slot: slot === 'foto_primeira' ? 'F1' : 'F2' },
      imageMode: 'operacional',
    });
    if (result) {
      updateParga(pargaIndex, slot, result.url);
      toast.success(t('production.fotoCarregada'));
    }
  };

  // ---- Permissões de produção por parque (função pura em lib/permissoesProducao) ----
  const parqueBlocoNorm = normalizarParque(bloco?.parque);
  // Grant necessário no MM001 para todos; para admins em qualquer parque (autorização global).
  const precisaGrantMM001 = empresa === 'multimarmore' && !!user?.id && (parqueBlocoNorm === 'MM001' || isAdmin || isSuperadmin);
  const grantQuery = useQuery({
    queryKey: ['permissoes_producao_parque', empresa, user?.id, 'MM001'],
    enabled: precisaGrantMM001 && !!supabase,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('permissoes_producao_parque' as any)
        .select('parque_codigo, operacao')
        .eq('user_id', user!.id)
        .eq('parque_codigo', 'MM001')
        .eq('operacao', 'chapas');
      if (error) throw error;
      return (data ?? []) as unknown as Array<{ parque_codigo: string; operacao: string }>;
    },
  });
  // Bloqueia enquanto a consulta corre ou falha
  const grantMM001Chapas = precisaGrantMM001 && grantQuery.isSuccess && temGrantMM001Chapas(grantQuery.data);
  const grantPendente = precisaGrantMM001 && grantQuery.isLoading;
  const grantErro = precisaGrantMM001 && grantQuery.isError;
  const ctxPerm = {
    parqueBloco: bloco?.parque,
    isAdmin: isAdmin || isSuperadmin,
    isOperador,
    userLocalCodigo: userLocal?.codigo,
    temProducao: profile?.tem_producao,
    grantMM001Chapas,
  };
  const motivoChapas: MotivoBloqueio = verificarPermissaoProducao(ctxPerm, 'chapas');
  const motivoBlocos: MotivoBloqueio = verificarPermissaoProducao(ctxPerm, 'blocos');
  const podeChapas = motivoChapas === 'ok';
  const podeBlocos = motivoBlocos === 'ok';
  const podeProduzir = podeChapas || podeBlocos;
  const mensagemBloqueio = (m: MotivoBloqueio, op: 'chapas' | 'blocos') => {
    if (grantPendente) return 'A verificar autorizações de produção…';
    if (grantErro) return 'Não foi possível verificar as autorizações de produção. Tenta novamente.';
    if (m === 'parque_nao_produtivo') return `O parque ${bloco?.parque ?? '—'} não é um parque de produção. Transfere o bloco para ${PARQUE_PRODUCAO} (Plurirochas) antes de o produzir.`;
    if (m === 'operacao_nao_permitida') return op === 'blocos'
      ? `A divisão em blocos não está disponível neste parque (${bloco?.parque ?? '—'}).`
      : 'Operação não permitida neste parque.';
    return `Sem autorização para produzir neste parque (${bloco?.parque ?? '—'}).`;
  };
  useEffect(() => {
    if (tipoResultado === 'chapas' && !podeChapas) setTipoResultado('');
    if (tipoResultado === 'blocos' && !podeBlocos) setTipoResultado('');
  }, [podeChapas, podeBlocos, tipoResultado]);

  // ---- Save: fluxo Chapas (existente) ----
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!bloco) throw new Error(t('production.blocoNaoSelecionado'));
      {
        const m = motivoChapas;
        if (m !== 'ok') throw new Error(mensagemBloqueio(m, 'chapas'));
      }
      if (!tipoCorte) throw new Error(t('production.selecioneTipoCorte'));

      const chapaIdMm = bloco.id_mm;

      const { data: existingRows, error: existsErr } = await supabase
        .from('chapas')
        .select('*')
        .eq('id_mm', chapaIdMm)
        .limit(2);
      if (existsErr) throw existsErr;
      if ((existingRows?.length ?? 0) > 1) {
        throw new Error(`Existem várias chapas com id_mm "${chapaIdMm}". Contacte o administrador antes de lançar nova produção.`);
      }
      const existingChapa = (existingRows?.[0] ?? null) as Record<string, any> | null;

      const pargasNorm = pargas
        .map(p => ({ ...p, espessura: p.espessura ?? 2 }))
        .filter(p => !!p.quantidade);
      if (pargasNorm.length === 0) throw new Error('Indique pelo menos uma parga com quantidade.');

      const precoUnit = bloco.preco_unitario ?? null;

      // Monta pargas finais: se a chapa já existe (corte parcial anterior), acrescenta nas posições livres
      type PargaFinal = { quantidade: number; comprimento: number | null; altura: number | null; espessura: number | null; foto_primeira: string | null; foto_ultima: string | null; nome: string };
      const slots: (PargaFinal | null)[] = [null, null, null, null];
      if (existingChapa) {
        if (existingChapa.parque && existingChapa.parque !== bloco.parque) {
          throw new Error(`Já existe a chapa "${chapaIdMm}" no parque ${existingChapa.parque}. Só é possível acrescentar chapas no mesmo parque do bloco (${bloco.parque}).`);
        }
        for (let i = 0; i < 4; i++) {
          const q = Number(existingChapa[`parga${i + 1}_quantidade`]) || 0;
          if (q > 0) {
            slots[i] = {
              quantidade: q,
              comprimento: existingChapa[`parga${i + 1}_comprimento`] ?? null,
              altura: existingChapa[`parga${i + 1}_altura`] ?? null,
              espessura: existingChapa[`parga${i + 1}_espessura`] ?? null,
              foto_primeira: existingChapa[`parga${i + 1}_foto_primeira`] ?? null,
              foto_ultima: existingChapa[`parga${i + 1}_foto_ultima`] ?? null,
              nome: existingChapa[`parga${i + 1}_nome`] || `Parga ${i + 1}`,
            };
          }
        }
      }
      const livres = slots.map((s, i) => (s ? -1 : i)).filter(i => i >= 0);
      if (livres.length < pargasNorm.length) {
        throw new Error(`A chapa "${chapaIdMm}" já tem ${4 - livres.length} pargas registadas. Só cabem mais ${livres.length} (máximo 4 por chapa).`);
      }
      pargasNorm.forEach((p, k) => {
        const idx = livres[k];
        slots[idx] = {
          quantidade: p.quantidade!,
          comprimento: p.comprimento,
          altura: p.altura,
          espessura: p.espessura,
          foto_primeira: p.foto_primeira,
          foto_ultima: p.foto_ultima,
          nome: `Parga ${idx + 1}`,
        };
      });

      const novasChapas = pargasNorm.reduce((s, p) => s + (p.quantidade || 0), 0);
      const novaArea = Math.round(pargasNorm.reduce((s, p) => (!p.comprimento || !p.altura ? s : s + (p.quantidade! * p.comprimento * p.altura) / 10000), 0) * 100) / 100;
      // Chapa já existente: soma a nova produção aos totais gravados, em vez de os recalcular pelas pargas.
      // Há chapas com totais vindos da importação (ou já parcialmente vendidas) cujas pargas não batem com o total.
      const totalChapas = existingChapa
        ? (Number(existingChapa.num_chapas) || 0) + novasChapas
        : slots.reduce((s, p) => s + (p?.quantidade || 0), 0);
      const areaTotal = existingChapa
        ? (Number(existingChapa.quantidade_m2) || 0) + novaArea
        : slots.reduce((s, p) => (!p || !p.comprimento || !p.altura ? s : s + (p.quantidade * p.comprimento * p.altura) / 10000), 0);
      const areaRounded = Math.round(areaTotal * 100) / 100;
      const precoChapa = existingChapa?.preco_unitario ?? precoUnit;
      const valorInv = precoChapa != null ? Math.round(areaRounded * Number(precoChapa) * 100) / 100 : null;

      const chapaData: Record<string, unknown> = {
        quantidade_m2: areaRounded,
        num_chapas: totalChapas,
        valor_inventario: valorInv,
      };
      for (let i = 0; i < 4; i++) {
        const p = slots[i];
        const idx = i + 1;
        if (p) {
          chapaData[`parga${idx}_nome`] = p.nome;
          chapaData[`parga${idx}_quantidade`] = p.quantidade;
          chapaData[`parga${idx}_comprimento`] = p.comprimento;
          chapaData[`parga${idx}_altura`] = p.altura;
          chapaData[`parga${idx}_espessura`] = p.espessura;
          chapaData[`parga${idx}_foto_primeira`] = p.foto_primeira;
          chapaData[`parga${idx}_foto_ultima`] = p.foto_ultima;
        }
      }

      let chapaId: string;
      let rollbackChapa: () => Promise<void>;
      if (existingChapa) {
        const anterior: Record<string, unknown> = {};
        Object.keys(chapaData).forEach(k => { anterior[k] = existingChapa[k] ?? null; });
        if ('ativo' in existingChapa) {
          chapaData.ativo = true;
          anterior.ativo = existingChapa.ativo;
        }
        const { error: updErr } = await supabase.from('chapas').update(chapaData).eq('id', existingChapa.id);
        if (updErr) throw updErr;
        chapaId = existingChapa.id;
        rollbackChapa = async () => { await supabase.from('chapas').update(anterior).eq('id', chapaId); };
      } else {
        Object.assign(chapaData, {
          id_mm: chapaIdMm,
          parque: bloco.parque,
          variedade: bloco.variedade,
          entrada_stock: data,
          linha: linha || null,
          preco_unitario: precoUnit,
          observacoes: `Produção a partir do bloco ${bloco.id_mm}`,
        });
        const { data: chapaInserted, error: chapaError } = await supabase
          .from('chapas')
          .insert(chapaData)
          .select('id')
          .single();
        if (chapaError) throw chapaError;
        chapaId = (chapaInserted as { id: string }).id;
        rollbackChapa = async () => { await supabase.from('chapas').delete().eq('id', chapaId); };
      }

      const blocoUpdate = tipoCorte === 'total'
        ? { ativo: false, valor_inventario: 0, quantidade_kg: 0 }
        : { corte_parcial: true, medicao_pendente: true, comprimento: null, largura: null, altura: null, quantidade_kg: null };

      const { error: blocoError } = await supabase
        .from('blocos')
        .update(blocoUpdate)
        .eq('id', bloco.id);
      if (blocoError) {
        await rollbackChapa();
        throw blocoError;
      }

      if (!user?.id) {
        await rollbackChapa();
        throw new Error('Utilizador não autenticado: operador_id é obrigatório.');
      }
      let localOrigemId: string | null = null;
      const { data: localProd } = await supabase
        .from('locais')
        .select('id')
        .eq('codigo', bloco.parque)
        .maybeSingle();
      if (!localProd) {
        // Fallback: códigos guardados com parênteses/espaços (ex.: "[MM001]")
        const { data: todos } = await supabase.from('locais').select('id, codigo');
        const alvo = normalizarParque(bloco.parque);
        const m = ((todos ?? []) as Array<{ id: string; codigo: string }>).find(l => normalizarParque(l.codigo) === alvo);
        if (m) localOrigemId = m.id;
      }
      localOrigemId = localOrigemId ?? (localProd as { id: string } | null)?.id
        ?? (bloco.parque === PARQUE_PRODUCAO ? '01fcf8ae-cef1-4a5d-bae2-8e7d8b3e5bd8' : null);
      if (!localOrigemId) {
        await rollbackChapa();
        throw new Error(`Parque ${bloco.parque} não encontrado.`);
      }

      const { error: movError } = await supabase.from('movimentos').insert({
        tipo: 'producao',
        tipo_documento: 'sem_documento',
        local_origem_id: localOrigemId,
        local_destino_id: null,
        cliente_nome: null,
        numero_documento: null,
        id_mm: bloco.id_mm,
        tipo_produto: 'bloco',
        quantidade: 1,
        data_movimento: data,
        operador_id: user.id,
        observacoes: `Bloco ${bloco.id_mm} serrado em ${novasChapas} chapas (${novaArea} m², corte ${tipoCorte})${existingChapa ? ` — acrescentadas à chapa existente (total ${totalChapas} chapas, ${areaRounded} m²)` : ''}`,
      } as Record<string, unknown>);
      if (movError) {
        await rollbackChapa();
        if (tipoCorte === 'total') {
          await supabase.from('blocos').update({ ativo: true, valor_inventario: bloco.valor_inventario, quantidade_kg: bloco.quantidade_kg }).eq('id', bloco.id);
        }
        throw movError;
      }

      return { chapaIdMm, tipoCorte };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['blocos-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['chapas-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['ladrilho-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['stock-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['blocos'] });
      queryClient.invalidateQueries({ queryKey: ['chapas'] });
      queryClient.invalidateQueries({ queryKey: ['movimentos'] });
      toast.success(
        result.tipoCorte === 'total'
          ? t('production.guardadoTotal', { id: result.chapaIdMm })
          : t('production.guardadoParcial', { id: result.chapaIdMm })
      );
      resetForm();
    },
    onError: (err: Error) => {
      toast.error(t('production.erroGuardar', { msg: err.message }));
    },
  });

  // ---- Save: fluxo Blocos (divisão em blocos menores) ----
  const saveBlocosMutation = useMutation({
    mutationFn: async () => {
      if (!bloco) throw new Error(t('production.blocoNaoSelecionado'));
      {
        const m = motivoBlocos;
        if (m !== 'ok') throw new Error(mensagemBloqueio(m, 'blocos'));
      }
      if (!user?.id) throw new Error('Utilizador não autenticado: operador_id é obrigatório.');
      if (blocosResultantes.length < 2) throw new Error('Indique pelo menos 2 blocos resultantes.');

      // Validação: todos os campos essenciais preenchidos
      for (const [i, b] of blocosResultantes.entries()) {
        if (!b.comprimento || !b.largura || !b.altura) {
          throw new Error(`Bloco ${bloco.id_mm}${b.suffix}: preencha comprimento, largura e altura.`);
        }
        if (!b.peso_kg || b.peso_kg <= 0) {
          throw new Error(`Bloco ${bloco.id_mm}${b.suffix}: peso obrigatório (t).`);
        }
        if (!b.parque) {
          throw new Error(`Bloco ${bloco.id_mm}${b.suffix}: parque obrigatório.`);
        }
        // detetar duplicados dentro do lote
        const dup = blocosResultantes.findIndex((x, j) => j !== i && x.suffix === b.suffix);
        if (dup !== -1) throw new Error(`Sufixos duplicados: ${b.suffix}.`);
      }

      // Verificar que os novos id_mm ainda não existem
      const novosIdMm = blocosResultantes.map(b => `${bloco.id_mm}${b.suffix}`);
      const { data: existentes, error: existErr } = await supabase
        .from('blocos')
        .select('id_mm')
        .in('id_mm', novosIdMm);
      if (existErr) throw existErr;
      if (existentes && existentes.length > 0) {
        throw new Error(`Já existem blocos com estes ids: ${(existentes as { id_mm: string }[]).map(x => x.id_mm).join(', ')}`);
      }

      // Lookup dos locais (por código de parque) — para local_destino_id dos entradas
      const parquesUnicos = Array.from(new Set([bloco.parque, ...blocosResultantes.map(b => b.parque)].filter(Boolean)));
      const { data: locais } = await supabase
        .from('locais')
        .select('id, codigo')
        .in('codigo', parquesUnicos);
      const localByCodigo = new Map<string, string>();
      ((locais as { id: string; codigo: string }[]) || []).forEach(l => localByCodigo.set(l.codigo, l.id));

      const detalhes = blocosResultantes
        .map(b => `${bloco.id_mm}${b.suffix} (${b.comprimento}×${b.largura}×${b.altura} cm, ${formatTons(b.peso_kg)}, ${b.parque})`)
        .join('; ');

      // 1) Inserir novos blocos
      const inserts = blocosResultantes.map(b => ({
        id_mm: `${bloco.id_mm}${b.suffix}`,
        parque: b.parque,
        variedade: b.variedade || null,
        comprimento: b.comprimento,
        largura: b.largura,
        altura: b.altura,
        quantidade_kg: b.peso_kg,
        preco_unitario: b.preco_unitario,
        valor_inventario: b.preco_unitario != null && b.peso_kg != null
          ? Math.round((b.preco_unitario * b.peso_kg) * 100) / 100
          : null,
        fornecedor: bloco.fornecedor,
        pedreira_origem: bloco.pedreira_origem,
        bloco_origem: bloco.id_mm,
        entrada_stock: data,
        ativo: true,
        observacoes: `Resultante da divisão do bloco ${bloco.id_mm} (id origem: ${bloco.id})`,
      }));

      const { data: inseridos, error: insErr } = await supabase
        .from('blocos')
        .insert(inserts)
        .select('id, id_mm');
      if (insErr) throw insErr;
      const inseridosArr = (inseridos as { id: string; id_mm: string }[]) || [];

      // Rollback helper
      const rollbackInseridos = async () => {
        if (inseridosArr.length) {
          await supabase.from('blocos').delete().in('id', inseridosArr.map(x => x.id));
        }
      };

      // 2) Inativar bloco original
      const { error: updErr } = await supabase
        .from('blocos')
        .update({
          ativo: false,
          valor_inventario: 0,
          quantidade_kg: 0,
          observacoes: `${bloco.observacoes ? bloco.observacoes + '\n' : ''}Dividido em ${blocosResultantes.length} blocos: ${detalhes}`,
        })
        .eq('id', bloco.id);
      if (updErr) {
        await rollbackInseridos();
        throw updErr;
      }

      // 3) Movimento de produção (origem)
      const localOrigemId = localByCodigo.get(bloco.parque) ?? null;
      const { error: movProdErr } = await supabase.from('movimentos').insert({
        tipo: 'producao',
        tipo_documento: 'sem_documento',
        local_origem_id: localOrigemId,
        local_destino_id: null,
        id_mm: bloco.id_mm,
        tipo_produto: 'bloco',
        quantidade: 1,
        data_movimento: data,
        operador_id: user.id,
        observacoes: `Bloco ${bloco.id_mm} dividido em ${blocosResultantes.length} blocos: ${detalhes}`,
      } as Record<string, unknown>);
      if (movProdErr) {
        await rollbackInseridos();
        await supabase.from('blocos').update({
          ativo: true,
          valor_inventario: bloco.valor_inventario,
          quantidade_kg: bloco.quantidade_kg,
          observacoes: bloco.observacoes,
        }).eq('id', bloco.id);
        throw movProdErr;
      }

      // 4) Movimentos de entrada por cada bloco novo
      const entradas = blocosResultantes.map(b => ({
        tipo: 'entrada',
        tipo_documento: 'sem_documento',
        local_origem_id: null,
        local_destino_id: localByCodigo.get(b.parque) ?? null,
        id_mm: `${bloco.id_mm}${b.suffix}`,
        tipo_produto: 'bloco',
        quantidade: 1,
        data_movimento: data,
        operador_id: user.id,
        observacoes: `Entrada por divisão do bloco ${bloco.id_mm}`,
      }));
      const { error: movEntErr } = await supabase.from('movimentos').insert(entradas as Record<string, unknown>[]);
      if (movEntErr) {
        // Rollback é limitado (o movimento de producao já foi criado). Apagar inseridos e reverter bloco.
        await rollbackInseridos();
        await supabase.from('blocos').update({
          ativo: true,
          valor_inventario: bloco.valor_inventario,
          quantidade_kg: bloco.quantidade_kg,
          observacoes: bloco.observacoes,
        }).eq('id', bloco.id);
        throw movEntErr;
      }

      return { count: blocosResultantes.length, idsMm: novosIdMm };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['blocos-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['chapas-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['ladrilho-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['stock-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['blocos'] });
      queryClient.invalidateQueries({ queryKey: ['movimentos'] });
      toast.success(`Bloco dividido em ${result.count}: ${result.idsMm.join(', ')}`);
      resetForm();
    },
    onError: (err: Error) => {
      toast.error(`Erro ao dividir bloco: ${err.message}`);
    },
  });

  const resetForm = () => {
    setBloco(null);
    setIdMm('');
    setTipoResultado('');
    setTipoCorte('');
    setPargas([emptyParga(), emptyParga(), emptyParga(), emptyParga()]);
    setBlocosResultantes([]);
  };

  const hasAnyParga = pargas.some(p => p.quantidade && p.quantidade > 0);
  const canSaveChapas = bloco && podeChapas && tipoResultado === 'chapas' && tipoCorte && hasAnyParga && !saveMutation.isPending;
  const canSaveBlocos = bloco && podeBlocos && tipoResultado === 'blocos' && blocosResultantes.length >= 2 && !saveBlocosMutation.isPending;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Scissors className="h-6 w-6" />
          {t('production.pageTitle')}
        </h1>
        <p className="text-muted-foreground">{t('production.pageSubtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('production.blocoOrigem.title')}</CardTitle>
          <CardDescription>{t('production.blocoOrigem.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2">
            <Input
              placeholder={t('production.blocoOrigem.placeholder')}
              value={idMm}
              onChange={e => setIdMm(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && searchBloco()}
              className="max-w-xs"
            />
            <Button onClick={searchBloco} disabled={isSearching || !idMm.trim()}>
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span className="ml-2">{t('production.pesquisar')}</span>
            </Button>
          </div>

          {notFound && (
            <p className="text-sm text-destructive mt-2">{t('production.notFound', { id: idMm })}</p>
          )}

          {bloco && (
            <div className="mt-4 p-4 rounded-lg border bg-muted/30">
              <div className="flex items-center gap-2 mb-3">
                <Badge variant="outline" className="text-sm">{bloco.id_mm}</Badge>
                <Badge>{bloco.parque}</Badge>
                {bloco.variedade && <span className="text-sm text-muted-foreground">{bloco.variedade}</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground">{t('production.comprimento')}</span>
                  <p className="font-medium">{bloco.comprimento ?? '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t('production.largura')}</span>
                  <p className="font-medium">{bloco.largura ?? '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t('production.altura')}</span>
                  <p className="font-medium">{bloco.altura ?? '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t('production.pesoKg')}</span>
                  <p className="font-medium">{bloco.quantidade_kg != null ? formatTons(bloco.quantidade_kg) : '—'}</p>
                </div>
              </div>
              {(bloco.foto1_url || bloco.foto2_url) && (
                <div className="flex gap-2 mt-3">
                  {bloco.foto1_url && <img src={bloco.foto1_url} alt="Foto 1" className="h-20 w-20 object-cover rounded border" />}
                  {bloco.foto2_url && <img src={bloco.foto2_url} alt="Foto 2" className="h-20 w-20 object-cover rounded border" />}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {bloco && !podeProduzir && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-lg text-destructive">
              {grantPendente ? 'A verificar autorizações' : motivoChapas === 'parque_nao_produtivo' ? 'Bloco fora do parque de produção' : 'Sem autorização neste parque'}
            </CardTitle>
            <CardDescription>
              {mensagemBloqueio(motivoChapas, 'chapas')}
              {motivoChapas === 'sem_autorizacao_parque' && !grantPendente && (
                <> O teu parque atual é <strong>{userLocal?.codigo ?? '—'}</strong>.</>
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {bloco && podeProduzir && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Tipo de resultado</CardTitle>
              <CardDescription>Escolhe o que resultou desta produção.</CardDescription>
            </CardHeader>
            <CardContent>
              <RadioGroup
                value={tipoResultado}
                onValueChange={v => {
                  const val = v as 'chapas' | 'blocos';
                  setTipoResultado(val);
                  if (val === 'blocos' && blocosResultantes.length === 0) {
                    setBlocosResultantes([makeBlocoResultante(0, bloco), makeBlocoResultante(1, bloco)]);
                  }
                }}
              >
                <div className={`flex items-start gap-3 p-3 rounded-lg border ${podeChapas ? 'hover:bg-muted/50 cursor-pointer' : 'opacity-50'}`}>
                  <RadioGroupItem value="chapas" id="res-chapas" className="mt-1" disabled={!podeChapas} />
                  <div>
                    <Label htmlFor="res-chapas" className="font-medium cursor-pointer flex items-center gap-2">
                      <Layers className="h-4 w-4" /> Chapas
                    </Label>
                    <p className="text-sm text-muted-foreground">Bloco serrado em chapas (pargas).</p>
                  </div>
                </div>
                <div className={`flex items-start gap-3 p-3 rounded-lg border ${podeBlocos ? 'hover:bg-muted/50 cursor-pointer' : 'opacity-50'}`}>
                  <RadioGroupItem value="blocos" id="res-blocos" className="mt-1" disabled={!podeBlocos} />
                  <div>
                    <Label htmlFor="res-blocos" className="font-medium cursor-pointer flex items-center gap-2">
                      <Boxes className="h-4 w-4" /> Blocos
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      {podeBlocos ? 'Bloco dividido em blocos menores.' : 'Divisão em blocos não disponível neste parque ou sem autorização.'}
                    </p>
                  </div>
                </div>
              </RadioGroup>
            </CardContent>
          </Card>

          {tipoResultado && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('production.dadosProducao')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <Label>{t('production.data')}</Label>
                    <Input type="date" value={data} onChange={e => setData(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('production.numLinha')}</Label>
                    <Select value={linha} onValueChange={setLinha}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('production.linhaPlaceholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        {LINHAS_OPTIONS.map(l => (
                          <SelectItem key={l} value={l}>{l}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>{t('production.gps')}</Label>
                    <div className="flex gap-2">
                      <Input placeholder="Lat" value={latitude} onChange={e => setLatitude(e.target.value)} className="flex-1" />
                      <Input placeholder="Lng" value={longitude} onChange={e => setLongitude(e.target.value)} className="flex-1" />
                      <Button variant="outline" size="icon" onClick={getLocation} title={t('production.gpsTitle')}>
                        <MapPin className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {tipoResultado === 'chapas' && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t('production.pargas.title')}</CardTitle>
                  <CardDescription>{t('production.pargas.description')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {pargas.map((parga, idx) => (
                    <div key={idx}>
                      {idx > 0 && <Separator className="mb-4" />}
                      <h4 className="font-semibold mb-3 flex items-center gap-2">
                        <Badge variant="secondary">{t('production.parga', { n: idx + 1 })}</Badge>
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.qtdChapas')}</Label>
                          <Input
                            type="number"
                            min={0}
                            value={parga.quantidade ?? ''}
                            onChange={e => updateParga(idx, 'quantidade', e.target.value ? Number(e.target.value) : null)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.comprimento')}</Label>
                          <Input
                            type="number"
                            min={0}
                            value={parga.comprimento ?? ''}
                            onChange={e => updateParga(idx, 'comprimento', e.target.value ? Number(e.target.value) : null)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.altura')}</Label>
                          <Input
                            type="number"
                            min={0}
                            value={parga.altura ?? ''}
                            onChange={e => updateParga(idx, 'altura', e.target.value ? Number(e.target.value) : null)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.espessura')}</Label>
                          <Input
                            type="number"
                            min={0}
                            value={parga.espessura ?? ''}
                            onChange={e => updateParga(idx, 'espessura', e.target.value ? Number(e.target.value) : null)}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 mt-3">
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.fotoPrimeira')}</Label>
                          {parga.foto_primeira ? (
                            <div className="relative">
                              <img src={parga.foto_primeira} alt="Primeira" className="h-24 w-full object-cover rounded border" />
                              <button onClick={() => updateParga(idx, 'foto_primeira', null)} className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 text-xs">✕</button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-1 h-24">
                              <label className="flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer hover:border-primary text-muted-foreground text-xs gap-1">
                                {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Camera className="h-4 w-4" /><span>{t('production.camera')}</span></>}
                                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(idx, 'foto_primeira', f); e.target.value = ''; }} />
                              </label>
                              <label className="flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer hover:border-primary text-muted-foreground text-xs gap-1">
                                <Upload className="h-4 w-4" /><span>{t('production.galeria')}</span>
                                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(idx, 'foto_primeira', f); e.target.value = ''; }} />
                              </label>
                            </div>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t('production.fotoUltima')}</Label>
                          {parga.foto_ultima ? (
                            <div className="relative">
                              <img src={parga.foto_ultima} alt="Última" className="h-24 w-full object-cover rounded border" />
                              <button onClick={() => updateParga(idx, 'foto_ultima', null)} className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 text-xs">✕</button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-1 h-24">
                              <label className="flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer hover:border-primary text-muted-foreground text-xs gap-1">
                                {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Camera className="h-4 w-4" /><span>{t('production.camera')}</span></>}
                                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(idx, 'foto_ultima', f); e.target.value = ''; }} />
                              </label>
                              <label className="flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer hover:border-primary text-muted-foreground text-xs gap-1">
                                <Upload className="h-4 w-4" /><span>{t('production.galeria')}</span>
                                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(idx, 'foto_ultima', f); e.target.value = ''; }} />
                              </label>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t('production.tipoCorte.title')}</CardTitle>
                  <CardDescription>{t('production.tipoCorte.description')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <RadioGroup value={tipoCorte} onValueChange={v => setTipoCorte(v as 'total' | 'parcial')}>
                    <div className="flex items-start gap-3 p-3 rounded-lg border hover:bg-muted/50 cursor-pointer">
                      <RadioGroupItem value="total" id="corte-total" className="mt-1" />
                      <div>
                        <Label htmlFor="corte-total" className="font-medium cursor-pointer">{t('production.corteTotal.label')}</Label>
                        <p className="text-sm text-muted-foreground">{t('production.corteTotal.desc')}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg border hover:bg-muted/50 cursor-pointer">
                      <RadioGroupItem value="parcial" id="corte-parcial" className="mt-1" />
                      <div>
                        <Label htmlFor="corte-parcial" className="font-medium cursor-pointer">{t('production.corteParcial.label')}</Label>
                        <p className="text-sm text-muted-foreground">{t('production.corteParcial.desc')}</p>
                      </div>
                    </div>
                  </RadioGroup>
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button size="lg" onClick={() => saveMutation.mutate()} disabled={!canSaveChapas}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  {t('production.guardarProducao')}
                </Button>
              </div>
            </>
          )}

          {tipoResultado === 'blocos' && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Divisão em blocos</CardTitle>
                  <CardDescription>
                    Indica em quantos blocos o original foi dividido e as dimensões/peso de cada um.
                    Peso pré-calculado por defeito (volume × 2750 kg/m³) — pode ser ajustado.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-end gap-3">
                    <div className="space-y-1">
                      <Label>Nº de blocos resultantes</Label>
                      <Input
                        type="number"
                        min={2}
                        className="w-32"
                        value={blocosResultantes.length || ''}
                        onChange={e => setNumBlocos(Number(e.target.value) || 0)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setBlocosResultantes(prev => [...prev, makeBlocoResultante(prev.length, bloco)])}
                    >
                      <Plus className="h-4 w-4 mr-1" /> Adicionar
                    </Button>
                  </div>

                  {blocosResultantes.map((b, idx) => (
                    <div key={idx} className="p-4 rounded-lg border bg-muted/20 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge>{bloco.id_mm}{b.suffix}</Badge>
                          <span className="text-sm text-muted-foreground">Bloco resultante {idx + 1}</span>
                        </div>
                        {(() => {
                          const ocup = idsOcupados.filter(e => e.id_mm.toUpperCase() === `${bloco.id_mm}${b.suffix}`.toUpperCase());
                          if (!ocup.length) return null;
                          const livre = proximoSufixoLivre(idx);
                          return (
                            <div className="basis-full order-last text-sm rounded-md border border-destructive/40 bg-destructive/5 p-2 space-y-1">
                              {ocup.map(e => (
                                <div key={`${e.tipo}-${e.id}`}>
                                  Já existe um {e.tipo} {e.id_mm} no parque {e.parque}
                                  {e.variedade ? ` · ${e.variedade}` : ''}{e.dimensoes ? ` · ${e.dimensoes}` : ''} · {e.quantidade} · {e.ativo ? 'em stock' : 'sem stock — consumido/vendido'}
                                </div>
                              ))}
                              {livre && (
                                <Button type="button" size="sm" variant="outline" onClick={() => updateBlocoResultante(idx, { suffix: livre })}>
                                  Usar {bloco.id_mm}{livre} (próximo livre)
                                </Button>
                              )}
                            </div>
                          );
                        })()}
                        {blocosResultantes.length > 2 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setBlocosResultantes(prev => prev.filter((_, i) => i !== idx).map((x, i) => ({ ...x, suffix: suffixFor(i) })))}
                            title="Remover"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Comprimento (cm)</Label>
                          <Input
                            type="number"
                            min={0}
                            value={b.comprimento ?? ''}
                            onChange={e => updateBlocoResultante(idx, { comprimento: e.target.value ? Number(e.target.value) : null })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Largura (cm)</Label>
                          <Input
                            type="number"
                            min={0}
                            value={b.largura ?? ''}
                            onChange={e => updateBlocoResultante(idx, { largura: e.target.value ? Number(e.target.value) : null })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Altura (cm)</Label>
                          <Input
                            type="number"
                            min={0}
                            value={b.altura ?? ''}
                            onChange={e => updateBlocoResultante(idx, { altura: e.target.value ? Number(e.target.value) : null })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Peso (t) {!b.pesoManual && b.peso_kg != null && <span className="text-muted-foreground">(auto)</span>}</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.001"
                            value={b.peso_kg != null ? String(kgToTons(b.peso_kg)) : ''}
                            onChange={e => {
                              const v = tonsToKg(e.target.value);
                              setBlocosResultantes(prev => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], peso_kg: v, pesoManual: true };
                                return next;
                              });
                            }}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Variedade</Label>
                          <Input
                            value={b.variedade}
                            onChange={e => updateBlocoResultante(idx, { variedade: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Preço unitário (€/kg)</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={b.preco_unitario ?? ''}
                            onChange={e => updateBlocoResultante(idx, { preco_unitario: e.target.value ? Number(e.target.value) : null })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Parque</Label>
                          <Input
                            value={b.parque}
                            onChange={e => updateBlocoResultante(idx, { parque: e.target.value.toUpperCase() })}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button size="lg" onClick={() => saveBlocosMutation.mutate()} disabled={!canSaveBlocos}>
                  {saveBlocosMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Guardar divisão
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
