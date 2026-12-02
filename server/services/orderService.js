import {
  queryAll,
  queryOne,
  run,
  transaction,
  mapOrderRow,
  mapOrderItemRow,
  mapProductRow
} from '../db/database.js';
import { addAuditLog, addNotification, createHttpError } from './auditService.js';
import { syncDeliveryForOrder } from './deliveryService.js';

const ALLOWED_PRODUCT_CATEGORIES = new Set(['Seeds', 'Fertilizers', 'Bio-pesticides', 'Tools', 'Other']);
const ALLOWED_ORDER_TRANSITIONS = {
  PLACED: ['PACKED', 'CANCELLED'],
  PACKED: ['DISPATCHED', 'DELIVERED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

const PRODUCT_CATEGORY_IMAGES = {
  Seeds: 'assets/images/product_seeds.svg',
  Fertilizers: 'assets/images/product_fertilizer.svg',
  'Bio-pesticides': 'assets/images/product_pesticide.svg',
  Tools: 'assets/images/product_paddy.svg',
  Other: 'assets/images/product_seeds.svg'
};

export function createProduct({ supplierUser, body }) {
  if (!supplierUser || !['supplier', 'admin'].includes(supplierUser.role)) {
    throw createHttpError(403, 'Only suppliers or admins can add products');
  }
  if (supplierUser.role === 'supplier' && ['REJECTED', 'SUSPENDED'].includes(supplierUser.verification_status)) {
    throw createHttpError(403, 'Rejected or suspended suppliers cannot publish store products');
  }

  const { name, category = 'Seeds', description = '', price, unit, stock, status = 'ACTIVE', image, proofDoc } = body || {};
  const cleanName = String(name || '').trim();
  const cleanUnit = String(unit || '').trim();
  const parsedPrice = Number(price);
  const parsedStock = Number(stock);

  if (!cleanName || cleanName.length < 2) {
    throw createHttpError(400, 'Product name is required (min 2 characters)');
  }
  if (!ALLOWED_PRODUCT_CATEGORIES.has(category)) {
    throw createHttpError(400, `Invalid category. Must be one of: ${Array.from(ALLOWED_PRODUCT_CATEGORIES).join(', ')}`);
  }
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    throw createHttpError(400, 'Product price must be greater than 0');
  }
  if (!cleanUnit) {
    throw createHttpError(400, 'Product unit (e.g. 50 kg Bag) is required');
  }
  if (!Number.isInteger(parsedStock) || parsedStock < 0) {
    throw createHttpError(400, 'Stock quantity must be a non-negative integer');
  }
  const normalizedStatus = String(status).toUpperCase();
  if (!['ACTIVE', 'INACTIVE', 'OUT_OF_STOCK'].includes(normalizedStatus)) {
    throw createHttpError(400, 'Invalid product status');
  }

  const prodId = `p_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const sellerName = supplierUser.store_name || supplierUser.name;
  const effectiveStatus = parsedStock === 0 && normalizedStatus === 'ACTIVE' ? 'OUT_OF_STOCK' : normalizedStatus;

  transaction(() => {
    run(
      `INSERT INTO products (
        id, supplier_id, name, category, description, price, unit, stock, seller, seller_verified, rating, status, image, proof_doc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, ?, ?, ?)`,
      [
        prodId,
        supplierUser.id,
        cleanName,
        category,
        String(description || '').trim(),
        parsedPrice,
        cleanUnit,
        parsedStock,
        sellerName,
        supplierUser.verification_status === 'APPROVED' ? 1 : 0,
        effectiveStatus,
        image || PRODUCT_CATEGORY_IMAGES[category] || 'assets/images/product_seeds.svg',
        proofDoc ? String(proofDoc).trim() : null
      ]
    );
    addAuditLog({
      actorUserId: supplierUser.id,
      actor: sellerName,
      action: `Added store product: ${cleanName} (₹${parsedPrice}, Stock: ${parsedStock})`,
      targetType: 'product',
      targetId: prodId,
      afterState: { name: cleanName, price: parsedPrice, stock: parsedStock, status: effectiveStatus }
    });
  });

  return mapProductRow(queryOne(`SELECT * FROM products WHERE id = ?`, [prodId]));
}

export function createProductsBatch({ supplierUser, items }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(400, 'At least one product item is required');
  }
  const created = [];
  transaction(() => {
    for (const item of items) {
      created.push(createProduct({ supplierUser, body: item }));
    }
  });
  return created;
}

export function updateProduct({ productId, actingUser, updates = {} }) {
  const existing = queryOne(`SELECT * FROM products WHERE id = ?`, [productId]);
  if (!existing) throw createHttpError(404, 'Product not found');

  if (actingUser.role !== 'admin' && existing.supplier_id !== actingUser.id) {
    throw createHttpError(403, 'Forbidden: you can only modify your own products');
  }

  const nextName = updates.name !== undefined ? String(updates.name).trim() : existing.name;
  const nextCategory = updates.category !== undefined ? updates.category : existing.category;
  const nextDesc = updates.description !== undefined ? String(updates.description).trim() : (existing.description || '');
  const nextPrice = updates.price !== undefined ? Number(updates.price) : existing.price;
  const nextUnit = updates.unit !== undefined ? String(updates.unit).trim() : existing.unit;
  const nextStock = updates.stock !== undefined ? Number(updates.stock) : existing.stock;
  const nextImage = updates.image !== undefined && String(updates.image).trim() ? String(updates.image).trim() : existing.image;
  const nextProofDoc = updates.proofDoc !== undefined ? (String(updates.proofDoc).trim() || null) : existing.proof_doc;
  let nextStatus = updates.status !== undefined ? String(updates.status).toUpperCase() : existing.status;

  if (!nextName) throw createHttpError(400, 'Product name cannot be empty');
  if (!ALLOWED_PRODUCT_CATEGORIES.has(nextCategory)) throw createHttpError(400, 'Invalid category');
  if (!Number.isFinite(nextPrice) || nextPrice <= 0) throw createHttpError(400, 'Price must be greater than 0');
  if (!nextUnit) throw createHttpError(400, 'Unit cannot be empty');
  if (!Number.isInteger(nextStock) || nextStock < 0) throw createHttpError(400, 'Stock must be a non-negative integer');
  if (!['ACTIVE', 'INACTIVE', 'OUT_OF_STOCK'].includes(nextStatus)) throw createHttpError(400, 'Invalid product status');

  if (nextStock > 0 && nextStatus === 'OUT_OF_STOCK' && updates.status === undefined) {
    nextStatus = 'ACTIVE';
  } else if (nextStock === 0 && nextStatus === 'ACTIVE') {
    nextStatus = 'OUT_OF_STOCK';
  }

  transaction(() => {
    run(
      `UPDATE products
       SET name = ?, category = ?, description = ?, price = ?, unit = ?, stock = ?, status = ?, image = ?, proof_doc = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [nextName, nextCategory, nextDesc, nextPrice, nextUnit, nextStock, nextStatus, nextImage, nextProofDoc, productId]
    );
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated product ${nextName} (Price: ₹${nextPrice}, Stock: ${nextStock})`,
      targetType: 'product',
      targetId: productId,
      beforeState: { price: existing.price, stock: existing.stock, status: existing.status },
      afterState: { price: nextPrice, stock: nextStock, status: nextStatus }
    });
  });

  return mapProductRow(queryOne(`SELECT * FROM products WHERE id = ?`, [productId]));
}

export function deleteProduct({ productId, actingUser }) {
  const existing = queryOne(`SELECT * FROM products WHERE id = ?`, [productId]);
  if (!existing) throw createHttpError(404, 'Product not found');
  if (actingUser.role !== 'admin' && existing.supplier_id !== actingUser.id) {
    throw createHttpError(403, 'Forbidden: you can only delete your own products');
  }

  const activeOrderItem = queryOne(
    `SELECT oi.id FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id = ? AND o.status IN ('PLACED', 'PACKED', 'DISPATCHED')
     LIMIT 1`,
    [productId]
  );
  if (activeOrderItem) {
    throw createHttpError(409, 'Cannot delete product with active unfulfilled orders; mark it INACTIVE instead');
  }

  transaction(() => {
    run(`DELETE FROM products WHERE id = ?`, [productId]);
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Deleted product ${existing.name}`,
      targetType: 'product',
      targetId: productId,
      beforeState: { name: existing.name, stock: existing.stock }
    });
  });

  return { deletedId: productId };
}

