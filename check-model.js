// Thay chuỗi "AIzaSy..." bằng chính xác API KEY của bạn nhé
const API_KEY = "AIzaSyDS9U9v7pYj_XLzESRxNIJLfRKM7t5sO5g"; 

fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${API_KEY}`)
  .then(res => res.json())
  .then(data => {
      console.log("=== CÁC TÊN MODEL MÀ API KEY NÀY ĐƯỢC PHÉP DÙNG ===");
      data.models.forEach(m => {
          // Chỉ lọc ra những model hỗ trợ chat/văn bản (generateContent)
          if (m.supportedGenerationMethods.includes("generateContent")) {
              // Cắt bỏ chữ 'models/' ở đầu cho dễ nhìn
              console.log(m.name.replace('models/', '')); 
          }
      });
  })
  .catch(err => console.log("Lỗi:", err));