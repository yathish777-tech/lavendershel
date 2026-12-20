import React, { useState } from 'react';
import { useProducts } from '../context/ProductsContext.jsx';
import Modal from '../components/ui/Modal.jsx';
import { formatPrice } from '../utils/formatPrice.js';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' }
];

const STATUS_COLORS = {
  pending: 'bg-[#FEF9E7] text-[#9A7D0A] border-[#F9E79F]',
  paid: 'bg-[#E8F8F5] text-[#117A65] border-[#A3E4D7]',
  processing: 'bg-[#FEF9E7] text-[#9A7D0A] border-[#F9E79F]',
  shipped: 'bg-[#EBF5FB] text-[#2471A3] border-[#AED6F1]',
  delivered: 'bg-[#E8F8F5] text-[#117A65] border-[#A3E4D7]',
  cancelled: 'bg-[#FDEDEC] text-[#922B21] border-[#F5B7B1]',
  failed: 'bg-[#FDEDEC] text-[#922B21] border-[#F5B7B1]'
};

function formatAddress(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  return [addr.address_line, addr.city, addr.state, addr.pincode, addr.country]
    .filter(Boolean)
    .join(', ');
}

function formatVariant(variant) {
  if (!variant) return '';
  if (typeof variant === 'string') return variant;
  return variant.name || variant.id || '';
}

export default function OrdersTable() {
  const { orders, updateOrderStatus } = useProducts();
  const [selectedOrder, setSelectedOrder] = useState(null);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="font-serif text-2xl font-bold text-[#4A3B5C]">
          Snail Mail Orders & Parcels
        </h2>
        <p className="text-xs text-[#8A7B9C] mt-0.5">
          Customer orders synced from the backend checkout API.
        </p>
      </div>

      {/* Orders Table */}
      <div className="bg-[#FFFDFB] rounded-[24px] border border-[#E6DEF8] shadow-pastel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#6B5B7D] border-collapse">
            <thead className="bg-[#FAF5FE] text-[#8F7BD1] font-serif uppercase tracking-wider text-[11px] border-b border-[#E6DEF8]">
              <tr>
                <th className="py-3.5 px-4 align-middle">Order ID</th>
                <th className="py-3.5 px-3 align-middle">Date</th>
                <th className="py-3.5 px-3 align-middle">Customer</th>
                <th className="py-3.5 px-3 align-middle">Items</th>
                <th className="py-3.5 px-3 align-middle">Total</th>
                <th className="py-3.5 px-3 align-middle">Status</th>
                <th className="py-3.5 px-4 align-middle text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5EDF8]">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-xs text-[#8A7B9C]">
                    No orders recorded yet.
                  </td>
                </tr>
              ) : orders.map((order) => {
                const customerName = order.customer_name || order.customerName || 'Guest';
                const orderDate = order.created_at
                  ? String(order.created_at).split('T')[0]
                  : order.date || '—';
                const itemsList = Array.isArray(order.items) ? order.items : [];
                const itemsCount =
                  order.itemsCount ??
                  itemsList.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
                const normalizedStatus = String(order.status || 'processing').toLowerCase();

                return (
                  <tr key={order.id} className="hover:bg-[#FAF6FE]/50 transition-colors">
                    <td className="py-3 px-4 align-middle font-mono font-bold text-[#4A3B5C]">
                      #{order.id}
                    </td>
                    <td className="py-3 px-3 align-middle tabular-nums">
                      {orderDate}
                    </td>
                    <td className="py-3 px-3 align-middle">
                      <strong className="text-[#4A3B5C] block leading-tight">{customerName}</strong>
                      <span className="text-[11px] text-[#8A7B9C] leading-normal">{order.email}</span>
                    </td>
                    <td className="py-3 px-3 align-middle tabular-nums">
                      {itemsCount} {itemsCount === 1 ? 'parcel' : 'items'}
                    </td>
                    <td className="py-3 px-3 align-middle font-bold text-[#4A3B5C] tabular-nums">
                      {formatPrice(order.total)}
                    </td>
                    <td className="py-3 px-3 align-middle">
                      <select
                        aria-label={`Order status for ${order.id}`}
                        value={normalizedStatus}
                        onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border outline-none cursor-pointer ${
                          STATUS_COLORS[normalizedStatus] || STATUS_COLORS.processing
                        }`}
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 align-middle text-right">
                      <button
                        onClick={() => setSelectedOrder(order)}
                        className="px-3 py-1 rounded-xl text-xs font-semibold text-[#8F7BD1] hover:bg-[#FAF5FE] border border-[#E6DEF8] transition-colors"
                      >
                        View Items
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Modal */}
      <Modal
        isOpen={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order #${selectedOrder.id}` : ''}
        subtitle="Customer delivery details and purchased stationery"
        maxWidth="max-w-lg"
      >
        {selectedOrder && (() => {
          const customerName = selectedOrder.customer_name || selectedOrder.customerName || 'Guest';
          const addressText = formatAddress(selectedOrder.shipping_address || selectedOrder.address);
          const giftNote = selectedOrder.giftNote || selectedOrder.shipping_address?.gift_note;
          const tracking = selectedOrder.trackingNumber || selectedOrder.tracking_number || 'Pending';
          const itemsList = Array.isArray(selectedOrder.items) ? selectedOrder.items : [];

          return (
            <div className="space-y-4 pt-2 text-xs text-[#6B5B7D]">
              <div className="p-3.5 rounded-2xl bg-[#FAF5FE] border border-[#E6DEF8] space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#8A7B9C] shrink-0">Customer:</span>
                  <span className="font-bold text-[#4A3B5C] text-right">{customerName}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#8A7B9C] shrink-0">Email:</span>
                  <span className="text-[#4A3B5C] text-right">{selectedOrder.email}</span>
                </div>
                {addressText && (
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[#8A7B9C] shrink-0">Address:</span>
                    <span className="text-[#4A3B5C] text-right leading-relaxed">{addressText}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#8A7B9C] shrink-0">Tracking:</span>
                  <span className="font-mono text-[#8F7BD1] text-right">{tracking}</span>
                </div>
              </div>

              {giftNote && (
                <div className="p-3 bg-[#FFF9F4] rounded-xl border border-[#E6DEF8]">
                  <strong className="text-[#4A3B5C] block mb-0.5">Gift Note:</strong>
                  <p className="italic font-handwritten text-sm text-[#4A3B5C]">
                    "{giftNote}"
                  </p>
                </div>
              )}

              <div>
                <h5 className="font-serif font-bold text-sm text-[#4A3B5C] mb-2">
                  Purchased Treasures:
                </h5>
                <div className="space-y-2">
                  {itemsList.map((item, idx) => {
                    const itemName = item.name_snapshot || item.name || 'Item';
                    const itemPrice = Number(item.price_snapshot ?? item.price ?? 0);
                    const qty = Number(item.quantity) || 1;
                    const variantLabel = formatVariant(item.variant);

                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-white border border-[#F0E5F5] flex justify-between items-center"
                      >
                        <div>
                          <strong className="text-[#4A3B5C] block">{itemName}</strong>
                          {variantLabel && (
                            <span className="text-[10px] text-[#8A7B9C]">Variant: {variantLabel}</span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="tabular-nums">Qty: {qty}</span>
                          <span className="block font-bold text-[#4A3B5C] tabular-nums">
                            {formatPrice(itemPrice * qty)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-[#F0E5F5] flex justify-between items-center text-sm font-bold text-[#4A3B5C]">
                <span>Total Paid</span>
                <span className="text-[#8F7BD1] text-base tabular-nums">
                  {formatPrice(selectedOrder.total)}
                </span>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
