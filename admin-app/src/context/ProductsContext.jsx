import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api.js';

const ProductsContext = createContext(null);

export function normalizeProduct(p) {
  if (!p) return p;
  const name = p.name || p.title || '';
  const categoryId = p.categoryId || p.category_id || '';
  const isFeatured = p.isFeatured !== undefined ? p.isFeatured : (p.is_featured !== undefined ? p.is_featured : false);
  const isActive = p.isActive !== undefined ? p.isActive : (p.is_active !== undefined ? p.is_active : true);
  const isSubscription = p.isSubscription !== undefined ? p.isSubscription : (p.is_subscription !== undefined ? p.is_subscription : false);
  const compareAtPrice = p.compareAtPrice !== undefined ? p.compareAtPrice : p.compare_at_price;
  const subscriptionPlans = p.subscriptionPlans || p.subscription_plans || [];
  const badges = Array.isArray(p.badges) ? p.badges : (p.badge ? [p.badge] : []);
  const images = Array.isArray(p.images) ? p.images : (p.image ? [p.image] : []);

  return {
    ...p,
    name,
    title: name,
    categoryId,
    category_id: categoryId,
    isFeatured: Boolean(isFeatured),
    is_featured: Boolean(isFeatured),
    isActive: Boolean(isActive),
    is_active: Boolean(isActive),
    isSubscription: Boolean(isSubscription),
    is_subscription: Boolean(isSubscription),
    compareAtPrice: compareAtPrice != null ? Number(compareAtPrice) : null,
    compare_at_price: compareAtPrice != null ? Number(compareAtPrice) : null,
    subscriptionPlans,
    subscription_plans: subscriptionPlans,
    badges,
    badge: badges[0] || null,
    images,
    image: images[0] || null,
    stock: p.stock !== undefined ? Number(p.stock) : 0,
    price: p.price !== undefined ? Number(p.price) : 0,
    rating: p.rating !== undefined ? Number(p.rating) : 5.0,
    reviewCount: p.reviewCount !== undefined ? Number(p.reviewCount) : 0,
    variants: Array.isArray(p.variants) ? p.variants : [],
    tags: Array.isArray(p.tags) ? p.tags : [],
    illustrationType: p.illustrationType || p.illustration_type || 'envelope',
    illustration_type: p.illustrationType || p.illustration_type || 'envelope',
  };
}