export function getOrderWithItems(orderId) {
  const orderRow = queryOne(`SELECT * FROM orders WHERE id = ?`, [orderId]);
  if (!orderRow) return null;
  const itemRows = queryAll(`SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid ASC`, [orderId]);
  const mappedItems = itemRows.length ? itemRows.map(mapOrderItemRow) : null;
  return mapOrderRow(orderRow, mappedItems);
}

export function listOrdersForUser(actingUser) {
  if (actingUser.role === 'admin') {
    const rows = queryAll(`SELECT * FROM orders ORDER BY created_at DESC, rowid DESC`);
    return rows.map(r => getOrderWithItems(r.id));
  }
  if (actingUser.role === 'farmer') {
    const rows = queryAll(
      `SELECT * FROM orders WHERE farmer_id = ? ORDER BY created_at DESC, rowid DESC`,
      [actingUser.id]
    );
    return rows.map(r => getOrderWithItems(r.id));
  }
  if (actingUser.role === 'supplier') {
    const rows = queryAll(
      `SELECT DISTINCT o.* FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE oi.supplier_id = ?
       ORDER BY o.created_at DESC, o.rowid DESC`,
      [actingUser.id]
    );
    return rows.map(r => {
      const itemRows = queryAll(
        `SELECT * FROM order_items WHERE order_id = ? AND supplier_id = ? ORDER BY rowid ASC`,
        [r.id, actingUser.id]
      );
      const supplierItems = itemRows.map(mapOrderItemRow);
      const supplierSubtotal = supplierItems.reduce((sum, it) => sum + it.lineTotal, 0);
      return {
        ...mapOrderRow(r, supplierItems),
        supplierSubtotal
      };
    });
  }
  return [];
}

