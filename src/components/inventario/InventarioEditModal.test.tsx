import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import InventarioEditModal from './InventarioEditModal';
import pt from '@/i18n/app/pt.json';
import type { Chapa } from '@/types/inventario';

const mocks = vi.hoisted(() => ({
  superadmin: true, operador: false,
  update: vi.fn(), eq: vi.fn(), error: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAdmin: !mocks.operador, isSuperadmin: mocks.superadmin, isOperador: mocks.operador }) }));
vi.mock('@/hooks/useSupabaseEmpresa', () => ({ useSupabaseEmpresa: () => ({ from: () => ({ update: mocks.update }) }) }));
vi.mock('@/hooks/useImageUpload', () => ({ useImageUpload: () => ({ uploadImage: vi.fn(), isUploading: false }) }));
vi.mock('@/hooks/useAppT', () => ({ useAppT: () => (key: string) => key.split('.').reduce((value: any, part) => value?.[part], pt) ?? key }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: mocks.error } }));

const chapa = { id: 'test-chapa', id_mm: '2697', parque: 'MM003', num_chapas: 14, quantidade_m2: 45.36, largura: 2.4, altura: 1.35, preco_unitario: 18.125 } as Chapa;

function openModal(photosOnly = false) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <InventarioEditModal forma="chapa" data={chapa} itemId={chapa.id} photosOnly={photosOnly} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: /^Editar$/ }));
}

beforeEach(() => {
  mocks.superadmin = true;
  mocks.operador = false;
  vi.clearAllMocks();
  mocks.eq.mockResolvedValue({ error: null });
  mocks.update.mockReturnValue({ eq: mocks.eq });
});
afterEach(cleanup);

describe('editar quantidades na ficha', () => {
  it('superadmin consegue gravar nº e área explícitos', async () => {
    openModal();
    expect(screen.getByLabelText('Nº Chapas')).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Nº Chapas'), { target: { value: '10' } });
    expect(screen.getByLabelText('Área (m²)')).toHaveValue(32.4);
    fireEvent.change(screen.getByLabelText('Área (m²)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ num_chapas: 10, quantidade_m2: 30, valor_inventario: 543.75 }));
    expect(mocks.eq).toHaveBeenCalledWith('id', chapa.id);
  });

  it.each(['admin', 'operador', 'photosOnly'])('mantém os totais bloqueados para %s', (role) => {
    mocks.superadmin = role === 'photosOnly';
    mocks.operador = role === 'operador';
    openModal(role === 'photosOnly');
    expect(screen.getByLabelText('Nº Chapas')).toBeDisabled();
    expect(screen.getByLabelText('Área (m²)')).toBeDisabled();
  });

  it('não envia uma correção a zero e mantém o formulário aberto', () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Nº Chapas'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/ }));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(pt.inventory.edit.invalidSlabQuantity);
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('editar apenas fornecedor continua a não reenviar quantidades', async () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Fornecedor'), { target: { value: 'Novo' } });
    fireEvent.click(screen.getByRole('button', { name: /^Guardar$/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ fornecedor: 'Novo' }));
  });
});