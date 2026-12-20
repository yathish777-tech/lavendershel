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
  const [toastMessage, setToastMessage] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const showToast = (message, type = 'success') => {
    setToastMessage({ message, type, id: Date.now() });
    setTimeout(() => {
      setToastMessage(prev => (prev?.message === message ? null : prev));
    }, 3800);
  };

  // Sync products and categories strictly from FastAPI backend
  const refreshProducts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const errors = [];

    try {
      const [catsRes, prodsRes] = await Promise.allSettled([
        api.getCategories(),
        api.getProducts({ limit: 100 })
      ]);

      if (catsRes.status === 'fulfilled') {
        setCategories(Array.isArray(catsRes.value) ? catsRes.value : []);
      } else {
        errors.push(`Categories: ${catsRes.reason?.message || 'Failed to load'}`);
      }

      if (prodsRes.status === 'fulfilled') {
        const rawList = prodsRes.value?.items || prodsRes.value;
        setProducts(Array.isArray(rawList) ? rawList.map(normalizeProduct) : []);
      } else {
        errors.push(`Products: ${prodsRes.reason?.message || 'Failed to load'}`);
      }

      if (errors.length > 0) {
        setLoadError(errors.join(' · '));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load on mount
  useEffect(() => {
    refreshProducts();
  }, [refreshProducts]);

  // Refetch from API on window focus / tab visibility (no cross-origin localStorage sync)
  useEffect(() => {
    const handleFocus = () => {
      refreshProducts();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshProducts();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshProducts]);

  // Products CRUD helpers (retained for callers using context)
  const addProduct = async (productData) => {
    try {
      const res = await api.createProduct(normalizeProduct(productData));
      const created = normalizeProduct(res);
      setProducts(prev => [created, ...prev]);
      showToast(`Added "${created.name}" to catalogue! ✨`);
      return created;
    } catch (err) {
      showToast(`Failed to add product: ${err.message}`, 'error');
      throw err;
    }
  };

  const updateProduct = async (id, updates) => {
    try {
      const res = await api.updateProduct(id, updates);
      const updated = normalizeProduct(res);
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, ...updated } : p)));
      showToast('Product updated successfully! ✿');
      return updated;
    } catch (err) {
      showToast(`Failed to update product: ${err.message}`, 'error');
      throw err;
    }
  };

  const deleteProduct = async (id) => {
    try {
      await api.deleteProduct(id);
      setProducts(prev => prev.filter(p => p.id !== id));
      showToast('Product removed from catalogue');
    } catch (err) {
      showToast(`Failed to delete product: ${err.message}`, 'error');
      throw err;
    }
  };

  const toggleProductActive = async (id) => {
    const prod = products.find(p => p.id === id);
    const prevActive = prod?.isActive !== false;
    const newActive = !prevActive;
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, isActive: newActive, is_active: newActive } : p)));
    try {
      await api.toggleProductActive(id);
    } catch (err) {
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, isActive: prevActive, is_active: prevActive } : p)));
      showToast(`Failed to toggle active: ${err.message}`, 'error');
    }
  };

  const toggleProductFeatured = async (id) => {
    const prod = products.find(p => p.id === id);
    const prevFeatured = Boolean(prod?.isFeatured);
    const newFeatured = !prevFeatured;
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, isFeatured: newFeatured, is_featured: newFeatured } : p)));
    try {
      await api.toggleProductFeatured(id);
    } catch (err) {
      setProducts(prev => prev.map(p => (p.id === id ? { ...p, isFeatured: prevFeatured, is_featured: prevFeatured } : p)));
      showToast(`Failed to toggle featured: ${err.message}`, 'error');
    }
  };

  // Categories CRUD helpers
  const addCategory = async (catData) => {
    try {
      const created = await api.createCategory(catData);
      setCategories(prev => [...prev, created]);
      showToast(`Category "${created.name}" created! ✿`);
      return created;
    } catch (err) {
      showToast(`Failed to create category: ${err.message}`, 'error');
      throw err;
    }
  };

  const updateCategory = async (id, updates) => {
    try {
      const updated = await api.updateCategory(id, updates);
      setCategories(prev => prev.map(c => (c.id === id ? { ...c, ...updated } : c)));
      showToast('Category updated! ✿');
    } catch (err) {
      showToast(`Failed to update category: ${err.message}`, 'error');
      throw err;
    }
  };

  const deleteCategory = async (id) => {
    try {
      await api.deleteCategory(id);
      setCategories(prev => prev.filter(c => c.id !== id));
      showToast('Category deleted');
    } catch (err) {
      showToast(`Failed to delete category: ${err.message}`, 'error');
      throw err;
    }
  };

  const toggleCategoryActive = async (id) => {
    const cat = categories.find(c => c.id === id);
    const prevActive = cat?.isActive !== false && cat?.is_active !== false;
    const newActive = !prevActive;
    setCategories(prev => prev.map(c => (c.id === id ? { ...c, isActive: newActive, is_active: newActive } : c)));
    try {
      await api.toggleCategoryActive(id);
    } catch (err) {
      setCategories(prev => prev.map(c => (c.id === id ? { ...c, isActive: prevActive, is_active: prevActive } : c)));
      showToast(`Failed to toggle category active: ${err.message}`, 'error');
    }
  };

  const reorderCategories = async (newOrder) => {
    const prevOrder = categories;
    setCategories(newOrder);
    try {
      await api.reorderCategories(newOrder.map((c, idx) => ({ id: c.id, sort_order: idx + 1 })));
      showToast('Categories reordered! ✨');
    } catch (err) {
      setCategories(prevOrder);
      showToast(`Failed to reorder categories: ${err.message}`, 'error');
    }
  };

  return (
    <ProductsContext.Provider
      value={{
        products,
        categories,
        toastMessage,
        isLoading,
        loadError,
        showToast,
        refreshProducts,
        addProduct,
        updateProduct,
        deleteProduct,
        toggleProductActive,
        toggleProductFeatured,
        addCategory,
        updateCategory,
        deleteCategory,
        toggleCategoryActive,
        reorderCategories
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
