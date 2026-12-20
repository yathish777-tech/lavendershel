-- ====================================================================
-- Migration 001: Phase 2 Stabilize (Idempotent)
-- Apply on existing Supabase databases created before Phase 2.
-- For fresh databases, run backend/sql/schema.sql instead.
-- ====================================================================

-- 1. Add illustration_type column to products
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS illustration_type TEXT DEFAULT 'envelope';

-- 2. Add price / compare_at_price / stock CHECK constraints (if not already present)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_price_positive'
    ) THEN
        ALTER TABLE public.products
            ADD CONSTRAINT chk_products_price_positive CHECK (price > 0) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_compare_at_gt_price'
    ) THEN
        ALTER TABLE public.products
            ADD CONSTRAINT chk_products_compare_at_gt_price
            CHECK (compare_at_price IS NULL OR compare_at_price > price) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_stock_nonneg'
    ) THEN
        ALTER TABLE public.products
            ADD CONSTRAINT chk_products_stock_nonneg CHECK (stock >= 0) NOT VALID;
    END IF;
END $$;

-- 3. Clear legacy broken /illustrations/*.svg seed URLs if present
UPDATE public.products
SET images = ARRAY[]::TEXT[]
WHERE images::text LIKE '%/illustrations/%';

-- 4. Fix handle_new_user() trigger so user metadata can NEVER grant admin role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
        'customer'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Add RLS SELECT policy for order_items (customers can read items of own orders)
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own order items" ON public.order_items;
CREATE POLICY "Users can view own order items"
    ON public.order_items FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.orders
            WHERE public.orders.id = public.order_items.order_id
              AND public.orders.user_id = auth.uid()
        )
    );

-- 6. Tighten product-images bucket config & lock down anonymous writes
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'product-images',
    'product-images',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Public Access" ON storage.objects;
DROP POLICY IF EXISTS "Admin Upload" ON storage.objects;
DROP POLICY IF EXISTS "Public / Admin Upload" ON storage.objects;
DROP POLICY IF EXISTS "Admin Update" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete" ON storage.objects;
DROP POLICY IF EXISTS "Public read product-images" ON storage.objects;

CREATE POLICY "Public read product-images"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'product-images');

-- 7. Tighten table & sequence privileges (backend uses service_role key)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

GRANT SELECT ON public.categories, public.products TO anon, authenticated;
GRANT INSERT ON public.contact_messages TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.orders, public.order_items TO authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;

-- 8. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
