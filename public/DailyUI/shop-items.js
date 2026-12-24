// GEM và các món trong cửa hàng, dùng chung cho máy chủ (services/dailyExercise.js, services/gemShop.js) và các trang ở DailyUI/.
// GEMS: câu đúng ngay, câu đúng khi làm lại, xong ván đầu trong ngày, ván đó làm chuỗi tròn 7, 14, 21… ngày; mỗi ngày chừng rounds ván đầu có GEM.
// PLACES: chỗ dùng hoặc bày, mỗi chỗ một món. learn: món ở chỗ đó giúp việc học, không có learn là để trang trí.
// site: chỗ có ở mọi trang của web (theme.js, global-utils.js); còn lại là trong phòng của trang Bài tập mỗi ngày.
// use: món ở đó để làm gì, hoặc nằm chính xác ở đâu. original: thứ có sẵn ở chỗ đó khi chưa dùng món nào, không có thì chỗ đó để trống.
// ITEMS: places là các chỗ dùng được món đó, nhiều nhất một chỗ có site và một chỗ trong phòng; món nằm ở ngăn tủ của chỗ đầu tiên
// (shelf là tên ngăn khi khác tên chỗ, note là câu thêm trên biển ngăn đó). act: bạn làm quản trò cử động ra sao (vẽ và viết lời ở daily-hosts.js).
// touch: hiệu ứng bay phản ứng ra sao khi giữ trong tay (Global/air.js). hold là món dùng xong thì hết, giữ được nhiều nhất chừng này cái. words: [chữ Nhật, cách đọc,
// nghĩa], mua xong thì vào bộ thẻ "Đồ trong phòng". Thêm món mới thì vẽ hình cùng id ở daily-items.js, món đứng trên thanh đầu trang
// thì vẽ ở Global/ornaments.js, hoa văn làm nền giấy thì thêm data-paper ở Global/nihongo.css, hiệu ứng bay thì thêm cách bay ở Global/air.js.
(function (root, factory) {
    const shop = factory();
    if (typeof module === 'object' && module.exports) module.exports = shop;
    else root.ShopItems = shop;
}(globalThis, function () {
    const GEMS = { quick: 2, redo: 1, first: 10, week: 30, rounds: 3 };
    const PLACES = [
        { id: 'streak', learn: true, name: 'Chuỗi ngày', use: 'Lỡ một ngày thì bùa tự dùng, chuỗi không đứt.' },
        { id: 'reader', learn: true, name: 'Câu mở bài', use: 'Quản trò đọc câu này khi bạn mở bài.', original: 'Lời chào' },
        {
            id: 'host', name: 'Quản trò', use: 'Ôm lá bài ở Bài tập mỗi ngày.', original: 'Mèo tam thể',
            shelf: { name: 'Quản trò', use: 'Ôm lá bài ở Bài tập mỗi ngày thay mèo, và đứng trên thanh đầu trang ở mọi trang.', note: 'Mỗi bạn một giọng nói, một kiểu hiệu ứng.' }
        },
        {
            id: 'air', site: true, name: 'Hiệu ứng', use: 'Bay trên mọi trang, tắt được ở Cài đặt.',
            shelf: { name: 'Hiệu ứng', use: 'Bay trên mọi trang, tắt được ở Cài đặt.', note: 'Giữ được bằng chuột hoặc ngón tay, vuốt nhanh thì có gió cuốn.' }
        },
        {
            id: 'header', site: true, name: 'Đầu trang', use: 'Cạnh ảnh đại diện của bạn, ở mọi trang.',
            shelf: { name: 'Đồ bày', use: 'Bày trên thanh đầu trang ở mọi trang, và trong phòng ở Bài tập mỗi ngày.' }
        },
        {
            id: 'paper', site: true, name: 'Nền giấy', use: 'Làm nền cho mọi trang, thay giấy ô ly.', original: 'Ô ly',
            shelf: { name: 'Hoa văn', use: 'Làm nền giấy cho mọi trang, và lưng bài ở Bài tập mỗi ngày.' }
        },
        { id: 'back', name: 'Lưng bài', use: 'Mặt sau các lá úp ở Bài tập mỗi ngày.', original: 'Mẫu gốc' },
        { id: 'window', name: 'Ngoài hiên', use: 'Bên phải cửa sổ ở Bài tập mỗi ngày.', original: 'Ngôi chùa' },
        { id: 'mat', name: 'Trên sàn', use: 'Giữa chó và thỏ ở Bài tập mỗi ngày.' }
    ];
    const proverb = (id, name, reading, vi, about) => ({ id, places: ['reader'], price: 60, name, reading, vi, about, words: [[name, reading, vi]] });
    const ITEMS = [
        {
            id: 'omamori', places: ['streak'], price: 100, hold: 2, name: '御守', reading: 'おまもり', vi: 'Bùa giữ chuỗi',
            about: 'Bùa hộ mệnh xin ở đền, chùa Nhật, thường là túi gấm nhỏ để mang theo bên mình.',
            words: [['お守り', 'おまもり', 'bùa hộ mệnh'], ['守る', 'まもる', 'bảo vệ, giữ gìn']]
        },
        proverb('inu', '犬も歩けば棒に当たる', 'いぬもあるけばぼうにあたる', 'Chó đi dạo cũng vấp gậy', 'Cứ ra ngoài làm gì đó là có chuyện xảy ra, khi thì gặp rủi, khi thì gặp may.'),
        proverb('ron', '論より証拠', 'ろんよりしょうこ', 'Bằng chứng hơn lý lẽ', 'Đưa bằng chứng ra thì rõ hơn là nói lý dài dòng.'),
        proverb('dango', '花より団子', 'はなよりだんご', 'Bánh ngon hơn hoa đẹp', 'Đi ngắm hoa mà chỉ mong được ăn bánh: chuộng thứ có ích hơn thứ đẹp mắt.'),
        proverb('yama', '塵も積もれば山となる', 'ちりもつもればやまとなる', 'Bụi chất mãi cũng thành núi', 'Việc nhỏ làm đều thì thành chuyện lớn, như mỗi ngày mười câu.'),
        proverb('nen', '念には念を入れよ', 'ねんにはねんをいれよ', 'Cẩn thận rồi, cẩn thận thêm', 'Đã kiểm tra rồi vẫn nên xem lại một lần nữa.'),
        proverb('yudan', '油断大敵', 'ゆだんたいてき', 'Chủ quan là kẻ địch lớn', 'Lơ là một chút là dễ thua, kể cả khi đang dẫn trước.'),
        {
            id: 'seigaiha', places: ['paper', 'back'], price: 150, name: '青海波', reading: 'せいがいは', vi: 'Sóng biển',
            about: 'Họa tiết vải cổ: sóng xếp lớp nối nhau, mong cuộc sống yên bình mãi như mặt biển lặng.',
            words: [['青海波', 'せいがいは', 'họa tiết sóng biển'], ['波', 'なみ', 'sóng']]
        },
        {
            id: 'asanoha', places: ['paper', 'back'], price: 150, name: '麻の葉', reading: 'あさのは', vi: 'Lá gai',
            about: 'Họa tiết vải cổ: cây gai lớn nhanh và mọc thẳng, nên hay có trên áo em bé để mong con khỏe mạnh.',
            words: [['麻の葉', 'あさのは', 'họa tiết lá gai'], ['葉', 'は', 'lá cây']]
        },
        {
            id: 'yagasuri', places: ['paper', 'back'], price: 150, name: '矢絣', reading: 'やがすり', vi: 'Lông tên',
            about: 'Họa tiết vải cổ: tên bắn đi không quay lại, nên xưa cô dâu hay mang theo áo này, mong ở yên nhà mới.',
            words: [['矢絣', 'やがすり', 'họa tiết lông tên'], ['矢', 'や', 'mũi tên']]
        },
        {
            id: 'furin', places: ['header', 'window'], price: 250, name: '風鈴', reading: 'ふうりん', vi: 'Chuông gió',
            about: 'Treo ngoài hiên, có gió thì kêu. Nghe tiếng chuông này là người Nhật nghĩ tới mùa hè.',
            words: [['風', 'かぜ', 'gió'], ['鈴', 'すず', 'cái chuông nhỏ'], ['夏', 'なつ', 'mùa hè']]
        },
        {
            id: 'koinobori', places: ['header', 'window'], price: 400, name: '鯉のぼり', reading: 'こいのぼり', vi: 'Cờ cá chép',
            about: 'Treo vào dịp Tết Thiếu nhi 5 tháng 5, mong trẻ lớn khỏe và vượt qua khó khăn như cá chép vượt thác.',
            words: [['鯉', 'こい', 'cá chép'], ['空', 'そら', 'bầu trời'], ['泳ぐ', 'およぐ', 'bơi']]
        },
        {
            id: 'maneki', places: ['header', 'mat'], price: 300, name: '招き猫', reading: 'まねきねこ', vi: 'Mèo vẫy khách',
            about: 'Người Nhật bày mèo này để cầu may. Giơ chân trái là mời khách, giơ chân phải là gọi tài lộc.',
            words: [['招く', 'まねく', 'vẫy gọi, mời'], ['猫', 'ねこ', 'con mèo'], ['福', 'ふく', 'điều may mắn']]
        },
        // Mèo tam thể là quản trò có sẵn, nên chỉ bày thêm ở đầu trang.
        {
            id: 'mike', places: ['header'], price: 200, name: '三毛猫', reading: 'みけねこ', vi: 'Mèo tam thể',
            about: 'Bạn mèo ôm lá bài ở Bài tập mỗi ngày, nay ló đầu ở mọi trang. Mèo ba màu hầu hết là mèo cái. Mèo đực rất hiếm, nên người Nhật tin chở theo một con thì tàu gặp may, không bị đắm.',
            words: [['三毛猫', 'みけねこ', 'mèo tam thể'], ['毛', 'け', 'lông'], ['色', 'いろ', 'màu sắc']]
        },
        {
            id: 'suzume', places: ['host', 'header'], price: 200, name: '福良雀', reading: 'ふくらすずめ', vi: 'Chim sẻ phồng',
            about: 'Mùa đông chim sẻ phồng lông cho ấm, tròn như cục bông. Người Nhật viết tên bạn này bằng chữ <span lang="ja">福</span> để cầu may mắn.',
            act: 'Đúng thì nhảy chân sáo, lông vũ và nốt nhạc bay ra. Sai thì giật mình phồng lông. Đúng liền từ ba câu, cả đàn chim sẻ bay qua.',
            words: [['雀', 'すずめ', 'chim sẻ'], ['鳥', 'とり', 'con chim'], ['冬', 'ふゆ', 'mùa đông']]
        },
        {
            id: 'teru', places: ['host', 'header'], price: 250, name: 'てるてる坊主', reading: 'てるてるぼうず', vi: 'Búp bê cầu nắng',
            about: 'Búp bê vải hoặc giấy trắng treo dưới hiên nhà để mong ngày mai trời nắng, như trước hôm đi chơi. Có cả một bài hát thiếu nhi về búp bê này.',
            act: 'Đúng thì xoay tròn, mặt trời ló ra. Sai thì mây đen kéo tới, mưa trút xuống. Đúng liền từ ba câu, cầu vồng hiện lên.',
            words: [['晴れ', 'はれ', 'trời nắng'], ['天気', 'てんき', 'thời tiết'], ['雨', 'あめ', 'mưa']]
        },
        {
            id: 'tanuki', places: ['host', 'header'], price: 300, name: '狸', reading: 'たぬき', vi: 'Lửng chó',
            about: 'Trong truyện cổ Nhật, tanuki giỏi biến hình trêu người và hay vỗ bụng kêu pom poko. Tượng tanuki hay đứng trước cửa tiệm để cầu đông khách, vì <span lang="ja">たぬき</span> nghe giống <span lang="ja">他を抜く</span>, nghĩa là vượt lên trên người khác.',
            act: 'Đúng thì vỗ bụng, lá cây bung ra. Sai thì giả vờ ngủ. Đúng liền từ ba câu, lốc lá cuốn ngang phòng.',
            words: [['狸', 'たぬき', 'lửng chó, tanuki'], ['化ける', 'ばける', 'biến hình'], ['お腹', 'おなか', 'cái bụng']]
        },
        {
            id: 'yuki', places: ['host', 'header'], price: 300, name: '雪だるま', reading: 'ゆきだるま', vi: 'Người tuyết',
            about: 'Người tuyết ở Nhật thường chỉ có hai quả cầu tuyết. Tên của bạn ấy ghép từ tuyết và búp bê daruma tròn trịa.',
            act: 'Đúng thì mũ nảy lên, bông tuyết nở. Sai thì chảy ra rồi đông lại. Đúng liền từ ba câu, bão tuyết thổi qua phòng.',
            words: [['雪', 'ゆき', 'tuyết'], ['寒い', 'さむい', 'lạnh (thời tiết)'], ['溶ける', 'とける', 'tan chảy']]
        },
        {
            id: 'kitsune', places: ['host', 'header'], price: 350, name: '狐', reading: 'きつね', vi: 'Cáo đền Inari',
            about: 'Cáo là sứ giả của thần Inari, vốn là vị thần lúa gạo. Ở đền Inari, tượng cáo đứng thay cho chó đá và thường đeo yếm đỏ.',
            act: 'Đúng thì vẫy đuôi, lửa cáo bùng lên. Sai thì cụp tai, cụp đuôi. Đúng liền từ ba câu, đoàn đèn lửa sáng dọc chân núi.',
            words: [['狐', 'きつね', 'con cáo'], ['神社', 'じんじゃ', 'đền thờ Thần đạo'], ['赤い', 'あかい', 'màu đỏ']]
        },
        {
            id: 'akabeko', places: ['host', 'header'], price: 350, name: '赤べこ', reading: 'あかべこ', vi: 'Bò đỏ Aizu',
            about: 'Đồ chơi giấy bồi của vùng Aizu, tỉnh Fukushima, chạm nhẹ là đầu gật gù. “Beko” là tiếng địa phương, nghĩa là con bò. Xưa người ta tặng trẻ em để mong bệnh qua nhẹ.',
            act: 'Đúng thì gật lia lịa, búp bê lật đật nảy ra. Sai thì lắc đầu, búp bê ngã rồi tự đứng dậy. Đúng liền từ ba câu, cả hàng búp bê rơi xuống mép lá bài.',
            words: [['牛', 'うし', 'con bò'], ['首', 'くび', 'cổ'], ['病気', 'びょうき', 'bệnh']]
        },
        {
            id: 'kappa', places: ['host', 'header'], price: 400, name: '河童', reading: 'かっぱ', vi: 'Thủy quái kappa',
            about: 'Nhân vật trong truyện cổ, sống ở sông và mê dưa chuột. Nước trong chiếc đĩa trên đầu mà cạn thì kappa mất sức.',
            act: 'Đúng thì phun nước từ chiếc đĩa trên đầu. Sai thì đĩa cạn, kappa hoa mắt. Đúng liền từ ba câu, sóng lớn tràn qua.',
            words: [['川', 'かわ', 'con sông'], ['皿', 'さら', 'cái đĩa'], ['水', 'みず', 'nước']]
        },
        {
            id: 'ninja', places: ['host', 'header'], price: 450, name: '忍者', reading: 'にんじゃ', vi: 'Ninja',
            about: 'Việc chính của ninja ngày xưa là dò la tin tức, thường cải trang thành nhà sư hay người bán hàng. Còn thế thân bằng khúc gỗ là chiêu quen thuộc trong truyện tranh.',
            act: 'Đúng thì vung hai nhát kiếm, phi tiêu bay. Sai thì biến mất trong khói, để lại khúc gỗ. Đúng liền từ ba câu, ninja phân thân.',
            words: [['忍者', 'にんじゃ', 'ninja'], ['隠れる', 'かくれる', 'trốn, ẩn mình'], ['煙', 'けむり', 'khói']]
        },
        {
            id: 'fubuki', places: ['air'], price: 400, name: '桜吹雪', reading: 'さくらふぶき', vi: 'Hoa anh đào rơi',
            about: 'Cuối mùa hoa, gió thổi qua là cánh anh đào bay kín trời, nên người Nhật gọi cảnh này là “bão tuyết hoa anh đào”.',
            touch: 'Giữ một cánh thì bốn cánh khác bay lại ghép thành bông hoa. Buông ra thì hoa tan.',
            words: [['桜', 'さくら', 'hoa anh đào'], ['花びら', 'はなびら', 'cánh hoa'], ['春', 'はる', 'mùa xuân']]
        },
        {
            id: 'momiji', places: ['air'], price: 400, name: '紅葉', reading: 'もみじ', vi: 'Lá phong rơi',
            about: 'Mùa thu, người Nhật rủ nhau lên núi ngắm lá đổi màu. Chuyến đi đó gọi là <span lang="ja">紅葉狩り</span>, nghĩa đen là đi săn lá đỏ.',
            touch: 'Giữ một lá thì lá lủng lẳng trên tay và đỏ dần. Buông ra thì lá xoay tít.',
            words: [['紅葉', 'もみじ', 'lá phong, lá đỏ mùa thu'], ['秋', 'あき', 'mùa thu'], ['落ちる', 'おちる', 'rơi, rụng']]
        },
        {
            id: 'hatsuyuki', places: ['air'], price: 400, name: '初雪', reading: 'はつゆき', vi: 'Tuyết đầu mùa',
            about: 'Lần tuyết rơi đầu tiên của mùa. Năm nào Cơ quan Khí tượng Nhật Bản cũng ghi lại ngày này ở từng nơi.',
            touch: 'Giữ một bông thì bông tuyết nở to, mỗi lần một hình khác. Giữ lâu thì tuyết tan thành giọt nước.',
            words: [['初雪', 'はつゆき', 'tuyết đầu mùa'], ['降る', 'ふる', 'rơi (mưa, tuyết)'], ['白い', 'しろい', 'trắng']]
        },
        {
            id: 'shabondama', places: ['air'], price: 450, name: 'しゃぼん玉', reading: 'しゃぼんだま', vi: 'Bong bóng xà phòng',
            about: '“Shabon” là tên gọi xà phòng ngày xưa, nhiều người cho là vay từ tiếng Bồ Đào Nha. Người Nhật còn mượn bong bóng để nói về những thứ đẹp mà chóng tan.',
            touch: 'Giữ một quả thì quả đó phồng to dần rồi vỡ. Bấm một cái cũng vỡ.',
            words: [['しゃぼん玉', 'しゃぼんだま', 'bong bóng xà phòng'], ['丸い', 'まるい', 'tròn'], ['飛ぶ', 'とぶ', 'bay']]
        },
        {
            id: 'hotaru', places: ['air'], price: 500, name: '蛍', reading: 'ほたる', vi: 'Đom đóm',
            about: 'Đầu hè, người Nhật ra bờ suối ngắm đom đóm. Con đực của loài đom đóm Genji biết canh nhau để cả đàn nháy cùng một nhịp.',
            touch: 'Giữ chuột hoặc ngón tay ở chỗ trống nào thì cả đàn bay tới đó và nháy cùng một nhịp. Gió mạnh thì đom đóm tắt đèn, bay đi. Đẹp nhất ở giao diện tối.',
            words: [['蛍', 'ほたる', 'con đom đóm'], ['光る', 'ひかる', 'phát sáng'], ['夜', 'よる', 'ban đêm']]
        }
    ];
    return { GEMS, PLACES, ITEMS };
}));
