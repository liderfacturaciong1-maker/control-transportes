-- Ejecutar una vez en Supabase SQL Editor. No modifica tablas de otros módulos.
BEGIN;
CREATE TABLE IF NOT EXISTS public.ct_preventa_permissions (
 user_id uuid PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE,
 can_view boolean NOT NULL DEFAULT false, can_edit boolean NOT NULL DEFAULT false,
 CHECK (NOT can_edit OR can_view)
);
CREATE TABLE IF NOT EXISTS public.ct_preventa_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fecha date NOT NULL,
 tipo text NOT NULL CHECK(tipo ~ '^[A-Z0-9 -]{1,80}$'), cantidad integer NOT NULL CHECK(cantidad>=0),
 ok_proceder time(0), en_wip time(0), impresos time(0), entregados time(0),
 creado_por uuid REFERENCES public.usuarios(id) ON DELETE SET NULL,
 modificado_por uuid REFERENCES public.usuarios(id) ON DELETE SET NULL,
 creado_en timestamptz NOT NULL DEFAULT now(), modificado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ct_preventa_fecha_idx ON public.ct_preventa_records(fecha DESC, creado_en DESC);
ALTER TABLE public.ct_preventa_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ct_preventa_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ct_preventa_permissions,public.ct_preventa_records FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ct_preventa_rights(p_pin text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE a public.usuarios%ROWTYPE; p public.ct_preventa_permissions%ROWTYPE;
BEGIN
 IF p_pin IS NULL OR p_pin !~ '^[0-9]{1,8}$' THEN RETURN '{"can_view":false,"can_edit":false,"is_admin":false}'::jsonb; END IF;
 SELECT * INTO a FROM public._transport_user_by_pin(p_pin);
 IF a.id IS NULL THEN RETURN '{"can_view":false,"can_edit":false,"is_admin":false}'::jsonb; END IF;
 SELECT * INTO p FROM public.ct_preventa_permissions WHERE user_id=a.id;
 RETURN jsonb_build_object('can_view',a.is_admin OR coalesce(p.can_view,false),'can_edit',a.is_admin OR coalesce(p.can_edit,false),'is_admin',a.is_admin,'user_name',a.name);
END;$$;
CREATE OR REPLACE FUNCTION public.ct_preventa_list(p_pin text,p_year integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE r jsonb;
BEGIN
 IF NOT (public.ct_preventa_rights(p_pin)->>'can_view')::boolean THEN RAISE EXCEPTION 'Sin permiso de consulta'; END IF;
 IF p_year IS NULL OR p_year NOT BETWEEN 1900 AND 9998 THEN RAISE EXCEPTION 'Año inválido'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY fecha DESC,creado_en DESC,id),'[]'::jsonb) INTO r FROM public.ct_preventa_records t WHERE fecha>=make_date(p_year,1,1) AND fecha<make_date(p_year+1,1,1); RETURN r;
