# Project architecture rules

- Use shared inventory dimension formatters for list and Excel output so block and slab measurements stay consistent across the application.- Distinguish our yards from external service providers via `locais.tipo` and the shared helpers in `src/lib/locais.ts` (ParqueBadge, ParqueFiltroSelect, export labels), so provider stock is never summed into yard totals.

- Block weight is persisted in kg (`blocos.quantidade_kg`) and shown/entered in tonnes only via `src/lib/blocoPeso.ts`, so stored data and integrations never change unit.

- Block visibility in stock/product/search/store/export uses `isBlocoDisponivel` (src/lib/blocoDisponivel.ts: ativo not false and either kg > 0 or `medicao_pendente` true, the unmeasured remainder of a partial cut), so consumed blocks stay in DB/history but never appear as stock.

- Production permissions per yard go through the pure `verificarPermissaoProducao` (src/lib/permissoesProducao.ts); MM001 additionally requires an explicit grant row in the Multimarmore `permissoes_producao_parque` table, so role alone never authorises it. An admin holding that grant may produce slabs and split blocks in any yard; an MM001 operator with the grant and `tem_producao` may do both only in MM001.

- Measuring a partial-cut remainder goes through `buildMedicaoUpdate` (src/lib/blocoMedicao.ts): `medicao_pendente` is cleared only when a weight > 0 is saved, so a block never ends up neither pending nor weighted (which `isBlocoDisponivel` would hide).

- The inventory edit form sends only the fields the user changed, and slab totals are recalculated only through `recalcularChapa` (src/lib/chapaEdicao.ts) when a parga, the slab's direct largura/altura or the price changes and never to zero (`protegerTotaisChapa` strips empty/zero totals before the write), because the real DB deactivates any item whose quantity reaches zero.