export function ProductsProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [dashboardStats, setDashboardStats] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const showToast = (message, type = 'success') => {
    setToastMessage({ message, type, id: Date.now() });
    setTimeout(() => {
      setToastMessage(prev => (prev?.message === message ? null : prev));
    }, 3800);
  };

  const refreshStats = useCallback(async () => {
    try {
      const stats = await api.getAdminDashboardStats();
      setDashboardStats(stats);
    } catch (e) {
      setLoadError(prev => prev || `Could not load dashboard stats: ${e.message}`);
    }
  }, []);

  // Load all admin data strictly from the backend API
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const errors = [];

    try {
      const [cats, prods, ords, stats] = await Promise.allSettled([
        api.getCategories(),
        api.getProducts(),
        api.getAdminOrders(),
        api.getAdminDashboardStats()
      ]);

      if (cats.status === 'fulfilled') {
        setCategories(Array.isArray(cats.value) ? cats.value : []);
      } else {
        errors.push(`Categories: ${cats.reason?.message || 'Failed to load'}`);
      }

      if (prods.status === 'fulfilled') {
        const list = prods.value?.items || prods.value;
        setProducts(Array.isArray(list) ? list.map(normalizeProduct) : []);
      } else {
        errors.push(`Products: ${prods.reason?.message || 'Failed to load'}`);
      }

      if (ords.status === 'fulfilled') {
        setOrders(Array.isArray(ords.value) ? ords.value : []);
      } else {
        errors.push(`Orders: ${ords.reason?.message || 'Failed to load'}`);
      }

      if (stats.status === 'fulfilled') {
        setDashboardStats(stats.value || null);
      } else {
        errors.push(`Dashboard stats: ${stats.reason?.message || 'Failed to load'}`);
      }

      if (errors.length > 0) {
        setLoadError(errors.join(' · '));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Refetch from API on window focus / tab visibility (no cross-origin localStorage sync)
  useEffect(() => {
    const handleFocus = () => {
      loadData();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadData();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadData]);

  // Products CRUD
  const addProduct = async (productData) => {
    const payload = normalizeProduct({
      rating: 5.0,
      reviewCount: 0,
      images: productData.images || [],
      variants: productData.variants?.length ? productData.variants : [{ id: 'var-1', name: 'Default', color: '#B9A7E8' }],
      tags: productData.tags || ['New'],
      badges: productData.badges || ['New Arrival'],
      stock: Number(productData.stock) || 0,
      isFeatured: !!productData.isFeatured,
      isActive: productData.isActive !== false,
      contentsSummary: productData.contentsSummary || [],
      ...productData
    });

    try {
      const serverResult = await api.createProduct(payload);
      const created = normalizeProduct(serverResult);
      setProducts(prev => [created, ...prev]);
      refreshStats();
      showToast(`Added "${created.name}" to catalogue! ✨`);
      return created;
    } catch (e) {
      showToast(`Failed to save product: ${e.message}`, 'error');
      throw e;
    }
  };

  const updateProduct = async (id, updates) => {
    try {
      const serverResult = await api.updateProduct(id, updates);
      const updated = normalizeProduct(serverResult);
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, ...updated } : p)));
      refreshStats();
      showToast('Product updated successfully! ✿');
      return updated;
    } catch (e) {
      showToast(`Failed to update product: ${e.message}`, 'error');
      throw e;
    }
  };

  const deleteProduct = async (id) => {
    try {
      await api.deleteProduct(id);
      setProducts(prev => prev.filter(p => p.id !== id));
      refreshStats();
      showToast('Product removed from catalogue');
    } catch (e) {
      showToast(`Failed to delete product: ${e.message}`, 'error');
      throw e;
    }
  };

  const toggleProductActive = async (id) => {
    const prod = products.find(p => p.id === id);
    const prevActive = prod?.isActive !== false;
    const newActive = !prevActive;
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, isActive: newActive, is_active: newActive } : p)));
    try {
      await api.toggleProductActive(id);
      refreshStats();
    } catch (e) {
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, isActive: prevActive, is_active: prevActive } : p)));
      showToast(`Failed to toggle active: ${e.message}`, 'error');
    }
  };

  const toggleProductFeatured = async (id) => {
    const prod = products.find(p => p.id === id);
    const prevFeatured = Boolean(prod?.isFeatured);
    const newFeatured = !prevFeatured;
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, isFeatured: newFeatured, is_featured: newFeatured } : p)));
    try {
      await api.toggleProductFeatured(id);
    } catch (e) {
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, isFeatured: prevFeatured, is_featured: prevFeatured } : p)));
      showToast(`Failed to toggle featured: ${e.message}`, 'error');
    }
  };

  // Categories CRUD
  const addCategory = async (catData) => {
    const slug = (catData.name || 'category')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    const newCat = {
      slug,
      sort_order: categories.length + 1,
      is_active: true,
      ...catData
    };

    try {
      const serverResult = await api.createCategory(newCat);
      setCategories(prev => [...prev, serverResult]);
      refreshStats();
      showToast(`Category "${serverResult.name}" created! ✿`);
      return serverResult;
    } catch (e) {
      showToast(`Failed to create category: ${e.message}`, 'error');
      throw e;
    }
  };

  const updateCategory = async (id, updates) => {
    try {
      const serverResult = await api.updateCategory(id, updates);
      setCategories(prev => prev.map(c => (c.id === id ? { ...c, ...serverResult } : c)));
      showToast('Category updated! ✿');
      return serverResult;
    } catch (e) {
      showToast(`Failed to update category: ${e.message}`, 'error');
      throw e;
    }
  };

  const deleteCategory = async (id) => {
    try {
      await api.deleteCategory(id);
      setCategories(prev => prev.filter(c => c.id !== id));
      refreshStats();
      showToast('Category deleted');
    } catch (e) {
      showToast(`Failed to delete category: ${e.message}`, 'error');
      throw e;
    }
  };

  const toggleCategoryActive = async (id) => {
    const cat = categories.find(c => c.id === id);
    const prevActive = cat?.isActive !== false && cat?.is_active !== false;
    const newActive = !prevActive;
    setCategories(prev => prev.map(c => (c.id === id ? { ...c, isActive: newActive, is_active: newActive } : c)));
    try {
      await api.toggleCategoryActive(id);
    } catch (e) {
      setCategories(prev => prev.map(c => (c.id === id ? { ...c, isActive: prevActive, is_active: prevActive } : c)));
      showToast(`Failed to toggle category active: ${e.message}`, 'error');
    }
  };

  const reorderCategories = async (newOrder) => {
    const prevOrder = categories;
    setCategories(newOrder);
    try {
      await api.reorderCategories(newOrder.map((c, idx) => ({ id: c.id, sort_order: idx + 1 })));
      showToast('Categories reordered! ✨');
    } catch (e) {
      setCategories(prevOrder);
      showToast(`Failed to reorder categories: ${e.message}`, 'error');
    }
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    const normalizedStatus = String(newStatus || '').trim().toLowerCase();
    const prevOrder = orders.find(o => o.id === orderId);
    const prevStatus = prevOrder?.status;
    setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, status: normalizedStatus } : o)));
    try {
      await api.updateAdminOrderStatus(orderId, normalizedStatus);
      refreshStats();
      showToast(`Order status updated to ${normalizedStatus}`);
    } catch (e) {
      if (prevStatus !== undefined) {
        setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, status: prevStatus } : o)));
      }
      showToast(`Failed to update order status: ${e.message}`, 'error');
    }
  };

  return (
    <ProductsContext.Provider
      value={{
        products,
        categories,
        orders,
        dashboardStats,
        toastMessage,
        isLoading,
        loadError,
        showToast,
        loadData,
        addProduct,
        updateProduct,
        deleteProduct,
        toggleProductActive,
        toggleProductFeatured,
        addCategory,
        updateCategory,
        deleteCategory,
        toggleCategoryActive,
        reorderCategories,
        updateOrderStatus
      }}
    >
      {children}
    </ProductsContext.Provider>
  );
}

export function useProducts() {
  const context = useContext(ProductsContext);
  if (!context) {
    throw new Error('useProducts must be used within a ProductsProvider');
  }
  return context;
}
