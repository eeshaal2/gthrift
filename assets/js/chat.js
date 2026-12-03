/* GThrift — shared helpers for conversations, statuses and reviews */
(function () {
  const GT = window.GT;
  const esc = GT.esc;

  GT.LABEL = {
    pending: "Waiting for review", approved: "Live", rejected: "Changes needed", reserved: "Order in progress",
    sold: "Sold", removed: "Withdrawn", awaiting_payment: "Awaiting payment", paid: "Paid", delivered: "Delivered",
    item_submitted: "Item submitted for verification", item_verified: "Payment requested",
    buyer_paid: "Payment submitted", payment_verified: "Payment verified", buyer_approved: "Buyer approved",
    completed: "Deal done", cancelled: "Cancelled", refunded: "Refunded", open: "Open", ordered: "Order created", closed: "Closed"
  };
  GT.ORDER_LABEL = {
    awaiting_payment: "Awaiting payment",
    item_submitted: "Item submitted for verification",
    item_verified: "Payment requested",
    buyer_paid: "Payment submitted",
    payment_verified: "Payment verified",
    delivered: "Waiting for buyer approval",
    buyer_approved: "Buyer approved",
    completed: "Deal done",
    cancelled: "Cancelled",
    refunded: "Refunded"
  };
  GT.orderLabel = (status, role) => {
    if (status === "awaiting_payment" && role === "buyer") return "Waiting for you to pay";
    if (status === "item_verified" && role === "seller") return "Waiting for buyer payment";
    if (status === "delivered" && role === "buyer") return "Item ready for your review";
    if (status === "delivered" && role === "seller") return "Waiting for buyer approval";
    if (status === "buyer_approved" && role === "buyer") return "Delivery approved";
    if (status === "buyer_approved" && role === "seller") return "Ready for payout";
    return GT.ORDER_LABEL[status] || status;
  };
  GT.pill = (status, label) => `<span class="pill ${esc(status)}">${esc(label || GT.LABEL[status] || status)}</span>`;
  GT.date = (s) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  GT.time = (s) => (s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  GT.ordCode = (id) => "ORD-" + String(id).padStart(4, "0");

  // ★★★★☆ 4.2 (5)
  GT.stars = (rating, count) => {
    if (!rating) return `<span class="muted small">No reviews yet</span>`;
    const r = Math.round(Number(rating));
    return `<span class="stars" title="${rating} out of 5">${"★".repeat(r)}<span class="off">${"★".repeat(5 - r)}</span></span>
            <span class="small"><strong>${Number(rating).toFixed(1)}</strong>${count != null ? ` <span class="muted">(${count})</span>` : ""}</span>`;
  };

  // Just the star icons, for a single review
  GT.starIcons = (rating) => {
    const r = Math.round(Number(rating) || 0);
    return `<span class="stars" title="${r} out of 5">${"★".repeat(r)}<span class="off">${"★".repeat(5 - r)}</span></span>`;
  };

  const WHO = { buyer: "Buyer", seller: "Seller", admin: "GThrift team" };

  // Messages → chat bubbles, from the point of view of `me` ("buyer" | "seller" | "admin")
  GT.renderMessages = (msgs, me, opts = {}) => {
    if (!msgs.length) return `<p class="muted center small">No messages yet.</p>`;
    return msgs
      .map((m) => {
        const mine = m.sender_role === me;
        const who = mine ? "You" : WHO[m.sender_role];
        let state = "";
        if (m.status === "pending")
          state = me === "admin"
            ? `<div class="msg-state pending">Waiting for your review</div>`
            : `<div class="msg-state pending">Under review by GThrift. The seller will see it once approved.</div>`;
        if (m.status === "rejected")
          state = `<div class="msg-state rejected">${me === "admin" ? "Rejected / hidden" : "Not delivered"}${m.moderation_note ? `: ${esc(m.moderation_note)}` : ""}</div>`;
        const tools = opts.adminTools
          ? `<div class="msg-tools">${m.status !== "approved" ? `<button class="link-btn" data-msg-approve="${m.id}">Approve</button>` : ""}
               ${m.status !== "rejected" ? `<button class="link-btn danger" data-msg-reject="${m.id}">${m.status === "pending" ? "Reject" : "Hide"}</button>` : ""}</div>`
          : "";
        return `<div class="msg ${mine ? "mine" : ""} ${m.sender_role === "admin" ? "team" : ""} ${m.status}">
            <div class="msg-head"><strong>${who}</strong><span>${GT.time(m.created_at)}</span></div>
            <div class="msg-body">${esc(m.body)}</div>
            ${state}${tools}
          </div>`;
      })
      .join("");
  };

  // Overall state of a conversation for the given viewer → [label, pill class]
  GT.threadState = (msgs, me, thread) => {
    if (thread && thread.status === "ordered") return ["Order created", "approved"];
    if (thread && thread.status === "seller_pending")
      return [me === "seller" ? "Your response needed" : "Waiting for seller", "pending"];
    if (thread && thread.status === "seller_declined")
      return ["Seller declined", "rejected"];
    if (thread && thread.status === "closed") return ["Closed", "removed"];
    if (!msgs.length) return ["—", ""];
    if (me === "admin") {
      if (msgs.some((m) => m.status === "pending")) return ["Needs review", "pending"];
      const last = msgs.filter((m) => m.status === "approved").pop();
      return last && last.sender_role === "buyer" ? ["Waiting for seller", "delivered"] : ["Answered", "approved"];
    }
    if (me === "buyer") {
      const lastBuyer = msgs.filter((m) => m.sender_role === "buyer").pop();
      const lastReply = msgs.filter((m) => m.sender_role !== "buyer" && m.status === "approved").pop();
      if (lastReply && (!lastBuyer || lastReply.created_at > lastBuyer.created_at)) return ["New reply", "paid"];
      if (lastBuyer && lastBuyer.status === "pending") return ["Under review", "pending"];
      if (lastBuyer && lastBuyer.status === "rejected") return ["Not approved", "rejected"];
      return ["Sent to seller", "delivered"];
    }
    const last = msgs.filter((m) => m.status === "approved" || m.sender_role === "seller").pop();
    return last && last.sender_role === "buyer" ? ["Needs your reply", "pending"] : ["Replied", "approved"];
  };
})();
