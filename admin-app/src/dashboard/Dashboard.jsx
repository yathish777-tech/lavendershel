import React, { useState } from 'react';
import DashboardLayout from './DashboardLayout.jsx';
import StatCard from './StatCard.jsx';
import ProductsManager from './ProductsManager.jsx';
import CategoriesManager from './CategoriesManager.jsx';
import OrdersTable from './OrdersTable.jsx';
import { useProducts } from '../context/ProductsContext.jsx';
import { Package, Layers, ShoppingBag, DollarSign, Sparkles, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import { formatPrice } from '../utils/formatPrice.js';

export default function Dashboard() {
  const { products, categories, orders, dashboardStats, isLoading, loadError, loadData } = useProducts();
  const [currentTab, setCurrentTab] = useState('overview');

  const stats = dashboardStats || {
    total_revenue: 0,
    total_orders: 0,
    orders_by_status: {},
    active_products: 0,
    hidden_products: 0,
    total_categories: 0,
    monthly_shipments: [],
    top_products: [],
    low_stock_products: [],
    recent_orders: [],
  };

  const totalParcels = stats.monthly_shipments.reduce((acc, bar) => acc + (bar.parcels || 0), 0);
  const statusEntries = Object.entries(stats.orders_by_status || {});

  return (
    <DashboardLayout currentTab={currentTab} onSelectTab={setCurrentTab}>
      {currentTab === 'overview' && (
        <div className="space-y-8">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4A3B5C]">
                Studio Performance Overview
              </h1>
              <p className="text-xs sm:text-sm text-[#8A7B9C] mt-1 font-sans">
                Live snapshot of your snail mail club, catalogue inventory, and orders.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={loadData}
                disabled={isLoading}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCurrentTab('products')}
              >
                Manage Products
              </Button>
            </div>
          </div>

          {/* API Error Banner */}
          {loadError && (
            <div className="p-4 rounded-2xl bg-[#FDEDEC] border border-[#F5B7B1] text-[#922B21] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Could not load live studio data: {loadError}</span>
              </div>
              <Button variant="outline" size="sm" onClick={loadData}>
                Retry
              </Button>
            </div>
          )}

          {/* Stat Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <StatCard
              title="Paid Revenue"
              value={formatPrice(stats.total_revenue)}
              subtitle="From paid & fulfilled orders"
              icon={DollarSign}
              color="#117A65"
              bg="#E8F8F5"
            />
            <StatCard
              title="Total Orders"
              value={stats.total_orders}
              subtitle={
                statusEntries.length > 0
                  ? statusEntries.slice(0, 2).map(([s, c]) => `${c} ${s}`).join(' · ')
                  : 'No orders yet'
              }
              icon={ShoppingBag}
              color="#8F7BD1"
              bg="#FAF5FE"
            />
            <StatCard
              title="Treasures in Store"
              value={stats.active_products}
              subtitle={`${stats.hidden_products} hidden`}
              icon={Package}
              color="#F4A6C4"
              bg="#FDE8F0"
            />
            <StatCard
              title="Categories"
              value={stats.total_categories}
              subtitle="Catalogue collections"
              icon={Layers}
              color="#D4AF37"
              bg="#FEF9E7"
            />
          </div>

          {/* Charts & Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Chart: Orders Per Month */}
            <div className="lg:col-span-8 bg-[#FFFDFB] rounded-[28px] border border-[#E6DEF8] p-6 sm:p-8 shadow-pastel space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#4A3B5C]">
                    Orders Per Month
                  </h3>
                  <p className="text-xs text-[#8A7B9C]">
                    Recorded order volume grouped by month
                  </p>
                </div>
              </div>

              {stats.monthly_shipments.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-center border-b border-[#F0E5F5] px-4">
                  <div className="w-12 h-12 rounded-full bg-[#FAF5FE] border border-[#E6DEF8] flex items-center justify-center text-[#8F7BD1] mb-3">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <p className="font-serif text-base font-bold text-[#4A3B5C]">
                    No order history yet
                  </p>
                  <p className="text-xs text-[#8A7B9C] mt-1 max-w-xs">
                    Once customers place orders, monthly volume will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="h-56 flex items-end justify-between gap-2 sm:gap-4 pt-8 pb-2 px-2 border-b border-[#F0E5F5]">
                  {stats.monthly_shipments.map((bar, idx) => (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                      <span className="text-[10px] font-bold text-[#8A7B9C] tabular-nums">
                        {bar.parcels}
                      </span>
                      <div
                        style={{ height: bar.height }}
                        className="w-full max-w-[42px] bg-gradient-to-t from-[#B9A7E8] to-[#F8C8DC] rounded-t-xl group-hover:from-[#8F7BD1] group-hover:to-[#F4A6C4] transition-all shadow-xs"
                      />
                      <span className="text-xs font-semibold text-[#6B5B7D]">
                        {bar.month}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-[#8A7B9C] pt-1">
                <span>Total Recorded Orders: {totalParcels}</span>
                <span>Low-stock items: {stats.low_stock_products.length}</span>
              </div>
            </div>

            {/* Right Card: Quick Actions & Studio Snapshot */}
            <div className="lg:col-span-4 space-y-6">
              <div className="bg-[#FAF5FE] rounded-[28px] border border-[#E6DEF8] p-6 space-y-4">
                <h3 className="font-serif text-base font-bold text-[#4A3B5C]">
                  Quick Catalogue Shortcuts
                </h3>
                <div className="space-y-2 text-xs">
                  <button
                    onClick={() => setCurrentTab('products')}
                    className="w-full p-3 bg-white rounded-xl border border-[#E6DEF8] hover:border-[#B9A7E8] flex items-center justify-between transition-colors text-left"
                  >
                    <div>
                      <strong className="text-[#4A3B5C] block">Manage Product Inventory</strong>
                      <span className="text-[#8A7B9C]">{products.length} products listed</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8F7BD1]" />
                  </button>

                  <button
                    onClick={() => setCurrentTab('categories')}
                    className="w-full p-3 bg-white rounded-xl border border-[#E6DEF8] hover:border-[#B9A7E8] flex items-center justify-between transition-colors text-left"
                  >
                    <div>
                      <strong className="text-[#4A3B5C] block">Reorder Collections</strong>
                      <span className="text-[#8A7B9C]">{categories.length} categories listed</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8F7BD1]" />
                  </button>

                  <button
                    onClick={() => setCurrentTab('orders')}
                    className="w-full p-3 bg-white rounded-xl border border-[#E6DEF8] hover:border-[#B9A7E8] flex items-center justify-between transition-colors text-left"
                  >
                    <div>
                      <strong className="text-[#4A3B5C] block">Process Customer Orders</strong>
                      <span className="text-[#8A7B9C]">{orders.length} orders recorded</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8F7BD1]" />
                  </button>
                </div>
              </div>

              {/* Gentle affirmation reminder card */}
              <div className="p-6 rounded-[24px] bg-gradient-to-br from-[#FFF9F4] to-[#FDE8F0]/40 border border-[#E6DEF8] text-xs text-[#6B5B7D] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#8F7BD1]">
                  <Sparkles className="w-4 h-4 text-[#F4A6C4]" />
                  <span>Studio Reminder</span>
                </div>
                <p className="font-handwritten text-base text-[#4A3B5C] leading-snug">
                  "Every letter you stamp is a seed of gentle peace planted in someone's day."
                </p>
              </div>
            </div>
          </div>

          {/* Top Products & Low Stock */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#FFFDFB] rounded-[24px] border border-[#E6DEF8] p-6 shadow-pastel space-y-4">
              <h3 className="font-serif text-base font-bold text-[#4A3B5C]">Top Products</h3>
              {stats.top_products.length === 0 ? (
                <p className="text-xs text-[#8A7B9C]">No paid orders recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {stats.top_products.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF5FE] border border-[#F0E5F5]">
                      <span className="font-semibold text-[#4A3B5C] truncate pr-3">{item.name}</span>
                      <span className="text-[#6B5B7D] shrink-0 tabular-nums">
                        {item.quantity} sold · {formatPrice(item.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#FFFDFB] rounded-[24px] border border-[#E6DEF8] p-6 shadow-pastel space-y-4">
              <h3 className="font-serif text-base font-bold text-[#4A3B5C]">Low Stock Watch</h3>
              {stats.low_stock_products.length === 0 ? (
                <p className="text-xs text-[#8A7B9C]">No products at or below 5 units.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {stats.low_stock_products.map((item) => (
                    <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#FDEDEC]/60 border border-[#F5B7B1]">
                      <span className="font-semibold text-[#4A3B5C] truncate pr-3">{item.name}</span>
                      <span className="font-bold text-[#922B21] shrink-0 tabular-nums">
                        {item.stock} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Orders Preview */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#4A3B5C]">
                Recent Customer Orders
              </h3>
              <button
                onClick={() => setCurrentTab('orders')}
                className="text-xs text-[#8F7BD1] font-semibold hover:underline"
              >
                View all orders →
              </button>
            </div>
            <OrdersTable />
          </div>
        </div>
      )}

      {currentTab === 'products' && <ProductsManager />}
      {currentTab === 'categories' && <CategoriesManager />}
      {currentTab === 'orders' && <OrdersTable />}
    </DashboardLayout>
  );
}
