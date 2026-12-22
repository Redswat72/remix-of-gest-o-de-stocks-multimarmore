import { prepararEdicaoChapa, campoInalterado, podeEditarTotalChapa } from '@/lib/chapaEdicao';
import { useState, useRef } from 'react';
import { formatTons, kgToTons, tonsToKg } from '@/lib/blocoPeso';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Upload, X, Loader2, Image as ImageIcon, Trash2, Camera, Lock } from 'lucide-react';
import { useSupabaseEmpresa } from '@/hooks/useSupabaseEmpresa';
import { useImageUpload } from '@/hooks/useImageUpload';
import { useAuth } from '@/hooks/useAuth';
import { useAppT } from '@/hooks/useAppT';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { Bloco, Chapa, Ladrilho } from '@/types/inventario';

type FormaInventario = 'bloco' | 'chapa' | 'ladrilho';

interface PhotoSlot {
  label: string;
  field: string;
  currentUrl: string | null;
}

function getPhotoSlots(forma: FormaInventario, data: Bloco | Chapa | Ladrilho, t: (key: string, opts?: any) => string): PhotoSlot[] {
  if (forma === 'bloco') {
    const d = data as Bloco;
    return [
      { label: t('movements.fotoN', { n: 1 }), field: 'foto1_url', currentUrl: d.foto1_url },
      { label: t('movements.fotoN', { n: 2 }), field: 'foto2_url', currentUrl: d.foto2_url },
      { label: t('movements.fotoN', { n: 3 }), field: 'foto3_url', currentUrl: d.foto3_url },
      { label: t('movements.fotoN', { n: 4 }), field: 'foto4_url', currentUrl: d.foto4_url },
    ];
  }
  if (forma === 'chapa') {
    const d = data as Chapa;
    const slots: PhotoSlot[] = [];
    for (let i = 1; i <= 4; i++) {
      const nome = d[`parga${i}_nome` as keyof Chapa] as string | null;
      if (nome || i <= 2) {
        slots.push({
          label: t('inventory.detail.pargaFirst', { n: i }),
          field: `parga${i}_foto_primeira`,
          currentUrl: d[`parga${i}_foto_primeira` as keyof Chapa] as string | null,
        });
        slots.push({
          label: t('inventory.detail.pargaLast', { n: i }),
          field: `parga${i}_foto_ultima`,
          currentUrl: d[`parga${i}_foto_ultima` as keyof Chapa] as string | null,
        });
      }
    }
    return slots;
  }
  const d = data as Ladrilho;
  return [
    { label: t('inventory.detail.photoSample'), field: 'foto_amostra_url', currentUrl: d.foto_amostra_url },
  ];
}

type EditableField = {
  label: string;
  field: string;
  value: string | number | null;
  type: 'text' | 'number' | 'date';
  operadorEditable?: boolean;
  /** Campo calculado; correção manual exclusiva do superadmin */
  computed?: boolean;
};

