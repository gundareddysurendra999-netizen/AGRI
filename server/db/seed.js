import { initDatabase, queryOne, DB_FILE_PATH } from './database.js';

const forceReset = process.argv.includes('--reset');
const cleanOnly = process.argv.includes('--clean');

initDatabase({ reset: forceReset, seedDemo: !cleanOnly, seedVillages: true })
  .then(() => {
    const counts = {
      villages: queryOne(`SELECT COUNT(*) AS cnt FROM villages`)?.cnt || 0,
      users: queryOne(`SELECT COUNT(*) AS cnt FROM users`)?.cnt || 0,
      machinery: queryOne(`SELECT COUNT(*) AS cnt FROM machinery`)?.cnt || 0,
      workers: queryOne(`SELECT COUNT(*) AS cnt FROM workers`)?.cnt || 0,
      products: queryOne(`SELECT COUNT(*) AS cnt FROM products`)?.cnt || 0,
      bookings: queryOne(`SELECT COUNT(*) AS cnt FROM bookings`)?.cnt || 0,
      orders: queryOne(`SELECT COUNT(*) AS cnt FROM orders`)?.cnt || 0,
      orderItems: queryOne(`SELECT COUNT(*) AS cnt FROM order_items`)?.cnt || 0,
      deliveries: queryOne(`SELECT COUNT(*) AS cnt FROM deliveries`)?.cnt || 0,
      paymentTransactions: queryOne(`SELECT COUNT(*) AS cnt FROM payment_transactions`)?.cnt || 0
    };
    console.log(`✅ SQLite database ready at: ${DB_FILE_PATH} (mode: ${cleanOnly ? 'clean' : 'seeded'})`);
    console.log('📊 Row counts:', counts);
  })
  .catch((err) => {
    console.error('❌ Database seed failed:', err);
    process.exit(1);
  });