export function createOrder({ farmerUser, items, deliveryAddress }) {
  if (!farmerUser || farmerUser.role !== 'farmer') {
    throw createHttpError(403, 'Only farmers can place store orders');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(400, 'Cart items are required');
  }
  const cleanAddress = String(deliveryAddress || '').trim();
  if (!cleanAddress || cleanAddress.length < 5) {
    throw createHttpError(400, 'A valid farm delivery address is required');
  }

  // Merge duplicate product IDs cleanly so stock checks are exact across the whole cart
  const mergedQtyByProductId = new Map();
  for (const rawItem of items) {
    const productId = rawItem?.productId || rawItem?.id;
    const qty = Number(rawItem?.qty ?? rawItem?.quantity);
    if (!productId || !Number.isInteger(qty) || qty < 1) {
      throw createHttpError(400, 'Each order item must have a valid productId and positive integer quantity');
    }
    mergedQtyByProductId.set(productId, (mergedQtyByProductId.get(productId) || 0) + qty);
  }

  const orderId = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    const resolvedLines = [];
    let totalAmount = 0;
    const supplierIds = new Set();

    for (const [productId, qty] of mergedQtyByProductId.entries()) {
      const prod = queryOne(`SELECT * FROM products WHERE id = ?`, [productId]);
      if (!prod) {
        throw createHttpError(404, `Product ${productId} not found`);
      }
      if (prod.status !== 'ACTIVE') {
        throw createHttpError(409, `Product "${prod.name}" is currently unavailable (${prod.status})`);
      }
      if (prod.stock < qty) {
        throw createHttpError(
          409,
          `Insufficient stock for "${prod.name}": requested ${qty}, available ${prod.stock}`
        );
      }

      const nextStock = prod.stock - qty;
      const nextProdStatus = nextStock === 0 ? 'OUT_OF_STOCK' : prod.status;
      run(
        `UPDATE products SET stock = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
        [nextStock, nextProdStatus, prod.id]
      );

      const lineTotal = prod.price * qty;
      totalAmount += lineTotal;
      supplierIds.add(prod.supplier_id);
      resolvedLines.push({
        productId: prod.id,
        supplierId: prod.supplier_id,
        name: prod.name,
        unit: prod.unit,
        qty,
        price: prod.price,
        lineTotal
      });
    }

    const firstLine = resolvedLines[0];
    const summaryName =
      resolvedLines.length > 1
        ? `${firstLine.name} + ${resolvedLines.length - 1} more`
        : `${firstLine.name} (${firstLine.qty}x)`;

    run(
      `INSERT INTO orders (
        id, farmer_id, farmer_name, product_name, items, total_amount, status, payment_status, delivery_address
      ) VALUES (?, ?, ?, ?, ?, ?, 'PLACED', 'SIMULATED_PAID', ?)`,
      [
        orderId,
        farmerUser.id,
        farmerUser.name,
        summaryName,
        JSON.stringify(resolvedLines),
        totalAmount,
        cleanAddress
      ]
    );

    resolvedLines.forEach((line, idx) => {
      run(
        `INSERT INTO order_items (
          id, order_id, product_id, supplier_id, product_name, unit, quantity, unit_price, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `OI_${orderId}_${idx + 1}`,
          orderId,
          line.productId,
          line.supplierId,
          line.name,
          line.unit,
          line.qty,
          line.price,
          line.lineTotal
        ]
      );
    });

    run(
      `INSERT INTO payment_transactions (
        id, reference_type, reference_id, payer_id, payee_id, gross_amount, platform_fee, net_payout, mode, status, notes
      ) VALUES (?, 'order', ?, ?, ?, ?, 0, ?, 'SIMULATED', 'SIMULATED_PAID', ?)`,
      [
        `TXN_${orderId}`,
        orderId,
        farmerUser.id,
        firstLine.supplierId,
        totalAmount,
        totalAmount,
        'Simulated agro-store order payment (no real payment processor)'
      ]
    );

    addNotification({
      userId: farmerUser.id,
      type: 'ORDER',
      referenceType: 'order',
      referenceId: orderId,
      text: `Order ${orderId} for ₹${totalAmount.toLocaleString()} placed (simulated payment).`
    });
    for (const supId of supplierIds) {
      addNotification({
        userId: supId,
        type: 'ORDER',
        referenceType: 'order',
        referenceId: orderId,
        text: `New store order ${orderId} from ${farmerUser.name} awaiting packing.`
      });
    }

    addAuditLog({
      actorUserId: farmerUser.id,
      actor: farmerUser.name,
      action: `Placed store order ${orderId} (Simulated Total: ₹${totalAmount})`,
      targetType: 'order',
      targetId: orderId,
      afterState: { status: 'PLACED', totalAmount, itemCount: resolvedLines.length }
    });

    const createdOrderRow = queryOne(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    syncDeliveryForOrder(createdOrderRow);
  });

  return getOrderWithItems(orderId);
}