END;$$;
CREATE OR REPLACE FUNCTION public.ct_preventa_save(p_pin text,p_row jsonb,p_id uuid DEFAULT NULL,p_version timestamptz DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE a public.usuarios%ROWTYPE; k text; v text; f date; t text; n integer; h1 time; h2 time; h3 time; h4 time; result uuid;
BEGIN
 IF NOT (public.ct_preventa_rights(p_pin)->>'can_edit')::boolean THEN RAISE EXCEPTION 'Sin permiso de modificación'; END IF;
 SELECT * INTO a FROM public._transport_user_by_pin(p_pin);
 IF jsonb_typeof(p_row) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Registro inválido'; END IF;
 IF coalesce(p_row->>'fecha','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Fecha inválida'; END IF;
 f:=(p_row->>'fecha')::date; IF extract(year FROM f) NOT BETWEEN 1900 AND 9998 THEN RAISE EXCEPTION 'Fecha fuera del rango'; END IF;
 t:=upper(btrim(coalesce(p_row->>'tipo',''))); IF t !~ '^[A-Z0-9 -]{1,80}$' OR t !~ '[A-Z0-9]' THEN RAISE EXCEPTION 'Tipo de viaje inválido'; END IF;
 IF coalesce(p_row->>'cantidad','') !~ '^[0-9]{1,10}$' THEN RAISE EXCEPTION 'Cantidad inválida'; END IF; n:=(p_row->>'cantidad')::integer;
 FOREACH k IN ARRAY ARRAY['ok_proceder','en_wip','impresos','entregados'] LOOP
  v:=coalesce(p_row->>k,''); IF v<>'' AND v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Hora inválida: %',k; END IF;
 END LOOP;
 h1:=nullif(p_row->>'ok_proceder','')::time; h2:=nullif(p_row->>'en_wip','')::time; h3:=nullif(p_row->>'impresos','')::time; h4:=nullif(p_row->>'entregados','')::time;
 IF p_id IS NULL THEN
 INSERT INTO public.ct_preventa_records(fecha,tipo,cantidad,ok_proceder,en_wip,impresos,entregados,creado_por,modificado_por) VALUES(f,t,n,h1,h2,h3,h4,a.id,a.id) RETURNING id INTO result;
 ELSE
 UPDATE public.ct_preventa_records SET fecha=f,tipo=t,cantidad=n,ok_proceder=h1,en_wip=h2,impresos=h3,entregados=h4,modificado_por=a.id,modificado_en=clock_timestamp() WHERE id=p_id AND modificado_en=p_version RETURNING id INTO result;
 IF result IS NULL THEN RAISE EXCEPTION 'Registro cambiado o eliminado por otro usuario. Actualiza y vuelve a intentar.'; END IF;
 END IF; RETURN result;
END;$$;
CREATE OR REPLACE FUNCTION public.ct_preventa_delete(p_pin text,p_ids uuid[],p_all boolean DEFAULT false) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF NOT (public.ct_preventa_rights(p_pin)->>'is_admin')::boolean THEN RAISE EXCEPTION 'Solo administrador puede eliminar'; END IF;
 IF p_all IS TRUE THEN DELETE FROM public.ct_preventa_records; ELSE DELETE FROM public.ct_preventa_records WHERE id=ANY(p_ids); END IF;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END;$$;
CREATE OR REPLACE FUNCTION public.ct_preventa_users(p_pin text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE r jsonb;
BEGIN
 IF NOT (public.ct_preventa_rights(p_pin)->>'is_admin')::boolean THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'active',u.active,'is_admin',u.is_admin,'can_view',u.is_admin OR coalesce(p.can_view,false),'can_edit',u.is_admin OR coalesce(p.can_edit,false)) ORDER BY u.name),'[]'::jsonb) INTO r FROM public.usuarios u LEFT JOIN public.ct_preventa_permissions p ON p.user_id=u.id; RETURN r;
END;$$;
CREATE OR REPLACE FUNCTION public.ct_preventa_set_permission(p_pin text,p_user_id uuid,p_view boolean,p_edit boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT (public.ct_preventa_rights(p_pin)->>'is_admin')::boolean THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_user_id AND active AND NOT is_admin) THEN RAISE EXCEPTION 'Usuario no permitido'; END IF;
 INSERT INTO public.ct_preventa_permissions(user_id,can_view,can_edit) VALUES(p_user_id,coalesce(p_view,false) OR coalesce(p_edit,false),coalesce(p_edit,false)) ON CONFLICT(user_id) DO UPDATE SET can_view=excluded.can_view,can_edit=excluded.can_edit;
END;$$;
REVOKE ALL ON FUNCTION public.ct_preventa_rights(text),public.ct_preventa_list(text,integer),public.ct_preventa_save(text,jsonb,uuid,timestamptz),public.ct_preventa_delete(text,uuid[],boolean),public.ct_preventa_users(text),public.ct_preventa_set_permission(text,uuid,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ct_preventa_rights(text),public.ct_preventa_list(text,integer),public.ct_preventa_save(text,jsonb,uuid,timestamptz),public.ct_preventa_delete(text,uuid[],boolean),public.ct_preventa_users(text),public.ct_preventa_set_permission(text,uuid,boolean,boolean) TO anon,authenticated;
COMMIT;
