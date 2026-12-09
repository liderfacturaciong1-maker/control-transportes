BEGIN;
CREATE TABLE IF NOT EXISTS public.ct_hist_permissions(user_id uuid PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE, can_view boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS public.ct_hist_base(kind text PRIMARY KEY CHECK(kind IN ('despachos','arribos')),name text NOT NULL,rows jsonb NOT NULL,updated timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.ct_hist_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ct_hist_base ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ct_hist_permissions,public.ct_hist_base FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ct_hist_rights(p_pin text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE a public.usuarios%ROWTYPE; v boolean;
BEGIN
 IF p_pin IS NULL OR p_pin !~ '^[0-9]{1,8}$' THEN RETURN '{"can_view":false,"is_admin":false}'::jsonb; END IF;
 SELECT * INTO a FROM public._transport_user_by_pin(p_pin);
 IF a.id IS NULL OR a.active IS NOT TRUE THEN RETURN '{"can_view":false,"is_admin":false}'::jsonb; END IF;
 SELECT can_view INTO v FROM public.ct_hist_permissions WHERE user_id=a.id;
 RETURN jsonb_build_object('can_view',coalesce(a.is_admin,false) OR coalesce(v,false),'is_admin',coalesce(a.is_admin,false),'user_name',a.name);
END; $$;
CREATE OR REPLACE FUNCTION public.ct_hist_load(p_pin text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT coalesce((public.ct_hist_rights(p_pin)->>'can_view')::boolean,false) THEN RAISE EXCEPTION 'Sin permiso de consulta'; END IF;
 RETURN (SELECT coalesce(jsonb_object_agg(kind,jsonb_build_object('name',name,'rows',rows,'updated',updated)),'{}'::jsonb) FROM public.ct_hist_base);
END; $$;
CREATE OR REPLACE FUNCTION public.ct_hist_save(p_pin text,p_kind text,p_name text,p_rows jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT coalesce((public.ct_hist_rights(p_pin)->>'is_admin')::boolean,false) THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('despachos','arribos') OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR p_name IS NULL THEN RAISE EXCEPTION 'Base inválida'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 100000 OR length(p_name)>255 THEN RAISE EXCEPTION 'Tamaño inválido'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE CASE WHEN jsonb_typeof(r)='array' THEN jsonb_array_length(r)<>9 OR coalesce(r->>0,'')='' ELSE true END) THEN RAISE EXCEPTION 'Filas inválidas'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_array_elements(r) c WHERE jsonb_typeof(c)<>'string') THEN RAISE EXCEPTION 'Valores inválidos'; END IF;
 INSERT INTO public.ct_hist_base(kind,name,rows,updated) VALUES(p_kind,p_name,p_rows,now()) ON CONFLICT(kind) DO UPDATE SET name=excluded.name,rows=excluded.rows,updated=excluded.updated;
END; $$;
CREATE OR REPLACE FUNCTION public.ct_hist_delete(p_pin text,p_kind text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT coalesce((public.ct_hist_rights(p_pin)->>'is_admin')::boolean,false) THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 DELETE FROM public.ct_hist_base WHERE kind=p_kind;
END; $$;
CREATE OR REPLACE FUNCTION public.ct_hist_users(p_pin text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT coalesce((public.ct_hist_rights(p_pin)->>'is_admin')::boolean,false) THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'active',u.active,'is_admin',u.is_admin,'can_view',coalesce(u.is_admin,false) OR coalesce(p.can_view,false)) ORDER BY u.name),'[]'::jsonb) FROM public.usuarios u LEFT JOIN public.ct_hist_permissions p ON p.user_id=u.id);
END; $$;
CREATE OR REPLACE FUNCTION public.ct_hist_permit(p_pin text,p_user uuid,p_view boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
BEGIN
 IF NOT coalesce((public.ct_hist_rights(p_pin)->>'is_admin')::boolean,false) THEN RAISE EXCEPTION 'Solo administrador'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_user AND active IS TRUE AND is_admin IS NOT TRUE) THEN RAISE EXCEPTION 'Usuario no permitido'; END IF;
 INSERT INTO public.ct_hist_permissions VALUES(p_user,coalesce(p_view,false)) ON CONFLICT(user_id) DO UPDATE SET can_view=excluded.can_view;
END; $$;
REVOKE ALL ON FUNCTION public.ct_hist_rights(text),public.ct_hist_load(text),public.ct_hist_save(text,text,text,jsonb),public.ct_hist_delete(text,text),public.ct_hist_users(text),public.ct_hist_permit(text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ct_hist_rights(text),public.ct_hist_load(text),public.ct_hist_save(text,text,text,jsonb),public.ct_hist_delete(text,text),public.ct_hist_users(text),public.ct_hist_permit(text,uuid,boolean) TO anon,authenticated;
COMMIT;
