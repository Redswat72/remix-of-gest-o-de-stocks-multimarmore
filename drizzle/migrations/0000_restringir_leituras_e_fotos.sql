-- clientes
DROP POLICY IF EXISTS "Todos autenticados podem ver clientes" ON public.clientes;
CREATE POLICY "Admin e comercial podem ver clientes" ON public.clientes
FOR SELECT TO authenticated
USING (
  (select public.is_admin_or_above((select auth.uid())))
  OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
);

-- profiles: fica a política existente (próprio perfil ou admin)
DROP POLICY IF EXISTS "Todos autenticados podem ver profiles basico" ON public.profiles;

-- movimentos
DROP POLICY IF EXISTS "Todos autenticados podem ver movimentos" ON public.movimentos;
CREATE POLICY "Ver movimentos por papel ou parque" ON public.movimentos
FOR SELECT TO authenticated
USING (
  (select public.is_admin_or_above((select auth.uid())))
  OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
  OR operador_id = (select auth.uid())
  OR local_origem_id = (select public.get_user_local((select auth.uid())))
  OR local_destino_id = (select public.get_user_local((select auth.uid())))
);

-- stock
DROP POLICY IF EXISTS "Todos autenticados podem ver stock" ON public.stock;
CREATE POLICY "Ver stock por papel ou parque" ON public.stock
FOR SELECT TO authenticated
USING (
  (select public.is_admin_or_above((select auth.uid())))
  OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
  OR local_id = (select public.get_user_local((select auth.uid())))
);

-- adendas: visíveis a quem vê o movimento (a subconsulta respeita as regras de movimentos)
DROP POLICY IF EXISTS "Utilizadores autenticados podem ver adendas" ON public.movimento_adendas;
CREATE POLICY "Ver adendas dos movimentos visiveis" ON public.movimento_adendas
FOR SELECT TO authenticated
USING (
  (select public.is_admin_or_above((select auth.uid())))
  OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
  OR movimento_id IN (SELECT m.id FROM public.movimentos m)
);

-- anexos: visíveis a quem vê a adenda
DROP POLICY IF EXISTS "Utilizadores autenticados podem ver anexos de adendas" ON public.movimento_anexos;
CREATE POLICY "Ver anexos das adendas visiveis" ON public.movimento_anexos
FOR SELECT TO authenticated
USING (
  (select public.is_admin_or_above((select auth.uid())))
  OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
  OR adenda_id IN (SELECT a.id FROM public.movimento_adendas a)
);

-- ficheiros de anexos
DROP POLICY IF EXISTS "Utilizadores autenticados podem ver objetos de anexos" ON storage.objects;
CREATE POLICY "Admin comercial ou dono podem ver objetos de anexos" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'movimentos_anexos'
  AND (
    owner_id = (select auth.uid())::text
    OR (select public.is_admin_or_above((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'area_comercial'::public.app_role))
  )
);

-- update_item_fotos sem SQL dinâmico
CREATE OR REPLACE FUNCTION public.update_item_fotos(p_tabela text, p_id uuid, p_fotos jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin_or_above(auth.uid()) OR public.has_role(auth.uid(), 'area_comercial')) THEN
    RAISE EXCEPTION 'Sem permissão para atualizar fotografias';
  END IF;

  IF p_fotos IS NULL OR jsonb_typeof(p_fotos) <> 'object' THEN
    RETURN;
  END IF;

  IF p_tabela = 'blocos' THEN
    UPDATE public.blocos SET
      foto1_url = CASE WHEN p_fotos ? 'foto1_url' THEN p_fotos ->> 'foto1_url' ELSE foto1_url END,
      foto2_url = CASE WHEN p_fotos ? 'foto2_url' THEN p_fotos ->> 'foto2_url' ELSE foto2_url END,
      foto3_url = CASE WHEN p_fotos ? 'foto3_url' THEN p_fotos ->> 'foto3_url' ELSE foto3_url END
    WHERE id = p_id;
  ELSIF p_tabela = 'chapas' THEN
    UPDATE public.chapas SET
      parga1_foto_primeira = CASE WHEN p_fotos ? 'parga1_foto_primeira' THEN p_fotos ->> 'parga1_foto_primeira' ELSE parga1_foto_primeira END,
      parga1_foto_ultima   = CASE WHEN p_fotos ? 'parga1_foto_ultima'   THEN p_fotos ->> 'parga1_foto_ultima'   ELSE parga1_foto_ultima END,
      parga2_foto_primeira = CASE WHEN p_fotos ? 'parga2_foto_primeira' THEN p_fotos ->> 'parga2_foto_primeira' ELSE parga2_foto_primeira END,
      parga2_foto_ultima   = CASE WHEN p_fotos ? 'parga2_foto_ultima'   THEN p_fotos ->> 'parga2_foto_ultima'   ELSE parga2_foto_ultima END,
      parga3_foto_primeira = CASE WHEN p_fotos ? 'parga3_foto_primeira' THEN p_fotos ->> 'parga3_foto_primeira' ELSE parga3_foto_primeira END,
      parga3_foto_ultima   = CASE WHEN p_fotos ? 'parga3_foto_ultima'   THEN p_fotos ->> 'parga3_foto_ultima'   ELSE parga3_foto_ultima END,
      parga4_foto_primeira = CASE WHEN p_fotos ? 'parga4_foto_primeira' THEN p_fotos ->> 'parga4_foto_primeira' ELSE parga4_foto_primeira END,
      parga4_foto_ultima   = CASE WHEN p_fotos ? 'parga4_foto_ultima'   THEN p_fotos ->> 'parga4_foto_ultima'   ELSE parga4_foto_ultima END
    WHERE id = p_id;
  ELSIF p_tabela = 'ladrilho' THEN
    UPDATE public.ladrilho SET
      foto_amostra_url = CASE WHEN p_fotos ? 'foto_amostra_url' THEN p_fotos ->> 'foto_amostra_url' ELSE foto_amostra_url END,
      foto1_url = CASE WHEN p_fotos ? 'foto1_url' THEN p_fotos ->> 'foto1_url' ELSE foto1_url END,
      foto2_url = CASE WHEN p_fotos ? 'foto2_url' THEN p_fotos ->> 'foto2_url' ELSE foto2_url END
    WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Tabela inválida';
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.update_item_fotos(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_item_fotos(text, uuid, jsonb) TO authenticated, service_role;