export function transitionOrderStatus({ orderId, nextStatusRaw, actingUser, reason = '' }) {
  const existing = queryOne(`SELECT * FROM orders WHERE id = ?`, [orderId]);
  if (!existing) {
    throw createHttpError(404, 'Order not found');
  }

  const nextStatus = String(nextStatusRaw || '').trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_ORDER_TRANSITIONS, nextStatus)) {
    throw createHttpError(400, `Invalid order status: ${nextStatusRaw}`);
  }

  const currentStatus = String(existing.status).toUpperCase();
  const allowedNext = ALLOWED_ORDER_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw createHttpError(400, `Invalid order transition from ${currentStatus} to ${nextStatus}`);
  }

  const orderItems = queryAll(`SELECT * FROM order_items WHERE order_id = ?`, [orderId]);
  const supplierIds = new Set(orderItems.map(i => i.supplier_id).filter(Boolean));
  const isFarmer = actingUser.id === existing.farmer_id;
  const isSupplierForOrder = actingUser.role === 'supplier' && supplierIds.has(actingUser.id);
  const isAdmin = actingUser.role === 'admin';

  if (!isFarmer && !isSupplierForOrder && !isAdmin) {
    throw createHttpError(403, 'Forbidden: you do not own this order');
  }

  if (['PACKED', 'DISPATCHED'].includes(nextStatus) && !isSupplierForOrder && !isAdmin) {
    throw createHttpError(403, `Only the order supplier or admin can mark order ${nextStatus}`);
  }
  if (nextStatus === 'DELIVERED') {
    if (currentStatus === 'PACKED' && !isSupplierForOrder && !isAdmin) {
      throw createHttpError(403, 'Only the supplier or admin can mark a packed order delivered');
    }
    if (currentStatus === 'DISPATCHED' && !isSupplierForOrder && !isFarmer && !isAdmin) {
      throw createHttpError(403, 'Unauthorized to mark order delivered');
    }
  }

  const cleanReason = String(reason || '').trim() || null;
  let nextPaymentStatus = existing.payment_status;
  if (nextStatus === 'CANCELLED') {
    nextPaymentStatus = 'SIMULATED_REFUNDED';
  } else if (nextStatus === 'DELIVERED') {
    nextPaymentStatus = 'SIMULATED_PAID';
  }

  transaction(() => {
    if (nextStatus === 'CANCELLED') {
      for (const item of orderItems) {
        if (item.product_id) {
          run(
            `UPDATE products
             SET stock = stock + ?,
                 status = CASE WHEN status = 'OUT_OF_STOCK' THEN 'ACTIVE' ELSE status END,
                 updated_at = datetime('now')
             WHERE id = ?`,
            [item.quantity, item.product_id]
          );
        }
      }
      run(
        `UPDATE payment_transactions SET status = 'SIMULATED_REFUNDED', updated_at = datetime('now')
         WHERE reference_type = 'order' AND reference_id = ?`,
        [orderId]
      );
    }

    run(
      `UPDATE orders
       SET status = ?, payment_status = ?, cancellation_reason = COALESCE(?, cancellation_reason), updated_at = datetime('now')
       WHERE id = ?`,
      [nextStatus, nextPaymentStatus, cleanReason, orderId]
    );

    addNotification({
      userId: existing.farmer_id,
      type: 'ORDER',
      referenceType: 'order',
      referenceId: orderId,
      text: `Store order ${orderId} updated to ${nextStatus}.`
    });
    for (const supId of supplierIds) {
      addNotification({
        userId: supId,
        type: 'ORDER',
        referenceType: 'order',
        referenceId: orderId,
        text: `Store order ${orderId} marked ${nextStatus} by ${actingUser.name}.`
      });
    }

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated order ${orderId} status from ${currentStatus} to ${nextStatus}`,
      targetType: 'order',
      targetId: orderId,
      beforeState: { status: currentStatus, paymentStatus: existing.payment_status },
      afterState: { status: nextStatus, paymentStatus: nextPaymentStatus, reason: cleanReason }
    });

    const updatedOrderRow = queryOne(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    syncDeliveryForOrder(updatedOrderRow);
  });

  return getOrderWithItems(orderId);
}

export function reviewProductVerification({ productId, actingUser, status, note = '' }) {
  if (!actingUser || actingUser.role !== 'admin') {
    throw createHttpError(403, 'Only administrators can verify store products');
  }
  const existing = queryOne(`SELECT * FROM products WHERE id = ?`, [productId]);
  if (!existing) throw createHttpError(404, 'Product not found');

  const nextStatus = String(status || '').trim().toUpperCase();
  if (!['APPROVED', 'PENDING', 'REJECTED'].includes(nextStatus)) {
    throw createHttpError(400, 'Status must be APPROVED, PENDING, or REJECTED');
  }
  const cleanNote = String(note || '').trim();
  const nextVerified = nextStatus === 'APPROVED' ? 1 : 0;
  const nextProdStatus = nextStatus === 'REJECTED'
    ? 'INACTIVE'
    : (existing.stock > 0 ? 'ACTIVE' : 'OUT_OF_STOCK');

  transaction(() => {
    run(
      `UPDATE products
       SET seller_verified = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [nextVerified, nextProdStatus, productId]
    );

    if (nextStatus === 'APPROVED') {
      const supUser = queryOne(`SELECT * FROM users WHERE id = ?`, [existing.supplier_id]);
      if (supUser && supUser.verification_status !== 'APPROVED') {
        run(`UPDATE users SET verification_status = 'APPROVED', rejection_reason = NULL WHERE id = ?`, [supUser.id]);
        run(`UPDATE products SET seller_verified = 1 WHERE supplier_id = ?`, [supUser.id]);
      }
    }

    addNotification({
      userId: existing.supplier_id,
      type: 'VERIFICATION',
      referenceType: 'product',
      referenceId: productId,
      text: `Supply item "${existing.name}" verification set to ${nextStatus}${cleanNote ? `: ${cleanNote}` : '.'}`
    });
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Reviewed store product ${existing.name} -> ${nextStatus}`,
      targetType: 'product',
      targetId: productId,
      beforeState: { sellerVerified: Boolean(existing.seller_verified), status: existing.status },
      afterState: { sellerVerified: Boolean(nextVerified), status: nextProdStatus, note: cleanNote || null }
    });
  });

  return mapProductRow(queryOne(`SELECT * FROM products WHERE id = ?`, [productId]));
}
