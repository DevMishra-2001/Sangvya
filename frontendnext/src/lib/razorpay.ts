// Razorpay Checkout, loaded the first time it's needed
interface Reply {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}
interface Options {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
  handler: (r: Reply) => void;
  modal: { ondismiss: () => void };
}
declare global {
  interface Window {
    Razorpay?: new (options: Options) => { open: () => void };
  }
}

let loading: Promise<void> | null = null;
function load() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("Razorpay Checkout didn't load — check your connection and try again."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// An open dialog blocks clicks outside itself and pulls the focus back, so Razorpay's window on top of it
// couldn't be used. While Checkout is open its container takes clicks and keeps the focus.
function freeFromDialogs() {
  const style = document.createElement("style");
  style.textContent = ".razorpay-container, .razorpay-container iframe { pointer-events: auto !important; }";
  document.head.appendChild(style);
  const inside = (n: EventTarget | null) => n instanceof Element && n.closest(".razorpay-container") !== null;
  const keep = (e: FocusEvent) => {
    if (inside(e.target) || inside(e.relatedTarget)) e.stopImmediatePropagation();
  };
  window.addEventListener("focusin", keep, true);
  window.addEventListener("focusout", keep, true);
  return () => {
    style.remove();
    window.removeEventListener("focusin", keep, true);
    window.removeEventListener("focusout", keep, true);
  };
}

// Resolves with Razorpay's signed reply, or null when the person closes it
export async function openCheckout(key: string, subscriptionId: string, description: string, prefill: Options["prefill"] = {}): Promise<{ paymentId: string; subscriptionId: string; signature: string } | null> {
  await load();
  const release = freeFromDialogs();
  return new Promise<{ paymentId: string; subscriptionId: string; signature: string } | null>((resolve) => {
    new window.Razorpay!({
      key,
      subscription_id: subscriptionId,
      name: "Workkind",
      description,
      prefill,
      handler: (r) => resolve({ paymentId: r.razorpay_payment_id, subscriptionId: r.razorpay_subscription_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  }).finally(release);
}
