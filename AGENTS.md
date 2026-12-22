# Project architecture rules

- Use shared inventory dimension formatters for list and Excel output so block and slab measurements stay consistent across the application.- Distinguish our yards from external service providers via `locais.tipo` and the shared helpers in `src/lib/locais.ts` (ParqueBadge, ParqueFiltroSelect, export labels), so provider stock is never summed into yard totals.

- Block weight is persisted in kg (`blocos.quantidade_kg`) and shown/entered in tonnes only via `src/lib/blocoPeso.ts`, so stored data and integrations never change unit.

- Block visibility in stock/product/search/store/export uses `isBlocoDisponivel` (src/lib/blocoDisponivel.ts: ativo not false and either kg > 0 or `medicao_pendente` true, the unmeasured remainder of a partial cut), so consumed blocks stay in DB/history but never appear as stock.

- Production permissions per yard go through the pure `verificarPermissaoProducao` (src/lib/permissoesProducao.ts); MM001 additionally requires an explicit grant row in the Multimarmore `permissoes_producao_parque` table, so role alone never authorises it. An admin holding that grant may produce slabs and split blocks in any yard; an MM001 operator with the grant and `tem_producao` may do both only in MM001.

- Measuring a partial-cut remainder goes through `buildMedicaoUpdate` (src/lib/blocoMedicao.ts): `medicao_pendente` is cleared only when a weight > 0 is saved, so a block never ends up neither pending nor weighted (which `isBlocoDisponivel` would hide).

- The inventory edit form sends only changed fields. Slab edits go through `prepararEdicaoChapa` (src/lib/chapaEdicao.ts): only superadmin can directly correct positive totals (integer slab count); explicit m² prevail, count changes recalculate area, and `protegerTotaisChapa` excludes empty/zero computed totals, because the real DB deactivates items at zero quantity.