function toDateInput(v: unknown): string | null {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function getEditableFields(forma: FormaInventario, data: Bloco | Chapa | Ladrilho, t: (key: string) => string): EditableField[] {
  if (forma === 'bloco') {
    const d = data as Bloco;
    return [
      { label: t('inventory.edit.fields.variety'), field: 'variedade', value: d.variedade, type: 'text' },
      { label: t('inventory.edit.fields.yard'), field: 'parque', value: d.parque, type: 'text' },
      { label: t('inventory.edit.fields.row'), field: 'linha', value: d.linha, type: 'text', operadorEditable: true },
      { label: t('inventory.edit.fields.origin'), field: 'bloco_origem', value: d.bloco_origem, type: 'text' },
      { label: t('inventory.edit.fields.supplier'), field: 'fornecedor', value: d.fornecedor, type: 'text' },
      { label: t('inventory.edit.fields.entryDate'), field: 'entrada_stock', value: toDateInput(d.entrada_stock), type: 'date' },
      { label: t('inventory.edit.fields.lengthCm'), field: 'comprimento', value: d.comprimento, type: 'number', operadorEditable: true },
      { label: t('inventory.edit.fields.widthCm'), field: 'largura', value: d.largura, type: 'number', operadorEditable: true },
      { label: t('inventory.edit.fields.heightCm'), field: 'altura', value: d.altura, type: 'number', operadorEditable: true },
      { label: t('inventory.edit.fields.weightTons'), field: 'quantidade_kg', value: kgToTons(d.quantidade_kg), type: 'number', operadorEditable: true },
      { label: t('inventory.edit.fields.pricePerKg'), field: 'preco_unitario', value: d.preco_unitario, type: 'number' },
    ];
  }
  if (forma === 'chapa') {
    const d = data as Chapa;
    const base: EditableField[] = [
      { label: t('inventory.edit.fields.variety'), field: 'variedade', value: d.variedade, type: 'text' },
      { label: t('inventory.edit.fields.yard'), field: 'parque', value: d.parque, type: 'text' },
      { label: t('inventory.edit.fields.row'), field: 'linha', value: d.linha, type: 'text', operadorEditable: true },
      { label: t('inventory.edit.fields.bundleId'), field: 'bundle_id', value: d.bundle_id, type: 'text' },
      { label: t('inventory.edit.fields.supplier'), field: 'fornecedor', value: d.fornecedor, type: 'text' },
      { label: t('inventory.edit.fields.entryDate'), field: 'entrada_stock', value: toDateInput((d as any).entrada_stock), type: 'date' },
      { label: t('inventory.edit.fields.numSlabs'), field: 'num_chapas', value: d.num_chapas, type: 'number', computed: true },
      { label: t('inventory.edit.fields.areaM2'), field: 'quantidade_m2', value: d.quantidade_m2, type: 'number', computed: true },
      { label: t('inventory.edit.fields.pricePerM2'), field: 'preco_unitario', value: d.preco_unitario, type: 'number' },
      { label: t('inventory.edit.fields.slabWidth'), field: 'largura', value: d.largura, type: 'number' },
      { label: t('inventory.edit.fields.slabHeight'), field: 'altura', value: d.altura, type: 'number' },
    ];
    const row = d as unknown as Record<string, unknown>;
    for (let i = 1; i <= 4; i++) {
      const nome = (row[`parga${i}_nome`] ?? null) as string | null;
      const qtd = (row[`parga${i}_quantidade`] ?? null) as number | null;
      const cmp = (row[`parga${i}_comprimento`] ?? null) as number | null;
      const alt = (row[`parga${i}_altura`] ?? null) as number | null;
      const esp = (row[`parga${i}_espessura`] ?? null) as number | null;
      base.push({ label: `Parga ${i} — ${t('inventory.edit.fields.quantity') || 'Quantidade'}`, field: `parga${i}_quantidade`, value: qtd, type: 'number' });
      base.push({ label: `Parga ${i} — ${t('inventory.edit.fields.lengthCm')}`, field: `parga${i}_comprimento`, value: cmp, type: 'number' });
      base.push({ label: `Parga ${i} — ${t('inventory.edit.fields.heightCm')}`, field: `parga${i}_altura`, value: alt, type: 'number' });
      base.push({
        label: `Parga ${i} — ${t('inventory.edit.fields.thicknessCm') || 'Espessura (cm)'}`,
        field: `parga${i}_espessura`,
        value: esp,
        type: 'number',
        operadorEditable: !!(nome || qtd != null || cmp != null || alt != null || esp != null),
      });
    }
    return base;
  }
  const d = data as Ladrilho;
  const l = d as unknown as Record<string, unknown>;
  return [
    { label: t('inventory.edit.fields.variety'), field: 'variedade', value: d.variedade, type: 'text' },
    { label: t('inventory.edit.fields.yard'), field: 'parque', value: d.parque, type: 'text' },
    { label: t('inventory.edit.fields.row'), field: 'linha', value: d.linha, type: 'text', operadorEditable: true },
    { label: t('inventory.edit.fields.supplier'), field: 'fornecedor', value: (d as any).fornecedor ?? null, type: 'text' },
    { label: t('inventory.edit.fields.entryDate'), field: 'entrada_stock', value: toDateInput((d as any).entrada_stock), type: 'date' },
    { label: t('inventory.edit.fields.dimensions'), field: 'dimensoes', value: d.dimensoes, type: 'text' },
    { label: t('inventory.edit.fields.lengthCm'), field: 'comprimento', value: (l.comprimento ?? null) as number | null, type: 'number' },
    { label: t('inventory.edit.fields.widthCm'), field: 'largura', value: (l.largura ?? null) as number | null, type: 'number' },
    { label: t('inventory.edit.fields.heightCm'), field: 'altura', value: (l.altura ?? null) as number | null, type: 'number' },
    { label: t('inventory.edit.fields.thicknessCm') || 'Espessura (cm)', field: 'espessura', value: (l.espessura ?? null) as number | null, type: 'number' },
    { label: t('inventory.edit.fields.numPieces'), field: 'num_pecas', value: d.num_pecas, type: 'number' },
    { label: t('inventory.edit.fields.areaM2'), field: 'quantidade_m2', value: d.quantidade_m2, type: 'number' },
    { label: t('inventory.edit.fields.pricePerM2'), field: 'preco_unitario', value: d.preco_unitario, type: 'number' },
  ];
}


interface InventarioEditModalProps {
  forma: FormaInventario;
  data: Bloco | Chapa | Ladrilho;
  itemId: string;
  photosOnly?: boolean;
}

const PHOTO_FIELDS = new Set([
  'foto1_url', 'foto2_url', 'foto3_url', 'foto4_url', 'foto_amostra_url',
  'parga1_foto_primeira', 'parga1_foto_ultima',
  'parga2_foto_primeira', 'parga2_foto_ultima',
  'parga3_foto_primeira', 'parga3_foto_ultima',
  'parga4_foto_primeira', 'parga4_foto_ultima',
]);

export default function InventarioEditModal({ forma, data, itemId, photosOnly = false }: InventarioEditModalProps) {
  const t = useAppT();
  const [open, setOpen] = useState(false);
  const supabase = useSupabaseEmpresa();
  const queryClient = useQueryClient();
  const { uploadImage, isUploading } = useImageUpload();
  const { isAdmin, isSuperadmin, isOperador: isOperadorRole } = useAuth();
  const isOperador = !photosOnly && isOperadorRole && !isAdmin;
  const podeEditarTotais = podeEditarTotalChapa(isSuperadmin, photosOnly);

  const tableName = forma === 'bloco' ? 'blocos' : forma === 'chapa' ? 'chapas' : 'ladrilho';

  const editableFields = getEditableFields(forma, data, t);
  const photoSlots = getPhotoSlots(forma, data, t);

  const [fieldValues, setFieldValues] = useState<Record<string, string | number | null>>(() => {
    const vals: Record<string, string | number | null> = {};
    editableFields.forEach(f => { vals[f.field] = f.value; });
    return vals;
  });

  const [photoUrls, setPhotoUrls] = useState<Record<string, string | null>>(() => {
    const vals: Record<string, string | null> = {};
    photoSlots.forEach(s => { vals[s.field] = s.currentUrl; });
    return vals;
  });

  // Pré-visualização dos totais da chapa enquanto se editam as medidas
  const totaisChapa = (() => {
    if (forma !== 'chapa' || photosOnly) return {} as Record<string, unknown>;
    const alterados: Record<string, unknown> = {};
    editableFields.forEach(f => {
      if ((f.computed && !podeEditarTotais) || f.type !== 'number') return;
      const v = fieldValues[f.field];
      if (campoInalterado(v, f.value)) return;
      alterados[f.field] = v != null && v !== '' ? Number(v) : null;
    });
    try {
      return prepararEdicaoChapa(data as unknown as Record<string, unknown>, alterados, podeEditarTotais);
    } catch {
      return {} as Record<string, unknown>;
    }
  })();

  const updateMutation = useMutation({
    mutationFn: async (updates: Record<string, unknown>) => {
      if (photosOnly) {
        const fotos: Record<string, unknown> = {};
        Object.entries(updates).forEach(([k, v]) => {
          if (PHOTO_FIELDS.has(k)) fotos[k] = v;
        });
        const { error } = await supabase.rpc('update_item_fotos', {
          p_tabela: tableName,
          p_id: itemId,
          p_fotos: fotos,
        });
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from(tableName)
        .update(updates)
        .eq('id', itemId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventario-ficha', forma, itemId] });
      queryClient.invalidateQueries({ queryKey: ['blocos-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['chapas-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['ladrilho-unificado'] });
      queryClient.invalidateQueries({ queryKey: ['stock-unificado'] });
      toast.success(t('inventory.edit.updatedSuccess'));
      setOpen(false);
    },
    onError: (err: Error) => {
      toast.error(t('inventory.edit.updateErrorPrefix') + err.message);
    },
  });

  const handlePhotoUpload = async (field: string, file: File) => {
    const idRef = forma === 'bloco' ? (data as Bloco).id_mm : forma === 'chapa' ? (data as Chapa).id_mm : (data as Ladrilho).id_mm || itemId;

    const result = await uploadImage(file, {
      bucket: 'produtos',
      naming: { type: 'produto', idmm: `${forma}_${idRef}`, slot: 'F1' },
      imageMode: 'operacional',
    });

    if (result) {
      setPhotoUrls(prev => ({ ...prev, [field]: result.url }));
      toast.success(t('inventory.edit.uploadPhotoSuccess'));
    }
  };

  const handleSave = () => {
    const updates: Record<string, unknown> = {};

    if (photosOnly) {
      photoSlots.forEach(s => {
        updates[s.field] = photoUrls[s.field] || null;
      });
      updateMutation.mutate(updates);
      return;
    }

    editableFields.forEach(f => {
      if (f.computed && !podeEditarTotais) return;
      if (isOperador && !f.operadorEditable) return;
      const newVal = fieldValues[f.field];
      // Só se grava o que foi alterado: um campo intocado nunca é reescrito
      // (evita apagar datas em formato antigo ou totais vindos da importação).
      // O peso do bloco segue sempre, por causa da regra de medição pendente.
      const pesoBloco = f.field === 'quantidade_kg' && forma === 'bloco';
      if (!pesoBloco && campoInalterado(newVal, f.value)) return;
      if (f.type === 'number') {
        updates[f.field] = f.field === 'quantidade_kg' && forma === 'bloco'
          ? tonsToKg(newVal as string | number | null)
          : newVal != null && newVal !== '' ? Number(newVal) : null;
      } else if (f.type === 'date') {
        updates[f.field] = newVal ? String(newVal) : null;
      } else {
        updates[f.field] = newVal || null;
      }

    });

    // Recálculos automáticos
    const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
    const current = (field: string) =>
      field in updates ? num(updates[field]) : num((data as unknown as Record<string, unknown>)[field]);
    const preco = current('preco_unitario');

    if (forma === 'chapa') {
      try {
        const seguros = prepararEdicaoChapa(data as unknown as Record<string, unknown>, updates, podeEditarTotais);
        Object.keys(updates).forEach(k => { if (!(k in seguros)) delete updates[k]; });
        Object.assign(updates, seguros);
      } catch {
        toast.error(t('inventory.edit.invalidSlabQuantity'));
        return;
      }
    } else if (forma === 'bloco') {
      const kg = current('quantidade_kg');
      // Um bloco ativo sem peso deixaria de contar como disponível (isBlocoDisponivel):
      // peso vazio → medição pendente (continua visível); peso > 0 → medição fechada.
      // Zero explícito fica como está (bloco consumido).
      if ('quantidade_kg' in updates) {
        if (kg == null) updates.medicao_pendente = true;
        else if (kg > 0 && (data as Bloco).medicao_pendente === true) updates.medicao_pendente = false;
      }
      updates.valor_inventario = kg != null && preco != null ? Number(((kg / 1000) * preco).toFixed(2)) : null;
    } else {
      const m2 = current('quantidade_m2');
      if ('preco_unitario' in updates || 'quantidade_m2' in updates) {
        updates.valor_inventario = m2 != null && preco != null ? Number((m2 * preco).toFixed(2)) : null;
      }
    }

    if (!isOperador) {
      photoSlots.forEach(s => {
        if ((photoUrls[s.field] || null) !== (s.currentUrl || null)) updates[s.field] = photoUrls[s.field] || null;
      });
    }

    if (Object.keys(updates).length === 0) {
      setOpen(false);
      return;
    }

    // As bases reais não têm todas as colunas em todas as tabelas (ex.: ladrilho sem `linha`).
    // Um campo que a ficha carregada não tem e que ficou vazio não é enviado, para não bloquear a gravação.
    const linhaAtual = data as unknown as Record<string, unknown>;
    Object.keys(updates).forEach(k => {
      const v = updates[k];
      if (!(k in linhaAtual) && (v == null || v === '' || k === 'medicao_pendente')) delete updates[k];
    });

    updateMutation.mutate(updates);
  };

  const editTitle = forma === 'bloco'
    ? t('inventory.edit.editBlock')
    : forma === 'chapa'
    ? t('inventory.edit.editSlab')
    : t('inventory.edit.editTile');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil className="h-4 w-4 mr-2" />
          {t('actions.edit')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editTitle}</DialogTitle>
          {isOperador && (
            <p className="text-xs text-muted-foreground">
              {t('inventory.edit.operatorNote')}
            </p>
          )}
          {photosOnly && (
            <p className="text-xs text-muted-foreground">
              {t('inventory.edit.photosOnlyNote', { defaultValue: 'Pode apenas gerir as fotografias deste registo.' })}
            </p>
          )}
          {forma === 'chapa' && podeEditarTotais && (
            <p className="text-xs text-muted-foreground">{t('inventory.edit.superadminQuantityNote')}</p>
          )}
        </DialogHeader>

        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {editableFields.map(f => {
              const locked = photosOnly || (!!f.computed && !podeEditarTotais) || (isOperador && !f.operadorEditable);
              return (
                <div key={f.field} className="space-y-1">
                  <Label htmlFor={`${itemId}-${f.field}`} className="flex items-center gap-1">
                    {f.label}
                    {locked && <Lock className="h-3 w-3 text-muted-foreground" />}
                  </Label>
                  <Input
                    id={`${itemId}-${f.field}`}
                    type={f.type}
                    value={(f.computed && campoInalterado(fieldValues[f.field], f.value) && f.field in totaisChapa ? (totaisChapa[f.field] as number) : fieldValues[f.field]) ?? ''}
                    disabled={locked}
                    className={cn(locked && 'bg-muted cursor-not-allowed opacity-60')}
                    onChange={e => setFieldValues(prev => ({
                      ...prev,
                      [f.field]: f.type === 'number' ? (e.target.value === '' ? null : e.target.value) : e.target.value,
                    }))}
                  />
                </div>
              );
            })}
          </div>

          <Separator />

          <div>
            <h3 className="font-semibold mb-3 flex items-center gap-2">
              <ImageIcon className="h-4 w-4" />
              {t('inventory.edit.photos')}
              {isOperador && !photosOnly && <Lock className="h-3 w-3 text-muted-foreground" />}
            </h3>
            {isOperador && !photosOnly ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {photoSlots.filter(s => photoUrls[s.field]).length === 0 ? (
                  <p className="text-sm text-muted-foreground col-span-full">{t('inventory.edit.noPhotos')}</p>
                ) : (
                  photoSlots
                    .filter(s => photoUrls[s.field])
                    .map(slot => (
                      <div key={slot.field} className="space-y-1">
                        <Label className="text-xs">{slot.label}</Label>
                        <img
                          src={photoUrls[slot.field] as string}
                          alt={slot.label}
                          className="w-full h-24 object-cover rounded-md border"
                        />
                      </div>
                    ))
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {photoSlots.map(slot => (
                  <PhotoUploadSlot
                    key={slot.field}
                    label={slot.label}
                    currentUrl={photoUrls[slot.field]}
                    onUpload={(file) => handlePhotoUpload(slot.field, file)}
                    onRemove={() => setPhotoUrls(prev => ({ ...prev, [slot.field]: null }))}
                    isUploading={isUploading}
                    cameraLabel={t('inventory.edit.camera')}
                    galleryLabel={t('inventory.edit.gallery')}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>{t('actions.cancel')}</Button>
            <Button onClick={handleSave} disabled={updateMutation.isPending || isUploading}>
              {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {t('actions.save')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PhotoUploadSlot({ label, currentUrl, onUpload, onRemove, isUploading, cameraLabel, galleryLabel }: {
  label: string;
  currentUrl: string | null;
  onUpload: (file: File) => void;
  onRemove: () => void;
  isUploading: boolean;
  cameraLabel: string;
  galleryLabel: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-2">
      <Label className="text-sm">{label}</Label>
      {currentUrl ? (
        <div className="relative group">
          <img src={currentUrl} alt={label} className="w-full h-32 object-cover rounded-md border" />
          <button
            onClick={onRemove}
            className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 h-32">
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            disabled={isUploading}
            className="border-2 border-dashed rounded-md flex flex-col items-center justify-center gap-1 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
          >
            {isUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            <span className="text-xs">{cameraLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
            className="border-2 border-dashed rounded-md flex flex-col items-center justify-center gap-1 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
          >
            <Upload className="h-5 w-5" />
            <span className="text-xs">{galleryLabel}</span>
          </button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
