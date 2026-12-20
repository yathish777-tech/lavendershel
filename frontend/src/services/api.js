/**
 * Lavendershell Storefront API Service Layer
 *
 * Interacts with the FastAPI backend (/api/*).
 * Failures throw real errors so the UI shows error and retry states.
 * Optional dev-only catalogue mock requires VITE_USE_MOCK=true in development builds.
 */

import initialCategories from '../data/categories.json';
import initialProducts from '../data/products.json';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const USE_DEV_MOCK = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK === 'true';

function getAdminToken() {
  if (typeof window !== 'undefined') {
    return window.sessionStorage.getItem('lavender_admin_token') || null;
  }
  return null;
}

async function safeFetch(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const isAdminRoute = endpoint.includes('/api/admin/');
  const token = isAdminRoute ? getAdminToken() : null;

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  const res = await fetch(url, {
    ...options,
    headers
  });

  if (!res.ok) {
    let errorMsg = `Server error ${res.status}`;
    try {
      const errorJson = await res.json();
      if (errorJson.detail) errorMsg = errorJson.detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(errorMsg);
  }

  return await res.json();
}

export const api = {
  // ================= Categories =================
  async getCategories() {
    if (USE_DEV_MOCK) {
      return [...initialCategories];
    }
    const data = await safeFetch('/api/categories');
    return Array.isArray(data) ? data : [];
  },

  async createCategory(catData) {
    return await safeFetch('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(catData)
    });
  },

  async updateCategory(catId, updates) {
    return await safeFetch(`/api/admin/categories/${catId}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    });
  },

  async deleteCategory(catId) {
    return await safeFetch(`/api/admin/categories/${catId}`, {
      method: 'DELETE'
    });
  },

  async toggleCategoryActive(catId) {
    return await safeFetch(`/api/admin/categories/${catId}/toggle-active`, {
      method: 'PATCH'
    });
  },

  async reorderCategories(reorderList) {
    return await safeFetch('/api/admin/categories/reorder', {
      method: 'POST',
      body: JSON.stringify(reorderList)
    });
  },

  // ================= Products =================
  async getProducts(params = {}) {
    if (USE_DEV_MOCK) {
      return [...initialProducts];
    }
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.append('category', params.category);
    if (params.search) query.append('search', params.search);
    if (params.sort) query.append('sort', params.sort);
    if (params.minPrice) query.append('min_price', params.minPrice);
    if (params.maxPrice) query.append('max_price', params.maxPrice);
    if (params.featured) query.append('featured', 'true');
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const qs = query.toString();
    const endpoint = `/api/products${qs ? `?${qs}` : ''}`;
    const data = await safeFetch(endpoint);
    return Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : []);
  },

  async getProductById(slugOrId) {
    if (USE_DEV_MOCK) {
      return initialProducts.find(p => p.id === slugOrId || p.slug === slugOrId) || null;
    }
    return await safeFetch(`/api/products/${slugOrId}`);
  },

  async createProduct(productData) {
    return await safeFetch('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify(productData)
    });
  },

  async updateProduct(productId, updates) {
    return await safeFetch(`/api/admin/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    });
  },

  async deleteProduct(productId) {
    return await safeFetch(`/api/admin/products/${productId}`, {
      method: 'DELETE'
    });
  },

  async toggleProductActive(productId) {
    return await safeFetch(`/api/admin/products/${productId}/toggle-active`, {
      method: 'PATCH'
    });
  },

  async toggleProductFeatured(productId) {
    return await safeFetch(`/api/admin/products/${productId}/toggle-featured`, {
      method: 'PATCH'
    });
  },

  // ================= Uploads =================
  async uploadAdminImage(file) {
    const formData = new FormData();
    formData.append('file', file);
    return await safeFetch('/api/admin/uploads', {
      method: 'POST',
      body: formData
    });
  },

  // ================= Orders & Checkout =================
  async createOrder(orderPayload) {
    return await safeFetch('/api/orders/create', {
      method: 'POST',
      body: JSON.stringify(orderPayload)
    });
  },

  async verifyPayment(verifyPayload) {
    return await safeFetch('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify(verifyPayload)
    });
  },

  async getOrderById(orderId) {
    return await safeFetch(`/api/orders/${orderId}`);
  },

  async getAdminOrders() {
    return await safeFetch('/api/admin/orders');
  },

  async updateAdminOrderStatus(orderId, status) {
    return await safeFetch(`/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },

  // ================= Dashboard =================
  async getAdminDashboardStats() {
    return await safeFetch('/api/admin/dashboard/stats');
  },

  // ================= Contact & Newsletter =================
  async submitContactMessage(contactData) {
    return await safeFetch('/api/contact', {
      method: 'POST',
      body: JSON.stringify(contactData)
    });
  },

  async subscribeNewsletter(_email) {
    throw new Error('Newsletter signup is not available yet. Please check back soon!');
  }
};

export default api;
