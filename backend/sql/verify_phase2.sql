-- ====================================================================
-- Lavendershell Phase 2 Database Verification (Read-Only)
-- Run in Supabase SQL Editor after applying migrations/001_phase2_stabilize.sql
-- Returns PASS / FAIL per check with a short message.
-- ====================================================================

WITH checks AS (
    -- 1. products.illustration_type column exists
    SELECT
        1 AS seq,
        'products.illustration_type column' AS check_name,
        CASE WHEN EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'products'
              AND column_name = 'illustration_type'
        ) THEN 'PASS' ELSE 'FAIL' END AS status,
        'Column illustration_type on public.products' AS message

    UNION ALL

    -- 2. CHECK constraint on price (> 0)
    SELECT
        2,
        'products CHECK price > 0',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'products'
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ~* 'price\s*>\s*\(?0'
        ) THEN 'PASS' ELSE 'FAIL' END,
        'CHECK constraint ensures price > 0'

    UNION ALL

    -- 3. CHECK constraint on stock (>= 0)
    SELECT
        3,
        'products CHECK stock >= 0',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'products'
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ~* 'stock\s*>=\s*\(?0'
        ) THEN 'PASS' ELSE 'FAIL' END,
        'CHECK constraint ensures stock >= 0'

    UNION ALL

    -- 4. CHECK constraint on compare_at_price (> price or NULL)
    SELECT
        4,
        'products CHECK compare_at_price',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'products'
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ~* 'compare_at_price'
              AND pg_get_constraintdef(c.oid) ~* 'compare_at_price\s*>\s*price'
        ) THEN 'PASS' ELSE 'FAIL' END,
        'CHECK constraint ensures compare_at_price IS NULL OR compare_at_price > price'

    UNION ALL

    -- 5. Signup trigger handle_new_user forces role='customer' and is attached to auth.users
    SELECT
        5,
        'signup trigger forces customer role',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public'
              AND p.proname = 'handle_new_user'
              AND pg_get_functiondef(p.oid) ~* '''customer'''
              AND pg_get_functiondef(p.oid) !~* 'raw_user_meta_data.*''role'''
        ) AND EXISTS (
            SELECT 1
            FROM pg_trigger tg
            JOIN pg_class cls ON cls.oid = tg.tgrelid
            JOIN pg_namespace ns ON ns.oid = cls.relnamespace
            WHERE ns.nspname = 'auth'
              AND cls.relname = 'users'
              AND tg.tgname = 'on_auth_user_created'
              AND NOT tg.tgisinternal
        ) THEN 'PASS' ELSE 'FAIL' END,
        'handle_new_user() assigns customer role and ignores client role metadata'

    UNION ALL

    -- 6. RLS enabled on public.orders
    SELECT
        6,
        'RLS enabled on orders',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = 'orders'
              AND c.relrowsecurity = TRUE
        ) THEN 'PASS' ELSE 'FAIL' END,
        'Row Level Security active on public.orders'

    UNION ALL

    -- 7. RLS enabled on public.order_items
    SELECT
        7,
        'RLS enabled on order_items',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = 'order_items'
              AND c.relrowsecurity = TRUE
        ) THEN 'PASS' ELSE 'FAIL' END,
        'Row Level Security active on public.order_items'

    UNION ALL

    -- 8. SELECT policy present on public.orders
    SELECT
        8,
        'orders SELECT policy present',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'orders'
              AND cmd IN ('SELECT', 'ALL')
        ) THEN 'PASS' ELSE 'FAIL' END,
        'At least one ownership SELECT policy exists on public.orders'

    UNION ALL

    -- 9. SELECT policy present on public.order_items
    SELECT
        9,
        'order_items SELECT policy present',
        CASE WHEN EXISTS (
            SELECT 1
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'order_items'
              AND cmd IN ('SELECT', 'ALL')
        ) THEN 'PASS' ELSE 'FAIL' END,
        'At least one ownership SELECT policy exists on public.order_items'

    UNION ALL

    -- 10. product-images bucket exists, public, 5 MB limit, exact MIME list
    SELECT
        10,
        'product-images bucket settings',
        CASE WHEN EXISTS (
            SELECT 1
            FROM storage.buckets b
            WHERE b.id = 'product-images'
              AND b.public = TRUE
              AND b.file_size_limit = 5242880
              AND b.allowed_mime_types IS NOT NULL
              AND ARRAY(SELECT unnest(b.allowed_mime_types) ORDER BY 1)
                  = ARRAY['image/jpeg', 'image/png', 'image/webp']
        ) THEN 'PASS' ELSE 'FAIL' END,
        'Public bucket with 5242880 byte (5 MB) limit and jpeg/png/webp MIME types'

    UNION ALL

    -- 11. storage.objects write policies are NOT open to anon/public for product-images
    SELECT
        11,
        'storage.objects closed to anon writes',
        CASE WHEN NOT EXISTS (
            SELECT 1
            FROM pg_policies p
            WHERE p.schemaname = 'storage'
              AND p.tablename = 'objects'
              AND p.cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
              AND (p.roles && ARRAY['anon', 'public']::name[])
              AND (
                  COALESCE(p.qual, '') = ''
                  OR p.qual ~* 'product-images'
                  OR COALESCE(p.with_check, '') ~* 'product-images'
                  OR p.qual = 'true'
                  OR p.with_check = 'true'
              )
        ) THEN 'PASS' ELSE 'FAIL' END,
        'No anon/public INSERT/UPDATE/DELETE/ALL policy grants writes to product-images'
)
SELECT check_name, status, message
FROM checks
ORDER BY seq;
