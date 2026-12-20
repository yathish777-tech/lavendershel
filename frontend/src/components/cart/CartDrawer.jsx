import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, CheckCircle2, HeartHandshake, Loader2, AlertCircle } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useProducts } from '../../context/ProductsContext.jsx';
import Drawer from '../ui/Drawer.jsx';
import Button from '../ui/Button.jsx';
import CartItem from './CartItem.jsx';
import confetti from 'canvas-confetti';
import { formatPrice } from '../../utils/formatPrice.js';
import { api } from '../../services/api.js';

// Dynamic Razorpay script loader
function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CartDrawer() {
  const {
    cart,
    isCartOpen,
    closeCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    applyPromoCode,
    subtotal,
    shipping,
    total,
    totalItemsCount
  } = useCart();

  const { showToast } = useProducts();

  const [promoInput, setPromoInput] = useState('');
  const [promoFeedback, setPromoFeedback] = useState(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutSuccess, setCheckoutSuccess] = useState(null);

  // Checkout form fields (always start empty)
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [giftNote, setGiftNote] = useState('');

  const freeShippingThreshold = 999;
  const progressToFreeShipping = Math.min(100, (subtotal / freeShippingThreshold) * 100);
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotal);

  const handleApplyPromo = (e) => {
    e.preventDefault();
    if (!promoInput.trim()) return;
    const res = applyPromoCode(promoInput);
    setPromoFeedback(res);
  };

  const handleCompleteOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0 || isSubmitting) return;

    setCheckoutError('');
    setIsSubmitting(true);
    try {
      // 1. Prepare items payload for backend calculation
      const orderPayload = {
        customer_name: customerName.trim(),
        email: customerEmail.trim(),
        phone: customerPhone.trim(),
        shipping_address: {
          address_line: shippingAddress.trim(),
          gift_note: giftNote.trim() || null
        },
        items: cart.map(i => ({
          product_id: i.productId,
          quantity: i.quantity,
          variant: i.variant ? { id: i.variant.id, name: i.variant.name } : null
        }))
      };

      // 2. Call backend /api/orders/create
      const orderData = await api.createOrder(orderPayload);

      // 3. Load Razorpay SDK — never bypass or mark paid from the browser
      const isLoaded = await loadRazorpayScript();

      if (!isLoaded || !window.Razorpay) {
        setCheckoutError(
          'Unable to load the payment gateway right now. Please check your connection and try again.'
        );
        setIsSubmitting(false);
        return;
      }

      // 4. Open Razorpay Checkout Modal
      const options = {
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'Lavendershell',
        description: 'Snail Mail & Stationery Order',
        order_id: orderData.razorpay_order_id,
        prefill: {
          name: customerName.trim(),
          email: customerEmail.trim(),
          contact: customerPhone.trim()
        },
        theme: {
          color: '#8F7BD1'
        },
        modal: {
          ondismiss: function () {
            setIsSubmitting(false);
            showToast('Payment window closed. Your items are safe in your bag. ✿', 'info');
          }
        },
        handler: async function (response) {
          try {
            // 5. Call backend /api/payments/verify
            const verifyRes = await api.verifyPayment({
              order_id: orderData.order_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            if (verifyRes.success) {
              triggerSuccessState(orderData.order_id, orderData.total ?? total);
            } else {
              setCheckoutError('Payment verification failed. Please contact studio support.');
              setIsSubmitting(false);
            }
          } catch (verifyErr) {
            setCheckoutError(`Error verifying payment: ${verifyErr.message}`);
            setIsSubmitting(false);
          }
        }
      };

      const rzpInstance = new window.Razorpay(options);
      rzpInstance.on('payment.failed', function (resp) {
        setCheckoutError('Payment failed: ' + (resp.error?.description || 'Transaction declined'));
        setIsSubmitting(false);
      });
      rzpInstance.open();
    } catch (err) {
      setCheckoutError(err.message || 'Could not start checkout. Please try again.');
      setIsSubmitting(false);
    }
  };

  const triggerSuccessState = (orderId, orderTotal) => {
    try {
      confetti({
        particleCount: 50,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#B9A7E8', '#F8C8DC', '#FFEAA7', '#8F7BD1']
      });
    } catch {
      // fallback
    }

    setCheckoutSuccess({
      id: orderId,
      customerName: customerName.trim(),
      total: orderTotal,
      status: 'paid'
    });
    clearCart();
    setCheckoutError('');
    setIsSubmitting(false);
    showToast(`Order #${orderId} confirmed with love! 💌`);
  };

  const handleClose = () => {
    setIsCheckingOut(false);
    setCheckoutSuccess(null);
    setCheckoutError('');
    setIsSubmitting(false);
    closeCart();
  };

  return (
    <Drawer
      isOpen={isCartOpen}
      onClose={handleClose}
      title="Your Snail Mail Bag"
      subtitle={`${totalItemsCount} ${totalItemsCount === 1 ? 'item' : 'items'} waiting for you`}
      width="max-w-md"
    >
      <div className="flex flex-col h-full justify-between">
        {/* If Order Just Succeeded */}
        {checkoutSuccess ? (
          <div className="py-10 px-2 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#E6DEF8] text-[#8F7BD1] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h4 className="font-serif text-2xl font-bold text-[#4A3B5C]">
              Order Confirmed! ✿
            </h4>
            <p className="text-xs text-[#6B5B7D] max-w-xs mx-auto leading-relaxed">
              Thank you, {checkoutSuccess.customerName}. We have received your order and will share tracking details once it is dispatched.
            </p>
            <div className="p-4 rounded-2xl bg-[#FAF5FE] border border-[#E6DEF8] text-left text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#8A7B9C]">Order ID:</span>
                <span className="font-bold text-[#4A3B5C]">{checkoutSuccess.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8A7B9C]">Total Paid:</span>
                <span className="font-bold text-[#4A3B5C]">{formatPrice(checkoutSuccess.total)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8A7B9C]">Status:</span>
                <span className="text-[#8F7BD1] font-semibold uppercase">{checkoutSuccess.status}</span>
              </div>
            </div>
            <Button variant="primary" size="md" onClick={handleClose}>
              Continue Exploring
            </Button>
          </div>
        ) : cart.length === 0 ? (
          /* Empty Bag State */
          <div className="py-16 text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-full bg-[#FDE8F0] flex items-center justify-center text-3xl">
              🐚
            </div>
            <h4 className="font-serif text-lg font-bold text-[#4A3B5C]">
              Your postal bag is empty
            </h4>
            <p className="text-xs text-[#8A7B9C] max-w-xs mx-auto">
              Treat your soul to an illustrated letter, guided journal, or celestial stickers.
            </p>
            <div className="pt-3">
              <Button variant="outline" size="sm" onClick={handleClose}>
                Browse Collections
              </Button>
            </div>
          </div>
        ) : (
          /* Active Bag Contents & Checkout */
          <div className="space-y-5">
            {/* Free Shipping Progress Indicator */}
            <div className="bg-[#FAF5FE] p-3 rounded-2xl border border-[#E6DEF8]">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#4A3B5C]">
                  {remainingForFreeShipping > 0
                    ? `Add ${formatPrice(remainingForFreeShipping)} more for Free Shipping`
                    : 'Yay! You unlocked Free Shipping! ✿'}
                </span>
                <span className="text-[10px] text-[#8F7BD1] font-bold">
                  {Math.round(progressToFreeShipping)}%
                </span>
              </div>
              <div className="w-full h-2 bg-[#E6DEF8] rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-gradient-to-r from-[#B9A7E8] to-[#F4A6C4] rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${progressToFreeShipping}%` }}
                  transition={{ duration: 0.5 }}
                />
              </div>
            </div>

            {/* Cart Items List */}
            <div className="space-y-3 max-h-[42vh] overflow-y-auto pr-1">
              <AnimatePresence>
                {cart.map((item) => (
                  <CartItem
                    key={item.cartItemId}
                    item={item}
                    onUpdateQuantity={updateQuantity}
                    onRemove={removeFromCart}
                  />
                ))}
              </AnimatePresence>
            </div>

            {/* Promo Code Input (coming soon) */}
            {!isCheckingOut && (
              <form onSubmit={handleApplyPromo} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Promo code (not available yet)"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  className="flex-1 h-9 px-3.5 text-xs bg-white border border-[#E6DEF8] rounded-full outline-none focus:border-[#B9A7E8] text-[#4A3B5C]"
                />
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold rounded-full bg-[#E6DEF8] text-[#4A3B5C] hover:bg-[#D4C6F4] transition-colors cursor-pointer shrink-0"
                >
                  Apply
                </button>
              </form>
            )}

            {promoFeedback && (
              <p className="text-xs text-[#6B5B7D] bg-[#FAF5FE] border border-[#E6DEF8] rounded-xl px-3 py-2">
                {promoFeedback.message}
              </p>
            )}

            {/* Checkout Error Banner */}
            {checkoutError && (
              <div className="p-3 rounded-2xl bg-[#FDEDEC] border border-[#F5B7B1] text-[#922B21] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{checkoutError}</span>
              </div>
            )}

            {/* Checkout Form */}
            {isCheckingOut && (
              <form id="checkout-form" onSubmit={handleCompleteOrder} className="p-4 rounded-2xl bg-[#FFF9F4] border border-[#E6DEF8] space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-[#4A3B5C] uppercase tracking-wider">
                    Recipient & Delivery Details
                  </h5>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCheckingOut(false);
                      setCheckoutError('');
                    }}
                    className="text-[11px] text-[#8F7BD1] hover:underline"
                  >
                    Back to Bag
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6DEF8] rounded-xl outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="email"
                    required
                    placeholder="Email Address"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6DEF8] rounded-xl outline-none"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Phone (for delivery)"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6DEF8] rounded-xl outline-none"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Full Postal Address"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6DEF8] rounded-xl outline-none"
                />
                <input
                  type="text"
                  placeholder="Personal gift card note (optional)"
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6DEF8] rounded-xl outline-none"
                />
              </form>
            )}

            {/* Price Calculations */}
            <div className="pt-3 border-t border-[#F0E5F5] space-y-1.5 text-xs text-[#6B5B7D]">
              <div className="flex items-center justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-[#4A3B5C] tabular-nums">
                  {formatPrice(subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Shipping</span>
                <span className="tabular-nums">
                  {shipping === 0 ? <strong className="text-[#117A65]">FREE</strong> : formatPrice(shipping)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm font-bold text-[#4A3B5C] pt-2 border-t border-[#F0E5F5]">
                <span>Total</span>
                <span className="text-base text-[#8F7BD1] tabular-nums">
                  {formatPrice(total)}
                </span>
              </div>
            </div>

            {/* Bottom Button */}
            <div className="pt-2">
              {isCheckingOut ? (
                <Button
                  type="submit"
                  form="checkout-form"
                  variant="primary"
                  size="lg"
                  disabled={isSubmitting}
                  className="w-full"
                >
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Initiating Razorpay...</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <HeartHandshake className="w-4 h-4" />
                      <span>{checkoutError ? 'Retry Payment' : 'Pay with Razorpay'} ({formatPrice(total)}) ✿</span>
                    </span>
                  )}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => setIsCheckingOut(true)}
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
