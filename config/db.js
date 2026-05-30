const mysql = require('mysql2');
require('dotenv').config();

const dbConfig = {
    host: process.env.MYSQL_HOST,
    port: process.env.MYSQL_PORT,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DBNAME,
    waitForConnections: true,
    connectionLimit: 10, // TiDB Free không cần quá nhiều, 10-20 là vừa
    queueLimit: 0,
    // Bổ sung Keep Alive để duy trì kết nối trên Cloud
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    // Bổ sung Timezone để lưu ngày giờ chuẩn VN (+07:00)
    timezone: '+07:00'
};

if (process.env.MYSQL_REQUIRE_SSL === 'true') {
    dbConfig.ssl = {
        minVersion: 'TLSv1.2',
        // Nếu TiDB báo lỗi chứng chỉ, hãy đổi true thành false
        rejectUnauthorized: true 
    };
    console.log('☁️ Đang kết nối bằng Cloud Database (có SSL)');
} else {
    console.log('💻 Đang kết nối bằng Local Database (không SSL)');
}

const db = mysql.createPool(dbConfig);

// Sử dụng phương thức .promise() ngay từ đầu để test cho đồng bộ
db.promise().getConnection()
    .then(connection => {
        console.log('✅ Kết nối database thành công!');
        connection.release();
    })
    .catch(err => {
        console.error('❌ Lỗi kết nối database:', err.message);
        console.log('💡 Gợi ý: Kiểm tra IP Whitelist trên TiDB Cloud hoặc cấu hình SSL.');
    });

module.exports = db.promise();