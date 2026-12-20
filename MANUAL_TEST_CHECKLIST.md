# Lavendershell — Manual Test Checklist (Phase 2.5)

Run these steps locally after installing backend dependencies and setting up `backend/.env`.

## Prerequisites
1. Install backend packages:
   ```bash
   pip install -r backend/requirements-dev.txt
   ```
2. Generate an admin password hash:
   ```bash
   python3 backend/scripts/hash_password.py
   ```
3. Configure `backend/.env` using `.env.example` (`ENVIRONMENT=development`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `ADMIN_JWT_SECRET`, Supabase keys, Razorpay test keys).
4. In Supabase SQL Editor, run `backend/sql/migrations/001_phase2_stabilize.sql` (or `backend/sql/schema.sql` for a fresh database).
5. In Supabase SQL Editor, run `backend/sql/verify_phase2.sql` and confirm **every row returns `PASS`**.
6. Run automated backend tests:
   ```bash
   pytest backend/tests
   ```
7. Start all services:
   ```bash
   npm run dev
   ```
   - Storefront: `http://localhost:5713`
   - Admin Studio: `http://localhost:5714`
   - API: `http://localhost:8000`

---

## Checklist

### 1. Admin Login
- [ ] Open `http://localhost:5714`. Confirm you are redirected to the login screen.
- [ ] Try an invalid password. Confirm an error banner appears and login fails.
- [ ] Log in with `ADMIN_USERNAME` and the password matching `ADMIN_PASSWORD_HASH`. Confirm you reach the dashboard.
- [ ] Refresh the page. Confirm `/api/admin/verify` keeps you signed in while the token is valid.
- [ ] Sign out and verify the session token is cleared.

### 2. Empty Dashboard State
- [ ] With zero orders in the database, open **Overview**.
- [ ] Confirm Paid Revenue shows `₹0.00`, Total Orders shows `0`, Monthly Orders shows `"No order history yet"`, Top Products shows `"No paid orders recorded yet."`, and Recent Customer Orders shows `"No orders recorded yet."`.
- [ ] Confirm no fake growth percentages, trends, or hardcoded shipment bars appear.
- [ ] Stop the backend temporarily and click **Refresh**. Confirm a pastel error banner with a **Retry** button appears instead of fake numbers. Restart the backend and click **Retry**.

### 3. Product Create, Edit & Clear Compare-At Price
- [ ] Open **Products** → **Add New Product**.
- [ ] Try saving a `compare_at_price` equal to or less than `price`. Confirm the API rejects it (422) and shows an error toast.
- [ ] Create a product with `price: 799` and `compare_at_price: 999`. Confirm it saves and appears in the list.
- [ ] Edit the product and clear `compare_at_price` (leave blank). Save, refresh the page, and confirm `compare_at_price` remains empty (`null`).
- [ ] Toggle **Featured** and **Active**, refresh the admin page, and switch focus to the storefront tab (`http://localhost:5713`). Confirm the storefront refetches from the API and reflects the update.
- [ ] Delete the test product and confirm it disappears after refresh.

### 4. Image Upload Validation
- [ ] In the product form, upload a valid `.jpg`, `.png`, or `.webp` under 5 MB. Confirm it uploads to Supabase Storage and displays via `ProductImage`.
- [ ] Try uploading an unsupported file type (e.g. `.svg` or `.txt`) or a file renamed to `.jpg` with non-JPEG contents. Confirm the backend rejects it (400) and the UI shows an error (no fake data-URL success).

### 5. Order Privacy & Status Change
- [ ] Without an `Authorization` header, request `GET http://localhost:8000/api/orders/<any-order-id>`. Confirm HTTP `401`.
- [ ] With an admin bearer token, confirm `GET http://localhost:8000/api/orders/<existing-order-id>` returns HTTP `200`.
- [ ] In **Orders**, change an order status via the dropdown (e.g. `pending` → `processing` → `shipped`). Refresh the page and confirm the new status persists with no 422 error.

### 6. Checkout Failure Handling & Empty Form
- [ ] Open the storefront (`http://localhost:5713`), add a product to the bag, and open the cart drawer.
- [ ] Click **Proceed to Checkout**. Confirm Name, Email, Phone, and Postal Address are **all empty** (no pre-filled demo data).
- [ ] Block `https://checkout.razorpay.com/v1/checkout.js` in browser DevTools (or test offline) and submit checkout. Confirm an error banner appears, the button changes to **Retry Payment**, the cart is **not** cleared, and the order is **not** marked paid.

### 7. Coupon Field Message
- [ ] In the cart drawer, enter `PASTELDREAM` (or any code) and click **Apply**.
- [ ] Confirm the UI displays `"Promo codes are not available yet. Please check back once coupons launch!"` and the total does **not** change.

### 8. Contact, Newsletter & Storefront Cleanup
- [ ] On **Contact**, confirm the studio address reads `"Studio address coming soon"` (no Edinburgh address).
- [ ] With the backend stopped, submit the Contact form. Confirm a real error banner and **Retry Sending** button appear (no confetti or fake success).
- [ ] Submit the Newsletter form on the homepage. Confirm an honest error notice appears saying newsletter signup is not available yet.
- [ ] Confirm **View Storefront** in the admin sidebar and top bar respects `VITE_STOREFRONT_URL`.
